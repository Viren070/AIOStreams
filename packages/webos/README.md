# AIOStreams for LG TVs

The AIOStreams app (`packages/web`) for LG TVs.
[AIOStreams/renderer](https://github.com/AIOStreams/renderer) runs and draws the page over the TV's
media pipeline, which shows the video in a window beneath it. `app/start.js` speaks the apps'
protocol on `window.aiostreamsApp` as the platform `webos`, so `src/lib/hosts/shell` in the web app
drives it, and plays through the pipeline over Luna, the TV's service bus.

The pipeline takes a stream's `User-Agent`, `Referer` and `Cookie` headers but no others. From
webOS 5 its video shows in a window SDL exports, and before that through the TV's libAcbAPI, which
each load is bound to once the pipeline has it.

## Building

Needs the renderer's LG program, `renderer`, and the libraries it loads. The build downloads them
from the renderer release `renderer.pin` names and refuses them if they hash differently, or takes
them from the folder `RENDERER_LIBS` names:

```sh
pnpm -F @aiostreams/webos build                          # out/io.github.viren070.aiostreams_<version>_arm.ipk
RENDERER_LIBS=<folder> pnpm -F @aiostreams/webos build   # with a build of the renderer's own
```

The build makes the web app's standalone build without the WebGPU player and libass (`LEAVE_OUT`),
and packs it with `app/`, the program and its libraries, writing the version from `package.json`
into `appinfo.json`. `--skip-web` reuses the last web build.

## Releases

release-please releases this package on its own (`webos-v*` tags, `chore(webos): release` pull
requests), and the webOS Release workflow attaches `aiostreams-webos.ipk` to each release and to
the rolling `webos` release, whose notes come from `feed-release.md`. Each push that changes the app
or the web app builds a nightly onto the rolling `webos-nightly` release. A TV takes a version of
numbers alone, so a nightly's patch is the hours since 2024. Page changes reach the changelog
through the `chore(webos): update the web app` pull request that moves `web-app.lock` forward.

The `webos-feed` and `webos-nightly-feed` branches each hold one file, `apps.json`, the Homebrew
Channel repository for that channel.

## Install

With Developer Mode on the TV, through webOS Dev Manager or `ares-install`, as `packages/smart-tv`
describes for its `.ipk`, or from the Homebrew Channel with
`https://raw.githubusercontent.com/Viren070/AIOStreams/webos-feed/apps.json` as a repository. The
app's bug reports carry the end of its log.
