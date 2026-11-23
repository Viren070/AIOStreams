use std::sync::OnceLock;
use std::time::Duration;

use host::{Host, Profile, TorrentSource};
use jni::JNIEnv;
use jni::objects::{JClass, JObject, JString, JValue};
use jni::sys::{jboolean, jlong, jstring};

static HOST: OnceLock<Host> = OnceLock::new();

/// Backs `Torrents.version`.
#[unsafe(no_mangle)]
pub extern "system" fn Java_io_github_viren070_aiostreams_natives_Torrents_version(
    env: JNIEnv,
    _class: JClass,
) -> jstring {
    env.new_string(host::VERSION)
        .map(|s| s.into_raw())
        .unwrap_or(std::ptr::null_mut())
}

/// Backs `Torrents.start`: the host lives as long as the process, telling `listener`.
#[unsafe(no_mangle)]
pub extern "system" fn Java_io_github_viren070_aiostreams_natives_Torrents_start(
    mut env: JNIEnv,
    _class: JClass,
    dir: JString,
    profile: JString,
    listener: JObject,
) {
    if HOST.get().is_some() {
        return;
    }
    let e = |e: jni::errors::Error| e.to_string();
    let started = (|| -> Result<Host, String> {
        let dir: String = env.get_string(&dir).map_err(e)?.into();
        let profile = match String::from(env.get_string(&profile).map_err(e)?).as_str() {
            "tv" => Profile::Tv,
            "lite" => Profile::Lite,
            _ => Profile::Phone,
        };
        let vm = env.get_java_vm().map_err(e)?;
        let listener = env.new_global_ref(listener).map_err(e)?;
        let emit = move |message: host::Message| {
            let Ok(mut env) = vm.attach_current_thread_as_daemon() else {
                return;
            };
            let _ = env.with_local_frame(2, |env| -> jni::errors::Result<()> {
                let json = JObject::from(env.new_string(message.to_json())?);
                let called = env.call_method(
                    &listener,
                    "onMessage",
                    "(Ljava/lang/String;)V",
                    &[JValue::Object(&json)],
                );
                if called.is_err() {
                    env.exception_clear()?;
                }
                Ok(())
            });
        };
        Host::start(dir.into(), profile, emit).map_err(|e| e.to_string())
    })();
    match started {
        Ok(host) => {
            let _ = HOST.set(host);
        }
        Err(e) => log::warn!("torrent host not started: {e}"),
    }
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_io_github_viren070_aiostreams_natives_Torrents_send(
    mut env: JNIEnv,
    _class: JClass,
    json: JString,
) -> jboolean {
    let (Some(host), Ok(json)) = (HOST.get(), env.get_string(&json)) else {
        return 0;
    };
    u8::from(host.send_json(&String::from(json)))
}

/// Backs `Torrents.hold`: blocks until the file can be read, or throws an `IOException`.
#[unsafe(no_mangle)]
pub extern "system" fn Java_io_github_viren070_aiostreams_natives_Torrents_hold(
    mut env: JNIEnv,
    _class: JClass,
    key: JString,
    torrent: JString,
    timeout_ms: jlong,
) -> jstring {
    let held = (|| -> Result<String, String> {
        let host = HOST.get().ok_or("the torrent host isn't running")?;
        let key: String = env.get_string(&key).map_err(|e| e.to_string())?.into();
        let torrent: String = env.get_string(&torrent).map_err(|e| e.to_string())?.into();
        let torrent: TorrentSource = serde_json::from_str(&torrent).map_err(|e| e.to_string())?;
        let timeout = Duration::from_millis(timeout_ms.max(0) as u64);
        host.hold(&key, torrent, timeout)
    })();
    let url = held.and_then(|url| env.new_string(url).map_err(|e| e.to_string()));
    match url {
        Ok(url) => url.into_raw(),
        Err(reason) => {
            let _ = env.throw_new("java/io/IOException", reason);
            std::ptr::null_mut()
        }
    }
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_io_github_viren070_aiostreams_natives_Torrents_release(
    mut env: JNIEnv,
    _class: JClass,
    key: JString,
) {
    if let (Some(host), Ok(key)) = (HOST.get(), env.get_string(&key)) {
        host.release(&String::from(key));
    }
}
