//! What is playing, from the page's title and mpv's state, for Discord and the
//! system's media controls.

use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::bridge::Outbound;
use crate::discord::{self, Presence};

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct Item {
    pub title: String,
    pub subtitle: Option<String>,
    pub imdb: Option<String>,
    pub artwork: Option<String>,
    #[serde(default)]
    pub previous: bool,
    #[serde(default)]
    pub next: bool,
    /// Shown on the user's Discord profile too.
    #[serde(default)]
    pub discord: bool,
}

/// A press on the system's media controls; positions and offsets are milliseconds.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(tag = "action", rename_all = "kebab-case")]
pub enum MediaKey {
    Play,
    Pause,
    Toggle,
    Stop,
    Next,
    Previous,
    Seek { position: i64 },
    Skip { offset: i64 },
}

pub struct Snapshot {
    pub item: Item,
    pub playing: bool,
    pub position: Duration,
    pub duration: Option<Duration>,
}

type Controls = Box<dyn Fn(Option<&Snapshot>) + Send + Sync>;

struct Playback {
    paused: bool,
    idle: bool,
    position_ms: f64,
    duration_ms: Option<f64>,
    /// A seek landed; its position can arrive either side of the event.
    seeked: bool,
}

impl Playback {
    const fn new() -> Self {
        Self {
            paused: false,
            idle: true,
            position_ms: 0.0,
            duration_ms: None,
            seeked: false,
        }
    }
}

struct State {
    item: Option<Item>,
    internal: Playback,
    external: Playback,
    external_active: bool,
    on_discord: bool,
}

impl State {
    const fn new() -> Self {
        Self {
            item: None,
            internal: Playback::new(),
            external: Playback::new(),
            external_active: false,
            on_discord: false,
        }
    }

    fn player_mut(&mut self, external: bool) -> &mut Playback {
        if external {
            &mut self.external
        } else {
            &mut self.internal
        }
    }

    fn active(&self) -> &Playback {
        if self.external_active {
            &self.external
        } else {
            &self.internal
        }
    }

    fn observe(&mut self, message: &Outbound) -> bool {
        match message {
            Outbound::PlayerState {
                state: player,
                external,
            } => {
                let mut changed = false;
                if player.idle == Some(false) && self.external_active != *external {
                    self.external_active = *external;
                    changed = true;
                }
                let active = self.external_active == *external;
                let slot = self.player_mut(*external);
                if let Some(paused) = player.paused {
                    slot.paused = paused;
                    changed = true;
                }
                if let Some(idle) = player.idle {
                    slot.idle = idle;
                    changed = true;
                }
                if player.duration_ms.is_some() && player.duration_ms != slot.duration_ms {
                    slot.duration_ms = player.duration_ms;
                    changed = true;
                }
                if let Some(position) = player.position_ms {
                    slot.position_ms = position;
                    if std::mem::take(&mut slot.seeked) {
                        changed = true;
                    }
                }
                active && changed
            }
            Outbound::PlayerEvent {
                name: "start",
                external,
            } => {
                self.external_active = *external;
                let slot = self.player_mut(*external);
                slot.position_ms = 0.0;
                slot.duration_ms = None;
                slot.seeked = false;
                true
            }
            Outbound::PlayerEvent {
                name: "restart",
                external,
            } => {
                self.player_mut(*external).seeked = true;
                self.external_active == *external
            }
            Outbound::ExternalEnded { .. } => {
                self.external = Playback::new();
                self.external_active
            }
            _ => false,
        }
    }

    fn snapshot(&self) -> Option<Snapshot> {
        let active = self.active();
        self.item.clone().map(|item| Snapshot {
            item,
            playing: !active.paused && !active.idle,
            position: Duration::from_secs_f64(active.position_ms.max(0.0) / 1000.0),
            duration: active
                .duration_ms
                .filter(|d| *d > 0.0)
                .map(|d| Duration::from_secs_f64(d / 1000.0)),
        })
    }
}

static STATE: Mutex<State> = Mutex::new(State::new());
static CONTROLS: OnceLock<Controls> = OnceLock::new();

/// Gives the system's media controls every change; `None` hides them.
pub fn start(controls: impl Fn(Option<&Snapshot>) + Send + Sync + 'static) {
    let _ = CONTROLS.set(Box::new(controls));
}

pub fn set_item(item: Option<Item>) {
    let Ok(mut state) = STATE.lock() else { return };
    if state.item == item {
        return;
    }
    state.item = item;
    publish(&mut state);
}

/// A browsing status from the page, which a title playing on Discord outranks.
pub fn browsing(presence: Option<Presence>) {
    let Ok(state) = STATE.lock() else { return };
    if !state.on_discord {
        discord::set(presence);
    }
}

/// Reads mpv's side from what the player sends the page.
pub fn observe(message: &Outbound) {
    let Ok(mut state) = STATE.lock() else { return };
    if state.observe(message) {
        publish(&mut state);
    }
}

fn publish(state: &mut State) {
    let snapshot = state.snapshot();
    if let Some(controls) = CONTROLS.get() {
        controls(snapshot.as_ref());
    }
    let presence = snapshot
        .as_ref()
        .filter(|s| s.item.discord)
        .map(|s| Presence {
            title: s.item.title.clone(),
            subtitle: s.item.subtitle.clone(),
            imdb: s.item.imdb.clone(),
            position: s.position.as_millis() as i64,
            duration: s.duration.map(|d| d.as_millis() as i64),
            paused: !s.playing,
            browsing: false,
        });
    if presence.is_some() || state.on_discord {
        state.on_discord = presence.is_some();
        discord::set(presence);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::playback::PlayerState;

    fn test_item() -> Item {
        Item {
            title: "The Traitors (US)".into(),
            subtitle: None,
            imdb: Some("tt21192142".into()),
            artwork: None,
            previous: false,
            next: false,
            discord: true,
        }
    }

    #[test]
    fn observes_external_player_state_and_seek() {
        let mut state = State::new();
        state.item = Some(test_item());

        assert!(state.observe(&Outbound::PlayerState {
            state: PlayerState {
                idle: Some(false),
                duration_ms: Some(3_600_000.0),
                ..Default::default()
            },
            external: true,
        }));
        assert!(state.observe(&Outbound::PlayerEvent {
            name: "restart",
            external: true,
        }));
        assert!(state.observe(&Outbound::PlayerState {
            state: PlayerState {
                position_ms: Some(42_000.0),
                ..Default::default()
            },
            external: true,
        }));
        assert!(!state.observe(&Outbound::PlayerState {
            state: PlayerState {
                position_ms: Some(42_250.0),
                ..Default::default()
            },
            external: true,
        }));

        let snapshot = state.snapshot().expect("snapshot");
        assert!(snapshot.playing);
        assert_eq!(snapshot.position, Duration::from_millis(42_250));
        assert_eq!(snapshot.duration, Some(Duration::from_millis(3_600_000)));

        assert!(state.observe(&Outbound::PlayerState {
            state: PlayerState {
                paused: Some(true),
                ..Default::default()
            },
            external: true,
        }));
        let snapshot = state.snapshot().expect("snapshot");
        assert!(!snapshot.playing);
    }

    #[test]
    fn observes_internal_player_state() {
        let mut state = State::new();
        state.item = Some(test_item());

        assert!(state.observe(&Outbound::PlayerState {
            state: PlayerState {
                idle: Some(false),
                paused: Some(false),
                duration_ms: Some(1_800_000.0),
                position_ms: Some(15_000.0),
                ..Default::default()
            },
            external: false,
        }));
        let snapshot = state.snapshot().expect("snapshot");
        assert!(snapshot.playing);
        assert_eq!(snapshot.position, Duration::from_millis(15_000));
        assert_eq!(snapshot.duration, Some(Duration::from_millis(1_800_000)));
    }

    #[test]
    fn stale_external_pause_does_not_pause_internal_playback() {
        let mut state = State::new();
        state.item = Some(test_item());

        assert!(state.observe(&Outbound::PlayerState {
            state: PlayerState {
                idle: Some(false),
                paused: Some(false),
                duration_ms: Some(3_600_000.0),
                ..Default::default()
            },
            external: true,
        }));
        assert!(state.observe(&Outbound::PlayerEvent {
            name: "start",
            external: false,
        }));
        assert!(state.observe(&Outbound::PlayerState {
            state: PlayerState {
                idle: Some(false),
                paused: Some(false),
                duration_ms: Some(1_800_000.0),
                ..Default::default()
            },
            external: false,
        }));
        assert!(state.observe(&Outbound::PlayerEvent {
            name: "restart",
            external: false,
        }));
        assert!(state.observe(&Outbound::PlayerState {
            state: PlayerState {
                position_ms: Some(12_000.0),
                ..Default::default()
            },
            external: false,
        }));

        // Delayed pause, restart, position, and exit from the lingering external player must be ignored.
        assert!(!state.observe(&Outbound::PlayerState {
            state: PlayerState {
                paused: Some(true),
                ..Default::default()
            },
            external: true,
        }));
        assert!(!state.observe(&Outbound::PlayerEvent {
            name: "restart",
            external: true,
        }));
        assert!(!state.observe(&Outbound::PlayerState {
            state: PlayerState {
                position_ms: Some(99_000.0),
                ..Default::default()
            },
            external: true,
        }));
        assert!(!state.observe(&Outbound::ExternalEnded { error: None }));

        let snapshot = state.snapshot().expect("snapshot");
        assert!(snapshot.playing);
        assert_eq!(snapshot.position, Duration::from_millis(12_000));
        assert_eq!(snapshot.duration, Some(Duration::from_millis(1_800_000)));
    }

    #[test]
    fn stale_internal_idle_does_not_affect_external_playback() {
        let mut state = State::new();
        state.item = Some(test_item());

        assert!(state.observe(&Outbound::PlayerState {
            state: PlayerState {
                idle: Some(false),
                paused: Some(false),
                duration_ms: Some(3_600_000.0),
                position_ms: Some(30_000.0),
                ..Default::default()
            },
            external: true,
        }));
        assert!(!state.observe(&Outbound::PlayerState {
            state: PlayerState {
                idle: Some(true),
                paused: Some(true),
                ..Default::default()
            },
            external: false,
        }));

        let snapshot = state.snapshot().expect("snapshot");
        assert!(snapshot.playing);
        assert_eq!(snapshot.position, Duration::from_millis(30_000));
        assert_eq!(snapshot.duration, Some(Duration::from_millis(3_600_000)));
    }

    #[test]
    fn start_clears_previous_duration_and_keeps_paused_flag() {
        let mut state = State::new();
        state.item = Some(test_item());

        assert!(state.observe(&Outbound::PlayerState {
            state: PlayerState {
                idle: Some(false),
                paused: Some(false),
                duration_ms: Some(2_400_000.0),
                position_ms: Some(90_000.0),
                ..Default::default()
            },
            external: false,
        }));
        // Player paused before the next file loads (e.g. startPaused).
        assert!(state.observe(&Outbound::PlayerState {
            state: PlayerState {
                paused: Some(true),
                ..Default::default()
            },
            external: false,
        }));
        assert!(state.observe(&Outbound::PlayerEvent {
            name: "start",
            external: false,
        }));

        let snapshot = state.snapshot().expect("snapshot");
        assert!(!snapshot.playing);
        assert_eq!(snapshot.position, Duration::ZERO);
        assert_eq!(snapshot.duration, None);
    }
}
