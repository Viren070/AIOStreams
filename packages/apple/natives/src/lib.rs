//! The C side of `include/Natives/natives.h`. A panic must not unwind into Swift, so each function stops one.

mod logs;

use std::ffi::{CStr, CString, c_char, c_void};
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use host::{Held, Host, Profile};
use serde_json::json;

type Tell = extern "C" fn(*mut c_void, *const c_char);

/// Emptied by `engine_stop`, as the host's threads end some time after it.
struct Listener(Mutex<Option<(Tell, *mut c_void)>>);

// The app takes messages from any thread.
unsafe impl Send for Listener {}
unsafe impl Sync for Listener {}

pub struct Engine {
    host: Host,
    listener: Arc<Listener>,
}

fn guarded<T>(fallback: T, run: impl FnOnce() -> T) -> T {
    catch_unwind(AssertUnwindSafe(run)).unwrap_or(fallback)
}

unsafe fn text(text: *const c_char) -> String {
    unsafe { CStr::from_ptr(text) }.to_string_lossy().into_owned()
}

fn owned(text: String) -> CString {
    CString::new(text.replace('\0', "")).unwrap_or_default()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn engine_start(
    folder: *const c_char,
    profile: *const c_char,
    tell: Tell,
    data: *mut c_void,
) -> *mut Engine {
    let (folder, profile) = unsafe { (text(folder), text(profile)) };
    guarded(std::ptr::null_mut(), || {
        let profile = match profile.as_str() {
            "tv" => Profile::Tv,
            "desktop" => Profile::Desktop,
            _ => Profile::Phone,
        };
        let listener = Arc::new(Listener(Mutex::new(Some((tell, data)))));
        let told = listener.clone();
        let emit = move |message: host::Message| {
            let json = owned(message.to_json());
            if let Ok(listener) = told.0.lock()
                && let Some((tell, data)) = *listener
            {
                tell(data, json.as_ptr());
            }
        };
        match Host::start(PathBuf::from(folder), profile, emit) {
            Ok(host) => Box::into_raw(Box::new(Engine { host, listener })),
            Err(error) => {
                log::warn!("the engine host didn't start: {error}");
                std::ptr::null_mut()
            }
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn engine_stop(engine: *mut Engine) {
    let engine = unsafe { Box::from_raw(engine) };
    guarded((), || {
        if let Ok(mut listener) = engine.listener.0.lock() {
            *listener = None;
        }
        drop(engine);
    });
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn engine_send(engine: *const Engine, json: *const c_char) -> bool {
    let (engine, json) = unsafe { (&*engine, text(json)) };
    guarded(false, || engine.host.send_json(&json))
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn engine_hold(
    engine: *const Engine,
    key: *const c_char,
    held: *const c_char,
    timeout_ms: u64,
) -> *mut c_char {
    let (engine, key, held) = unsafe { (&*engine, text(key), text(held)) };
    let answer = guarded(Err("the engine failed".into()), || {
        let held: Held = serde_json::from_str(&held).map_err(|error| error.to_string())?;
        engine.host.hold(&key, held, Duration::from_millis(timeout_ms))
    });
    let answer = match answer {
        Ok(url) => json!({ "url": url }),
        Err(error) => json!({ "error": error }),
    };
    owned(answer.to_string()).into_raw()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn engine_release(engine: *const Engine, key: *const c_char) {
    let (engine, key) = unsafe { (&*engine, text(key)) };
    guarded((), || engine.host.release(&key));
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn engine_free(text: *mut c_char) {
    if !text.is_null() {
        drop(unsafe { CString::from_raw(text) });
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn engine_version() -> *const c_char {
    static VERSION: OnceLock<CString> = OnceLock::new();
    VERSION.get_or_init(|| owned(host::VERSION.into())).as_ptr()
}
