use std::collections::HashSet;
use std::io::ErrorKind;
use std::net::{Ipv4Addr, SocketAddrV4, UdpSocket};
use std::time::{Duration, Instant};

use if_addrs::IfAddr;
use serde::{Deserialize, Serialize};

use crate::bridge::Outbound;

const PORT: u16 = 7359;
const QUESTION: &[u8] = b"who is JellyfinServer?";
const LISTEN: Duration = Duration::from_secs(2);

#[derive(Debug, Clone, Serialize)]
pub struct FoundServer {
    pub id: String,
    pub name: String,
    pub address: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Answer {
    id: Option<String>,
    name: Option<String>,
    address: Option<String>,
}

pub fn find_servers_later(emit: impl FnOnce(Outbound) + Send + 'static) {
    std::thread::spawn(move || {
        emit(Outbound::ServersFound {
            servers: find_servers(),
        })
    });
}

fn find_servers() -> Vec<FoundServer> {
    let Ok(socket) = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)) else {
        return Vec::new();
    };
    if socket.set_broadcast(true).is_err() {
        return Vec::new();
    }
    // 255.255.255.255 leaves by only one network on some systems.
    let mut targets = vec![Ipv4Addr::BROADCAST];
    targets.extend(
        if_addrs::get_if_addrs()
            .unwrap_or_default()
            .into_iter()
            .filter_map(|net| match net.addr {
                IfAddr::V4(v4) if !v4.ip.is_loopback() => v4.broadcast,
                _ => None,
            }),
    );
    targets.sort();
    targets.dedup();
    for target in targets {
        let _ = socket.send_to(QUESTION, SocketAddrV4::new(target, PORT));
    }
    let deadline = Instant::now() + LISTEN;
    let mut found = Vec::new();
    let mut seen = HashSet::new();
    let mut buffer = [0u8; 4096];
    while let Some(left) = deadline.checked_duration_since(Instant::now()) {
        if left.is_zero() || socket.set_read_timeout(Some(left)).is_err() {
            break;
        }
        let size = match socket.recv_from(&mut buffer) {
            Ok((size, _)) => size,
            Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) => break,
            // Windows hands back a network's refusal of an earlier send as an error here.
            Err(_) => continue,
        };
        let Ok(Answer {
            id,
            name: Some(name),
            address: Some(address),
        }) = serde_json::from_slice(&buffer[..size])
        else {
            continue;
        };
        let id = id.unwrap_or_else(|| address.clone());
        if seen.insert(id.clone()) {
            found.push(FoundServer { id, name, address });
        }
    }
    found
}
