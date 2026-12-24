use aiostreams_desktop_core::bridge::{Outbound, PageSize, VideoFrame};

/// What WebView2 takes.
const ZOOM: (f64, f64) = (0.25, 5.0);

pub struct PageFit {
    pub least: Option<PageSize>,
    pub frame: Option<VideoFrame>,
    zoom: f64,
    scale: f64,
}

impl Default for PageFit {
    fn default() -> Self {
        Self {
            least: None,
            frame: None,
            zoom: 1.0,
            scale: 1.0,
        }
    }
}

impl PageFit {
    /// `room` is in the page's unzoomed pixels.
    pub fn update(&mut self, room: Option<(f64, f64)>, scale: f64) -> bool {
        let zoom = match (self.least, room) {
            (Some(least), Some((width, height))) => {
                let fits = (width / least.width).min(height / least.height);
                // Rounded up, the page would be a pixel short of its breakpoints.
                ((fits * 1000.0).floor() / 1000.0).clamp(ZOOM.0, ZOOM.1)
            }
            _ => 1.0,
        };
        let changed = (zoom, scale) != (self.zoom, self.scale);
        (self.zoom, self.scale) = (zoom, scale);
        changed
    }

    pub fn zoom(&self) -> f64 {
        self.zoom
    }

    pub fn message(&self) -> Outbound {
        Outbound::PageFit {
            zoom: self.zoom,
            scale: self.scale,
        }
    }
}
