//! libmpv's render API for OpenGL, where mpv draws into a surface the app owns.

use std::ffi::{c_char, c_int, c_void};
use std::ptr;
use std::sync::Arc;
use std::time::Duration;

use crate::mpv::Mpv;

const PARAM_INVALID: c_int = 0;
const PARAM_API_TYPE: c_int = 1;
const PARAM_OPENGL_INIT_PARAMS: c_int = 2;
const PARAM_OPENGL_FBO: c_int = 3;
const PARAM_FLIP_Y: c_int = 4;
const PARAM_DEPTH: c_int = 5;
const PARAM_X11_DISPLAY: c_int = 8;
const PARAM_WL_DISPLAY: c_int = 9;
const PARAM_ADVANCED_CONTROL: c_int = 10;
const PARAM_NEXT_FRAME_INFO: c_int = 11;
const PARAM_BLOCK_FOR_TARGET_TIME: c_int = 12;
const PARAM_SKIP_RENDERING: c_int = 13;
const PARAM_DRM_DISPLAY_V2: c_int = 16;
const PARAM_RENDERER: c_int = 23;

const UPDATE_FRAME: u64 = 1;
const FRAME_INFO_PRESENT: u64 = 1;
const FRAME_INFO_REDRAW: u64 = 1 << 1;

#[repr(C)]
struct Param {
    kind: c_int,
    data: *mut c_void,
}

pub type GetProcAddress = unsafe extern "C" fn(*mut c_void, *const c_char) -> *mut c_void;

/// Lets hardware decoding hand frames to OpenGL without a copy.
#[derive(Clone, Copy, Debug)]
pub enum NativeDisplay {
    X11(*mut c_void),
    Wayland(*mut c_void),
}

#[repr(C)]
struct OpenGlInitParams {
    get_proc_address: GetProcAddress,
    get_proc_address_ctx: *mut c_void,
}

/// Only `render_fd` is set: mpv's VA-API opens its display on that GPU.
#[repr(C)]
struct DrmParams {
    fd: c_int,
    crtc_id: c_int,
    connector_id: c_int,
    atomic_request_ptr: *mut c_void,
    render_fd: c_int,
}

#[repr(C)]
struct OpenGlFbo {
    fbo: c_int,
    w: c_int,
    h: c_int,
    internal_format: c_int,
}

#[repr(C)]
#[derive(Default)]
struct FrameInfo {
    flags: u64,
    target_time: i64,
}

type Context = *mut c_void;
type UpdateCallback = unsafe extern "C" fn(*mut c_void);

struct Api {
    create: unsafe extern "C" fn(*mut Context, crate::mpv::Handle, *mut Param) -> c_int,
    render: unsafe extern "C" fn(Context, *mut Param) -> c_int,
    set_update_callback: unsafe extern "C" fn(Context, Option<UpdateCallback>, *mut c_void),
    update: unsafe extern "C" fn(Context) -> u64,
    get_info: unsafe extern "C" fn(Context, Param) -> c_int,
    clock: Clock,
    free: unsafe extern "C" fn(Context),
}

/// A frame's target time is in nanoseconds since mpv 0.37, which added `mpv_get_time_ns`; render.h still says microseconds.
enum Clock {
    Ns(unsafe extern "C" fn(crate::mpv::Handle) -> i64),
    Us(unsafe extern "C" fn(crate::mpv::Handle) -> i64),
}

type OnUpdate = Box<dyn Fn() + Send + Sync>;

/// Must be created and used on the thread whose OpenGL context is current.
/// It keeps mpv alive, since mpv must outlive it.
pub struct RenderContext {
    api: Api,
    ctx: Context,
    on_update: Option<Box<OnUpdate>>,
    mpv: Arc<Mpv>,
    depth: c_int,
}

unsafe extern "C" fn trampoline(data: *mut c_void) {
    // SAFETY: `data` is the boxed callback, alive until it is replaced or freed.
    let f = unsafe { &*(data as *const OnUpdate) };
    f();
}

impl RenderContext {
    /// With `advanced`, mpv waits on this thread, so no blocking mpv call may run on it.
    /// `depth` is the framebuffer's bits a channel, which mpv dithers down to.
    pub fn new(
        mpv: Arc<Mpv>,
        get_proc_address: GetProcAddress,
        get_proc_address_ctx: *mut c_void,
        display: Option<NativeDisplay>,
        render_node: Option<c_int>,
        advanced: bool,
        depth: c_int,
    ) -> Result<Self, String> {
        // SAFETY: the types match mpv's render.h and client.h.
        let api = unsafe {
            Api {
                create: mpv.symbol("mpv_render_context_create")?,
                render: mpv.symbol("mpv_render_context_render")?,
                set_update_callback: mpv.symbol("mpv_render_context_set_update_callback")?,
                update: mpv.symbol("mpv_render_context_update")?,
                get_info: mpv.symbol("mpv_render_context_get_info")?,
                clock: match mpv.symbol("mpv_get_time_ns") {
                    Ok(f) => Clock::Ns(f),
                    Err(_) => Clock::Us(mpv.symbol("mpv_get_time_us")?),
                },
                free: mpv.symbol("mpv_render_context_free")?,
            }
        };
        let make_params = |renderer: Option<&std::ffi::CStr>,
                           init: &mut OpenGlInitParams,
                           advanced: &mut c_int,
                           drm: &mut Option<DrmParams>| {
            let mut params = vec![
                Param {
                    kind: PARAM_API_TYPE,
                    data: c"opengl".as_ptr() as *mut c_void,
                },
                Param {
                    kind: PARAM_OPENGL_INIT_PARAMS,
                    data: (init as *mut OpenGlInitParams).cast(),
                },
                Param {
                    kind: PARAM_ADVANCED_CONTROL,
                    data: (advanced as *mut c_int).cast(),
                },
            ];
            if let Some(renderer) = renderer {
                params.push(Param {
                    kind: PARAM_RENDERER,
                    data: renderer.as_ptr() as *mut c_void,
                });
            }
            match display {
                Some(NativeDisplay::X11(d)) => params.push(Param {
                    kind: PARAM_X11_DISPLAY,
                    data: d,
                }),
                Some(NativeDisplay::Wayland(d)) => params.push(Param {
                    kind: PARAM_WL_DISPLAY,
                    data: d,
                }),
                None => {}
            }
            if let Some(drm) = drm {
                params.push(Param {
                    kind: PARAM_DRM_DISPLAY_V2,
                    data: (drm as *mut DrmParams).cast(),
                });
            }
            params.push(Param {
                kind: PARAM_INVALID,
                data: ptr::null_mut(),
            });
            params
        };
        let mut init = OpenGlInitParams {
            get_proc_address,
            get_proc_address_ctx,
        };
        let mut advanced: c_int = advanced.into();
        let mut drm = render_node.map(|render_fd| DrmParams {
            fd: -1,
            crtc_id: -1,
            connector_id: -1,
            atomic_request_ptr: ptr::null_mut(),
            render_fd,
        });
        let has_renderer_param = unsafe {
            mpv.symbol::<unsafe extern "C" fn() -> u64>("mpv_client_api_version")
                .is_ok_and(|f| f() >= ((2 << 16) | 7))
        };
        let mut ctx: Context = ptr::null_mut();
        // Prefer libmpv's gpu-next renderer (client API >= 2.7 / mpv PR #18845), falling back
        // to the default renderer if it cannot initialise or on older libmpv builds.
        let mut code = -1;
        if has_renderer_param {
            let mut params = make_params(Some(c"gpu-next"), &mut init, &mut advanced, &mut drm);
            // SAFETY: a parameter list ending in INVALID, and a handle mpv.new initialised.
            code = unsafe { (api.create)(&mut ctx, mpv.handle(), params.as_mut_ptr()) };
            if code >= 0 {
                log::info!("mpv render context using gpu-next");
            }
        }
        if code < 0 {
            ctx = ptr::null_mut();
            let mut fallback = make_params(None, &mut init, &mut advanced, &mut drm);
            // SAFETY: a parameter list ending in INVALID, and a handle mpv.new initialised.
            code = unsafe { (api.create)(&mut ctx, mpv.handle(), fallback.as_mut_ptr()) };
        }
        if code < 0 {
            return Err(format!("mpv render context: {}", mpv.error(code)));
        }
        Ok(Self {
            api,
            ctx,
            on_update: None,
            mpv,
            depth,
        })
    }

    /// Called on one of mpv's threads when a frame is ready or, with advanced control, when `update` must run.
    pub fn on_update(&mut self, f: impl Fn() + Send + Sync + 'static) {
        let boxed: Box<OnUpdate> = Box::new(Box::new(f));
        let data = (&*boxed as *const OnUpdate).cast_mut().cast();
        // SAFETY: the box outlives the callback: it is replaced or cleared before it drops.
        unsafe { (self.api.set_update_callback)(self.ctx, Some(trampoline), data) };
        self.on_update = Some(boxed);
    }

    /// Runs mpv's pending requests; true when a new frame waits to be drawn.
    pub fn update(&self) -> bool {
        // SAFETY: valid context, on its thread.
        unsafe { (self.api.update)(self.ctx) & UPDATE_FRAME != 0 }
    }

    /// Time until the next frame is due; `None` for a redraw or an untimed frame.
    pub fn next_frame_in(&self) -> Option<Duration> {
        let mut info = FrameInfo::default();
        let param = Param {
            kind: PARAM_NEXT_FRAME_INFO,
            data: (&raw mut info).cast(),
        };
        // SAFETY: valid context; NEXT_FRAME_INFO fills an mpv_render_frame_info.
        let code = unsafe { (self.api.get_info)(self.ctx, param) };
        if code < 0
            || info.flags & FRAME_INFO_PRESENT == 0
            || info.flags & FRAME_INFO_REDRAW != 0
            || info.target_time <= 0
        {
            return None;
        }
        // SAFETY: valid handle; safe from a render thread.
        let (now, from): (i64, fn(u64) -> Duration) = unsafe {
            match self.api.clock {
                Clock::Ns(f) => (f(self.mpv.handle()), Duration::from_nanos),
                Clock::Us(f) => (f(self.mpv.handle()), Duration::from_micros),
            }
        };
        u64::try_from(info.target_time - now).ok().map(from)
    }

    /// Draws, then waits for the frame's display time.
    pub fn render(&self, fbo: i32, width: i32, height: i32, flip_y: bool) {
        self.update();
        let target = OpenGlFbo {
            fbo,
            w: width,
            h: height,
            internal_format: 0,
        };
        self.draw_frame(target, self.depth, flip_y, true);
    }

    /// Draws without waiting for the frame's display time.
    pub fn draw(&self, fbo: i32, width: i32, height: i32, flip_y: bool) {
        let target = OpenGlFbo {
            fbo,
            w: width,
            h: height,
            internal_format: 0,
        };
        self.draw_frame(target, self.depth, flip_y, false);
    }

    /// Draws into an explicit FBO format and channel depth without waiting for the display time.
    pub fn draw_fbo(
        &self,
        fbo: i32,
        width: i32,
        height: i32,
        internal_format: i32,
        depth: i32,
        flip_y: bool,
    ) {
        let target = OpenGlFbo {
            fbo,
            w: width,
            h: height,
            internal_format,
        };
        self.draw_frame(target, depth, flip_y, false);
    }

    /// Takes the next frame without drawing it, for when there is nowhere to show it.
    pub fn skip(&self) {
        let mut skip: c_int = 1;
        let mut block: c_int = 0;
        let mut params = [
            Param {
                kind: PARAM_SKIP_RENDERING,
                data: (&raw mut skip).cast(),
            },
            Param {
                kind: PARAM_BLOCK_FOR_TARGET_TIME,
                data: (&raw mut block).cast(),
            },
            Param {
                kind: PARAM_INVALID,
                data: ptr::null_mut(),
            },
        ];
        // SAFETY: a parameter list ending in INVALID, on the thread with the GL context.
        let code = unsafe { (self.api.render)(self.ctx, params.as_mut_ptr()) };
        if code < 0 {
            log::warn!("mpv skip render: {}", self.mpv.error(code));
        }
    }

    fn draw_frame(&self, mut target: OpenGlFbo, mut depth: i32, flip_y: bool, wait: bool) {
        let mut flip: c_int = flip_y.into();
        let mut block: c_int = wait.into();
        let mut params = [
            Param {
                kind: PARAM_OPENGL_FBO,
                data: (&raw mut target).cast(),
            },
            Param {
                kind: PARAM_FLIP_Y,
                data: (&raw mut flip).cast(),
            },
            Param {
                kind: PARAM_DEPTH,
                data: (&raw mut depth).cast(),
            },
            Param {
                kind: PARAM_BLOCK_FOR_TARGET_TIME,
                data: (&raw mut block).cast(),
            },
            Param {
                kind: PARAM_INVALID,
                data: ptr::null_mut(),
            },
        ];
        // SAFETY: a parameter list ending in INVALID, on the thread with the GL context.
        let code = unsafe { (self.api.render)(self.ctx, params.as_mut_ptr()) };
        if code < 0 {
            log::warn!("mpv render: {}", self.mpv.error(code));
        }
    }
}

impl Drop for RenderContext {
    fn drop(&mut self) {
        // SAFETY: the callback is cleared before its box drops, then the context is freed.
        unsafe {
            (self.api.set_update_callback)(self.ctx, None, ptr::null_mut());
            (self.api.free)(self.ctx);
        }
    }
}
