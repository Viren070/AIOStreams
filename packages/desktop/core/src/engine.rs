//! The page's torrent and usenet streams and the downloads', which the engine's host serves.

use std::path::PathBuf;
use std::sync::OnceLock;
use std::time::Duration;

use host::{Held, Host, Profile, Request};

pub use host::VERSION;

use crate::bridge::Outbound;

static HOST: OnceLock<Host> = OnceLock::new();

/// Starts the host, which keeps the engine's state and cache in `dir`. `emit` is called on
/// the host's threads.
pub fn start(dir: PathBuf, emit: impl Fn(Outbound) + Send + 'static) {
    match Host::start(dir, Profile::Desktop, move |m| emit(Outbound::Stream(m))) {
        Ok(host) => {
            let _ = HOST.set(host);
        }
        Err(e) => log::warn!("engine host not started: {e}"),
    }
}

pub fn send(request: Request) {
    if let Some(host) = HOST.get() {
        host.send(request);
    }
}

/// A loopback address to download a release's file from, held open until `release`.
pub fn hold(key: &str, held: Held, timeout: Duration) -> Result<String, String> {
    HOST.get()
        .ok_or_else(|| "the engine host isn't running".to_string())?
        .hold(key, held, timeout)
}

pub fn release(key: &str) {
    if let Some(host) = HOST.get() {
        host.release(key);
    }
}
