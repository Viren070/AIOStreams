//! Direct Wayland HDR subsurface presenter (`wl_subsurface` + `wp_viewporter` +
//! `zwp_linux_dmabuf_v1` + `wp_color_manager_v1`).
//!
//! GTK 4.18–4.24 disables `wp_color_manager_v1` unless `GDK_DEBUG=color-mgmt` is set, and even
//! with it enabled rejects compositors that omit `WP_COLOR_MANAGER_V1_TRANSFER_FUNCTION_SRGB`
//! (such as KWin/KDE Plasma), causing `GtkGraphicsOffload` to reject `rec2100-pq` DMA-BUFs and
//! fall back to SDR sRGB compositing. Presenting HDR DMA-BUFs on our own Wayland subsurface placed
//! directly below GTK's window surface avoids that path entirely and lets us pass accurate PQ +
//! `MaxCLL` / mastering-luminance metadata directly to the compositor.

use std::ffi::{CStr, c_char, c_int, c_void};
use std::os::fd::RawFd;
use std::ptr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, OnceLock};

use gtk4::prelude::*;
use gtk4::{gdk, glib};
use libloading::Library;

const WL_MARSHAL_FLAG_DESTROY: u32 = 1;
const WL_DISPLAY_GET_REGISTRY: u32 = 1;
const WL_REGISTRY_BIND: u32 = 0;

// wl_compositor
const COMPOSITOR_CREATE_SURFACE: u32 = 0;
const COMPOSITOR_CREATE_REGION: u32 = 1;

// wl_region
const REGION_DESTROY: u32 = 0;
const REGION_ADD: u32 = 1;

// wl_surface
const SURFACE_DESTROY: u32 = 0;
const SURFACE_ATTACH: u32 = 1;
const SURFACE_DAMAGE: u32 = 2;
const SURFACE_SET_OPAQUE_REGION: u32 = 4;
const SURFACE_SET_INPUT_REGION: u32 = 5;
const SURFACE_COMMIT: u32 = 6;
const SURFACE_DAMAGE_BUFFER: u32 = 9;

// wl_subcompositor
const SUBCOMPOSITOR_DESTROY: u32 = 0;
const SUBCOMPOSITOR_GET_SUBSURFACE: u32 = 1;

// wl_subsurface
const SUBSURFACE_DESTROY: u32 = 0;
const SUBSURFACE_SET_POSITION: u32 = 1;
const SUBSURFACE_PLACE_BELOW: u32 = 3;
const SUBSURFACE_SET_DESYNC: u32 = 5;

// wl_buffer
const BUFFER_DESTROY: u32 = 0;
const BUFFER_EVT_RELEASE: u32 = 0;

// wp_viewporter / wp_viewport
const VIEWPORTER_DESTROY: u32 = 0;
const VIEWPORTER_GET_VIEWPORT: u32 = 1;
const VIEWPORT_DESTROY: u32 = 0;
const VIEWPORT_SET_DESTINATION: u32 = 2;

// zwp_linux_dmabuf_v1 / zwp_linux_buffer_params_v1
const DMABUF_DESTROY: u32 = 0;
const DMABUF_CREATE_PARAMS: u32 = 1;
const PARAMS_DESTROY: u32 = 0;
const PARAMS_ADD: u32 = 1;
const PARAMS_CREATE: u32 = 2;
const PARAMS_EVT_CREATED: u32 = 0;
const PARAMS_EVT_FAILED: u32 = 1;

// wp_color_manager_v1 (color-management-v1.xml, v1)
const CM_DESTROY: u32 = 0;
const CM_GET_SURFACE: u32 = 2;
const CM_CREATE_PARAMETRIC_CREATOR: u32 = 5;
const CM_EVT_SUPPORTED_INTENT: u32 = 0;
const CM_EVT_SUPPORTED_FEATURE: u32 = 1;
const CM_EVT_SUPPORTED_TF_NAMED: u32 = 2;
const CM_EVT_SUPPORTED_PRIMARIES_NAMED: u32 = 3;
const CM_INTENT_PERCEPTUAL: u32 = 0;
const CM_FEATURE_PARAMETRIC: u32 = 1;
const CM_FEATURE_SET_MASTERING_DISPLAY_PRIMARIES: u32 = 5;
const CM_PRIMARIES_BT2020: u32 = 6;
const CM_TF_ST2084_PQ: u32 = 11;

// wp_color_management_surface_v1
const CM_SURFACE_DESTROY: u32 = 0;
const CM_SURFACE_SET_IMAGE_DESCRIPTION: u32 = 1;

// wp_image_description_creator_params_v1
const CREATOR_CREATE: u32 = 0;
const CREATOR_SET_TF_NAMED: u32 = 1;
const CREATOR_SET_PRIMARIES_NAMED: u32 = 3;
const CREATOR_SET_MASTERING_LUMINANCE: u32 = 7;
const CREATOR_SET_MAX_CLL: u32 = 8;

// wp_image_description_v1
const DESC_DESTROY: u32 = 0;
const DESC_EVT_FAILED: u32 = 0;
const DESC_EVT_READY: u32 = 1;

/// PQ default minimum luminance in units of 1/10000 cd/m² (0.005 nits).
const PQ_MIN_LUM_10000: u32 = 50;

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
    wl_compositor_interface: *const WlInterface,
    wl_surface_interface: *const WlInterface,
    wl_region_interface: *const WlInterface,
    wl_subcompositor_interface: *const WlInterface,
    wl_subsurface_interface: *const WlInterface,
    wl_buffer_interface: *const WlInterface,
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

// SAFETY: plain function pointers and immutable Wayland interface descriptors.
unsafe impl Send for WlApi {}
unsafe impl Sync for WlApi {}

fn wl_api() -> Option<&'static WlApi> {
    static WL: OnceLock<Option<WlApi>> = OnceLock::new();
    WL.get_or_init(|| {
        // SAFETY: system library with no initialisers depending on us.
        let lib = unsafe { Library::new("libwayland-client.so.0") }.ok()?;
        unsafe {
            Some(WlApi {
                wl_registry_interface: *lib
                    .get::<*const WlInterface>(b"wl_registry_interface\0")
                    .ok()?,
                wl_compositor_interface: *lib
                    .get::<*const WlInterface>(b"wl_compositor_interface\0")
                    .ok()?,
                wl_surface_interface: *lib
                    .get::<*const WlInterface>(b"wl_surface_interface\0")
                    .ok()?,
                wl_region_interface: *lib
                    .get::<*const WlInterface>(b"wl_region_interface\0")
                    .ok()?,
                wl_subcompositor_interface: *lib
                    .get::<*const WlInterface>(b"wl_subcompositor_interface\0")
                    .ok()?,
                wl_subsurface_interface: *lib
                    .get::<*const WlInterface>(b"wl_subsurface_interface\0")
                    .ok()?,
                wl_buffer_interface: *lib
                    .get::<*const WlInterface>(b"wl_buffer_interface\0")
                    .ok()?,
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

struct ExtInterfaces {
    null_types: [*const WlInterface; 8],
    viewporter_get_types: [*const WlInterface; 2],
    dmabuf_create_params_types: [*const WlInterface; 1],
    params_create_immed_types: [*const WlInterface; 5],
    params_created_types: [*const WlInterface; 1],
    cm_get_surface_types: [*const WlInterface; 2],
    cm_creator_types: [*const WlInterface; 1],
    cm_surface_set_types: [*const WlInterface; 2],
    creator_create_types: [*const WlInterface; 1],
    viewporter_requests: [WlMessage; 2],
    viewport_requests: [WlMessage; 3],
    dmabuf_requests: [WlMessage; 2],
    dmabuf_events: [WlMessage; 2],
    params_requests: [WlMessage; 4],
    params_events: [WlMessage; 2],
    cm_requests: [WlMessage; 7],
    cm_events: [WlMessage; 5],
    cm_surface_requests: [WlMessage; 3],
    creator_requests: [WlMessage; 10],
    desc_requests: [WlMessage; 2],
    desc_events: [WlMessage; 2],
    viewporter: WlInterface,
    viewport: WlInterface,
    dmabuf: WlInterface,
    params: WlInterface,
    cm: WlInterface,
    cm_surface: WlInterface,
    creator: WlInterface,
    image_desc: WlInterface,
}

// SAFETY: immutable once initialised inside `OnceLock`.
unsafe impl Send for ExtInterfaces {}
unsafe impl Sync for ExtInterfaces {}

fn ext_interfaces(wl: &'static WlApi) -> &'static ExtInterfaces {
    static IFACES: OnceLock<Box<ExtInterfaces>> = OnceLock::new();
    IFACES.get_or_init(|| {
        let mut b = Box::new(ExtInterfaces {
            null_types: [ptr::null(); 8],
            viewporter_get_types: [ptr::null(), wl.wl_surface_interface],
            dmabuf_create_params_types: [ptr::null()],
            params_create_immed_types: [
                wl.wl_buffer_interface,
                ptr::null(),
                ptr::null(),
                ptr::null(),
                ptr::null(),
            ],
            params_created_types: [wl.wl_buffer_interface],
            cm_get_surface_types: [ptr::null(), wl.wl_surface_interface],
            cm_creator_types: [ptr::null()],
            cm_surface_set_types: [ptr::null(), ptr::null()],
            creator_create_types: [ptr::null()],
            viewporter_requests: [
                WlMessage {
                    name: c"destroy".as_ptr(),
                    signature: c"".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"get_viewport".as_ptr(),
                    signature: c"no".as_ptr(),
                    types: ptr::null(),
                },
            ],
            viewport_requests: [
                WlMessage {
                    name: c"destroy".as_ptr(),
                    signature: c"".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"set_source".as_ptr(),
                    signature: c"ffff".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"set_destination".as_ptr(),
                    signature: c"ii".as_ptr(),
                    types: ptr::null(),
                },
            ],
            dmabuf_requests: [
                WlMessage {
                    name: c"destroy".as_ptr(),
                    signature: c"".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"create_params".as_ptr(),
                    signature: c"n".as_ptr(),
                    types: ptr::null(),
                },
            ],
            dmabuf_events: [
                WlMessage {
                    name: c"format".as_ptr(),
                    signature: c"u".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"modifier".as_ptr(),
                    signature: c"3uuu".as_ptr(),
                    types: ptr::null(),
                },
            ],
            params_requests: [
                WlMessage {
                    name: c"destroy".as_ptr(),
                    signature: c"".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"add".as_ptr(),
                    signature: c"huuuuu".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"create".as_ptr(),
                    signature: c"iiuu".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"create_immed".as_ptr(),
                    signature: c"2niiuu".as_ptr(),
                    types: ptr::null(),
                },
            ],
            params_events: [
                WlMessage {
                    name: c"created".as_ptr(),
                    signature: c"n".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"failed".as_ptr(),
                    signature: c"".as_ptr(),
                    types: ptr::null(),
                },
            ],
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
            cm_surface_requests: [
                WlMessage {
                    name: c"destroy".as_ptr(),
                    signature: c"".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"set_image_description".as_ptr(),
                    signature: c"ou".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"unset_image_description".as_ptr(),
                    signature: c"".as_ptr(),
                    types: ptr::null(),
                },
            ],
            creator_requests: [
                WlMessage {
                    name: c"create".as_ptr(),
                    signature: c"n".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"set_tf_named".as_ptr(),
                    signature: c"u".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"set_tf_power".as_ptr(),
                    signature: c"u".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"set_primaries_named".as_ptr(),
                    signature: c"u".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"set_primaries".as_ptr(),
                    signature: c"iiiiiiii".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"set_luminances".as_ptr(),
                    signature: c"uuu".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"set_mastering_display_primaries".as_ptr(),
                    signature: c"iiiiiiii".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"set_mastering_luminance".as_ptr(),
                    signature: c"uu".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"set_max_cll".as_ptr(),
                    signature: c"u".as_ptr(),
                    types: ptr::null(),
                },
                WlMessage {
                    name: c"set_max_fall".as_ptr(),
                    signature: c"u".as_ptr(),
                    types: ptr::null(),
                },
            ],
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
            viewporter: WlInterface {
                name: c"wp_viewporter".as_ptr(),
                version: 1,
                method_count: 2,
                methods: ptr::null(),
                event_count: 0,
                events: ptr::null(),
            },
            viewport: WlInterface {
                name: c"wp_viewport".as_ptr(),
                version: 1,
                method_count: 3,
                methods: ptr::null(),
                event_count: 0,
                events: ptr::null(),
            },
            dmabuf: WlInterface {
                name: c"zwp_linux_dmabuf_v1".as_ptr(),
                version: 3,
                method_count: 2,
                methods: ptr::null(),
                event_count: 2,
                events: ptr::null(),
            },
            params: WlInterface {
                name: c"zwp_linux_buffer_params_v1".as_ptr(),
                version: 3,
                method_count: 4,
                methods: ptr::null(),
                event_count: 2,
                events: ptr::null(),
            },
            cm: WlInterface {
                name: c"wp_color_manager_v1".as_ptr(),
                version: 1,
                method_count: 7,
                methods: ptr::null(),
                event_count: 5,
                events: ptr::null(),
            },
            cm_surface: WlInterface {
                name: c"wp_color_management_surface_v1".as_ptr(),
                version: 1,
                method_count: 3,
                methods: ptr::null(),
                event_count: 0,
                events: ptr::null(),
            },
            creator: WlInterface {
                name: c"wp_image_description_creator_params_v1".as_ptr(),
                version: 1,
                method_count: 10,
                methods: ptr::null(),
                event_count: 0,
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
        });

        let null_ptr = b.null_types.as_ptr();
        let viewport_ptr = &raw const b.viewport;
        let params_ptr = &raw const b.params;
        let cm_surface_ptr = &raw const b.cm_surface;
        let creator_ptr = &raw const b.creator;
        let image_desc_ptr = &raw const b.image_desc;

        b.viewporter_get_types[0] = viewport_ptr;
        b.dmabuf_create_params_types[0] = params_ptr;
        b.cm_get_surface_types[0] = cm_surface_ptr;
        b.cm_creator_types[0] = creator_ptr;
        b.cm_surface_set_types[0] = image_desc_ptr;
        b.creator_create_types[0] = image_desc_ptr;

        for m in &mut b.viewporter_requests {
            m.types = null_ptr;
        }
        b.viewporter_requests[1].types = b.viewporter_get_types.as_ptr();
        for m in &mut b.viewport_requests {
            m.types = null_ptr;
        }
        for m in &mut b.dmabuf_requests {
            m.types = null_ptr;
        }
        b.dmabuf_requests[1].types = b.dmabuf_create_params_types.as_ptr();
        for m in &mut b.dmabuf_events {
            m.types = null_ptr;
        }
        for m in &mut b.params_requests {
            m.types = null_ptr;
        }
        b.params_requests[3].types = b.params_create_immed_types.as_ptr();
        b.params_events[0].types = b.params_created_types.as_ptr();
        b.params_events[1].types = null_ptr;

        for m in &mut b.cm_requests {
            m.types = null_ptr;
        }
        b.cm_requests[2].types = b.cm_get_surface_types.as_ptr();
        b.cm_requests[5].types = b.cm_creator_types.as_ptr();
        for m in &mut b.cm_events {
            m.types = null_ptr;
        }
        for m in &mut b.cm_surface_requests {
            m.types = null_ptr;
        }
        b.cm_surface_requests[1].types = b.cm_surface_set_types.as_ptr();
        for m in &mut b.creator_requests {
            m.types = null_ptr;
        }
        b.creator_requests[0].types = b.creator_create_types.as_ptr();
        for m in &mut b.desc_requests {
            m.types = null_ptr;
        }
        for m in &mut b.desc_events {
            m.types = null_ptr;
        }

        b.viewporter.methods = b.viewporter_requests.as_ptr();
        b.viewport.methods = b.viewport_requests.as_ptr();
        b.dmabuf.methods = b.dmabuf_requests.as_ptr();
        b.dmabuf.events = b.dmabuf_events.as_ptr();
        b.params.methods = b.params_requests.as_ptr();
        b.params.events = b.params_events.as_ptr();
        b.cm.methods = b.cm_requests.as_ptr();
        b.cm.events = b.cm_events.as_ptr();
        b.cm_surface.methods = b.cm_surface_requests.as_ptr();
        b.creator.methods = b.creator_requests.as_ptr();
        b.image_desc.methods = b.desc_requests.as_ptr();
        b.image_desc.events = b.desc_events.as_ptr();

        b
    })
}

/// Outcome of attempting to commit a DMA-BUF to the Wayland HDR subsurface.
pub enum CommitOutcome {
    /// Committed to the subsurface; `parent_needs_commit` signals GTK should commit its surface.
    Committed { parent_needs_commit: bool },
    /// Waiting for the compositor to emit `wp_image_description_v1::ready` asynchronously.
    PendingDescription,
    /// Image description failed or subsurface cannot present this buffer.
    Failed,
}

/// Logical surface coordinates relative to the parent GTK `wl_surface`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SurfaceRect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

/// Plane metadata for importing a DMA-BUF into a Wayland `wl_buffer`.
pub struct DmabufPlane {
    pub fd: RawFd,
    pub offset: u32,
    pub stride: u32,
}

/// A `wl_buffer` backed by one of our GBM DMA-BUF slots, releasing `in_use` when the compositor
/// sends `wl_buffer::release`.
pub struct WlDmabufBuffer {
    wl: &'static WlApi,
    proxy: *mut c_void,
    release_state: *mut Arc<AtomicBool>,
}

impl WlDmabufBuffer {
    pub fn raw(&self) -> *mut c_void {
        self.proxy
    }
}

impl Drop for WlDmabufBuffer {
    fn drop(&mut self) {
        unsafe {
            if !self.proxy.is_null() {
                (self.wl.marshal_array_flags)(
                    self.proxy,
                    BUFFER_DESTROY,
                    ptr::null(),
                    1,
                    WL_MARSHAL_FLAG_DESTROY,
                    ptr::null_mut(),
                );
                self.proxy = ptr::null_mut();
            }
            if !self.release_state.is_null() {
                // SAFETY: proxy is destroyed above, so libwayland-client will never call the
                // buffer dispatcher again.
                drop(Box::from_raw(self.release_state));
                self.release_state = ptr::null_mut();
            }
        }
    }
}

unsafe extern "C" fn buffer_dispatcher(
    impl_data: *const c_void,
    _proxy: *mut c_void,
    opcode: u32,
    _msg: *const WlMessage,
    _args: *mut WlArgument,
) -> c_int {
    if opcode == BUFFER_EVT_RELEASE && !impl_data.is_null() {
        // SAFETY: `impl_data` is the boxed `Arc<AtomicBool>` kept alive until `WlDmabufBuffer::drop`.
        let in_use = unsafe { &*(impl_data as *const Arc<AtomicBool>) };
        in_use.store(false, Ordering::Release);
    }
    0
}

#[repr(C)]
struct QueueSource {
    base: glib::ffi::GSource,
    display: *mut c_void,
    queue: *mut c_void,
    dispatch_pending: unsafe extern "C" fn(*mut c_void, *mut c_void) -> c_int,
}

unsafe extern "C" fn queue_source_prepare(
    source: *mut glib::ffi::GSource,
    timeout: *mut c_int,
) -> glib::ffi::gboolean {
    unsafe {
        *timeout = -1;
        let q = &*(source as *const QueueSource);
        (q.dispatch_pending)(q.display, q.queue);
    }
    glib::ffi::GFALSE
}

unsafe extern "C" fn queue_source_check(source: *mut glib::ffi::GSource) -> glib::ffi::gboolean {
    unsafe {
        let q = &*(source as *const QueueSource);
        (q.dispatch_pending)(q.display, q.queue);
    }
    glib::ffi::GFALSE
}

unsafe extern "C" fn queue_source_dispatch(
    _source: *mut glib::ffi::GSource,
    _callback: glib::ffi::GSourceFunc,
    _user_data: glib::ffi::gpointer,
) -> glib::ffi::gboolean {
    glib::ffi::GTRUE
}

static mut QUEUE_SOURCE_FUNCS: glib::ffi::GSourceFuncs = glib::ffi::GSourceFuncs {
    prepare: Some(queue_source_prepare),
    check: Some(queue_source_check),
    dispatch: Some(queue_source_dispatch),
    finalize: None,
    closure_callback: None,
    closure_marshal: None,
};

#[derive(Clone, Copy, PartialEq, Eq)]
enum DescStatus {
    Pending,
    Ready,
    Failed,
}

#[derive(Default)]
struct ParamsCreateState {
    buffer: *mut c_void,
    done: bool,
    failed: bool,
}

unsafe extern "C" fn params_dispatcher(
    impl_data: *const c_void,
    _proxy: *mut c_void,
    opcode: u32,
    _msg: *const WlMessage,
    args: *mut WlArgument,
) -> c_int {
    // SAFETY: `impl_data` points to `ParamsCreateState` live for the duration of `roundtrip_queue`.
    let state = unsafe { &mut *(impl_data as *mut ParamsCreateState) };
    match opcode {
        PARAMS_EVT_CREATED => {
            state.buffer = unsafe { (*args).o };
            state.done = true;
        }
        PARAMS_EVT_FAILED => {
            state.failed = true;
            state.done = true;
        }
        _ => {}
    }
    0
}

struct PendingDescState {
    status: std::cell::Cell<DescStatus>,
    in_roundtrip: std::cell::Cell<bool>,
    on_ready: fn(),
}

unsafe extern "C" fn desc_ready_dispatcher(
    impl_data: *const c_void,
    _proxy: *mut c_void,
    opcode: u32,
    _msg: *const WlMessage,
    args: *mut WlArgument,
) -> c_int {
    // SAFETY: `impl_data` points to the heap-allocated `PendingDescState` owned by `PendingDesc`,
    // which destroys the `wp_image_description_v1` proxy before freeing the state.
    let state = unsafe { &*(impl_data as *const PendingDescState) };
    match opcode {
        DESC_EVT_READY => {
            state.status.set(DescStatus::Ready);
            if !state.in_roundtrip.get() {
                glib::idle_add_once(state.on_ready);
            }
        }
        DESC_EVT_FAILED => {
            state.status.set(DescStatus::Failed);
            let cause = unsafe { (*args).u };
            let msg = unsafe {
                let s = (*args.add(1)).s;
                if s.is_null() {
                    ""
                } else {
                    CStr::from_ptr(s).to_str().unwrap_or("")
                }
            };
            log::warn!("wayland hdr image description failed cause={cause} msg={msg:?}");
            if !state.in_roundtrip.get() {
                glib::idle_add_once(state.on_ready);
            }
        }
        _ => {}
    }
    0
}

struct PendingDesc {
    wl: &'static WlApi,
    proxy: *mut c_void,
    peak: Option<u32>,
    state: *mut PendingDescState,
}

impl PendingDesc {
    fn status(&self) -> DescStatus {
        // SAFETY: `state` is allocated via `Box::into_raw` and lives until `Drop`.
        unsafe { (&*self.state).status.get() }
    }

    fn set_in_roundtrip(&self, active: bool) {
        // SAFETY: `state` is allocated via `Box::into_raw` and lives until `Drop`.
        unsafe { (&*self.state).in_roundtrip.set(active) };
    }

    /// Transfers ownership of the ready `wp_image_description_v1` proxy out of `PendingDesc`.
    /// Note: in `color-management-v1` v1, `ready` is a terminal event so no further events fire.
    fn take_proxy(mut self) -> *mut c_void {
        let proxy = self.proxy;
        self.proxy = ptr::null_mut();
        proxy
    }
}

impl Drop for PendingDesc {
    fn drop(&mut self) {
        unsafe {
            if !self.proxy.is_null() {
                (self.wl.marshal_array_flags)(
                    self.proxy,
                    DESC_DESTROY,
                    ptr::null(),
                    1,
                    WL_MARSHAL_FLAG_DESTROY,
                    ptr::null_mut(),
                );
                self.proxy = ptr::null_mut();
            }
            if !self.state.is_null() {
                drop(Box::from_raw(self.state));
                self.state = ptr::null_mut();
            }
        }
    }
}

/// Separate heap-allocated capability state written by Wayland init dispatchers without aliasing
/// `&WaylandSubsurface`.
struct InitState {
    wl: &'static WlApi,
    ifaces: &'static ExtInterfaces,
    compositor: *mut c_void,
    compositor_version: u32,
    subcompositor: *mut c_void,
    viewporter: *mut c_void,
    dmabuf: *mut c_void,
    dmabuf_version: u32,
    color_manager: *mut c_void,
    has_perceptual: bool,
    has_parametric: bool,
    has_mastering: bool,
    has_pq: bool,
    has_bt2020: bool,
}

/// Direct Wayland subsurface attached below GTK's window `wl_surface` for true PQ HDR output.
pub struct WaylandSubsurface {
    wl: &'static WlApi,
    ifaces: &'static ExtInterfaces,
    display: *mut c_void,
    queue: *mut c_void,
    display_wrapper: *mut c_void,
    compositor: *mut c_void,
    compositor_version: u32,
    subcompositor: *mut c_void,
    viewporter: *mut c_void,
    dmabuf: *mut c_void,
    dmabuf_version: u32,
    color_manager: *mut c_void,
    parent_surface: *mut c_void,
    surface: *mut c_void,
    subsurface: *mut c_void,
    viewport: *mut c_void,
    cm_surface: *mut c_void,
    image_desc: *mut c_void,
    pending_desc: Option<PendingDesc>,
    has_mastering: bool,
    active_peak: Option<Option<u32>>,
    rejected_peak: Option<Option<u32>>,
    on_desc_ready: fn(),
    last_rect: Option<SurfaceRect>,
    mapped: bool,
    source: *mut glib::ffi::GSource,
    /// Kept alive for as long as `color_manager` may receive events.
    _cm_caps: *mut InitState,
}

unsafe extern "C" fn registry_dispatcher(
    impl_data: *const c_void,
    registry: *mut c_void,
    opcode: u32,
    _msg: *const WlMessage,
    args: *mut WlArgument,
) -> c_int {
    if opcode != 0 {
        return 0;
    }
    // SAFETY: `impl_data` is a mutable raw pointer from `Box::into_raw(Box<InitState>)` with no
    // active Rust references during `roundtrip_queue`.
    let init = unsafe { &mut *(impl_data as *mut InitState) };
    let name = unsafe { (*args).u };
    let iface_ptr = unsafe { (*args.add(1)).s };
    let version = unsafe { (*args.add(2)).u };
    if iface_ptr.is_null() {
        return 0;
    }
    let iface = unsafe { CStr::from_ptr(iface_ptr) };

    let bind = |target: *const WlInterface, ver: u32| -> *mut c_void {
        let mut bind_args = [
            WlArgument { u: name },
            WlArgument { s: iface_ptr },
            WlArgument { u: ver },
            WlArgument { o: ptr::null_mut() },
        ];
        unsafe {
            (init.wl.marshal_array_flags)(
                registry,
                WL_REGISTRY_BIND,
                target,
                ver,
                0,
                bind_args.as_mut_ptr(),
            )
        }
    };

    if iface == c"wl_compositor" && init.compositor.is_null() {
        let ver = version.min(4);
        init.compositor = bind(init.wl.wl_compositor_interface, ver);
        init.compositor_version = ver;
    } else if iface == c"wl_subcompositor" && init.subcompositor.is_null() {
        init.subcompositor = bind(init.wl.wl_subcompositor_interface, 1);
    } else if iface == c"wp_viewporter" && init.viewporter.is_null() {
        init.viewporter = bind(&init.ifaces.viewporter, 1);
    } else if iface == c"zwp_linux_dmabuf_v1" && init.dmabuf.is_null() {
        let ver = version.min(3);
        init.dmabuf = bind(&init.ifaces.dmabuf, ver);
        init.dmabuf_version = ver;
    } else if iface == c"wp_color_manager_v1" && init.color_manager.is_null() {
        let proxy = bind(&init.ifaces.cm, 1);
        if !proxy.is_null() {
            init.color_manager = proxy;
            unsafe {
                (init.wl.add_dispatcher)(proxy, cm_dispatcher, impl_data, ptr::null_mut());
            }
        }
    }
    0
}

unsafe extern "C" fn cm_dispatcher(
    impl_data: *const c_void,
    _proxy: *mut c_void,
    opcode: u32,
    _msg: *const WlMessage,
    args: *mut WlArgument,
) -> c_int {
    // SAFETY: `impl_data` is the `Box::into_raw(Box<InitState>)` owned by `WaylandSubsurface` until
    // after `color_manager` is destroyed in `Drop`.
    let init = unsafe { &mut *(impl_data as *mut InitState) };
    let val = unsafe { (*args).u };
    match opcode {
        CM_EVT_SUPPORTED_INTENT if val == CM_INTENT_PERCEPTUAL => init.has_perceptual = true,
        CM_EVT_SUPPORTED_FEATURE => match val {
            CM_FEATURE_PARAMETRIC => init.has_parametric = true,
            CM_FEATURE_SET_MASTERING_DISPLAY_PRIMARIES => init.has_mastering = true,
            _ => {}
        },
        CM_EVT_SUPPORTED_TF_NAMED if val == CM_TF_ST2084_PQ => init.has_pq = true,
        CM_EVT_SUPPORTED_PRIMARIES_NAMED if val == CM_PRIMARIES_BT2020 => init.has_bt2020 = true,
        _ => {}
    }
    0
}

fn wl_surface_of(surface: &gdk::Surface) -> Option<*mut c_void> {
    let name = surface.type_().name();
    if name != "GdkWaylandToplevel" && name != "GdkWaylandSurface" {
        return None;
    }
    type Get = unsafe extern "C" fn(*mut c_void) -> *mut c_void;
    let this = libloading::os::unix::Library::this();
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
    unsafe {
        let get: Get = *this
            .get::<Get>(b"gdk_wayland_display_get_wl_display\0")
            .ok()?;
        let raw = get(glib::object::ObjectType::as_ptr(display).cast());
        (!raw.is_null()).then_some(raw)
    }
}

impl WaylandSubsurface {
    /// Creates a desynchronized HDR-capable Wayland subsurface below `gdk_surface`.
    /// `on_desc_ready` is scheduled via `glib::idle_add_once` if an async image description
    /// completes outside a synchronous roundtrip.
    pub fn attach(gdk_surface: &gdk::Surface, on_desc_ready: fn()) -> Option<Box<Self>> {
        let wl_display = wl_display_of(&gdk_surface.display())?;
        let parent_surface = wl_surface_of(gdk_surface)?;
        let wl = wl_api()?;
        let ifaces = ext_interfaces(wl);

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

        let init_ptr = Box::into_raw(Box::new(InitState {
            wl,
            ifaces,
            compositor: ptr::null_mut(),
            compositor_version: 0,
            subcompositor: ptr::null_mut(),
            viewporter: ptr::null_mut(),
            dmabuf: ptr::null_mut(),
            dmabuf_version: 0,
            color_manager: ptr::null_mut(),
            has_perceptual: false,
            has_parametric: false,
            has_mastering: false,
            has_pq: false,
            has_bt2020: false,
        }));

        // SAFETY: `init_ptr` has exclusive mutable provenance from `Box::into_raw`; no Rust
        // references to `InitState` exist during the roundtrips.
        unsafe {
            (wl.add_dispatcher)(
                registry,
                registry_dispatcher,
                init_ptr.cast(),
                ptr::null_mut(),
            );
            (wl.roundtrip_queue)(wl_display, queue);
            // We only need the initial globals; destroy the registry before reading `InitState`.
            (wl.proxy_destroy)(registry);
            if !(*init_ptr).color_manager.is_null() {
                // Second roundtrip receives wp_color_manager_v1 supported_* events.
                (wl.roundtrip_queue)(wl_display, queue);
            }
        }

        let (
            compositor,
            compositor_version,
            subcompositor,
            viewporter,
            dmabuf,
            dmabuf_version,
            color_manager,
            has_perceptual,
            has_parametric,
            has_mastering,
            has_pq,
            has_bt2020,
        ) = unsafe {
            let init = &*init_ptr;
            (
                init.compositor,
                init.compositor_version,
                init.subcompositor,
                init.viewporter,
                init.dmabuf,
                init.dmabuf_version,
                init.color_manager,
                init.has_perceptual,
                init.has_parametric,
                init.has_mastering,
                init.has_pq,
                init.has_bt2020,
            )
        };

        let mut sub = Box::new(Self {
            wl,
            ifaces,
            display: wl_display,
            queue,
            display_wrapper: wrapper,
            compositor,
            compositor_version,
            subcompositor,
            viewporter,
            dmabuf,
            dmabuf_version,
            color_manager,
            parent_surface,
            surface: ptr::null_mut(),
            subsurface: ptr::null_mut(),
            viewport: ptr::null_mut(),
            cm_surface: ptr::null_mut(),
            image_desc: ptr::null_mut(),
            pending_desc: None,
            has_mastering,
            active_peak: None,
            rejected_peak: None,
            on_desc_ready,
            last_rect: None,
            mapped: false,
            source: ptr::null_mut(),
            _cm_caps: init_ptr,
        });

        if sub.compositor.is_null()
            || sub.subcompositor.is_null()
            || sub.viewporter.is_null()
            || sub.dmabuf.is_null()
            || sub.color_manager.is_null()
        {
            log::info!(
                "wayland hdr subsurface unavailable: compositor={} subcompositor={} viewporter={} dmabuf={} color_manager={}",
                !sub.compositor.is_null(),
                !sub.subcompositor.is_null(),
                !sub.viewporter.is_null(),
                !sub.dmabuf.is_null(),
                !sub.color_manager.is_null(),
            );
            return None;
        }
        if !has_parametric || !has_pq || !has_bt2020 || !has_perceptual {
            log::info!(
                "wayland hdr subsurface missing color features: parametric={} pq={} bt2020={} perceptual={}",
                has_parametric,
                has_pq,
                has_bt2020,
                has_perceptual,
            );
            return None;
        }

        // Create child wl_surface + wl_subsurface + wp_viewport + wp_color_management_surface_v1.
        let mut s_args = [WlArgument { o: ptr::null_mut() }];
        let surface = unsafe {
            (wl.marshal_array_flags)(
                sub.compositor,
                COMPOSITOR_CREATE_SURFACE,
                wl.wl_surface_interface,
                sub.compositor_version,
                0,
                s_args.as_mut_ptr(),
            )
        };
        if surface.is_null() {
            return None;
        }
        sub.surface = surface;

        // Empty input region so pointer/touch events pass through to GTK / WebKitGTK.
        let mut r_args = [WlArgument { o: ptr::null_mut() }];
        let empty_region = unsafe {
            (wl.marshal_array_flags)(
                sub.compositor,
                COMPOSITOR_CREATE_REGION,
                wl.wl_region_interface,
                sub.compositor_version,
                0,
                r_args.as_mut_ptr(),
            )
        };
        if !empty_region.is_null() {
            let mut input_args = [WlArgument { o: empty_region }];
            unsafe {
                (wl.marshal_array_flags)(
                    surface,
                    SURFACE_SET_INPUT_REGION,
                    ptr::null(),
                    sub.compositor_version,
                    0,
                    input_args.as_mut_ptr(),
                );
                (wl.marshal_array_flags)(
                    empty_region,
                    REGION_DESTROY,
                    ptr::null(),
                    sub.compositor_version,
                    WL_MARSHAL_FLAG_DESTROY,
                    ptr::null_mut(),
                );
            }
        }

        let mut ss_args = [
            WlArgument { o: ptr::null_mut() },
            WlArgument { o: surface },
            WlArgument { o: parent_surface },
        ];
        let subsurface = unsafe {
            (wl.marshal_array_flags)(
                sub.subcompositor,
                SUBCOMPOSITOR_GET_SUBSURFACE,
                wl.wl_subsurface_interface,
                1,
                0,
                ss_args.as_mut_ptr(),
            )
        };
        if subsurface.is_null() {
            return None;
        }
        sub.subsurface = subsurface;

        // Place below GTK's main window surface and desync so frames present immediately.
        let mut below_args = [WlArgument { o: parent_surface }];
        unsafe {
            (wl.marshal_array_flags)(
                subsurface,
                SUBSURFACE_PLACE_BELOW,
                ptr::null(),
                1,
                0,
                below_args.as_mut_ptr(),
            );
            (wl.marshal_array_flags)(
                subsurface,
                SUBSURFACE_SET_DESYNC,
                ptr::null(),
                1,
                0,
                ptr::null_mut(),
            );
        }

        let mut vp_args = [WlArgument { o: ptr::null_mut() }, WlArgument { o: surface }];
        let viewport = unsafe {
            (wl.marshal_array_flags)(
                sub.viewporter,
                VIEWPORTER_GET_VIEWPORT,
                &ifaces.viewport,
                1,
                0,
                vp_args.as_mut_ptr(),
            )
        };
        if viewport.is_null() {
            return None;
        }
        sub.viewport = viewport;

        let mut cm_args = [WlArgument { o: ptr::null_mut() }, WlArgument { o: surface }];
        let cm_surface = unsafe {
            (wl.marshal_array_flags)(
                sub.color_manager,
                CM_GET_SURFACE,
                &ifaces.cm_surface,
                1,
                0,
                cm_args.as_mut_ptr(),
            )
        };
        if cm_surface.is_null() {
            return None;
        }
        sub.cm_surface = cm_surface;

        let source = unsafe {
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
            src
        };
        sub.source = source;

        log::info!(
            "wayland hdr subsurface ready (dmabuf v{}, mastering={})",
            sub.dmabuf_version,
            sub.has_mastering
        );
        Some(sub)
    }

    /// Imports a multi-plane DMA-BUF into a `wl_buffer` whose release event clears `in_use`.
    pub fn import_dmabuf(
        &self,
        width: i32,
        height: i32,
        fourcc: u32,
        modifier: u64,
        planes: &[DmabufPlane],
        in_use: Arc<AtomicBool>,
    ) -> Option<WlDmabufBuffer> {
        if planes.is_empty() || self.dmabuf.is_null() {
            return None;
        }
        let mut create_args = [WlArgument { o: ptr::null_mut() }];
        let params = unsafe {
            (self.wl.marshal_array_flags)(
                self.dmabuf,
                DMABUF_CREATE_PARAMS,
                &self.ifaces.params,
                self.dmabuf_version,
                0,
                create_args.as_mut_ptr(),
            )
        };
        if params.is_null() {
            return None;
        }
        let mod_hi = (modifier >> 32) as u32;
        let mod_lo = modifier as u32;
        for (idx, plane) in planes.iter().enumerate() {
            let mut add_args = [
                WlArgument { h: plane.fd },
                WlArgument { u: idx as u32 },
                WlArgument { u: plane.offset },
                WlArgument { u: plane.stride },
                WlArgument { u: mod_hi },
                WlArgument { u: mod_lo },
            ];
            unsafe {
                (self.wl.marshal_array_flags)(
                    params,
                    PARAMS_ADD,
                    ptr::null(),
                    self.dmabuf_version,
                    0,
                    add_args.as_mut_ptr(),
                );
            }
        }
        let mut state = ParamsCreateState::default();
        let mut create_buf_args = [
            WlArgument { i: width },
            WlArgument { i: height },
            WlArgument { u: fourcc },
            WlArgument { u: 0 }, // flags
        ];
        // Use recoverable `create` (rather than `create_immed`) so compositor DMA-BUF import
        // failure returns `failed` cleanly instead of terminating the Wayland connection.
        // This runs only once per allocated ring-buffer slot, not per frame.
        unsafe {
            (self.wl.add_dispatcher)(
                params,
                params_dispatcher,
                (&raw mut state).cast(),
                ptr::null_mut(),
            );
            (self.wl.marshal_array_flags)(
                params,
                PARAMS_CREATE,
                ptr::null(),
                self.dmabuf_version,
                0,
                create_buf_args.as_mut_ptr(),
            );
            (self.wl.roundtrip_queue)(self.display, self.queue);
            (self.wl.marshal_array_flags)(
                params,
                PARAMS_DESTROY,
                ptr::null(),
                self.dmabuf_version,
                WL_MARSHAL_FLAG_DESTROY,
                ptr::null_mut(),
            );
        }
        if !state.done || state.failed || state.buffer.is_null() {
            log::warn!(
                "wayland hdr dmabuf import failed fourcc=0x{fourcc:08x} mod=0x{modifier:x} ({width}x{height})"
            );
            return None;
        }
        let buffer = state.buffer;
        let release_state = Box::into_raw(Box::new(in_use));
        unsafe {
            (self.wl.add_dispatcher)(
                buffer,
                buffer_dispatcher,
                release_state.cast(),
                ptr::null_mut(),
            );
        }
        Some(WlDmabufBuffer {
            wl: self.wl,
            proxy: buffer,
            release_state,
        })
    }

    /// Promotes a ready `pending_desc` onto `cm_surface`.
    fn promote_pending_desc(&mut self) -> bool {
        let Some(status) = self.pending_desc.as_ref().map(PendingDesc::status) else {
            return false;
        };
        match status {
            DescStatus::Pending => false,
            DescStatus::Failed => {
                if let Some(failed) = self.pending_desc.take() {
                    self.rejected_peak = Some(failed.peak);
                }
                false
            }
            DescStatus::Ready => {
                let Some(pending) = self.pending_desc.take() else {
                    return false;
                };
                let peak_nits = pending.peak;
                let desc = pending.take_proxy();
                let mut set_args = [
                    WlArgument { o: desc },
                    WlArgument {
                        u: CM_INTENT_PERCEPTUAL,
                    },
                ];
                unsafe {
                    (self.wl.marshal_array_flags)(
                        self.cm_surface,
                        CM_SURFACE_SET_IMAGE_DESCRIPTION,
                        ptr::null(),
                        1,
                        0,
                        set_args.as_mut_ptr(),
                    );
                }
                if !self.image_desc.is_null() {
                    unsafe {
                        (self.wl.marshal_array_flags)(
                            self.image_desc,
                            DESC_DESTROY,
                            ptr::null(),
                            1,
                            WL_MARSHAL_FLAG_DESTROY,
                            ptr::null_mut(),
                        );
                    }
                }
                self.image_desc = desc;
                self.active_peak = Some(peak_nits);
                self.rejected_peak = None;
                log::info!(
                    "wayland hdr subsurface image description ready prim=bt2020 tf=pq max_cll={peak_nits:?}"
                );
                true
            }
        }
    }

    /// Ensures the subsurface's `wp_image_description_v1` matches BT.2020 PQ + `peak_nits`.
    /// Keeps an in-flight description pending if the compositor has not replied yet rather than
    /// destroying and recreating it on every frame, and remembers rejected peaks until `peak_nits`
    /// changes.
    fn ensure_image_desc(&mut self, peak_nits: Option<u32>) -> DescStatus {
        if self
            .pending_desc
            .as_ref()
            .is_some_and(|p| p.peak != peak_nits)
        {
            // Discard any stale request for an older peak before promoting so it cannot overwrite
            // a matching active description.
            self.pending_desc = None;
        }
        self.promote_pending_desc();
        if self.active_peak == Some(peak_nits) && !self.image_desc.is_null() {
            return DescStatus::Ready;
        }
        if self.rejected_peak == Some(peak_nits) {
            return if !self.image_desc.is_null() {
                DescStatus::Ready
            } else {
                DescStatus::Failed
            };
        }
        self.rejected_peak = None;
        if self
            .pending_desc
            .as_ref()
            .is_some_and(|p| p.peak == peak_nits && p.status() == DescStatus::Pending)
        {
            // Keep using the previously ready PQ description (if any) while the peak update
            // completes, rather than falling back or spinning roundtrips.
            return if !self.image_desc.is_null() {
                DescStatus::Ready
            } else {
                DescStatus::Pending
            };
        }
        self.pending_desc = None;

        let mut c_args = [WlArgument { o: ptr::null_mut() }];
        let creator = unsafe {
            (self.wl.marshal_array_flags)(
                self.color_manager,
                CM_CREATE_PARAMETRIC_CREATOR,
                &self.ifaces.creator,
                1,
                0,
                c_args.as_mut_ptr(),
            )
        };
        if creator.is_null() {
            return if !self.image_desc.is_null() {
                DescStatus::Ready
            } else {
                DescStatus::Failed
            };
        }
        unsafe {
            let mut prim = [WlArgument {
                u: CM_PRIMARIES_BT2020,
            }];
            (self.wl.marshal_array_flags)(
                creator,
                CREATOR_SET_PRIMARIES_NAMED,
                ptr::null(),
                1,
                0,
                prim.as_mut_ptr(),
            );
            let mut tf = [WlArgument { u: CM_TF_ST2084_PQ }];
            (self.wl.marshal_array_flags)(
                creator,
                CREATOR_SET_TF_NAMED,
                ptr::null(),
                1,
                0,
                tf.as_mut_ptr(),
            );
            if let Some(peak) = peak_nits.filter(|p| (10..=10_000).contains(p)) {
                let mut cll = [WlArgument { u: peak }];
                (self.wl.marshal_array_flags)(
                    creator,
                    CREATOR_SET_MAX_CLL,
                    ptr::null(),
                    1,
                    0,
                    cll.as_mut_ptr(),
                );
                if self.has_mastering {
                    let mut lum = [
                        WlArgument {
                            u: PQ_MIN_LUM_10000,
                        },
                        WlArgument { u: peak },
                    ];
                    (self.wl.marshal_array_flags)(
                        creator,
                        CREATOR_SET_MASTERING_LUMINANCE,
                        ptr::null(),
                        1,
                        0,
                        lum.as_mut_ptr(),
                    );
                }
            }
        }
        let mut create_args = [WlArgument { o: ptr::null_mut() }];
        let desc = unsafe {
            (self.wl.marshal_array_flags)(
                creator,
                CREATOR_CREATE,
                &self.ifaces.image_desc,
                1,
                WL_MARSHAL_FLAG_DESTROY,
                create_args.as_mut_ptr(),
            )
        };
        if desc.is_null() {
            return if !self.image_desc.is_null() {
                DescStatus::Ready
            } else {
                DescStatus::Failed
            };
        }
        let state_ptr = Box::into_raw(Box::new(PendingDescState {
            status: std::cell::Cell::new(DescStatus::Pending),
            in_roundtrip: std::cell::Cell::new(true),
            on_ready: self.on_desc_ready,
        }));
        unsafe {
            (self.wl.add_dispatcher)(
                desc,
                desc_ready_dispatcher,
                state_ptr.cast(),
                ptr::null_mut(),
            );
        }
        self.pending_desc = Some(PendingDesc {
            wl: self.wl,
            proxy: desc,
            peak: peak_nits,
            state: state_ptr,
        });
        // Give synchronous compositors (KWin, Mutter, Hyprland) one roundtrip to deliver `ready`
        // immediately; if still pending, keep `pending_desc` alive and trigger a deferred redraw
        // once the compositor replies.
        unsafe { (self.wl.roundtrip_queue)(self.display, self.queue) };
        if let Some(pending) = self.pending_desc.as_ref() {
            pending.set_in_roundtrip(false);
        }
        if self.promote_pending_desc() || !self.image_desc.is_null() {
            DescStatus::Ready
        } else if self.pending_desc.is_some() {
            DescStatus::Pending
        } else {
            DescStatus::Failed
        }
    }

    /// Commits `buffer` to the subsurface with PQ HDR metadata.
    pub fn commit(
        &mut self,
        buffer: &WlDmabufBuffer,
        buf_w: i32,
        buf_h: i32,
        rect: SurfaceRect,
        peak_nits: Option<u32>,
    ) -> CommitOutcome {
        match self.ensure_image_desc(peak_nits) {
            DescStatus::Ready => {}
            DescStatus::Pending => return CommitOutcome::PendingDescription,
            DescStatus::Failed => return CommitOutcome::Failed,
        }
        let mut parent_needs_commit = !self.mapped;
        if !self.mapped {
            let mut below = [WlArgument {
                o: self.parent_surface,
            }];
            unsafe {
                (self.wl.marshal_array_flags)(
                    self.subsurface,
                    SUBSURFACE_PLACE_BELOW,
                    ptr::null(),
                    1,
                    0,
                    below.as_mut_ptr(),
                );
            }
        }
        if self.last_rect != Some(rect) {
            let mut pos = [WlArgument { i: rect.x }, WlArgument { i: rect.y }];
            let mut dst = [WlArgument { i: rect.width }, WlArgument { i: rect.height }];
            let mut below = [WlArgument {
                o: self.parent_surface,
            }];
            unsafe {
                (self.wl.marshal_array_flags)(
                    self.subsurface,
                    SUBSURFACE_PLACE_BELOW,
                    ptr::null(),
                    1,
                    0,
                    below.as_mut_ptr(),
                );
                (self.wl.marshal_array_flags)(
                    self.subsurface,
                    SUBSURFACE_SET_POSITION,
                    ptr::null(),
                    1,
                    0,
                    pos.as_mut_ptr(),
                );
                (self.wl.marshal_array_flags)(
                    self.viewport,
                    VIEWPORT_SET_DESTINATION,
                    ptr::null(),
                    1,
                    0,
                    dst.as_mut_ptr(),
                );
            }
            // Mark the full subsurface rect opaque so the compositor does not blend behind it.
            let mut reg_args = [WlArgument { o: ptr::null_mut() }];
            let opaque = unsafe {
                (self.wl.marshal_array_flags)(
                    self.compositor,
                    COMPOSITOR_CREATE_REGION,
                    self.wl.wl_region_interface,
                    self.compositor_version,
                    0,
                    reg_args.as_mut_ptr(),
                )
            };
            if !opaque.is_null() {
                let mut add = [
                    WlArgument { i: 0 },
                    WlArgument { i: 0 },
                    WlArgument { i: rect.width },
                    WlArgument { i: rect.height },
                ];
                let mut set_op = [WlArgument { o: opaque }];
                unsafe {
                    (self.wl.marshal_array_flags)(
                        opaque,
                        REGION_ADD,
                        ptr::null(),
                        self.compositor_version,
                        0,
                        add.as_mut_ptr(),
                    );
                    (self.wl.marshal_array_flags)(
                        self.surface,
                        SURFACE_SET_OPAQUE_REGION,
                        ptr::null(),
                        self.compositor_version,
                        0,
                        set_op.as_mut_ptr(),
                    );
                    (self.wl.marshal_array_flags)(
                        opaque,
                        REGION_DESTROY,
                        ptr::null(),
                        self.compositor_version,
                        WL_MARSHAL_FLAG_DESTROY,
                        ptr::null_mut(),
                    );
                }
            }
            self.last_rect = Some(rect);
            parent_needs_commit = true;
            log::info!(
                "wayland hdr subsurface rect=({},{} {}x{}) buf={}x{}",
                rect.x,
                rect.y,
                rect.width,
                rect.height,
                buf_w,
                buf_h
            );
        }

        let mut attach = [
            WlArgument { o: buffer.raw() },
            WlArgument { i: 0 },
            WlArgument { i: 0 },
        ];
        unsafe {
            (self.wl.marshal_array_flags)(
                self.surface,
                SURFACE_ATTACH,
                ptr::null(),
                self.compositor_version,
                0,
                attach.as_mut_ptr(),
            );
            if self.compositor_version >= 4 {
                let mut dmg = [
                    WlArgument { i: 0 },
                    WlArgument { i: 0 },
                    WlArgument { i: buf_w },
                    WlArgument { i: buf_h },
                ];
                (self.wl.marshal_array_flags)(
                    self.surface,
                    SURFACE_DAMAGE_BUFFER,
                    ptr::null(),
                    self.compositor_version,
                    0,
                    dmg.as_mut_ptr(),
                );
            } else {
                let mut dmg = [
                    WlArgument { i: 0 },
                    WlArgument { i: 0 },
                    WlArgument { i: rect.width },
                    WlArgument { i: rect.height },
                ];
                (self.wl.marshal_array_flags)(
                    self.surface,
                    SURFACE_DAMAGE,
                    ptr::null(),
                    self.compositor_version,
                    0,
                    dmg.as_mut_ptr(),
                );
            }
            (self.wl.marshal_array_flags)(
                self.surface,
                SURFACE_COMMIT,
                ptr::null(),
                self.compositor_version,
                0,
                ptr::null_mut(),
            );
            (self.wl.flush)(self.display);
        }
        self.mapped = true;
        CommitOutcome::Committed {
            parent_needs_commit,
        }
    }

    /// Unmaps the subsurface (releasing any attached `wl_buffer`).
    pub fn hide(&mut self) -> bool {
        if !self.mapped {
            return false;
        }
        self.mapped = false;
        let mut attach = [
            WlArgument { o: ptr::null_mut() },
            WlArgument { i: 0 },
            WlArgument { i: 0 },
        ];
        unsafe {
            (self.wl.marshal_array_flags)(
                self.surface,
                SURFACE_ATTACH,
                ptr::null(),
                self.compositor_version,
                0,
                attach.as_mut_ptr(),
            );
            (self.wl.marshal_array_flags)(
                self.surface,
                SURFACE_COMMIT,
                ptr::null(),
                self.compositor_version,
                0,
                ptr::null_mut(),
            );
            (self.wl.flush)(self.display);
        }
        true
    }
}

impl Drop for WaylandSubsurface {
    fn drop(&mut self) {
        self.hide();
        self.pending_desc.take();
        unsafe {
            if !self.source.is_null() {
                glib::ffi::g_source_destroy(self.source);
                glib::ffi::g_source_unref(self.source);
                self.source = ptr::null_mut();
            }
            if !self.image_desc.is_null() {
                (self.wl.marshal_array_flags)(
                    self.image_desc,
                    DESC_DESTROY,
                    ptr::null(),
                    1,
                    WL_MARSHAL_FLAG_DESTROY,
                    ptr::null_mut(),
                );
            }
            if !self.cm_surface.is_null() {
                (self.wl.marshal_array_flags)(
                    self.cm_surface,
                    CM_SURFACE_DESTROY,
                    ptr::null(),
                    1,
                    WL_MARSHAL_FLAG_DESTROY,
                    ptr::null_mut(),
                );
            }
            if !self.viewport.is_null() {
                (self.wl.marshal_array_flags)(
                    self.viewport,
                    VIEWPORT_DESTROY,
                    ptr::null(),
                    1,
                    WL_MARSHAL_FLAG_DESTROY,
                    ptr::null_mut(),
                );
            }
            if !self.subsurface.is_null() {
                (self.wl.marshal_array_flags)(
                    self.subsurface,
                    SUBSURFACE_DESTROY,
                    ptr::null(),
                    1,
                    WL_MARSHAL_FLAG_DESTROY,
                    ptr::null_mut(),
                );
            }
            if !self.surface.is_null() {
                (self.wl.marshal_array_flags)(
                    self.surface,
                    SURFACE_DESTROY,
                    ptr::null(),
                    self.compositor_version,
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
            if !self._cm_caps.is_null() {
                // SAFETY: `color_manager` is destroyed above so `cm_dispatcher` cannot run again.
                drop(Box::from_raw(self._cm_caps));
                self._cm_caps = ptr::null_mut();
            }
            if !self.dmabuf.is_null() {
                (self.wl.marshal_array_flags)(
                    self.dmabuf,
                    DMABUF_DESTROY,
                    ptr::null(),
                    self.dmabuf_version,
                    WL_MARSHAL_FLAG_DESTROY,
                    ptr::null_mut(),
                );
            }
            if !self.viewporter.is_null() {
                (self.wl.marshal_array_flags)(
                    self.viewporter,
                    VIEWPORTER_DESTROY,
                    ptr::null(),
                    1,
                    WL_MARSHAL_FLAG_DESTROY,
                    ptr::null_mut(),
                );
            }
            if !self.subcompositor.is_null() {
                (self.wl.marshal_array_flags)(
                    self.subcompositor,
                    SUBCOMPOSITOR_DESTROY,
                    ptr::null(),
                    1,
                    WL_MARSHAL_FLAG_DESTROY,
                    ptr::null_mut(),
                );
            }
            if !self.compositor.is_null() {
                (self.wl.proxy_destroy)(self.compositor);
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
