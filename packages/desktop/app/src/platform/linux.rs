use std::cell::{Cell, RefCell};
use std::ffi::{c_char, c_int, c_void};
use std::io::{Read, Write};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use aiostreams_desktop_core::bridge::{Outbound, VideoFrame};
use aiostreams_desktop_core::mpv::Mpv;
use aiostreams_desktop_core::render::{NativeDisplay, RenderContext};
use gtk4::prelude::*;
use gtk4::{gdk, gio, glib};
use libloading::Library;

use super::small::{Small, event};

mod hdr;
mod subsurface;
mod video;

pub use hdr::update as update_hdr;

/// Custom protocols are served from `<scheme>://localhost` on Linux.
pub const APP_URL: &str = "aiostreams://localhost/";
pub const PLATFORM: &str = "linux";
pub const PIP: bool = false;
pub const WEB_DATA_DIR: &str = "WebKit";

/// Held for as long as the app runs.
pub struct SingleInstance(#[allow(dead_code)] Option<std::fs::File>);

/// One copy per data folder, whose web storage two copies cannot share: a
/// second launch hands its link over and gets None.
pub fn claim_instance(data_dir: &Path, link: Option<&str>) -> Option<SingleInstance> {
    let _ = std::fs::create_dir_all(data_dir);
    let Ok(file) = std::fs::File::create(data_dir.join("instance.lock")) else {
        return Some(SingleInstance(None));
    };
    let claimed = file.try_lock().ok().map(|()| SingleInstance(Some(file)));
    if claimed.is_none()
        && let Some(link) = link
    {
        match UnixStream::connect(links_socket(data_dir)) {
            Ok(mut stream) => {
                let _ = stream.write_all(link.as_bytes());
            }
            Err(e) => log::warn!("links: could not reach the running copy: {e}"),
        }
    }
    claimed
}

fn links_socket(data_dir: &Path) -> PathBuf {
    data_dir.join("links.sock")
}

pub fn listen_links(data_dir: &Path, deliver: impl Fn(String) + Send + 'static) {
    let path = links_socket(data_dir);
    // Left by a copy that crashed: the instance lock says no other copy runs.
    let _ = std::fs::remove_file(&path);
    let listener = match UnixListener::bind(&path) {
        Ok(listener) => listener,
        Err(e) => return log::warn!("links: could not listen: {e}"),
    };
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
            let mut text = String::new();
            if (&stream).take(16 * 1024).read_to_string(&mut text).is_ok()
                && let Some(link) = crate::links::accept(&text)
            {
                deliver(link);
            }
        }
    });
}

type ProcFn = unsafe extern "C" fn(*const c_char) -> *mut c_void;

/// OpenGL's function lookup, through EGL or GLX, whichever GTK made current.
pub(super) struct Gl {
    egl_get_proc: Option<ProcFn>,
    pub(super) egl_current: Option<unsafe extern "C" fn() -> *mut c_void>,
    pub(super) egl_display: Option<unsafe extern "C" fn() -> *mut c_void>,
    glx_get_proc: Option<ProcFn>,
    _libs: Vec<Library>,
}

pub(super) fn gl() -> &'static Gl {
    static GL: OnceLock<Gl> = OnceLock::new();
    GL.get_or_init(|| {
        // SAFETY: system libraries whose initialisers do not depend on us.
        let egl = unsafe { Library::new("libEGL.so.1") }.ok();
        let glx = unsafe { Library::new("libGL.so.1") }.ok();
        // SAFETY: the types match egl.h and glx.h.
        let sym = |lib: &Option<Library>, name: &[u8]| unsafe {
            lib.as_ref()
                .and_then(|l| l.get::<ProcFn>(name).ok().map(|s| *s))
        };
        let current = |name: &[u8]| unsafe {
            egl.as_ref().and_then(|l| {
                l.get::<unsafe extern "C" fn() -> *mut c_void>(name)
                    .ok()
                    .map(|s| *s)
            })
        };
        Gl {
            egl_get_proc: sym(&egl, b"eglGetProcAddress\0"),
            egl_current: current(b"eglGetCurrentContext\0"),
            egl_display: current(b"eglGetCurrentDisplay\0"),
            glx_get_proc: sym(&glx, b"glXGetProcAddressARB\0"),
            _libs: egl.into_iter().chain(glx).collect(),
        }
    })
}

pub(super) unsafe extern "C" fn get_proc_address(
    _ctx: *mut c_void,
    name: *const c_char,
) -> *mut c_void {
    let gl = gl();
    // SAFETY: plain lookups with the name mpv passed.
    unsafe {
        if let (Some(current), Some(get)) = (gl.egl_current, gl.egl_get_proc)
            && !current().is_null()
        {
            return get(name);
        }
        gl.glx_get_proc
            .map_or(std::ptr::null_mut(), |get| get(name))
    }
}

/// The render node of the GPU behind GTK's current EGL context, held open for the app's life.
pub(super) fn render_node() -> Option<c_int> {
    static NODE: OnceLock<Option<std::fs::File>> = OnceLock::new();
    const DEVICE_EXT: c_int = 0x322C;
    const DRM_RENDER_NODE_FILE_EXT: c_int = 0x3377;
    type QueryDisplay = unsafe extern "C" fn(*mut c_void, c_int, *mut isize) -> u32;
    type QueryDevice = unsafe extern "C" fn(*mut c_void, c_int) -> *const c_char;
    let node = NODE.get_or_init(|| {
        let gl = gl();
        let (get, display) = (gl.egl_get_proc?, gl.egl_display?);
        // SAFETY: EGL's extension lookups with egl.h's types, on the current display.
        let path = unsafe {
            let query_display = get(c"eglQueryDisplayAttribEXT".as_ptr());
            let query_device = get(c"eglQueryDeviceStringEXT".as_ptr());
            let dpy = display();
            if query_display.is_null() || query_device.is_null() || dpy.is_null() {
                return None;
            }
            let query_display: QueryDisplay = std::mem::transmute(query_display);
            let query_device: QueryDevice = std::mem::transmute(query_device);
            let mut device = 0isize;
            if query_display(dpy, DEVICE_EXT, &mut device) == 0 {
                return None;
            }
            let name = query_device(device as *mut c_void, DRM_RENDER_NODE_FILE_EXT);
            if name.is_null() {
                return None;
            }
            std::ffi::CStr::from_ptr(name)
                .to_string_lossy()
                .into_owned()
        };
        log::info!("render node {path}");
        std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .open(&path)
            .inspect_err(|e| log::warn!("render node {path}: {e}"))
            .ok()
    });
    node.as_ref().map(std::os::fd::AsRawFd::as_raw_fd)
}

/// Looked up by name, since GTK may be built without one of the backends.
fn native_display(display: &gtk4::gdk::Display) -> Option<NativeDisplay> {
    type Get = unsafe extern "C" fn(*mut c_void) -> *mut c_void;
    let (symbol, wrap): (&[u8], fn(*mut c_void) -> NativeDisplay) = match display.type_().name() {
        "GdkWaylandDisplay" => (
            c"gdk_wayland_display_get_wl_display".to_bytes_with_nul(),
            NativeDisplay::Wayland,
        ),
        "GdkX11Display" => (
            c"gdk_x11_display_get_xdisplay".to_bytes_with_nul(),
            NativeDisplay::X11,
        ),
        _ => return None,
    };
    let this = libloading::os::unix::Library::this();
    // SAFETY: GDK's getter for this display type, called with that display.
    unsafe {
        let get: Get = *this.get::<Get>(symbol).ok()?;
        let raw = get(glib::object::ObjectType::as_ptr(display).cast());
        (!raw.is_null()).then(|| wrap(raw))
    }
}

type Render = Rc<RefCell<Option<RenderContext>>>;
type Frames = Rc<RefCell<Option<video::FrameRenderer>>>;

thread_local! {
    static OFFLOAD: RefCell<Option<gtk4::GraphicsOffload>> = const { RefCell::new(None) };
    static PICTURE: RefCell<Option<gtk4::Picture>> = const { RefCell::new(None) };
    static WINDOW: RefCell<Option<gtk4::Window>> = const { RefCell::new(None) };
    static SUBSURFACE: RefCell<Option<Box<subsurface::WaylandSubsurface>>> = const { RefCell::new(None) };
    static FRAMES: RefCell<Option<Frames>> = const { RefCell::new(None) };
    static RENDER: RefCell<Option<Render>> = const { RefCell::new(None) };
    static MPV: RefCell<Option<Arc<Mpv>>> = const { RefCell::new(None) };
    static HDR_ON: Cell<bool> = const { Cell::new(false) };
    static HDR_PEAK: Cell<Option<u32>> = const { Cell::new(None) };
    static MINI_PLAYER: Cell<bool> = const { Cell::new(false) };
    static DRAW_GEN: Cell<u64> = const { Cell::new(0) };
}

const HDR_SUBSURFACE_CSS: &str = "
window.hdr-subsurface,
window.background.hdr-subsurface,
window.csd.hdr-subsurface,
window.hdr-subsurface > overlay,
window.hdr-subsurface #video {
    background-color: transparent;
    background-image: none;
}";

fn show_subsurface(
    offload: &gtk4::GraphicsOffload,
    picture: &gtk4::Picture,
    parent_needs_commit: bool,
) {
    picture.set_paintable(None::<&gdk::Paintable>);
    if offload.enabled() != gtk4::GraphicsOffloadEnabled::Disabled {
        offload.set_enabled(gtk4::GraphicsOffloadEnabled::Disabled);
    }
    if gtk4::minor_version() >= 16 {
        offload.set_property("black-background", false);
    }
    WINDOW.with(|w| {
        if let Some(win) = w.borrow().as_ref()
            && !win.has_css_class("hdr-subsurface")
        {
            win.add_css_class("hdr-subsurface");
        }
    });
    if parent_needs_commit {
        offload.queue_draw();
    }
}

fn hide_subsurface() {
    let was_mapped = SUBSURFACE.with(|s| s.borrow_mut().as_mut().is_some_and(|sub| sub.hide()));
    WINDOW.with(|w| {
        if let Some(win) = w.borrow().as_ref()
            && win.has_css_class("hdr-subsurface")
        {
            win.remove_css_class("hdr-subsurface");
        }
    });
    OFFLOAD.with(|o| {
        if let Some(offload) = o.borrow().as_ref() {
            if gtk4::minor_version() >= 16 {
                offload.set_property("black-background", true);
            }
            if offload.enabled() != gtk4::GraphicsOffloadEnabled::Enabled {
                offload.set_enabled(gtk4::GraphicsOffloadEnabled::Enabled);
            }
            if was_mapped {
                offload.queue_draw();
            }
        }
    });
}

/// Files loaded so far, so a release timed from an earlier stop leaves a later file's context.
static LOADS: AtomicU64 = AtomicU64::new(0);
static IDLE: AtomicBool = AtomicBool::new(true);
const RELEASE_AFTER: Duration = Duration::from_secs(30);

fn draw_now() {
    DRAW_GEN.set(DRAW_GEN.get().wrapping_add(1));
    let (Some(offload), Some(picture), Some(frames), Some(render)) = (
        OFFLOAD.with(|o| o.borrow().clone()),
        PICTURE.with(|p| p.borrow().clone()),
        FRAMES.with(|f| f.borrow().clone()),
        RENDER.with(|r| r.borrow().clone()),
    ) else {
        return;
    };
    let render = render.borrow();
    let Some(r) = render.as_ref() else {
        hide_subsurface();
        picture.set_paintable(None::<&gdk::Paintable>);
        return;
    };
    let (rect, scale) = offload
        .native()
        .and_then(|native| {
            let surface = native.surface()?;
            let bounds = offload.compute_bounds(&native)?;
            let (tx, ty) = native.surface_transform();
            let rect = subsurface::SurfaceRect {
                x: (f64::from(bounds.x()) + tx).round() as i32,
                y: (f64::from(bounds.y()) + ty).round() as i32,
                width: f64::from(bounds.width()).round().max(1.0) as i32,
                height: f64::from(bounds.height()).round().max(1.0) as i32,
            };
            Some((rect, surface.scale()))
        })
        .unwrap_or_else(|| {
            (
                subsurface::SurfaceRect {
                    x: 0,
                    y: 0,
                    width: offload.width(),
                    height: offload.height(),
                },
                f64::from(offload.scale_factor()),
            )
        });
    let width = (f64::from(rect.width) * scale).round() as i32;
    let height = (f64::from(rect.height) * scale).round() as i32;
    if width <= 0 || height <= 0 {
        return;
    }
    let mut frames = frames.borrow_mut();
    let Some(frames) = frames.as_mut() else {
        return;
    };
    let use_subsurface = HDR_ON.get() && !MINI_PLAYER.get();
    let output = SUBSURFACE.with(|s| {
        let mut sub = s.borrow_mut();
        let wayland = if use_subsurface {
            sub.as_deref_mut().map(|sub| (sub, rect, HDR_PEAK.get()))
        } else {
            None
        };
        frames.draw(r, &offload.display(), width, height, wayland)
    });
    match output {
        Some(video::FrameOutput::WaylandSubsurface {
            parent_needs_commit,
        }) => {
            show_subsurface(&offload, &picture, parent_needs_commit);
        }
        Some(video::FrameOutput::Texture(texture)) => {
            hide_subsurface();
            picture.set_paintable(Some(&texture));
        }
        None => {}
    }
}

/// Draws the next frame when it is due, not in mpv's own wait, which would hold up the UI thread.
fn update_video() {
    let (Some(offload), Some(frames), Some(render)) = (
        OFFLOAD.with(|o| o.borrow().clone()),
        FRAMES.with(|f| f.borrow().clone()),
        RENDER.with(|r| r.borrow().clone()),
    ) else {
        return;
    };
    {
        let frames = frames.borrow();
        let Some(f) = frames.as_ref() else {
            return;
        };
        // mpv's render calls need its OpenGL context current, and GTK may have left another.
        f.make_current();
    }
    let next = {
        let render = render.borrow();
        let Some(r) = render.as_ref() else {
            return;
        };
        if !r.update() {
            return;
        }
        r.next_frame_in()
    };
    // A frame drawn in one refresh shows at the next; the timer can fire late.
    let refresh = offload
        .frame_clock()
        .map(|c| c.refresh_info(0).0)
        .filter(|&us| us > 0)
        .unwrap_or(16_667);
    let lead = Duration::from_micros(refresh as u64) + Duration::from_millis(2);
    match next.and_then(|wait| wait.checked_sub(lead)) {
        Some(wait) if !wait.is_zero() => {
            let generation = DRAW_GEN.get().wrapping_add(1);
            DRAW_GEN.set(generation);
            glib::timeout_add_local_once(wait, move || {
                if DRAW_GEN.get() == generation {
                    draw_now();
                }
            });
        }
        _ => draw_now(),
    }
}

fn on_hdr_mode(on: bool, peak_nits: Option<u32>) {
    let peak_changed = HDR_PEAK.replace(peak_nits) != peak_nits;
    HDR_ON.set(on);
    if !on {
        hide_subsurface();
    }
    let changed = FRAMES.with(|f| {
        f.borrow()
            .as_ref()
            .is_some_and(|frames| frames.borrow_mut().as_mut().is_some_and(|f| f.set_hdr(on)))
    });
    if changed {
        // Give mpv's async target-prim/target-trc property changes a moment to take effect
        // before forcing a redraw (playing video already redraws via `on_update`).
        glib::timeout_add_local_once(Duration::from_millis(50), draw_now);
    } else if on && peak_changed && !IDLE.load(Ordering::SeqCst) {
        glib::idle_add_once(draw_now);
    }
}

type OnInput = Rc<RefCell<Option<Box<dyn Fn(Outbound)>>>>;

fn emit(on_input: &OnInput, message: Outbound) {
    if let Some(on_input) = on_input.borrow().as_ref() {
        on_input(message);
    }
}

/// The video moves under the pointer, so it is placed from the window's coordinates.
fn pointer(gesture: &gtk4::GestureDrag) -> Option<(f64, f64)> {
    gesture.current_event()?.position()
}

fn round(corners: &gtk4::CssProvider, (top, bottom): (f64, f64)) {
    corners.load_from_string(&format!(
        "#video {{ background-color: #000000; border-radius: {top}px {top}px {bottom}px {bottom}px; }}"
    ));
}

/// The offloaded video picture mpv's render API draws into, beneath the web view,
/// or over it where the page's mini player leaves room.
pub struct VideoSurface {
    overlay: gtk4::Overlay,
    offload: gtk4::GraphicsOffload,
    picture: gtk4::Picture,
    frames: Frames,
    render: Render,
    small: Rc<RefCell<Option<Small>>>,
    corners: gtk4::CssProvider,
    on_input: OnInput,
    gliding: Rc<Cell<bool>>,
}

impl VideoSurface {
    pub fn new() -> Result<Self, String> {
        let overlay = gtk4::Overlay::new();
        let picture = gtk4::Picture::new();
        picture.set_content_fit(gtk4::ContentFit::Fill);
        picture.set_can_shrink(true);
        picture.set_hexpand(true);
        picture.set_vexpand(true);
        let offload = gtk4::GraphicsOffload::new(Some(&picture));
        offload.set_enabled(gtk4::GraphicsOffloadEnabled::Enabled);
        if gtk4::minor_version() >= 16 {
            offload.set_property("black-background", true);
        }
        offload.set_widget_name("video");
        offload.set_overflow(gtk4::Overflow::Hidden);
        offload.set_hexpand(true);
        offload.set_vexpand(true);
        // Not the overlay's main child, which would size the window by where it sits.
        overlay.add_overlay(&offload);
        OFFLOAD.with(|o| *o.borrow_mut() = Some(offload.clone()));
        PICTURE.with(|p| *p.borrow_mut() = Some(picture.clone()));
        let corners = gtk4::CssProvider::new();
        round(&corners, (0.0, 0.0));
        gtk4::style_context_add_provider_for_display(
            &WidgetExt::display(&offload),
            &corners,
            gtk4::STYLE_PROVIDER_PRIORITY_APPLICATION,
        );

        let small: Rc<RefCell<Option<Small>>> = Rc::default();
        overlay.connect_get_child_position({
            let small = small.clone();
            move |_, widget| {
                let small = small.borrow();
                let s = small
                    .as_ref()
                    .filter(|_| widget.is::<gtk4::GraphicsOffload>())?;
                let px = |v: f64| v.round() as i32;
                Some(gdk::Rectangle::new(
                    px(s.at.0),
                    px(s.at.1),
                    px(s.size.0),
                    px(s.size.1),
                ))
            }
        });
        let on_input: OnInput = Rc::default();
        let drag = gtk4::GestureDrag::new();
        drag.connect_drag_begin({
            let small = small.clone();
            move |gesture, _, _| {
                let pressed = pointer(gesture)
                    .is_some_and(|at| small.borrow_mut().as_mut().is_some_and(|s| s.press(at)));
                if !pressed {
                    gesture.set_state(gtk4::EventSequenceState::Denied);
                }
            }
        });
        drag.connect_drag_update({
            let (small, overlay, corners, on_input) = (
                small.clone(),
                overlay.downgrade(),
                corners.clone(),
                on_input.clone(),
            );
            move |gesture, _, _| {
                let (Some(at), Some(overlay)) = (pointer(gesture), overlay.upgrade()) else {
                    return;
                };
                let room = (f64::from(overlay.width()), f64::from(overlay.height()));
                let moved = small.borrow_mut().as_mut().and_then(|s| {
                    let grabbed = s.drag(at, room)?;
                    Some((grabbed, s.at, s.radii))
                });
                let Some((grabbed, at, radii)) = moved else {
                    return;
                };
                if grabbed {
                    round(&corners, radii);
                    emit(&on_input, event("grabbed", None));
                }
                overlay.queue_allocate();
                emit(&on_input, event("moving", Some(at)));
            }
        });
        drag.connect_drag_end({
            let (small, on_input) = (small.clone(), on_input.clone());
            move |_, _, _| {
                let heard = small.borrow_mut().as_mut().and_then(|s| s.release(true));
                if let Some(heard) = heard {
                    emit(&on_input, heard);
                }
            }
        });
        drag.connect_cancel({
            let (small, on_input) = (small.clone(), on_input.clone());
            move |_, _| {
                let heard = small.borrow_mut().as_mut().and_then(|s| s.release(false));
                if let Some(heard) = heard {
                    emit(&on_input, heard);
                }
            }
        });
        offload.add_controller(drag);

        let frames: Frames = Rc::default();
        FRAMES.with(|f| *f.borrow_mut() = Some(frames.clone()));
        let render: Render = Rc::default();
        RENDER.with(|r| *r.borrow_mut() = Some(render.clone()));
        Ok(Self {
            overlay,
            offload,
            picture,
            frames,
            render,
            small,
            corners,
            on_input,
            gliding: Rc::default(),
        })
    }

    pub fn widget(&self) -> &gtk4::Overlay {
        &self.overlay
    }

    pub fn set_page(&self, page: &impl IsA<gtk4::Widget>) {
        self.overlay.set_child(Some(page));
        self.offload.insert_before(&self.overlay, Some(page));
    }

    /// Hooks Wayland HDR surface feedback, direct HDR subsurface, and resize redraws once realised.
    pub fn attach_window(&self, window: &gtk4::Window) {
        WINDOW.with(|w| *w.borrow_mut() = Some(window.clone()));
        let css = gtk4::CssProvider::new();
        css.load_from_string(HDR_SUBSURFACE_CSS);
        gtk4::style_context_add_provider_for_display(
            &WidgetExt::display(window),
            &css,
            gtk4::STYLE_PROVIDER_PRIORITY_APPLICATION + 1,
        );
        let bind = |window: &gtk4::Window| {
            let Some(surface) = window.surface() else {
                return;
            };
            let sub = subsurface::WaylandSubsurface::attach(&surface, || {
                if !IDLE.load(Ordering::SeqCst) {
                    draw_now();
                }
            });
            let has_sub = sub.is_some();
            SUBSURFACE.with(|s| *s.borrow_mut() = sub);
            hdr::attach_surface(&surface, has_sub);
            surface.connect_layout(|_, _, _| {
                if !IDLE.load(Ordering::SeqCst) {
                    glib::idle_add_once(draw_now);
                }
            });
            surface.connect_scale_notify(|_| {
                if !IDLE.load(Ordering::SeqCst) {
                    glib::idle_add_once(draw_now);
                }
            });
        };
        if window.is_realized() {
            bind(window);
        } else {
            window.connect_realize(bind);
        }
    }

    /// Hears clicks and drags on the small video, for the page.
    pub fn on_input(&self, on_input: impl Fn(Outbound) + 'static) {
        *self.on_input.borrow_mut() = Some(Box::new(on_input));
    }

    /// Over the page in `frame`, in the page's pixels; none puts it back beneath, filling the window.
    pub fn frame(&self, frame: Option<VideoFrame>) {
        let mini = frame.is_some();
        MINI_PLAYER.set(mini);
        if mini {
            hide_subsurface();
        }
        hdr::set_direct_subsurface_suspended(mini);
        let next = frame.map(|frame| Small::new(&frame, self.small.borrow().as_ref()));
        round(&self.corners, next.as_ref().map_or((0.0, 0.0), |s| s.radii));
        let lifted = next.as_ref().is_some_and(|s| !s.hidden);
        let gliding = next.as_ref().is_some_and(Small::gliding);
        *self.small.borrow_mut() = next;
        let on_top = self.offload.next_sibling().is_none();
        if let Some(page) = self.overlay.child()
            && lifted != on_top
        {
            if lifted {
                self.offload.insert_after(&self.overlay, Some(&page));
            } else {
                self.offload.insert_before(&self.overlay, Some(&page));
            }
        }
        self.overlay.queue_allocate();
        if !IDLE.load(Ordering::SeqCst) {
            glib::idle_add_once(draw_now);
        }
        if gliding && !self.gliding.replace(true) {
            let (small, overlay, going) = (
                self.small.clone(),
                self.overlay.downgrade(),
                self.gliding.clone(),
            );
            self.offload.add_tick_callback(move |_, _| {
                let more = small.borrow_mut().as_mut().is_some_and(Small::step);
                if let Some(overlay) = overlay.upgrade() {
                    overlay.queue_allocate();
                }
                going.set(more);
                if more {
                    glib::ControlFlow::Continue
                } else {
                    glib::ControlFlow::Break
                }
            });
        }
    }

    pub fn attach(&self, mpv: Arc<Mpv>) {
        hdr::attach_mpv(mpv.clone(), on_hdr_mode);
        MPV.with(|m| *m.borrow_mut() = Some(mpv));
        self.offload.connect_unrealize({
            let (frames, render, picture) = (
                self.frames.clone(),
                self.render.clone(),
                self.picture.clone(),
            );
            move |_| {
                hide_subsurface();
                picture.set_paintable(None::<&gdk::Paintable>);
                if let Some(f) = frames.borrow().as_ref() {
                    f.make_current();
                }
                render.borrow_mut().take();
                if let Some(f) = frames.borrow_mut().as_mut() {
                    f.clear_wl_buffers();
                }
                frames.borrow_mut().take();
                SUBSURFACE.with(|s| s.borrow_mut().take());
            }
        });
    }

    /// The render context goes before mpv, with its OpenGL context current.
    pub fn shutdown(&self) {
        hide_subsurface();
        hdr::shutdown();
        self.picture.set_paintable(None::<&gdk::Paintable>);
        if let Some(f) = self.frames.borrow().as_ref() {
            f.make_current();
        }
        self.render.borrow_mut().take();
        if let Some(f) = self.frames.borrow_mut().as_mut() {
            f.clear_wl_buffers();
        }
        self.frames.borrow_mut().take();
        SUBSURFACE.with(|s| s.borrow_mut().take());
        WINDOW.with(|w| w.borrow_mut().take());
    }

    pub fn resize(&self, _width: u32, _height: u32) {}
}

fn make_render(offload: &gtk4::GraphicsOffload, frames: &Frames, render: &Render, mpv: Arc<Mpv>) {
    let display_gdk = offload.display();
    {
        let mut guard = frames.borrow_mut();
        if guard.is_none() {
            match video::FrameRenderer::new(&display_gdk) {
                Ok(mut f) => {
                    f.set_hdr(HDR_ON.get());
                    *guard = Some(f);
                }
                Err(e) => return log::error!("{e}"),
            }
        }
        if let Some(f) = guard.as_ref() {
            f.make_current();
        }
    }
    let display = native_display(&display_gdk);
    let gl = frames.borrow().as_ref().map(|f| {
        let c = f.context();
        let (major, minor) = c.version();
        format!("{:?} {major}.{minor}", c.api())
    });
    log::info!("mpv render context display={display:?} gl={gl:?}");
    match RenderContext::new(
        mpv,
        get_proc_address,
        std::ptr::null_mut(),
        display,
        render_node(),
        true, // advanced control
        if HDR_ON.get() { 16 } else { 8 },
    ) {
        Ok(mut ctx) => {
            ctx.on_update(|| {
                glib::idle_add_once(update_video);
            });
            *render.borrow_mut() = Some(ctx);
            draw_now();
        }
        Err(e) => log::error!("{e}"),
    }
}

/// Before a file loads, as mpv's video output needs a render context to start. None is kept
/// while nothing plays: one sets up every hardware decoder mpv has, in video memory.
pub fn prepare_video() {
    LOADS.fetch_add(1, Ordering::SeqCst);
    let offload = OFFLOAD.with(|o| o.borrow().clone());
    let frames = FRAMES.with(|f| f.borrow().clone());
    let render = RENDER.with(|r| r.borrow().clone());
    let mpv = MPV.with(|m| m.borrow().clone());
    if let (Some(offload), Some(frames), Some(render), Some(mpv)) = (offload, frames, render, mpv)
        && render.borrow().is_none()
        && offload.is_realized()
    {
        make_render(&offload, &frames, &render, mpv);
    }
}

/// Called on mpv's threads. With no file mpv stops drawing, and its last frame would show where
/// the page is see-through.
pub fn player_idle(idle: bool) {
    IDLE.store(idle, Ordering::SeqCst);
    if !idle {
        return;
    }
    let loads = LOADS.load(Ordering::SeqCst);
    glib::idle_add_once(move || {
        hide_subsurface();
        if let Some(picture) = PICTURE.with(|p| p.borrow().clone()) {
            picture.set_paintable(None::<&gdk::Paintable>);
        }
        glib::timeout_add_local_once(RELEASE_AFTER, move || {
            if !IDLE.load(Ordering::SeqCst) || LOADS.load(Ordering::SeqCst) != loads {
                return;
            }
            let (Some(frames), Some(render)) = (
                FRAMES.with(|f| f.borrow().clone()),
                RENDER.with(|r| r.borrow().clone()),
            ) else {
                return;
            };
            if let Some(f) = frames.borrow().as_ref() {
                f.make_current();
            }
            if render.borrow_mut().take().is_some() {
                log::info!("mpv render context released");
                hide_subsurface();
                if let Some(picture) = PICTURE.with(|p| p.borrow().clone()) {
                    picture.set_paintable(None::<&gdk::Paintable>);
                }
            }
            reclaim_idle_frames(frames, loads);
        });
    });
}

fn reclaim_idle_frames(frames: Frames, loads: u64) {
    if !IDLE.load(Ordering::SeqCst) || LOADS.load(Ordering::SeqCst) != loads {
        return;
    }
    let pending = frames
        .borrow_mut()
        .as_mut()
        .is_some_and(video::FrameRenderer::release_idle);
    if pending {
        glib::timeout_add_local_once(Duration::from_secs(1), move || {
            reclaim_idle_frames(frames, loads);
        });
    }
}

pub fn mpv_options(_video: &VideoSurface) -> Vec<(&'static str, String)> {
    let mut options = vec![
        ("vo", "libmpv".into()),
        ("hwdec", "auto-safe".into()),
        // mpv's default lets picture subtitles reach 1000 nits on an HDR screen.
        ("image-subs-hdr-peak", "sdr".into()),
    ];
    // mpv leaves it off with an FFmpeg before libavformat 63, as only some of its TLS libraries
    // find the system's certificates there. The Flatpak runtime's does.
    if std::path::Path::new("/.flatpak-info").exists() {
        options.push(("tls-verify", "yes".into()));
    } else if let Some(file) = ca_file() {
        // The libs' FFmpeg uses Mbed TLS, which has no certificates of its own.
        options.push(("tls-ca-file", file));
    }
    options
}

fn ca_file() -> Option<String> {
    std::env::var("SSL_CERT_FILE")
        .ok()
        .into_iter()
        .chain(
            [
                "/etc/ssl/certs/ca-certificates.crt",
                "/etc/pki/tls/certs/ca-bundle.crt",
                "/etc/ssl/ca-bundle.pem",
                "/etc/pki/tls/cacert.pem",
                "/etc/pki/ca-trust/extracted/pem/tls-ca-bundle.pem",
                "/etc/ssl/cert.pem",
            ]
            .map(String::from),
        )
        .find(|path| Path::new(path).is_file())
}

thread_local! {
    static AWAKE: RefCell<Option<Awake>> = const { RefCell::new(None) };
}

struct Awake {
    app: gtk4::Application,
    window: gtk4::Window,
    cookie: Option<u32>,
}

/// GTK holds idle off for a window of its application: through Wayland's idle
/// inhibitor where the compositor has one, else through the desktop session.
pub fn keep_awake_for(window: &gtk4::Window) {
    let app = gtk4::Application::new(
        Some("io.github.viren070.aiostreams"),
        gio::ApplicationFlags::NON_UNIQUE,
    );
    if let Err(e) = app.register(None::<&gio::Cancellable>) {
        return log::warn!("keep awake: {e}");
    }
    window.set_application(Some(&app));
    AWAKE.set(Some(Awake {
        app,
        window: window.clone(),
        cookie: None,
    }));
}

/// Called on mpv's thread.
pub fn keep_awake(on: bool) {
    glib::idle_add_once(move || {
        AWAKE.with_borrow_mut(|awake| {
            let Some(awake) = awake else { return };
            match awake.cookie.take() {
                Some(cookie) if !on => awake.app.uninhibit(cookie),
                None if on => {
                    awake.cookie = Some(awake.app.inhibit(
                        Some(&awake.window),
                        gtk4::ApplicationInhibitFlags::IDLE,
                        Some("Playing a video"),
                    ))
                }
                held => awake.cookie = held,
            }
        })
    });
}

pub fn open_external(url: &str) {
    if let Err(e) = std::process::Command::new("xdg-open").arg(url).spawn() {
        log::warn!("xdg-open {url}: {e}");
    }
}

pub fn fatal(message: &str) -> ! {
    log::error!("{message}");
    eprintln!("AIOStreams: {message}");
    std::process::exit(1)
}

/// The computer's name, which Jellyfin apps give as their device.
pub fn device_name() -> String {
    std::fs::read_to_string("/etc/hostname")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| std::env::var("HOSTNAME").ok())
        .unwrap_or_else(|| "Linux".into())
}

/// GNOME's clock setting where its settings portal has one, else the time locale's.
pub fn hours24() -> Option<bool> {
    gnome_clock().or_else(locale_clock)
}

fn gnome_clock() -> Option<bool> {
    let bus = gio::bus_get_sync(gio::BusType::Session, None::<&gio::Cancellable>).ok()?;
    let reply = bus
        .call_sync(
            Some("org.freedesktop.portal.Desktop"),
            "/org/freedesktop/portal/desktop",
            "org.freedesktop.portal.Settings",
            "ReadOne",
            Some(&("org.gnome.desktop.interface", "clock-format").to_variant()),
            None,
            gio::DBusCallFlags::NONE,
            1000,
            None::<&gio::Cancellable>,
        )
        .ok()?;
    match reply.child_value(0).as_variant()?.str()? {
        "24h" => Some(true),
        "12h" => Some(false),
        _ => None,
    }
}

fn locale_clock() -> Option<bool> {
    // SAFETY: the locale made here is freed once its time format is read.
    unsafe {
        let locale = libc::newlocale(libc::LC_TIME_MASK, c"".as_ptr(), std::ptr::null_mut());
        if locale.is_null() {
            return None;
        }
        let format = std::ffi::CStr::from_ptr(libc::nl_langinfo_l(libc::T_FMT, locale))
            .to_string_lossy()
            .into_owned();
        libc::freelocale(locale);
        Some(
            !["%I", "%l", "%r"]
                .iter()
                .any(|twelve| format.contains(twelve)),
        )
    }
}

/// `("2026-09-24", "21:03:04.123")`.
pub fn local_time() -> (String, String) {
    let mut ts: libc::timespec = unsafe { std::mem::zeroed() };
    let mut tm: libc::tm = unsafe { std::mem::zeroed() };
    // SAFETY: both write into the zeroed structs passed.
    unsafe {
        libc::clock_gettime(libc::CLOCK_REALTIME, &mut ts);
        libc::localtime_r(&ts.tv_sec, &mut tm);
    }
    (
        format!(
            "{:04}-{:02}-{:02}",
            tm.tm_year + 1900,
            tm.tm_mon + 1,
            tm.tm_mday
        ),
        format!(
            "{:02}:{:02}:{:02}.{:03}",
            tm.tm_hour,
            tm.tm_min,
            tm.tm_sec,
            ts.tv_nsec / 1_000_000
        ),
    )
}

/// E.g. `Ubuntu 24.04.4 LTS, kernel 6.8.0-45-generic`.
pub fn os_version() -> String {
    let name = std::fs::read_to_string("/etc/os-release")
        .ok()
        .and_then(|s| {
            s.lines()
                .find_map(|l| l.strip_prefix("PRETTY_NAME="))
                .map(|v| v.trim_matches('"').to_string())
        })
        .unwrap_or_else(|| "Linux".into());
    match std::fs::read_to_string("/proc/sys/kernel/osrelease") {
        Ok(kernel) => format!("{name}, kernel {}", kernel.trim()),
        Err(_) => name,
    }
}

/// WebKitGTK 6 aborts when bwrap can't start its sandbox, as where AppArmor blocks user namespaces.
/// The Flatpak's WebKit sandboxes through flatpak-spawn instead.
pub fn check_web_sandbox() {
    const DISABLE: &str = "WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS";
    if Path::new("/.flatpak-info").exists() || std::env::var_os(DISABLE).is_some() {
        return;
    }
    let probe = std::process::Command::new("bwrap")
        .args([
            "--ro-bind",
            "/",
            "/",
            "--unshare-pid",
            "--unshare-uts",
            "true",
        ])
        .stdin(std::process::Stdio::null())
        .output();
    let reason = match probe {
        Ok(out) if out.status.success() => return,
        Ok(out) => String::from_utf8_lossy(&out.stderr).trim().to_string(),
        Err(e) => e.to_string(),
    };
    log::warn!("web sandbox off, bwrap failed: {reason}");
    // SAFETY: set before the web view starts, which is what reads it.
    unsafe { std::env::set_var(DISABLE, "1") };
}

pub fn libmpv_candidates() -> Vec<PathBuf> {
    let mut paths = Vec::new();
    if let Ok(p) = std::env::var("AIOSTREAMS_LIBMPV") {
        paths.push(PathBuf::from(p));
    }
    if let Some(dir) = std::env::current_exe()
        .ok()
        .and_then(|e| e.parent().map(PathBuf::from))
    {
        paths.push(dir.join("libmpv.so.2"));
    }
    if cfg!(debug_assertions) {
        paths.push(
            PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .join("../vendor")
                .join(format!("linux-{}", std::env::consts::ARCH))
                .join("libmpv.so.2"),
        );
    }
    for dir in [
        "/app/lib",
        "/usr/lib/x86_64-linux-gnu",
        "/usr/lib/aarch64-linux-gnu",
        "/usr/lib64",
        "/usr/lib",
    ] {
        paths.push(Path::new(dir).join("libmpv.so.2"));
    }
    paths
}
