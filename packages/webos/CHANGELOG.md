# Changelog

## [0.19.0](https://github.com/Viren070/AIOStreams/compare/webos-v0.18.0...webos-v0.19.0) (2026-12-31)


### Features

* **web:** add a library row length with a See all card ([ff52672](https://github.com/Viren070/AIOStreams/commit/ff52672f68367c4babdb33e5ff57d60fa6670b15))
* **web:** add the stream type to what quick filters and badges read ([ff52672](https://github.com/Viren070/AIOStreams/commit/ff52672f68367c4babdb33e5ff57d60fa6670b15))
* **web:** leave the TV layout and auto-playing trailers off on phones ([ff52672](https://github.com/Viren070/AIOStreams/commit/ff52672f68367c4babdb33e5ff57d60fa6670b15))
* **web:** list the servers on the local network when adding one ([ff52672](https://github.com/Viren070/AIOStreams/commit/ff52672f68367c4babdb33e5ff57d60fa6670b15))
* **webos:** find servers on the local network ([38e4037](https://github.com/Viren070/AIOStreams/commit/38e40372755dc3623aad15cbb51746d560507ee3))
* **web:** read a version's hash for its addon subtitles ([ff52672](https://github.com/Viren070/AIOStreams/commit/ff52672f68367c4babdb33e5ff57d60fa6670b15))
* **web:** shuffle the hero's titles each hour ([ff52672](https://github.com/Viren070/AIOStreams/commit/ff52672f68367c4babdb33e5ff57d60fa6670b15))
* **web:** skip the episodes the playing file holds in up next ([ff52672](https://github.com/Viren070/AIOStreams/commit/ff52672f68367c4babdb33e5ff57d60fa6670b15))
* **web:** use community.aiostreams.org when a server names no community site ([ff52672](https://github.com/Viren070/AIOStreams/commit/ff52672f68367c4babdb33e5ff57d60fa6670b15))


### Bug Fixes

* **web:** average a download's speed for its time left ([ff52672](https://github.com/Viren070/AIOStreams/commit/ff52672f68367c4babdb33e5ff57d60fa6670b15))
* **web:** clear the renderer's pictures with saved artwork ([ff52672](https://github.com/Viren070/AIOStreams/commit/ff52672f68367c4babdb33e5ff57d60fa6670b15))
* **web:** fail over from the version list already loaded ([ff52672](https://github.com/Viren070/AIOStreams/commit/ff52672f68367c4babdb33e5ff57d60fa6670b15))
* **web:** go straight back from a page another page opened ([ff52672](https://github.com/Viren070/AIOStreams/commit/ff52672f68367c4babdb33e5ff57d60fa6670b15))
* **web:** keep the desktop app full screen on Back in the TV layout ([ff52672](https://github.com/Viren070/AIOStreams/commit/ff52672f68367c4babdb33e5ff57d60fa6670b15))
* **web:** match a party's version on its id and size ([ff52672](https://github.com/Viren070/AIOStreams/commit/ff52672f68367c4babdb33e5ff57d60fa6670b15))
* **webos:** send mediaTransportType beside the load request's option ([#2287](https://github.com/Viren070/AIOStreams/issues/2287)) ([0ded788](https://github.com/Viren070/AIOStreams/commit/0ded788fee8410bf6fb27cd34330594ae45ff428))
* **web:** translate the next airing label and known genres ([ff52672](https://github.com/Viren070/AIOStreams/commit/ff52672f68367c4babdb33e5ff57d60fa6670b15))

## [0.18.0](https://github.com/Viren070/AIOStreams/compare/webos-v0.17.1...webos-v0.18.0) (2026-12-25)


### ⚠ BREAKING CHANGES

* **webos:** Installed over the LG web app, it starts without its server and the settings stored on the TV, which have to be set again. Settings stored on the server carry over.

### Features

* update the renderer to v0.4.0 ([3810c69](https://github.com/Viren070/AIOStreams/commit/3810c69a79eedd9cb090a3c454504dad00da85ad))
* **web:** add a TV layout setting ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** add Hidden page names to the TV rail ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** add Khmer to the audio and subtitle languages ([#2259](https://github.com/Viren070/AIOStreams/issues/2259)) ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** add SenPlayer and VidHub to the link players ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** bind a gamepad's View, Menu and triggers to Search, play or pause and chapters ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** draw the docked player's video beneath the page ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** group the player's subtitles by language ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** move Back to the page's header before the navigation ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **webos:** add an LG app that runs the web app in the renderer ([32d2579](https://github.com/Viren070/AIOStreams/commit/32d2579de3e5b9472b502014b83060c0972622c8))
* **web:** pick a page's catalog or group from its title, with its controls in one bar ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** pick a range of a show's episodes to download ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** show the current time on the guide's now line ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))


### Bug Fixes

* **web:** ask for a GPU adapter before playing with WebGPU ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** bring the player's controls up with Up and Down in the TV layout ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** centre the icons in the TV rail ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** fail over from a version far shorter than its title ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** fall back to a page's start when its remembered place has gone ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** focus the player control used last when the controls come back ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** give focus back from a calendar day's list, and close it on a pick ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** go from a tab to its panel's first control ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** grow option menus past their anchor and across a phone's width ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** hold a title page's lower part until its full copy arrives ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** hold chapter pictures back only while the scrub strip is missing some ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** keep an opened card open under its menu, and open it once whole ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** keep the read gap for embedded subtitles while the clock is stopped ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** keep the versions list while its dialog closes ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** keep up and down inside a tab's panel while it has anything that way ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** leave out a download's time left under a minute ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** leave out the file pickers on TVs without one ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** leave out the title page's link divider when no links show ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** leave the player's controls hidden when a key skips a segment ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** let a long option list fill its menu ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** let left and right leave a field from its text's ends in the TV layout ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** list a single version too when Play lists versions ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** make Activity's tiles one stop on a TV ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** make the settings tab list vertical, without wrapping ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** make the statistics button a toggle when there's one page ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** mark the navigation entry a linked page came from ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** move between the seek bar and the next-episode card with Up and Down ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** move side panels in by the safe area ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** move up or down out of a tab list only to what's in line ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** only look for desktop players when the app can launch them ([#2272](https://github.com/Viren070/AIOStreams/issues/2272)) ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** open a Live TV view on the playing channel ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** open a version that never loaded as it first would on the next engine ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** open an app link to the page shown in its place ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **webos:** load live streams with their transport and without seekable ranges ([ff20cd3](https://github.com/Viren070/AIOStreams/commit/ff20cd36c7b2854ea56c1a917fe6fe6ee4d4f8a1))
* **web:** pick subtitles from the user's settings on every engine ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** play a programme's channel live when its catch-up ends while still on air ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** play on past a playlist title with nothing to play ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** press one arrow per stick push, along its larger axis ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** put back the lines of a WireGuard file typed on one line ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** put woken player controls away first on Back, except a keyboard's Escape ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** remember track picks per movie ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** return Back from the TV rail to where Left came from ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** scroll the open dialog on up and down when focus is outside it ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** send the subtitle font to the renderer's libass canvas ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** send the TV home screen's list only while signed in ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** show a link's address and QR code on TVs without a browser ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** show the crash dialog before signing in ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** show the player settings each app declares ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** skip the artwork fade for images a card showed before ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** start a focus move from a scrolled-out item at its scroller's edge ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** start a player link's query at its first remaining parameter ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** take a link's container from its address ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** toggle play on Space on the seek bar ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** translate placeholder episode and season names, series status and time left ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** wait for a title's details when its row copy lists no trailers ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
* **web:** wrap the filter bar and give its tabs their own row on phones ([439b9c8](https://github.com/Viren070/AIOStreams/commit/439b9c8fe64e9cffad544c316a80c7f49b1dd91d))
