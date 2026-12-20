# AIOStreams for Samsung TVs

The AIOStreams app (`packages/web`) as a .NET Tizen app, for Samsung TVs from 2018 on (Tizen 4 and
later). [AIOStreams/renderer](https://github.com/AIOStreams/renderer) runs and draws the page; the app plays
through the TV's media player in a window beneath it and speaks the apps' protocol on
`window.aiostreamsApp` as the platform `tizen`, so `src/lib/hosts/shell` in the web app drives it.

The TV's player takes a stream's `User-Agent` and `Cookie` headers but no others, names tracks by a
two-letter language alone and leaves out audio tracks it can't decode, which on many models means
DTS and TrueHD. It opens only addresses it can fetch, so the `data:` address the page gives a
trailer, a YouTube HLS master trimmed to what the TV plays, is served to it on the loopback.

## Building

Needs the .NET 8 SDK (`DOTNET` names its `dotnet` if it isn't on the path), a checkout of
AIOStreams/renderer beside this repository's (or where `RendererDir` says) for its .NET library, and
the renderer's TV libraries, `librenderer.so` and `libscript.so`. The build downloads them from the
renderer release `renderer.pin` names and refuses them if they hash differently, or takes them from
the folder `RENDERER_LIBS` names:

```sh
pnpm -F @aiostreams/tizen build                          # out/io.github.viren070.aiostreams-<version>.tpk
RENDERER_LIBS=<folder> pnpm -F @aiostreams/tizen build   # with a build of the renderer's own
```

The build makes the web app's standalone build without the WebGPU player and libass (`LEAVE_OUT`),
copies it and the libraries into the package, and writes the version from `package.json` into
`tizen-manifest.xml`. `--skip-web` reuses the last web build.

`build:inspectable` also serves the app's logs on port 8124 of the TV, for
`sdb forward tcp:8124 tcp:8124`. A client reads them, or sends one line first: `clear-cache`,
`list` or `get <file>` for the cache, `du <folder>` for what takes the TV's storage, or `exit`.

## Releases

release-please releases this package on its own (`tizen-v*` tags, `chore(tizen): release` pull
requests), and the Tizen Release workflow attaches `aiostreams-tizen.tpk` to each release and to
the rolling `tizen` release, whose notes come from `feed-release.md`. Each push that changes the app
or the web app builds a nightly onto the rolling `tizen-nightly` release. A TV takes a version of
numbers alone, so a nightly's patch is the hours since 2024. Page changes reach the changelog
through the `chore(tizen): update the web app` pull request that moves `web-app.lock` forward.

CI takes the renderer's .NET library from AIOStreams/renderer at the release `renderer.pin` names.

## Install

A Samsung TV in developer mode installs a package only when it is signed for that TV, as with the
`.wgt`. Apps2Samsung's command line signs it with a certificate for the TV and installs it:

```sh
apps2samsung-cli install out/io.github.viren070.aiostreams-<version>.tpk --tv <tv-ip>
```
