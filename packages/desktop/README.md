# AIOStreams Desktop

The AIOStreams app (`packages/web`) in a native window, playing through mpv. It
runs on Windows, Linux and macOS, with downloads for each, and is in alpha. This file
covers building it and how it works; using it is in the docs'
[Desktop app guide](https://aiostreams.org/apps/desktop).

The window shows the web app's standalone build, which picks its own server: any Jellyfin server
works, and AIOStreams servers get the extras. Switching servers happens in the page.

## How it fits together

```
┌──────────────────────────── window ────────────────────────────┐
│  web view, transparent: the web app, its title bar and the     │
│  player controls                                               │
│             ▲  page ⇄ app: JSON messages over the bridge       │
│  video surface: mpv's frames                                   │
└────────────────────────────────────────────────────────────────┘
```

- **The page** is the web app's standalone build: React, the same code a server hosts at `/web`. The
  app serves its files itself through a custom scheme (`http://aiostreams.localhost/` on Windows,
  `aiostreams://localhost/` elsewhere), so the page has an origin of its own and keeps sign-ins and
  settings like any site. It draws everything except the video, including the window's title bar and
  buttons (macOS keeps its own), and the player UI is the same one a browser tab gets.
- **Rust** runs the rest: one process that opens the window, starts mpv, serves the page and carries
  messages between them.
- **The window and web view** come from each platform's own toolkit, so no browser engine ships with
  the app.
  - Windows: [tao](https://github.com/tauri-apps/tao) opens the window and runs the event loop, and
    [wry](https://github.com/tauri-apps/wry) puts WebView2, the Edge engine built into Windows, in it.
  - Linux: GTK 4 and WebKitGTK 6, the toolkit and web engine GNOME apps use. tao and wry are built on
    GTK 3 there, so the app uses GTK directly.
  - macOS: tao and wry again, with WKWebView, Safari's engine. The window keeps its own buttons over
    the page, which leaves room for them and hides them with the player's controls.
- **mpv** plays the video. The app loads libmpv at runtime instead of linking it, so it can say when
  it is missing and a user can swap in another build. mpv keeps its own config, scripts and shaders.
  - Windows: mpv draws with Direct3D 11 straight into a child window under the web view.
  - Linux: Wayland does not let one app's window sit inside another's, so mpv draws each frame with
    OpenGL through libmpv's render API into a `GtkGLArea`, and GTK composites the web view over it.
    mpv is given the Wayland or X11 display and the render node of GTK's GPU, which let VA-API hand
    decoded frames to OpenGL without copying them through the CPU. The libs' mpv uses the render
    node; the Flatpak's either.
  - macOS: the user picks what draws into a layer under the web view, from the next start. By
    default mpv's gpu-next draws with Vulkan through MoltenVK into a `CAMetalLayer`. The system
    output hands VideoToolbox's frames to an `AVSampleBufferDisplayLayer`, and macOS shows them,
    HDR and Dolby Vision included. Compatibility draws through the render API with OpenGL into a
    `CAOpenGLLayer`, and is all there is below macOS 14. HDR switches the layer into EDR, and the
    mpv outputs tone map to the display's headroom.
- **The bridge** carries the page's mpv commands and property changes to the app, and sends back the
  properties the page watches: position, tracks, pause and the rest. See [Bridge](#bridge).
- **[Velopack](https://velopack.io)** installs and updates the Windows and macOS apps and the Linux
  AppImage, Linux also ships as a .deb and a [Flatpak](https://flatpak.org), and
  **[cargo-about](https://github.com/EmbarkStudios/cargo-about)** lists the licences it ships under.

The code is a Cargo workspace, outside the pnpm build:

- `core/`: libmpv, the bridge protocol and its checks, and the render API. No OS code.
- `app/`: the window, the web view and the video surface. `src/shell/` holds the window and web view
  for each toolkit, and `src/platform/` the rest of the per-OS code.

## Build and run

The page comes first on every platform:

```sh
LEAVE_OUT=webgpu-player,wasm pnpm -F @aiostreams/web build:standalone   # into web/dist-standalone
```

A debug build finds the page in the repo, and libmpv in `vendor` once fetched. A release build looks
next to the executable: the page in a `web` folder, and libmpv beside it.

### Windows

Needs Rust (MSVC toolchain), the WebView2 runtime (part of Windows 10 and 11) and 7-Zip on `PATH`.

```powershell
./scripts/fetch-libs.ps1   # libmpv-2.dll, FFmpeg and vulkan/ into vendor/x86_64 (-Arch aarch64 for ARM)
cargo run
```

`libs.pin` names the [AIOStreams/libs](https://github.com/AIOStreams/libs) release the app
takes libmpv from and each archive's checksum, and the script checks them. The release's zip holds
`libmpv-2.dll`, FFmpeg's DLLs, which the seek bar's thumbnails decode with too, and each library's
licence in `licenses`.

libmpv links the Vulkan loader, `vulkan-1.dll`, which GPU drivers install, so older machines may not
have one. The pin also names a [LunarG Vulkan Runtime](https://vulkan.lunarg.com/sdk/home) release,
whose `vulkan-1.dll` ships in a `vulkan` folder beside libmpv. The app loads it only when Windows has
none, so a driver's own loader always wins.

### Linux

Needs Rust, GTK 4.14 or later and WebKitGTK 6: Ubuntu 24.04, Debian 13, Fedora 40 or newer.

```sh
sudo apt install libgtk-4-dev libwebkitgtk-6.0-dev   # Fedora: gtk4-devel webkitgtk6.0-devel
./scripts/fetch-libs-linux.sh   # libmpv and FFmpeg into vendor/linux-<arch>
cargo run
```

`libs-linux.pin` names the [AIOStreams/libs](https://github.com/AIOStreams/libs) release the app
takes libmpv from and each architecture's checksum, and the script checks it. Its zip holds
`libmpv.so.2` and FFmpeg's libraries, which find each other beside themselves and take libva,
libdrm, EGL, PulseAudio, ALSA and fontconfig from the system, and each library's licence. The app
looks for `libmpv.so.2` next to the binary, in `vendor` in a debug build, then in the system
library folders. The libs' FFmpeg uses Mbed TLS, so the app points mpv's `tls-ca-file` at the
system's certificates.

There are three downloads, each for x64 and arm64:

- **AppImage:** `scripts/make-appdir.sh` builds the app in an Arch container
  (`ghcr.io/pkgforge-dev/archlinux`) and bundles it, with GTK, WebKitGTK and every library they
  load, into `AIOStreams.AppDir` with [quick-sharun](https://github.com/pkgforge-dev/Anylinux-AppImages),
  so it runs on any distribution. The GPU drivers, VA-API's included, come from the system
  (`USE_HOST_DRIVERS`). `vpk pack --packDir` makes the AppImage from it, which updates
  itself; the app runs from `usr/bin`, where Velopack looks for itself.
- **.deb:** `scripts/make-deb.sh` packs a release build made on Ubuntu 24.04 with the libs and the
  page, and apt brings GTK, WebKitGTK and the rest. It installs an AppArmor profile that lets
  WebKit's sandbox run on Ubuntu 24.04 and later, which restrict the user namespaces it needs.
- **Flatpak:** `scripts/make-flatpak.sh` builds it from `linux/io.github.viren070.aiostreams.yml`
  after the page: the GNOME 51 runtime, with libmpv and the libraries it needs built in. It needs
  `flatpak` 1.15.6 or newer, `flatpak-builder`, `python3-aiohttp`, `python3-tomlkit` and the
  Flathub remote. Ubuntu 24.04's Flatpak is older; `ppa:flatpak/stable` has a newer one. Under
  WSL, point `FLATPAK_WORK` at a folder on the Linux filesystem, since the builder's state cannot
  live on a Windows drive. Install the bundle it prints with `flatpak install --user`.

`scripts/smoke-linux.sh <command>` starts a build on a virtual display and checks its log, as CI
does for the AppImage and the .deb. Where WebKit's sandbox can't start, the app turns it off and
logs why. `linux/aur/PKGBUILD` is a template that repackages the .deb for Arch: each stable
release attaches it with its version and checksums filled in, and its `.SRCINFO`, as
`aiostreams-desktop-bin.tar.gz`.

### macOS

Needs Rust and the Xcode command line tools.

```sh
./scripts/fetch-libs-macos.sh   # into vendor/macos-<arch>
cargo run
```

`libs-macos.pin` names the [AIOStreams/libs](https://github.com/AIOStreams/libs) release the app
takes libmpv from and each architecture's checksum, and the script checks it. Its zip holds
`libmpv.2.dylib`, built for macOS 11 with the MoltenVK and AVFoundation outputs upstream mpv lacks,
FFmpeg's dylibs, which the seek bar's thumbnails decode with too, MoltenVK and each library's
licence. A debug build also finds Homebrew's or MacPorts' libmpv. `scripts/make-app-macos.sh`
assembles `AIOStreams.app` from a release build.
`scripts/check-macos.sh` lints the macOS code for both architectures from Linux, without a Mac.

### Flags

| Flag                          | Does                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------- |
| `--web <url>`                 | Loads this page instead, e.g. `pnpm -F @aiostreams/web dev:standalone` |
| `--web-dir <dir>`             | Serves the standalone build from this folder                                    |
| `--devtools`                  | Allows DevTools in a release build                                              |
| `--remote-debugging-port <n>` | Opens the web view's debugging port, for driving tests                          |

`AIOSTREAMS_LIBMPV` and `AIOSTREAMS_WEB_DIR` point at libmpv and the standalone build too, and on
macOS `AIOSTREAMS_VIDEO_OUTPUT` (`mpv`, `system` or `compatibility`) overrides the chosen output.

### Links

`aiostreams://` links open the app, or hand the link to the copy already running:

| Link                                | Opens                                                                                                     |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `aiostreams://server?url=<address>` | Adding a server, with the address filled in; it asks first when signed in to another                      |
| `aiostreams://search?q=<term>`      | Search                                                                                                    |
| `aiostreams://return/item/<id>?<…>` | An item's page, saving the position an external player sends back through the player link's `{returnUrl}` |

Encode each value once, with `encodeURIComponent`. The Windows installer registers the scheme (a
portable copy does not), the macOS bundle through its `Info.plist`, and the .deb and the Flatpak
through their desktop entry.

## mpv config

mpv reads `mpv.conf`, `input.conf`, scripts and shaders from:

- Windows: `%APPDATA%\AIOStreams Desktop\mpv`, or `data\mpv` in a portable copy.
- Linux: `~/.config/AIOStreams Desktop/mpv`, or
  `~/.var/app/io.github.viren070.aiostreams/config/AIOStreams Desktop/mpv` in the Flatpak.
- macOS: `~/Library/Application Support/AIOStreams Desktop/mpv`.

A commented `mpv.conf` is written on first run. Keys the page does not use are passed to mpv, so
`input.conf` bindings such as shader toggles work. The app keeps `idle`, `keep-open`, `force-window`,
`osc`, `osd-bar`, `ytdl`, the idle background and the default key bindings fixed, since it drives
playback itself.

## Logs

Each day the app runs gets a log file, and the last seven are kept:

- Windows: `%LOCALAPPDATA%\AIOStreams Desktop\logs`, or `data\logs` in a portable copy.
- Linux: `~/.local/share/AIOStreams Desktop/logs`, or
  `~/.var/app/io.github.viren070.aiostreams/data/AIOStreams Desktop/logs` in the Flatpak.
- macOS: `~/Library/Application Support/AIOStreams Desktop/logs`.

There is a line per event: startup versions and paths, each file loaded and how it played and ended,
changes to tracks and decoding settings, mpv's warnings and errors (repeats collapsed), and errors
from the page. `AIOSTREAMS_LOG=debug` adds every command and property the page sends. Settings →
Desktop app opens the folder, or copies the versions and recent log for a bug report.

## Portable copy

The Windows portable zip keeps everything beside itself, in a `data` folder: sign-ins and settings
(the WebView2 profile), the mpv config and the logs. It updates itself like an installed copy.

## Releases and updates

Velopack packs the Windows and macOS apps and the Linux AppImage, and updates them. Each OS and
architecture has two channels, such as `win-x64` and `win-x64-nightly` (likewise `win-arm64`,
`osx-arm64`, `osx-x64`, `linux-x64` and `linux-arm64`),
and each channel's feed lives on one release that every build replaces, so the app always finds it
at the same address:

| Channel | Built by                                              | Feed and latest installers    |
| ------- | ----------------------------------------------------- | ----------------------------- |
| Stable  | a `desktop-v*` release, cut by release-please         | the `desktop` release         |
| Nightly | every push to `main` that changes the app or its page | the `desktop-nightly` release |

The installer is `aiostreams-desktop-win-<arch>.exe` and the portable copy
`aiostreams-desktop-win-<arch>.zip`; on macOS, `aiostreams-desktop-osx-<arch>.pkg` and a zip of the
app; on Linux, `aiostreams-desktop-linux-<arch>.AppImage`, `.deb` and `.flatpak`. `-nightly` is added for nightlies, and a stable release also gets them attached. release-please treats `packages/desktop` as its own component, so commits here bump
the desktop version, not AIOStreams'. A nightly's version is the next patch with
`-nightly.<UTC timestamp>`, so it updates past the last release, and moving back to stable is allowed
to go down a version.

release-please only counts commits under `packages/desktop` towards the desktop app, so page changes
alone would never release it. When the web app or the UI kit changes, the Web App Updates workflow
opens or updates a `chore(desktop): update the web app` pull request that moves `web-app.lock`
forward and carries their `feat` and `fix` commits in its message; merging it lets release-please cut
a desktop release that lists them. `web-app.lock` only records how far the changelog goes: every
build bundles the page from its own commit, so the app and page always match.

A copy follows the channel it was installed from; Settings → Desktop app switches it. It checks at
start and every six hours, downloads in the background, and applies on the next start or when asked.
A failed check only shows in Settings and never holds up the app. `AIOSTREAMS_UPDATE_FEED` points it
at another feed, such as a local folder served over HTTP, for testing.

The .deb and the Flatpak are not Velopack's, so they do not update themselves, and Settings says
so; installing a newer one over either updates it and keeps its data. Its metainfo lists the desktop releases from
`CHANGELOG.md` (`linux/metainfo-releases.py`), which software centres show.

The macOS app is signed ad hoc, not with a Developer ID, so the first open is refused until it is
allowed in System Settings → Privacy & Security → Open Anyway. The Velopack updater lands in the
bundle after it is sealed, so CI seals the zip again; the installer does not need it, since installed
files are not quarantined. Signing for real needs `macos/entitlements.plist`, as the hardened runtime
would otherwise stop mpv's LuaJIT and the bundled libraries.

## Licences

Each package carries `THIRD-PARTY.md` and `third-party-licenses.html`, which cargo-about generates
from `about.toml` and `about.hbs`. A crate under a licence `about.toml` does not accept fails the
check and the build; accept it there once it is known to be fine to ship. CI makes one page per
target; to look at one locally:
`cargo about generate --target x86_64-pc-windows-msvc about.hbs -o third-party-licenses.html`.

## Bridge

The page sees `window.aiostreamsApp` (`protocol`, `version`, `platform`, `send`, `subscribe`) on
the app's own origin only. Messages from any other origin are dropped, navigation away from it opens
the default browser, and every mpv command, property and `loadfile` option is checked against an
allowlist in `core/src/bridge.rs`: pages can play http(s) URLs, not local files or scripts. A page
can start the user's own mpv, but only the one the app found or the user picked in the system's file
dialog, and what it sends there passes the same allowlist. A subtitle file the user adds reaches the
app as data, which it writes into its own folder for mpv to load.

## Acknowledgements

The design follows Stremio's shells. On Windows,
[stremio-shell-ng](https://github.com/Stremio/stremio-shell-ng): mpv drawing into the window beneath
a transparent WebView2. On Linux,
[stremio-linux-shell](https://github.com/Stremio/stremio-linux-shell): a `GtkGLArea` under a
transparent WebKitGTK view, given the Wayland display. On macOS, the community
[stremio-community-v5-mac](https://github.com/nnocte/stremio-community-v5-mac) port and
[IINA](https://github.com/iina/iina): mpv's render API into a `CAOpenGLLayer` beneath WKWebView,
drawing into the framebuffer the layer binds; the libmpv it ships is IINA's own build. Passing
unused keys to mpv comes from
[stremio-community-v5](https://github.com/Zaarrg/stremio-community-v5). No code is taken from any of
them.
