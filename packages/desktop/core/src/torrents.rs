//! The page's torrent streams and the downloads', which the engine's host serves.

use std::path::PathBuf;
use std::sync::OnceLock;
use std::time::Duration;

use host::{Host, Profile, Request, TorrentSource};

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
        Err(e) => log::warn!("torrent host not started: {e}"),
    }
}

pub fn send(request: Request) {
    if let Some(host) = HOST.get() {
        host.send(request);
    }
}

/// A loopback address to download a torrent's file from, held open until `release`.
pub fn hold(key: &str, torrent: TorrentSource, timeout: Duration) -> Result<String, String> {
    HOST.get()
        .ok_or_else(|| "the torrent host isn't running".to_string())?
        .hold(key, torrent, timeout)
}

pub fn release(key: &str) {
    if let Some(host) = HOST.get() {
        host.release(key);
    }
}
