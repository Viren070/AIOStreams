use std::collections::BTreeMap;

use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;

use crate::bridge::Outbound;
use crate::downloads;
use crate::playback::{is_header_name, is_header_value};

const MAX_LENGTH: u64 = 1 << 20;

pub fn read(
    request: String,
    url: String,
    headers: BTreeMap<String, String>,
    (start, length): (u64, u64),
    emit: impl Fn(Outbound) + Send + 'static,
) {
    let spawned = std::thread::Builder::new()
        .name("range".into())
        .spawn(move || {
            let read = read_now(&url, &headers, start, length);
            emit(Outbound::RangeRead {
                request,
                size: read.as_ref().map(|r| r.0),
                data: read.map(|r| BASE64.encode(r.1)),
            })
        });
    if let Err(e) = spawned {
        log::warn!("range: {e}");
    }
}

fn read_now(
    url: &str,
    headers: &BTreeMap<String, String>,
    start: u64,
    length: u64,
) -> Option<(u64, Vec<u8>)> {
    if length == 0 || length > MAX_LENGTH {
        return None;
    }
    let headers = headers
        .iter()
        .filter(|(name, value)| is_header_name(name) && is_header_value(value))
        .map(|(name, value)| (name.clone(), value.clone()))
        .collect();
    let range = (start, Some(start + length - 1));
    let mut response = downloads::get(&downloads::agent(), url, &headers, range).ok()?;
    if response.status() != 206 {
        return None;
    }
    let total = response.headers().get("content-range")?.to_str().ok()?;
    let size = total.rsplit('/').next()?.parse().ok()?;
    let bytes = response
        .body_mut()
        .with_config()
        .limit(length)
        .read_to_vec()
        .ok()?;
    Some((size, bytes))
}
