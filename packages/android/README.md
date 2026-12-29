# AIOStreams for Android

The AIOStreams app (`packages/web`) in a WebView over native video. The page draws every screen,
including the player's controls; the app plays through libmpv beneath it and speaks the desktop
app's bridge as `window.aiostreamsApp`, so `src/lib/hosts/shell` in the web app drives both.

## Building

Needs JDK 17 or later (Android Studio's own works) and the Android SDK with platform 37.2, found
through `ANDROID_HOME`. The Rust code in `natives/rust` builds with rustup's toolchain, its Android
targets and cargo-ndk, and cargo-about lists its crates' licences, which a build without it leaves out:

```sh
rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android
cargo install cargo-ndk cargo-about
```

```sh
LEAVE_OUT=webgpu-player,wasm pnpm -F @aiostreams/web build:standalone   # bundled into the APK from web/dist-standalone
cd packages/android
./gradlew :app:assembleDebug
adb install -r app/build/outputs/apk/debug/app-arm64-v8a-debug.apk
```

Each build is an APK per processor (`arm64-v8a`, `armeabi-v7a`, `x86_64`). Debug builds install as
`io.github.viren070.aiostreams.debug`, named "AIOStreams Debug", beside a released copy.

libmpv comes from `libs.pin`: a release of [AIOStreams/libs](https://github.com/AIOStreams/libs),
which pins every source it builds, and the AAR's SHA-256. The `mpv` module downloads it and refuses one
that hashes differently, so a new libmpv is a tag there, then its URL and hash here.

[AIOStreams/renderer](https://github.com/AIOStreams/renderer) comes the same way, from `renderer.pin`. It
shows the page in place of the WebView on TVs that choose it in the app's settings. To try a build of
its own, pass another pin with `-Paiostreams.rendererPin=<file>`, whose `url` can be a `file:` one.

## Releases

release-please versions the app in `version.txt` and tags `android-v*`; Android Release builds that
tag, and Android Nightly builds every change to `main`. Both publish to a release that every build of
their channel replaces (`android`, `android-nightly`), with an `update.json` naming each APK and its
SHA-256, which installed copies check for updates. Version codes count minutes since 2024, so any
newer build installs over an older one.

Each processor's app comes twice. The `.apk`, to download by hand, has its native libraries
compressed, which Android unpacks beside it. Installed copies update from the `.apk.xz`, whose
libraries run from the APK itself, so the app takes less room from its first update on.

The release builds are signed with a key the repository keeps as secrets:

| Secret                      | Value                        |
| --------------------------- | ---------------------------- |
| `ANDROID_KEYSTORE_BASE64`   | The keystore, base64-encoded |
| `ANDROID_KEYSTORE_PASSWORD` | Its password                 |
| `ANDROID_KEY_ALIAS`         | The key's alias              |
| `ANDROID_KEY_PASSWORD`      | The key's password           |

```sh
keytool -genkeypair -keystore release.keystore -alias aiostreams -keyalg RSA -keysize 4096 -validity 36500
base64 -w0 release.keystore   # the value of ANDROID_KEYSTORE_BASE64
```

Keep a copy of the keystore: installed copies only update to builds signed with the same key.

## Layout

| Module        | What it holds                                                                |
| ------------- | ---------------------------------------------------------------------------- |
| `app`         | The activity: the player's view, WebView, window state                       |
| `bridge`      | The WebView setup, the bundled page's origin, and `window.aiostreamsApp`     |
| `renderer`    | The page in our own renderer, the choice of it, and the way back             |
| `playback`    | The engine interface in mpv's terms, the page's allowlist, the `mpv-*` relay |
| `libs`        | The libs AAR: libmpv, FFmpeg, libass and libdovi, from `libs.pin`            |
| `mpv`         | The mpv engine                                                               |
| `exoplayer`   | Media3 ExoPlayer, with libmpv's libass drawing ASS subtitles                 |
| `downloads`   | The download queue and its foreground service                                |
| `natives`     | The Rust library in `natives/rust`, on AIOStreams/media's crates             |
| `build-logic` | Shared SDK levels, NDK, ABIs and Java version; the libs fetch, cargo-ndk     |

## Debugging

- The page: `edge://inspect` or `chrome://inspect` lists debug builds' WebViews.
- A dev server instead of the bundled page: set `aiostreams.webUrl` in `gradle.properties` (or pass
  `-Paiostreams.webUrl=...`) and run `adb reverse` for its port.
- mpv's log goes to Logcat under the `mpv` tag.
- A release build to inspect: `-Paiostreams.inspectable=true`; one that updates from a local feed:
  `-Paiostreams.updateFeed=http://localhost:<port>`, serving `android/update.json` and its APKs.
