//! Offscreen OpenGL FBO ring buffer for libmpv, backed by explicit-modifier GBM
//! DMA-BUFs (`GdkDmabufTextureBuilder` + `GtkGraphicsOffload`) for zero-copy
//! Vulkan/Wayland HDR presentation, with `GdkGLTextureBuilder` fallback.

use std::ffi::{c_int, c_uint, c_void};
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
use std::ptr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, OnceLock};

use aiostreams_desktop_core::render::RenderContext;
use gtk4::gdk;
use gtk4::prelude::*;
use libloading::Library;

use super::subsurface::{
    CommitOutcome, DmabufPlane, SurfaceRect, WaylandSubsurface, WlDmabufBuffer,
};
use super::{get_proc_address, gl, hdr, render_node};

#[derive(Clone, Copy, PartialEq, Eq)]
enum RenderPath {
    WaylandSubsurface,
    Dmabuf,
    Gl,
}

/// Result of drawing one video frame: either presented directly on our Wayland HDR subsurface
/// or wrapped in a `GdkTexture` for `GtkPicture`.
pub enum FrameOutput {
    Texture(gdk::Texture),
    WaylandSubsurface { parent_needs_commit: bool },
}

const GL_TEXTURE_2D: u32 = 0x0DE1;
const GL_RGBA: u32 = 0x1908;
const GL_UNSIGNED_BYTE: u32 = 0x1401;
const GL_HALF_FLOAT: u32 = 0x140B;
const GL_RGBA8: u32 = 0x8058;
const GL_RGB10_A2: u32 = 0x8059;
const GL_RGBA16F: u32 = 0x881A;
const GL_TEXTURE_MAG_FILTER: u32 = 0x2800;
const GL_TEXTURE_MIN_FILTER: u32 = 0x2801;
const GL_TEXTURE_WRAP_S: u32 = 0x2802;
const GL_TEXTURE_WRAP_T: u32 = 0x2803;
const GL_LINEAR: i32 = 0x2601;
const GL_CLAMP_TO_EDGE: i32 = 0x812F;
const GL_FRAMEBUFFER: u32 = 0x8D40;
const GL_COLOR_ATTACHMENT0: u32 = 0x8CE0;
const GL_FRAMEBUFFER_COMPLETE: u32 = 0x8CD5;
const GL_SYNC_GPU_COMMANDS_COMPLETE: u32 = 0x9117;

const EGL_NONE: c_int = 0x3038;
const EGL_WIDTH: c_int = 0x3057;
const EGL_HEIGHT: c_int = 0x3056;
const EGL_GL_TEXTURE_2D_KHR: u32 = 0x30B1;
const EGL_LINUX_DMA_BUF_EXT: u32 = 0x3270;
const EGL_LINUX_DRM_FOURCC_EXT: c_int = 0x3271;
const EGL_DMA_BUF_PLANE0_FD_EXT: c_int = 0x3272;
const EGL_DMA_BUF_PLANE0_OFFSET_EXT: c_int = 0x3273;
const EGL_DMA_BUF_PLANE0_PITCH_EXT: c_int = 0x3274;
const EGL_DMA_BUF_PLANE1_FD_EXT: c_int = 0x3275;
const EGL_DMA_BUF_PLANE1_OFFSET_EXT: c_int = 0x3276;
const EGL_DMA_BUF_PLANE1_PITCH_EXT: c_int = 0x3277;
const EGL_DMA_BUF_PLANE2_FD_EXT: c_int = 0x3278;
const EGL_DMA_BUF_PLANE2_OFFSET_EXT: c_int = 0x3279;
const EGL_DMA_BUF_PLANE2_PITCH_EXT: c_int = 0x327A;
const EGL_DMA_BUF_PLANE3_FD_EXT: c_int = 0x3440;
const EGL_DMA_BUF_PLANE3_OFFSET_EXT: c_int = 0x3441;
const EGL_DMA_BUF_PLANE3_PITCH_EXT: c_int = 0x3442;
const EGL_DMA_BUF_PLANE0_MODIFIER_LO_EXT: c_int = 0x3443;
const EGL_DMA_BUF_PLANE0_MODIFIER_HI_EXT: c_int = 0x3444;
const EGL_DMA_BUF_PLANE1_MODIFIER_LO_EXT: c_int = 0x3445;
const EGL_DMA_BUF_PLANE1_MODIFIER_HI_EXT: c_int = 0x3446;
const EGL_DMA_BUF_PLANE2_MODIFIER_LO_EXT: c_int = 0x3447;
const EGL_DMA_BUF_PLANE2_MODIFIER_HI_EXT: c_int = 0x3448;
const EGL_DMA_BUF_PLANE3_MODIFIER_LO_EXT: c_int = 0x3449;
const EGL_DMA_BUF_PLANE3_MODIFIER_HI_EXT: c_int = 0x344A;

const DRM_FORMAT_ABGR8888: u32 = u32::from_le_bytes(*b"AB24");
const DRM_FORMAT_ABGR2101010: u32 = u32::from_le_bytes(*b"AB30");
const DRM_FORMAT_ABGR16161616F: u32 = u32::from_le_bytes(*b"AB4H");
const DRM_FORMAT_MOD_INVALID: u64 = 0x00ff_ffff_ffff_ffff;

const GBM_BO_USE_RENDERING: u32 = 1 << 2;
const MAX_SLOTS: usize = 6;

type GlGenFn = unsafe extern "C" fn(c_int, *mut c_uint);
type GlDeleteFn = unsafe extern "C" fn(c_int, *const c_uint);
type GlBindFn = unsafe extern "C" fn(u32, c_uint);
type GlTexParameteriFn = unsafe extern "C" fn(u32, u32, c_int);
type GlTexImage2DFn =
    unsafe extern "C" fn(u32, c_int, c_int, c_int, c_int, c_int, u32, u32, *const c_void);
type GlFramebufferTexture2DFn = unsafe extern "C" fn(u32, u32, u32, c_uint, c_int);
type GlCheckFramebufferStatusFn = unsafe extern "C" fn(u32) -> u32;
type GlFlushFn = unsafe extern "C" fn();
type GlFenceSyncFn = unsafe extern "C" fn(u32, u32) -> *mut c_void;
type GlDeleteSyncFn = unsafe extern "C" fn(*mut c_void);
type GlEglImageTargetTex2DFn = unsafe extern "C" fn(u32, *mut c_void);

type EglCreateImageKhrFn =
    unsafe extern "C" fn(*mut c_void, *mut c_void, u32, *mut c_void, *const c_int) -> *mut c_void;
type EglDestroyImageKhrFn = unsafe extern "C" fn(*mut c_void, *mut c_void) -> u32;
type EglExportDmabufQueryFn =
    unsafe extern "C" fn(*mut c_void, *mut c_void, *mut c_int, *mut c_int, *mut u64) -> u32;
type EglExportDmabufFn =
    unsafe extern "C" fn(*mut c_void, *mut c_void, *mut c_int, *mut c_int, *mut c_int) -> u32;

struct GlProcs {
    gen_textures: GlGenFn,
    delete_textures: GlDeleteFn,
    bind_texture: GlBindFn,
    tex_parameteri: GlTexParameteriFn,
    tex_image_2d: GlTexImage2DFn,
    gen_framebuffers: GlGenFn,
    delete_framebuffers: GlDeleteFn,
    bind_framebuffer: GlBindFn,
    framebuffer_texture_2d: GlFramebufferTexture2DFn,
    check_framebuffer_status: GlCheckFramebufferStatusFn,
    flush: GlFlushFn,
    fence_sync: Option<GlFenceSyncFn>,
    delete_sync: Option<GlDeleteSyncFn>,
    egl_image_target_tex_2d: Option<GlEglImageTargetTex2DFn>,
    egl_create_image: Option<EglCreateImageKhrFn>,
    egl_destroy_image: Option<EglDestroyImageKhrFn>,
    egl_export_query: Option<EglExportDmabufQueryFn>,
    egl_export_dmabuf: Option<EglExportDmabufFn>,
    _fallback_libs: Vec<Library>,
}

// SAFETY: plain C function pointers looked up for the process's GL/EGL stack.
unsafe impl Send for GlProcs {}
unsafe impl Sync for GlProcs {}

fn gl_procs() -> Option<&'static GlProcs> {
    static PROCS: OnceLock<Option<GlProcs>> = OnceLock::new();
    PROCS
        .get_or_init(|| {
            let mut fallback_libs = Vec::new();
            for name in ["libGL.so.1", "libGLESv2.so.2"] {
                if let Ok(lib) = unsafe { Library::new(name) } {
                    fallback_libs.push(lib);
                }
            }
            let lookup = |name: &std::ffi::CStr| -> *mut c_void {
                let p = unsafe { get_proc_address(ptr::null_mut(), name.as_ptr()) };
                if !p.is_null() {
                    return p;
                }
                for lib in &fallback_libs {
                    if let Ok(sym) = unsafe { lib.get::<*mut c_void>(name.to_bytes_with_nul()) } {
                        let ptr = *sym;
                        if !ptr.is_null() {
                            return ptr;
                        }
                    }
                }
                ptr::null_mut()
            };
            macro_rules! req {
                ($sym:literal, $ty:ty) => {{
                    let p = lookup($sym);
                    if p.is_null() {
                        log::error!("OpenGL missing symbol {:?}", $sym);
                        return None;
                    }
                    unsafe { std::mem::transmute::<*mut c_void, $ty>(p) }
                }};
            }
            macro_rules! opt {
                ($sym:literal, $ty:ty) => {{
                    let p = lookup($sym);
                    (!p.is_null()).then(|| unsafe { std::mem::transmute::<*mut c_void, $ty>(p) })
                }};
            }
            Some(GlProcs {
                gen_textures: req!(c"glGenTextures", GlGenFn),
                delete_textures: req!(c"glDeleteTextures", GlDeleteFn),
                bind_texture: req!(c"glBindTexture", GlBindFn),
                tex_parameteri: req!(c"glTexParameteri", GlTexParameteriFn),
                tex_image_2d: req!(c"glTexImage2D", GlTexImage2DFn),
                gen_framebuffers: req!(c"glGenFramebuffers", GlGenFn),
                delete_framebuffers: req!(c"glDeleteFramebuffers", GlDeleteFn),
                bind_framebuffer: req!(c"glBindFramebuffer", GlBindFn),
                framebuffer_texture_2d: req!(c"glFramebufferTexture2D", GlFramebufferTexture2DFn),
                check_framebuffer_status: req!(
                    c"glCheckFramebufferStatus",
                    GlCheckFramebufferStatusFn
                ),
                flush: req!(c"glFlush", GlFlushFn),
                fence_sync: opt!(c"glFenceSync", GlFenceSyncFn),
                delete_sync: opt!(c"glDeleteSync", GlDeleteSyncFn),
                egl_image_target_tex_2d: opt!(
                    c"glEGLImageTargetTexture2DOES",
                    GlEglImageTargetTex2DFn
                ),
                egl_create_image: opt!(c"eglCreateImageKHR", EglCreateImageKhrFn),
                egl_destroy_image: opt!(c"eglDestroyImageKHR", EglDestroyImageKhrFn),
                egl_export_query: opt!(c"eglExportDMABUFImageQueryMESA", EglExportDmabufQueryFn),
                egl_export_dmabuf: opt!(c"eglExportDMABUFImageMESA", EglExportDmabufFn),
                _fallback_libs: fallback_libs,
            })
        })
        .as_ref()
}

// ---------------------------------------------------------------------------
// libgbm dynamic loader (allocates DMA-BUFs with explicit DRM format modifiers
// so GTK4's Vulkan renderer & Wayland offload import them zero-copy)
// ---------------------------------------------------------------------------

struct GbmApi {
    create_device: unsafe extern "C" fn(c_int) -> *mut c_void,
    device_destroy: unsafe extern "C" fn(*mut c_void),
    bo_create_with_modifiers2: Option<
        unsafe extern "C" fn(*mut c_void, u32, u32, u32, *const u64, c_uint, u32) -> *mut c_void,
    >,
    bo_create_with_modifiers:
        unsafe extern "C" fn(*mut c_void, u32, u32, u32, *const u64, c_uint) -> *mut c_void,
    bo_destroy: unsafe extern "C" fn(*mut c_void),
    bo_get_modifier: unsafe extern "C" fn(*mut c_void) -> u64,
    bo_get_plane_count: unsafe extern "C" fn(*mut c_void) -> c_int,
    bo_get_stride_for_plane: unsafe extern "C" fn(*mut c_void, c_int) -> u32,
    bo_get_offset: unsafe extern "C" fn(*mut c_void, c_int) -> u32,
    bo_get_fd: unsafe extern "C" fn(*mut c_void) -> c_int,
    bo_get_fd_for_plane: Option<unsafe extern "C" fn(*mut c_void, c_int) -> c_int>,
    _lib: Library,
}

// SAFETY: plain C function pointers from `libgbm.so.1`.
unsafe impl Send for GbmApi {}
unsafe impl Sync for GbmApi {}

fn gbm_api() -> Option<&'static GbmApi> {
    static GBM: OnceLock<Option<GbmApi>> = OnceLock::new();
    GBM.get_or_init(|| {
        // SAFETY: system library with no initialisers depending on us.
        let lib = unsafe { Library::new("libgbm.so.1") }.ok()?;
        unsafe {
            Some(GbmApi {
                create_device: *lib.get(b"gbm_create_device\0").ok()?,
                device_destroy: *lib.get(b"gbm_device_destroy\0").ok()?,
                bo_create_with_modifiers2: lib
                    .get(b"gbm_bo_create_with_modifiers2\0")
                    .ok()
                    .map(|s| *s),
                bo_create_with_modifiers: *lib.get(b"gbm_bo_create_with_modifiers\0").ok()?,
                bo_destroy: *lib.get(b"gbm_bo_destroy\0").ok()?,
                bo_get_modifier: *lib.get(b"gbm_bo_get_modifier\0").ok()?,
                bo_get_plane_count: *lib.get(b"gbm_bo_get_plane_count\0").ok()?,
                bo_get_stride_for_plane: *lib.get(b"gbm_bo_get_stride_for_plane\0").ok()?,
                bo_get_offset: *lib.get(b"gbm_bo_get_offset\0").ok()?,
                bo_get_fd: *lib.get(b"gbm_bo_get_fd\0").ok()?,
                bo_get_fd_for_plane: lib.get(b"gbm_bo_get_fd_for_plane\0").ok().map(|s| *s),
                _lib: lib,
            })
        }
    })
    .as_ref()
}

struct GbmDevice {
    api: &'static GbmApi,
    dev: *mut c_void,
    _fd: OwnedFd,
}

impl GbmDevice {
    fn open() -> Option<Self> {
        let api = gbm_api()?;
        let raw_fd = render_node()?;
        // SAFETY: `dup` creates an independent fd closed after `gbm_device_destroy`.
        let dup_fd = unsafe { libc::fcntl(raw_fd, libc::F_DUPFD_CLOEXEC, 0) };
        if dup_fd < 0 {
            return None;
        }
        let fd = unsafe { OwnedFd::from_raw_fd(dup_fd) };
        let dev = unsafe { (api.create_device)(fd.as_raw_fd()) };
        if dev.is_null() {
            return None;
        }
        Some(Self { api, dev, _fd: fd })
    }
}

impl Drop for GbmDevice {
    fn drop(&mut self) {
        unsafe { (self.api.device_destroy)(self.dev) };
    }
}

struct DmabufExport {
    egl_display: *mut c_void,
    egl_image: *mut c_void,
    gbm_bo: Option<(&'static GbmApi, *mut c_void)>,
    fourcc: u32,
    modifier: u64,
    fds: Vec<OwnedFd>,
    strides: Vec<u32>,
    offsets: Vec<u32>,
}

impl DmabufExport {
    /// Allocates a GBM buffer with an explicit DRM modifier accepted by `display.dmabuf_formats()`
    /// and imports it into an EGLImage (so GL renders into it and Vulkan/Wayland read it zero-copy).
    fn create_gbm(
        gbm: &GbmDevice,
        procs: &GlProcs,
        display: &gdk::Display,
        width: i32,
        height: i32,
        fourcc: u32,
    ) -> Option<Self> {
        let (create_image, destroy_image) = (procs.egl_create_image?, procs.egl_destroy_image?);
        let egl_display = unsafe { gl().egl_display?() };
        if egl_display.is_null() {
            return None;
        }
        let formats = display.dmabuf_formats();
        let mut modifiers = Vec::new();
        for i in 0..formats.n_formats() {
            let (f, m) = formats.format(i);
            if f == fourcc && m != DRM_FORMAT_MOD_INVALID {
                modifiers.push(m);
            }
        }
        if modifiers.is_empty() {
            return None;
        }

        let bo = unsafe {
            match gbm.api.bo_create_with_modifiers2 {
                Some(create2) => create2(
                    gbm.dev,
                    width as u32,
                    height as u32,
                    fourcc,
                    modifiers.as_ptr(),
                    modifiers.len() as c_uint,
                    GBM_BO_USE_RENDERING,
                ),
                None => (gbm.api.bo_create_with_modifiers)(
                    gbm.dev,
                    width as u32,
                    height as u32,
                    fourcc,
                    modifiers.as_ptr(),
                    modifiers.len() as c_uint,
                ),
            }
        };
        if bo.is_null() {
            return None;
        }
        let modifier = unsafe { (gbm.api.bo_get_modifier)(bo) };
        let n_planes = unsafe { (gbm.api.bo_get_plane_count)(bo) };
        if modifier == DRM_FORMAT_MOD_INVALID
            || !(1..=4).contains(&n_planes)
            || !formats.contains(fourcc, modifier)
        {
            unsafe { (gbm.api.bo_destroy)(bo) };
            return None;
        }

        let n = n_planes as usize;
        let mut fds = Vec::with_capacity(n);
        let mut strides = Vec::with_capacity(n);
        let mut offsets = Vec::with_capacity(n);
        for p in 0..n {
            let raw_fd = unsafe {
                match gbm.api.bo_get_fd_for_plane {
                    Some(get_plane) => get_plane(bo, p as c_int),
                    None if p == 0 => (gbm.api.bo_get_fd)(bo),
                    None => -1,
                }
            };
            let stride = unsafe { (gbm.api.bo_get_stride_for_plane)(bo, p as c_int) };
            let offset = unsafe { (gbm.api.bo_get_offset)(bo, p as c_int) };
            if raw_fd < 0 || stride == 0 {
                unsafe { (gbm.api.bo_destroy)(bo) };
                return None;
            }
            fds.push(unsafe { OwnedFd::from_raw_fd(raw_fd) });
            strides.push(stride);
            offsets.push(offset);
        }

        const FD_KEYS: [c_int; 4] = [
            EGL_DMA_BUF_PLANE0_FD_EXT,
            EGL_DMA_BUF_PLANE1_FD_EXT,
            EGL_DMA_BUF_PLANE2_FD_EXT,
            EGL_DMA_BUF_PLANE3_FD_EXT,
        ];
        const OFF_KEYS: [c_int; 4] = [
            EGL_DMA_BUF_PLANE0_OFFSET_EXT,
            EGL_DMA_BUF_PLANE1_OFFSET_EXT,
            EGL_DMA_BUF_PLANE2_OFFSET_EXT,
            EGL_DMA_BUF_PLANE3_OFFSET_EXT,
        ];
        const STRIDE_KEYS: [c_int; 4] = [
            EGL_DMA_BUF_PLANE0_PITCH_EXT,
            EGL_DMA_BUF_PLANE1_PITCH_EXT,
            EGL_DMA_BUF_PLANE2_PITCH_EXT,
            EGL_DMA_BUF_PLANE3_PITCH_EXT,
        ];
        const MOD_LO_KEYS: [c_int; 4] = [
            EGL_DMA_BUF_PLANE0_MODIFIER_LO_EXT,
            EGL_DMA_BUF_PLANE1_MODIFIER_LO_EXT,
            EGL_DMA_BUF_PLANE2_MODIFIER_LO_EXT,
            EGL_DMA_BUF_PLANE3_MODIFIER_LO_EXT,
        ];
        const MOD_HI_KEYS: [c_int; 4] = [
            EGL_DMA_BUF_PLANE0_MODIFIER_HI_EXT,
            EGL_DMA_BUF_PLANE1_MODIFIER_HI_EXT,
            EGL_DMA_BUF_PLANE2_MODIFIER_HI_EXT,
            EGL_DMA_BUF_PLANE3_MODIFIER_HI_EXT,
        ];

        let mut attrs = Vec::with_capacity(7 + n * 10);
        attrs.extend_from_slice(&[
            EGL_WIDTH,
            width,
            EGL_HEIGHT,
            height,
            EGL_LINUX_DRM_FOURCC_EXT,
            fourcc as c_int,
        ]);
        let mod_lo = (modifier & 0xffff_ffff) as u32 as c_int;
        let mod_hi = (modifier >> 32) as u32 as c_int;
        for p in 0..n {
            attrs.extend_from_slice(&[
                FD_KEYS[p],
                fds[p].as_raw_fd(),
                OFF_KEYS[p],
                offsets[p] as c_int,
                STRIDE_KEYS[p],
                strides[p] as c_int,
                MOD_LO_KEYS[p],
                mod_lo,
                MOD_HI_KEYS[p],
                mod_hi,
            ]);
        }
        attrs.push(EGL_NONE);

        // SAFETY: EGL_LINUX_DMA_BUF_EXT with null context & buffer, terminated by EGL_NONE.
        let image = unsafe {
            create_image(
                egl_display,
                ptr::null_mut(),
                EGL_LINUX_DMA_BUF_EXT,
                ptr::null_mut(),
                attrs.as_ptr(),
            )
        };
        if image.is_null() {
            unsafe { (gbm.api.bo_destroy)(bo) };
            return None;
        }
        let _ = destroy_image;
        Some(Self {
            egl_display,
            egl_image: image,
            gbm_bo: Some((gbm.api, bo)),
            fourcc,
            modifier,
            fds,
            strides,
            offsets,
        })
    }

    /// Exports an existing GL texture as a DMA-BUF, rejecting `DRM_FORMAT_MOD_INVALID`
    /// which GTK4's Vulkan renderer cannot import zero-copy (forcing slow CPU readback).
    fn export_gl_texture(procs: &GlProcs, display: &gdk::Display, tex: u32) -> Option<Self> {
        let (create_image, destroy_image, query, export) = (
            procs.egl_create_image?,
            procs.egl_destroy_image?,
            procs.egl_export_query?,
            procs.egl_export_dmabuf?,
        );
        let gl = gl();
        let (egl_display, egl_context) = unsafe {
            let dpy = gl.egl_display?();
            let ctx = gl.egl_current?();
            if dpy.is_null() || ctx.is_null() {
                return None;
            }
            (dpy, ctx)
        };
        let image = unsafe {
            create_image(
                egl_display,
                egl_context,
                EGL_GL_TEXTURE_2D_KHR,
                tex as usize as *mut c_void,
                ptr::null(),
            )
        };
        if image.is_null() {
            return None;
        }
        let mut fourcc: c_int = 0;
        let mut num_planes: c_int = 0;
        let mut modifiers = [0u64; 4];
        let ok = unsafe {
            query(
                egl_display,
                image,
                &mut fourcc,
                &mut num_planes,
                modifiers.as_mut_ptr(),
            )
        };
        if ok == 0 || !(1..=4).contains(&num_planes) {
            unsafe { destroy_image(egl_display, image) };
            return None;
        }
        let n = num_planes as usize;
        let modifier = modifiers[0];
        if modifier == DRM_FORMAT_MOD_INVALID || modifiers[..n].iter().any(|&m| m != modifier) {
            unsafe { destroy_image(egl_display, image) };
            return None;
        }
        let fourcc_u32 = fourcc as u32;
        if !display.dmabuf_formats().contains(fourcc_u32, modifier) {
            unsafe { destroy_image(egl_display, image) };
            return None;
        }
        let mut raw_fds = [-1 as c_int; 4];
        let mut raw_strides = [0 as c_int; 4];
        let mut raw_offsets = [0 as c_int; 4];
        let ok = unsafe {
            export(
                egl_display,
                image,
                raw_fds.as_mut_ptr(),
                raw_strides.as_mut_ptr(),
                raw_offsets.as_mut_ptr(),
            )
        };
        if ok == 0 {
            unsafe { destroy_image(egl_display, image) };
            return None;
        }
        let mut fds = Vec::with_capacity(n);
        let mut strides = Vec::with_capacity(n);
        let mut offsets = Vec::with_capacity(n);
        for i in 0..n {
            if raw_fds[i] < 0 || raw_strides[i] <= 0 || raw_offsets[i] < 0 {
                for &fd in &raw_fds[i..n] {
                    if fd >= 0 {
                        unsafe { libc::close(fd) };
                    }
                }
                unsafe { destroy_image(egl_display, image) };
                return None;
            }
            fds.push(unsafe { OwnedFd::from_raw_fd(raw_fds[i]) });
            strides.push(raw_strides[i] as u32);
            offsets.push(raw_offsets[i] as u32);
        }
        Some(Self {
            egl_display,
            egl_image: image,
            gbm_bo: None,
            fourcc: fourcc_u32,
            modifier,
            fds,
            strides,
            offsets,
        })
    }
}

impl Drop for DmabufExport {
    fn drop(&mut self) {
        if let Some(destroy) = gl_procs().and_then(|p| p.egl_destroy_image) {
            unsafe { destroy(self.egl_display, self.egl_image) };
        }
        self.fds.clear();
        if let Some((api, bo)) = self.gbm_bo.take() {
            unsafe { (api.bo_destroy)(bo) };
        }
    }
}

struct Slot {
    tex: u32,
    fbo: u32,
    width: i32,
    height: i32,
    hdr: bool,
    internal_format: i32,
    depth: i32,
    dmabuf: Option<DmabufExport>,
    wl_buffer: Option<WlDmabufBuffer>,
    pending_sync: Option<*mut c_void>,
    in_use: Arc<AtomicBool>,
}

#[derive(Clone, Copy)]
struct GbmFormat {
    fourcc: u32,
    internal_format: u32,
    depth: i32,
    hdr: bool,
}

const GBM_RGBA16F: GbmFormat = GbmFormat {
    fourcc: DRM_FORMAT_ABGR16161616F,
    internal_format: GL_RGBA16F,
    depth: 16,
    hdr: true,
};
const GBM_RGB10A2: GbmFormat = GbmFormat {
    fourcc: DRM_FORMAT_ABGR2101010,
    internal_format: GL_RGB10_A2,
    depth: 10,
    hdr: true,
};
const GBM_RGBA8: GbmFormat = GbmFormat {
    fourcc: DRM_FORMAT_ABGR8888,
    internal_format: GL_RGBA8,
    depth: 8,
    hdr: false,
};

impl Slot {
    fn create_from_gbm(
        gbm: &GbmDevice,
        procs: &GlProcs,
        display: &gdk::Display,
        width: i32,
        height: i32,
        fmt: GbmFormat,
    ) -> Option<Self> {
        let target_tex = procs.egl_image_target_tex_2d?;
        let dmabuf = DmabufExport::create_gbm(gbm, procs, display, width, height, fmt.fourcc)?;
        let mut tex = 0u32;
        let mut fbo = 0u32;
        let complete = unsafe {
            (procs.gen_textures)(1, &mut tex);
            (procs.bind_texture)(GL_TEXTURE_2D, tex);
            (procs.tex_parameteri)(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
            (procs.tex_parameteri)(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
            (procs.tex_parameteri)(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
            (procs.tex_parameteri)(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
            target_tex(GL_TEXTURE_2D, dmabuf.egl_image);
            (procs.gen_framebuffers)(1, &mut fbo);
            (procs.bind_framebuffer)(GL_FRAMEBUFFER, fbo);
            (procs.framebuffer_texture_2d)(
                GL_FRAMEBUFFER,
                GL_COLOR_ATTACHMENT0,
                GL_TEXTURE_2D,
                tex,
                0,
            );
            let ok = (procs.check_framebuffer_status)(GL_FRAMEBUFFER) == GL_FRAMEBUFFER_COMPLETE;
            (procs.bind_framebuffer)(GL_FRAMEBUFFER, 0);
            (procs.bind_texture)(GL_TEXTURE_2D, 0);
            ok
        };
        if !complete {
            unsafe {
                (procs.delete_framebuffers)(1, &fbo);
                (procs.delete_textures)(1, &tex);
            }
            return None;
        }
        Some(Self {
            tex,
            fbo,
            width,
            height,
            hdr: fmt.hdr,
            internal_format: fmt.internal_format as i32,
            depth: fmt.depth,
            dmabuf: Some(dmabuf),
            wl_buffer: None,
            pending_sync: None,
            in_use: Arc::new(AtomicBool::new(false)),
        })
    }

    fn create(
        gbm: Option<&GbmDevice>,
        procs: &GlProcs,
        display: &gdk::Display,
        width: i32,
        height: i32,
        want_hdr: bool,
        allow_dmabuf: bool,
    ) -> Option<Self> {
        // Primary path: explicit-modifier GBM DMA-BUF (zero-copy in GTK Vulkan & Wayland offload).
        if allow_dmabuf && let Some(gbm) = gbm {
            let candidates: &[GbmFormat] = if want_hdr {
                &[GBM_RGBA16F, GBM_RGB10A2]
            } else {
                &[GBM_RGBA8]
            };
            for &fmt in candidates {
                if let Some(slot) = Self::create_from_gbm(gbm, procs, display, width, height, fmt) {
                    return Some(slot);
                }
            }
        }

        // Fallback path: plain GL texture (+ explicit-modifier EGL export if supported, else GdkGLTexture).
        let mut tex = 0u32;
        let mut fbo = 0u32;
        let (mut hdr, mut internal_format, mut ty, mut depth) = if want_hdr {
            (true, GL_RGBA16F, GL_HALF_FLOAT, 16)
        } else {
            (false, GL_RGBA8, GL_UNSIGNED_BYTE, 8)
        };
        unsafe {
            (procs.gen_textures)(1, &mut tex);
            (procs.bind_texture)(GL_TEXTURE_2D, tex);
            (procs.tex_parameteri)(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
            (procs.tex_parameteri)(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
            (procs.tex_parameteri)(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
            (procs.tex_parameteri)(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
            (procs.tex_image_2d)(
                GL_TEXTURE_2D,
                0,
                internal_format as c_int,
                width,
                height,
                0,
                GL_RGBA,
                ty,
                ptr::null(),
            );
            (procs.gen_framebuffers)(1, &mut fbo);
            (procs.bind_framebuffer)(GL_FRAMEBUFFER, fbo);
            (procs.framebuffer_texture_2d)(
                GL_FRAMEBUFFER,
                GL_COLOR_ATTACHMENT0,
                GL_TEXTURE_2D,
                tex,
                0,
            );
            let mut status = (procs.check_framebuffer_status)(GL_FRAMEBUFFER);
            if status != GL_FRAMEBUFFER_COMPLETE && hdr {
                log::warn!("GL_RGBA16F FBO incomplete (0x{status:x}); falling back to GL_RGBA8");
                hdr = false;
                internal_format = GL_RGBA8;
                ty = GL_UNSIGNED_BYTE;
                depth = 8;
                (procs.tex_image_2d)(
                    GL_TEXTURE_2D,
                    0,
                    internal_format as c_int,
                    width,
                    height,
                    0,
                    GL_RGBA,
                    ty,
                    ptr::null(),
                );
                status = (procs.check_framebuffer_status)(GL_FRAMEBUFFER);
            }
            (procs.bind_framebuffer)(GL_FRAMEBUFFER, 0);
            (procs.bind_texture)(GL_TEXTURE_2D, 0);
            if status != GL_FRAMEBUFFER_COMPLETE {
                log::error!("offscreen FBO incomplete (0x{status:x})");
                (procs.delete_framebuffers)(1, &fbo);
                (procs.delete_textures)(1, &tex);
                return None;
            }
        }
        let dmabuf = allow_dmabuf
            .then(|| DmabufExport::export_gl_texture(procs, display, tex))
            .flatten();
        Some(Self {
            tex,
            fbo,
            width,
            height,
            hdr,
            internal_format: internal_format as i32,
            depth,
            dmabuf,
            wl_buffer: None,
            pending_sync: None,
            in_use: Arc::new(AtomicBool::new(false)),
        })
    }

    fn clear_sync(&mut self, procs: &GlProcs) {
        if let (Some(sync), Some(delete_sync)) = (self.pending_sync.take(), procs.delete_sync) {
            unsafe { delete_sync(sync) };
        }
    }

    fn destroy(mut self, procs: &GlProcs) {
        self.clear_sync(procs);
        self.wl_buffer.take();
        self.dmabuf.take();
        unsafe {
            (procs.delete_framebuffers)(1, &self.fbo);
            (procs.delete_textures)(1, &self.tex);
        }
    }
}

/// Manages the offscreen `GdkGLContext` and ring-buffered FBOs that mpv draws into.
pub struct FrameRenderer {
    context: gdk::GLContext,
    gbm: Option<GbmDevice>,
    slots: Vec<Slot>,
    retired: Vec<Slot>,
    hdr: bool,
    fbo_16f_supported: bool,
    dmabuf_enabled: bool,
    gtk_dmabuf_enabled: bool,
    logged_path: Option<(RenderPath, bool, i32, u64)>,
}

impl FrameRenderer {
    pub fn new(display: &gdk::Display) -> Result<Self, String> {
        // Prefer desktop OpenGL (4.x) so libplacebo's gpu-next backend gets compute shaders
        // for `hdr-compute-peak` dynamic peak detection; on GLES 3.2 libplacebo disables compute
        // queues and falls back to static mastering peaks, dimming dark HDR scenes under spline.
        let context = {
            let gl = display
                .create_gl_context()
                .map_err(|e| format!("could not create OpenGL context: {e}"))?;
            gl.set_allowed_apis(gdk::GLAPI::GL);
            if gl.realize().is_ok() {
                gl
            } else {
                let any = display
                    .create_gl_context()
                    .map_err(|e| format!("could not create OpenGL context: {e}"))?;
                any.realize()
                    .map_err(|e| format!("could not realise OpenGL context: {e}"))?;
                any
            }
        };
        context.make_current();
        let dmabuf_enabled = std::env::var("AIOSTREAMS_LINUX_DMABUF")
            .ok()
            .is_none_or(|v| !matches!(v.trim(), "0" | "false" | "no" | "off"));
        let gbm = dmabuf_enabled.then(GbmDevice::open).flatten();
        Ok(Self {
            context,
            gbm,
            slots: Vec::new(),
            retired: Vec::new(),
            hdr: false,
            fbo_16f_supported: true,
            dmabuf_enabled,
            gtk_dmabuf_enabled: dmabuf_enabled,
            logged_path: None,
        })
    }

    pub fn context(&self) -> &gdk::GLContext {
        &self.context
    }

    pub fn make_current(&self) {
        self.context.make_current();
    }

    pub fn set_hdr(&mut self, on: bool) -> bool {
        if self.hdr == on {
            return false;
        }
        self.hdr = on;
        self.retire_all();
        true
    }

    fn retire_all(&mut self) {
        self.retired.append(&mut self.slots);
    }

    fn gc_retired(&mut self, procs: &GlProcs) {
        let mut i = 0;
        while i < self.retired.len() {
            if !self.retired[i].in_use.load(Ordering::Acquire) {
                let slot = self.retired.swap_remove(i);
                slot.destroy(procs);
            } else {
                i += 1;
            }
        }
    }

    /// Retires active slots and frees any no longer held by GTK/Wayland.
    /// Returns `true` when retired slots are still awaiting GTK release.
    pub fn release_idle(&mut self) -> bool {
        self.retire_all();
        self.context.make_current();
        if let Some(procs) = gl_procs() {
            self.gc_retired(procs);
        }
        !self.retired.is_empty()
    }

    /// Destroys all cached Wayland `wl_buffer` proxies before the Wayland queue is torn down.
    pub fn clear_wl_buffers(&mut self) {
        for slot in self.slots.iter_mut().chain(self.retired.iter_mut()) {
            slot.wl_buffer.take();
        }
    }

    /// Renders one frame from `render` at `(width, height)` into a free FBO slot and either
    /// commits it directly to `wayland` (for true Wayland HDR) or returns a `GdkTexture`.
    pub fn draw(
        &mut self,
        render: &RenderContext,
        display: &gdk::Display,
        width: i32,
        height: i32,
        wayland: Option<(&mut WaylandSubsurface, SurfaceRect, Option<u32>)>,
    ) -> Option<FrameOutput> {
        if width <= 0 || height <= 0 {
            return None;
        }
        self.context.make_current();
        let Some(procs) = gl_procs() else {
            render.skip();
            return None;
        };

        let want_hdr = self.hdr && self.fbo_16f_supported;
        if self
            .slots
            .first()
            .is_some_and(|s| s.width != width || s.height != height || s.hdr != want_hdr)
        {
            self.retire_all();
        }
        self.gc_retired(procs);

        let index = match self
            .slots
            .iter()
            .position(|s| !s.in_use.load(Ordering::Acquire))
        {
            Some(i) => i,
            None if self.slots.len() < MAX_SLOTS => {
                let Some(slot) = Slot::create(
                    self.gbm.as_ref(),
                    procs,
                    display,
                    width,
                    height,
                    want_hdr,
                    self.dmabuf_enabled,
                ) else {
                    render.skip();
                    return None;
                };
                if want_hdr && !slot.hdr {
                    // Driver cannot render into an HDR FBO: notify HDR negotiation to switch
                    // mpv back to SDR and skip this PQ frame rather than tagging PQ as sRGB.
                    self.fbo_16f_supported = false;
                    self.hdr = false;
                    self.slots.push(slot);
                    hdr::disable_hdr_surface();
                    render.skip();
                    return None;
                }
                self.slots.push(slot);
                self.slots.len() - 1
            }
            None => {
                // Consume the pending mpv frame so vo_libmpv does not block for 200ms.
                render.skip();
                return None;
            }
        };

        let slot = &mut self.slots[index];
        slot.clear_sync(procs);
        // Both GdkDmabufTexture, GdkGLTexture and Wayland DMA-BUF buffers treat memory row 0 as
        // top-left, which matches mpv's `FLIP_Y = 0` orientation.
        render.draw_fbo(
            slot.fbo as i32,
            slot.width,
            slot.height,
            slot.internal_format,
            slot.depth,
            false,
        );
        unsafe { (procs.flush)() };

        slot.in_use.store(true, Ordering::Release);
        let mut pending_wayland_desc = false;
        if slot.hdr
            && let Some((sub, rect, peak_nits)) = wayland
        {
            match self.commit_wayland(index, sub, rect, peak_nits) {
                (
                    CommitOutcome::Committed {
                        parent_needs_commit,
                    },
                    modifier,
                ) => {
                    let depth = self.slots[index].depth;
                    self.log_path(RenderPath::WaylandSubsurface, true, depth, modifier);
                    return Some(FrameOutput::WaylandSubsurface {
                        parent_needs_commit,
                    });
                }
                (CommitOutcome::PendingDescription, _) => {
                    pending_wayland_desc = true;
                }
                (CommitOutcome::Failed, _) => {}
            }
        }
        if self.slots[index].hdr && !hdr::supports_color_state() {
            // GTK < 4.16 cannot tag `GdkTexture` as `rec2100-pq`; never present untagged PQ
            // frames through the SDR `GtkPicture` path.
            self.slots[index].in_use.store(false, Ordering::Release);
            if hdr::is_direct_subsurface_suspended() {
                // Intentionally suspended (e.g. mini-player); retry SDR transition without
                // permanently blacklisting HDR for when full-window playback resumes.
                hdr::retry_apply();
            } else if !pending_wayland_desc {
                self.hdr = false;
                self.retire_all();
                hdr::disable_hdr_surface();
            }
            return None;
        }
        if self.gtk_dmabuf_enabled
            && let Some((texture, modifier)) = self.build_dmabuf(index, display)
        {
            let depth = self.slots[index].depth;
            let hdr = self.slots[index].hdr;
            self.log_path(RenderPath::Dmabuf, hdr, depth, modifier);
            return Some(FrameOutput::Texture(texture));
        }
        if self.slots[index].internal_format == GL_RGB10_A2 as i32 {
            self.slots[index].in_use.store(false, Ordering::Release);
            self.retire_all();
            return None;
        }
        let texture = self.build_gl(index, procs);
        let depth = self.slots[index].depth;
        let hdr = self.slots[index].hdr;
        self.log_path(RenderPath::Gl, hdr, depth, 0);
        Some(FrameOutput::Texture(texture))
    }

    fn commit_wayland(
        &mut self,
        index: usize,
        sub: &mut WaylandSubsurface,
        rect: SurfaceRect,
        peak_nits: Option<u32>,
    ) -> (CommitOutcome, u64) {
        let slot = &mut self.slots[index];
        let Some(dmabuf) = slot.dmabuf.as_ref() else {
            return (CommitOutcome::Failed, 0);
        };
        let modifier = dmabuf.modifier;
        if slot.wl_buffer.is_none() {
            let planes: Vec<DmabufPlane> = dmabuf
                .fds
                .iter()
                .zip(&dmabuf.offsets)
                .zip(&dmabuf.strides)
                .map(|((fd, &offset), &stride)| DmabufPlane {
                    fd: fd.as_raw_fd(),
                    offset,
                    stride,
                })
                .collect();
            let Some(buf) = sub.import_dmabuf(
                slot.width,
                slot.height,
                dmabuf.fourcc,
                modifier,
                &planes,
                slot.in_use.clone(),
            ) else {
                return (CommitOutcome::Failed, modifier);
            };
            slot.wl_buffer = Some(buf);
        }
        let Some(wl_buf) = slot.wl_buffer.as_ref() else {
            return (CommitOutcome::Failed, modifier);
        };
        let outcome = sub.commit(wl_buf, slot.width, slot.height, rect, peak_nits);
        (outcome, modifier)
    }

    fn build_dmabuf(
        &mut self,
        index: usize,
        display: &gdk::Display,
    ) -> Option<(gdk::Texture, u64)> {
        let slot = &mut self.slots[index];
        let dmabuf = slot.dmabuf.as_ref()?;
        let modifier = dmabuf.modifier;
        let mut builder = gdk::DmabufTextureBuilder::new()
            .set_display(display)
            .set_width(slot.width as u32)
            .set_height(slot.height as u32)
            .set_fourcc(dmabuf.fourcc)
            .set_modifier(modifier)
            .set_premultiplied(true)
            .set_n_planes(dmabuf.fds.len() as u32);
        for (plane, ((fd, &stride), &offset)) in dmabuf
            .fds
            .iter()
            .zip(&dmabuf.strides)
            .zip(&dmabuf.offsets)
            .enumerate()
        {
            // SAFETY: `fd` stays open inside `Slot` until `release_func` clears `in_use`.
            builder = unsafe { builder.set_fd(plane as u32, fd.as_raw_fd()) }
                .set_stride(plane as u32, stride)
                .set_offset(plane as u32, offset);
        }
        hdr::set_dmabuf_color_state(&builder, slot.hdr);
        let in_use = slot.in_use.clone();
        // SAFETY: `Slot` is never reused or dropped until `in_use` is cleared here.
        match unsafe {
            builder.build_with_release_func(move || {
                in_use.store(false, Ordering::Release);
            })
        } {
            Ok(texture) => Some((texture, modifier)),
            Err(e) => {
                log::warn!("dmabuf texture build failed, falling back to GL texture: {e}");
                // Keep `slot.dmabuf` and `self.dmabuf_enabled` intact so direct Wayland HDR
                // subsurface presentation continues working for existing and future slots.
                self.gtk_dmabuf_enabled = false;
                None
            }
        }
    }

    fn build_gl(&mut self, index: usize, procs: &GlProcs) -> gdk::Texture {
        let slot = &mut self.slots[index];
        let sync = procs
            .fence_sync
            .map(|fence| unsafe { fence(GL_SYNC_GPU_COMMANDS_COMPLETE, 0) })
            .filter(|p| !p.is_null());
        slot.pending_sync = sync;
        let format = if slot.hdr {
            gdk::MemoryFormat::R16g16b16a16FloatPremultiplied
        } else {
            gdk::MemoryFormat::R8g8b8a8Premultiplied
        };
        let mut builder = gdk::GLTextureBuilder::new()
            .set_context(Some(&self.context))
            .set_id(slot.tex)
            .set_width(slot.width)
            .set_height(slot.height)
            .set_format(format);
        if let Some(sync) = sync {
            builder = builder.set_sync(Some(sync as _));
        }
        hdr::set_gl_color_state(&builder, slot.hdr);
        let in_use = slot.in_use.clone();
        // SAFETY: `Slot`'s GL texture and sync stay alive until `in_use` is cleared here.
        unsafe {
            builder.build_with_release_func(move || {
                in_use.store(false, Ordering::Release);
            })
        }
    }

    fn log_path(&mut self, path: RenderPath, hdr: bool, depth: i32, modifier: u64) {
        let key = (path, hdr, depth, modifier);
        if self.logged_path != Some(key) {
            self.logged_path = Some(key);
            let format = match (hdr, depth) {
                (true, 16) => "rec2100-pq/rgba16f",
                (true, 10) => "rec2100-pq/rgb10a2",
                _ => "srgb/rgba8",
            };
            match path {
                RenderPath::WaylandSubsurface => {
                    log::info!(
                        "video frame path=wayland-subsurface colour={format} mod=0x{modifier:x}"
                    );
                }
                RenderPath::Dmabuf => {
                    log::info!("video frame path=dmabuf colour={format} mod=0x{modifier:x}");
                }
                RenderPath::Gl => {
                    log::info!("video frame path=gl colour={format}");
                }
            }
        }
    }

    pub fn shutdown(&mut self) {
        self.context.make_current();
        if let Some(procs) = gl_procs() {
            for slot in self.slots.drain(..).chain(self.retired.drain(..)) {
                slot.destroy(procs);
            }
        }
        self.gbm.take();
    }
}

impl Drop for FrameRenderer {
    fn drop(&mut self) {
        self.shutdown();
    }
}
