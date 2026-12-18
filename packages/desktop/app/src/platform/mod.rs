mod small;

#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use windows::*;

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "linux")]
pub use linux::*;

#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "macos")]
pub use macos::*;

#[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
compile_error!("the desktop shell only supports Windows, Linux and macOS");

#[cfg(unix)]
pub fn total_memory() -> Option<u64> {
    // SAFETY: sysconf only reads system values.
    let (pages, size) = unsafe {
        (
            libc::sysconf(libc::_SC_PHYS_PAGES),
            libc::sysconf(libc::_SC_PAGESIZE),
        )
    };
    (pages > 0 && size > 0).then(|| pages as u64 * size as u64)
}

/// Windows lets mpv's own D3D11 swapchain drive HDR; macOS and Linux switch HDR themselves.
#[cfg(windows)]
pub fn update_hdr(_gamma: Option<String>, _primaries: Option<String>) {}

/// Only the Mac app picks what draws the video.
#[cfg(not(target_os = "macos"))]
mod fixed_video {
    use aiostreams_desktop_core::playback::Fit;

    pub fn fit_video(fit: Fit) -> Fit {
        fit
    }

    pub fn video_outputs() -> (Vec<&'static str>, &'static str, &'static str) {
        (Vec::new(), "mpv", "mpv")
    }

    pub fn choose_video_output(_output: &str) {}

    pub fn relaunch() -> bool {
        false
    }
}
#[cfg(not(target_os = "macos"))]
pub use fixed_video::*;

/// Only Windows has a graphics card upscaler that mpv can ask for.
#[cfg(not(windows))]
mod no_super_resolution {
    use aiostreams_desktop_core::upscale::DisplayProbe;

    pub fn check_super_resolution() {}

    pub fn super_resolution() -> bool {
        false
    }

    pub fn display_probe(_video: &super::VideoSurface) -> Option<DisplayProbe> {
        None
    }
}
#[cfg(not(windows))]
pub use no_super_resolution::*;
