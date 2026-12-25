# AIOStreams for iPhone, iPad and Apple TV

The AIOStreams app (`packages/web`) for iOS and tvOS 17.4 and later.
[AIOStreams/renderer](https://github.com/AIOStreams/renderer) runs and draws the page, and the app speaks the apps'
protocol on `window.aiostreamsApp` as the platform `ios` or `tvos`, so `src/lib/hosts/shell` in the web app drives it.

The player is [AetherEngine](https://github.com/superuser404notfound/AetherEngine), which plays through AVPlayer what that
can and decodes the rest itself. It reads the subtitles with the video and hands them to the page, whose renderer draws
them with libass.

## Layout

| Folder             | What it holds                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------- |
| `Sources/App`      | The app and scene delegates, the connection, and what the page asks of the app                                |
| `Sources/Protocol` | Messages, and the bridge that routes them to the channels that take them                                      |
| `Sources/Web`      | The page in the renderer: its controller, its start script and the links it opens                             |
| `Sources/Player`   | The player's messages, its place under the page, Now Playing and picture in picture                           |
| `Sources/Engine`   | Torrents and usenet releases, streamed by the native engine, which ends while the app is suspended            |
| `Sources/Logs`     | The app's log, the last run's crash, diagnostics and licences                                                 |
| `Sources/iOS`      | Downloads, full screen, volume and brightness, haptics, voice search, the share sheet and the back swipe      |
| `Sources/tvOS`     | Leaving to the Home Screen, the list for the Top Shelf and the menu a held Play/Pause opens                   |
| `Sources/TopShelf` | The Top Shelf extension, and in `Shared` the list the app leaves for it in their App Groups                   |
| `natives`          | [AIOStreams/engine](https://github.com/AIOStreams/engine)'s host behind C functions, as `Natives.xcframework` |
| `Resources`        | Each app's icons                                                                                              |

A feature the page talks to is a `Channel`, added to the bridge in `PageController`. `VideoPlayer` is all the rest of the
app knows of the player, so another one is another type beside `Player/Aether`.

## Top Shelf on Apple TV

Put AIOStreams in the first row of the Home Screen. When you highlight the app, its Continue Watching and Next Up
cards show the movie or series logo, or the title in text if the logo is missing. Focus a card for the full label.
Press Play to resume or select the card to open its details.

The app prepares the pictures in the shared App Group cache. Until a picture is ready, the extension uses the
original image.

## Building

Needs a Mac with Xcode 27 or later, [XcodeGen](https://github.com/yonaskolb/XcodeGen), Node, pnpm and rustup:

```sh
node scripts/prepare.mjs   # the web app, the renderer and the native library, into build/
xcodegen generate
open AIOStreams.xcodeproj
```

`prepare.mjs` downloads the renderer release `renderer.pin` names and refuses it if it hashes differently, or takes the
folder `RENDERER_LIBS` names, such as the renderer's own `target/apple`. `--skip-web` and
`--skip-natives` reuse what the last run built.

`Package.resolved` pins the Swift packages, and XcodeGen copies it into the project. After changing a version in
`Packages/AetherHost`, let Xcode resolve the packages and copy the project's file back over it.

Debug builds let Safari's Web Inspector reach the page.

## Releases

`scripts/package.sh <ios|tvos> <version> <build number>` archives what `prepare.mjs` built, writes the licences of
everything in it into the app and leaves an IPA in `out/`. That needs [cargo-about](https://github.com/EmbarkStudios/cargo-about).
The IPA is signed with no identity: a sideloading tool signs it for whoever installs it, and may change the bundle ID as
it does, so nothing may depend on the ID or on an entitlement a free Apple ID can't have. AirPods' Spatial Audio choice and their pause when
one is taken out only work while the bundle ID is the one the signing profile names.

release-please versions the apps in `version.txt` and `project.yml` and tags `apple-v*`. Apple Release builds that tag and Apple Nightly
builds every change to `main`. Both publish to a release that every build of their channel replaces (`apple`,
`apple-nightly`), whose notes come from `feed-release.md`, and to the branch `apple-feed` or `apple-nightly-feed`, which
holds the sources AltStore, SideStore and atvloadly find updates in: `ios.json` and `tvos.json`, written by
`scripts/feed.mjs`. A build number counts minutes since 2024, so any newer build installs over an older one. Page changes
reach the changelog through the `chore(apple): update the web app` pull request that moves `web-app.lock` forward.
