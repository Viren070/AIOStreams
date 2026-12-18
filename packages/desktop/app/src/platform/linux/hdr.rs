//! Wayland HDR detection (`wp-color-management-v1`), GTK 4.16+ `GdkColorState`
//! tagging, and mpv HDR output switching for Linux.

use std::cell::RefCell;
use std::ffi::{CStr, c_char, c_int, c_void};
use std::ptr;
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use aiostreams_desktop_core::mpv::{Kind, Mpv};
use gtk4::prelude::*;
use gtk4::{gdk, glib};
use libloading::Library;

/// Reference white for PQ/HDR (ITU-R BT.2408).
const REFERENCE_WHITE_NITS: u32 = 203;

// ---------------------------------------------------------------------------
// GTK 4.16+ GdkColorState dynamic bindings (keeps GTK 4.14 build compatibility)
// ---------------------------------------------------------------------------

struct ColorStateApi {
    rec2100_pq: unsafe extern "C" fn() -> *mut c_void,
    srgb: unsafe extern "C" fn() -> *mut c_void,
    unref: unsafe extern "C" fn(*mut c_void),
    set_dmabuf: unsafe extern "C" fn(*mut c_void, *mut c_void),
    set_gl: unsafe extern "C" fn(*mut c_void, *mut c_void),
}

fn color_state_api() -> Option<&'static ColorStateApi> {
    static API: OnceLock<Option<ColorStateApi>> = OnceLock::new();
    API.get_or_init(|| {
        if gtk4::minor_version() < 16 {
            return None;
        }
        let this = libloading::os::unix::Library::this();
        // SAFETY: symbols and signatures match GTK 4.16+ gdkcolorstate.h and
        // gdk{dmabuf,gl}texturebuilder.h.
        unsafe {
            Some(ColorStateApi {
                rec2100_pq: *this.get(b"gdk_color_state_get_rec2100_pq\0").ok()?,
                srgb: *this.get(b"gdk_color_state_get_srgb\0").ok()?,
                unref: *this.get(b"gdk_color_state_unref\0").ok()?,
                set_dmabuf: *this
                    .get(b"gdk_dmabuf_texture_builder_set_color_state\0")
                    .ok()?,
                set_gl: *this.get(b"gdk_gl_texture_builder_set_color_state\0").ok()?,
            })
        }
    })
    .as_ref()
}

/// True when the running GTK4 supports `GdkColorState` (GTK 4.16+).
pub fn supports_color_state() -> bool {
    color_state_api().is_some()
}

pub fn set_dmabuf_color_state(builder: &gdk::DmabufTextureBuilder, hdr: bool) {
    let Some(api) = color_state_api() else {
        return;
    };
    // SAFETY: `get_rec2100_pq` / `get_srgb` return a full reference; `set_color_state`
    // takes its own ref, so we unref ours immediately after.
    unsafe {
        let cs = if hdr {
            (api.rec2100_pq)()
        } else {
            (api.srgb)()
        };
        if !cs.is_null() {
            (api.set_dmabuf)(glib::object::ObjectType::as_ptr(builder).cast(), cs);
            (api.unref)(cs);
        }
    }
}

pub fn set_gl_color_state(builder: &gdk::GLTextureBuilder, hdr: bool) {
    let Some(api) = color_state_api() else {
        return;
    };
    // SAFETY: same ownership contract as `set_dmabuf_color_state`.
    unsafe {
        let cs = if hdr {
            (api.rec2100_pq)()
        } else {
            (api.srgb)()
        };
        if !cs.is_null() {
            (api.set_gl)(glib::object::ObjectType::as_ptr(builder).cast(), cs);
            (api.unref)(cs);
        }
    }
}

// ---------------------------------------------------------------------------
// Wayland wp-color-management-v1 display HDR detection
// ---------------------------------------------------------------------------

/// What the compositor reports for the window's current output.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct DisplayHdr {
    pub active: bool,
    pub peak_nits: Option<u32>,
}

const WL_MARSHAL_FLAG_DESTROY: u32 = 1;
const WL_DISPLAY_GET_REGISTRY: u32 = 1;
const WL_REGISTRY_BIND: u32 = 0;

// wp_color_manager_v1 opcodes & enum values (color-management-v1.xml, v1)
const CM_DESTROY: u32 = 0;
const CM_GET_SURFACE_FEEDBACK: u32 = 3;
const CM_EVT_SUPPORTED_FEATURE: u32 = 1;
const CM_EVT_SUPPORTED_TF_NAMED: u32 = 2;
const CM_EVT_SUPPORTED_PRIMARIES_NAMED: u32 = 3;
const CM_FEATURE_PARAMETRIC: u32 = 1;
const CM_PRIMARIES_BT2020: u32 = 6;
const CM_TF_EXT_LINEAR: u32 = 5;
const CM_TF_ST2084_PQ: u32 = 11;
const CM_TF_HLG: u32 = 13;

// wp_color_management_surface_feedback_v1 opcodes & events
const FB_DESTROY: u32 = 0;
const FB_GET_PREFERRED: u32 = 1;
const FB_GET_PREFERRED_PARAMETRIC: u32 = 2;
const FB_EVT_PREFERRED_CHANGED: u32 = 0;

// wp_image_description_v1 opcodes & events
const DESC_DESTROY: u32 = 0;
const DESC_GET_INFORMATION: u32 = 1;
const DESC_EVT_FAILED: u32 = 0;
const DESC_EVT_READY: u32 = 1;

// wp_image_description_info_v1 events
const INFO_EVT_DONE: u32 = 0;
const INFO_EVT_ICC_FILE: u32 = 1;
const INFO_EVT_TF_NAMED: u32 = 5;
const INFO_EVT_LUMINANCES: u32 = 6;
const INFO_EVT_TARGET_LUMINANCE: u32 = 8;

#[repr(C)]
struct WlMessage {
    name: *const c_char,
    signature: *const c_char,
    types: *const *const WlInterface,
}

#[repr(C)]
struct WlInterface {
    name: *const c_char,
    version: c_int,
    method_count: c_int,
    methods: *const WlMessage,
    event_count: c_int,
    events: *const WlMessage,
}

#[repr(C)]
#[derive(Clone, Copy)]
union WlArgument {
    i: i32,
    u: u32,
    s: *const c_char,
    o: *mut c_void,
    h: i32,
}

type WlDispatcher = unsafe extern "C" fn(
    *const c_void,
    *mut c_void,
    u32,
    *const WlMessage,
    *mut WlArgument,
) -> c_int;

struct WlApi {
    wl_registry_interface: *const WlInterface,
    wl_surface_interface: *const WlInterface,
    create_queue: unsafe extern "C" fn(*mut c_void) -> *mut c_void,
    destroy_queue: unsafe extern "C" fn(*mut c_void),
    roundtrip_queue: unsafe extern "C" fn(*mut c_void, *mut c_void) -> c_int,
    dispatch_queue_pending: unsafe extern "C" fn(*mut c_void, *mut c_void) -> c_int,
    flush: unsafe extern "C" fn(*mut c_void) -> c_int,
    create_wrapper: unsafe extern "C" fn(*mut c_void) -> *mut c_void,
    wrapper_destroy: unsafe extern "C" fn(*mut c_void),
    set_queue: unsafe extern "C" fn(*mut c_void, *mut c_void),
    marshal_array_flags: unsafe extern "C" fn(
        *mut c_void,
        u32,
        *const WlInterface,
        u32,
        u32,
        *mut WlArgument,
    ) -> *mut c_void,
    add_dispatcher:
        unsafe extern "C" fn(*mut c_void, WlDispatcher, *const c_void, *mut c_void) -> c_int,
    proxy_destroy: unsafe extern "C" fn(*mut c_void),
    _lib: Library,
}

// SAFETY: only function pointers and immutable Wayland interface descriptors.
unsafe impl Send for WlApi {}
unsafe impl Sync for WlApi {}

fn wl_api() -> Option<&'static WlApi> {
    static WL: OnceLock<Option<WlApi>> = OnceLock::new();
    WL.get_or_init(|| {
        // SAFETY: system library with no initialisers that depend on us.
        let lib = unsafe { Library::new("libwayland-client.so.0") }.ok()?;
        unsafe {
            let registry_iface: *const WlInterface = *lib
                .get::<*const WlInterface>(b"wl_registry_interface\0")
                .ok()?;
            let surface_iface: *const WlInterface = *lib
                .get::<*const WlInterface>(b"wl_surface_interface\0")
                .ok()?;
            Some(WlApi {
                wl_registry_interface: registry_iface,
                wl_surface_interface: surface_iface,
                create_queue: *lib.get(b"wl_display_create_queue\0").ok()?,
                destroy_queue: *lib.get(b"wl_event_queue_destroy\0").ok()?,
                roundtrip_queue: *lib.get(b"wl_display_roundtrip_queue\0").ok()?,
                dispatch_queue_pending: *lib.get(b"wl_display_dispatch_queue_pending\0").ok()?,
                flush: *lib.get(b"wl_display_flush\0").ok()?,
                create_wrapper: *lib.get(b"wl_proxy_create_wrapper\0").ok()?,
                wrapper_destroy: *lib.get(b"wl_proxy_wrapper_destroy\0").ok()?,
                set_queue: *lib.get(b"wl_proxy_set_queue\0").ok()?,
                marshal_array_flags: *lib.get(b"wl_proxy_marshal_array_flags\0").ok()?,
                add_dispatcher: *lib.get(b"wl_proxy_add_dispatcher\0").ok()?,
                proxy_destroy: *lib.get(b"wl_proxy_destroy\0").ok()?,
                _lib: lib,
            })
        }
    })
    .as_ref()
}

/// Static protocol tables matching `color-management-v1.xml` (version 1).
struct ColorInterfaces {
    null_types: [*const WlInterface; 8],
    cm_feedback_types: [*const WlInterface; 2],
    fb_desc_types: [*const WlInterface; 1],
    desc_info_types: [*const WlInterface; 1],
    cm_requests: [WlMessage; 7],
    cm_events: [WlMessage; 5],
    fb_requests: [WlMessage; 3],
    fb_events: [WlMessage; 1],
    desc_requests: [WlMessage; 2],
    desc_events: [WlMessage; 2],
    info_events: [WlMessage; 11],
    cm: WlInterface,
    feedback: WlInterface,
    image_desc: WlInterface,
    image_info: WlInterface,
}

// SAFETY: once initialised inside `OnceLock`, the tables are immutable forever.
unsafe impl Send for ColorInterfaces {}
unsafe impl Sync for ColorInterfaces {}

fn color_interfaces(wl: &'static WlApi) -> &'static ColorInterfaces {
    static IFACES: OnceLock<Box<ColorInterfaces>> = OnceLock::new();
    IFACES.get_or_init(|| {
        let mut boxed = Box::new(ColorInterfaces {
            null_types: [ptr::null(); 8],
            cm_feedback_types: [ptr::null(), wl.wl_surface_interface],
            fb_desc_types: [ptr::null()],
            desc_info_types: [ptr::null()],
            cm_requests: [
                WlMessage {
                    name: c"destroy".as_ptr(),
                    signature: c"".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"get_output".as_ptr(),
                    signature: c"no".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"get_surface".as_ptr(),
                    signature: c"no".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"get_surface_feedback".as_ptr(),
                    signature: c"no".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"create_icc_creator".as_ptr(),
                    signature: c"n".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"create_parametric_creator".as_ptr(),
                    signature: c"n".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"create_windows_scrgb".as_ptr(),
                    signature: c"n".as_ptr(),
                    types: ptr::null(),
                },
            ],
            cm_events: [
                WlMessage {
                    name: c"supported_intent".as_ptr(),
                    signature: c"u".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"supported_feature".as_ptr(),
                    signature: c"u".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"supported_tf_named".as_ptr(),
                    signature: c"u".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"supported_primaries_named".as_ptr(),
                    signature: c"u".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"done".as_ptr(),
                    signature: c"".as_ptr(),
                    types: ptr::null(),
                },
            ],
            fb_requests: [
                WlMessage {
                    name: c"destroy".as_ptr(),
                    signature: c"".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"get_preferred".as_ptr(),
                    signature: c"n".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"get_preferred_parametric".as_ptr(),
                    signature: c"n".as_ptr(),
                    types: ptr::null(),
                },
            ],
            fb_events: [WlMessage {
                name: c"preferred_changed".as_ptr(),
                signature: c"u".as_ptr(),
                types: ptr::null(),
            }],
            desc_requests: [
                WlMessage {
                    name: c"destroy".as_ptr(),
                    signature: c"".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"get_information".as_ptr(),
                    signature: c"n".as_ptr(),
                    types: ptr::null(),
                },
            ],
            desc_events: [
                WlMessage {
                    name: c"failed".as_ptr(),
                    signature: c"us".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"ready".as_ptr(),
                    signature: c"u".as_ptr(),
                    types: ptr::null(),
                },
            ],
            info_events: [
                WlMessage {
                    name: c"done".as_ptr(),
                    signature: c"".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"icc_file".as_ptr(),
                    signature: c"hu".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"primaries".as_ptr(),
                    signature: c"iiiiiiii".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"primaries_named".as_ptr(),
                    signature: c"u".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"tf_power".as_ptr(),
                    signature: c"u".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"tf_named".as_ptr(),
                    signature: c"u".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"luminances".as_ptr(),
                    signature: c"uuu".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"target_primaries".as_ptr(),
                    signature: c"iiiiiiii".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"target_luminance".as_ptr(),
                    signature: c"uu".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"target_max_cll".as_ptr(),
                    signature: c"u".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"target_max_fall".as_ptr(),
                    signature: c"u".as_ptr(),
                    types: ptr::null(),
                },
            ],
            cm: WlInterface {
                name: c"wp_color_manager_v1".as_ptr(),
                version: 1,
                method_count: 7,
                methods: ptr::null(),
                event_count: 5,
                events: ptr::null(),
            },
            feedback: WlInterface {
                name: c"wp_color_management_surface_feedback_v1".as_ptr(),
                version: 1,
                method_count: 3,
                methods: ptr::null(),
                event_count: 1,
                events: ptr::null(),
            },
            image_desc: WlInterface {
                name: c"wp_image_description_v1".as_ptr(),
                version: 1,
                method_count: 2,
                methods: ptr::null(),
                event_count: 2,
                events: ptr::null(),
            },
            image_info: WlInterface {
                name: c"wp_image_description_info_v1".as_ptr(),
                version: 1,
                method_count: 0,
                methods: ptr::null(),
                event_count: 11,
                events: ptr::null(),
            },
        });
        // Wire self-referential pointers inside the heap-allocated box (never moved again).
        let null_ptr = boxed.null_types.as_ptr();
        for m in &mut boxed.cm_requests {
            m.types = null_ptr;
        }
        for m in &mut boxed.cm_events {
            m.types = null_ptr;
        }
        for m in &mut boxed.fb_requests {
            m.types = null_ptr;
        }
        for m in &mut boxed.fb_events {
            m.types = null_ptr;
        }
        for m in &mut boxed.desc_requests {
            m.types = null_ptr;
        }
        for m in &mut boxed.desc_events {
            m.types = null_ptr;
        }
        for m in &mut boxed.info_events {
            m.types = null_ptr;
        }
        boxed.cm_feedback_types[0] = &boxed.feedback;
        boxed.fb_desc_types[0] = &boxed.image_desc;
        boxed.desc_info_types[0] = &boxed.image_info;

        boxed.cm_requests[CM_GET_SURFACE_FEEDBACK as usize].types =
            boxed.cm_feedback_types.as_ptr();
        boxed.fb_requests[FB_GET_PREFERRED as usize].types = boxed.fb_desc_types.as_ptr();
        boxed.fb_requests[FB_GET_PREFERRED_PARAMETRIC as usize].types =
            boxed.fb_desc_types.as_ptr();
        boxed.desc_requests[DESC_GET_INFORMATION as usize].types = boxed.desc_info_types.as_ptr();

        boxed.cm.methods = boxed.cm_requests.as_ptr();
        boxed.cm.events = boxed.cm_events.as_ptr();
        boxed.feedback.methods = boxed.fb_requests.as_ptr();
        boxed.feedback.events = boxed.fb_events.as_ptr();
        boxed.image_desc.methods = boxed.desc_requests.as_ptr();
        boxed.image_desc.events = boxed.desc_events.as_ptr();
        boxed.image_info.events = boxed.info_events.as_ptr();
        boxed
    })
}

#[derive(Default)]
struct InfoAccum {
    tf_named: Option<u32>,
    min_lum: Option<f64>,
    max_lum: Option<u32>,
    reference_lum: Option<u32>,
    target_max_lum: Option<u32>,
}

struct WaylandFeedback {
    wl: &'static WlApi,
    ifaces: &'static ColorInterfaces,
    display: *mut c_void,
    queue: *mut c_void,
    display_wrapper: *mut c_void,
    registry: *mut c_void,
    color_manager: *mut c_void,
    feedback: *mut c_void,
    pending_desc: *mut c_void,
    pending_info: *mut c_void,
    has_parametric: bool,
    has_pq: bool,
    has_bt2020: bool,
    accum: InfoAccum,
    last: DisplayHdr,
    source: *mut glib::ffi::GSource,
}

/// Custom `GSource` that drains our private `wl_event_queue` on every GLib main
/// loop iteration with zero timers and zero wakeups when idle.
#[repr(C)]
struct QueueSource {
    base: glib::ffi::GSource,
    display: *mut c_void,
    queue: *mut c_void,
    dispatch_pending: unsafe extern "C" fn(*mut c_void, *mut c_void) -> c_int,
}

unsafe extern "C" fn source_prepare(
    source: *mut glib::ffi::GSource,
    timeout: *mut c_int,
) -> glib::ffi::gboolean {
    // SAFETY: `source` is a live `QueueSource` on the GTK main loop thread.
    unsafe {
        if !timeout.is_null() {
            *timeout = -1;
        }
        let s = &*(source as *const QueueSource);
        (s.dispatch_pending)(s.display, s.queue);
    }
    glib::ffi::GFALSE
}

unsafe extern "C" fn source_check(source: *mut glib::ffi::GSource) -> glib::ffi::gboolean {
    // SAFETY: `source` is a live `QueueSource` on the GTK main loop thread.
    unsafe {
        let s = &*(source as *const QueueSource);
        (s.dispatch_pending)(s.display, s.queue);
    }
    glib::ffi::GFALSE
}

unsafe extern "C" fn source_dispatch(
    _source: *mut glib::ffi::GSource,
    _callback: glib::ffi::GSourceFunc,
    _user_data: glib::ffi::gpointer,
) -> glib::ffi::gboolean {
    glib::ffi::G_SOURCE_CONTINUE
}

static mut QUEUE_SOURCE_FUNCS: glib::ffi::GSourceFuncs = glib::ffi::GSourceFuncs {
    prepare: Some(source_prepare),
    check: Some(source_check),
    dispatch: Some(source_dispatch),
    finalize: None,
    closure_callback: None,
    closure_marshal: None,
};

unsafe extern "C" fn registry_dispatcher(
    impl_data: *const c_void,
    proxy: *mut c_void,
    opcode: u32,
    _msg: *const WlMessage,
    args: *mut WlArgument,
) -> c_int {
    // wl_registry::global (opcode 0): name: u32, interface: *const c_char, version: u32
    if opcode != 0 {
        return 0;
    }
    // SAFETY: `impl_data` points to our boxed `WaylandFeedback`, alive until `Drop`.
    let fb = unsafe { &mut *(impl_data as *mut WaylandFeedback) };
    if !fb.color_manager.is_null() {
        return 0;
    }
    let (name, iface_ptr) = unsafe { ((*args.add(0)).u, (*args.add(1)).s) };
    if iface_ptr.is_null() {
        return 0;
    }
    let iface = unsafe { CStr::from_ptr(iface_ptr) };
    if iface == c"wp_color_manager_v1" {
        let mut bind_args = [
            WlArgument { u: name },
            WlArgument {
                s: fb.ifaces.cm.name,
            },
            WlArgument { u: 1 },
            WlArgument { o: ptr::null_mut() },
        ];
        // SAFETY: binding version 1 of `wp_color_manager_v1` on our registry.
        let cm = unsafe {
            (fb.wl.marshal_array_flags)(
                proxy,
                WL_REGISTRY_BIND,
                &fb.ifaces.cm,
                1,
                0,
                bind_args.as_mut_ptr(),
            )
        };
        if !cm.is_null() {
            fb.color_manager = cm;
            unsafe {
                (fb.wl.add_dispatcher)(cm, color_manager_dispatcher, impl_data, ptr::null_mut());
            }
        }
    }
    0
}

unsafe extern "C" fn color_manager_dispatcher(
    impl_data: *const c_void,
    _proxy: *mut c_void,
    opcode: u32,
    _msg: *const WlMessage,
    args: *mut WlArgument,
) -> c_int {
    // SAFETY: `impl_data` points to our boxed `WaylandFeedback`.
    let fb = unsafe { &mut *(impl_data as *mut WaylandFeedback) };
    match opcode {
        CM_EVT_SUPPORTED_FEATURE if unsafe { (*args).u } == CM_FEATURE_PARAMETRIC => {
            fb.has_parametric = true;
        }
        CM_EVT_SUPPORTED_TF_NAMED if unsafe { (*args).u } == CM_TF_ST2084_PQ => {
            fb.has_pq = true;
        }
        CM_EVT_SUPPORTED_PRIMARIES_NAMED if unsafe { (*args).u } == CM_PRIMARIES_BT2020 => {
            fb.has_bt2020 = true;
        }
        _ => {}
    }
    0
}

unsafe extern "C" fn feedback_dispatcher(
    impl_data: *const c_void,
    _proxy: *mut c_void,
    opcode: u32,
    _msg: *const WlMessage,
    _args: *mut WlArgument,
) -> c_int {
    if opcode == FB_EVT_PREFERRED_CHANGED {
        // SAFETY: `impl_data` is the `Box::into_raw` pointer for our `WaylandFeedback`.
        unsafe { WaylandFeedback::request_preferred_raw(impl_data as *mut WaylandFeedback) };
    }
    0
}

unsafe extern "C" fn image_desc_dispatcher(
    impl_data: *const c_void,
    proxy: *mut c_void,
    opcode: u32,
    _msg: *const WlMessage,
    _args: *mut WlArgument,
) -> c_int {
    // SAFETY: `impl_data` points to our boxed `WaylandFeedback`.
    let fb = unsafe { &mut *(impl_data as *mut WaylandFeedback) };
    match opcode {
        DESC_EVT_READY => {
            if !fb.pending_info.is_null() {
                unsafe { (fb.wl.proxy_destroy)(fb.pending_info) };
                fb.pending_info = ptr::null_mut();
            }
            fb.accum = InfoAccum::default();
            let mut info_args = [WlArgument { o: ptr::null_mut() }];
            let info = unsafe {
                (fb.wl.marshal_array_flags)(
                    proxy,
                    DESC_GET_INFORMATION,
                    &fb.ifaces.image_info,
                    1,
                    0,
                    info_args.as_mut_ptr(),
                )
            };
            if !info.is_null() {
                fb.pending_info = info;
                unsafe {
                    (fb.wl.add_dispatcher)(info, image_info_dispatcher, impl_data, ptr::null_mut());
                }
            }
            fb.destroy_pending_desc(proxy);
            unsafe { (fb.wl.flush)(fb.display) };
        }
        DESC_EVT_FAILED => {
            fb.destroy_pending_desc(proxy);
        }
        _ => {}
    }
    0
}

unsafe extern "C" fn image_info_dispatcher(
    impl_data: *const c_void,
    proxy: *mut c_void,
    opcode: u32,
    _msg: *const WlMessage,
    args: *mut WlArgument,
) -> c_int {
    // SAFETY: `impl_data` points to our boxed `WaylandFeedback`.
    let fb = unsafe { &mut *(impl_data as *mut WaylandFeedback) };
    match opcode {
        INFO_EVT_ICC_FILE => {
            let fd = unsafe { (*args).h };
            if fd >= 0 {
                // SAFETY: compositor transferred an fd we do not use; close it to avoid leaking.
                unsafe { libc::close(fd) };
            }
        }
        INFO_EVT_TF_NAMED => {
            fb.accum.tf_named = Some(unsafe { (*args).u });
        }
        INFO_EVT_LUMINANCES => {
            // (min_lum * 10000, max_lum, reference_lum)
            let min_lum = unsafe { (*args).u };
            let max_lum = unsafe { (*args.add(1)).u };
            let ref_lum = unsafe { (*args.add(2)).u };
            fb.accum.min_lum = Some(f64::from(min_lum) / 10_000.0);
            if max_lum > 0 {
                fb.accum.max_lum = Some(max_lum);
            }
            if ref_lum > 0 {
                fb.accum.reference_lum = Some(ref_lum);
            }
        }
        INFO_EVT_TARGET_LUMINANCE => {
            // (min_lum * 10000, max_lum)
            let max_lum = unsafe { (*args.add(1)).u };
            if max_lum > 0 {
                fb.accum.target_max_lum = Some(max_lum);
            }
        }
        INFO_EVT_DONE => {
            let next = evaluate_display_hdr(&fb.accum, fb.has_pq && fb.has_bt2020);
            if fb.pending_info == proxy {
                fb.pending_info = ptr::null_mut();
            }
            // `done` is a destructor event: destroy the client proxy.
            unsafe { (fb.wl.proxy_destroy)(proxy) };
            if next != fb.last {
                fb.last = next;
                log::info!(
                    "wayland display hdr active={} peak={:?} tf={:?} max_lum={:?} ref_lum={:?} target_max={:?}",
                    next.active,
                    next.peak_nits,
                    fb.accum.tf_named,
                    fb.accum.max_lum,
                    fb.accum.reference_lum,
                    fb.accum.target_max_lum
                );
                // Schedule state update outside `GSource::prepare` to avoid any borrow re-entrancy.
                glib::idle_add_once(move || set_display_hdr(next));
            }
        }
        _ => {}
    }
    0
}

fn evaluate_display_hdr(info: &InfoAccum, compositor_supports_pq: bool) -> DisplayHdr {
    if !compositor_supports_pq {
        return DisplayHdr::default();
    }
    let reference = info.reference_lum.unwrap_or(REFERENCE_WHITE_NITS);
    let target_peak = info.target_max_lum.filter(|&l| l > 0);
    let primary_peak = info.max_lum.filter(|&l| l > 0);
    let peak = target_peak.or(primary_peak);
    let active = matches!(info.tf_named, Some(CM_TF_ST2084_PQ | CM_TF_HLG))
        || (info.tf_named == Some(CM_TF_EXT_LINEAR) && peak.is_some_and(|p| p > reference))
        || target_peak.is_some_and(|p| p > reference && reference > 0);
    // Wayland luminances are relative to `reference_lum` (e.g. KDE's SDR brightness slider),
    // while PQ / libplacebo hardcodes 203 nits as reference white. Scale `max_luma` to the
    // 203-nit scale just like mpv's `wayland_common.c` so highlights neither clip nor dim.
    let min_lum = info.min_lum.unwrap_or(0.0);
    let ref_lum = f64::from(reference);
    let scale_peak = |raw: u32| -> Option<u32> {
        if ref_lum <= min_lum {
            return None;
        }
        let scale = (f64::from(REFERENCE_WHITE_NITS) - min_lum) / (ref_lum - min_lum);
        let mapped = ((f64::from(raw) - min_lum) * scale + min_lum).round();
        let nits = mapped.clamp(10.0, 10_000.0) as u32;
        (nits >= REFERENCE_WHITE_NITS).then_some(nits)
    };
    // Prefer the compositor's target display luminance (e.g. 400 or 1000 nits) for tone mapping;
    // ignore nominal 10000-nit PQ container ceilings unless explicitly targeted.
    let peak_nits = if active {
        target_peak
            .or_else(|| primary_peak.filter(|&p| p <= 4000))
            .and_then(scale_peak)
    } else {
        None
    };
    DisplayHdr { active, peak_nits }
}

/// Owns a heap-allocated `WaylandFeedback` via a single raw pointer from `Box::into_raw` so
/// Wayland dispatchers never alias an active `Box` borrow.
struct WaylandFeedbackHandle(*mut WaylandFeedback);

impl Drop for WaylandFeedbackHandle {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: sole owner of the `Box::into_raw` allocation; `WaylandFeedback::drop`
            // destroys the `GSource` and every Wayland proxy before memory is freed.
            unsafe { drop(Box::from_raw(self.0)) };
            self.0 = ptr::null_mut();
        }
    }
}

impl WaylandFeedback {
    fn attach(wl_display: *mut c_void, wl_surface: *mut c_void) -> Option<WaylandFeedbackHandle> {
        let wl = wl_api()?;
        let ifaces = color_interfaces(wl);
        // SAFETY: valid Wayland display/surface pointers from GDK on the main thread.
        let queue = unsafe { (wl.create_queue)(wl_display) };
        if queue.is_null() {
            return None;
        }
        let wrapper = unsafe { (wl.create_wrapper)(wl_display) };
        if wrapper.is_null() {
            unsafe { (wl.destroy_queue)(queue) };
            return None;
        }
        unsafe { (wl.set_queue)(wrapper, queue) };

        let mut reg_args = [WlArgument { o: ptr::null_mut() }];
        let registry = unsafe {
            (wl.marshal_array_flags)(
                wrapper,
                WL_DISPLAY_GET_REGISTRY,
                wl.wl_registry_interface,
                1,
                0,
                reg_args.as_mut_ptr(),
            )
        };
        if registry.is_null() {
            unsafe {
                (wl.wrapper_destroy)(wrapper);
                (wl.destroy_queue)(queue);
            }
            return None;
        }

        let handle = WaylandFeedbackHandle(Box::into_raw(Box::new(Self {
            wl,
            ifaces,
            display: wl_display,
            queue,
            display_wrapper: wrapper,
            registry,
            color_manager: ptr::null_mut(),
            feedback: ptr::null_mut(),
            pending_desc: ptr::null_mut(),
            pending_info: ptr::null_mut(),
            has_parametric: false,
            has_pq: false,
            has_bt2020: false,
            accum: InfoAccum::default(),
            last: DisplayHdr::default(),
            source: ptr::null_mut(),
        })));
        let raw_ptr = handle.0;
        let raw: *const c_void = raw_ptr.cast();
        unsafe {
            (wl.add_dispatcher)(registry, registry_dispatcher, raw, ptr::null_mut());
            // Roundtrip on our private queue only: finds wp_color_manager_v1.
            (wl.roundtrip_queue)(wl_display, queue);
            if (*raw_ptr).color_manager.is_null() {
                log::info!("wayland: compositor does not advertise wp_color_manager_v1");
                return None;
            }
            // Second roundtrip receives wp_color_manager_v1's supported_* events.
            (wl.roundtrip_queue)(wl_display, queue);
            log::info!(
                "wayland wp_color_manager_v1 parametric={} pq={} bt2020={}",
                (*raw_ptr).has_parametric,
                (*raw_ptr).has_pq,
                (*raw_ptr).has_bt2020
            );
            if !(*raw_ptr).has_pq || !(*raw_ptr).has_bt2020 {
                return None;
            }

            let mut fb_args = [
                WlArgument { o: ptr::null_mut() },
                WlArgument { o: wl_surface },
            ];
            let surface_fb = (wl.marshal_array_flags)(
                (*raw_ptr).color_manager,
                CM_GET_SURFACE_FEEDBACK,
                &ifaces.feedback,
                1,
                0,
                fb_args.as_mut_ptr(),
            );
            if surface_fb.is_null() {
                return None;
            }
            (*raw_ptr).feedback = surface_fb;
            (wl.add_dispatcher)(surface_fb, feedback_dispatcher, raw, ptr::null_mut());
            Self::request_preferred_raw(raw_ptr);

            // Attach our zero-polling queue drain source to the default GMainContext.
            // SAFETY: `QueueSource` begins with `GSource` and lives until `Drop`.
            let src = glib::ffi::g_source_new(
                &raw mut QUEUE_SOURCE_FUNCS,
                size_of::<QueueSource>() as u32,
            );
            let q = &mut *(src as *mut QueueSource);
            q.display = wl_display;
            q.queue = queue;
            q.dispatch_pending = wl.dispatch_queue_pending;
            glib::ffi::g_source_set_priority(src, glib::ffi::G_PRIORITY_DEFAULT_IDLE);
            glib::ffi::g_source_attach(src, ptr::null_mut());
            (*raw_ptr).source = src;
        }
        Some(handle)
    }

    unsafe fn request_preferred_raw(raw_ptr: *mut Self) {
        // SAFETY: called only on the main thread with no concurrent references to `raw_ptr`.
        let fb = unsafe { &mut *raw_ptr };
        if fb.feedback.is_null() {
            return;
        }
        if !fb.pending_desc.is_null() {
            let old = fb.pending_desc;
            fb.destroy_pending_desc(old);
        }
        let opcode = if fb.has_parametric {
            FB_GET_PREFERRED_PARAMETRIC
        } else {
            FB_GET_PREFERRED
        };
        let mut args = [WlArgument { o: ptr::null_mut() }];
        let desc = unsafe {
            (fb.wl.marshal_array_flags)(
                fb.feedback,
                opcode,
                &fb.ifaces.image_desc,
                1,
                0,
                args.as_mut_ptr(),
            )
        };
        if !desc.is_null() {
            fb.pending_desc = desc;
            let raw: *const c_void = raw_ptr.cast();
            unsafe {
                (fb.wl.add_dispatcher)(desc, image_desc_dispatcher, raw, ptr::null_mut());
                (fb.wl.flush)(fb.display);
            }
        }
    }

    fn destroy_pending_desc(&mut self, proxy: *mut c_void) {
        if self.pending_desc == proxy {
            self.pending_desc = ptr::null_mut();
        }
        unsafe {
            (self.wl.marshal_array_flags)(
                proxy,
                DESC_DESTROY,
                ptr::null(),
                1,
                WL_MARSHAL_FLAG_DESTROY,
                ptr::null_mut(),
            );
        }
    }
}

impl Drop for WaylandFeedback {
    fn drop(&mut self) {
        unsafe {
            if !self.source.is_null() {
                glib::ffi::g_source_destroy(self.source);
                glib::ffi::g_source_unref(self.source);
                self.source = ptr::null_mut();
            }
            if !self.pending_info.is_null() {
                (self.wl.proxy_destroy)(self.pending_info);
            }
            if !self.pending_desc.is_null() {
                (self.wl.marshal_array_flags)(
                    self.pending_desc,
                    DESC_DESTROY,
                    ptr::null(),
                    1,
                    WL_MARSHAL_FLAG_DESTROY,
                    ptr::null_mut(),
                );
            }
            if !self.feedback.is_null() {
                (self.wl.marshal_array_flags)(
                    self.feedback,
                    FB_DESTROY,
                    ptr::null(),
                    1,
                    WL_MARSHAL_FLAG_DESTROY,
                    ptr::null_mut(),
                );
            }
            if !self.color_manager.is_null() {
                (self.wl.marshal_array_flags)(
                    self.color_manager,
                    CM_DESTROY,
                    ptr::null(),
                    1,
                    WL_MARSHAL_FLAG_DESTROY,
                    ptr::null_mut(),
                );
            }
            if !self.registry.is_null() {
                (self.wl.proxy_destroy)(self.registry);
            }
            if !self.display_wrapper.is_null() {
                (self.wl.wrapper_destroy)(self.display_wrapper);
            }
            if !self.queue.is_null() {
                (self.wl.destroy_queue)(self.queue);
            }
        }
    }
}

fn wl_surface_of(surface: &gdk::Surface) -> Option<*mut c_void> {
    if surface.type_().name() != "GdkWaylandToplevel"
        && surface.type_().name() != "GdkWaylandSurface"
    {
        return None;
    }
    type Get = unsafe extern "C" fn(*mut c_void) -> *mut c_void;
    let this = libloading::os::unix::Library::this();
    // SAFETY: GDK Wayland getter called on a GdkWaylandSurface.
    unsafe {
        let get: Get = *this
            .get::<Get>(b"gdk_wayland_surface_get_wl_surface\0")
            .ok()?;
        let raw = get(glib::object::ObjectType::as_ptr(surface).cast());
        (!raw.is_null()).then_some(raw)
    }
}

fn wl_display_of(display: &gdk::Display) -> Option<*mut c_void> {
    if display.type_().name() != "GdkWaylandDisplay" {
        return None;
    }
    type Get = unsafe extern "C" fn(*mut c_void) -> *mut c_void;
    let this = libloading::os::unix::Library::this();
    // SAFETY: GDK Wayland getter called on a GdkWaylandDisplay.
    unsafe {
        let get: Get = *this
            .get::<Get>(b"gdk_wayland_display_get_wl_display\0")
            .ok()?;
        let raw = get(glib::object::ObjectType::as_ptr(display).cast());
        (!raw.is_null()).then_some(raw)
    }
}

// ---------------------------------------------------------------------------
// HDR state machine (mirrors platform/macos/video.rs)
// ---------------------------------------------------------------------------

#[derive(Clone, Copy, PartialEq, Eq)]
struct Applied {
    target_peak: Option<u32>,
}

type OnHdrMode = Box<dyn Fn(bool, Option<u32>)>;

#[derive(Default)]
struct State {
    mpv: Option<Arc<Mpv>>,
    on_mode: Option<OnHdrMode>,
    wayland: Option<WaylandFeedbackHandle>,
    /// True when either the direct Wayland HDR subsurface or GTK 4.16+ GdkColorState is available.
    can_present_hdr: bool,
    /// Temporarily set while in the rounded mini-player when GTK cannot tag `GdkTexture` as PQ.
    subsurface_suspended: bool,
    display: DisplayHdr,
    video_hdr: bool,
    /// Set when the GPU cannot allocate an HDR (16F/10-bit) render target.
    surface_hdr_unsupported: bool,
    applied: Option<Applied>,
    /// Set when a previous property batch partially failed so the next transition resends all managed properties.
    dirty: bool,
    /// True when the user's mpv.conf sets target-peak.
    own_peak: bool,
    /// Original icc-profile from mpv.conf, restored when leaving HDR.
    own_icc: String,
    off_pending: u32,
}

thread_local! {
    static STATE: RefCell<State> = RefCell::default();
}

fn env_override() -> Option<bool> {
    let val = std::env::var("AIOSTREAMS_LINUX_HDR").ok()?;
    match val.trim().to_ascii_lowercase().as_str() {
        "1" | "true" | "yes" | "on" => Some(true),
        "0" | "false" | "no" | "off" => Some(false),
        _ => None,
    }
}

/// Hooks mpv and a callback notified whenever HDR output mode or target peak changes.
pub fn attach_mpv(mpv: Arc<Mpv>, on_mode: impl Fn(bool, Option<u32>) + 'static) {
    let own_peak = mpv
        .get_property("target-peak", Kind::String)
        .is_some_and(|v| v.as_str() != Some("auto"));
    let own_icc = mpv
        .get_property("icc-profile", Kind::String)
        .and_then(|v| v.as_str().map(String::from))
        .unwrap_or_default();
    STATE.with_borrow_mut(|s| {
        s.mpv = Some(mpv);
        s.on_mode = Some(Box::new(on_mode));
        s.own_peak = own_peak;
        s.own_icc = own_icc;
    });
    if env_override() == Some(true) {
        set_display_hdr(DisplayHdr {
            active: true,
            peak_nits: None,
        });
    }
}

/// Attaches Wayland `wp-color-management-v1` surface feedback to the window once realised.
pub fn attach_surface(surface: &gdk::Surface, direct_subsurface: bool) {
    let can_present = direct_subsurface || supports_color_state();
    STATE.with_borrow_mut(|s| {
        s.can_present_hdr = can_present;
    });
    if !can_present {
        log::info!(
            "linux hdr unavailable: no Wayland HDR subsurface and GTK {} < 4.16",
            gtk4::minor_version()
        );
        return;
    }
    if let Some(forced) = env_override() {
        log::info!("linux hdr overridden by AIOSTREAMS_LINUX_HDR={forced}");
        set_display_hdr(DisplayHdr {
            active: forced,
            peak_nits: None,
        });
        return;
    }
    let Some(wl_display) = wl_display_of(&surface.display()) else {
        return;
    };
    let Some(wl_surface) = wl_surface_of(surface) else {
        return;
    };
    let feedback = WaylandFeedback::attach(wl_display, wl_surface);
    STATE.with_borrow_mut(|s| {
        s.wayland = feedback;
    });
}

pub fn shutdown() {
    STATE.with_borrow_mut(|s| {
        s.wayland = None;
        s.mpv = None;
        s.on_mode = None;
        s.can_present_hdr = false;
        s.subsurface_suspended = false;
        s.applied = None;
        s.dirty = false;
        s.surface_hdr_unsupported = false;
    });
}

/// Suspends HDR while the direct Wayland subsurface cannot be used (e.g. rounded mini-player)
/// on GTK versions that cannot tag `GdkTexture` with `rec2100-pq`.
pub fn set_direct_subsurface_suspended(suspended: bool) {
    if supports_color_state() {
        return;
    }
    let changed = STATE.with_borrow_mut(|s| {
        let changed = s.subsurface_suspended != suspended;
        s.subsurface_suspended = suspended;
        changed
    });
    if changed {
        apply();
    }
}

pub fn is_direct_subsurface_suspended() -> bool {
    STATE.with_borrow(|s| s.subsurface_suspended)
}

/// Retries a pending HDR/SDR transition outside `FrameRenderer::draw`.
pub fn retry_apply() {
    glib::idle_add_once(apply);
}

/// Called if the offscreen surface cannot allocate an HDR framebuffer, switching mpv back to SDR.
pub fn disable_hdr_surface() {
    let first = STATE.with_borrow_mut(|s| {
        let changed = !s.surface_hdr_unsupported;
        s.surface_hdr_unsupported = true;
        changed
    });
    if first {
        // Defer outside `FrameRenderer::draw` to avoid re-entrantly borrowing `FRAMES`.
        glib::idle_add_once(apply);
    }
}

/// Called from mpv's event thread whenever the video's transfer/primaries change.
pub fn update(gamma: Option<String>, _primaries: Option<String>) {
    let video_hdr = gamma.as_deref().is_some_and(|g| matches!(g, "pq" | "hlg"));
    glib::idle_add_once(move || {
        let (wait, generation) = STATE.with_borrow_mut(|s| {
            s.off_pending = s.off_pending.wrapping_add(1);
            let wait = !video_hdr && s.applied.is_some();
            s.video_hdr = video_hdr;
            (wait, s.off_pending)
        });
        // Keep HDR engaged briefly across episode transitions.
        if wait {
            glib::timeout_add_local_once(Duration::from_millis(1500), move || {
                if STATE.with_borrow(|s| s.off_pending) == generation {
                    apply();
                }
            });
        } else {
            apply();
        }
    });
}

fn set_display_hdr(display: DisplayHdr) {
    STATE.with_borrow_mut(|s| {
        s.display = display;
    });
    apply();
}

fn apply() {
    let mode_changed = STATE.with_borrow_mut(|s| {
        if !s.can_present_hdr && !supports_color_state() {
            return None;
        }
        let want_hdr = s.video_hdr
            && s.display.active
            && !s.surface_hdr_unsupported
            && !s.subsurface_suspended;
        if want_hdr {
            s.switch_on()
        } else {
            s.switch_off()
        }
    });
    if let Some((on, peak)) = mode_changed {
        STATE.with_borrow(|s| {
            if let Some(cb) = &s.on_mode {
                cb(on, peak);
            }
        });
    }
}

impl State {
    fn switch_on(&mut self) -> Option<(bool, Option<u32>)> {
        let prev_peak = self.applied.as_ref().and_then(|a| a.target_peak);
        let target_peak = (!self.own_peak)
            .then_some(self.display.peak_nits)
            .flatten()
            .map(|peak| match prev_peak {
                // Avoid rebuilding shaders on minor luminance drifts.
                Some(old) if peak.abs_diff(old) * 20 < old => old,
                _ => peak,
            });
        let want = Applied { target_peak };
        if !self.dirty && self.applied.as_ref() == Some(&want) {
            return None;
        }
        let mpv = self.mpv.clone()?;
        let was_on = self.applied.is_some();
        let mut ok = true;
        if !was_on || self.dirty {
            for (name, value) in [
                ("target-prim", "bt.2020"),
                ("target-trc", "pq"),
                ("icc-profile", ""),
            ] {
                ok &= set_async(&mpv, name, value);
            }
        }
        if let Some(peak) = want.target_peak {
            ok &= set_async(&mpv, "target-peak", &peak.to_string());
        } else if !self.own_peak && (prev_peak.is_some() || self.dirty) {
            ok &= set_async(&mpv, "target-peak", "auto");
        }
        if !ok {
            self.dirty = true;
            return None;
        }
        self.dirty = false;
        log::info!(
            "hdr on target-prim=bt.2020 target-trc=pq target-peak={}",
            target_peak.map_or_else(
                || if self.own_peak { "mpv.conf" } else { "auto" }.into(),
                |p| p.to_string()
            )
        );
        self.applied = Some(want);
        Some((true, target_peak))
    }

    fn switch_off(&mut self) -> Option<(bool, Option<u32>)> {
        if !self.dirty && self.applied.is_none() {
            return None;
        }
        let mpv = self.mpv.clone()?;
        let mut ok = set_async(&mpv, "target-prim", "auto");
        ok &= set_async(&mpv, "target-trc", "auto");
        if !self.own_icc.is_empty() {
            ok &= set_async(&mpv, "icc-profile", &self.own_icc);
        }
        if !self.own_peak {
            ok &= set_async(&mpv, "target-peak", "auto");
        }
        if !ok {
            self.dirty = true;
            return None;
        }
        self.dirty = false;
        let was_on = self.applied.take().is_some();
        log::info!("hdr off");
        was_on.then_some((false, None))
    }
}

fn set_async(mpv: &Mpv, name: &str, value: &str) -> bool {
    match mpv.set_property_async(name, value) {
        Ok(()) => true,
        Err(e) => {
            log::warn!("mpv {name}={value}: {e}");
            false
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hdr_evaluation_detects_pq_and_hlg() {
        let pq = InfoAccum {
            tf_named: Some(CM_TF_ST2084_PQ),
            min_lum: None,
            max_lum: Some(10000),
            reference_lum: Some(203),
            target_max_lum: Some(1000),
        };
        assert_eq!(
            evaluate_display_hdr(&pq, true),
            DisplayHdr {
                active: true,
                peak_nits: Some(1000),
            }
        );
        // Without compositor PQ+BT2020 support, HDR stays off.
        assert_eq!(evaluate_display_hdr(&pq, false), DisplayHdr::default());

        let hlg = InfoAccum {
            tf_named: Some(CM_TF_HLG),
            min_lum: None,
            max_lum: Some(1000),
            reference_lum: Some(203),
            target_max_lum: None,
        };
        assert_eq!(
            evaluate_display_hdr(&hlg, true),
            DisplayHdr {
                active: true,
                peak_nits: Some(1000),
            }
        );
    }

    #[test]
    fn hdr_evaluation_treats_sdr_as_inactive() {
        let sdr = InfoAccum {
            tf_named: Some(2), // gamma22
            min_lum: None,
            max_lum: Some(203),
            reference_lum: Some(203),
            target_max_lum: Some(203),
        };
        assert_eq!(evaluate_display_hdr(&sdr, true), DisplayHdr::default());
    }

    #[test]
    fn hdr_evaluation_detects_ext_linear_scrgb() {
        let scrgb = InfoAccum {
            tf_named: Some(CM_TF_EXT_LINEAR),
            min_lum: None,
            max_lum: Some(1000),
            reference_lum: Some(203),
            target_max_lum: Some(800),
        };
        assert_eq!(
            evaluate_display_hdr(&scrgb, true),
            DisplayHdr {
                active: true,
                peak_nits: Some(800),
            }
        );
    }

    #[test]
    fn hdr_evaluation_scales_peak_to_pq_reference_white() {
        // KWin HDR display (400 nits) with SDR brightness slider raised to 300 nits:
        // headroom = 400/300 -> 203 * 400/300 = 271 nits in PQ space.
        let high_sdr = InfoAccum {
            tf_named: Some(2), // gamma22 preferred with extended target luminance
            min_lum: Some(0.0),
            max_lum: Some(400),
            reference_lum: Some(300),
            target_max_lum: Some(400),
        };
        assert_eq!(
            evaluate_display_hdr(&high_sdr, true),
            DisplayHdr {
                active: true,
                peak_nits: Some(271),
            }
        );

        // Same 400-nit display with SDR brightness slider lowered to 100 nits:
        // headroom = 400/100 = 4x -> 203 * 4 = 812 nits in PQ space.
        let low_sdr = InfoAccum {
            tf_named: Some(2),
            min_lum: Some(0.0),
            max_lum: Some(400),
            reference_lum: Some(100),
            target_max_lum: Some(400),
        };
        assert_eq!(
            evaluate_display_hdr(&low_sdr, true),
            DisplayHdr {
                active: true,
                peak_nits: Some(812),
            }
        );
    }
}
