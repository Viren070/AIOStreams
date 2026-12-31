# Changelog

## [2.39.5](https://github.com/Viren070/AIOStreams/compare/v2.39.4...v2.39.5) (2026-12-31)


### Features

* **engine:** keep the indexer on usenet library entries ([93a08b7](https://github.com/Viren070/AIOStreams/commit/93a08b78831e16e0d5c1c7faad5f7d3e7a896d9b))
* **formatter:** add stream.duplicates ([#2282](https://github.com/Viren070/AIOStreams/issues/2282)) ([0b3d70e](https://github.com/Viren070/AIOStreams/commit/0b3d70ee813822d353bd73c858655f20fae145be))
* **formatter:** add the video's width, height and aspect ratio ([#2262](https://github.com/Viren070/AIOStreams/issues/2262)) ([75441d0](https://github.com/Viren070/AIOStreams/commit/75441d0ec7297f7795c04b5952b2133abf58da3b))
* **jellyfin:** send the episodes a version's file holds ([8a0e51e](https://github.com/Viren070/AIOStreams/commit/8a0e51e246c8332246bf113703efa238d9154661))
* **jellyfin:** take VideoHash and VideoSize with PlaybackInfo ([cc51e8a](https://github.com/Viren070/AIOStreams/commit/cc51e8ae55fc30bdfa18af0e00ff7f1eae7eaf79))
* **media-info:** keep StremThru's media_info v2 track details ([#2068](https://github.com/Viren070/AIOStreams/issues/2068)) ([2d8ea47](https://github.com/Viren070/AIOStreams/commit/2d8ea47d8562472daf14bb74b74525bddd84f735))
* **presets:** add Subtitle Sync ([#1994](https://github.com/Viren070/AIOStreams/issues/1994)) ([3027655](https://github.com/Viren070/AIOStreams/commit/3027655d9116cdbe4c9b11a0d890a80faeed647a))


### Bug Fixes

* **builtins/m3u:** ignore blank header values in playlists ([#2340](https://github.com/Viren070/AIOStreams/issues/2340)) ([053b9c9](https://github.com/Viren070/AIOStreams/commit/053b9c9e8c1a40cf2d7e2a202c3870201eb5b2d2))
* **builtins/nab:** send the API path's categories in place of the automatic ones ([#2267](https://github.com/Viren070/AIOStreams/issues/2267)) ([b003ea6](https://github.com/Viren070/AIOStreams/commit/b003ea63e3ca37d78ccb0fb2ea967d4d2db919d6))
* **frontend:** keep no session drafts after opting out of drafts ([#2358](https://github.com/Viren070/AIOStreams/issues/2358)) ([1e5b63d](https://github.com/Viren070/AIOStreams/commit/1e5b63d07f532ac1fe49c5a8611c89425ebf0566))
* **media-info:** keep Dolby Vision details from StremThru's reports ([#2341](https://github.com/Viren070/AIOStreams/issues/2341)) ([9f9794a](https://github.com/Viren070/AIOStreams/commit/9f9794a4d9d78d93d15fc3673525c012dd083d33))


### Miscellaneous Chores

* update the server's aiostreams-engine to v1.4.0 ([f08205c](https://github.com/Viren070/AIOStreams/commit/f08205c688d6e63d6d14360360b7452464ea8bfc))

## [2.39.4](https://github.com/Viren070/AIOStreams/compare/v2.39.3...v2.39.4) (2026-12-28)


### Features

* **server:** answer Jellyfin's discovery broadcast on the local network ([f89554f](https://github.com/Viren070/AIOStreams/commit/f89554fb82edbfa663c9e293ec25349f468ad8bf))


### Bug Fixes

* **builtins/library:** list up to 25,000 entries from the AIOStreams service ([bcc3d5c](https://github.com/Viren070/AIOStreams/commit/bcc3d5c01f5b0af7483213fedeabc294859213ea))
* **core:** drop each stream that fails to parse ([c1c7448](https://github.com/Viren070/AIOStreams/commit/c1c7448bb71a0d5533765db03ca1e2da7f7ea8fd)), refs [#2326](https://github.com/Viren070/AIOStreams/issues/2326)
* **core:** turn off a service or proxy whose default this instance doesn't provide ([a867228](https://github.com/Viren070/AIOStreams/commit/a8672280c0ac79f3e922b03a2e2a6f5d285219bf)), refs [#2293](https://github.com/Viren070/AIOStreams/issues/2293)
* **dashboard:** accept .nzb and .torrent files of an opaque type ([#2007](https://github.com/Viren070/AIOStreams/issues/2007)) ([61e23cf](https://github.com/Viren070/AIOStreams/commit/61e23cf15004f6f2d5a26f1e1303c351ac1a8781))

## [2.39.3](https://github.com/Viren070/AIOStreams/compare/v2.39.2...v2.39.3) (2026-12-25)


### Features

* **apple:** add the iOS and Apple TV apps ([cb07369](https://github.com/Viren070/AIOStreams/commit/cb073699620707a14dab61aba90c9801f1a51c31))
* **presets:** add IlCorsaroViola ([#2101](https://github.com/Viren070/AIOStreams/issues/2101)) ([da43479](https://github.com/Viren070/AIOStreams/commit/da4347984501f7f32ce40e8e7ebaef008dcb1c54))
* **web:** add Khmer to the audio and subtitle languages ([#2259](https://github.com/Viren070/AIOStreams/issues/2259)) ([ba81255](https://github.com/Viren070/AIOStreams/commit/ba812554ae1d365823c42f5fef62094aeafe9f0f))


### Bug Fixes

* **core:** use the server's own value for encrypted credentials ([6bc5d19](https://github.com/Viren070/AIOStreams/commit/6bc5d19a7b797d85a53b63de7b6467998b850901))
* **deps:** bump ws and minimatch to patch security advisories ([#2230](https://github.com/Viren070/AIOStreams/issues/2230)) ([a12fd7a](https://github.com/Viren070/AIOStreams/commit/a12fd7a216ea6237dc55765e21cbe9f5de0759ca))
* **http:** update impersonate to v0.1.3 ([cf3a0f4](https://github.com/Viren070/AIOStreams/commit/cf3a0f4e125f1cf519f0e695b41dd7237256c858))
* **jellyfin:** judge a playback by the title's runtime when it measured far less ([c87f158](https://github.com/Viren070/AIOStreams/commit/c87f1586dc56e19bc39414e2270f9824aa0ae4b5))
* **jellyfin:** prefer the user's languages among flagged subtitles in Default mode ([041124b](https://github.com/Viren070/AIOStreams/commit/041124bd3385f2150e2f44ed21cd60dddd412d00))
* **jellyfin:** return a QueryResult from AdditionalParts and a ThemeMediaResult from theme routes ([#2229](https://github.com/Viren070/AIOStreams/issues/2229)) ([421df32](https://github.com/Viren070/AIOStreams/commit/421df32da1c7155a22576391fa314c938ec08727))
* **jellyfin:** send every episode of a show asked for without a Limit ([1a593f3](https://github.com/Viren070/AIOStreams/commit/1a593f3a2f7cf4989c4ba0cc70533fef8eab6432)), refs [#1905](https://github.com/Viren070/AIOStreams/issues/1905)
* **jellyfin:** serve profile avatars from /UserImage ([#2274](https://github.com/Viren070/AIOStreams/issues/2274)) ([7dc3708](https://github.com/Viren070/AIOStreams/commit/7dc37080bd6aa72587b2ba4538244df406fcba71))
* **media-info:** end ffprobe before the server when memory runs out ([c958c87](https://github.com/Viren070/AIOStreams/commit/c958c870f9b27acce88bef6ce7400c30e8634fa4))
* **parser:** show whole hours for stream ages under a day ([#2266](https://github.com/Viren070/AIOStreams/issues/2266)) ([3afcd3f](https://github.com/Viren070/AIOStreams/commit/3afcd3f92400a42ba6de7d3f44777eed8f62ad53))
* read only the server's own tags into the build metadata ([919e278](https://github.com/Viren070/AIOStreams/commit/919e278de9209f716b3f83eb4fda98931bdbe980)), refs [#2224](https://github.com/Viren070/AIOStreams/issues/2224)
* **web:** move side panels in by the safe area ([b59327c](https://github.com/Viren070/AIOStreams/commit/b59327c193e993a8f794bb2548abce448d15aad8))
* **web:** show a link's address and QR code on TVs without a browser ([ab1a30b](https://github.com/Viren070/AIOStreams/commit/ab1a30b747044b227c32c7b00025f64b7c1aa0dd))


### Performance Improvements

* **builtins:** drop unread live TV data from memory ([dd3e0af](https://github.com/Viren070/AIOStreams/commit/dd3e0af2b96ad8e4adc776f931f23d463ebf0d93))
* **builtins:** share a live TV store read between requests ([3f78e75](https://github.com/Viren070/AIOStreams/commit/3f78e75e3baeecfdca0d19d3a0de1b3274b199cc))
* **core:** compile stream expressions to cached functions ([753c46b](https://github.com/Viren070/AIOStreams/commit/753c46b43474971c03edc56765f3d34bed67a5a8))
* **core:** keep parsed file names ([dffbc89](https://github.com/Viren070/AIOStreams/commit/dffbc8914a6cfccbc581f16c1c05bbcfc7980ab2))
* **core:** look up catalog modifications in a map ([5d89f97](https://github.com/Viren070/AIOStreams/commit/5d89f979916963c95de21eca263f02849bbfbc62))
* **core:** lowercase expression filter values once per call ([2c3fb2a](https://github.com/Viren070/AIOStreams/commit/2c3fb2a0c3ae2627caf37ee483c7d840302bd6ec))
* **jellyfin:** read what is known of a view list with one getMany ([8919834](https://github.com/Viren070/AIOStreams/commit/891983445ab947866f385b8af784ea283543b0f4))
* share each event loop turn between long loops ([b985be0](https://github.com/Viren070/AIOStreams/commit/b985be0ab2157c64db3365c7e98ace2bab1b924c))
* share loaded configurations between requests ([6321bd8](https://github.com/Viren070/AIOStreams/commit/6321bd8389c36220ab2cd044741cc7e101ed5db9))
* **ui:** slide the tabs marker with element.animate ([598c0dd](https://github.com/Viren070/AIOStreams/commit/598c0dda193570e38ab8ed068d5fa56e9ac8e1a5))

## [2.39.2](https://github.com/Viren070/AIOStreams/compare/v2.39.1...v2.39.2) (2026-12-15)


### Features

* **formatter:** add stream.dvCompatibilityId and stream.dvLevel ([95adda4](https://github.com/Viren070/AIOStreams/commit/95adda419705ca17a0de4c35883a8e22b48471d6)), refs [#2112](https://github.com/Viren070/AIOStreams/issues/2112)


### Bug Fixes

* **builtins/xtream:** send the basic auth in the server's address ([6b0c3a2](https://github.com/Viren070/AIOStreams/commit/6b0c3a249dd54388af33cb4dd84d87a1a8a1716b)), refs [#2153](https://github.com/Viren070/AIOStreams/issues/2153)
* **core:** copy shared catalog items and metas before changing them ([1aa7f15](https://github.com/Viren070/AIOStreams/commit/1aa7f152de9c6fe513977e22532be00b6e3a15b7))
* **presets/dmmCast:** detect every DMM Cast provider ([#2086](https://github.com/Viren070/AIOStreams/issues/2086)) ([70fe060](https://github.com/Viren070/AIOStreams/commit/70fe060fa8fd84dda3947879b26f5303fef05244))
* **remuxdb:** send the Dolby Vision compatibility id and drop attachment lists ([#2173](https://github.com/Viren070/AIOStreams/issues/2173)) ([16eb1b3](https://github.com/Viren070/AIOStreams/commit/16eb1b308aaae543fbc83344afdb5bb9231047a8))


### Performance Improvements

* **http:** keep idle connections for 30 seconds ([b6cadc2](https://github.com/Viren070/AIOStreams/commit/b6cadc2e1f0e178a428dee557bba6352e81031a3))
* **media-info:** cache unpacked records by their packed bytes ([2d83979](https://github.com/Viren070/AIOStreams/commit/2d83979168501d7375cf637c7fac07f6e07b1511))
* **server:** compile zod schemas ([e009853](https://github.com/Viren070/AIOStreams/commit/e009853f320ccda29dbab3cf4693cde19e2cedf8))
* **wrapper:** skip the parsed meta schema when no video has streams ([82dc1d0](https://github.com/Viren070/AIOStreams/commit/82dc1d039363f46133327f431fc8a246f6e8ad05))

## [2.39.1](https://github.com/Viren070/AIOStreams/compare/v2.39.0...v2.39.1) (2026-12-12)


### Bug Fixes

* **builtins:** apply .torrent lookups to private trackers' results ([d21c964](https://github.com/Viren070/AIOStreams/commit/d21c964b448ab1624171988f478bea7c0799b7ed))
* **debrid:** keep qBittorrent's first and last pieces ahead of the played file ([41618b0](https://github.com/Viren070/AIOStreams/commit/41618b026ae5f73fcdba0001772fd8187b953e34)), closes [#2135](https://github.com/Viren070/AIOStreams/issues/2135)
* **usenet:** finish the import of a resolve that lost its failover race ([98e4313](https://github.com/Viren070/AIOStreams/commit/98e43133bdd64c6738ea808aee219d71e0fbb5f1))


### Performance Improvements

* update aiostreams-engine to v1.2.8 ([5c2b2ac](https://github.com/Viren070/AIOStreams/commit/5c2b2ac10d754ea0a6ee4a27db75485297a509d4))
* update aiostreams-engine to v1.2.9 ([3c17e08](https://github.com/Viren070/AIOStreams/commit/3c17e08fb8c8d28d17bb68ec544897b9c072c5e7))

## [2.39.0](https://github.com/Viren070/AIOStreams/compare/v2.38.1...v2.39.0) (2026-12-09)


### Features

* accept @&lt;profile&gt; in the variant selector ([8fb2ef4](https://github.com/Viren070/AIOStreams/commit/8fb2ef4ef75c218feb13f079d067940ef7dc1c07))
* add a hero band and backgroundVideo to collection pages ([ceb6086](https://github.com/Viren070/AIOStreams/commit/ceb6086bae71fc915159f7420a1f2e58064e96fc))
* add an addon background to the Stremio manifest ([7a03cac](https://github.com/Viren070/AIOStreams/commit/7a03cac00fea96aa0819073300b8e64fec245446))
* add settings for everyone and let the owner change other profiles' settings ([fac6866](https://github.com/Viren070/AIOStreams/commit/fac6866f4da1de825186fc255329c8a0d7a6e805))
* **builtins/nab:** cache empty search results briefly ([#1256](https://github.com/Viren070/AIOStreams/issues/1256)) ([7b36924](https://github.com/Viren070/AIOStreams/commit/7b369243befac4b2f7eaa69b388e0a29e744c084))
* **builtins/nab:** write URLs the way the preset's client does ([d4fe34e](https://github.com/Viren070/AIOStreams/commit/d4fe34e04b4db970fb22a65c6b71aae563574f85))
* **builtins/xtream:** add a tested endpoint option and test the Xtream login with it ([ea65dec](https://github.com/Viren070/AIOStreams/commit/ea65decdb6e9dfecbfd9bf7efd3b45ebe151869c))
* **builtins:** add .torrent lookup modes and upload .torrent files ([0d0fd38](https://github.com/Viren070/AIOStreams/commit/0d0fd38a1f4060e69869082c66a510c7b0be589b))
* **builtins:** add M3U addon ([#1955](https://github.com/Viren070/AIOStreams/issues/1955)) ([89f03f6](https://github.com/Viren070/AIOStreams/commit/89f03f6f1e6696dcee032e47c06ca5211249e776))
* **community:** add settings for the community site ([33a671b](https://github.com/Viren070/AIOStreams/commit/33a671b70e5c0d75f0ff1658b2b4db28dd922117))
* **community:** load the community trust list into the allowlist ([76f3a06](https://github.com/Viren070/AIOStreams/commit/76f3a060bf3639aa2012a0b076802e5048eeaa0a))
* **dashboard:** add the engine dashboard ([1e534b7](https://github.com/Viren070/AIOStreams/commit/1e534b73143d993d6fd8d4eeec5d2adc889f4280))
* **debrid:** add the qBittorrent service ([699b12d](https://github.com/Viren070/AIOStreams/commit/699b12dd2a0b146ba5a3e029f8096108b2d6415b)), closes [#1439](https://github.com/Viren070/AIOStreams/issues/1439) [#1957](https://github.com/Viren070/AIOStreams/issues/1957)
* **debrid:** add Use for toggles to services ([2c0018b](https://github.com/Viren070/AIOStreams/commit/2c0018b56e5b52d44a5a0d6d4cd23f40d5cf1bc9))
* **debrid:** rename the stremio_nntp service to nntp ([4249bee](https://github.com/Viren070/AIOStreams/commit/4249beeae5d03f37776a803e46b35f252647a4da))
* **engine:** add protected library entries ([dd3ec54](https://github.com/Viren070/AIOStreams/commit/dd3ec542346a744e8acce58654525ddd9dccbd9a)), closes [#1857](https://github.com/Viren070/AIOStreams/issues/1857)
* **engine:** remove library entries unused for their kind's retention ([271661c](https://github.com/Viren070/AIOStreams/commit/271661c48e167c4b6a4b72c8a5d89ec02c208868))
* **formatter:** add stream.failovers ([#1527](https://github.com/Viren070/AIOStreams/issues/1527)) ([362b51c](https://github.com/Viren070/AIOStreams/commit/362b51c1b5737cd43f88c09a605d86f18be036e3))
* **frontend:** add a regrouped configure layout ([708eb0d](https://github.com/Viren070/AIOStreams/commit/708eb0df9329cd1fff9d229c3882c1ab35ad257e))
* **frontend:** add a search button to the configure page's phone header ([caa20d5](https://github.com/Viren070/AIOStreams/commit/caa20d5f7d13764d69c682c0d3abba2202e0cef2))
* **frontend:** add community lists to regex and expression slots ([829290c](https://github.com/Viren070/AIOStreams/commit/829290c35a5cf69987e82956330fdf1f46d7e093))
* **frontend:** browse templates and formatters on the community site ([f315e47](https://github.com/Viren070/AIOStreams/commit/f315e47ab805676d4b3ca280d95e852384a39020))
* **frontend:** give the dashboard the configure page's layout ([a22e8e5](https://github.com/Viren070/AIOStreams/commit/a22e8e579364667ce0bbe8613d2ec6a3c7777a5e))
* **frontend:** link the trackers tab to the users tab when no user syncs ([1bad9f5](https://github.com/Viren070/AIOStreams/commit/1bad9f5ee5ca2648cc99b0ae1ca94569951a1616))
* **frontend:** list disabled services with their reason ([24ba709](https://github.com/Viren070/AIOStreams/commit/24ba709ef151aa5d5964dada58665c26bfc49f7c))
* **frontend:** move Browse addons into the My Addons card ([4cdd79f](https://github.com/Viren070/AIOStreams/commit/4cdd79fa5e8f4d295354dc32e8b7ac8e4de4f5b3))
* **frontend:** remove the classic configure layout ([eef79df](https://github.com/Viren070/AIOStreams/commit/eef79dffa1607dd87349f55adb00e9b8f5da2fd1))
* **frontend:** use BoxIcons in the configure page's sidebar and header ([3a75968](https://github.com/Viren070/AIOStreams/commit/3a7596889cf680cf5eeafd17a1d7aef38129be37))
* **http:** add a preset option to makeRequest ([4f41c0c](https://github.com/Viren070/AIOStreams/commit/4f41c0cc3e28f221493d310671a8726e3ef58265))
* **http:** add a vlc preset ([#1861](https://github.com/Viren070/AIOStreams/issues/1861)) ([57427ed](https://github.com/Viren070/AIOStreams/commit/57427ed6d6907a2922be8b15a04559194e9a7165))
* **http:** send preset requests through impersonate ([79ce7ea](https://github.com/Viren070/AIOStreams/commit/79ce7eaf17a7acf234a00834dbdef20cf4b73388))
* **jellyfin:** add a usenet field to versions and EnableUsenet to PlaybackInfo ([7fa12e1](https://github.com/Viren070/AIOStreams/commit/7fa12e106b3fd4d493f015a5332d3f1659566c4a))
* **jellyfin:** interleave, alternate or shuffle a collection's sources ([3602f0e](https://github.com/Viren070/AIOStreams/commit/3602f0ea670cf58c7e1d38d5182669b7f4c67977))
* **jellyfin:** offer torrent versions to clients that send EnableTorrents ([e059de2](https://github.com/Viren070/AIOStreams/commit/e059de2314bc51839c25b0538a09e6dabda3d182))
* **media-info:** add a community site target for probes ([3dfad21](https://github.com/Viren070/AIOStreams/commit/3dfad21866ed271a91e5befcb7a8bb141e33b765))
* **media-info:** add mediaInfoSource to the formatter and stream expressions ([#1539](https://github.com/Viren070/AIOStreams/issues/1539)) ([67ff2db](https://github.com/Viren070/AIOStreams/commit/67ff2db0c259d006eadb6683640e96b4bf751d86))
* **media-info:** check the lookup address's key filter before asking it ([68008f7](https://github.com/Viren070/AIOStreams/commit/68008f7102c4967ccea1802ce38e4f013123d47c))
* **media-info:** exchange packed releases with the community site ([98985a7](https://github.com/Viren070/AIOStreams/commit/98985a735024b3aa1729b091fd212505f0673286))
* **media-info:** expose audio track bitrate and sample rate ([#1952](https://github.com/Viren070/AIOStreams/issues/1952)) ([db1f43f](https://github.com/Viren070/AIOStreams/commit/db1f43f15e684248667e810a75629816ea823b67))
* **media-info:** expose the Dolby Vision profile ([087350a](https://github.com/Viren070/AIOStreams/commit/087350a9f4a19ceeaae17e99826e2631012417b2))
* **media-info:** probe TorBox torrents on play ([#2014](https://github.com/Viren070/AIOStreams/issues/2014)) ([f8313a4](https://github.com/Viren070/AIOStreams/commit/f8313a4d6fb02851aeaf08b3056f94bfb455a31c))
* **media-info:** probe torrents through the engine ([06b22c9](https://github.com/Viren070/AIOStreams/commit/06b22c98dcfcca371663a5e7f2d3811e3536d30a))
* **media-info:** read probe ranges from the engines at background priority ([8d0ec3e](https://github.com/Viren070/AIOStreams/commit/8d0ec3ef6f946184878a7038f8da7faf96ad5e46))
* **media-info:** replace instance serving with community site lookups ([20e65a9](https://github.com/Viren070/AIOStreams/commit/20e65a968f7b3124060c8082f343f9eb5b28e30b))
* **media-info:** send probes to the community site without storing them ([714cf91](https://github.com/Viren070/AIOStreams/commit/714cf916685732b1fabd711cd4d8f324662d5795))
* **newznab:** remove the Zyclops health proxy option ([#1836](https://github.com/Viren070/AIOStreams/issues/1836)) ([9bcec38](https://github.com/Viren070/AIOStreams/commit/9bcec3894bdfbb3a839d4fd6620d7ae99c520ded))
* **presets/anime-tosho-new:** add a search mode option ([#1842](https://github.com/Viren070/AIOStreams/issues/1842)) ([bbe64ab](https://github.com/Viren070/AIOStreams/commit/bbe64ab827d1e5ce70eed2baa483d22bd07c1ff8))
* **presets/easynews++:** add preferredLanguage field ([#1790](https://github.com/Viren070/AIOStreams/issues/1790)) ([561bc98](https://github.com/Viren070/AIOStreams/commit/561bc9891ca4ab5a25450a3d3af73506dfe336f8))
* **presets:** add a season/episode strategy to NZBHydra and Bitmagnet ([#1746](https://github.com/Viren070/AIOStreams/issues/1746)) ([539abbf](https://github.com/Viren070/AIOStreams/commit/539abbf4afa46f581bd9ce38bd6b11088b43ddfa))
* **presets:** add Cauldron ([#2013](https://github.com/Viren070/AIOStreams/issues/2013)) ([21f8730](https://github.com/Viren070/AIOStreams/commit/21f8730d5424c94358e7f883d15a8fe064aa8af7))
* **prowlarr,nzbhydra:** proxy NZBs through AIOStreams with proxyAuth ([#1516](https://github.com/Viren070/AIOStreams/issues/1516)) ([0cca8b8](https://github.com/Viren070/AIOStreams/commit/0cca8b88168b8076ac9222d09f3c230058f6c7e3))
* show a collection's sources as tabs or rows ([e65bf17](https://github.com/Viren070/AIOStreams/commit/e65bf17d399cd39f5acc2a4eddef664da512a2ba))
* **torrent:** add a qBittorrent-compatible API ([fef3a5c](https://github.com/Viren070/AIOStreams/commit/fef3a5ce923805c07412accb61ef4cc52aea15ce))
* **torrent:** add the aiostreams service's torrent half ([b795241](https://github.com/Viren070/AIOStreams/commit/b795241af5d391b48b9c892966ac71cc6d381881))
* **usenet:** stream releases with the engine program ([841f347](https://github.com/Viren070/AIOStreams/commit/841f3473b95d15576748cb024b14afff8ac13e60))
* **watch-state:** send dismissed when UserData clears a resume point ([6e8b77c](https://github.com/Viren070/AIOStreams/commit/6e8b77cf4a54b4949f9508806a6f7eea91ad3cb5))
* **web:** add CSS from the community site or an address ([1f3f7ae](https://github.com/Viren070/AIOStreams/commit/1f3f7aee0be568e59565c84cb7278158f4211727))
* **web:** make the card preview one switch that opens by keys and pops out by mouse ([8bb813a](https://github.com/Viren070/AIOStreams/commit/8bb813a0f6afef7eea513510c51386c1d6dea03e))
* **web:** stream usenet versions with the apps' engine ([0d99cf0](https://github.com/Viren070/AIOStreams/commit/0d99cf06981936a258e9fb0e27dda42febb137ce))


### Bug Fixes

* **api:** pass error messages to APIError as messages, not status codes ([#1643](https://github.com/Viren070/AIOStreams/issues/1643)) ([933ef62](https://github.com/Viren070/AIOStreams/commit/933ef62a2e2f286e84af3796fecea0e01edb9cab))
* **arr:** delete a dead release's file records by their ids ([d586804](https://github.com/Viren070/AIOStreams/commit/d5868040aabd40a315ff6549bb2c0727c6ffe45f)), closes [#2012](https://github.com/Viren070/AIOStreams/issues/2012)
* **arr:** link a download whose repair was queued before it was linked ([9ea0f61](https://github.com/Viren070/AIOStreams/commit/9ea0f61bfe685044cf0031b6feb18df315023c76))
* **builtins/prowlarr:** give usenet results a release key ([b940b72](https://github.com/Viren070/AIOStreams/commit/b940b729de687945e568ef3606a1b02b131a7f6c))
* **builtins/xtream:** answer Xtream provider failures with a 502 and their reason ([fc710dc](https://github.com/Viren070/AIOStreams/commit/fc710dc9314a87f81bf1937abfb3e9fef014a629))
* **builtins/xtream:** share stored values across replicas and cap search words ([#1830](https://github.com/Viren070/AIOStreams/issues/1830)) ([08e749a](https://github.com/Viren070/AIOStreams/commit/08e749a4eb6a57e507a00549dc5fcec56a87b107))
* **builtins:** key Prowlarr's usenet results by indexer and guid ([9914fb2](https://github.com/Viren070/AIOStreams/commit/9914fb22560b3b69fc8674cbd922c99a7c22e7dc))
* **config:** add the precache switches to the inherited misc fields ([96eb779](https://github.com/Viren070/AIOStreams/commit/96eb779a96af80a411d521a503510d8ea89bafe7))
* **config:** check MAX_GROUPS against the groupings ([0371b21](https://github.com/Viren070/AIOStreams/commit/0371b21b173fe7975b2ae2f90d1150697fa19457))
* **core:** keep unknown fields on manifest catalogs ([d64ec88](https://github.com/Viren070/AIOStreams/commit/d64ec88f90115b558339c6d050fea6282bc346cf)), closes [#1840](https://github.com/Viren070/AIOStreams/issues/1840)
* **core:** match discover links to addons by catalog and manifest path ([c736f8d](https://github.com/Viren070/AIOStreams/commit/c736f8d2c20e9b2e3ba9e5069f2c838b97753673))
* **core:** return one message for every decrypt failure ([#1453](https://github.com/Viren070/AIOStreams/issues/1453)) ([a22d127](https://github.com/Viren070/AIOStreams/commit/a22d127e00a0d39e03c8db4bc4a406c71ed2144a))
* **core:** send requests with undici's request() instead of fetch() ([ad4a63a](https://github.com/Viren070/AIOStreams/commit/ad4a63aa03aa6d8d307329e3d7a4b8847e7425ea)), closes [#1778](https://github.com/Viren070/AIOStreams/issues/1778)
* correct configure help text and the values shown for unset settings ([c028088](https://github.com/Viren070/AIOStreams/commit/c02808809c207f12951f0efb07bcdfcca7208063))
* **dashboard:** read settings before their transform ([953ce9b](https://github.com/Viren070/AIOStreams/commit/953ce9b9fe4ea205dc218b2d29a2abc13492970c))
* **dashboard:** set the library grid's columns from the page's width ([77232fd](https://github.com/Viren070/AIOStreams/commit/77232fdb2a83c649de7e8974445299c2a1517325))
* **dashboard:** shorten the NNTP provider help and fit providers on phones ([0c740cb](https://github.com/Viren070/AIOStreams/commit/0c740cb83b6205787821bcbe300133e65f1a0d88))
* **debrid:** preserve folder size for fallback service-wrapped streams ([#941](https://github.com/Viren070/AIOStreams/issues/941)) ([d38cdbb](https://github.com/Viren070/AIOStreams/commit/d38cdbbae90be6f0dc0a7e55ab7ed53aa80a3953))
* **deduplicator:** keep results whose type has no duplicate mode ([8d7af1c](https://github.com/Viren070/AIOStreams/commit/8d7af1ccb6c429a4ca66812c7539e5ed8f44a90d))
* **deduplicator:** treat Per Service for P2P results as Single Result ([3b45766](https://github.com/Viren070/AIOStreams/commit/3b45766373a53065f446f9108acd1465106834c9))
* **failover:** move on from a file blocked for legal reasons ([b6ce8c3](https://github.com/Viren070/AIOStreams/commit/b6ce8c31957990df1a43b3295bcdb805acb06bd9))
* **filters:** test excluded and included seeder and age ranges as one range ([0161333](https://github.com/Viren070/AIOStreams/commit/01613334e86899de2742556d9cd837c96a973770))
* **frontend:** add scroll targets for settings search ([8170d92](https://github.com/Viren070/AIOStreams/commit/8170d927d34272766bcb8c32c596f543cf502697))
* **frontend:** pin the command palette near the top, cap its list's height and animate it ([1e3437d](https://github.com/Viren070/AIOStreams/commit/1e3437d9665e6f1fe0e5e1b889d11904272b0cfc))
* **frontend:** put the phone page list left of Home ([42a94e8](https://github.com/Viren070/AIOStreams/commit/42a94e8dda5a172a9c293eb925aac02d9719f0fe))
* **frontend:** show Stats to remembered sign-ins ([04da72b](https://github.com/Viren070/AIOStreams/commit/04da72b99577b73427c93893b84eed864a414b82))
* **http:** compare origins when attaching the internal secret ([#1452](https://github.com/Viren070/AIOStreams/issues/1452)) ([bd863b5](https://github.com/Viren070/AIOStreams/commit/bd863b53eb5e3e69e2ad95f2ac74b15dd0602bff))
* **http:** update impersonate to v0.1.1 ([b539f24](https://github.com/Viren070/AIOStreams/commit/b539f24d2f4d7b141979291a5bf8a5886cbeaa03))
* **http:** update impersonate to v0.1.2 ([285597e](https://github.com/Viren070/AIOStreams/commit/285597ed734ace0459db966a645c08ab35402fc8))
* **jellyfin:** drop removed addons from users' tracker picks ([7f44816](https://github.com/Viren070/AIOStreams/commit/7f44816f1f2823087fe6b9347d7f40e8e7351ee7))
* **jellyfin:** keep proxied sources' ids stable across lookups ([#2082](https://github.com/Viren070/AIOStreams/issues/2082)) ([e36aced](https://github.com/Viren070/AIOStreams/commit/e36acedba32b024f9e2125ebedbbcac8901bed03))
* **logging:** redact torrent_pass and authkey in URLs ([7ea23de](https://github.com/Viren070/AIOStreams/commit/7ea23de50d65befef141ed40a1e4d5ae152ed4a3))
* **media-info:** count a release's files across sources and match movies by size ([fef5539](https://github.com/Viren070/AIOStreams/commit/fef553944023542f08ac0dc18f4774543e7cf19d)), closes [#1570](https://github.com/Viren070/AIOStreams/issues/1570)
* **media-info:** give Prowlarr download links no nu1 key ([9342a5f](https://github.com/Viren070/AIOStreams/commit/9342a5fe83cc3f003abcc366a8188b5a1acaf414))
* **media-info:** key stremthru reports by file name ([#2069](https://github.com/Viren070/AIOStreams/issues/2069)) ([dd64997](https://github.com/Viren070/AIOStreams/commit/dd64997543e71897ce1a8eeb6bf99440342df49c))
* **media-info:** queue a library entry's probes as earlier ones end ([abd3033](https://github.com/Viren070/AIOStreams/commit/abd303300c7fc5ee50cc3a175e92d31baa8f7802))
* **media-info:** stop HTTP probes failing as error-video redirects ([#2015](https://github.com/Viren070/AIOStreams/issues/2015)) ([cdaadd1](https://github.com/Viren070/AIOStreams/commit/cdaadd1d7922ff89b070cd15e819a30ac53f9ee2))
* **newznab:** include every advertised TV and movie group in Prowlarr queries ([#1986](https://github.com/Viren070/AIOStreams/issues/1986)) ([87d298e](https://github.com/Viren070/AIOStreams/commit/87d298e27afe829d1f86e8b03397eaa0e595642d))
* **parser:** treat slashes and other separators as spaces in cleanTitle ([#1849](https://github.com/Viren070/AIOStreams/issues/1849)) ([f59763a](https://github.com/Viren070/AIOStreams/commit/f59763a0eb0fd22fe5f6d40fb273857304586bd1))
* **presets/jackett:** note the all indexer's limits ([#1781](https://github.com/Viren070/AIOStreams/issues/1781)) ([47a42d6](https://github.com/Viren070/AIOStreams/commit/47a42d621d7a6fe77a2fc8bbd65df4968f0279fc))
* **presets/streamnzb:** read the parsedMediaInfo block ([#1309](https://github.com/Viren070/AIOStreams/issues/1309)) ([c5c8d27](https://github.com/Viren070/AIOStreams/commit/c5c8d27b73d5a39e11a5ecba096c9a709fafc0b3))
* **presets/yastream:** parse yastream's HLS streams as http rather than live ([4778b53](https://github.com/Viren070/AIOStreams/commit/4778b5319efcabd5d8737277b62d39f904e79f06)), closes [#1825](https://github.com/Viren070/AIOStreams/issues/1825)
* **proxy:** stop forwarding host, cookie and referer headers upstream ([#2079](https://github.com/Viren070/AIOStreams/issues/2079)) ([78d0aaa](https://github.com/Viren070/AIOStreams/commit/78d0aaadda1e99f10e1488a3d15aa9bde4042afc))
* **seadex:** update default seadex URL ([a0d6af4](https://github.com/Viren070/AIOStreams/commit/a0d6af48eef29beca9fda5fdde8edb86f66d8587))
* **server:** answer calendar-videos catalog requests with metasDetailed ([#2087](https://github.com/Viren070/AIOStreams/issues/2087)) ([6a83316](https://github.com/Viren070/AIOStreams/commit/6a83316b1b0c3202b026407f7ef45c7629e41699))
* **server:** verify the password before ending every config session ([e146a83](https://github.com/Viren070/AIOStreams/commit/e146a8338630091f7d1d2ab8baf507911423169b))
* **sorter:** sort by preferred audio channels ([4c14faf](https://github.com/Viren070/AIOStreams/commit/4c14fafd5791c2349a8b35173782e1c90e447392))
* **tsukihime:** skip results without an info hash ([#1953](https://github.com/Viren070/AIOStreams/issues/1953)) ([3f5ae6a](https://github.com/Viren070/AIOStreams/commit/3f5ae6a677a640a514f48cbcd2e6dd7ad5e71985))
* **ui:** pass the Combobox's className to its trigger ([6c1a789](https://github.com/Viren070/AIOStreams/commit/6c1a78967098469dcd9fd51543a6b78bf56c3727))
* **ui:** scroll carousels with sideways wheel gestures in place of the wheel drag plugin ([dba34a5](https://github.com/Viren070/AIOStreams/commit/dba34a50c2e00638871a8658a819fc0c657ab8ce))
* **ui:** stop sideways wheel scrolling from flickering carousels ([20999af](https://github.com/Viren070/AIOStreams/commit/20999afa988c52455f5deb0a9da183a505fc37b5))
* **ui:** write a duration in weeks only when it is whole weeks ([56a9fd2](https://github.com/Viren070/AIOStreams/commit/56a9fd276c50cf4068975a48d789bd79969a5d0c))
* **usenet:** add the release from the resolve's NZB when the engine lacks it ([6f4c97a](https://github.com/Viren070/AIOStreams/commit/6f4c97a9c89f3ce4673ef596e33860ee5368da65)), closes [#2094](https://github.com/Viren070/AIOStreams/issues/2094)
* **usenet:** check a link's post before grabbing its nzb again ([9098dc9](https://github.com/Viren070/AIOStreams/commit/9098dc9c9c0e085746606f038052e9a7c9422238))
* **usenet:** keep RAR volumes whose first article is missing in their set ([4a6a6a0](https://github.com/Viren070/AIOStreams/commit/4a6a6a04d2ffbd5d086b25c1cd637298cf97118a))
* **usenet:** mark a release failed on an import error only for a malformed NZB ([fb49cbf](https://github.com/Viren070/AIOStreams/commit/fb49cbf7a4833531df6b1bdfac055bdf64ad61fa))
* **usenet:** update the engine to v1.2.1 ([f88e97a](https://github.com/Viren070/AIOStreams/commit/f88e97a0beb6f35b94a326be4d75e5bb767e7291))
* **web:** ring a TV list's whole filter row ([56c761f](https://github.com/Viren070/AIOStreams/commit/56c761f3c9a6a4a94b94635bd9b1b2364c110c55))


### Performance Improvements

* **frontend:** add the rest of the catalog list once the page has animated in ([2b4e219](https://github.com/Viren070/AIOStreams/commit/2b4e219de992acc109fd94f5b7b0bd91a6859ce1))
* **media-info:** check the community filter without BigInt ([7d12bbf](https://github.com/Viren070/AIOStreams/commit/7d12bbf2349ebd57f0fdccd3fe54aa6d9215fa10))
* **media-info:** read streams and frames in one ffprobe run ([61606ac](https://github.com/Viren070/AIOStreams/commit/61606ac5fa247dd9f5261263ec325ab8bf1ae682))
* **ui:** render Select content only while it is open ([6fc5c2f](https://github.com/Viren070/AIOStreams/commit/6fc5c2f1941834ae3fd2aed1542c5f80c9210794))
* **ui:** replace Radix's switch with a plain button ([d0dd432](https://github.com/Viren070/AIOStreams/commit/d0dd43226c7d80d92aadafca40caee66d2778955))
* **web:** mount the settings panels once and memoise the tabs ([b284aa1](https://github.com/Viren070/AIOStreams/commit/b284aa19211f9c980762febb4f026998fd3eb7fd))

## [2.38.1](https://github.com/Viren070/AIOStreams/compare/v2.38.0...v2.38.1) (2026-11-14)


### Bug Fixes

* **watch-state:** keep one row per item in pulled watch state ([74eb37d](https://github.com/Viren070/AIOStreams/commit/74eb37d8a563b6a32b1c43940c7663b26fd5e0cd))

## [2.38.0](https://github.com/Viren070/AIOStreams/compare/v2.37.0...v2.38.0) (2026-11-14)


### Features

* **core:** add a background lane and an abort signal to catalog walks ([71603f4](https://github.com/Viren070/AIOStreams/commit/71603f4dc8b1940ba1bb31094fd212622931ef5a))
* **core:** add an Xtream builtin ([283dc42](https://github.com/Viren070/AIOStreams/commit/283dc4271d696af893742c1c5907b8d5f03e6be6))
* **core:** build Live TV channels and programmes from live catalogs ([ee60ccd](https://github.com/Viren070/AIOStreams/commit/ee60ccdb0c87b6d0d6b6bfb8a6152f0d4673fa87))
* **core:** combine back-to-back variant selectors ([d69009a](https://github.com/Viren070/AIOStreams/commit/d69009a2d87f9b413695387b02b5bc00ff2d2df6))
* **core:** keep the programmes of guide catalogs ([99ae11d](https://github.com/Viren070/AIOStreams/commit/99ae11d18a96f064c60919fa5d8fd32d57cb5ea3))
* **core:** look up a film's anime ids from the anime database ([4ac9da6](https://github.com/Viren070/AIOStreams/commit/4ac9da66518f697ab505543ba2d8177e540bdca6))
* **core:** mark the Live TV view as grouping channels by its genres ([d01f75c](https://github.com/Viren070/AIOStreams/commit/d01f75cf7624ba7f1adbea67e4a7b23e2e51b953))
* **core:** play programmes from their channel's archive ([652f5a4](https://github.com/Viren070/AIOStreams/commit/652f5a462bb12033ed297533dc7f08f6de305935))
* **core:** read Live TV guides by channel id ([07a8812](https://github.com/Viren070/AIOStreams/commit/07a8812a167980c3b64e294e89207004c512478f))
* **core:** read the guide's catch-up range from addon manifests ([a2b21ab](https://github.com/Viren070/AIOStreams/commit/a2b21ab727a1f77e591081e1de5c7bf931ff3257))
* **core:** replace variant length and instruction limits with a work budget ([865ee09](https://github.com/Viren070/AIOStreams/commit/865ee091108bc95a1d47cea223488bd9bd240883))
* **core:** search channels by name or number ([7251b10](https://github.com/Viren070/AIOStreams/commit/7251b10aa58dae29e320b6c390e9eaf97d7ed003))
* **core:** size memory caches in bytes ([eb07f6c](https://github.com/Viren070/AIOStreams/commit/eb07f6ce58b8e9e0b954ccdb8287322c58bfc713))
* **frontend:** add who gets this to addons and catalogs ([80ea872](https://github.com/Viren070/AIOStreams/commit/80ea8721b74b9495c97b33f66e197e263f05f3f2))
* **frontend:** show the app's version limit ([4a95bc7](https://github.com/Viren070/AIOStreams/commit/4a95bc78cf4bf2de38e7b7fd087b58320e842038))
* **jellyfin:** add a release key to versions ([9159392](https://github.com/Viren070/AIOStreams/commit/9159392634b69071ec3b9ad5e6c6c55a8a6898b9))
* **jellyfin:** add AllVersions to list versions past the version limit ([ccc0abb](https://github.com/Viren070/AIOStreams/commit/ccc0abb98b3f623e94afbbe960fa0c604287cb6a))
* **jellyfin:** add anime ids to films fetched on their own ([de255a2](https://github.com/Viren070/AIOStreams/commit/de255a23262b009cc4cfc4c66c73b16efe4adefe))
* **jellyfin:** add MediaSourceFields to PlaybackInfo ([4c114c7](https://github.com/Viren070/AIOStreams/commit/4c114c731547c883ec9b8b5c51d34499e314c8f3))
* **jellyfin:** default Mark unaired episodes to off ([62dd084](https://github.com/Viren070/AIOStreams/commit/62dd0842750b384880584eeff658bfa1f4e2ced6))
* **jellyfin:** find channels in an item search ([f61e4d3](https://github.com/Viren070/AIOStreams/commit/f61e4d349b796cb85553c750a233ca05beb171d5))
* **jellyfin:** mark the Live TV view when one of its catalogs is a guide ([49ac2b0](https://github.com/Viren070/AIOStreams/commit/49ac2b0b0370be4457ebe6ed9baf85fe1ebfb7a7))
* **jellyfin:** play programmes from their start ([4c114ed](https://github.com/Viren070/AIOStreams/commit/4c114edd437ed689d648b82ab2a3416b268ad88c))
* **jellyfin:** read RunTimeTicks from playback reports and UserData ([0ed472a](https://github.com/Viren070/AIOStreams/commit/0ed472ae6635c9dc3081a364584161ed3bbc543e))
* **jellyfin:** serve Live TV ([45ac597](https://github.com/Viren070/AIOStreams/commit/45ac597fd902972a32dc0d52d4a84e9c02e63bc2))
* **jellyfin:** skip the subtitle lookup when PlaybackInfo sends SkipSubtitles ([5d5f3f0](https://github.com/Viren070/AIOStreams/commit/5d5f3f0a8d7edc324d75515c3ce6847378b2435b))
* **jellyfin:** sort Next Up by the later of the last watch and the next episode's airing ([38d97d3](https://github.com/Viren070/AIOStreams/commit/38d97d300181348e2b09947c3cf7de9585c1b9f1))
* **jellyfin:** stop catalog and collection walks when the client leaves ([26f6f24](https://github.com/Viren070/AIOStreams/commit/26f6f24c64432e83a80a5a70bce3c016946a3d4e))
* **posters:** add custom poster URL service ([#1739](https://github.com/Viren070/AIOStreams/issues/1739)) ([dd620f5](https://github.com/Viren070/AIOStreams/commit/dd620f5cdbbc1d85cf4d7b5bfa734d1250c8570a))
* **presets/newznab:** add SearchNZB indexer ([#1701](https://github.com/Viren070/AIOStreams/issues/1701)) ([07b9861](https://github.com/Viren070/AIOStreams/commit/07b9861ac6baff4a0e31ba07e7e86f8032b127b5))
* **presets:** add cinemeta preset ([#1740](https://github.com/Viren070/AIOStreams/issues/1740)) ([4c806af](https://github.com/Viren070/AIOStreams/commit/4c806af2775ca85414e7bf73dbf4ed28d28afc17))
* **server:** declare the addons' catch-up days in the manifest ([5d793a5](https://github.com/Viren070/AIOStreams/commit/5d793a562f00fdd855af8f4f66b505bcbf0d2992))
* **server:** mark and explain a title no addon has details for ([a34df0c](https://github.com/Viren070/AIOStreams/commit/a34df0c06bff6e8fbafae23cafd581a435b6ed47))
* **server:** mount the Xtream builtin ([43364cd](https://github.com/Viren070/AIOStreams/commit/43364cd4359f9085e43c5c544f439b77a0ff0a66))
* **server:** pass guide catalogs on to Stremio ([cfc9236](https://github.com/Viren070/AIOStreams/commit/cfc92363b84300c6a6e1ea8337df2b7eb64e7d05))
* **server:** send the variant work budget in status ([e5cdb0a](https://github.com/Viren070/AIOStreams/commit/e5cdb0a370338ffb45c299962d5e785d37b1d367))
* **server:** send X-Robots-Tag noindex unless ALLOW_SEARCH_INDEXING is on ([eb0dd32](https://github.com/Viren070/AIOStreams/commit/eb0dd3249f33391fc5981b281c6fe83da923cbf0))
* **server:** sort watch-state lists by the request's SortBy ([aa0be05](https://github.com/Viren070/AIOStreams/commit/aa0be05628a049ce50db0b899430da511614773d))
* **ui:** give confirmation dialogs a name and a focus return ([28939e3](https://github.com/Viren070/AIOStreams/commit/28939e3f3864ea35934bf560b6e767ffaac76993))
* **ui:** open a combobox's list with the keys on its filter ([ecadc4d](https://github.com/Viren070/AIOStreams/commit/ecadc4dd6e037c53b75aad016776efd97a96677c))
* **ui:** take a colour typed without its # ([f728833](https://github.com/Viren070/AIOStreams/commit/f728833661204979fb4c9c131a4fc219096cbeb1))
* **variants:** add a move instruction ([676e642](https://github.com/Viren070/AIOStreams/commit/676e6429309e3a61f5105467aad5d39296612d85))
* **watch-state:** default the minimum resume percentage to 0 ([c723b85](https://github.com/Viren070/AIOStreams/commit/c723b85d2f21fd3ebcb73c29f123dcf4feaa392c))
* **web:** add a background taken from the title's artwork ([cd0784d](https://github.com/Viren070/AIOStreams/commit/cd0784d9a1699c441e346fb4f2af2230d205ed1d))
* **web:** add a launch splash to the standalone build ([f2da9cf](https://github.com/Viren070/AIOStreams/commit/f2da9cf639307a3b52394aabe273688d82c68589))
* **web:** add a live mode to the player ([57924ae](https://github.com/Viren070/AIOStreams/commit/57924aeae487244ccb7edcab2c818a655faa2cd6))
* **web:** add a Live TV page ([2627720](https://github.com/Viren070/AIOStreams/commit/26277205365ded38d686f1d0f50c77932d39f98b))
* **web:** add a mini player that plays on over the pages ([087fc48](https://github.com/Viren070/AIOStreams/commit/087fc4883f108ae12286daa1a7c90ad5aba9de56))
* **web:** add a picture-in-picture button and an HDR output setting ([45ebf3e](https://github.com/Viren070/AIOStreams/commit/45ebf3e8ef701ad6b364cfaf5de8df47e545d6ad))
* **web:** add a programme guide to Live TV ([96cb7f5](https://github.com/Viren070/AIOStreams/commit/96cb7f5d2b1b128293bf24025795dad17ff46aa0))
* **web:** add a setting for how long the hero stays on each title ([bbf8b5c](https://github.com/Viren070/AIOStreams/commit/bbf8b5cc90d93502b4b300b670e276a86e5152df))
* **web:** add a setting to blur episodes not started ([688bb80](https://github.com/Viren070/AIOStreams/commit/688bb80c2588954fdff4eb2876fd61dcfb419fad))
* **web:** add a start page setting ([008eae2](https://github.com/Viren070/AIOStreams/commit/008eae29a51009af72fbb5e9452eb2de9eaf6150))
* **web:** add a time format setting ([58b9dd8](https://github.com/Viren070/AIOStreams/commit/58b9dd89e71d39464225ffc9b47970de934e6455))
* **web:** add anime upscaling and mpv shaders to the Android app ([3c00dac](https://github.com/Viren070/AIOStreams/commit/3c00dac5553628f575adb5e67aed847701ce5499))
* **web:** add sorts and more filters to libraries and favourites ([f4908e4](https://github.com/Viren070/AIOStreams/commit/f4908e4aab374398eb1da8cbec3807538c52b0b7))
* **web:** add the desktop app's picture-in-picture overlay ([f5aa125](https://github.com/Viren070/AIOStreams/commit/f5aa125a3b260eeb9f60e0ec2b68d238b7c24f2f))
* **web:** add WebGPU-Player as a browser engine ([c527e8d](https://github.com/Viren070/AIOStreams/commit/c527e8d4ab027b67d01b2990d8089c5ab09baa07))
* **web:** approve another device's Quick Connect code from Account settings ([f8fc954](https://github.com/Viren070/AIOStreams/commit/f8fc954166a9e5aaef7b44cb67ea37a58b63d580))
* **web:** ask for a metadata addon on a title without details ([d042e8a](https://github.com/Viren070/AIOStreams/commit/d042e8a1151191024c0a977f07be6801904fdbba))
* **web:** ask version lists for only the fields they read ([e08b1b8](https://github.com/Viren070/AIOStreams/commit/e08b1b8f9f60fe050fbe079b47795bb4d5f85ce7))
* **web:** bend the liquid glass bar's backdrop toward its middle like a lens ([f665a2b](https://github.com/Viren070/AIOStreams/commit/f665a2b791d61044d22692a251754a3c2f5d53ba))
* **web:** bigger icons in the bottom bar without names ([95d151a](https://github.com/Viren070/AIOStreams/commit/95d151a322add2f4392795832ed309209a15ccad))
* **web:** bind the channel keys to next and previous chapter ([9b22d92](https://github.com/Viren070/AIOStreams/commit/9b22d92fd0f3b6af53ed75ece70bd49b94472db7))
* **web:** centre the hero and item heading on phones ([11020b4](https://github.com/Viren070/AIOStreams/commit/11020b456fda1df01bd7982c23df915e0c9feaa1))
* **web:** draw liquid glass as a lens around its middle line, with a lit rim ([ccfc496](https://github.com/Viren070/AIOStreams/commit/ccfc49670d47a5d2e3edf6394fdf2704df0680a8))
* **web:** fade what's over the art as a phone scrolls ([8bca50b](https://github.com/Viren070/AIOStreams/commit/8bca50b9e91014d2707c121dfc68d30b0f7e8c8a))
* **web:** fill the phone's title row in a set order, and keep tablets on the inline row ([5a4c9da](https://github.com/Viren070/AIOStreams/commit/5a4c9dafc87da8ed81e515d71296ecda862976f2))
* **web:** find channels in search ([f38beb6](https://github.com/Viren070/AIOStreams/commit/f38beb6c15e4719fb8a3c66f9e364bbcc3464530))
* **web:** follow the user's download and preference permissions ([44cbf78](https://github.com/Viren070/AIOStreams/commit/44cbf7893389bc3495740206e421e937e8596bb9))
* **web:** give shows Play and More info in the rotating hero ([bb5e92a](https://github.com/Viren070/AIOStreams/commit/bb5e92a6b5ea88c4fe272bcdbbcb1965494af705))
* **web:** give the page players the file's subtitle index and lines ([1e722d4](https://github.com/Viren070/AIOStreams/commit/1e722d48343a370a1cb00583ca4fd4b392530ba1))
* **web:** go to a channel by its number on Live TV ([4b27821](https://github.com/Viren070/AIOStreams/commit/4b27821d8ac27543bc4a5cd10eaa314b145417b4))
* **web:** hide the mini player's video while it loads or stalls ([ceedd28](https://github.com/Viren070/AIOStreams/commit/ceedd28f80af1c4ba174e0bf321815c833dcb940))
* **web:** list channels on Home and in Favourites ([63814d6](https://github.com/Viren070/AIOStreams/commit/63814d614191e69c262d47a6afa98c3d71dffa26))
* **web:** list every page in the bottom bar and its menu ([2c77b3e](https://github.com/Viren070/AIOStreams/commit/2c77b3e44e6f4968aa2f36ba1dcd4df104c5f503))
* **web:** list WebGPU-Player and the decoders it ships on the licences page ([675b9a3](https://github.com/Viren070/AIOStreams/commit/675b9a3730a07f3fa1fba6ea0f251eb15c6e19d9))
* **web:** log live recovery's reopens, give-ups and version switches to the app ([e1249ac](https://github.com/Viren070/AIOStreams/commit/e1249ac3bdc0f501ced321827a5b680dbdb2bec3))
* **web:** make WebGPU the browsers' default engine and first choice ([26b7d92](https://github.com/Viren070/AIOStreams/commit/26b7d92eb7715e91b470277c1729552dcffb72e7))
* **web:** mark the open season with a sliding bar ([40fcd06](https://github.com/Viren070/AIOStreams/commit/40fcd06fab224c41a4c1806e54092764e78361e2))
* **web:** mark unaired episodes the server still lets play, and ask before playing one ([3acdd4d](https://github.com/Viren070/AIOStreams/commit/3acdd4da8bc3b4366c0fc84ec153099c0c9ececc))
* **web:** move the page with Android's back swipe ([004e1bd](https://github.com/Viren070/AIOStreams/commit/004e1bd099866e239e80d2c2759e76f4c85fe2f7))
* **web:** move the player into a Document Picture-in-Picture window ([afd7466](https://github.com/Viren070/AIOStreams/commit/afd7466fc4b8d09938ed9a10552484675737b5a5))
* **web:** offer anime upscaling in the desktop app ([4b23594](https://github.com/Viren070/AIOStreams/commit/4b2359434baf9fef9c1726a0c73b7ccf1c1725ff))
* **web:** offer many Live TV groups in a searchable picker ([534bd8c](https://github.com/Viren070/AIOStreams/commit/534bd8c7ca6aea6c4409f5fe761b59ee481a2bbe))
* **web:** offer the in progress, watched and favourite filters on stock servers only ([972244f](https://github.com/Viren070/AIOStreams/commit/972244f74077a33d8e5b3a87ad82116e424e4a72))
* **web:** open titles in a view transition on touch devices ([0edabee](https://github.com/Viren070/AIOStreams/commit/0edabee98848a31e9c0fd1eb665ac6f49a5b5db1))
* **web:** pick a tab on a press, waiting only out a held key ([aee1023](https://github.com/Viren070/AIOStreams/commit/aee1023c6ed793fefeee63a78d098bcfe9db1973))
* **web:** pick the group picker's last group again when the keys come back to it ([2f4564f](https://github.com/Viren070/AIOStreams/commit/2f4564f505c694055a75750d75b697538ffbac5d))
* **web:** play a server's transcode where the player can't take a version ([80a74ad](https://github.com/Viren070/AIOStreams/commit/80a74ad97aca917f4bb3013ab85b1f1b0bb0fad0))
* **web:** play a title's only version without listing it ([0e1f8df](https://github.com/Viren070/AIOStreams/commit/0e1f8df5e225b036d99e4c90ce331b4ebfbf88dc))
* **web:** play any HLS link through hls.js where the browser has no HLS ([a0fdee8](https://github.com/Viren070/AIOStreams/commit/a0fdee8306827c3bce96d81cbfd6adceeb824167))
* **web:** play earlier programmes from the guide ([44f44f5](https://github.com/Viren070/AIOStreams/commit/44f44f5424b492c4762c5e65858c717f19092dfb))
* **web:** play or pause with Select while the player's controls are hidden ([cfe54b8](https://github.com/Viren070/AIOStreams/commit/cfe54b81859389f6b74e90ac56c65a5df80ee5af))
* **web:** play trailers by themselves in cards, the hero and title pages ([0a72f90](https://github.com/Viren070/AIOStreams/commit/0a72f90d3be8d07a98eeb1768f92a4268e4d135c))
* **web:** put a server subtitle's title on a line of its own ([e2d778b](https://github.com/Viren070/AIOStreams/commit/e2d778bea9b2ba3335bf84de2e84b6f471d51dbe))
* **web:** put a title's actions in a labelled row and a More sheet on touch screens ([d70929b](https://github.com/Viren070/AIOStreams/commit/d70929b8141c43552c92edca5532084efdd0e781))
* **web:** put card grids under the preview host ([fd0c5ca](https://github.com/Viren070/AIOStreams/commit/fd0c5cabb14ef4236af80fc6656cb704b09e8558))
* **web:** put the window buttons in the player's top bar ([790f107](https://github.com/Viren070/AIOStreams/commit/790f107bee188eefcc7a394b19e0f70ecdf5d512))
* **web:** read a Matroska file's own subtitles and draw ASS and PGS ([d0832e1](https://github.com/Viren070/AIOStreams/commit/d0832e18a3754dcd93c6743e977bc042f8611f19))
* **web:** read files past CORS through the webOS service ([4f83513](https://github.com/Viren070/AIOStreams/commit/4f835133c22bc0baaf380f861b584ce1668ef689))
* **web:** remember a version's release and stand in for it when gone ([a93a834](https://github.com/Viren070/AIOStreams/commit/a93a8344bb9a60257fa357c9a1c480ccb9663be8))
* **web:** remind of later programmes ([3fdc386](https://github.com/Viren070/AIOStreams/commit/3fdc386cd6e93e21145342bff467e48a66dd3907))
* **web:** reopen Live TV on the channel it was left on ([db8b035](https://github.com/Viren070/AIOStreams/commit/db8b0358565b2608e15ec7935f50ab6c0fd1cd3c))
* **web:** resolve YouTube trailers on LG and Samsung TVs ([ef9696f](https://github.com/Viren070/AIOStreams/commit/ef9696f442525a7fc7aa352e26b02d0a19c93ed4))
* **web:** run anime upscaling and the user's shaders in the WebGPU engine ([ac71454](https://github.com/Viren070/AIOStreams/commit/ac71454c8bac5c192f7af59f8f0c6c2d5d2ac02e))
* **web:** scroll a title's backdrop and the rotating hero at half speed ([609cdfa](https://github.com/Viren070/AIOStreams/commit/609cdfa5d06c9c9cc931c8a51a2c0e01bb23f23b))
* **web:** search collections and episodes on servers without extensions ([951cb0f](https://github.com/Viren070/AIOStreams/commit/951cb0f12b177f6d37a5babc2e196c9bf6be873e))
* **web:** send AllVersions with PlaybackInfo ([21be777](https://github.com/Viren070/AIOStreams/commit/21be777a578c864c0f9aa9d4c3cee9d368069ab0))
* **web:** send daily and monthly usage counts to Aptabase ([ff660c6](https://github.com/Viren070/AIOStreams/commit/ff660c66f158765a03bda50486628e2e1077409e))
* **web:** send SkipSubtitles on version list requests ([a51d1d2](https://github.com/Viren070/AIOStreams/commit/a51d1d287bd86bec320b9b5a0935ace148869d9b))
* **web:** send the player's duration as RunTimeTicks in playback reports ([039640a](https://github.com/Viren070/AIOStreams/commit/039640a709e2080684b0b87b40b7103ce1e7a7bf))
* **web:** ship a web app manifest in the standalone build served on the web ([ba790d5](https://github.com/Viren070/AIOStreams/commit/ba790d56715cda57dacd42cd7df1fa03206bd696))
* **web:** show episodes title first, with their air date and a menu button ([dc7f8b0](https://github.com/Viren070/AIOStreams/commit/dc7f8b0fb935df8f5e3d95239699409185941e60))
* **web:** show Live TV's guide only when its channels have programmes ([c7d51af](https://github.com/Viren070/AIOStreams/commit/c7d51af19b741ef0943d1ef4dcabdcfa2ac58964))
* **web:** show the player's chapters in a sheet with pictures ([3a7d2f2](https://github.com/Viren070/AIOStreams/commit/3a7d2f2ef017ddaf5b01dc116396d83588f8c312))
* **web:** show the time in the player's top bar ([d98ca36](https://github.com/Viren070/AIOStreams/commit/d98ca3676f19ac7bd49ed2507d663cda58284e82))
* **web:** slide the bottom bar away while scrolling down ([8f891da](https://github.com/Viren070/AIOStreams/commit/8f891dade0a59c4e2f9ec06d9b5951546f7d9735))
* **web:** sort Continue watching by the later of the last watch and the next episode's airing ([9281714](https://github.com/Viren070/AIOStreams/commit/9281714a7ac97f261e78510f21ab1a7c84b1d03a))
* **web:** sort home library rows newest first on servers without extensions ([e06c4d5](https://github.com/Viren070/AIOStreams/commit/e06c4d5686e055604d7e50821f6e1183067dab86))
* **web:** start live TV without subtitles and keep track picks per channel ([7734333](https://github.com/Viren070/AIOStreams/commit/7734333e3422f218e119463ac0066e091d130b48))
* **web:** take a Matroska file's subtitle blocks from the WebGPU engine as it reads them ([c73264f](https://github.com/Viren070/AIOStreams/commit/c73264f279a33aca06454ce5a8038939df6c9d3d))
* **web:** tell the app's player when a source is live ([049cd02](https://github.com/Viren070/AIOStreams/commit/049cd02ecc66502bfc51738c2e4b6384ec51e463))
* **web:** treat titles with an Anime genre or tag as anime ([f0757c6](https://github.com/Viren070/AIOStreams/commit/f0757c64d9b171057e461c2a1c6576846952511a))
* **web:** use the server's chapters and trickplay pictures in the player ([6488279](https://github.com/Viren070/AIOStreams/commit/6488279d730a7abe6f3a1065e9c54d5949d2b482))


### Bug Fixes

* **core:** ask live catalogs that take a search for channel matches ([8203fc8](https://github.com/Viren070/AIOStreams/commit/8203fc818b5681392581ac863c561e4acc657474))
* **core:** close idle live sessions without recording them ([e7d4512](https://github.com/Viren070/AIOStreams/commit/e7d4512f84a22a95008cf373bcfc24a3eda6d86d))
* **core:** only set indexer/addon mediaInfoQuality when languages were returned ([#1538](https://github.com/Viren070/AIOStreams/issues/1538)) ([ed74a3b](https://github.com/Viren070/AIOStreams/commit/ed74a3bcafb881738cfd63aac1d93204ed92f0df))
* **core:** prefer the watch row's duration for PlayedPercentage ([00a5f1b](https://github.com/Viren070/AIOStreams/commit/00a5f1b94bf36cf219cd51a0423006e17a7ff2f4))
* **core:** read and send archive parts as [url, bytes] pairs ([e2292d1](https://github.com/Viren070/AIOStreams/commit/e2292d18ee318c9af0371b2eaaf903b2bfefed49))
* **core:** read OpenSubtitles' Chinese bilingual codes as Chinese ([234d9f3](https://github.com/Viren070/AIOStreams/commit/234d9f3cdfaf336b946ba323d853068c73c2bf17))
* **core:** send no playback events to a pull-only watch-state addon ([71c71b9](https://github.com/Viren070/AIOStreams/commit/71c71b995a54f523dd0db343afb01be597d3fac2))
* **core:** skip stream metadata for ids the parser can't read ([e6c6c6b](https://github.com/Viren070/AIOStreams/commit/e6c6c6bee77c2aeb4a5ac1983c3c4a80c4f53d06))
* **desktop:** add --device=input to the Flatpak ([c219455](https://github.com/Viren070/AIOStreams/commit/c219455de02bd400799a75b7ee579299176dbdc1)), closes [#1578](https://github.com/Viren070/AIOStreams/issues/1578)
* **frontend:** replace opacity modifiers on CSS variable colours ([ea236b3](https://github.com/Viren070/AIOStreams/commit/ea236b3daa53f1814d065a433afb8300017df9bd))
* **jellyfin:** date progress reports on arrival and drop ones after their stop ([e6c58c3](https://github.com/Viren070/AIOStreams/commit/e6c58c36668268830879b76e38e02e3bf8ea1522))
* **jellyfin:** mark a channel no addon has details for ([15c7c65](https://github.com/Viren070/AIOStreams/commit/15c7c6550e7487bef15ef929a3bf0ad891709299))
* **jellyfin:** rebuild movie-kind watch rows as movies ([26a72b6](https://github.com/Viren070/AIOStreams/commit/26a72b681b8a8c5741862d90c8968151e429be76))
* **jellyfin:** send UserDataChanged to sockets on every replica ([47e767b](https://github.com/Viren070/AIOStreams/commit/47e767b2669aa35a38e63880c9cd1803921a3f80))
* **jellyfin:** tell live playback by its item when its version is unknown ([c0723d9](https://github.com/Viren070/AIOStreams/commit/c0723d9ec866b407ba69956b91454737b91fcfef))
* **knaben:** dedupe hits, use upload date for age, include subcategories ([#1656](https://github.com/Viren070/AIOStreams/issues/1656)) ([10e0f56](https://github.com/Viren070/AIOStreams/commit/10e0f56559fbd7180d3849f935fef39ca0c3f6c4))
* **parser:** resolve ISO 639-2/B codes in convertISO6392ToLanguage ([#1792](https://github.com/Viren070/AIOStreams/issues/1792)) ([09b565a](https://github.com/Viren070/AIOStreams/commit/09b565a059c3ca0c4b0c8d454453c7aaa92d4bcd))
* **presets/meteor:** migrate to current config format and improve stream parsing ([#1735](https://github.com/Viren070/AIOStreams/issues/1735)) ([93c27f0](https://github.com/Viren070/AIOStreams/commit/93c27f00a3dc96bf7819ccfd63b7f5cd82e5c310))
* **presets/meteor:** skip "donate" placeholder stream ([859e30d](https://github.com/Viren070/AIOStreams/commit/859e30dc65fdd0be359fd56659471bc298669ff4))
* **presets/meteor:** skip "no results" placeholder stream ([#1736](https://github.com/Viren070/AIOStreams/issues/1736)) ([3fc8968](https://github.com/Viren070/AIOStreams/commit/3fc896824201053336c791c9e7853e654d72e723))
* **presets:** update Doctor Who URL and add missing Torrentio/TorrentsDB providers ([#1762](https://github.com/Viren070/AIOStreams/issues/1762)) ([73e85ef](https://github.com/Viren070/AIOStreams/commit/73e85ef745846601e3b64cfdde15cbcc8e3760b5))
* **server:** allow the Range header in cross-origin requests ([78986ca](https://github.com/Viren070/AIOStreams/commit/78986ca0cc9aaea260a7f9f890140bd8414a98c6))
* **server:** check a resume's ticket against the live party before the join lock ([3a038e4](https://github.com/Viren070/AIOStreams/commit/3a038e4a39067f7d8a0c312afc970010ec3f128f))
* **server:** open live playback sessions as live ([2e566da](https://github.com/Viren070/AIOStreams/commit/2e566daffae028662a44e290e873404330ed2f32))
* **therarbg,torrent-galaxy:** normalise imdb ids, keep keywords first in URLs, share code ([#1650](https://github.com/Viren070/AIOStreams/issues/1650)) ([1908994](https://github.com/Viren070/AIOStreams/commit/190899451e496518775b8c104548f1ee259cf44e))
* **torrent-galaxy:** use torrentgalaxy.online as default domain ([#1738](https://github.com/Viren070/AIOStreams/issues/1738)) ([f651b79](https://github.com/Viren070/AIOStreams/commit/f651b791b8d19f7ea3295df503f396c660ccab83))
* **ui:** keep typed colour text while it names the stored colour ([5932afa](https://github.com/Viren070/AIOStreams/commit/5932afa4c472418fab792bda0330b3c6ca4e5e41))
* **ui:** patch Radix Select's onPlaced to a stable callback ([233ba8f](https://github.com/Viren070/AIOStreams/commit/233ba8f37ee30b11d7d427e094e795cf3116ba72))
* **ui:** replace opacity modifiers on CSS variable colours ([43a4a7d](https://github.com/Viren070/AIOStreams/commit/43a4a7d530147805a391f5b090d5c7a8cd69cf19))
* **watch-state:** skip a buffered tick once the title was played after it arrived ([a11746d](https://github.com/Viren070/AIOStreams/commit/a11746de77e752219e4ab5e36a576bd7f1839c09))
* **web:** add useSearchParam to keep a page's choices in its address ([9157f2f](https://github.com/Viren070/AIOStreams/commit/9157f2f44d90996282b39e5874be4a1f1d1c3978))
* **web:** blur unstarted episodes in the calendar ([edd0b42](https://github.com/Viren070/AIOStreams/commit/edd0b428d694cd6ee8dd1c0904aa3c262a40bf18))
* **web:** cancel sideways hero swipes so they don't fling ([14ce38c](https://github.com/Viren070/AIOStreams/commit/14ce38c273df0cd8e6b08c05c2ade58fea36d442))
* **web:** clamp the subtitle lift's easing progress ([c287e1c](https://github.com/Viren070/AIOStreams/commit/c287e1cbd43d2d8075d755ee4707d6e1751049bf))
* **web:** clear now playing when leaving the trailers ([76f7af9](https://github.com/Viren070/AIOStreams/commit/76f7af913b8f47c9840bb979bab059f052c0c33d))
* **web:** clear the following heroes' shades and trailer veil over the artwork background ([a837713](https://github.com/Viren070/AIOStreams/commit/a837713401b59c7672842a2d61545c40a83da41a))
* **web:** count only listboxes outside a page as overlays ([55afdf8](https://github.com/Viren070/AIOStreams/commit/55afdf83e2bc3c2529699d176e57773f9f24ebcd))
* **web:** drop a live playback's unsent stop ([b475694](https://github.com/Viren070/AIOStreams/commit/b475694f0fad94efeb924c7d8bbaaec91797370c))
* **web:** drop chapter titles that are only a timestamp ([f11b4a0](https://github.com/Viren070/AIOStreams/commit/f11b4a0db795d4be34e9c44fe0b17fca720a2e10))
* **web:** end a remote's scrub from the bar's Play button ([#1774](https://github.com/Viren070/AIOStreams/issues/1774)) ([e83befc](https://github.com/Viren070/AIOStreams/commit/e83befc160279ff765ec26d757bf23ce6e3fd474))
* **web:** fade the home hero's backdrop out at its bottom edge ([bcd899e](https://github.com/Viren070/AIOStreams/commit/bcd899eb5e72960cfb1bd6fef29d46152f60a874))
* **web:** fade the version list's art out with a mask ([8b9cec2](https://github.com/Viren070/AIOStreams/commit/8b9cec2c6ee90301dd6225e53c92e3d42488ac81))
* **web:** fall back to Safari's prefixed fullscreen API and hide the button without one ([50685a2](https://github.com/Viren070/AIOStreams/commit/50685a2ade7cd320c35d3bb570161c03d221e0a9))
* **web:** focus the item menu's first entry when keys open it ([3a4b481](https://github.com/Viren070/AIOStreams/commit/3a4b481dee8ccf2095f8886bc701f0d0ded7d456))
* **web:** format date-only air dates on their own day ([ff993f5](https://github.com/Viren070/AIOStreams/commit/ff993f52ca90a651f4b0989f785ab37c2a1ec038))
* **web:** give a page swiped back a copy of the artwork wash ([f5bcfd3](https://github.com/Viren070/AIOStreams/commit/f5bcfd3a1501f05b538badea59f635e9587d365d))
* **web:** go up from the guide to the programme's buttons ([6450590](https://github.com/Viren070/AIOStreams/commit/645059091b021bfc78b03f09011c26edccc46be1))
* **web:** hide the side rails' scrollbars ([e5a2f95](https://github.com/Viren070/AIOStreams/commit/e5a2f9562b2f36ee990efe3d39b8d5d373713a04))
* **web:** hold the next episode prompt until the episode plays, and play on once ([#1773](https://github.com/Viren070/AIOStreams/issues/1773)) ([9d7a8ac](https://github.com/Viren070/AIOStreams/commit/9d7a8ac310ea97be70b7c48d7d6995a92824661a))
* **web:** hurry a file's subtitle reads while lines near the playhead are unread ([b4dc1d2](https://github.com/Viren070/AIOStreams/commit/b4dc1d2d79640048cd35a0aa131de3d70b801549))
* **web:** ignore a new page's jump in the bars' scroll tracking ([ee02cfd](https://github.com/Viren070/AIOStreams/commit/ee02cfd347d2ac51c6ac9ec3876fc29a2da17ebc))
* **web:** keep Live TV's group when going up from the channels ([76f552e](https://github.com/Viren070/AIOStreams/commit/76f552e6d33b84780882aefcdc4455501f7cb986))
* **web:** keep the skip flash in place while skips add up ([6bc1f6c](https://github.com/Viren070/AIOStreams/commit/6bc1f6ca7cdc4dc7ec2ead7616e9fc3cc97dba65))
* **web:** leave channels without details out of recent channels ([8995518](https://github.com/Viren070/AIOStreams/commit/8995518b676dc5bb12a8513e89cd0c7362ba2c1d))
* **web:** let popovers hide the app's video only where they cover it ([5820c19](https://github.com/Viren070/AIOStreams/commit/5820c19ede25802cbc135b20787d875b9f75967b))
* **web:** let webOS open its keyboard on a text field ([#1585](https://github.com/Viren070/AIOStreams/issues/1585)) ([d69882f](https://github.com/Viren070/AIOStreams/commit/d69882f23325ac54c2353ab7062e0fdd985c79f6))
* **web:** lift the player time over the seek bar's press area ([f2cc78a](https://github.com/Viren070/AIOStreams/commit/f2cc78ada203c119aef9c210abbdefb04f6bc526))
* **web:** limit episode highlights to key focus and pointers that hover ([8a96385](https://github.com/Viren070/AIOStreams/commit/8a963855e87d95fbb5598b5f72fde59994788d0b))
* **web:** mark the card whose menu is open and leave it unblurred ([ca63731](https://github.com/Viren070/AIOStreams/commit/ca637312a902199608917f72a2b2fc910da5e7a6))
* **web:** move within an entered box before taking the way back ([bca3fac](https://github.com/Viren070/AIOStreams/commit/bca3fac335cb0af1bf5f2dfb3d3bf9aed95f5e8b))
* **web:** name tracks by language and kind, with their own title on a line below ([db063fb](https://github.com/Viren070/AIOStreams/commit/db063fb89d54386976c328b1d025a4b19a8e3d29))
* **web:** offer Live TV groups only where the view marks its genres as groups ([065465c](https://github.com/Viren070/AIOStreams/commit/065465cd638233a8c8250178736b979c03b1649e))
* **web:** offer the Live TV guide when its view is marked as having one ([e99ebe3](https://github.com/Viren070/AIOStreams/commit/e99ebe3efc07d039c9f49eacc2ba4294b5f5e089))
* **web:** open a TV's keyboard from an open list's filter ([6130ba5](https://github.com/Viren070/AIOStreams/commit/6130ba58cab2a5e5b2de813a1643e4661557dcbe))
* **web:** open versions through the stream route of servers without extensions ([a591766](https://github.com/Viren070/AIOStreams/commit/a5917667d2b03b7f880ec58d927965cae07370a1))
* **web:** place the app's small video by the page's zoom ([8ee5362](https://github.com/Viren070/AIOStreams/commit/8ee53627ac369fd22b670fe50ad7209f45ba0adc))
* **web:** put the favourites sort beside the tabs and Random pick at the end ([48a2289](https://github.com/Viren070/AIOStreams/commit/48a228923ee79d6e7d8ed1a461b6010c02a14d2a))
* **web:** reopen live sources that end, fail or stall ([efb11f3](https://github.com/Viren070/AIOStreams/commit/efb11f31c17eb4a8a3e486ea065afd30730d2e50))
* **web:** replace opacity modifiers on CSS variable colours ([1332031](https://github.com/Viren070/AIOStreams/commit/1332031a3916b54467ec7147c42ee4f2ef3a06f8))
* **web:** replace the guide and calendar loading skeletons ([f9165fe](https://github.com/Viren070/AIOStreams/commit/f9165fef581c703bd033c2911b757e317eb1370b))
* **web:** search for the last channel only when there is one ([a0ffd9e](https://github.com/Viren070/AIOStreams/commit/a0ffd9e48833378416359aba30bcbd824fad0812))
* **web:** send ApiKey on the session socket ([58e9e51](https://github.com/Viren070/AIOStreams/commit/58e9e513f825261afeab61acef1c2f1cf2f17621))
* **web:** send planned skips to the Android app only ([f8da8c8](https://github.com/Viren070/AIOStreams/commit/f8da8c88103606828ee2341b2d33f8550c4bbb2d))
* **web:** set the trailer embed's referrer policy ([b16a94d](https://github.com/Viren070/AIOStreams/commit/b16a94db4459f84f08e07ce11f31312603448b73))
* **web:** skip reopens for live links the browser says it can't play ([71846b9](https://github.com/Viren070/AIOStreams/commit/71846b91f9adc86a89fbdad72fa743c5709f7751))
* **web:** skip seek thumbnails for live streams ([9684105](https://github.com/Viren070/AIOStreams/commit/96841050204ba2f98b1bb18b443ae2459545768b))
* **web:** skip the fade on item art that's ready at once ([a192560](https://github.com/Viren070/AIOStreams/commit/a192560aed30cc675fc7246b41027fe19c308de9))
* **web:** start keys on a tab list's selected tab when nothing is focused ([dc2b5f4](https://github.com/Viren070/AIOStreams/commit/dc2b5f4ee07111f469446ac891c5a4965c1fb410))
* **web:** start the back slide only when Back leaves the page ([2e25752](https://github.com/Viren070/AIOStreams/commit/2e25752505d8468a4b3a37fcfb5828f71206fb63))
* **web:** swap the Play icon and size restart with Resume ([ea6a1bd](https://github.com/Viren070/AIOStreams/commit/ea6a1bd7f86c6420c6a11e1dab1b3ea1ba9b754a))
* **web:** switch an engine's track pick that misreads the user's languages ([d4ace43](https://github.com/Viren070/AIOStreams/commit/d4ace433203cd7c0c3ab732fc03bb5bad7656522))
* **web:** take a trailer's original language from its original audio ([5491ac6](https://github.com/Viren070/AIOStreams/commit/5491ac63777cd322002f9f2fed2781dad9db6372))
* **web:** take Back on the player's failure screen ([7ff922f](https://github.com/Viren070/AIOStreams/commit/7ff922fcedb71488a27519bbcdb2e2cba566b62e))
* **web:** use the wide item backdrop in landscape ([0d8f535](https://github.com/Viren070/AIOStreams/commit/0d8f53509540c68206f59dee17ff933e3bde4717))
* **web:** word settings help for servers without addons ([8bd83d9](https://github.com/Viren070/AIOStreams/commit/8bd83d9e3e63950319364936b4f766736c7830a7))


### Performance Improvements

* **core:** remember item id hashes ([a21a0e3](https://github.com/Viren070/AIOStreams/commit/a21a0e3edd5bb2288e01a26f13ee00b88129e2d3))
* **core:** share config key derivation between sign-ins ([c43c51f](https://github.com/Viren070/AIOStreams/commit/c43c51fe61918a3cf68755b17c2d46e94c5884fc))
* **ui:** reuse the number formats formatBytes makes ([7a93e31](https://github.com/Viren070/AIOStreams/commit/7a93e313de32f7c987a02c880241b9d09fe49b2e))
* **web:** ask for 20 items in a grid's first page ([8db44c2](https://github.com/Viren070/AIOStreams/commit/8db44c2e03019a2bf964a5ca6be63c9f222b1349))
* **web:** clip TV rows instead of scrolling them ([2b2f2b4](https://github.com/Viren070/AIOStreams/commit/2b2f2b4ae448fec2cc58c457f03e28ed17a70311))
* **web:** hold the controls' visibility and the subtitle lift in live values ([33049ac](https://github.com/Viren070/AIOStreams/commit/33049ac2f2d879cb6cab94341812f28ae7b818c1))
* **web:** keep Live TV key focus in the guide and the list ([79f92b0](https://github.com/Viren070/AIOStreams/commit/79f92b0842e70e8d3ee0c337e7ec4c5112eecbf1))
* **web:** mark loading boxes with a ref instead of data-nav-wait ([a661122](https://github.com/Viren070/AIOStreams/commit/a661122dca300087d6f33f6f020f2d1ac8213b29))
* **web:** memoize row slides and Home's library row cards ([e80c41f](https://github.com/Viren070/AIOStreams/commit/e80c41fb14a384dc595672118c5a691138dea4bb))
* **web:** order the artwork queue by distance from the screen ([145fdd2](https://github.com/Viren070/AIOStreams/commit/145fdd295a4fac8108fc28af68c6dc9313191936))
* **web:** parse each artwork address once ([210293f](https://github.com/Viren070/AIOStreams/commit/210293f97d41f10247f9611e9180981f61b69d59))
* **web:** reuse date formatters ([d2e7532](https://github.com/Viren070/AIOStreams/commit/d2e75324b87bfb5f3ed626d98ebd784f388e0577))
* **web:** stop re-rendering the player page on unchanged state reports ([37ab20f](https://github.com/Viren070/AIOStreams/commit/37ab20fc1618a8027e4deebe4394cc18b8ddc7ef))
* **web:** switch settings tabs as soon as one takes focus ([ba0888c](https://github.com/Viren070/AIOStreams/commit/ba0888c2b58df1f737b76afc9ff4734dc8fb1906))
* **web:** take controller buttons from the app instead of polling ([cb2f176](https://github.com/Viren070/AIOStreams/commit/cb2f17617f1ccb7a30a34032de23e822f17737a8))

## [2.37.0](https://github.com/Viren070/AIOStreams/compare/v2.36.0...v2.37.0) (2026-10-23)


### Features

* **core:** add a party store kept in memory or in Redis ([7a489b4](https://github.com/Viren070/AIOStreams/commit/7a489b4ae2fa12704ccf9b740d5825dd816b7c9c))
* **core:** add a sharedId to episodes whose own id is hashed ([2b5eaf9](https://github.com/Viren070/AIOStreams/commit/2b5eaf91e3cfef37f003e6989edce32ced077221))
* **core:** add a SyncPlay group engine and the party relay protocol ([0dc9c67](https://github.com/Viren070/AIOStreams/commit/0dc9c670b5c9e419cc7b5d4d0691ffd69b266104))
* **core:** add an app custom CSS setting ([b47d1ed](https://github.com/Viren070/AIOStreams/commit/b47d1eded94c71b6c787b251110024934272f06c))
* **core:** add avatars to the party protocol ([8781d22](https://github.com/Viren070/AIOStreams/commit/8781d2234e0164b10122d8f105fc9d2f80dabcd7))
* **core:** add storage, ids and items for Jellyfin playlists ([948cfe7](https://github.com/Viren070/AIOStreams/commit/948cfe74ed5b29c138d30b8ae36b19e162ad41e1))
* **core:** keep reports from the apps and pass them on to the developer ([2c760fd](https://github.com/Viren070/AIOStreams/commit/2c760fdece71ec5d8c6e72419f60d1c2ecf549a4))
* **core:** let a shared record kind count toward its own cap ([42327c9](https://github.com/Viren070/AIOStreams/commit/42327c92148c837e054895a26e965076e8bd7dd2))
* **core:** name a country the same from any code or spelling ([724d346](https://github.com/Viren070/AIOStreams/commit/724d3468df17c6cb50f5575e9a965321e719d023))
* **core:** name the language a tag stands for, with its region ([f0d8569](https://github.com/Viren070/AIOStreams/commit/f0d85693e47e77ec4f7f28a8ddaa9626a67a04ef))
* **core:** replace the party report message with an offset message ([6d6228e](https://github.com/Viren070/AIOStreams/commit/6d6228e400c487a6ddaa841c5a68cee533bb7500))
* **core:** store the playing version and tracks on watch sessions ([6d8858a](https://github.com/Viren070/AIOStreams/commit/6d8858a2580a1b580be6874ca1b8f3440ac22dcd))
* **desktop:** play HDR on macOS with a choice of video output ([#1563](https://github.com/Viren070/AIOStreams/issues/1563)) ([3f88359](https://github.com/Viren070/AIOStreams/commit/3f88359dc527e91a8b4b14677562522b5db5aa03))
* **frontend:** add the party invite page and a Watch Parties settings tab ([40f8da5](https://github.com/Viren070/AIOStreams/commit/40f8da57abbec5a5ff218169b52b674fd57a1179))
* **frontend:** read app reports in the dashboard ([8c3257d](https://github.com/Viren070/AIOStreams/commit/8c3257de696dc6250244f195522ccde3d7100ae0))
* **frontend:** rework addons menu ([644dda6](https://github.com/Viren070/AIOStreams/commit/644dda67bd96f406d08fcddcf619434402224298))
* **jellyfin:** add folder, editions, matched expressions and SeaDex to version extensions ([4ceeffb](https://github.com/Viren070/AIOStreams/commit/4ceeffbf98d343a2858a579e140664f6d138d4b4))
* **jellyfin:** add showWatchedAt to Next Up episodes ([eb30c78](https://github.com/Viren070/AIOStreams/commit/eb30c780a4549d4cd71d5547f210c21473ea628c))
* **jellyfin:** add SyncPlay ([b6b1c12](https://github.com/Viren070/AIOStreams/commit/b6b1c1220778e8e136a099c15b0f5fe958f298a8))
* **jellyfin:** add the /Playlists routes and list playlists as items ([6b38420](https://github.com/Viren070/AIOStreams/commit/6b38420e6218eb665273f7493adf3a442f5b2526))
* **jellyfin:** add the stream list index to version extensions ([c31e6fe](https://github.com/Viren070/AIOStreams/commit/c31e6fefdf91f6685c7f4f64c62f64e411401b6b))
* **jellyfin:** fill person pages and filmographies from person metas ([e7ec655](https://github.com/Viren070/AIOStreams/commit/e7ec6552328ec985f585d2e10d5a248d8beff049))
* **jellyfin:** keep SyncPlay groups in the party store ([f317a9d](https://github.com/Viren070/AIOStreams/commit/f317a9d249b2cf3d2e183b37dc9b7fcbfee4907d))
* **jellyfin:** let the X-AIOStreams-* headers through CORS ([2eb9b16](https://github.com/Viren070/AIOStreams/commit/2eb9b16ade5c7f8502edffb5347a70cb2dc04c53))
* **jellyfin:** list versions that need headers or YouTube when PlaybackInfo asks ([92d0190](https://github.com/Viren070/AIOStreams/commit/92d0190159f031528bd8048d0d171759e90bc37a))
* **jellyfin:** pass animatedPoster from metas onto items ([e0c7e80](https://github.com/Viren070/AIOStreams/commit/e0c7e80a705d3912ea9203cbe3f9b52429bc77a2))
* **jellyfin:** pick the default audio track by the user's audio types ([e0eb9f2](https://github.com/Viren070/AIOStreams/commit/e0eb9f2e6a2809394375f06ed3ce4edb33067eb4))
* **jellyfin:** raise the library limit to 500 and cap concurrent catalog requests ([3278fa6](https://github.com/Viren070/AIOStreams/commit/3278fa69835f0e95a942158adbe524a0af7d88b2))
* **jellyfin:** read More Like This from similar catalogs ([a0e34a6](https://github.com/Viren070/AIOStreams/commit/a0e34a6537e61729ee3c7b60b8f784616f0f5503))
* **jellyfin:** search people through person catalogs ([e65c58a](https://github.com/Viren070/AIOStreams/commit/e65c58aa7207899e1ec8ee3a5aca1c8fb4c7b336))
* **jellyfin:** send the app custom CSS in the server's public info ([9694f1e](https://github.com/Viren070/AIOStreams/commit/9694f1e092a50e42617a010458939e1e087bdd94))
* **jellyfin:** take tmdbId and tvdbId as a cast entry's person id ([ba30161](https://github.com/Viren070/AIOStreams/commit/ba301611075d7c2811260f14126294c1e0dd3571))
* **native:** add container indexes and seek thumbnails in Rust ([e2bca29](https://github.com/Viren070/AIOStreams/commit/e2bca29b433934c3b5f02e5d6e9d511e43e9ce59))
* **native:** add thumbnail JNI exports for Android ([39eb4ac](https://github.com/Viren070/AIOStreams/commit/39eb4acca632329e5a03d8607102f612ee096add))
* **native:** add thumbnails that open their file in the background ([87c1ece](https://github.com/Viren070/AIOStreams/commit/87c1ecefeb5c4e483827192d4b9a4d1c6d5dc592))
* **native:** log thumbnail opens, retries and keyframe failures ([3b20314](https://github.com/Viren070/AIOStreams/commit/3b203141fbe9b3ec82e861f2fcf5894d103210f1))
* **native:** read PGS and MP4 subtitle timelines ([b767db3](https://github.com/Viren070/AIOStreams/commit/b767db3c1afdcc750f311aec24a65eedbc48592b))
* **native:** read subtitle timelines from a Matroska file's index ([f7bc3b2](https://github.com/Viren070/AIOStreams/commit/f7bc3b2b335827c8ed6eb8967d75f76bbc77a93a))
* **native:** reshape Dolby Vision profile 5 thumbnails with each frame's RPU ([5534a20](https://github.com/Viren070/AIOStreams/commit/5534a20472705661d0587b87523fb092b13da5d0))
* **server:** add a watch party relay at /party/v1 ([434c368](https://github.com/Viren070/AIOStreams/commit/434c368327f25df01425b29ea9379fce449cdedc))
* **server:** keep relay parties in the party store ([af4d5c6](https://github.com/Viren070/AIOStreams/commit/af4d5c64fd4753e3d35bf57fb314e8bbed94b413))
* **server:** keep sealed avatars on relay seats ([d1a62bf](https://github.com/Viren070/AIOStreams/commit/d1a62bf376985b15ee9a48b76e421c25475cac4e))
* **server:** mark controllable devices among the activity sessions ([77448e6](https://github.com/Viren070/AIOStreams/commit/77448e62d8aa8e9f3ea188642b619c47c90ef223))
* **server:** report the playing version and tracks in sessions ([48706ee](https://github.com/Viren070/AIOStreams/commit/48706ee29c2a8dea2b9f0cb3e387e1be479647d4))
* **server:** take app reports and prune them ([2b04799](https://github.com/Viren070/AIOStreams/commit/2b047996a077d6a7991d6b1a7de26d1fe61bde54))
* **server:** take capabilities and relay remote commands to sessions ([24611c8](https://github.com/Viren070/AIOStreams/commit/24611c8fc91a9824159d601e51e47d1651bd5590))
* **server:** take members' offsets from their apps ([3ad9205](https://github.com/Viren070/AIOStreams/commit/3ad9205eed360568f710169607f949f680338286))
* **ui:** add a replaceable table of the kit's own words ([dde33e6](https://github.com/Viren070/AIOStreams/commit/dde33e61fe14864cc7f9c5dd6a3fda293da2b66a))
* **ui:** add swatches and an optional picker to the colour input ([628cb1f](https://github.com/Viren070/AIOStreams/commit/628cb1f85d813957b83a4613491b1e7342558c5f))
* **ui:** let a carousel keep a focused slide where the first one starts ([8e781aa](https://github.com/Viren070/AIOStreams/commit/8e781aa1d21fbb5375a7c1b54535b44104c6c9eb))
* **ui:** mark a drawer's side ([847ff77](https://github.com/Viren070/AIOStreams/commit/847ff772b515c7eff9cb8cf5be2be8991f170d98))
* **ui:** ring the whole row of a right-side switch when focused ([0b085be](https://github.com/Viren070/AIOStreams/commit/0b085beab7f32efcec7f37b8e47636c66d047599)), closes [#1533](https://github.com/Viren070/AIOStreams/issues/1533)
* **ui:** support right-to-left layouts ([c99e46b](https://github.com/Viren070/AIOStreams/commit/c99e46bcd7ff2a976fcaad86c806816ddc2faee6))
* **ui:** write sizes in a chosen locale ([43c1a15](https://github.com/Viren070/AIOStreams/commit/43c1a15a247672200eb35e58407652f1d21a53b9))
* **web:** add a cache size setting ([b3d6f92](https://github.com/Viren070/AIOStreams/commit/b3d6f92cdac443387f0a2cc6694d170c76bbc534))
* **web:** add a people row to search ([e9c303e](https://github.com/Viren070/AIOStreams/commit/e9c303e053851c886db1db522106af5d88d8abcb))
* **web:** add a random pick for a show's episodes and your favourites ([01dc8ca](https://github.com/Viren070/AIOStreams/commit/01dc8ca2de9e6aad567ab1bb40b2e251f466b0b0))
* **web:** add a setting for the reactions sent in a party ([33e3608](https://github.com/Viren070/AIOStreams/commit/33e36087545c04bcb0455bbc1e37c86704f6010d))
* **web:** add a time-left toggle and an end time above the player's seek bar ([3efa2b3](https://github.com/Viren070/AIOStreams/commit/3efa2b355e2f192f82a3c25e5cba97e6033276ca)), closes [#1536](https://github.com/Viren070/AIOStreams/issues/1536)
* **web:** add CSS hooks to party members, messages and the player cover ([cf28c5d](https://github.com/Viren070/AIOStreams/commit/cf28c5dc63850c727eb4b8f6c3398a54f8210589))
* **web:** add data-favourite and data-type to poster cards ([af474dd](https://github.com/Viren070/AIOStreams/commit/af474dd1f2e1eea9184364506cb0ea4cd1ed44cf)), closes [#1591](https://github.com/Viren070/AIOStreams/issues/1591)
* **web:** add playlists ([a9bec92](https://github.com/Viren070/AIOStreams/commit/a9bec92aa4148da2af8a8f13060e71c855e0917f))
* **web:** add quick filters and badges to the version list ([eaa4ac7](https://github.com/Viren070/AIOStreams/commit/eaa4ac7d3efd761cf2ba77378276f3edd7dc9032))
* **web:** add sound and output settings for the apps ([976ba8b](https://github.com/Viren070/AIOStreams/commit/976ba8bbc5b50c349b10cfece322b10baae0336a))
* **web:** add subtitle font and shadow settings ([412db8d](https://github.com/Viren070/AIOStreams/commit/412db8db7e1d402b19d2dcaefda27bbf3bb00170))
* **web:** add tooltips to the player buttons and the show download menu ([3729cdb](https://github.com/Viren070/AIOStreams/commit/3729cdb2121b7b8075e0d81822368978dcf3bdbf)), closes [#1588](https://github.com/Viren070/AIOStreams/issues/1588)
* **web:** add translations with Lingui and a language setting ([a48ead4](https://github.com/Viren070/AIOStreams/commit/a48ead42b8273a4c5471a3d05d87e21312cf265d))
* **web:** add watch parties ([93563db](https://github.com/Viren070/AIOStreams/commit/93563dbd3b2b5c166f89829fa574f1f07f76109e))
* **web:** allow a negative subtitle height ([3b2875f](https://github.com/Viren070/AIOStreams/commit/3b2875f61dd2b477c9b552eae2c749b3dd4c3f62))
* **web:** apply the server's CSS under the user's own ([bb658e5](https://github.com/Viren070/AIOStreams/commit/bb658e5741369a36e5f6ee0d9ebbc9085de0ecc0)), closes [#1541](https://github.com/Viren070/AIOStreams/issues/1541)
* **web:** ask for a second Back before leaving the Android app from Home ([5d8791a](https://github.com/Viren070/AIOStreams/commit/5d8791a9c848b4e32d3d319d7090e4be713b3543))
* **web:** clear the launched player's queue when nothing plays next ([4280f9e](https://github.com/Viren070/AIOStreams/commit/4280f9e1cbcf0e4c33b07a5b8c3cd95d0cf19120))
* **web:** connect to a config's server from its manifest URL ([b52e506](https://github.com/Viren070/AIOStreams/commit/b52e506a68df52eac95604543a81eccb28c7e157))
* **web:** cover the player until its first frame ([364c974](https://github.com/Viren070/AIOStreams/commit/364c9746998c4ff3755127aa06d0dd6a4a76ce0a))
* **web:** draw each buffered range on the seek bar ([faca189](https://github.com/Viren070/AIOStreams/commit/faca18939da471d9988a0ede53019727134bd3d3))
* **web:** fetch a server subtitle again each time it is picked ([8542464](https://github.com/Viren070/AIOStreams/commit/85424645350a72e872a1ce53c57bc5d4ee509fa3))
* **web:** give subtitle timing, subtitle style and sound their own menu pages ([1326c9d](https://github.com/Viren070/AIOStreams/commit/1326c9db2e1b3134d6945c8f1c5585c7d6695f03))
* **web:** honour "play the version's default track first" when re-picking audio ([5d22997](https://github.com/Viren070/AIOStreams/commit/5d22997d466959454b37b22a157804b117810747))
* **web:** keep a user with a PIN unlocked until they switch away ([64bd9c0](https://github.com/Viren070/AIOStreams/commit/64bd9c019da6884b7944b02dfb3e686b29367b7d))
* **web:** keep key focus at a row's start ([d58c649](https://github.com/Viren070/AIOStreams/commit/d58c649b7aafbb6e3f881c6f48b1d730ac89761d)), closes [#1583](https://github.com/Viren070/AIOStreams/issues/1583)
* **web:** keep the app language per user ([7e32f7d](https://github.com/Viren070/AIOStreams/commit/7e32f7daf378845a472fa925a39f0874077eee6e)), closes [#1557](https://github.com/Viren070/AIOStreams/issues/1557)
* **web:** keep the subtitle look on the user's account ([e9efa9f](https://github.com/Viren070/AIOStreams/commit/e9efa9f859ed10cb5870afefc7da1b7acaaf35d2))
* **web:** leave the thumbnail out of double-tap seek previews ([270c7c3](https://github.com/Viren070/AIOStreams/commit/270c7c343fa8477e8bb7df004d28140e56e7f698))
* **web:** line added subtitles up with the file's own subtitles ([f016dd6](https://github.com/Viren070/AIOStreams/commit/f016dd6cefc8015cade74def057940d9eb9c3e12))
* **web:** match added subtitles against a PGS track when a file has no text one ([6674a71](https://github.com/Viren070/AIOStreams/commit/6674a71807670a94125c204f241a755fc1e8b465))
* **web:** offer colour swatches, without the picker on TVs ([43850d1](https://github.com/Viren070/AIOStreams/commit/43850d1b131d6e398f81a63c83fbfba29768c78e))
* **web:** offer favourite only on movies and shows ([b723bc3](https://github.com/Viren070/AIOStreams/commit/b723bc3e0fea119a9fa852a486d4612ca4f8d6f3))
* **web:** offer the Android app's download folder choice ([e14f65c](https://github.com/Viren070/AIOStreams/commit/e14f65cff35e377861876be34f99866a10b639a9))
* **web:** open the user switcher from the avatar ([8e26b3c](https://github.com/Viren070/AIOStreams/commit/8e26b3cf22d32cf2bd8f0cd4d902c72aedeaf31f)), closes [#1524](https://github.com/Viren070/AIOStreams/issues/1524)
* **web:** open titles from aiostreams:// item and play links ([2944938](https://github.com/Viren070/AIOStreams/commit/29449387c4d3739f481ed93e52673dfc9c593c68))
* **web:** pass a version's required headers to app downloads ([7e75b36](https://github.com/Viren070/AIOStreams/commit/7e75b36ce600788d56cdc767baa235662e35b9e5))
* **web:** play a card's animatedPoster while it is hovered or focused ([7768318](https://github.com/Viren070/AIOStreams/commit/7768318a17864f00200f398b5be623403f32c273))
* **web:** play titles on and control other devices ([27f7b78](https://github.com/Viren070/AIOStreams/commit/27f7b78d907045c465bd2fc650b262ec1f5cdc68))
* **web:** play trailers with the user's track preferences ([99f67bb](https://github.com/Viren070/AIOStreams/commit/99f67bb460de780f4f1dcc75244519bbd01323aa))
* **web:** play versions that need headers or YouTube in the app's player ([17527e3](https://github.com/Viren070/AIOStreams/commit/17527e34c9156d7b6e303e93df29c1b30eeb97aa))
* **web:** put the profile first in the TV rail and corner menu ([dd663a7](https://github.com/Viren070/AIOStreams/commit/dd663a74f23e14bc710138f5ebcc0264ddabd731)), closes [#1576](https://github.com/Viren070/AIOStreams/issues/1576)
* **web:** raise the player controls' idle delay to 5 seconds ([b567511](https://github.com/Viren070/AIOStreams/commit/b56751198a7593280901d0bebd5b8c19811bbac0)), closes [#1592](https://github.com/Viren070/AIOStreams/issues/1592)
* **web:** re-pick the audio track by the user's audio types ([1fe5557](https://github.com/Viren070/AIOStreams/commit/1fe555724b3c7b02a18982d8ae0b1ce62c2d9cc4))
* **web:** reorder the player's option buttons by purpose ([0fad099](https://github.com/Viren070/AIOStreams/commit/0fad0994ac73bab7e921d8a3d27d03ccbf01bd97))
* **web:** scroll the calendar agenda to today on a new visit ([7e4407a](https://github.com/Viren070/AIOStreams/commit/7e4407af813bfdd928936709961cdb05d30a96cd))
* **web:** select tabs as a remote or keyboard moves onto them ([a36b909](https://github.com/Viren070/AIOStreams/commit/a36b909276709fa32e59eb4aa99f4b3b7e3e31ad))
* **web:** send a report from troubleshooting or after a crash ([661daef](https://github.com/Viren070/AIOStreams/commit/661daef90ff0b939586cc6cc8579c1a157b3aa8b))
* **web:** send and show avatars in watch parties ([7f79300](https://github.com/Viren070/AIOStreams/commit/7f793000d138502e6644e3fea81500d8a9824d13)), closes [#1584](https://github.com/Viren070/AIOStreams/issues/1584)
* **web:** send continue watching to the Android TV app's Watch Next row ([7f2e4ff](https://github.com/Viren070/AIOStreams/commit/7f2e4ff8f1e52db7f2f4ca702db0cd66d779aca1))
* **web:** send the party offset when it changes ([a902cc4](https://github.com/Viren070/AIOStreams/commit/a902cc4035af18b30b2be1268e6411450fe7ad4c))
* **web:** send the player the segments it skips ([df28a23](https://github.com/Viren070/AIOStreams/commit/df28a23d15f42cc0b0dce6d4e80dc640cd0642e4))
* **web:** send X-AIOStreams-* headers to servers listing clientHints ([b56f5c1](https://github.com/Viren070/AIOStreams/commit/b56f5c1c85611d9dc7672e0b5a687f3c5bbbb704))
* **web:** settle unsure subtitle syncs on when lines start and end ([394b73f](https://github.com/Viren070/AIOStreams/commit/394b73fc15b210864099b7b4d95ce2e26e151d80))
* **web:** show a retimed copy of subtitles made for another frame rate ([d56bc6b](https://github.com/Viren070/AIOStreams/commit/d56bc6b587c802149d3ba632e2f320133d24c651))
* **web:** show cover immediately on auto play first ([6a93d18](https://github.com/Viren070/AIOStreams/commit/6a93d189ece07cfb48f4c187677824a3891ce751))
* **web:** show home's Activity and Calendar buttons only with the bottom bar ([6936c8e](https://github.com/Viren070/AIOStreams/commit/6936c8ee44dc19891f2462f81e5a6af2b32d26a5))
* **web:** show keyframe thumbnails over the seek bar ([baa0035](https://github.com/Viren070/AIOStreams/commit/baa0035f2296a813343ea5edc70732dc4c2c987c))
* **web:** show notices at their index among the versions ([b63a30c](https://github.com/Viren070/AIOStreams/commit/b63a30cd4fa9bd4e0d86c7ccad3ff76c173a932f))
* **web:** show party reactions beside the open party sheet ([fee3b45](https://github.com/Viren070/AIOStreams/commit/fee3b4572eb088c5ab4ee129992021c14a37b6f7))
* **web:** show the audio output and memory in ExoPlayer's stats ([27e7b2e](https://github.com/Viren070/AIOStreams/commit/27e7b2ef49648243fdea2b0a903b38247a8359ec))
* **web:** show the cache size setting in the desktop app ([67c1f2f](https://github.com/Viren070/AIOStreams/commit/67c1f2f046ebdf2cb4359b1f713996269c5432ab))
* **web:** show the cache's time behind in Exo stats ([b73aa8d](https://github.com/Viren070/AIOStreams/commit/b73aa8d56b82ac82137dddfc679cbfdc3c701d68))
* **web:** show the channel setting in the Android app ([4b0f6ac](https://github.com/Viren070/AIOStreams/commit/4b0f6ac3022d8a15dc4c7a9f6b1cbd71caf9405c))
* **web:** show the seek-bar picture for arrow-key seeks only on TVs ([d4d00bf](https://github.com/Viren070/AIOStreams/commit/d4d00bf777d7b059cb583ddcf9a0da9b1495b8a6))
* **web:** skip a file's own subtitle its other subtitles don't back ([216ce6b](https://github.com/Viren070/AIOStreams/commit/216ce6b4fd3a4ba87ac36fe1fc9ef65e56c3ccd1))
* **web:** skip row titles and the hero's dots in arrow navigation everywhere ([33aa5ba](https://github.com/Viren070/AIOStreams/commit/33aa5ba5c215bf2bd91c9147a595126223585291))
* **web:** sort the merged Continue watching row by watch time ([62b2b6e](https://github.com/Viren070/AIOStreams/commit/62b2b6e539e04ba49304424b067f60d6f0d67f9b)), closes [#1483](https://github.com/Viren070/AIOStreams/issues/1483)
* **web:** suggest aiostreams.viren070.me's relay to servers without party info ([91a028e](https://github.com/Viren070/AIOStreams/commit/91a028ef23a1e8f7e9c8cce64cd481c228a7d6a1))
* **web:** support right-to-left layouts ([0e7f1e4](https://github.com/Viren070/AIOStreams/commit/0e7f1e4e4e43feee58ff89f7d8ecd0e655a15957))
* **web:** take a party's next titles from its queue ([b9af145](https://github.com/Viren070/AIOStreams/commit/b9af14508f4a95d14a3c7cfba0fd3541f8c44541))
* **web:** take remote commands from the session socket ([7c0a942](https://github.com/Viren070/AIOStreams/commit/7c0a94217de4b807557a148b8c3bf6e591db1516))
* **web:** title a report of a page restart as one ([5f76024](https://github.com/Viren070/AIOStreams/commit/5f76024172d435520839a054c49ace7aa15a0d7e))
* **web:** wrap every message in Lingui ([f04715e](https://github.com/Viren070/AIOStreams/commit/f04715ef1e44dca7a5b7d98e49545931622d00c7))


### Bug Fixes

* **config:** decrypt string and URL credentials set by the environment ([#1528](https://github.com/Viren070/AIOStreams/issues/1528)) ([795208e](https://github.com/Viren070/AIOStreams/commit/795208e502155df7ec503cf0a7da49a54729f47b)), closes [#1215](https://github.com/Viren070/AIOStreams/issues/1215)
* **frontend:** only refresh catalogs on catalog tab ([644dda6](https://github.com/Viren070/AIOStreams/commit/644dda67bd96f406d08fcddcf619434402224298))
* **jellyfin:** air an undated episode no earlier than the ones before it ([48a77e7](https://github.com/Viren070/AIOStreams/commit/48a77e7955f400a63d7bd51d84889ccdd966df23))
* **jellyfin:** keep separate users off the account's switch list ([68a0f69](https://github.com/Viren070/AIOStreams/commit/68a0f69b30abcc206b3030c2134fe762989aa876))
* **jellyfin:** leave subtitles marked no-store out of the cache ([762360a](https://github.com/Viren070/AIOStreams/commit/762360a301ef18b22469b28ba009c42653920be6))
* **jellyfin:** match default tracks by the addon's language names ([54b029b](https://github.com/Viren070/AIOStreams/commit/54b029bd0c077b1d42da954bfb89c7a17f9e9787))
* **jellyfin:** open a show whose default video is one of its episodes ([d87ce95](https://github.com/Viren070/AIOStreams/commit/d87ce95f05f4d1208a32e57828f63a7384cc848f))
* **jellyfin:** place season-less packed episodes by their match key ([d20066d](https://github.com/Viren070/AIOStreams/commit/d20066dae89ed90e34f6748a77a609b684022a86))
* **jellyfin:** play the session a client was given when its stream request names none ([38c060d](https://github.com/Viren070/AIOStreams/commit/38c060dc081e1ab63ca036f384562a6cba77390d))
* **jellyfin:** raise the per-configuration maxVersions limit to 500 ([#1517](https://github.com/Viren070/AIOStreams/issues/1517)) ([5cde591](https://github.com/Viren070/AIOStreams/commit/5cde591e45b665c9f85185920b5b503b5abf449a))
* **jellyfin:** resolve alias and PIN mounts for the session socket ([5449741](https://github.com/Viren070/AIOStreams/commit/5449741433ea314b60eda2b470459bacb775f774)), closes [#1554](https://github.com/Viren070/AIOStreams/issues/1554)
* **jellyfin:** return only the named version from PlaybackInfo ([f18557c](https://github.com/Viren070/AIOStreams/commit/f18557cf0842f9f80c8985e3cbe8e70d26905345))
* **jellyfin:** show production countries by name ([2919d45](https://github.com/Viren070/AIOStreams/commit/2919d4503420817ff81b726ea432ad1de01a8721)), closes [#1542](https://github.com/Viren070/AIOStreams/issues/1542)
* **metadata/tvdb:** tag the original-language title with its language ([cff9f70](https://github.com/Viren070/AIOStreams/commit/cff9f7092909bfe05094bebfa8e5af9c0727afba))
* send hash of host for reports ([0705e0f](https://github.com/Viren070/AIOStreams/commit/0705e0febf4ef49283898a6ae379fafd56d14108))
* **server:** cap the length of party and SyncPlay queues ([d5b47a9](https://github.com/Viren070/AIOStreams/commit/d5b47a97a2205a9372bfd5421a2d22206b371a90))
* skip merged catalog sources that don't declare a requested extra ([880bd5b](https://github.com/Viren070/AIOStreams/commit/880bd5ba25e800d90fa412da2bf7c25f332faa76))
* **ui:** measure a slider's thumb as the whole slider for key navigation ([78d8f10](https://github.com/Viren070/AIOStreams/commit/78d8f105eba7e193376c132ca050f103348af5c3))
* **web:** abort item and image fetches nothing waits on ([9fe977f](https://github.com/Viren070/AIOStreams/commit/9fe977fd67d45cf6b154542d46970c8cefeac37a))
* **web:** accept a slash after the host in party app links ([fbb961d](https://github.com/Viren070/AIOStreams/commit/fbb961d9c4c0ca360e06ae7e0bebceb9dd3a8492))
* **web:** change party playback speed only for a drift that lasts ([9ef673e](https://github.com/Viren070/AIOStreams/commit/9ef673ea817573285924f5ec0f8134e3a6628c2c))
* **web:** check downloads before finding the next episode's version ([4c66c83](https://github.com/Viren070/AIOStreams/commit/4c66c830ed78099b0a9cc7b8a240445912d68d5a))
* **web:** close the open player menu when another opens ([22d5d3c](https://github.com/Viren070/AIOStreams/commit/22d5d3c9f10980acb7e322bb9aca3f0caf469e73))
* **web:** compile dependencies to the build's browser targets ([bd1de5b](https://github.com/Viren070/AIOStreams/commit/bd1de5bc9720a9fbadfa0f990de7113db3decf7f))
* **web:** dont gate party settings on party feature ([e8e4a4c](https://github.com/Viren070/AIOStreams/commit/e8e4a4cd1252a7cad75678609430eaa9ed0cd13f))
* **web:** draw card focus rings outside the picture ([e3646bc](https://github.com/Viren070/AIOStreams/commit/e3646bc1b31bfc904779d074e86ad56ff1ae53c9))
* **web:** drop the focus ring from body and #root ([bc0e44e](https://github.com/Viren070/AIOStreams/commit/bc0e44e1bbbb1cab39daa2a29d63f30c4e94333a))
* **web:** enter a row lying between focus and the card in line with it ([c4f6c30](https://github.com/Viren070/AIOStreams/commit/c4f6c30e352408ed700c0e5d6d86458dffd5d51d)), closes [#1605](https://github.com/Viren070/AIOStreams/issues/1605)
* **web:** fill landscape cards from landscapePoster before the poster ([f3e0d0b](https://github.com/Viren070/AIOStreams/commit/f3e0d0b90ef27cd909344206a8effec2bae387a0))
* **web:** focus the custom CSS toast's Keep when applied from keys ([0480a86](https://github.com/Viren070/AIOStreams/commit/0480a86e56701f49f14fa0606c396ca94ef5186a))
* **web:** give the About page's Credits title its own context ([a58e39d](https://github.com/Viren070/AIOStreams/commit/a58e39d08b09e8901d65eb102c6cef8931a7d2d0))
* **web:** hide pages kept beneath others with visibility as well ([1526431](https://github.com/Viren070/AIOStreams/commit/15264311d664b1d1bbac195fd07dff7182aef9e6))
* **web:** hold a skip's seek-bar picture for a second ([451a155](https://github.com/Viren070/AIOStreams/commit/451a15598e4c388c37a1db5d53b027d6d8c1500b))
* **web:** keep a replaced artwork copy until it ages out ([7dcaa08](https://github.com/Viren070/AIOStreams/commit/7dcaa089972d417b5af7cac48c914ff1c4380406))
* **web:** keep a skip's seek-bar thumbnail up after the skip lands ([a35c64b](https://github.com/Viren070/AIOStreams/commit/a35c64b96ead48c99d5365b9045d6e51e3bfd25c))
* **web:** keep the TV rail's fading layers composited with will-change ([5aecddb](https://github.com/Viren070/AIOStreams/commit/5aecddbc2f900a440693d81e271adac0d4a59919))
* **web:** leave room for the focus ring in desktop rows ([927e0f4](https://github.com/Viren070/AIOStreams/commit/927e0f4498139d4d491ab46024e2e08c3a9def56))
* **web:** let up and down leave a text box from its first and last line ([025fe89](https://github.com/Viren070/AIOStreams/commit/025fe899509da79f9b3a9d5242ab0971547ccfc1))
* **web:** match track languages by the addon's language names ([0ecace3](https://github.com/Viren070/AIOStreams/commit/0ecace319818b7b2935af72195186737e7267cec)), closes [#1545](https://github.com/Viren070/AIOStreams/issues/1545)
* **web:** memoise the playback info query helpers ([909437d](https://github.com/Viren070/AIOStreams/commit/909437d09bc88055e698981fac9f38bf195b4e78))
* **web:** move along the player menu's stepper rows with left and right ([1a45f22](https://github.com/Viren070/AIOStreams/commit/1a45f2283c6fe22413e21b388a44ca34c2de9b28)), closes [#1559](https://github.com/Viren070/AIOStreams/issues/1559)
* **web:** move focus through a scrolled box before leaving it ([c6c52a1](https://github.com/Viren070/AIOStreams/commit/c6c52a165586c453a7001fca180a1f461f600495))
* **web:** name the badge summary's plural counts ([69b1a66](https://github.com/Viren070/AIOStreams/commit/69b1a661211ae2ca212891cedd1da2c41e66c19f))
* **web:** offer version fields only on servers that send them ([f142a47](https://github.com/Viren070/AIOStreams/commit/f142a4740550a1afafa89a445031045b10b62759))
* **web:** open drawers below the desktop app's window buttons ([226dd06](https://github.com/Viren070/AIOStreams/commit/226dd0682f39f583bbb8769bd7d6eb101f9539ff)), closes [#1548](https://github.com/Viren070/AIOStreams/issues/1548)
* **web:** open the version list with nothing focused on touch screens ([7bb7a63](https://github.com/Viren070/AIOStreams/commit/7bb7a63a3374a7db990c2a68404177b2716b4faf))
* **web:** paint the Android app's root in the page colour outside the player ([b5eeea3](https://github.com/Viren070/AIOStreams/commit/b5eeea37d34c7d107f037cab3855e57597064b8f)), closes [#1589](https://github.com/Viren070/AIOStreams/issues/1589)
* **web:** paint the page's scrollbar in the page colour ([930e8a0](https://github.com/Viren070/AIOStreams/commit/930e8a0464625cd797f75a5761c84633372c8753))
* **web:** pick the following hero's card on pointer moves, not enters ([754a4d1](https://github.com/Viren070/AIOStreams/commit/754a4d1983083198b9bd283e3a56060571bb6bb8))
* **web:** play a version's own address rather than the stream route ([fc8e554](https://github.com/Viren070/AIOStreams/commit/fc8e554c3b9fa6e1f971a6ffeca2e55f6d99b4aa))
* **web:** read buffered ranges from one snapshot ([10f9382](https://github.com/Viren070/AIOStreams/commit/10f9382bb64a3d2d7e06bbbb87ac7eda8d0ac79d))
* **web:** remember the subtitle type picked for a show ([657980e](https://github.com/Viren070/AIOStreams/commit/657980e0f7f9d17ad6c5f80a25df732fd1368300)), closes [#1617](https://github.com/Viren070/AIOStreams/issues/1617)
* **web:** return focus to a card after a dialog its menu opened ([ae8e7e5](https://github.com/Viren070/AIOStreams/commit/ae8e7e58a70aa3db70ef56e7e738bd38bb1bd588))
* **web:** return nothing from the calendar agenda's scroll ([3b54f0f](https://github.com/Viren070/AIOStreams/commit/3b54f0fbef47cffd248d45b5a4e970ff045fcd2a))
* **web:** reword the audio help for remembering picks per show ([3d4bcb6](https://github.com/Viren070/AIOStreams/commit/3d4bcb67a5181aaf492102d1ae168895b63df1f6))
* **web:** send a pending settings save before reading them back ([da601ca](https://github.com/Viren070/AIOStreams/commit/da601ca8d6e974e83326816d5d78f92508d59784))
* **web:** send a segment already skipped as offered ([8263f0a](https://github.com/Viren070/AIOStreams/commit/8263f0ac45b0e2efc6991712c582427d0867f7d4))
* **web:** size the shut TV rail's buttons to its icons ([ef055dc](https://github.com/Viren070/AIOStreams/commit/ef055dc32d35f2f87620fe1b27bd8f58453989c1))
* **web:** skip the navigation when a key press starts focus on a page ([6ffeab3](https://github.com/Viren070/AIOStreams/commit/6ffeab314b220f6c0cb5411276a6c4405bb37ad3))
* **web:** start Favourites on its first poster ([1c8ec8c](https://github.com/Viren070/AIOStreams/commit/1c8ec8cc0a4e244d72958bbbd2887ff94b46f309)), closes [#1550](https://github.com/Viren070/AIOStreams/issues/1550)
* **web:** start on Home after switching users or signing out ([b581499](https://github.com/Viren070/AIOStreams/commit/b5814996c628cb5b61846c6fb0a3da80ae8e6ec5)), closes [#1556](https://github.com/Viren070/AIOStreams/issues/1556)
* **web:** stop rejoining the last party when the app opens ([3f6e28a](https://github.com/Viren070/AIOStreams/commit/3f6e28a34c95b0e52c4f76b7a640e641ed3b64f0)), closes [#1549](https://github.com/Viren070/AIOStreams/issues/1549)
* **web:** take a party player's position from its soonest report ([1796aa0](https://github.com/Viren070/AIOStreams/commit/1796aa08a98889a0139384b9961560343c500e98))
* **web:** take Back in the profile PIN prompt ([b85c428](https://github.com/Viren070/AIOStreams/commit/b85c428d66e997cb96b0606c5bbddcad78e3802a)), closes [#1616](https://github.com/Viren070/AIOStreams/issues/1616)
* **web:** tie the item backdrop's fade to the image that loaded ([0c8b2f0](https://github.com/Viren070/AIOStreams/commit/0c8b2f0ec97696963b7e765b0a2af6a228ca92e5)), closes [#1553](https://github.com/Viren070/AIOStreams/issues/1553)
* **web:** treat a dialog holding focus itself as nothing focused for key moves ([9e7b84c](https://github.com/Viren070/AIOStreams/commit/9e7b84c6b9743261f9a6c7f1a60b3d0756212152))
* **web:** write single watched counts as whole plural messages ([d40f1e0](https://github.com/Viren070/AIOStreams/commit/d40f1e06039e631f1e1a0898c3bdf761733a642b))


### Performance Improvements

* **core:** index shared records' tags and refs in memory ([ec85729](https://github.com/Viren070/AIOStreams/commit/ec85729f691dd28f2b75ecc6714f8cf30caa3413))
* **core:** reject values that can't be encrypted before parsing them ([1565c5e](https://github.com/Viren070/AIOStreams/commit/1565c5eb1b52ba7d754b1fa33a6f87852b1ccdcd))
* **native:** convert thumbnails straight to JPEG YCbCr ([2fe4fe1](https://github.com/Viren070/AIOStreams/commit/2fe4fe1d7cfd04859dffa74c01c0b935639d779d))
* **native:** fetch several keyframes at once for thumbnails ([4a67d31](https://github.com/Viren070/AIOStreams/commit/4a67d314ed9ef185752e5f570613e67e64f1d0ec))
* **native:** fetch the next thumbnail's keyframe while one renders ([41d2ecc](https://github.com/Viren070/AIOStreams/commit/41d2eccfcdef127526c39f2d141ac69eb244d5cc))
* **native:** size keyframe reads from recent keyframe sizes ([ea1c4ca](https://github.com/Viren070/AIOStreams/commit/ea1c4cadbe40f30571c33a8dddaf81efd51a1ee3))
* **web:** fade cards and artwork in only when on screen ([4e094f3](https://github.com/Viren070/AIOStreams/commit/4e094f385646daedd063215dd5510854b5fe8df5))
* **web:** find glide layers among a box's children ([131fbfd](https://github.com/Viren070/AIOStreams/commit/131fbfd98f51174107e9008a919923ee176d0a75))
* **web:** reuse the subtitle matcher's curves ([484887d](https://github.com/Viren070/AIOStreams/commit/484887dc45c2153e1645be8a449e8c24e4529d6a))
* **web:** save a query's answer once it stops changing ([ab1d274](https://github.com/Viren070/AIOStreams/commit/ab1d27459b1c35abf0f7a3a3f76ab8c9e226c135))

## [2.36.0](https://github.com/Viren070/AIOStreams/compare/v2.35.9...v2.36.0) (2026-10-12)


### Features

* **android:** add an ExoPlayer engine ([764da86](https://github.com/Viren070/AIOStreams/commit/764da86a4b82d5ace8caa42490a57122700f90bc))
* **android:** add the Android app ([2132721](https://github.com/Viren070/AIOStreams/commit/21327210619cdbb5c3f7fe3b35fc958341e30ac3))
* **android:** pass surround audio through by what the output reports ([6cc6828](https://github.com/Viren070/AIOStreams/commit/6cc6828e1afeb49773bf7244445d241e8340085a))
* **android:** run voice search in the app ([cf0939c](https://github.com/Viren070/AIOStreams/commit/cf0939ca54d3c5946c92dc0ec593940aaa591ad8))
* **dashboard:** add a media info page ([b94647c](https://github.com/Viren070/AIOStreams/commit/b94647c26d9207823ff11b03de2832ad812608f6))
* **db:** add the media info tables ([ac93a93](https://github.com/Viren070/AIOStreams/commit/ac93a93822ad0523de32b4883d43ebe7a804806a))
* **docker:** ship a minimal ffprobe ([472def3](https://github.com/Viren070/AIOStreams/commit/472def37da5a9ee55f66f27b2cabe9badf0d9cad))
* **frontend:** list every device the app runs on under Save & Install ([6b33433](https://github.com/Viren070/AIOStreams/commit/6b33433a952766791e39551ce957f86cd6a3e523))
* **jellyfin-web:** add {scheme} to the player link ([9db03c5](https://github.com/Viren070/AIOStreams/commit/9db03c542df26f7d04fde93965a04c2ace468835))
* **jellyfin-web:** add a Cache settings tab ([f9c38fe](https://github.com/Viren070/AIOStreams/commit/f9c38fe09ad7c557a68ef4fc3d7cb56880bf1b11))
* **jellyfin-web:** add Android players to the player choice ([cebbc23](https://github.com/Viren070/AIOStreams/commit/cebbc2343f8a71e3e90114d3efc56753c99bdf97))
* **jellyfin-web:** add Android players to the player choice ([26a3050](https://github.com/Viren070/AIOStreams/commit/26a30502ffd6287383286725882a5b998ee5af0e))
* **jellyfin-web:** add Original language and a default-track switch to the audio settings ([4687ea2](https://github.com/Viren070/AIOStreams/commit/4687ea27ef14289103d6c68c8df82458b18f608f))
* **jellyfin-web:** add subtitle files by dropping or picking them ([76d7116](https://github.com/Viren070/AIOStreams/commit/76d711697a9687dab0fbf0be1daa575bd4063664))
* **jellyfin-web:** add webOS and Tizen hosts ([68241bf](https://github.com/Viren070/AIOStreams/commit/68241bf687e009a4df1dffb27a24b36f2d162d32))
* **jellyfin-web:** ask whether anyone is still watching before playing on ([cebbc23](https://github.com/Viren070/AIOStreams/commit/cebbc2343f8a71e3e90114d3efc56753c99bdf97))
* **jellyfin-web:** ask whether anyone is still watching before playing on ([2d52201](https://github.com/Viren070/AIOStreams/commit/2d52201b9b3f95e10a63692f2c4c5b4e8419d4c3))
* **jellyfin-web:** block the webOS screensaver while the video plays ([cebbc23](https://github.com/Viren070/AIOStreams/commit/cebbc2343f8a71e3e90114d3efc56753c99bdf97))
* **jellyfin-web:** block the webOS screensaver while the video plays ([340818f](https://github.com/Viren070/AIOStreams/commit/340818fbf595a4888467df65d08838f6bbac4375))
* **jellyfin-web:** describe desktop playback failures from mpv's http error ([21f24bf](https://github.com/Viren070/AIOStreams/commit/21f24bfd4fb0b2a0edfc79474c9219afc02b3cf6))
* **jellyfin-web:** download movies, episodes and seasons ([3ad7fad](https://github.com/Viren070/AIOStreams/commit/3ad7fad41787e8ed40895f4669198a7e54e00753))
* **jellyfin-web:** hand downloads to the Jellyfin Android app ([3a31b1f](https://github.com/Viren070/AIOStreams/commit/3a31b1f198fb1f14a130e873f56efd3c5212cd7d))
* **jellyfin-web:** hand the Android app's player the episodes that follow ([cebbc23](https://github.com/Viren070/AIOStreams/commit/cebbc2343f8a71e3e90114d3efc56753c99bdf97))
* **jellyfin-web:** hand the Android app's player the episodes that follow ([25e6f6f](https://github.com/Viren070/AIOStreams/commit/25e6f6f0b7719a0500ff569de4a19da2f4d57de6))
* **jellyfin-web:** list films on the calendar ([05863cb](https://github.com/Viren070/AIOStreams/commit/05863cbb4a5889a8054ef8e8b0a8f46c3524a807))
* **jellyfin-web:** look up the next episode's versions before its prompt ([cebbc23](https://github.com/Viren070/AIOStreams/commit/cebbc2343f8a71e3e90114d3efc56753c99bdf97))
* **jellyfin-web:** look up the next episode's versions before its prompt ([fe2a9dd](https://github.com/Viren070/AIOStreams/commit/fe2a9dd00579cdc5a841df4c18fd24df6cb9250c))
* **jellyfin-web:** play finished downloads from their files ([d377c50](https://github.com/Viren070/AIOStreams/commit/d377c501c0d46f4d30bce4d9f35a2d83918de22f))
* **jellyfin-web:** play through AVPlay on Samsung TVs ([71c8c85](https://github.com/Viren070/AIOStreams/commit/71c8c85fc6e0aee3b1cf251c6b436797bb1a51df))
* **jellyfin-web:** redesign server picker ([cebbc23](https://github.com/Viren070/AIOStreams/commit/cebbc2343f8a71e3e90114d3efc56753c99bdf97))
* **jellyfin-web:** redesign server picker ([8c24862](https://github.com/Viren070/AIOStreams/commit/8c248623c0bd99e754865f97c2926167d4f998b1))
* **jellyfin-web:** refresh watch state on the server socket's pushes ([cebbc23](https://github.com/Viren070/AIOStreams/commit/cebbc2343f8a71e3e90114d3efc56753c99bdf97))
* **jellyfin-web:** refresh watch state on the server socket's pushes ([db18973](https://github.com/Viren070/AIOStreams/commit/db189732477b3435cea49554ebc5ad91fc1565e4))
* **jellyfin-web:** remember audio and subtitle picks per show ([cebbc23](https://github.com/Viren070/AIOStreams/commit/cebbc2343f8a71e3e90114d3efc56753c99bdf97))
* **jellyfin-web:** remember audio and subtitle picks per show ([3926dda](https://github.com/Viren070/AIOStreams/commit/3926ddad5b10e1e2ef1703da3b4cd49975b56898))
* **jellyfin-web:** replace the external player link with a player choice ([3578bd3](https://github.com/Viren070/AIOStreams/commit/3578bd32e8c14cbc4b908e28b2a51ced4e2e05a6))
* **jellyfin-web:** save pages and artwork on the device ([bb28b3b](https://github.com/Viren070/AIOStreams/commit/bb28b3b84d6f982d5785e6c95b1c45da42d66e00))
* **jellyfin-web:** show filler and recap marks and skip them when playing on ([cebbc23](https://github.com/Viren070/AIOStreams/commit/cebbc2343f8a71e3e90114d3efc56753c99bdf97))
* **jellyfin-web:** show filler and recap marks and skip them when playing on ([451321c](https://github.com/Viren070/AIOStreams/commit/451321c422a69b646817046de091db241528ac84))
* **jellyfin-web:** start the desktop players on the server's default tracks ([fb4ded4](https://github.com/Viren070/AIOStreams/commit/fb4ded4ac2f8b78b7efa3a3bf90cb5ab22f2ff39))
* **jellyfin-web:** switch audio tracks the video element lists ([cebbc23](https://github.com/Viren070/AIOStreams/commit/cebbc2343f8a71e3e90114d3efc56753c99bdf97))
* **jellyfin-web:** switch audio tracks the video element lists ([f5a76a9](https://github.com/Viren070/AIOStreams/commit/f5a76a949a76ba38076906a76a15e7e0a42d0b0b))
* **jellyfin-web:** use relative asset paths in the standalone build ([ca58c71](https://github.com/Viren070/AIOStreams/commit/ca58c71251ffd3aba1ef12bbcfcaa5813822e217))
* **jellyfin:** add ordered audio and subtitle language lists ([7df1d5f](https://github.com/Viren070/AIOStreams/commit/7df1d5f7a771c53af40425236851bd56dfad975c))
* **jellyfin:** add watchlisted shows and films to the calendar ([f5abba0](https://github.com/Viren070/AIOStreams/commit/f5abba05d5b503250989b321d4f12f0b5f933e3e))
* **jellyfin:** answer search hints from LumiereDB or Cinemeta ([03ef417](https://github.com/Viren070/AIOStreams/commit/03ef41737acbbf2a8a9641ca352c6d291c38614c))
* **jellyfin:** ask a locked user's own session for its PIN on a switch ([296bc7e](https://github.com/Viren070/AIOStreams/commit/296bc7ef01413f926005f6109351597b261f4d94))
* **jellyfin:** fill a version's tracks from stored probes on play ([ba78352](https://github.com/Viren070/AIOStreams/commit/ba7835290f747bb9f3a39a2d395af0b3b2fb8720))
* **jellyfin:** keep a user separate, on a sign-in address of their own ([0b1fe3b](https://github.com/Viren070/AIOStreams/commit/0b1fe3b0c2c1c91b31dd239f97c1dd47b24f1f1d))
* **jellyfin:** mark filler and recap episodes ([e17da78](https://github.com/Viren070/AIOStreams/commit/e17da78d347e645f070d615f5c28106faac7839c))
* **jellyfin:** rank subtitle tracks by type ([d37af67](https://github.com/Viren070/AIOStreams/commit/d37af67e46ce9b8180250a19ce92bf4c61863e6f)), closes [#1485](https://github.com/Viren070/AIOStreams/issues/1485)
* **jellyfin:** read named trailers and video links ([52c9490](https://github.com/Viren070/AIOStreams/commit/52c949084f74f39ee3d98e8bec63d984f327bc31))
* **media-info:** add a tags list to audio tracks ([6ff91b8](https://github.com/Viren070/AIOStreams/commit/6ff91b8737c26da71ccbfbedaf615e223323e0aa)), closes [#1443](https://github.com/Viren070/AIOStreams/issues/1443)
* **media-info:** fill stream details from stored probes ([5c8b38d](https://github.com/Viren070/AIOStreams/commit/5c8b38dbc11fa7cbf349932d254bdda75dc022a2))
* **media-info:** probe played files with ffprobe ([d0f43a3](https://github.com/Viren070/AIOStreams/commit/d0f43a3a1b3b7bf1e7bf011f57798b4ef7640ed9))
* **media-info:** serve stored media info to other instances ([57d0156](https://github.com/Viren070/AIOStreams/commit/57d0156030ed25642b4233ab513ed5899fabbefa))
* **media-info:** store what StremThru and RemuxDB report ([64aaffd](https://github.com/Viren070/AIOStreams/commit/64aaffd98efe3aaa1c2ae5e229a99404d29ed28b))
* **parser:** read more stream details from behaviorHints ([d56784e](https://github.com/Viren070/AIOStreams/commit/d56784ed024a8bb618a2c94f280f25a5616fc0b8))
* **parser:** read stream duration from behaviorHints.duration ([0b9b655](https://github.com/Viren070/AIOStreams/commit/0b9b655353fce57333f81bfbcf239b1e05dcfe00)), closes [#1340](https://github.com/Viren070/AIOStreams/issues/1340)
* **presets:** parse the torrent file and title where addons name them ([4a27d2b](https://github.com/Viren070/AIOStreams/commit/4a27d2b5bdaaaafc90ffc4f5c09c9236d27e78dd))
* **proxy:** name a trusted stream's release in its proxy token ([c3cedcf](https://github.com/Viren070/AIOStreams/commit/c3cedcfe5b0f6b6227a15e92808b32f39952c586))
* **remuxdb:** contribute and match Prowlarr and NZBHydra results via the indexer info URL ([#1450](https://github.com/Viren070/AIOStreams/issues/1450)) ([a046b0e](https://github.com/Viren070/AIOStreams/commit/a046b0ebb2e410cc50457fe6cd204b3870daeba8))
* **remuxdb:** contribute stored probes ([253cea2](https://github.com/Viren070/AIOStreams/commit/253cea295619f1460adb5c29407ae64da0e9c856))
* **remuxdb:** enable contributing by default ([99b6dc3](https://github.com/Viren070/AIOStreams/commit/99b6dc3f907490ffa9e24eeb6c1f008609f1867c))
* **remuxdb:** look streams up by default ([99b6dc3](https://github.com/Viren070/AIOStreams/commit/99b6dc3f907490ffa9e24eeb6c1f008609f1867c))
* **remuxdb:** turn contributing off by default ([b0e6e9d](https://github.com/Viren070/AIOStreams/commit/b0e6e9dc493ea4bf36ec6bd55295bb4d4d804713))
* **tv:** add a boot script for old TVs and startup errors ([81ef44c](https://github.com/Viren070/AIOStreams/commit/81ef44cabaf7f996b3312119feb74512e602c123))
* **tv:** build the Tizen package unsigned ([82e7ac3](https://github.com/Viren070/AIOStreams/commit/82e7ac33523b8333b33484d3bd40ffdcf7ed782e))
* **tv:** package the standalone web app for webOS and Tizen ([915b925](https://github.com/Viren070/AIOStreams/commit/915b9251bd0b86b9fdc7bdf09f56db657fae0d1b))
* **ui:** add a right-side sheet to the modal ([74b41b9](https://github.com/Viren070/AIOStreams/commit/74b41b9b535946b3377fa12531b1e91072a14d57))
* **ui:** leave a zero decimal off formatBytes ([90dfa0b](https://github.com/Viren070/AIOStreams/commit/90dfa0b808b3ed733e6ed5494d414b5e75a8a285))
* **watch-state:** date a stop that arrives late by LastPlayedDate ([b02a09c](https://github.com/Viren070/AIOStreams/commit/b02a09cb36aef73f2e57297792b5b41abab40166))
* **web:** add a Dolby Vision switch that plays the HDR10 picture instead ([e27353e](https://github.com/Viren070/AIOStreams/commit/e27353e9883eb8ff5ef62fa11e821bfbe30c489b))
* **web:** add a follow hero that keeps its artwork in the top corner ([5fe6e6d](https://github.com/Viren070/AIOStreams/commit/5fe6e6d81cc57b134db653e48827a49e6c98a8ce))
* **web:** add a frame-rate matching setting on Android TVs ([9f3832c](https://github.com/Viren070/AIOStreams/commit/9f3832ce229825b4a8097a53ab220628ddd59baa))
* **web:** add a solid navigation bar background and put navigation settings in one card ([1cb3cf0](https://github.com/Viren070/AIOStreams/commit/1cb3cf058d43196a7ab9dd2672720428ecc8cfbc))
* **web:** add a tooltip to the rating button ([03554dc](https://github.com/Viren070/AIOStreams/commit/03554dc4c2797a2e2882d12967967e52a02aec0c))
* **web:** add a touch rail for wide touch screens ([2744be1](https://github.com/Viren070/AIOStreams/commit/2744be19c177a1ca9ed98257cbb364bd6b323e5b))
* **web:** add a trailer player and a sheet of named trailers ([b1c84c1](https://github.com/Viren070/AIOStreams/commit/b1c84c17ab15cdd371e0dc1a29dacc3a0fee4714))
* **web:** add a tunneled playback setting on Android TVs ([433d8e2](https://github.com/Viren070/AIOStreams/commit/433d8e2cee726f9c958f400b6226e839101d0e5a))
* **web:** add a TV layout ([454db91](https://github.com/Viren070/AIOStreams/commit/454db91dc8154e6b3973885427bf8dc01c3fbef9))
* **web:** add a voice search button on Android TVs ([46ef56f](https://github.com/Viren070/AIOStreams/commit/46ef56fe5dc5744340bc3e1c5eb433bec7ce8530))
* **web:** add an Android app section to the settings ([be699af](https://github.com/Viren070/AIOStreams/commit/be699affd7273a491314d883b5bb07f13da107f0))
* **web:** add an Automatic player engine and make it the default ([2549a50](https://github.com/Viren070/AIOStreams/commit/2549a50f2a3433c295ad7cb0bc14c549afadb931))
* **web:** add an episode list to the player ([34e808b](https://github.com/Viren070/AIOStreams/commit/34e808b2cfc7c0a7f8e90dec6b149e611dd314f8)), closes [#1462](https://github.com/Viren070/AIOStreams/issues/1462)
* **web:** add an only-on-Wi-Fi download setting for the Android app ([20613bd](https://github.com/Viren070/AIOStreams/commit/20613bd6213a8d2f5c3d2612d5479c4f77ba2026))
* **web:** add data-nav-exit focus boxes ([83e09ab](https://github.com/Viren070/AIOStreams/commit/83e09abee29b42fceff18cc4e8e4b5b11fd75a48))
* **web:** add data-ui hooks to the parts that had none ([7555445](https://github.com/Viren070/AIOStreams/commit/755544587cc5c42dddb8559514fc75e4f9e37325))
* **web:** add floating and corner side rails ([35533ed](https://github.com/Viren070/AIOStreams/commit/35533ed3315ddf50a1038bdeea0d244704d6b622))
* **web:** add picture-in-picture and background playback settings for the Android app ([c400399](https://github.com/Viren070/AIOStreams/commit/c40039938eba71610ef1a6a3026f7c65fb42b2cb))
* **web:** allow the following hero on TVs ([2f2fba5](https://github.com/Viren070/AIOStreams/commit/2f2fba5e0fedd943f2addc349177deba1ad2d075))
* **web:** ask who's watching when the app opens ([2c02c13](https://github.com/Viren070/AIOStreams/commit/2c02c1391e5d5841f8b8e09fc3c3fc7b0f326053))
* **web:** blur liquid glass without its bend while it resizes ([fb6a4bd](https://github.com/Viren070/AIOStreams/commit/fb6a4bdd630f7989a8b18b63fa0a12a2dfdaa510))
* **web:** bring the page to its top for focus in the item header ([dc6a50b](https://github.com/Viren070/AIOStreams/commit/dc6a50b3829b052bac00e0abb1561b4be4dfe47f))
* **web:** choose the Android app's player engine ([0bef3a4](https://github.com/Viren070/AIOStreams/commit/0bef3a4f4686e78445c275b18063af8ec5906dc6))
* **web:** crossfade the home hero's titles with a swipe ([93d4407](https://github.com/Viren070/AIOStreams/commit/93d44072c2ce7a1b9528a1c7c6bb1870094e7461))
* **web:** draw ExoPlayer's statistics over the player ([4098e26](https://github.com/Viren070/AIOStreams/commit/4098e26988cebde9e92eff1d7e1a586fab849878))
* **web:** drop copying stream links on TVs ([6254b27](https://github.com/Viren070/AIOStreams/commit/6254b27cd02c8e0b1bed0bed8e299df8881a01a0))
* **web:** drop downloads on Android TV ([87fabc4](https://github.com/Viren070/AIOStreams/commit/87fabc471c66cc62a18bf90178f658992efdd14c))
* **web:** drop the follow hero's buttons on TVs ([7e50285](https://github.com/Viren070/AIOStreams/commit/7e50285682d6cd0c75ebb75d7da084fb0c9ec07f))
* **web:** drop the Shortcuts settings tab on TVs ([61b6f8b](https://github.com/Viren070/AIOStreams/commit/61b6f8b2629686593fd74ef6e63a5c415c8d69b4))
* **web:** drop the versions filter on TVs ([62b0cd3](https://github.com/Viren070/AIOStreams/commit/62b0cd3fe414b745b3a142029ebf3dfb5222beae))
* **web:** enter a focus group from outside at the start of its row ([2e9a4f0](https://github.com/Viren070/AIOStreams/commit/2e9a4f087cd62782abbcaadbc6d8d5568a7bd5b6))
* **web:** export the watch history through the Android app ([e5e6830](https://github.com/Viren070/AIOStreams/commit/e5e6830d09b9610b5928a7b4a73b92dd2527c505))
* **web:** fill focused list rows instead of outlining them ([6f0a4a3](https://github.com/Viren070/AIOStreams/commit/6f0a4a3327beaa801f6101a3ddc20cae51331614))
* **web:** fit the sign-in pickers to a remote ([d5a34cf](https://github.com/Viren070/AIOStreams/commit/d5a34cf987326e6a90dbec85ffeec134863577ae))
* **web:** float a TV's top bar over the page on glass ([231101f](https://github.com/Viren070/AIOStreams/commit/231101f0089f06c3a1bdcf9c86dec95240f093b6))
* **web:** focus an item page's Play when keys open it ([d05c1ef](https://github.com/Viren070/AIOStreams/commit/d05c1efd0b5a35e75ec39982ec8e34dc67c1490c))
* **web:** focus the first item on Select with nothing focused ([e07653e](https://github.com/Viren070/AIOStreams/commit/e07653eb2520a935850acf96fd79d2e3cfc306bd))
* **web:** give liquid glass a wider, stronger rim and edge highlights ([2e0b379](https://github.com/Viren070/AIOStreams/commit/2e0b379a2c3801c50f8345e3b5b1e2cb4cd217c8))
* **web:** give the Android and Android TV apps their own client names ([3fc3502](https://github.com/Viren070/AIOStreams/commit/3fc3502565ca582739c05e742d91f0b1b7f2d5e4))
* **web:** glide keyed scrolls on a spring of our own ([f7710b1](https://github.com/Viren070/AIOStreams/commit/f7710b12a00ff2404135cf92f2e7224cca9a296c))
* **web:** hear back from external players in the Android app ([73138d6](https://github.com/Viren070/AIOStreams/commit/73138d6a605428370dc36b7cbded8f3a803538d4))
* **web:** hide an episode's buttons on TVs and add Details to its menu ([13340e3](https://github.com/Viren070/AIOStreams/commit/13340e3418116c6ca060cb048c014d939347e59d))
* **web:** hide external links and skip the hero's dots on TVs ([f11a7c5](https://github.com/Viren070/AIOStreams/commit/f11a7c5ab34dcd49972c12f9cbe567e41a9a06f4))
* **web:** hide scrollbars on TVs ([4b98f25](https://github.com/Viren070/AIOStreams/commit/4b98f2559a81d02baf8b67c7c08db33bb5271454))
* **web:** hide the player's controls on Back before leaving on a TV ([a6b5424](https://github.com/Viren070/AIOStreams/commit/a6b5424d005efabec45bec7682098d42a716c87e))
* **web:** keep a show's Play button in place while its next episode loads ([bf5e3cd](https://github.com/Viren070/AIOStreams/commit/bf5e3cd5dcae510fea1e4cf053e56bf0f5b670fd))
* **web:** keep subtitles above the player's controls while they show ([19a0d62](https://github.com/Viren070/AIOStreams/commit/19a0d622a8faea41e33c25fdf9d5526c0da245a6))
* **web:** land focus where it last was in rows, grids and lists ([712f2fc](https://github.com/Viren070/AIOStreams/commit/712f2fcdb884e11a5f77d1a462300b8d9904b922))
* **web:** leave volume out of the player on TVs and touch screens ([273140a](https://github.com/Viren070/AIOStreams/commit/273140a0160e39a2eaf37c0fea120ba4958c3a07))
* **web:** let a held key's action run until the key is let go ([201d55e](https://github.com/Viren070/AIOStreams/commit/201d55e188f7a89c80571ff8e8c48904865d1ed0))
* **web:** list only the user's subtitle languages in the subtitle menu ([0afe744](https://github.com/Viren070/AIOStreams/commit/0afe74400f59c535f4ec9a871579cb5d4172543f)), closes [#1490](https://github.com/Viren070/AIOStreams/issues/1490)
* **web:** list versions in a drawer over the player and on short screens ([957fc44](https://github.com/Viren070/AIOStreams/commit/957fc441da5d26632f5004f9d189b6e53d321503))
* **web:** list versions in a side sheet over the player ([6510fc7](https://github.com/Viren070/AIOStreams/commit/6510fc788bc9b529c83679d1e77e2571dc6acaf4))
* **web:** mark a focused settings tab on its sliding marker ([f5bec52](https://github.com/Viren070/AIOStreams/commit/f5bec52235fb090f01e26d884af36c0374ef97c6))
* **web:** mark webOS and Tizen as TVs ([cd01056](https://github.com/Viren070/AIOStreams/commit/cd01056ba4bebd130c2b41e57b79c0e6f6dd01d7))
* **web:** offer a ready update in a dialog on TVs ([6bbe727](https://github.com/Viren070/AIOStreams/commit/6bbe727487c6358d67fa3d96be6a62a68b9a86a1))
* **web:** offer the other engine on the Android app's error screen ([1e63e1e](https://github.com/Viren070/AIOStreams/commit/1e63e1e40fa7210dbfdc264c1965965dc505e6bd))
* **web:** open a TV's keyboard on Select rather than on focus ([bd9ad67](https://github.com/Viren070/AIOStreams/commit/bd9ad679ba26a034e267b99bea5ea5b473a7ccb3))
* **web:** open a user's own address on their sign-in ([2e48202](https://github.com/Viren070/AIOStreams/commit/2e482020b6b9e07166808cbc8d76a458237dad78))
* **web:** play full screen in landscape in the Android app ([58a6550](https://github.com/Viren070/AIOStreams/commit/58a65508286218274ae682e90899b1ff67d96d7e))
* **web:** play full screen on tablets in the app ([beee186](https://github.com/Viren070/AIOStreams/commit/beee186d02697a6b82ffb769841a7f32b5dc477d))
* **web:** press a showing skip button on Select ([05a6079](https://github.com/Viren070/AIOStreams/commit/05a607916af5f8d88ccb05987cc9fa9230bdfdc4)), closes [#1477](https://github.com/Viren070/AIOStreams/issues/1477)
* **web:** put a TV's keyboard away on its own Enter ([439c860](https://github.com/Viren070/AIOStreams/commit/439c8601e6557f5531a7e0cf55c51e735f701660))
* **web:** remove a recent search from its context menu ([4565884](https://github.com/Viren070/AIOStreams/commit/456588426f0ab077ae3bb13e11216ca00468babb))
* **web:** reuse the server's kept version list in the player ([edac5c2](https://github.com/Viren070/AIOStreams/commit/edac5c2ef161ef88a03e8c6a994e7f6c30015e48)), closes [#1488](https://github.com/Viren070/AIOStreams/issues/1488)
* **web:** rework the player's controls ([bb9b11f](https://github.com/Viren070/AIOStreams/commit/bb9b11ff148ee0a00defd7da9f2ee4b7ae12646f))
* **web:** run a button's hold action on a held Select ([e4b2452](https://github.com/Viren070/AIOStreams/commit/e4b2452eb19323caf7dabbfffafde59598d7fefb))
* **web:** say which picture fit the button picked ([3902c74](https://github.com/Viren070/AIOStreams/commit/3902c74a9f6a4d051a4cb5c2fc6936ce337904f7))
* **web:** scroll to the top when the rotating hero takes focus ([c098b24](https://github.com/Viren070/AIOStreams/commit/c098b24553e0865faf8da5781479bc9e62bbbb05))
* **web:** seek with a double tap and swipe for brightness and volume on touch ([d1d51a6](https://github.com/Viren070/AIOStreams/commit/d1d51a67e7a63e9589779808354f6f58cdeaeb2e))
* **web:** send Back into a TV's navigation from the pages it leads to ([36f1b2f](https://github.com/Viren070/AIOStreams/commit/36f1b2f389d6999fb31eee42ea060b4bbf3294db))
* **web:** send the backdrop as now-playing artwork ([3dae86e](https://github.com/Viren070/AIOStreams/commit/3dae86eb60444feddb521c5cf298419ae9b98745))
* **web:** show the display's HDR types and the Dolby Vision route in ExoPlayer's statistics ([c23dc88](https://github.com/Viren070/AIOStreams/commit/c23dc8810629a31ba6e361111ac940a3339f3adc))
* **web:** show the passthrough switch in the Android app ([76bf5de](https://github.com/Viren070/AIOStreams/commit/76bf5deadcb320ebfb759f6551be5406471e575a))
* **web:** show the picture-in-picture setting only where the device has it ([65e7798](https://github.com/Viren070/AIOStreams/commit/65e779858f5debe537825f868c8e752f8b1347cf))
* **web:** show the player's controls on Up and Down on TVs ([29ddbbd](https://github.com/Viren070/AIOStreams/commit/29ddbbd4df15f3240e60fee28cefb695d77252ca))
* **web:** show where a run of skips is headed on the seek bar ([ea29cff](https://github.com/Viren070/AIOStreams/commit/ea29cff5a0770416971465c9f7c22c247e8f94d7)), closes [#1478](https://github.com/Viren070/AIOStreams/issues/1478)
* **web:** skip row headers and hide minor buttons on TVs ([c83f694](https://github.com/Viren070/AIOStreams/commit/c83f694162203a54bb451aa121379518b9c57520))
* **web:** slide a TV's top bar away while focus is in the following hero's rows ([3c5fa80](https://github.com/Viren070/AIOStreams/commit/3c5fa80538640e25e9f043d2de1b4667e2b8b059))
* **web:** start Discover's focus on its first card ([fc794c9](https://github.com/Viren070/AIOStreams/commit/fc794c9ba328ab83bdc397ef10c7be9ee3a80c4d))
* **web:** start the version picker on the first version for keys ([209e0fe](https://github.com/Viren070/AIOStreams/commit/209e0fea42f11b038831167a1419dab4cfb1fc95))
* **web:** step through the TV hero's titles with Left and Right ([039afbc](https://github.com/Viren070/AIOStreams/commit/039afbc004026a961bc33bd5c201e3ae3116ecf1))
* **web:** suggest titles from search hints while typing ([9f36d38](https://github.com/Viren070/AIOStreams/commit/9f36d38c4ceb92309834c647ec979ddab9748367)), closes [#1491](https://github.com/Viren070/AIOStreams/issues/1491)
* **web:** take ordered audio and subtitle language lists ([fe8b99c](https://github.com/Viren070/AIOStreams/commit/fe8b99cd2da1e5c4f637f7a0ab741fb6d6d46844))
* **web:** take the Android app's Back ([fb93b47](https://github.com/Viren070/AIOStreams/commit/fb93b47ee602c1b1b0a0fb1d8186f9e3f5f77564))
* **web:** thicken card focus rings on TVs ([56bf856](https://github.com/Viren070/AIOStreams/commit/56bf856416eafbf7eed79c68766dab152cb9eb23))
* **web:** toggle playback with Enter on the seek bar ([42a6d41](https://github.com/Viren070/AIOStreams/commit/42a6d411f461791fff2b6e2fb8d6cb08532c49eb)), closes [#1474](https://github.com/Viren070/AIOStreams/issues/1474)
* **web:** toggle the player's controls with a tap ([5d5df5e](https://github.com/Viren070/AIOStreams/commit/5d5df5e04ee09f6c920c51b9a953a2fa22b132d2))
* **web:** wrap focus across card grid rows ([ba46baa](https://github.com/Viren070/AIOStreams/commit/ba46baa22e9a32d3b717c4afd16481db67146dbf))


### Bug Fixes

* **cache:** drop a buffered sql write on delete ([c2e6bdd](https://github.com/Viren070/AIOStreams/commit/c2e6bdd3e0803979f5daf30ca6e9efc12b2aad51))
* **core:** drop "Usenet" from the built-in usenet service's known names ([28fa990](https://github.com/Viren070/AIOStreams/commit/28fa990d0f33eaa5c18ebb1e648d6fb2ca121812))
* **core:** only type a stream as external when it has no url ([0f8a13d](https://github.com/Viren070/AIOStreams/commit/0f8a13de0c2cefff5954b81cd42c3aa84b520a16)), closes [#1375](https://github.com/Viren070/AIOStreams/issues/1375)
* **core:** trust a confirmed-empty media probe over a stale guess ([#1437](https://github.com/Viren070/AIOStreams/issues/1437)) ([f156e27](https://github.com/Viren070/AIOStreams/commit/f156e275b61d1eaa20c5fcc29d3b10b6da7c7d63))
* **dedupe:** copy probed tracks from a duplicate that lists them ([aeb4f2f](https://github.com/Viren070/AIOStreams/commit/aeb4f2fb91f72ff1620a34118552ac58edb1dc43))
* **frontend:** add no-referrer to the marketplace and reorder modal logos ([37ff00f](https://github.com/Viren070/AIOStreams/commit/37ff00fe251fc50b87a36dfad7912caf229fbf6b))
* **http:** include the path's directory in indexer cooldown keys ([ed4944f](https://github.com/Viren070/AIOStreams/commit/ed4944ffb87482933b34b9b900a20268dd0dfb28))
* **jellyfin-web:** clear only the position on remove from continue watching ([c66e99f](https://github.com/Viren070/AIOStreams/commit/c66e99fef2d4c3d94907120a6d49355d2c6d5a54))
* **jellyfin-web:** hold Play to list the versions of a resume ([cebbc23](https://github.com/Viren070/AIOStreams/commit/cebbc2343f8a71e3e90114d3efc56753c99bdf97))
* **jellyfin-web:** hold Play to list the versions of a resume ([0c26e7b](https://github.com/Viren070/AIOStreams/commit/0c26e7b61b1e4d62ab2dfb0e5dbae8ad20b1d1a0))
* **jellyfin-web:** keep the picked season in the item page's address ([b9692d9](https://github.com/Viren070/AIOStreams/commit/b9692d93362e5bfd03da09a74440ed17dc57186a))
* **jellyfin-web:** replace the player controls with the error screen ([c34b7b1](https://github.com/Viren070/AIOStreams/commit/c34b7b1fe27f31300c12539faac5731720214eea))
* **jellyfin:** list a probed file's streams in the file's order ([873d42f](https://github.com/Viren070/AIOStreams/commit/873d42f522b31a90fe87b96bc3541cf74802f239))
* **jellyfin:** pick each version's default tracks from the user's settings ([0b98582](https://github.com/Viren070/AIOStreams/commit/0b985824b07a74cc101697e190d7b7597c1748b2))
* **jellyfin:** return a user's saved settings from /Users/{id} ([fda114a](https://github.com/Viren070/AIOStreams/commit/fda114aa3431bc3577b4477387866cfd40369c27))
* **jellyfin:** serve the sign-in picker's avatars before signing in ([4a2d369](https://github.com/Viren070/AIOStreams/commit/4a2d3691022e2ab90f6054dc102df0b9c18574ef))
* **media-info:** merge rows for one file before storing a batch ([533a3bc](https://github.com/Viren070/AIOStreams/commit/533a3bc448e84e902b17ead9819041d9d0115aa5))
* **media-info:** read UTF-8 file names from Content-Disposition ([7673006](https://github.com/Viren070/AIOStreams/commit/7673006c06482b19ea2ea13550006a37811fb46c))
* **presets:** mark old AnimeTosho archived, drop unneeded API key on new ([#1435](https://github.com/Viren070/AIOStreams/issues/1435)) ([fdde68c](https://github.com/Viren070/AIOStreams/commit/fdde68c4264035e49fb86ee49cd9c48183e17cd0))
* **presets:** note TsukiHime's per-file audio/subtitle extraction ([#1436](https://github.com/Viren070/AIOStreams/issues/1436)) ([b17de1e](https://github.com/Viren070/AIOStreams/commit/b17de1eabd7d98e6f4a65aa01229d215081ff38f))
* **presets:** replace the fkstream and nzbhydra logos ([063a46f](https://github.com/Viren070/AIOStreams/commit/063a46f760e029f998e3793c306a9b7316b07db4)), closes [#1361](https://github.com/Viren070/AIOStreams/issues/1361)
* **remuxdb:** put the season and episode in the versions id ([bc78e36](https://github.com/Viren070/AIOStreams/commit/bc78e3657ce06684adacd71a1db34559eebba5da))
* send alang and slang lists to mpv as -append options ([fc10515](https://github.com/Viren070/AIOStreams/commit/fc10515af600dd9d667035830435bcd5d95d6823))
* **services/altmount:** send season and episode for episode requests ([#1475](https://github.com/Viren070/AIOStreams/issues/1475)) ([c27606e](https://github.com/Viren070/AIOStreams/commit/c27606efbcd0332b1e94174c0e518b8228817100)), closes [#1473](https://github.com/Viren070/AIOStreams/issues/1473)
* **ui:** base the carousel arrows on the scroll position ([6622477](https://github.com/Viren070/AIOStreams/commit/6622477c505a8c193542314feee9c9a229364eba))
* **ui:** focus a combobox's list when keys open it ([7657ecd](https://github.com/Viren070/AIOStreams/commit/7657ecd9ef754e85989dbdadaa0203dc79c95ef3))
* **ui:** ignore a loading button's presses instead of disabling it ([00032ad](https://github.com/Viren070/AIOStreams/commit/00032ad66bbfd48a36d04aae6cc40c6d3cf9e130))
* **ui:** keep a modal's overlay and content on their own layers ([ef3a7a8](https://github.com/Viren070/AIOStreams/commit/ef3a7a8b3fbb1f8349cc2dc421e4a3edd05b1193))
* **ui:** show a controlled Select's value again after a pick it didn't take ([75a651c](https://github.com/Viren070/AIOStreams/commit/75a651c8bc53f47ca0c05136e3dfb667f0160ef3))
* **ui:** size a modal's column to its box rather than its widest text ([3766493](https://github.com/Viren070/AIOStreams/commit/37664939a12d2123e9652e5ddda3457037e06128))
* **ui:** transition a tab's colours rather than all its properties ([7a0c6ec](https://github.com/Viren070/AIOStreams/commit/7a0c6ecf045afa3a6123e450b9ece6869094d071))
* **ui:** update the Radix packages ([ae82a44](https://github.com/Viren070/AIOStreams/commit/ae82a44474d62f12fcf989c1954f319a53ce86d7))
* **usenet:** check services by the hash of the NZB URL they are sent ([546b706](https://github.com/Viren070/AIOStreams/commit/546b706683d1b53afe1ba7213df798734d7a0837))
* **usenet:** hash proxied NZB URLs by the URL behind our proxy ([9ac363f](https://github.com/Viren070/AIOStreams/commit/9ac363f4ac9d7d56f3ee4017a084bff3f71c5fcc))
* **watch-state:** add the session start time to playback event ids ([ea9ddbd](https://github.com/Viren070/AIOStreams/commit/ea9ddbd2e11adaab4d0400988a6df8452a912a87))
* **watch-state:** keep the played mark under a resume point ([a4cdbc0](https://github.com/Viren070/AIOStreams/commit/a4cdbc078e38c4c200aad3f8ff8d52546e7d7b96))
* **watch-state:** move a row's sort time only on a play ([b3a2727](https://github.com/Viren070/AIOStreams/commit/b3a27278a5c8f5a749d734e2d6fed23856557150))
* **watch-state:** skip imported spellings our own rows already cover ([1ef6d01](https://github.com/Viren070/AIOStreams/commit/1ef6d0132cd2131c02c099c5c9eb5bea8208de90))
* **watch-state:** treat a favourite under any spelling as the title's ([14336d0](https://github.com/Viren070/AIOStreams/commit/14336d0488c52b1a9c564e96df9b09c17cca111f)), closes [#1429](https://github.com/Viren070/AIOStreams/issues/1429)
* **web:** bring a focused field into view when the Android app's keyboard opens ([5743cd6](https://github.com/Viren070/AIOStreams/commit/5743cd66a1cdc8df99f3534cd2b7054d897af69f))
* **web:** copy mpv's decoded frames back on TVs ([4ba4972](https://github.com/Viren070/AIOStreams/commit/4ba4972951562ff95cefa6cc951ca0da3ec9f363))
* **web:** draw the watched mark on episode images on TVs ([5a8eef9](https://github.com/Viren070/AIOStreams/commit/5a8eef96fa2bac4c0c9642f9590e3cc1cc3bdbc2)), closes [#1472](https://github.com/Viren070/AIOStreams/issues/1472)
* **web:** drop a page's focus spot only when the pointer leaves it ([3e1a5cd](https://github.com/Viren070/AIOStreams/commit/3e1a5cdbcd2aeb55afc84a7027b82dd32fe7c35c))
* **web:** drop a show's picked language from the rest of its list ([b625cd3](https://github.com/Viren070/AIOStreams/commit/b625cd3bb7db8d445a90eb86c3aad60d42f14443))
* **web:** fade each hero backdrop in as a layer over the last ([709958f](https://github.com/Viren070/AIOStreams/commit/709958fd9b665cc010b88073ea82e29964c3f60d))
* **web:** fade the backdrop's left edge in landscape ([8691143](https://github.com/Viren070/AIOStreams/commit/8691143a8e0bce6f3da84c48db1175e60f3a2285))
* **web:** fade the item page's backdrop out at its bottom edge ([e579237](https://github.com/Viren070/AIOStreams/commit/e579237e28e03e637f708a5d1f57189df1b354f4))
* **web:** fall back to the title when the hero's logo fails to load ([4c0cab5](https://github.com/Viren070/AIOStreams/commit/4c0cab5f78614accc83c51ae29c6b85af1dc65c4))
* **web:** fill the player controls' focus with an inset shadow ([78e1d27](https://github.com/Viren070/AIOStreams/commit/78e1d2771e34aea8f820b029d40fff6ff52de91f))
* **web:** fix TV focus around the rail, page starts, grids and rows ([4f0e954](https://github.com/Viren070/AIOStreams/commit/4f0e95494ebb52dc335a1db4bc3f914de487ac89))
* **web:** give focus back to what opened the version picker ([cb86a88](https://github.com/Viren070/AIOStreams/commit/cb86a88cc21d38b44de8247173ff158bfbed08ad))
* **web:** go up or down to the nearest row when nothing is in line ([197bdef](https://github.com/Viren070/AIOStreams/commit/197bdef1fb4e616bbfbcb86a053d6ea86ba35bef))
* **web:** hand a remote's Back in a list to the back action ([c5ed382](https://github.com/Viren070/AIOStreams/commit/c5ed38210acf70dc5212869ecebc352ec78698d5))
* **web:** hide the volume step on TVs ([0af0fe2](https://github.com/Viren070/AIOStreams/commit/0af0fe2639d0811af34313a2dcc7e964c45c9898))
* **web:** hold focus at a loading episode row ([1ae1483](https://github.com/Viren070/AIOStreams/commit/1ae1483e4ed6f3e298e6ba6578da4f9984d069a0)), closes [#1472](https://github.com/Viren070/AIOStreams/issues/1472)
* **web:** ignore player swipes from the top and bottom edges ([90ae6b9](https://github.com/Viren070/AIOStreams/commit/90ae6b92cdf40e271577d30b245bb02d32429295))
* **web:** jump rather than restart a smooth scroll that's still going ([7f87d72](https://github.com/Viren070/AIOStreams/commit/7f87d7238c7e18b37dd99ba04f63a83162c83168))
* **web:** keep every arrow key on a TV ([e600fdf](https://github.com/Viren070/AIOStreams/commit/e600fdf2e9be8eea9e9feab56ce2703944e79cb4))
* **web:** keep fading hero backdrops on their own layers ([f7094e6](https://github.com/Viren070/AIOStreams/commit/f7094e698c1872c3fe62218c481e73bd96a24a7c))
* **web:** keep keyed scroll steps off the page behind a dialog ([3cb138d](https://github.com/Viren070/AIOStreams/commit/3cb138d28c536d6ce7f6393322ec04ddb121ddc0))
* **web:** keep Left and Right on focus's own line ([62bb409](https://github.com/Viren070/AIOStreams/commit/62bb4092750030d505dc276908c7e07295b968aa))
* **web:** keep presses that move the desktop window from the page ([5a316fa](https://github.com/Viren070/AIOStreams/commit/5a316fa66932bad0d2f536f1a8f4bd48f673f9b2)), closes [#1476](https://github.com/Viren070/AIOStreams/issues/1476)
* **web:** keep the page still for focus in a dialog or bar ([7018937](https://github.com/Viren070/AIOStreams/commit/7018937523ac1496d56d1941774d6adea789006d))
* **web:** keep the player's controls awake while keys move in them ([c8b76b3](https://github.com/Viren070/AIOStreams/commit/c8b76b3a814926a9bf20fc22dea5d782179f0f79))
* **web:** keep the player's TV layout on TVs that report a touch pointer ([988a1b5](https://github.com/Viren070/AIOStreams/commit/988a1b5cd46421175b06a7ab629cb3c792782120))
* **web:** leave row posters room only for the caption lines shown ([1fe26e6](https://github.com/Viren070/AIOStreams/commit/1fe26e6d60051acfaced5bda8af269a7814787df))
* **web:** list ExoPlayer before mpv in the player engine setting ([d724799](https://github.com/Viren070/AIOStreams/commit/d724799f890cb5c15f9cf5e8951b36dc29a390d1))
* **web:** make the next episode card opaque and lower it while the controls hide ([e2e2069](https://github.com/Viren070/AIOStreams/commit/e2e2069689a254862c368dad5c4501fe99af3e83))
* **web:** mark a focused episode on its thumbnail in rows and its row in lists ([9a4d26c](https://github.com/Viren070/AIOStreams/commit/9a4d26cf64cb9d647382ee6c3f7d59ae848d48f0))
* **web:** measure an episode's title as its whole card for focus moves ([9a15c81](https://github.com/Viren070/AIOStreams/commit/9a15c813ff187b9cea410ce5b608d481cc33b5fe))
* **web:** measure focus moves from where scrolls under way end ([effb4c0](https://github.com/Viren070/AIOStreams/commit/effb4c0b89cfbf13e679a56f0243e5cfbaecc4c9))
* **web:** measure in-view targets on each scroll, without the glide's offset ([1e321d0](https://github.com/Viren070/AIOStreams/commit/1e321d0de0e8a8f7eb2479e308175a57256fcbb5))
* **web:** move focus sideways into the nearest bar ([fa6c2a8](https://github.com/Viren070/AIOStreams/commit/fa6c2a8a45c7942ad70f211f6efa7ed6d7f11383))
* **web:** narrow row cards to the height left under the following hero ([186d8b4](https://github.com/Viren070/AIOStreams/commit/186d8b4f721f9bdb1cf37ca2425829681de6bbc1))
* **web:** press Enter in a field on a gamepad's A ([20b9954](https://github.com/Viren070/AIOStreams/commit/20b995484a9720ee9793bf3efa395a6dba750bf7))
* **web:** retry rate-limited download version searches after Retry-After ([5995ba5](https://github.com/Viren070/AIOStreams/commit/5995ba533ea87713e398ab3437d7cb30c52b9217))
* **web:** reveal the outermost nav box and make rows nav boxes ([0831343](https://github.com/Viren070/AIOStreams/commit/083134379c2eba07ec772ed32077628fba31360d))
* **web:** rework the download rows for phones ([4178497](https://github.com/Viren070/AIOStreams/commit/4178497c98b415f72e1ca076c7c3ccf0882eb36b))
* **web:** ring a focused season poster inside its image ([650a8a4](https://github.com/Viren070/AIOStreams/commit/650a8a41fa23db4e0c07bf3840352cc01dac6b83))
* **web:** ring a focused version inside its card ([9be856a](https://github.com/Viren070/AIOStreams/commit/9be856a2962386bf432d2048545a717f42480e10))
* **web:** ring focused menu items and options inside their edges ([08f3b0b](https://github.com/Viren070/AIOStreams/commit/08f3b0b030e068ecaf8f7cef9244c4c29f89fa23))
* **web:** scroll a focused episode's whole card into view ([a3985cd](https://github.com/Viren070/AIOStreams/commit/a3985cd58d8a17d960addd4ef8147bc62ce75b92))
* **web:** scroll the player menu's list and footer together on short screens ([e391611](https://github.com/Viren070/AIOStreams/commit/e3916115030e7960bd0525feda7e4b994ccb97bc))
* **web:** set the item menu's width on phones and clamp where it opens ([65f872e](https://github.com/Viren070/AIOStreams/commit/65f872e70e0b471f6d637100a2b4211cb5304627))
* **web:** show an early end of file as a failure with a resume button ([a4a9dd7](https://github.com/Viren070/AIOStreams/commit/a4a9dd7d4b19a8e2e8aecdf85b849e6ca1c4852f))
* **web:** skip inert elements when returning focus to a page ([3b9cc3e](https://github.com/Viren070/AIOStreams/commit/3b9cc3e13561a6cb5962bb00ded07b4090ab2a41))
* **web:** skip rows scrolled out of their own scroller when moving focus ([0947dd7](https://github.com/Viren070/AIOStreams/commit/0947dd7aa0b61d188cb80083b0cf263e0582dc7a))
* **web:** stack keyed glides on layers again, easing held repeats in and out ([3bd1644](https://github.com/Viren070/AIOStreams/commit/3bd164477a3c0dafa8cbc11a5f4749a72cb2cafa))
* **web:** take a held key's quick presses as repeats ([fe5d6f7](https://github.com/Viren070/AIOStreams/commit/fe5d6f792f8dbbadc3317f083ac9c2e6549fb46b))
* **web:** treat sticky bars like fixed ones in arrow navigation ([bdedc94](https://github.com/Viren070/AIOStreams/commit/bdedc9483f1c15ec71f7de70f63d15c93fd592ae))


### Performance Improvements

* **jellyfin-web:** mount only the hero backdrops in use ([0b22949](https://github.com/Viren070/AIOStreams/commit/0b2294914b26f2e41d5eb6e4f74ebe50736dd4b4))
* **jellyfin-web:** send an image Accept header with artwork fetches ([8c55a18](https://github.com/Viren070/AIOStreams/commit/8c55a1876ef97755a9c3ec7a26669aaae14aa5f1))
* **jellyfin:** keep an ended show's episode list for a week ([2b75194](https://github.com/Viren070/AIOStreams/commit/2b7519448acf12f04dca819141b6050ae7d22a2c))
* **jellyfin:** send Access-Control-Max-Age with preflight answers ([1499906](https://github.com/Viren070/AIOStreams/commit/1499906419bc528a831b16e240cb75a5e1a649a4))
* **jellyfin:** size the image inside AIOMetadata poster cache addresses ([b867f63](https://github.com/Viren070/AIOStreams/commit/b867f63e34a1703456088023e7a2e2f9248b2b49))
* **jellyfin:** start Next Up's next show check as each one ends ([db76294](https://github.com/Viren070/AIOStreams/commit/db762948a3123e847449b956d66198d1e039ca51))
* **media-info:** send stored records packed from the lookup API ([d9b6399](https://github.com/Viren070/AIOStreams/commit/d9b639908c6934eec105884fd7873c619f4800a8))
* **remuxdb:** start the lookup alongside the addon fetch and time out after 2 s ([99b6dc3](https://github.com/Viren070/AIOStreams/commit/99b6dc3f907490ffa9e24eeb6c1f008609f1867c))
* **ui:** glide a carousel to focus with a CSS transition ([405bdfb](https://github.com/Viren070/AIOStreams/commit/405bdfbfbdb0c2302537c3e8ec65319eae8218aa))
* **watch-state:** fetch each page of recent shows in one joined query ([c50ded1](https://github.com/Viren070/AIOStreams/commit/c50ded11d198385999e89baeeab63ad335d44292))
* **watch-state:** look up spellings through both indexes ([64f62ed](https://github.com/Viren070/AIOStreams/commit/64f62ed99ca19f93c6565fe413b1e50cde251cd2))
* **web:** ask for a show's next episode, seasons and opening episodes as its page starts to draw ([f649549](https://github.com/Viren070/AIOStreams/commit/f649549289850315625eeeb9cae1dee1fdccaffb))
* **web:** ask for a title before reading its saved copy ([c8932ff](https://github.com/Viren070/AIOStreams/commit/c8932ffcb0763c4a0113cf142919af5cc5e5db90))
* **web:** ask for the show's poster for a season that carries it ([a71ed35](https://github.com/Viren070/AIOStreams/commit/a71ed35c94bb128022e431eac6386404916f4b66))
* **web:** ask the Android app's mpv for direct MediaCodec decoding ([2173c62](https://github.com/Viren070/AIOStreams/commit/2173c6232fc6f35c8483a81ea3976cdd119c63f8))
* **web:** chase keyed jumps on one layer at an even speed ([ce4fa87](https://github.com/Viren070/AIOStreams/commit/ce4fa87530583be1b90c4adbcb191b63b54ea076))
* **web:** check a row's end in a frame rather than in its effect ([db4fa6f](https://github.com/Viren070/AIOStreams/commit/db4fa6fd3aaa0e7ec6037002a7a40f7103eb5343))
* **web:** count saved bytes so a prune reads every entry only near the limit ([9188cda](https://github.com/Viren070/AIOStreams/commit/9188cdaf7218cef3256899fb2fd2fdd439d44180))
* **web:** draw a home library row's cards only once it nears the screen ([c32c777](https://github.com/Viren070/AIOStreams/commit/c32c777201e9fcafca8fb72838ae3b8ac69f76e1))
* **web:** draw a title's page from a loaded list's copy of it while it loads ([2031f62](https://github.com/Viren070/AIOStreams/commit/2031f62b76ab3200860018a1559aee40c63080c8))
* **web:** draw only the cards near a long row's view ([93e4c55](https://github.com/Viren070/AIOStreams/commit/93e4c556702b366287b71ae4470248fe2775e775))
* **web:** ease keyed page and hero row scrolls on the compositor on TVs ([c6cc502](https://github.com/Viren070/AIOStreams/commit/c6cc502c239bf170e7f7bdbd8d2594f5e5bc9e93))
* **web:** fade card overlays rather than colouring them in ([7cdf21d](https://github.com/Viren070/AIOStreams/commit/7cdf21d0ac0afc145bc74947aa5dbca26d563cb8))
* **web:** fade cards in with the Web Animations API ([d82987b](https://github.com/Viren070/AIOStreams/commit/d82987b6d76e56e55c3ed1e3c59328deb8f780a6))
* **web:** give focus transitions on cards the keyed glide's duration ([52d0693](https://github.com/Viren070/AIOStreams/commit/52d069362ef48e5e5f849f4f7b9e92f07008ace8))
* **web:** give the apps' build an empty page icon ([6928b24](https://github.com/Viren070/AIOStreams/commit/6928b24fa28b331d7b1c3a5573a848b6acf70efe))
* **web:** hold an unfetched row's place with one placeholder ([3993676](https://github.com/Viren070/AIOStreams/commit/399367626c0c1887e813a0e69b5c43801c4ef21d))
* **web:** hold placeholders still in rows not loading yet ([9a5fd19](https://github.com/Viren070/AIOStreams/commit/9a5fd19a9b2a843feb5a8ac55777c97c25eee506))
* **web:** keep React from listening for transition and animation events ([6ca93a8](https://github.com/Viren070/AIOStreams/commit/6ca93a8fdbce95b0e8e861499d8d607577167b15))
* **web:** keep saved artwork as Blobs ([cebb61f](https://github.com/Viren070/AIOStreams/commit/cebb61fa9d6db850af1ea0f09e433296c353a953))
* **web:** keep the home page while others are open ([90f2def](https://github.com/Viren070/AIOStreams/commit/90f2defc44daac60dd98f21c81d9b158ba22961a))
* **web:** keep the layout and Home mounted under the player ([acb9b68](https://github.com/Viren070/AIOStreams/commit/acb9b68138508f77bf424721a64b10150b4a8df9))
* **web:** keep the playhead out of the player's React state ([880cc8e](https://github.com/Viren070/AIOStreams/commit/880cc8ef6fd7c214c795b05d9419769959795ad3))
* **web:** leave the touch navigation bar out on TVs ([233ec48](https://github.com/Viren070/AIOStreams/commit/233ec48d1d05a2c85fbe4beec0e71faf410d30a6))
* **web:** make form-less buttons submit buttons on Android ([1307291](https://github.com/Viren070/AIOStreams/commit/13072919d60b3d39c57da4ff0375fb11d2823bfe))
* **web:** measure in-view targets once a scroll settles ([b878fb9](https://github.com/Viren070/AIOStreams/commit/b878fb97934574ce2af2943c0edfe38420c6714a))
* **web:** measure in-view targets once after a navigation ([cc4a951](https://github.com/Viren070/AIOStreams/commit/cc4a95120a34e6f543670686fe181426d31798c3))
* **web:** measure nearness by hand and keep link addresses in data-href on TVs ([a192627](https://github.com/Viren070/AIOStreams/commit/a19262703f0aa4e5e1464cfa02de0dc165af1936))
* **web:** measure only cards near the screen when moving focus ([f47e21a](https://github.com/Viren070/AIOStreams/commit/f47e21a83b8ce07dc359d31bbdf70c7f4719ba16))
* **web:** memoise the Home page kept under other pages ([c120f88](https://github.com/Viren070/AIOStreams/commit/c120f8865c96bf84a7f29d5ab995ee80ab3f5150))
* **web:** memoise the item header's toggles, overview, rating and links ([9729fdb](https://github.com/Viren070/AIOStreams/commit/9729fdbc81e73167cbf9d772c380d873e94e40ac))
* **web:** memoise the season posters row ([f7999c8](https://github.com/Viren070/AIOStreams/commit/f7999c835a4d2590a0cd34cf9c726fb1acfc8de6))
* **web:** open a settings tab once focus rests on it ([7ab9bf1](https://github.com/Viren070/AIOStreams/commit/7ab9bf13a2118c7e2ea277332870bbce81b8060f))
* **web:** open item menus without blocking the page ([c88ff6d](https://github.com/Viren070/AIOStreams/commit/c88ff6d1b857fbf88c63e5fea9090c43720447af))
* **web:** open the docked TV rail with a fade rather than a widening ([1ee7d6f](https://github.com/Viren070/AIOStreams/commit/1ee7d6f93b1afdbf20ae871a9cf4c7a51a3eed92))
* **web:** pace a held key's repeats to the screen ([854db60](https://github.com/Viren070/AIOStreams/commit/854db6025660759db7807bc230c919f14e6ed7f0))
* **web:** pause the rotating hero while it is out of sight ([12d13ef](https://github.com/Viren070/AIOStreams/commit/12d13ef23092896012d462bdd0c2c1d948cc9fdf))
* **web:** put a submit button before the page's first control on Android ([30e01bd](https://github.com/Viren070/AIOStreams/commit/30e01bd3a0fdbb96816641670f16b06b7853f132))
* **web:** read fewer layouts when moving focus ([558f416](https://github.com/Viren070/AIOStreams/commit/558f41619d987c45969b97d77fea727631fbfb29))
* **web:** save the small copies of shrunk artwork ([f6c0ab3](https://github.com/Viren070/AIOStreams/commit/f6c0ab3a53145a3592718da00643ec59649fc9c4))
* **web:** scale artwork at rest and look for open dialogs only in portals ([b95f252](https://github.com/Viren070/AIOStreams/commit/b95f252d07a6ae866b13c645e537fe4dc85333f6))
* **web:** scale focused artwork in 200 ms ([b87ec97](https://github.com/Viren070/AIOStreams/commit/b87ec9785aea81b475e375ec717e3619c28218d2))
* **web:** scroll rows natively on touch screens ([a0c6e01](https://github.com/Viren070/AIOStreams/commit/a0c6e01aff3c7aa9dc445a582e72e12ebdcbff57))
* **web:** scroll TV rows natively with a compositor glide ([3595f05](https://github.com/Viren070/AIOStreams/commit/3595f05e1a58bf06af607941a6597656c5e8d246))
* **web:** share intersection observers between elements ([5f1c8dc](https://github.com/Viren070/AIOStreams/commit/5f1c8dce35a935e119d363642f7f8832b0ebbe34))
* **web:** share one item menu between all cards ([e1605a7](https://github.com/Viren070/AIOStreams/commit/e1605a77e3b7775f8fc3f9d2c88e3d07eca13af1))
* **web:** show artwork as images kept in memory ([b93abea](https://github.com/Viren070/AIOStreams/commit/b93abea6824fd944ad2fcb7b6226298cf5c971e4))
* **web:** shrink artwork in a pool of workers ([d6e8542](https://github.com/Viren070/AIOStreams/commit/d6e8542b9298e4968df41bb2b8b433e203e84010))
* **web:** start gamepad support in the Android app only with a controller attached ([4930925](https://github.com/Viren070/AIOStreams/commit/493092548715836381c92840873667569c7c62e0))
* **web:** start the artwork workers with the page and make blob addresses in them ([2a32ba9](https://github.com/Viren070/AIOStreams/commit/2a32ba978747a1517f86a2e31014db0afe3eaa2d))
* **web:** step along a row's cards without measuring the others ([783cb1a](https://github.com/Viren070/AIOStreams/commit/783cb1aa8f44081a7bdd29b4d59de975548497b0))

## [2.35.9](https://github.com/Viren070/AIOStreams/compare/v2.35.8...v2.35.9) (2026-10-03)


### Features

* **jellyfin:** add watchlisted shows and films to Upcoming ([7814d09](https://github.com/Viren070/AIOStreams/commit/7814d091bffccdf9230967d4074d114428f51f36))
* **jellyfin:** raise the max versions default to 25 ([9f8ed87](https://github.com/Viren070/AIOStreams/commit/9f8ed87f92548a9516f1d4f60cc372088337fb53))
* **watch-state:** read a kind on pulled watchlist and rating entries ([95c77e5](https://github.com/Viren070/AIOStreams/commit/95c77e52d90d71f6c6005b5245c0fde84aefe7a5))
* **watch-state:** read airsAt on pulled next episodes ([9aee883](https://github.com/Viren070/AIOStreams/commit/9aee8832accce0cd26576b5cccf3736e8dfb06d4))


### Bug Fixes

* **desktop:** load a bundled vulkan-1.dll when Windows has none ([30ddeb0](https://github.com/Viren070/AIOStreams/commit/30ddeb0d8506179319bda82486ad8c2f9a672de9))
* **jellyfin-web:** avoid GamepadList array methods and AbortSignal.timeout ([76ca250](https://github.com/Viren070/AIOStreams/commit/76ca25076df04330f7a2974a4dc0559f5cd94df6))
* **jellyfin-web:** keep the artwork crop inside the image ([f8fae6c](https://github.com/Viren070/AIOStreams/commit/f8fae6ca9494622549a04643f33c493572c2a397))
* **jellyfin:** decode HTML entities in overviews ([9902895](https://github.com/Viren070/AIOStreams/commit/99028950d9a9b9dbad4c9c04d4def8369fae1ef4))
* **jellyfin:** page Next Up through up to 200 recent shows ([4f51dc1](https://github.com/Viren070/AIOStreams/commit/4f51dc11b085fa096fd8c962fe2be587e91b2fed))
* **jellyfin:** size the pointer cache by max versions ([c086df8](https://github.com/Viren070/AIOStreams/commit/c086df84b56e6c111936c8e7bdbc0b3d8c96b6f3))
* **watch-state:** fold an item's spellings in the history list and counts ([4f82379](https://github.com/Viren070/AIOStreams/commit/4f823797deb3f490482e551d793029567a272071))

## [2.35.8](https://github.com/Viren070/AIOStreams/compare/v2.35.7...v2.35.8) (2026-10-02)


### Features

* **cache:** add stale-while-revalidate reads and use them for manifests ([416fcce](https://github.com/Viren070/AIOStreams/commit/416fcce2ec5d20edf379c4e993163932ac30ee15))
* **dashboard:** add a version card to the overview ([a16a2f1](https://github.com/Viren070/AIOStreams/commit/a16a2f1c8980f82ad7d0987d2ce777e69211f5d1))
* **jellyfin-web:** change subtitle size and height from the player ([ffdc0d3](https://github.com/Viren070/AIOStreams/commit/ffdc0d39c990af1bf5402d4a6f3fc70f72158c81))
* **jellyfin-web:** drop hold to play from rows ([d800040](https://github.com/Viren070/AIOStreams/commit/d800040a45bef85ba00ac955c9c325576bb2a6f5))
* **jellyfin-web:** guess intro and credits segments from chapter lengths ([1580465](https://github.com/Viren070/AIOStreams/commit/158046534d2c66712f97a6bbca608407c4b6ac3f))
* **jellyfin-web:** play next up and resume items from their page ([72f8032](https://github.com/Viren070/AIOStreams/commit/72f8032e52f63a8a27614e9501ca21125ade5570))
* **jellyfin-web:** pulse the episode a page opened on instead of ringing it ([b4fbd7c](https://github.com/Viren070/AIOStreams/commit/b4fbd7cbc69b930f8999e2f2ac7ecca99bed35c8))
* **jellyfin-web:** request images at their drawn width times the pixel ratio ([7f3d396](https://github.com/Viren070/AIOStreams/commit/7f3d396d5e7308399770ee0714caf41cf414ea90))
* **jellyfin-web:** resize card artwork to its device size in a worker ([2b49efe](https://github.com/Viren070/AIOStreams/commit/2b49efee7685ee99191853245b72cc156a38e7c1))
* **jellyfin-web:** restore keyboard focus on pages returned to ([3ce4dee](https://github.com/Viren070/AIOStreams/commit/3ce4dee78ac0cc9b081d03e90d3f822d33f29918))
* **jellyfin-web:** rewrite shortcuts as remappable actions and add spatial navigation ([ff0dd1a](https://github.com/Viren070/AIOStreams/commit/ff0dd1a11e2111d998226946d72a39f0a777c11d))
* **jellyfin:** redirect artwork to the smallest rendition covering the requested width ([a0d2f9d](https://github.com/Viren070/AIOStreams/commit/a0d2f9d067203aba06adb53a5e57d295336bcc42))


### Bug Fixes

* **formatter:** stop cached templates keeping their formatter alive ([360deb8](https://github.com/Viren070/AIOStreams/commit/360deb8a4c9625ed2a772587a64fb518cede65dd))
* **jellyfin-web:** leave genre-required libraries off home ([0ac4310](https://github.com/Viren070/AIOStreams/commit/0ac4310c3e3bf015bd0d92532e9dc6a932f3be25))
* **jellyfin-web:** show one continue watching card per show ([09b1676](https://github.com/Viren070/AIOStreams/commit/09b1676a7d7003cda4066a0264dc3640a07d5109))
* **jellyfin:** attach user data to series built from watch rows ([dd9a87c](https://github.com/Viren070/AIOStreams/commit/dd9a87c162a210f450ba2d874b7831b4caeae1dd)), closes [#1419](https://github.com/Viren070/AIOStreams/issues/1419)
* **jellyfin:** look up episodes by video id across every season first ([aa64fb4](https://github.com/Viren070/AIOStreams/commit/aa64fb4179c7b85ebfb4892914f5a25eba9d847e))
* **jellyfin:** reload cached configs once their TTL has passed ([82f0bd3](https://github.com/Viren070/AIOStreams/commit/82f0bd36780522953dd2d1c86a7249a1344f0ffd))
* **watch-state:** place anime episodes by TVDB when their IMDb hints name another show ([f815290](https://github.com/Viren070/AIOStreams/commit/f815290e8775981cbdde22e0fff7fc1d5d8657cb))
* **wrapper:** bound foreground manifest fetches by the manifest timeout ([f82773b](https://github.com/Viren070/AIOStreams/commit/f82773bb7f39dcbfcf4e2330c28aebdf2d965e3f))


### Performance Improvements

* **anime-database:** log only candidate rids in the selector ([8f7fd8a](https://github.com/Viren070/AIOStreams/commit/8f7fd8a803c0c6e21cd3834b50ba28f193b0e80c))
* **api:** stop counting users on every health and status check ([54ce0ca](https://github.com/Viren070/AIOStreams/commit/54ce0cac441f58d4fcb47ca8cb9233c97702a0d1))
* **cache:** estimate the SQL cache size between counts ([e98bbe3](https://github.com/Viren070/AIOStreams/commit/e98bbe34a423246d68b3a435240521e51916b774))
* **db:** drop unused indexes and narrow the import sweep index ([61d73a8](https://github.com/Viren070/AIOStreams/commit/61d73a83cf7a4416de5a99522503e940e95a1ce6))
* **db:** stamp users.accessed_at at most once an hour ([89beb47](https://github.com/Viren070/AIOStreams/commit/89beb47700588621d8d67171b7600779311c35bc))
* **debrid:** skip torrents and NZBs with more than 10,000 selectable files ([ec99d30](https://github.com/Viren070/AIOStreams/commit/ec99d30930216c841ca6d57b65d704d32fd77985))
* **debrid:** treat audio files as non-video and look extensions up in a set ([e27061d](https://github.com/Viren070/AIOStreams/commit/e27061ddb4bfb224bb0ba82fac7520d9b8fb108c))
* **debrid:** treat ebook and comic files as non-video ([6547f3e](https://github.com/Viren070/AIOStreams/commit/6547f3ee7eb135bfdf224717a3367ab4f5c06667))
* **jellyfin:** build only the episodes Next Up picks ([62b5670](https://github.com/Viren070/AIOStreams/commit/62b5670e4c16333e06f396b01ee2823dcfa0edd5))
* **jellyfin:** memoise image tags by URL ([24b395a](https://github.com/Viren070/AIOStreams/commit/24b395acf393557fcae38dca291ecdbecbab35e4))
* **jellyfin:** read Upcoming and calendar shows through a pool ([ae8b370](https://github.com/Viren070/AIOStreams/commit/ae8b370cad832cdf7f4316ba079dece8716d9c36))
* **jellyfin:** refresh id map seen_at at most once a day ([52d43ec](https://github.com/Viren070/AIOStreams/commit/52d43ec58a14a05ce91ed13e090620e9142627af))
* **jellyfin:** share the cached config instead of cloning it ([6a1140f](https://github.com/Viren070/AIOStreams/commit/6a1140fb3ec2955f7693726f903f09514b17b8ac))
* **sel:** extract expression names once per item when matching overrides ([25f2fc0](https://github.com/Viren070/AIOStreams/commit/25f2fc033f5f7b42d109aeed64610bee7c5ad217))
* **watch-state:** cache match keys for batch lookups ([87b4847](https://github.com/Viren070/AIOStreams/commit/87b48474d390c9c56ea57693d6753cd5fdf2462d))
* **watch-state:** return the upserted row instead of reading it back ([6db546d](https://github.com/Viren070/AIOStreams/commit/6db546dfc891948b0a312e2708df4d9918339391))
* **watch-state:** sweep stale imports by listed keys instead of re-stamping them ([4e1cbbf](https://github.com/Viren070/AIOStreams/commit/4e1cbbf8ddc9a11657a4fce56046d606aa9b2bc5))

## [2.35.7](https://github.com/Viren070/AIOStreams/compare/v2.35.6...v2.35.7) (2026-10-01)


### Features

* **jellyfin-web:** add an Android app settings tab that opens the app's settings ([9508271](https://github.com/Viren070/AIOStreams/commit/95082715f10bb5f94bcdaada5b366e1ceaa23279))
* **jellyfin-web:** move app bridges behind one host interface ([9102d6e](https://github.com/Viren070/AIOStreams/commit/9102d6efb20190300a13217799cb1548d9123054))
* **jellyfin-web:** use more of the Android app's bridge ([2a75f88](https://github.com/Viren070/AIOStreams/commit/2a75f88aefeb69185c34100ccdc58d0bc7b284a0))
* **jellyfin:** list the next episode of caught-up shows in Upcoming ([0840b88](https://github.com/Viren070/AIOStreams/commit/0840b8839ba57362f925829e1a8dbb3a2d7123c6))


### Bug Fixes

* **jellyfin:** drop the anime/series fallback on meta requests ([2a7569b](https://github.com/Viren070/AIOStreams/commit/2a7569bd4fbea3fca613fcaee0b1f95431d8dc1a))
* **jellyfin:** go on from the furthest watched episode in Next Up ([c77e031](https://github.com/Viren070/AIOStreams/commit/c77e031405efe58bad4c6809de8310866a7ed8f9))
* **watch-state:** return one recent series row per show across its ids ([5389d49](https://github.com/Viren070/AIOStreams/commit/5389d49d8e1ffe128326cc3ef1918b00581eaf88))

## [2.35.6](https://github.com/Viren070/AIOStreams/compare/v2.35.5...v2.35.6) (2026-10-01)


### Features

* **frontend:** open the desktop app from the install card ([3646b0e](https://github.com/Viren070/AIOStreams/commit/3646b0ea7b22e71b5eacac93e0d1126ca450fa5d))
* **jellyfin-web:** send skip actions to the Android app's player ([f2345c2](https://github.com/Viren070/AIOStreams/commit/f2345c2fe1f1a169571c6c2d23425f9a49a93d5a))
* **jellyfin-web:** show a message for no libraries ([563126e](https://github.com/Viren070/AIOStreams/commit/563126e324678d9a5c632252d52a49812ce315e5))
* **jellyfin:** append client device/name to user agent for variants ([be4b308](https://github.com/Viren070/AIOStreams/commit/be4b308d6eff72eedeb61cdaafcf2b37cab97560))
* **jellyfin:** link the configuration's own page when the address names it ([8673164](https://github.com/Viren070/AIOStreams/commit/86731647ab1cd861813b5712865cb3c4cb943c18))


### Bug Fixes

* **jellyfin:** line up the single-item and Ids lookups ([b34976c](https://github.com/Viren070/AIOStreams/commit/b34976c7e40bcc10f8db96391836de1333bdc170))
* **jellyfin:** look up season anime ids by the show's own id ([f9a9fbb](https://github.com/Viren070/AIOStreams/commit/f9a9fbb4ff7d2b9715385932f1030e1606e1f197))
* **jellyfin:** look up stream and subtitle requests under their play session's scope ([759ae6b](https://github.com/Viren070/AIOStreams/commit/759ae6b590e63144a0228fcef93640aed09b6868))
* **metadata:** pass original language into TMDB title dedup ([#1408](https://github.com/Viren070/AIOStreams/issues/1408)) ([cce26dd](https://github.com/Viren070/AIOStreams/commit/cce26dda70aa60e68fa4ce35c4f99ddc205551ac))
* **schemas:** drop a video's ratings when they are not a list ([9d1dfdb](https://github.com/Viren070/AIOStreams/commit/9d1dfdb658fd5ac21ee80db3b9908ffca45640af))
* **usenet:** list only SABnzbd-added rows in the SABnzbd queue and history ([5351691](https://github.com/Viren070/AIOStreams/commit/535169126a44a01fe5083025f205b8d26639a6a4))

## [2.35.5](https://github.com/Viren070/AIOStreams/compare/v2.35.4...v2.35.5) (2026-09-30)


### Features

* **core:** replace per-feature private URL settings with ALLOW_PRIVATE_URLS ([c3853ca](https://github.com/Viren070/AIOStreams/commit/c3853ca30a977dc062252dbc198232fd43b35273))
* **desktop:** drive the system's media controls from a shared now-playing state ([89f4671](https://github.com/Viren070/AIOStreams/commit/89f4671a7e376d2b688b3fa41dfbd31313b72902))
* flag libraries that need a genre ([a079079](https://github.com/Viren070/AIOStreams/commit/a07907931dc0039729a5245f63381ca84fa55c2f))
* **frontend:** add a None option to a user's trackers ([16aa997](https://github.com/Viren070/AIOStreams/commit/16aa99710f7237662245068bbe4283c8d58a7e4b))
* **frontend:** announce new releases to nightly users by their base version ([0ab165c](https://github.com/Viren070/AIOStreams/commit/0ab165c414fbe3c427a4439aa890e7f6a6deef32))
* **frontend:** ask for the configuration password in the profile card ([86c3ffb](https://github.com/Viren070/AIOStreams/commit/86c3ffb4cbdbdff76a347c1373f5d32908a94bc4))
* **frontend:** show the release a nightly is built on in What's new ([3dcc603](https://github.com/Viren070/AIOStreams/commit/3dcc6030c520ab0be4b157b6c0e90e543ec61ba3))
* **jellyfin-web:** add a subtitle height setting ([fad3c78](https://github.com/Viren070/AIOStreams/commit/fad3c78cd2c658fa77f21bd1a4874acf101c134e))
* **jellyfin-web:** link the custom CSS guide from the theme settings ([db4b778](https://github.com/Viren070/AIOStreams/commit/db4b778731216c12dd144bba8325295f67111f71))
* **jellyfin-web:** link the source code and documentation from About ([f0bae05](https://github.com/Viren070/AIOStreams/commit/f0bae05dc219d2922229c2163db28b64d948e4be))
* **jellyfin-web:** open aiostreams:// links ([33caebd](https://github.com/Viren070/AIOStreams/commit/33caebd9126ce2d13ef3b0e10a91d8b5fb5efdfd))
* **jellyfin-web:** rate movies, shows and seasons from their page ([e222942](https://github.com/Viren070/AIOStreams/commit/e222942403cd8aa82fc4ee92e2b5ea1d7853b76f))
* **jellyfin-web:** replace the player's volume range with a bar that marks the boost ([6922932](https://github.com/Viren070/AIOStreams/commit/6922932d41093a0b200f4f44dcabc4125ca87d18))
* **jellyfin-web:** send now-playing to the desktop app and set the browser's media session ([f5c790f](https://github.com/Viren070/AIOStreams/commit/f5c790f47b42b89b572ea62de19a7cb47c7e780d))
* **jellyfin-web:** take the player's top volume from mpv's volume-max ([e99ce70](https://github.com/Viren070/AIOStreams/commit/e99ce707dd77d4810904ab2b687e89ddf283a036))
* **jellyfin:** add a setting to stop marking unaired episodes ([1bfc82b](https://github.com/Viren070/AIOStreams/commit/1bfc82b90b2c1041ae656fb34de08b17427023f9))
* **watch-state:** keep ratings and likes, and push and pull ratings ([f85758d](https://github.com/Viren070/AIOStreams/commit/f85758dee209d443471f3bfb54da754c39c3ae5f)), closes [#1359](https://github.com/Viren070/AIOStreams/issues/1359)
* **watch-state:** make the resume and played thresholds configurable ([597e463](https://github.com/Viren070/AIOStreams/commit/597e4630c4005588ea98fa8d821e05e71d6a6f76))


### Bug Fixes

* **core/sync:** remove the DNS pre-check on user sync URLs ([13fc300](https://github.com/Viren070/AIOStreams/commit/13fc300efa3cf348798283f9020e664827c5ea08)), closes [#1401](https://github.com/Viren070/AIOStreams/issues/1401)
* **desktop:** don't scale disc subtitles, keep styled ones in the crop ([907867d](https://github.com/Viren070/AIOStreams/commit/907867d81bbd53b16b8bb9ebbf85905de2a124e7))
* **jellyfin-web:** send None for featured catalogs that need a genre ([0470d74](https://github.com/Viren070/AIOStreams/commit/0470d74a519d9e99bd8c28ffef63b2c64a53ed3f))
* **jellyfin-web:** size and place browser subtitle cues ([3021081](https://github.com/Viren070/AIOStreams/commit/3021081760d01018a8d349f16aed2f299b685953))
* **ui:** pan carousel rows with a trackpad or mouse wheel ([#1394](https://github.com/Viren070/AIOStreams/issues/1394)) ([736d6c4](https://github.com/Viren070/AIOStreams/commit/736d6c4dae8ec3d6f429ee33c1b078ca349ca81f))
* **watch-state:** keep history for as long as a configuration is in use ([1a7f39f](https://github.com/Viren070/AIOStreams/commit/1a7f39fc3da2876b155718da6a8f495cb6aaac47))
* **watch-state:** match drops against every id a show is stored under ([d029954](https://github.com/Viren070/AIOStreams/commit/d029954da44802fbb152ca5583aa2b468c45cdb0))

## [2.35.4](https://github.com/Viren070/AIOStreams/compare/v2.35.3...v2.35.4) (2026-09-28)


### Features

* adjust jellyfin wording/install options, update docs, readme ([d461cd7](https://github.com/Viren070/AIOStreams/commit/d461cd76ef43c34f270d8a93a6f721f42071b528))
* **builtins/nab:** warn on missing infohash, fix hash-fallback bug ([#1261](https://github.com/Viren070/AIOStreams/issues/1261)) ([8b5aa22](https://github.com/Viren070/AIOStreams/commit/8b5aa22e397d9378216ecc1e0ccfd353fcd88e9e))
* **desktop:** add Discord events for browsing and a connection status ([eb193b4](https://github.com/Viren070/AIOStreams/commit/eb193b47ff45fe30604c3ed66b0829509ccc7cf5))

## [2.35.3](https://github.com/Viren070/AIOStreams/compare/v2.35.2...v2.35.3) (2026-09-28)


### Features

* add a show on home modifier for catalogs that require a genre ([a780805](https://github.com/Viren070/AIOStreams/commit/a78080578d3ea3b2df5989856aa7c528e6deb6c0))
* **core:** add per-addon catalog defaults ([063b018](https://github.com/Viren070/AIOStreams/commit/063b018947f646cb8774c28a85fca64f813e3e4e))
* **frontend:** rework the catalog editor ([1c6f2c0](https://github.com/Viren070/AIOStreams/commit/1c6f2c0c466136d440d4dda007d6747e4e276947))
* **jellyfin-web:** add a per-segment skip setting ([b66d07a](https://github.com/Viren070/AIOStreams/commit/b66d07a016881a8a4a4fd208098195c7b4a3a5bc))
* **jellyfin:** send persona ids to trackers that declare watchState.viewers ([ffd98bd](https://github.com/Viren070/AIOStreams/commit/ffd98bd0897df74e2e7f392bab438c9e2732ac7a))


### Bug Fixes

* **jellyfin:** apply variants before syncing and validating the config ([1764e37](https://github.com/Viren070/AIOStreams/commit/1764e37f17682e303123808a1e4c7e89e11e261e))
* **ui:** declare the dark color scheme before the app loads ([ec93f12](https://github.com/Viren070/AIOStreams/commit/ec93f125245d9d9da535f006413aa6a2f2d1f8de))


### Miscellaneous Chores

* update header presets ([#1383](https://github.com/Viren070/AIOStreams/issues/1383)) ([a1f783c](https://github.com/Viren070/AIOStreams/commit/a1f783c966f4e00bbf7a735dc8b13df92c13a6a1))

## [2.35.2](https://github.com/Viren070/AIOStreams/compare/v2.35.1...v2.35.2) (2026-09-27)


### Features

* **jellyfin-web:** add hooks for custom CSS and an apply step ([6a66b23](https://github.com/Viren070/AIOStreams/commit/6a66b234cfb9008968fe50cc2dabdbbb582a23c5))


### Bug Fixes

* **dashboard:** load settings saved on other instances ([b99ef06](https://github.com/Viren070/AIOStreams/commit/b99ef060e954c0b2168c8b7b56ce71adbaa02b4b))
* **jellyfin-web:** brighten the calendar's episode art ([46a092c](https://github.com/Viren070/AIOStreams/commit/46a092c692d0544e005d5c6ede353d3c8985c57d))
* **ui:** keep a modal open when a press closes a dialog above it ([c0c745b](https://github.com/Viren070/AIOStreams/commit/c0c745b78d3077bf5df36f6b1bc3a0f59ed349a5))

## [2.35.1](https://github.com/Viren070/AIOStreams/compare/v2.35.0...v2.35.1) (2026-09-27)


### Features

* **jellyfin-web:** add {filename} and {subtitles} to the external player link ([1ca68bc](https://github.com/Viren070/AIOStreams/commit/1ca68bc18fcd2895e6967179dbbe24d935a67f8a))
* **jellyfin-web:** add {position} and {returnUrl} to the external player link ([dfcdac9](https://github.com/Viren070/AIOStreams/commit/dfcdac9ae19042461c1037e4d7cffc4136375cad))
* **jellyfin-web:** add a calendar page ([1fc8594](https://github.com/Viren070/AIOStreams/commit/1fc85947164c73ccc9bb51d39a266b086797e515))
* **jellyfin-web:** add a donate button under the settings tabs ([81b4188](https://github.com/Viren070/AIOStreams/commit/81b4188e5ef69fcb98c1745aeef5376a8ca6dc12))
* **jellyfin-web:** add a favourites page ([3c2dc76](https://github.com/Viren070/AIOStreams/commit/3c2dc76ce4aaa8fbe652e516a404d03c51c8c742))
* **jellyfin-web:** add a setting to share what plays on Discord ([8fdd332](https://github.com/Viren070/AIOStreams/commit/8fdd332b945144a92ade5c670127fa50af3343c5))
* **jellyfin-web:** add a setting to skip the version list, with hold to do the other ([225a12c](https://github.com/Viren070/AIOStreams/commit/225a12c42ea732c7f4333900f652f08c89d53a26))
* **jellyfin-web:** add back and forward buttons to the sidebar in apps ([43599da](https://github.com/Viren070/AIOStreams/commit/43599da68639bd22b867d5124e48d2713f94a506))
* **jellyfin-web:** keep the window buttons in full screen, with one to leave it ([7fa240f](https://github.com/Viren070/AIOStreams/commit/7fa240f1096ebef0a9a7bab1e15bfb61624a1ec7))
* **jellyfin-web:** move Activity and Calendar into the phone's account menu ([3048e78](https://github.com/Viren070/AIOStreams/commit/3048e78a93acccf65848a9df308b41e2ab278a1d))
* **jellyfin-web:** open the player full screen in landscape on phones ([a3d4b28](https://github.com/Viren070/AIOStreams/commit/a3d4b2820b4eb703e3606cf9d1eba1c9bee59409))
* **jellyfin:** answer /Items episode queries with a premiere date range ([0d90026](https://github.com/Viren070/AIOStreams/commit/0d900265c913ba44396bdcf88bbc1c37a0264005))


### Bug Fixes

* **deduplicator:** strip away repost suffixes in deduplicator ([#1360](https://github.com/Viren070/AIOStreams/issues/1360)) ([30c228d](https://github.com/Viren070/AIOStreams/commit/30c228dfb4987a7898c316db3b6100f52505588d))
* **jellyfin-web:** count an Intro chapter as the intro only when none is named the opening ([95f0ee5](https://github.com/Viren070/AIOStreams/commit/95f0ee57b87bb2eb5ab811219096cd33287ad31e))
* **jellyfin-web:** show any server's placeholder sources as notices ([ff32b06](https://github.com/Viren070/AIOStreams/commit/ff32b06d173c83b581827e322a5160054c584602))
* **jellyfin-web:** slide pages in by top instead of a transform ([11b5ccc](https://github.com/Viren070/AIOStreams/commit/11b5ccc9c4baf8e268d318b960853bc76204c9c8))
* **jellyfin:** round every tick value to a whole number ([bb64fb1](https://github.com/Viren070/AIOStreams/commit/bb64fb1f03366af59c37991807626e7edf19d5a0))
* **jellyfin:** take a show's episodes from SeasonId before the path id ([6e33129](https://github.com/Viren070/AIOStreams/commit/6e331296ffb2694c34996a0e374c8cc0e2704597))
* **remuxdb:** require indexer to agree when matching usenet guids ([#1374](https://github.com/Viren070/AIOStreams/issues/1374)) ([5d60ab7](https://github.com/Viren070/AIOStreams/commit/5d60ab7114f218d6e125192a39602b7b4886e271))

## [2.35.0](https://github.com/Viren070/AIOStreams/compare/v2.34.1...v2.35.0) (2026-09-26)


### Features

* **anime-database:** answer many season and episode lookups from one read ([6c89dc0](https://github.com/Viren070/AIOStreams/commit/6c89dc063e6b50ddcfc6485ac96b44309360391b))
* **builtins:** add TsukiHime built-in addon ([#1293](https://github.com/Viren070/AIOStreams/issues/1293)) ([c33ea50](https://github.com/Viren070/AIOStreams/commit/c33ea50d928ed8af4c52ee052777dc69c8e8457f))
* **core:** add a cached autoplay attribute ([ae02dcd](https://github.com/Viren070/AIOStreams/commit/ae02dcdf231d99581b5d0da3cb468345a653ea3c))
* **core:** backfill probe data from RemuxDB ([#1244](https://github.com/Viren070/AIOStreams/issues/1244)) ([0a440cb](https://github.com/Viren070/AIOStreams/commit/0a440cb4f21759229cba46588acb369f63222c36))
* **core:** list and clear watch history ([d16ec82](https://github.com/Viren070/AIOStreams/commit/d16ec82ba9b83fb32ba7e9944b5856719e0ad733))
* **core:** tell whether a meta can be fetched ([057b3b1](https://github.com/Viren070/AIOStreams/commit/057b3b1eb1e7dfc75fa9fc7fb316bfa1633c0de6))
* **db:** make the PostgreSQL pool size configurable ([b8ecce7](https://github.com/Viren070/AIOStreams/commit/b8ecce70de58624e8eee5681822fd5cd7c34f48e))
* **db:** refuse a database migrated by a different build ([f28c6ac](https://github.com/Viren070/AIOStreams/commit/f28c6accc6017dc3591fab1844e55fe871216a17))
* **debrid:** carry StremThru's video hash through to streams ([c2800f1](https://github.com/Viren070/AIOStreams/commit/c2800f10c4fa1611418fa0b9ad6ed9667aba52ac))
* **desktop:** add a Windows shell with mpv under WebView2 ([d084d89](https://github.com/Viren070/AIOStreams/commit/d084d8984416a4c16b270b1b4e5799382006c637))
* **desktop:** draw the window's title bar in the page ([be6bb14](https://github.com/Viren070/AIOStreams/commit/be6bb141633e4f6fca8f6ebe8ba5a39930eb6b15))
* **desktop:** release the desktop app when its web app changes ([36fc7ff](https://github.com/Viren070/AIOStreams/commit/36fc7ff80839b23073c91560032b4c046fe6a45b))
* **desktop:** run on macOS ([fae9f8d](https://github.com/Viren070/AIOStreams/commit/fae9f8df8ea3339f361502e6c5b540ef75aa063e))
* **desktop:** serve the standalone web app ([bde9066](https://github.com/Viren070/AIOStreams/commit/bde9066a2cf2a4ed8fa31956cdbc458eccd33a51))
* **desktop:** show mpv's statistics overlay from the player ([9b7c4a8](https://github.com/Viren070/AIOStreams/commit/9b7c4a819914750452de16e0d530a30d8c32e684))
* **docs:** add a gallery component ([917f752](https://github.com/Viren070/AIOStreams/commit/917f7527026c02346ff987308493160beeac18cf))
* **failover:** add only-same-release failover toggle ([#1319](https://github.com/Viren070/AIOStreams/issues/1319)) ([3483fda](https://github.com/Viren070/AIOStreams/commit/3483fdadb2b2c110d6b1e69161a3672fd463f5ab))
* **filters:** add opt-in check to block results predating release/air date ([#1312](https://github.com/Viren070/AIOStreams/issues/1312)) ([50ad7ea](https://github.com/Viren070/AIOStreams/commit/50ad7ea1ba31a7eca9adcca3fd4e86e50ba172f4))
* **formatter:** add ::unique list modifier ([051a342](https://github.com/Viren070/AIOStreams/commit/051a342a00b44d056aac72a755b6ef4bab42f5a7))
* **formatter:** add `{stream.site}` ([1b2585a](https://github.com/Viren070/AIOStreams/commit/1b2585a32903a03ca4271b22b13473a0240ce96e))
* **formatter:** add audioTitles and subtitleTitles fields ([09152cd](https://github.com/Viren070/AIOStreams/commit/09152cdaf276eadb8757f37d589aee05ea6a0775))
* **formatter:** add audioTracks and subtitleTracks with where, pluck and each modifiers ([0ae7d3e](https://github.com/Viren070/AIOStreams/commit/0ae7d3ebb1746d51ba4d0d6433eb58bc4e4d24e9))
* **formatter:** add trim modifier ([79d64bb](https://github.com/Viren070/AIOStreams/commit/79d64bb3e3fcaa880773a041bea17acc3e77a9f7))
* **formatter:** add user lists and field references ([b9bc591](https://github.com/Viren070/AIOStreams/commit/b9bc591752803abc46a7c257e0903e7ac2bd16de))
* **formatter:** apply ::replace to lists ([57dbc55](https://github.com/Viren070/AIOStreams/commit/57dbc556424c21a7146cbee525924a69366293d0))
* **formatter:** edit audio and subtitle tracks in the preview ([0ae7d3e](https://github.com/Viren070/AIOStreams/commit/0ae7d3ebb1746d51ba4d0d6433eb58bc4e4d24e9))
* **formatter:** highlight and lint templates inside each() ([0ae7d3e](https://github.com/Viren070/AIOStreams/commit/0ae7d3ebb1746d51ba4d0d6433eb58bc4e4d24e9))
* **formatter:** raise template limit and budget the cache ([3c3363b](https://github.com/Viren070/AIOStreams/commit/3c3363b67bc66d7c4ef69f3863a2445e17885b42))
* **frontend:** add primer declaring instance limits to jellyfin modal ([35d0db5](https://github.com/Viren070/AIOStreams/commit/35d0db5ea8ebd118f1681192f65565b65b912da9))
* **frontend:** drop a show from its page ([8efd198](https://github.com/Viren070/AIOStreams/commit/8efd19809d1c7c682903d98e9217ec2fd2964640))
* **frontend:** link the desktop app on the Jellyfin Connect tab ([bbafbb4](https://github.com/Viren070/AIOStreams/commit/bbafbb4b355da2cb948006286341bb3d9d89f29c))
* **frontend:** restore home row positions on back ([01a4a53](https://github.com/Viren070/AIOStreams/commit/01a4a53c406fcc02b49daa4be452feafa140b319))
* **frontend:** review unsaved drafts before restoring ([096dcaf](https://github.com/Viren070/AIOStreams/commit/096dcaf2cf52c0e78dff06ca85e1f74680cea902))
* **frontend:** set up Jellyfin from the save and install page ([1564a4c](https://github.com/Viren070/AIOStreams/commit/1564a4ca0dd32d566b8813797d2b1739001274a0))
* **frontend:** show enabled segment providers in UI ([1342ab8](https://github.com/Viren070/AIOStreams/commit/1342ab8510ab8489d2a946628b42be07fc2a9318))
* **frontend:** show max versions in primer ([a470d94](https://github.com/Viren070/AIOStreams/commit/a470d94163341e19d0ca39291bafa31db173c918))
* **frontend:** show notice titles, kinds and links in the version picker ([98772f6](https://github.com/Viren070/AIOStreams/commit/98772f647a63368b800e11d80eed8d249076a72d))
* **frontend:** sign in with the password on jellyfin picker addresses ([95e656d](https://github.com/Viren070/AIOStreams/commit/95e656d339b99013e585eb870769b09ebe7672eb))
* **jellyfin-web:** add a hero that follows the selected card ([4c7f50d](https://github.com/Viren070/AIOStreams/commit/4c7f50d986f3a0ab32b4ad5e1002df1390ed6e42))
* **jellyfin-web:** add a season menu and drop the season watched button ([1329dfe](https://github.com/Viren070/AIOStreams/commit/1329dfe49e0720a5f4a7c9c214a5c2e9c7282b95))
* **jellyfin-web:** add a setting to merge continue watching and next up ([8b97546](https://github.com/Viren070/AIOStreams/commit/8b975461a348135d15429f38fb00928948a0cb65))
* **jellyfin-web:** add a settings page ([feb8517](https://github.com/Viren070/AIOStreams/commit/feb8517d45ba5c8de841e7c5a03d9297cd8c174a))
* **jellyfin-web:** add a standalone build that picks its server ([c0ab405](https://github.com/Viren070/AIOStreams/commit/c0ab405fab73f41417ec87494d0ad6c8b57b5711))
* **jellyfin-web:** add chapters to the desktop app's player ([456a621](https://github.com/Viren070/AIOStreams/commit/456a6217c4f522e520e1ce6d8b306f6f492bab2e))
* **jellyfin-web:** add data-ui selectors across the app ([7e2022f](https://github.com/Viren070/AIOStreams/commit/7e2022f7abde3e75850e0c75a607cee52d4c5890))
* **jellyfin-web:** add previous and next episode to the player ([a738260](https://github.com/Viren070/AIOStreams/commit/a73826070a0971b7824bb36e102098b733a8d91f))
* **jellyfin-web:** add the desktop app as a playback host ([5561530](https://github.com/Viren070/AIOStreams/commit/5561530cf612657967daef7d1c5a2fe094ebb696))
* **jellyfin-web:** add themes and custom CSS ([d14e276](https://github.com/Viren070/AIOStreams/commit/d14e2767241b0526f003faaa9b54de2c31c655f6))
* **jellyfin-web:** cap how wide hero and title backdrops get ([485b52b](https://github.com/Viren070/AIOStreams/commit/485b52bc75afa379a197d4355e81954ee11e036e))
* **jellyfin-web:** confirm before removing a saved server ([f5301d3](https://github.com/Viren070/AIOStreams/commit/f5301d3c626a1d908f8e38eb7a345af29d85a930))
* **jellyfin-web:** fit, crop or stretch the picture ([df8838f](https://github.com/Viren070/AIOStreams/commit/df8838f29182b5a03e50ee134c1aea38bd8db6a1))
* **jellyfin-web:** flash seeks on the side they skip to ([042065a](https://github.com/Viren070/AIOStreams/commit/042065a72280987507970230f4b31e8653760ca6))
* **jellyfin-web:** hide the browser's right-click menu in the desktop app and the player ([8279bf8](https://github.com/Viren070/AIOStreams/commit/8279bf809858bc4d9b8ba74a563b0f832f196f32))
* **jellyfin-web:** keep a search history per user ([62b344d](https://github.com/Viren070/AIOStreams/commit/62b344dd0b685494b335308a249f3027de2ceda9))
* **jellyfin-web:** let the latest episode button press win ([e4f12dc](https://github.com/Viren070/AIOStreams/commit/e4f12dcb379de9ae0a80b241a5b9a4e0c8cb6b2a))
* **jellyfin-web:** list a picker address's users at sign-in ([49dd070](https://github.com/Viren070/AIOStreams/commit/49dd070ce4d2912284d5d0eea8589c2c645a7e75))
* **jellyfin-web:** mark watched up to an episode on any server ([8bd314b](https://github.com/Viren070/AIOStreams/commit/8bd314b3284bef4d9f5a9f6386f18b8cd3ad0524))
* **jellyfin-web:** move account actions from the sidebar into an avatar menu ([1582c65](https://github.com/Viren070/AIOStreams/commit/1582c65351cf66f275d11a06087eeb8640e24dc4))
* **jellyfin-web:** move row arrows off the artwork into the row's header ([eaea9c1](https://github.com/Viren070/AIOStreams/commit/eaea9c192b1bb9a596ffa17fea5f024d227ae084))
* **jellyfin-web:** offer next up as a featured source ([53bdc0d](https://github.com/Viren070/AIOStreams/commit/53bdc0d3986af55b64f21ce8f23fb9b74a3b8123))
* **jellyfin-web:** offer the next episode near the end ([75342eb](https://github.com/Viren070/AIOStreams/commit/75342eb5b749fff7ef44c5183368c51608e5c029))
* **jellyfin-web:** open the desktop app's logs and copy diagnostics from settings ([a729d0b](https://github.com/Viren070/AIOStreams/commit/a729d0bc2c6223854719ddd9f46afe267b2d607b))
* **jellyfin-web:** play the first version on by default when none matches ([f89518f](https://github.com/Viren070/AIOStreams/commit/f89518f7537c493de2c1b05798f33954819f6b46))
* **jellyfin-web:** point browsers to the desktop app ([eff3d03](https://github.com/Viren070/AIOStreams/commit/eff3d036fcba3bf0d238e16d5ee2d61720a6a601))
* **jellyfin-web:** resume straight into the last-played version ([036c434](https://github.com/Viren070/AIOStreams/commit/036c434c6ebce2bd073c1ac997358d9e2524b778))
* **jellyfin-web:** scroll player menu lists on their own, keeping subtitle sync in view ([4c2e491](https://github.com/Viren070/AIOStreams/commit/4c2e4914a3ce506d47cac5b5dcc04afcf36e8c48))
* **jellyfin-web:** show a notice while another episode's versions load ([76d358b](https://github.com/Viren070/AIOStreams/commit/76d358b95aec3a8538b2d8665b5a86ffd8d14e06))
* **jellyfin-web:** show desktop app updates and switch their channel ([7831b0a](https://github.com/Viren070/AIOStreams/commit/7831b0a8e324e79907a4cee71856a206ef976554))
* **jellyfin-web:** show sub-collections on a collection's page ([c50f123](https://github.com/Viren070/AIOStreams/commit/c50f123e89b423c69796b20ee2155895c65b48d0))
* **jellyfin-web:** show the show's logo for episodes in the hero ([e192573](https://github.com/Viren070/AIOStreams/commit/e192573d724516564ae2d220d833092d6ce1385e))
* **jellyfin-web:** show the signed-in user's own activity on any server ([278d3e0](https://github.com/Viren070/AIOStreams/commit/278d3e097917fd2a42c3d277d7845b850d3de127))
* **jellyfin-web:** sign in as AIOStreams Desktop on the computer's name in the desktop app ([08daa97](https://github.com/Viren070/AIOStreams/commit/08daa974f4f8c503b0671be7a61017873cb95965))
* **jellyfin-web:** sign in with Quick Connect ([170adac](https://github.com/Viren070/AIOStreams/commit/170adac01a3e954dee2a5f56425ab6b6077aaa3f))
* **jellyfin-web:** skip by the file's chapters in the desktop app ([3bd7ec4](https://github.com/Viren070/AIOStreams/commit/3bd7ec4f6057e06c10394f9986b420cf2a76042e))
* **jellyfin-web:** split search results into movie and show rows ([cc9d024](https://github.com/Viren070/AIOStreams/commit/cc9d0247dec8526e85989cc4273de4f253430a32))
* **jellyfin-web:** start pages at the rail and run rows to the edge ([a062be3](https://github.com/Viren070/AIOStreams/commit/a062be362ac83482a83bbb965f2ca810db625f87))
* **jellyfin-web:** sync subtitles and switch versions in the player ([2c75b60](https://github.com/Viren070/AIOStreams/commit/2c75b60a6d809e96fb012d275f8858ce4cde5c1a))
* **jellyfin-web:** sync subtitles by tapping when a line is heard and when it shows ([1d7c6fa](https://github.com/Viren070/AIOStreams/commit/1d7c6fac322168f1238e1ca70fd2eec5adc0968e))
* **jellyfin-web:** work with any Jellyfin server ([da200a0](https://github.com/Viren070/AIOStreams/commit/da200a03e14c4d228ec21113034d99378d390ba0))
* **jellyfin/segments:** add PMDB provider ([1342ab8](https://github.com/Viren070/AIOStreams/commit/1342ab8510ab8489d2a946628b42be07fc2a9318))
* **jellyfin/segments:** answer once the requested marker types are decided ([4edf5c9](https://github.com/Viren070/AIOStreams/commit/4edf5c976b256f387519d8b885553b45bcb0f490))
* **jellyfin/segments:** implement MediaSegments for intros, recaps and credits from IntroDB, AniSkip and Anime-Skip ([5786b1a](https://github.com/Viren070/AIOStreams/commit/5786b1a4ed4a47665beae4eb496c536327940348))
* **jellyfin/segments:** resolve IMDb ids for TMDB-keyed movies ([b107a10](https://github.com/Viren070/AIOStreams/commit/b107a108d78dc4f813d942541559f35b86fee312))
* **jellyfin/segments:** share identical provider lookups between concurrent requests ([4edf5c9](https://github.com/Viren070/AIOStreams/commit/4edf5c976b256f387519d8b885553b45bcb0f490))
* **jellyfin/segments:** support movie end credits from IntroDB ([5ef9d51](https://github.com/Viren070/AIOStreams/commit/5ef9d5160017aa4ccbf8d84aa774616593d3667c))
* **jellyfin:** add a mark watched up to here episode action ([ea7f171](https://github.com/Viren070/AIOStreams/commit/ea7f171d17fa85fbefe72ce33a515c51f102659d))
* **jellyfin:** add a short sign-in picker address from a configuration's alias ([1b7146a](https://github.com/Viren070/AIOStreams/commit/1b7146a31aca484ecde0b31cd751de8e84508e7a))
* **jellyfin:** add a versions feature for the aiostreams version object ([c79220d](https://github.com/Viren070/AIOStreams/commit/c79220dcd0f2cf8a9ca81baf9935e1a69b5a1949))
* **jellyfin:** add a web app at /web ([5c116c4](https://github.com/Viren070/AIOStreams/commit/5c116c49ffc3e697fa596f89c0d2cffd14e68f90))
* **jellyfin:** add api keys ([5a95a5f](https://github.com/Viren070/AIOStreams/commit/5a95a5fbfd4669f3d220b6d4c9a12f87363b26df))
* **jellyfin:** add library limit and search catalog concurrency limit ([022d5bf](https://github.com/Viren070/AIOStreams/commit/022d5bf72b9a36e33b9eed9577b372254e704f15))
* **jellyfin:** add row and list episode layouts ([6d0b7d1](https://github.com/Viren070/AIOStreams/commit/6d0b7d1f9cc3223f1882b971003e351021d60ea4))
* **jellyfin:** choose trackers per user ([b960e8d](https://github.com/Viren070/AIOStreams/commit/b960e8d0eb1b1edfa6fd00504fb3ea5d995e9c3d))
* **jellyfin:** decide playable entries before a sweep lands ([1ad2f1f](https://github.com/Viren070/AIOStreams/commit/1ad2f1f0f158e2a109721bc47d08f03a245e6a4f))
* **jellyfin:** derive version ids from the release instead of its position ([b865b1a](https://github.com/Viren070/AIOStreams/commit/b865b1a17e530edf5018b56df87002d6bbe78bec))
* **jellyfin:** draw the web app edge to edge ([7a1853b](https://github.com/Viren070/AIOStreams/commit/7a1853b4eed1955a13db5498042353ce469c35e5))
* **jellyfin:** enable skip markers by default ([2001105](https://github.com/Viren070/AIOStreams/commit/2001105e6ce3e99e5005221fbc86dd86c8d96356))
* **jellyfin:** enable the api and watch state by default ([cc82343](https://github.com/Viren070/AIOStreams/commit/cc82343ae42db342cb8a4c2f5e25f01b592db382))
* **jellyfin:** enrich external subtitle tracks ([0f5ad0d](https://github.com/Viren070/AIOStreams/commit/0f5ad0d580933b511aca73f8ad30a5c20681ac76))
* **jellyfin:** fall back through item backdrops to a poster wash ([61bf600](https://github.com/Viren070/AIOStreams/commit/61bf6003e605b21f9a04173d692b098a51e21ae1))
* **jellyfin:** give the web app each version's own id in PlaybackInfo ([42b6722](https://github.com/Viren070/AIOStreams/commit/42b67228e53a62f8746467de270394a4d659440a))
* **jellyfin:** let one configuration sign in as several users ([76f8be1](https://github.com/Viren070/AIOStreams/commit/76f8be1910eee7c11789f19e6f4298a747f0c51e))
* **jellyfin:** list numbered tracks from known languages ([43bc30e](https://github.com/Viren070/AIOStreams/commit/43bc30ea66342b747f0bb4b867175548af1dadbf))
* **jellyfin:** list playing sessions in /Sessions ([eb3a182](https://github.com/Viren070/AIOStreams/commit/eb3a18284909ad552bc81fbb0e03d62371e614b7)), closes [#1327](https://github.com/Viren070/AIOStreams/issues/1327)
* **jellyfin:** list the server's extensions and honour GenreIds in a library ([414a0e7](https://github.com/Viren070/AIOStreams/commit/414a0e7c08007e3f5b5035ddb40bc0021343349d))
* **jellyfin:** mark channel sources live ([58a7929](https://github.com/Viren070/AIOStreams/commit/58a7929774fa1273095ff442b3b604a16609fbf0))
* **jellyfin:** open clamped overviews from a More button ([6c828f9](https://github.com/Viren070/AIOStreams/commit/6c828f900374c6ee1164aaa028887ed955d83b3b))
* **jellyfin:** pass external notice links to clients ([f3fc09c](https://github.com/Viren070/AIOStreams/commit/f3fc09c2ff56bd90e967a938bb8c8febe451e893))
* **jellyfin:** person details and filmography from TMDB ([85af525](https://github.com/Viren070/AIOStreams/commit/85af525c57012d42142d964c64046a4f9fcb98e1))
* **jellyfin:** PINs for users ([90f1a24](https://github.com/Viren070/AIOStreams/commit/90f1a24c87754c6e7a5765189d26a90a60370cf9))
* **jellyfin:** play entries that have nothing to open ([4aba386](https://github.com/Viren070/AIOStreams/commit/4aba386bcc775e8c28a6e6ebaa1800d13bc9e10a))
* **jellyfin:** read extended meta fields ([11b257c](https://github.com/Viren070/AIOStreams/commit/11b257c1357efb4edc6a0b48e92382a37b526e8e))
* **jellyfin:** recommend similar titles from TMDB ([798cdbe](https://github.com/Viren070/AIOStreams/commit/798cdbe630542d251529128b1347f30fd146282c))
* **jellyfin:** report hearing impaired, original and other track flags on media streams ([fdb324f](https://github.com/Viren070/AIOStreams/commit/fdb324f464e7ee440ce4b5b68ddfa3e4b0d89bf3))
* **jellyfin:** report playback and watched marks to watch-state addons ([d1c1b1b](https://github.com/Viren070/AIOStreams/commit/d1c1b1b80ee034faf0638e940f244064a4d612fb))
* **jellyfin:** require the password on picker addresses and aliases ([8c990f0](https://github.com/Viren070/AIOStreams/commit/8c990f0ae0f55203956208d6f2c50f8019d06088))
* **jellyfin:** send each version's binge group ([59d9a90](https://github.com/Viren070/AIOStreams/commit/59d9a90bf1647999e088610bb17e9ad33bf23eba))
* **jellyfin:** send the configure page's address in the public server info ([eaefbb9](https://github.com/Viren070/AIOStreams/commit/eaefbb91a5431c7000d814cdbf821574670f723b))
* **jellyfin:** send undropped when a play picks a dropped show back up ([8ecd577](https://github.com/Viren070/AIOStreams/commit/8ecd5773919a25937a6e57585574371b92ca2328))
* **jellyfin:** serve a Jellyfin-compatible API so Jellyfin clients can browse and play ([dd8ea9c](https://github.com/Viren070/AIOStreams/commit/dd8ea9c36bd6853a3661669940350bbbaeb341c5))
* **jellyfin:** serve collections of any title type ([6be31e0](https://github.com/Viren070/AIOStreams/commit/6be31e077fe5b06bcc327709d06f79df9ff3054f))
* **jellyfin:** serve the web app with its own PWA manifest ([b508b2e](https://github.com/Viren070/AIOStreams/commit/b508b2eb411a8558d7545bea5bae31f02b141d65))
* **jellyfin:** show addon notices, errors and statistics as versions ([c998327](https://github.com/Viren070/AIOStreams/commit/c998327e8889290f2a9fd9e8957f49d3909b0ede))
* **jellyfin:** show watch-state trackers from the configuration in a Trackers tab ([e09a055](https://github.com/Viren070/AIOStreams/commit/e09a055ec0933ad58b1395475bedf82b60d81a83))
* **jellyfin:** sign in with a PIN alone on the picker address ([53df916](https://github.com/Viren070/AIOStreams/commit/53df9160eb7ce60cfce33e081107b87cfbd520cc))
* **jellyfin:** store users' playback preferences ([24db694](https://github.com/Viren070/AIOStreams/commit/24db694d7ae4cb6f25abaaef1a17dd45bf83d126))
* **linked-accounts:** make the per-user link limit configurable ([cf80bb0](https://github.com/Viren070/AIOStreams/commit/cf80bb0c156aacd63509cadfa056765a7260cdf6))
* **media-info:** keep each probed audio and subtitle track ([14ac79c](https://github.com/Viren070/AIOStreams/commit/14ac79cdc1839f063b99bd7fc309d8ed20070f7e))
* **media-info:** parse commentary, dub, original and accessibility flags on audio and subtitle tracks ([fdb324f](https://github.com/Viren070/AIOStreams/commit/fdb324f464e7ee440ce4b5b68ddfa3e4b0d89bf3))
* **parser:** ignore repost suffixes when parsing names ([1563000](https://github.com/Viren070/AIOStreams/commit/15630004b80a8f3acb7d16e7f5ee0ecc261c70c5))
* **parser:** update parse-torrent-title to 0.9.0 ([6a88d69](https://github.com/Viren070/AIOStreams/commit/6a88d69b6f35485d05fa82887365994b44f141ed))
* **presets/bitmagnet:** expose search mode option ([b1c145a](https://github.com/Viren070/AIOStreams/commit/b1c145a5ce2e02e1601c54dafbec78fc980bee78)), closes [#1322](https://github.com/Viren070/AIOStreams/issues/1322)
* **presets/newznab:** add SquareEyed indexer ([#1350](https://github.com/Viren070/AIOStreams/issues/1350)) ([6d37fe3](https://github.com/Viren070/AIOStreams/commit/6d37fe32ee467fc42e96aad7e082b95b86f95d2c))
* **presets:** add penguplay preset ([ff01f94](https://github.com/Viren070/AIOStreams/commit/ff01f94a0730443848938f967409700833e2ec2d))
* **ratelimit:** let a route spend a limiter token without failing the request ([dd8ea9c](https://github.com/Viren070/AIOStreams/commit/dd8ea9c36bd6853a3661669940350bbbaeb341c5))
* **release-blocklist:** add a master enable/disable toggle ([#1330](https://github.com/Viren070/AIOStreams/issues/1330)) ([3d7c536](https://github.com/Viren070/AIOStreams/commit/3d7c536157829ba949658679c2e22fcc29f6b6ec))
* remember config sign-ins by default ([1e405f4](https://github.com/Viren070/AIOStreams/commit/1e405f4f8170c2e04b7a1c13c286136e85c15803))
* **schemas:** add native epg fields ([e6daf4a](https://github.com/Viren070/AIOStreams/commit/e6daf4a8c99360bb0249b86cf9d484b973c3e827))
* **sel:** add audioTitle() and subtitleTitle() filters ([ec2ec03](https://github.com/Viren070/AIOStreams/commit/ec2ec032e71fb67c02c25f8f8f9cf13913cc302e))
* **sel:** add audioTrack() and subtitleTrack() filters ([0ae7d3e](https://github.com/Viren070/AIOStreams/commit/0ae7d3ebb1746d51ba4d0d6433eb58bc4e4d24e9))
* **sel:** add editions(), network(), container() and extension() filters ([0ae7d3e](https://github.com/Viren070/AIOStreams/commit/0ae7d3ebb1746d51ba4d0d6433eb58bc4e4d24e9))
* **settings:** add an orderable multi-select field ([2f2e1f0](https://github.com/Viren070/AIOStreams/commit/2f2e1f09711164d8c73b9f562380c597fd87c89c))
* **settings:** add Jellyfin and Watch State tabs ([bfce5d1](https://github.com/Viren070/AIOStreams/commit/bfce5d1fcd07be4fedcef1932aba7d485a4f97fb))
* show the server's build in About and diagnostics ([c08e496](https://github.com/Viren070/AIOStreams/commit/c08e49601204640b5c870cec8c18b6e250d79c71))
* **ui:** add a colour input ([4cffffe](https://github.com/Viren070/AIOStreams/commit/4cffffe8d4f4f006627c82e3ee6591edc29d95d4))
* **ui:** allow the tab indicator animation to be turned off ([1780c48](https://github.com/Viren070/AIOStreams/commit/1780c4874dbac4148015e6a5423c8159009d3f06))
* **variants:** add an insert instruction for list positions ([022b0e1](https://github.com/Viren070/AIOStreams/commit/022b0e1488799a3758c2b10b6b630837b257cd21))
* **variants:** let [*] walk an object's values ([5afa43c](https://github.com/Viren070/AIOStreams/commit/5afa43cd58fadca8cdfb0397ee01ab25dee7b43e))
* **watch-state:** add the watch_state addon resource ([02d1d4e](https://github.com/Viren070/AIOStreams/commit/02d1d4e673ea0bd204ceb173281b7f8ebbcbb03a))
* **watch-state:** hide and report dropped shows ([1dfeaaa](https://github.com/Viren070/AIOStreams/commit/1dfeaaac76903a224f21ae287c8b5b8dce548904))
* **watch-state:** record watch state and playback sessions ([67c9791](https://github.com/Viren070/AIOStreams/commit/67c97914362cfde2b3f5a9cb9a2cc7dd7cd33c7a))
* **watch-state:** sync addon watchlists with favourites ([9a58fb2](https://github.com/Viren070/AIOStreams/commit/9a58fb2fae56f4aa32c58dd8be0bfb822836ef34))
* **watch-state:** sync playback and watch history with addons that declare watch_state ([60aa8b6](https://github.com/Viren070/AIOStreams/commit/60aa8b6b8891cfef8ef7ae40c8860cde792155bd))


### Bug Fixes

* allow any resource string ([64f9e21](https://github.com/Viren070/AIOStreams/commit/64f9e21b9194e605fa10653e92d9e3162bf9595d))
* **anime-database:** preserve IMDb identity for episode mappings ([#1301](https://github.com/Viren070/AIOStreams/issues/1301)) ([e2224d9](https://github.com/Viren070/AIOStreams/commit/e2224d9aa1bcf22bb9e839e1b096017db2a6d656))
* **anime:** match releases numbered in tvdb's season ([5d319f5](https://github.com/Viren070/AIOStreams/commit/5d319f5b588124b28c969e5c2058c34f9092951f))
* **anime:** scope imdb hints and fix episode mapping ([cdaee68](https://github.com/Viren070/AIOStreams/commit/cdaee68dbf5f6bb3bc384dfceff1134d6747411f))
* **api:** refuse encrypted passwords on the jellyfin routes ([f1b78df](https://github.com/Viren070/AIOStreams/commit/f1b78df3246cd1c64e9f7ac5c783e0214f568cdc))
* **builtins/easynews-search:** preserve season and episode separators ([#1284](https://github.com/Viren070/AIOStreams/issues/1284)) ([3686c3d](https://github.com/Viren070/AIOStreams/commit/3686c3d2a07936f09e8cc704b8eae40192e73320))
* **builtins/library:** escape item ids ([f8f3f83](https://github.com/Viren070/AIOStreams/commit/f8f3f8342045906e42104bdb0780624e0391102e))
* **builtins:** compute torrent age from pubDate for torznab/prowlarr ([#1306](https://github.com/Viren070/AIOStreams/issues/1306)) ([f1daac3](https://github.com/Viren070/AIOStreams/commit/f1daac30440f5ae37a9b82f5f458419e539e10ba))
* **builtins:** preserve zero seeder counts ([#1320](https://github.com/Viren070/AIOStreams/issues/1320)) ([23c7749](https://github.com/Viren070/AIOStreams/commit/23c774990216f3345d3caa8fa280851a4cdacdda))
* **cache:** make a forced write wait for a flush already in progress ([3feb117](https://github.com/Viren070/AIOStreams/commit/3feb11774971cf14e262a98fc4aee438eae22f64))
* **cache:** retry redis writes from a failed flush instead of dropping them ([f3ddb83](https://github.com/Viren070/AIOStreams/commit/f3ddb83ad8611e5033bfa6c224e92f3823921bc7))
* **cache:** slide TTLs on the Redis and SQL backends ([3feb117](https://github.com/Viren070/AIOStreams/commit/3feb11774971cf14e262a98fc4aee438eae22f64))
* **config:** use `byteSize` schema for max pull response bytes ([64ff9ba](https://github.com/Viren070/AIOStreams/commit/64ff9ba8ab6c9f647a494bca2d3325da23e30eb8))
* **core/sync:** log each fetch failure once ([4a5d387](https://github.com/Viren070/AIOStreams/commit/4a5d387be6eb7ba44216f22e65ad326a4c3a0f84))
* **core/sync:** make the vouched URL list the refresh set ([a6554f2](https://github.com/Viren070/AIOStreams/commit/a6554f22eaace70e32dd304d4c3241e418642337))
* **core/sync:** stop refetching every URL on allowlist changes ([e293f11](https://github.com/Viren070/AIOStreams/commit/e293f1175d4ef155f79514ba3ed14935e54ce89b))
* **core:** make trailer source and type optional ([19d7c12](https://github.com/Viren070/AIOStreams/commit/19d7c1294fc2fec70755a4e5864485eb67793ab5))
* **core:** repair garbled startup warning ([f8c6db9](https://github.com/Viren070/AIOStreams/commit/f8c6db973eebfc3b7e2fc94cea1a726752751903))
* **core:** revive DOMException from the lock cache ([105d9de](https://github.com/Viren070/AIOStreams/commit/105d9de813f528df841529851dbbbec8d72f45e9))
* **debrid/torbox:** align timeoutMs with stremthru ([#1281](https://github.com/Viren070/AIOStreams/issues/1281)) ([0ddf328](https://github.com/Viren070/AIOStreams/commit/0ddf328bb63d21805832cc2f4deec3b347838925))
* **debrid:** count an account item as cached only when the service says so ([bc4acbf](https://github.com/Viren070/AIOStreams/commit/bc4acbf70c3c558cc9a2f42fa801b6d312b008bd))
* **dedup:** take languages and tracks from a probed source instead of merging them ([e5b5182](https://github.com/Viren070/AIOStreams/commit/e5b51820805fe03263abf2e5b1c1753e20d391be))
* **distributed-lock:** release redis locks before publishing ([668aa4d](https://github.com/Viren070/AIOStreams/commit/668aa4d8284a70188a8642a92f4791a4f75a3966))
* **distributed-lock:** run the work when the holder finishes before a waiter subscribes ([7afe512](https://github.com/Viren070/AIOStreams/commit/7afe5122e105a17a7519b878b460718702b58223))
* **docs:** version changelog preview image links by their content ([876a481](https://github.com/Viren070/AIOStreams/commit/876a48125506975b49ae118ff84ef2c4535868f0))
* **filters:** route digital-release rejections by which rule matched ([#1333](https://github.com/Viren070/AIOStreams/issues/1333)) ([b767cd4](https://github.com/Viren070/AIOStreams/commit/b767cd41c0a96f98a3f4d2bb7b4bf50830bebeb9))
* **filters:** run the digital release check once per request ([168a94f](https://github.com/Viren070/AIOStreams/commit/168a94fc0b29291c8103055740c1516a4abeea34))
* **filters:** stop forcing the digital-release info stream for single stale results ([#1328](https://github.com/Viren070/AIOStreams/issues/1328)) ([0c9f895](https://github.com/Viren070/AIOStreams/commit/0c9f895c3844abe8fc4acca3aceb7eced97c8fd2))
* **formatter:** stop the formatter browser's tab indicator replaying ([4ebb7ce](https://github.com/Viren070/AIOStreams/commit/4ebb7ce945506648e3ca198a62f996f0cdc45333))
* **frontend:** add no-referrer for addon logos ([#1347](https://github.com/Viren070/AIOStreams/issues/1347)) ([1c60ba4](https://github.com/Viren070/AIOStreams/commit/1c60ba4385398a8e214254d0f3918367bc423c45))
* **frontend:** anchor popped sign-in views to the screen ([22575a1](https://github.com/Viren070/AIOStreams/commit/22575a170f5b62425de2e8ca26c1e555b6597ff0))
* **frontend:** blur the focused field on bottom nav taps ([28b0242](https://github.com/Viren070/AIOStreams/commit/28b0242624a92192cb604c5a2323aee883c2f6c3))
* **frontend:** clarify digital release filter description scope ([#1310](https://github.com/Viren070/AIOStreams/issues/1310)) ([346e8e0](https://github.com/Viren070/AIOStreams/commit/346e8e0dbb7b271c50b19d29d5519b5b2586b277))
* **frontend:** disable desktop subtitles with track 0 instead of -1 ([37be686](https://github.com/Viren070/AIOStreams/commit/37be68628f6d96b971f05737f6df3116ee415606))
* **frontend:** end the version picker's art at the list ([b644af6](https://github.com/Viren070/AIOStreams/commit/b644af6d529ab62a965da3f6c777bc6af9c71eef))
* **frontend:** keep context menus on screen ([46150fb](https://github.com/Viren070/AIOStreams/commit/46150fb4daf15423d0f3759dd26ec7446d107524))
* **frontend:** keep loaded configs' values when status arrives late ([9fd6c67](https://github.com/Viren070/AIOStreams/commit/9fd6c671ad150df8c09275e9e9de9dfb7418915f))
* **frontend:** keep the Profile card of a saved configuration after a reload ([d76e44d](https://github.com/Viren070/AIOStreams/commit/d76e44db7b0cf8a28dfed23884d4176d8903c093))
* **frontend:** mark the web app search box as a search input ([510a2b0](https://github.com/Viren070/AIOStreams/commit/510a2b094c5c7daefcc8990824a26bbacecc1013))
* **frontend:** only report value changes the user made ([f597c79](https://github.com/Viren070/AIOStreams/commit/f597c79bd390627281f7c7f14b1c1cdacdbf02ca))
* **frontend:** only select text meant to be copied in the web app ([48c8064](https://github.com/Viren070/AIOStreams/commit/48c8064ec1b7c871fa5ad36159f864c9f0d846a6))
* **frontend:** re-check drafts on save and compare them with the review diff ([1442fc5](https://github.com/Viren070/AIOStreams/commit/1442fc58add0a0ac9f6a8f58ebad84ae8adc877a))
* **frontend:** render the season pill check as a right icon ([55ae08e](https://github.com/Viren070/AIOStreams/commit/55ae08e9dd28c0ba8152a520242c70ea789adccf))
* **frontend:** size the version picker art by width ([04166b8](https://github.com/Viren070/AIOStreams/commit/04166b8abce48124d7d5b6b9245b0a65909d34af))
* **frontend:** stop animating diff viewer tabs ([819470c](https://github.com/Viren070/AIOStreams/commit/819470c1c929ceceac6c00b16f8a101eb00c4f93))
* **frontend:** stop clipboard copies hanging in embedded browsers ([df0a3fe](https://github.com/Viren070/AIOStreams/commit/df0a3fe5e7c923a0169e742b0cf1def76ad7c50e))
* **frontend:** try the next image when a card's fails to load ([07415a3](https://github.com/Viren070/AIOStreams/commit/07415a394fd3122f00edc884e59b92d6871971aa))
* **http:** back off on 429 using Retry-After ([#1292](https://github.com/Viren070/AIOStreams/issues/1292)) ([f48573d](https://github.com/Viren070/AIOStreams/commit/f48573dbef045002933c5042efd70e76d73c6911))
* ignore desktop-nightly when finding the latest server nightly ([dc7d470](https://github.com/Viren070/AIOStreams/commit/dc7d47097cfd42ffaec13c0b0928097bf2c46dad))
* **jellyfin-web:** ask the server again for a version picked from the list ([84451ee](https://github.com/Viren070/AIOStreams/commit/84451ee4a2f8eeb2489d111fa26ab904840ba38d))
* **jellyfin-web:** clamp overviews by height instead of line-clamp ([a99e6fb](https://github.com/Viren070/AIOStreams/commit/a99e6fb8a3a5d498d975874c937538a34f2abcf9))
* **jellyfin-web:** clear the episode lookup notice when it resolves at once ([c3a3cd0](https://github.com/Viren070/AIOStreams/commit/c3a3cd0b95b9e292ca8f612ffec627653314399e))
* **jellyfin-web:** define NEXT_PUBLIC_PLATFORM for the ui kit ([95a39f0](https://github.com/Viren070/AIOStreams/commit/95a39f079391d804ab71654d6f9365513ff6834e))
* **jellyfin-web:** drop the scroll lock's scrollbar margin ([f6465ae](https://github.com/Viren070/AIOStreams/commit/f6465ae79500df1a22dee16057dccf1d0d07b4bb))
* **jellyfin-web:** handle undated plays and servers that ignore the played filter ([e2016eb](https://github.com/Viren070/AIOStreams/commit/e2016ebdd2966e1486a34cd73a9698c00092ca1a))
* **jellyfin-web:** hide empty catalog rows' placeholders ([bf394e7](https://github.com/Viren070/AIOStreams/commit/bf394e796b86b3f03de189484ec0da2f9e16188b))
* **jellyfin-web:** keep a subtitle URL's query when asking for WebVTT ([ee6aa0e](https://github.com/Viren070/AIOStreams/commit/ee6aa0ee64fc7fbd60495a366fb6d5e7ddb5fc5d))
* **jellyfin-web:** keep sticky parts in place while a menu locks scrolling ([aaa0cfb](https://github.com/Viren070/AIOStreams/commit/aaa0cfbdfb65a7886a18c5d0ac140d144ad71ea5))
* **jellyfin-web:** keep the page scrollbar on the server screens too ([c69dcc9](https://github.com/Viren070/AIOStreams/commit/c69dcc94ceb13b79e61464bb12a84b3b1aa8fe5e))
* **jellyfin-web:** let filter tabs scroll on narrow screens ([c54bab0](https://github.com/Viren070/AIOStreams/commit/c54bab02a3029d7575678a5bbfd777b889283144))
* **jellyfin-web:** offer syncing to a line only for subtitles the player can read ([1d4efb6](https://github.com/Viren070/AIOStreams/commit/1d4efb6778a51b397b9c6a1012f843d98fcaa29b))
* **jellyfin-web:** scroll a new page before its first paint ([9854832](https://github.com/Viren070/AIOStreams/commit/98548323de487bdafbdb1bee8329691fe3077d05))
* **jellyfin-web:** unpause mpv before each file in the desktop player ([0c4f9e6](https://github.com/Viren070/AIOStreams/commit/0c4f9e6ae13eb579acdacbfc7be3074f71c85a64))
* **jellyfin:** anchor next up on the last episode watched ([12a1735](https://github.com/Viren070/AIOStreams/commit/12a1735464eb8ec88289f0c312ed117793974a3c))
* **jellyfin:** charge pin attempts before checking them ([c89e21e](https://github.com/Viren070/AIOStreams/commit/c89e21ea14bcb038a54184cde8018a081003db9b))
* **jellyfin:** don't paginate on search ([ce27dc1](https://github.com/Viren070/AIOStreams/commit/ce27dc1745f59654148f2f197685b812d761ed78))
* **jellyfin:** fall back through episode images in the info banner ([190774c](https://github.com/Viren070/AIOStreams/commit/190774c48124ff4cdd3ccc457301f4f88fe96cf6))
* **jellyfin:** fall back to the cast photo on person items ([ed90002](https://github.com/Viren070/AIOStreams/commit/ed9000218137dd9462dacf39b0d89881690d9792))
* **jellyfin:** fill the phone version picker with placeholders ([931a03e](https://github.com/Viren070/AIOStreams/commit/931a03e0621f403e60d451e62757ee100f7ca8f1))
* **jellyfin:** keep a version's added subtitles when its streams are resolved again ([9bebe70](https://github.com/Viren070/AIOStreams/commit/9bebe70a41c16d827965d3841c0d23dcf89b7d62))
* **jellyfin:** keep episode ratings their own ([f11ab35](https://github.com/Viren070/AIOStreams/commit/f11ab35fa218f878e9709d4fddfa994e4cf64167))
* **jellyfin:** keep live playback out of watch state ([1d42966](https://github.com/Viren070/AIOStreams/commit/1d429667ed27e02c8889af3be9d30885d9567494))
* **jellyfin:** list embedded tracks only in the file's own order ([407c323](https://github.com/Viren070/AIOStreams/commit/407c323315479072f23f928da570e29eea14e951))
* **jellyfin:** log why a catalog page returned errors ([24f1fab](https://github.com/Viren070/AIOStreams/commit/24f1fabeae6c99177215ede25096c543d5748572))
* **jellyfin:** mark a show watched once its aired episodes are ([8470854](https://github.com/Viren070/AIOStreams/commit/84708540dfe8de43ba82f6ac9f6d49a4c3f7bc30))
* **jellyfin:** play and sign in from the Android app ([e1aff12](https://github.com/Viren070/AIOStreams/commit/e1aff12779a79c6f2c466eb0cf4a01ca2e14dc79))
* **jellyfin:** play streams carried on a meta's video instead of querying stream addons ([37955a9](https://github.com/Viren070/AIOStreams/commit/37955a9239a7a0486d4f70fc41ec5847d288b6c4))
* **jellyfin:** read seasonPosters keyed by season ([99b62d5](https://github.com/Viren070/AIOStreams/commit/99b62d5a8b5fb7ad3c660aba0df26b4e2db915fa))
* **jellyfin:** rebuild the signed-in user for requests without a token ([6717441](https://github.com/Viren070/AIOStreams/commit/6717441cb2e5cd32a2a12a134c9dc4709fb656f3))
* **jellyfin:** reuse a failed resolve for 30 seconds instead of retrying on every playback request ([37845e0](https://github.com/Viren070/AIOStreams/commit/37845e0dbd83b921809f1a60350161a7310fa0a0))
* **jellyfin:** send the client's token in external subtitle URLs ([5a28107](https://github.com/Viren070/AIOStreams/commit/5a28107399ebae0e4696dafaaa70629f7b91a277))
* **jellyfin:** share one stream resolve between concurrent opens of an item ([81a9719](https://github.com/Viren070/AIOStreams/commit/81a97194fb4d84972eb885c1e6a305431a3f6df0))
* **jellyfin:** show a spinner on the episode watched toggle ([15d2690](https://github.com/Viren070/AIOStreams/commit/15d2690b76f24fed2a9937fbe308030ac740c834))
* **jellyfin:** show the title when an item's logo fails to load ([a073d33](https://github.com/Viren070/AIOStreams/commit/a073d331eac1ab63c38c32f95ddab0a98443ab0b))
* **jellyfin:** skip removed catalogs in the featured setting ([9cb6f61](https://github.com/Viren070/AIOStreams/commit/9cb6f613707f5efec1bd59c422681af6703c2c0e))
* **jellyfin:** take the playback runtime from the played source ([6a7ed9c](https://github.com/Viren070/AIOStreams/commit/6a7ed9cc2091ac35085088039e04b5a8a309aa62))
* keep & and = inside catalog and subtitle extra values ([0af3424](https://github.com/Viren070/AIOStreams/commit/0af3424507e79b86733c9d0ba524411cc4eae739))
* **languages:** resolve Bokmål and Nynorsk codes to Norwegian ([c8c81f9](https://github.com/Viren070/AIOStreams/commit/c8c81f987e925b48df05e7760a8316260e261d7d))
* loosen trailer type schema ([4436496](https://github.com/Viren070/AIOStreams/commit/443649612d91e58efcfb2d96acd602f9725e6664)), closes [#1307](https://github.com/Viren070/AIOStreams/issues/1307)
* **metadata:** update default user agent for skyhook ([a82a8c0](https://github.com/Viren070/AIOStreams/commit/a82a8c0c48ca3e90b84bd307d522f2a5eaeb178b))
* **parser:** detect hls urls with a query string ([b74283f](https://github.com/Viren070/AIOStreams/commit/b74283ff549ce39af73cf4a2be3d960f28f93309))
* **parser:** match tags followed directly by an opening bracket ([579697a](https://github.com/Viren070/AIOStreams/commit/579697a420e5cb0dbff7735530017c777c573187)), closes [#1263](https://github.com/Viren070/AIOStreams/issues/1263)
* **parser:** take release groups from title parser only ([460f20b](https://github.com/Viren070/AIOStreams/commit/460f20b6790c9584d686065de188b59c8afbb1c2))
* **presets/gdrive:** fix logo ([376d716](https://github.com/Viren070/AIOStreams/commit/376d7163abcbeb24719a5a1a9188ae1d74f59a3c))
* **proxy:** stop forwarding hop-by-hop response headers ([782f819](https://github.com/Viren070/AIOStreams/commit/782f8191dbe6e6af0eb9330b45b5d1484738a88e))
* **remuxdb:** log lookup failures loudly instead of silently at debug ([#1356](https://github.com/Viren070/AIOStreams/issues/1356)) ([ff64174](https://github.com/Viren070/AIOStreams/commit/ff641743970304c4aacfb4b444fdbf9f0cd54c64))
* **remuxdb:** update lookup endpoint to match RemuxDB's current API ([#1353](https://github.com/Viren070/AIOStreams/issues/1353)) ([a8a124e](https://github.com/Viren070/AIOStreams/commit/a8a124e174ebeb44167b1d01de3ffb2c4d3355bb))
* **server:** expose Content-Range and Accept-Ranges to browser players ([#1277](https://github.com/Viren070/AIOStreams/issues/1277)) ([db8afbe](https://github.com/Viren070/AIOStreams/commit/db8afbe66ddefcf7cca8731497d4f7c605e785e2))
* **streams:** stop suppressing statistics across an await ([3e2eac0](https://github.com/Viren070/AIOStreams/commit/3e2eac03d220c89d5804f972b00173fc9725c523))
* **stremio:** stop logging the user's config on meta requests ([3bb0235](https://github.com/Viren070/AIOStreams/commit/3bb0235a1d408954f67459046dcb890aa3fd1aa6))
* **templates:** detect placeholders in any field and type inputs by field ([f62d7ee](https://github.com/Viren070/AIOStreams/commit/f62d7eebda245dcff2dd9d4a91ab9181cdca8239))
* **ui:** give plain and loading toasts a grey surface ([05c2884](https://github.com/Viren070/AIOStreams/commit/05c28846449c6178bcf3a9498c5f36e4a5152886))
* **ui:** keep toasts and title bar buttons usable while a modal is open ([2d76af3](https://github.com/Viren070/AIOStreams/commit/2d76af3eb643c8338f7993a0a125d000fa54caef))
* **ui:** stop checkbox group rows resizing when toggled ([e397310](https://github.com/Viren070/AIOStreams/commit/e39731060fe20bcf10991ad065a1103867edf2fd))
* **usenet:** look up by-id hashes outside the tree projection ([2235d53](https://github.com/Viren070/AIOStreams/commit/2235d536dd6edb8d53c5b883bbb8f7ce2b5002e8))
* **usenet:** verify file contents at import ([e4d1428](https://github.com/Viren070/AIOStreams/commit/e4d14281ee61d6e7dae754bf5bab9f15694700a6))
* **variants:** bound the instructions one request can run ([9f477fa](https://github.com/Viren070/AIOStreams/commit/9f477fa91a2331cb81e890c07071d6901392953e))
* **watch-state:** deliver fresh events ahead of backlogs ([66f1a39](https://github.com/Viren070/AIOStreams/commit/66f1a39647b6545dd11e2ff2aa69d59cd6ba3997))
* **watch-state:** key long-running anime episodes by their TVDB season ([ebb22d9](https://github.com/Viren070/AIOStreams/commit/ebb22d9d81689054e8b9f49b03a1467f29dd5155))
* **watch-state:** make playstate upsert work on postgres ([9d2b3d9](https://github.com/Viren070/AIOStreams/commit/9d2b3d9eec6e624bbb551f1bd679c46ef701729b))
* **watch-state:** match TVDB and TMDB ids to the IMDb id from the id mappings ([3a76201](https://github.com/Viren070/AIOStreams/commit/3a76201bee47b241c14cf26e0ec6be2ae90b55cd))
* **watch-state:** pick one row per series before limiting recent series ([b17c829](https://github.com/Viren070/AIOStreams/commit/b17c8293cb12c084edfa70c4c5a144e417fd69be))
* **watch-state:** round pulled times and positions to whole milliseconds ([09a9c01](https://github.com/Viren070/AIOStreams/commit/09a9c01037a2f791dbb7127d4e64fb9e563b866a))
* **wrapper:** key cached subtitles by their extras ([2dcf85c](https://github.com/Viren070/AIOStreams/commit/2dcf85c387af6f89c562dcc25c190ecd63acbc47))


### Performance Improvements

* **builtins/library:** time-slice the library scan ([9713fd0](https://github.com/Viren070/AIOStreams/commit/9713fd0825e8fc6652bffcd956ad0f6ae8c5bd32))
* **builtins:** cache only the search result fields the addons read ([c0470c5](https://github.com/Viren070/AIOStreams/commit/c0470c57c3719511e123b40905e8c078a540247f))
* **builtins:** parse each debrid file name once and yield while parsing ([0498171](https://github.com/Viren070/AIOStreams/commit/0498171d613b099a473037f77adddadec6b83c60))
* **builtins:** skip .torrent download for pre-validated bad matches ([#1259](https://github.com/Viren070/AIOStreams/issues/1259)) ([479f809](https://github.com/Viren070/AIOStreams/commit/479f809dbfdea79e28d8576c7d75e622ff3b879e))
* **cache:** compress large redis values with zstd ([28cba47](https://github.com/Viren070/AIOStreams/commit/28cba479ddcd5b4a481480e41eaa847eebf407f5))
* **cache:** evict the memory backend's least recently used entry in constant time ([3feb117](https://github.com/Viren070/AIOStreams/commit/3feb11774971cf14e262a98fc4aee438eae22f64))
* **cache:** sweep expired memory cache entries every minute ([00cb428](https://github.com/Viren070/AIOStreams/commit/00cb428d48c940ce9b3be74f4981b2f8cac5d3ad))
* **config:** skip re-testing stream expressions that already passed validation ([95c8697](https://github.com/Viren070/AIOStreams/commit/95c8697253436638efb5b92136edd4447d83190b))
* **config:** skip save-time variant validation on read paths ([fc55a2c](https://github.com/Viren070/AIOStreams/commit/fc55a2c79fecaf061aae4d3cc98ed72f13e5ed7b))
* **core:** clear the withTimeout timer once the operation settles ([0d109c5](https://github.com/Viren070/AIOStreams/commit/0d109c5100f386462fe0223061c5e2c726be61b5))
* **core:** derive config keys with pbkdf2 on the thread pool ([29d4ef5](https://github.com/Viren070/AIOStreams/commit/29d4ef523f0568e5116232c298faa11349ca1c0f))
* **core:** match ranked regexes once per file name and yield between slices ([6d80a47](https://github.com/Viren070/AIOStreams/commit/6d80a47a38d07ce93767f54626468dc5c413046d))
* **core:** memoise language normalisation ([58dda74](https://github.com/Viren070/AIOStreams/commit/58dda74612ea3e365a3bb7ed2f05cce3c4b3dab4))
* **db:** raise the config key cache ttl to 24h ([743da3d](https://github.com/Viren070/AIOStreams/commit/743da3d06a8976747d1c48e4ddbeaedee29152f2))
* **debrid:** batch cached StremThru availability reads with mget ([a4411f5](https://github.com/Viren070/AIOStreams/commit/a4411f52154a3cf323543e9343401096ada52cbe))
* **debrid:** cache only the files StremThru availability checks can select ([f9de485](https://github.com/Viren070/AIOStreams/commit/f9de4856ce2f02bf2d7b3f84487e189b08247dcf))
* **debrid:** parse only the file names selection reads when resolving ([66560eb](https://github.com/Viren070/AIOStreams/commit/66560ebf6545b656da26e5f95689f5ab4aceac58))
* **distributed-lock:** publish a lock's result only when a waiter is subscribed ([7afe512](https://github.com/Viren070/AIOStreams/commit/7afe5122e105a17a7519b878b460718702b58223))
* **frontend:** memoise catalog rows and mount one MenuTabs layout ([59a11db](https://github.com/Viren070/AIOStreams/commit/59a11db29bb956215f886eafcb2808b98126ad24))
* **http:** skip the recursion counter for requests that ignore it ([7dde970](https://github.com/Viren070/AIOStreams/commit/7dde970e58302cb251ba099c6478f20f050f2c28))
* **jellyfin-web:** decode artwork off the main thread ([4889472](https://github.com/Viren070/AIOStreams/commit/4889472996cbf941d8b2662ca30fa40fb3d2d9d7))
* **jellyfin:** fetch catalogs ahead for rows without a library ([4c1067c](https://github.com/Viren070/AIOStreams/commit/4c1067ccc56c1b836a370165b042269694e9a192))
* **jellyfin:** skip collection sources that cannot hold the requested kinds ([f968659](https://github.com/Viren070/AIOStreams/commit/f96865941a33e735747dee87f50c059928655d88))
* **jellyfin:** stream the watch history export ([30b071f](https://github.com/Viren070/AIOStreams/commit/30b071f5d98854f29d8dbd3cd94e619790cbd511))
* **logging:** skip records below the log level ([b13f5de](https://github.com/Viren070/AIOStreams/commit/b13f5de53f2891b8be398a72e491c04d7f92dd77))
* **nab:** parse torznab/newznab responses with a byte scanner ([b08d4d1](https://github.com/Viren070/AIOStreams/commit/b08d4d174d689a4e5f80ea4fdbd7acacada04ec5))
* **parser:** cache the title regex and pattern entries ([1c28184](https://github.com/Viren070/AIOStreams/commit/1c281843068dc2b20274ec4070869c926879bf41))
* **parser:** cache title lists by identity and prune title matches ([3f88925](https://github.com/Viren070/AIOStreams/commit/3f88925ccbdf6d41a794fa23e43ff790dad26904))
* **parser:** compile service name regexes once instead of per stream ([09f654a](https://github.com/Viren070/AIOStreams/commit/09f654a79d247efe2d7334fc6f3be18799630e2e))
* **parser:** skip unicode folding for ascii titles and clean titles in one pass ([3bedcc6](https://github.com/Viren070/AIOStreams/commit/3bedcc6199de487c69f7bc6451df87416390460d))
* **streams:** time-slice the filterer passes ([797eae0](https://github.com/Viren070/AIOStreams/commit/797eae0299143af480a412385aafdda859ee792e))
* **watch-state:** rank only the chosen shows for next up ([fcf41d9](https://github.com/Viren070/AIOStreams/commit/fcf41d9a0bdd2c869f57fab6facb8551ed8d01c0))
* **wrapper:** skip re-validating a cached meta ([2dcf85c](https://github.com/Viren070/AIOStreams/commit/2dcf85c387af6f89c562dcc25c190ecd63acbc47))

## [2.34.1](https://github.com/Viren070/AIOStreams/compare/v2.34.0...v2.34.1) (2026-09-09)


### Features

* **core:** parse Torz's probed codec/HDR/audio/bitrate data ([#1237](https://github.com/Viren070/AIOStreams/issues/1237)) ([f7d0e67](https://github.com/Viren070/AIOStreams/commit/f7d0e6783be796d1bd757aeb65d86492a8b506ec))
* **usenet:** track unreadable articles per provider ([2d8dd11](https://github.com/Viren070/AIOStreams/commit/2d8dd1116cb918e4f002546a24293fc6950dfcdf))
* **usenet:** verify articles against their yEnc checksums ([72ac0a4](https://github.com/Viren070/AIOStreams/commit/72ac0a4d9625699fff28ff20a4b03a2ee83d80a6))


### Bug Fixes

* coalesce concurrent addon resource requests via distributed lock ([#1217](https://github.com/Viren070/AIOStreams/issues/1217)) ([248d1c4](https://github.com/Viren070/AIOStreams/commit/248d1c4aec817e29a401825dbaff2452c495315f))
* **deduplicator:** update mediaInfoQuality on merged languages/subtitles ([#1291](https://github.com/Viren070/AIOStreams/issues/1291)) ([90eaf92](https://github.com/Viren070/AIOStreams/commit/90eaf921c6a99a9d7ff3856112c142a54c1e408f))
* **metadata/scene-mappings:** update user agent ([c495b1d](https://github.com/Viren070/AIOStreams/commit/c495b1d55e7d0a4c58ce032d869b24071e2f73ad))
* **presets:** link to account settings for Anime Tosho New and nekoBT API keys ([#1294](https://github.com/Viren070/AIOStreams/issues/1294)) ([4905648](https://github.com/Viren070/AIOStreams/commit/49056487e6a1f4c5b5bb23f7f24fe54eaa1f992d))
* **usenet/ebml:** log where the hole-fill tracker lost alignment ([8eba1b8](https://github.com/Viren070/AIOStreams/commit/8eba1b834f27e80b469b74f3a80beeae975eaa10))
* **usenet/rar:** size exact middles past volume 128 by the rar5 volume-number varint ([3459b6a](https://github.com/Viren070/AIOStreams/commit/3459b6a00f4ec27152518ec59c4f73655a61d43e))
* **usenet:** cancel an entry's census shadow when it is deleted ([eb9fd78](https://github.com/Viren070/AIOStreams/commit/eb9fd78d686982c3efdc25b763a48d9b77f83c57))
* **usenet:** fail reads whose decoded bytes disagree with their metadata ([9c0ec73](https://github.com/Viren070/AIOStreams/commit/9c0ec73626d7eb94beb5386edc717368a8df7113))
* **usenet:** infer a volume's fragment when its header article is unreadable ([87c031b](https://github.com/Viren070/AIOStreams/commit/87c031b9193611ea7fed4031a86bc6a3aa2bf2b6))
* **usenet:** keep a completed folder for every category the arrs know ([0844e0f](https://github.com/Viren070/AIOStreams/commit/0844e0fc05962a73dff2c52e9410f77bbeb338ce)), closes [#1282](https://github.com/Viren070/AIOStreams/issues/1282)
* **usenet:** persist the volume sizes the archive parse resolved in the layout ([04120de](https://github.com/Viren070/AIOStreams/commit/04120dee4e5165f984744d33a66bcb6b9cff0045))


### Performance Improvements

* **usenet/rar:** emit exact middle fragments from one sampled volume in the lazy parse ([d1ddf73](https://github.com/Viren070/AIOStreams/commit/d1ddf73212f947863ea55d6d3726c1a926d5e00a))
* **usenet:** queue eight tasks in the serve-path readables so the read-ahead ramp follows the player ([736fd38](https://github.com/Viren070/AIOStreams/commit/736fd38405b76e20124ea44ab50ec9f46bae04e9))
* **usenet:** reuse the parsed nzb model on the first play of an upload ([8f91f9c](https://github.com/Viren070/AIOStreams/commit/8f91f9c645cc5c2965545bc33f556ea1b5eb311b))
* **usenet:** run the census at an idle priority so it never delays probes or playback ([c425c5c](https://github.com/Viren070/AIOStreams/commit/c425c5c80f8b95e9008c3f01a00550fbb9465c81))
* **usenet:** size archive volumes from a probed sibling instead of their last segment ([db31877](https://github.com/Viren070/AIOStreams/commit/db31877fdd24cac8e5443cc85e46c6a50a876804))
* **usenet:** warm the playback target's first article after import ([8affadd](https://github.com/Viren070/AIOStreams/commit/8affadd9322e22ecd78b1de7506f8c36b0e84914))
* **usenet:** warm the selected file's first article when a stream url is minted ([58000e8](https://github.com/Viren070/AIOStreams/commit/58000e86c959a3ab31c687c903fa09873ea7d808))

## [2.34.0](https://github.com/Viren070/AIOStreams/compare/v2.33.2...v2.34.0) (2026-09-04)


### Features

* add linked accounts with stremio and aiomanager as supported platforms ([dd0decb](https://github.com/Viren070/AIOStreams/commit/dd0decb459bf4ec775af5b0c8f802bd97cb79f89)), closes [#1229](https://github.com/Viren070/AIOStreams/issues/1229) [#1230](https://github.com/Viren070/AIOStreams/issues/1230)
* allow staying signed in to a configuration ([31f8876](https://github.com/Viren070/AIOStreams/commit/31f8876c2c51fa9e6640e79864792413ec9a7b94)), closes [#1233](https://github.com/Viren070/AIOStreams/issues/1233)
* **arr:** clean up stuck imports in the Sonarr/Radarr queue ([560794a](https://github.com/Viren070/AIOStreams/commit/560794a68b5b853b731461f3513bbe680ee06382))
* **arr:** link Sonarr/Radarr instances and hand imports over to them ([560794a](https://github.com/Viren070/AIOStreams/commit/560794a68b5b853b731461f3513bbe680ee06382))
* **arr:** replace dead releases through the arr that grabbed them ([560794a](https://github.com/Viren070/AIOStreams/commit/560794a68b5b853b731461f3513bbe680ee06382))
* **builtins:** add Anime Tosho (New) built-in addon ([#1271](https://github.com/Viren070/AIOStreams/issues/1271)) ([0e42d19](https://github.com/Viren070/AIOStreams/commit/0e42d1938bb83b57fee476b87c0534ed63a5df1d))
* **builtins:** add The Pirate Bay built-in addon ([#1273](https://github.com/Viren070/AIOStreams/issues/1273)) ([2a56c79](https://github.com/Viren070/AIOStreams/commit/2a56c791a6cbd0c577213e5714c94c70dca5b4dc))
* **builtins:** add TheRARBG built-in addon ([#1269](https://github.com/Viren070/AIOStreams/issues/1269)) ([fe753f1](https://github.com/Viren070/AIOStreams/commit/fe753f13f1061ecdcca3de622fde7f99d1db9807))
* **community:** share formatters and templates with other users and instances ([c72bad4](https://github.com/Viren070/AIOStreams/commit/c72bad479257f24b2f4b115a6f2a74779dcd2955))
* **core:** add mediaInfoQuality ([#1234](https://github.com/Viren070/AIOStreams/issues/1234)) ([9a456a2](https://github.com/Viren070/AIOStreams/commit/9a456a240d4c0916164de577688704a3aeedce75))
* **core:** add MPEG-4 encode and PCM audio tag ([#1204](https://github.com/Viren070/AIOStreams/issues/1204)) ([f909749](https://github.com/Viren070/AIOStreams/commit/f909749956aabfaf00576b42a3b93087d475a1c6))
* **core:** add onConditionFailure setting for parallel groups ([bdf5be9](https://github.com/Viren070/AIOStreams/commit/bdf5be9eca2f1ecba5d7b9aa39634627e1fc490f)), closes [#1025](https://github.com/Viren070/AIOStreams/issues/1025)
* **core:** show editions in gdrive formatter ([#1242](https://github.com/Viren070/AIOStreams/issues/1242)) ([2774b07](https://github.com/Viren070/AIOStreams/commit/2774b07266809491a5abb37a10e9f8a949253a16))
* **core:** show editions in lightgdrive and prism ([#1214](https://github.com/Viren070/AIOStreams/issues/1214)) ([e301251](https://github.com/Viren070/AIOStreams/commit/e301251eaacfa0e1ed735a156d769b33119a4af9))
* **dashboard:** add memory graph ([eb6a32e](https://github.com/Viren070/AIOStreams/commit/eb6a32e70abedfef580430c8c5ccdb043a41b12a))
* **dashboard:** update overview page with active streams, bandwidth, review queue, usenet activity ([3304d21](https://github.com/Viren070/AIOStreams/commit/3304d21723efc03fb5106a23762485edc4947a9d))
* **frontend:** add formatter browser with mini previews, tabs for built-in / saved / community ([c72bad4](https://github.com/Viren070/AIOStreams/commit/c72bad479257f24b2f4b115a6f2a74779dcd2955))
* **frontend:** group filter tabs ([0d19b73](https://github.com/Viren070/AIOStreams/commit/0d19b73619cc8e483613804a816c4bb8da5a2389))
* **frontend:** keep unsaved changes as drafts ([2a61865](https://github.com/Viren070/AIOStreams/commit/2a61865fd1b3717040554cd5625593e0f436c78e))
* **frontend:** redesign about page, template wizard, onboarding experience ([80dd827](https://github.com/Viren070/AIOStreams/commit/80dd827c7f8e35b44ea6bb8c6564ea040b29def7))
* **frontend:** update styles ([00d1900](https://github.com/Viren070/AIOStreams/commit/00d1900d9a62cea62307985a41ef5da6bf0367b9))
* **frontend:** use shared sortable list component for groups editor ([38f9e53](https://github.com/Viren070/AIOStreams/commit/38f9e534eb9ac8c99789c1851b9ac9132b92b745))
* **health-checks:** let expressions react to whether a service is up ([9ce46c8](https://github.com/Viren070/AIOStreams/commit/9ce46c87953159a18a394df0176cd660cfac9ca6))
* **presets:** add USA TV Next preset ([a6969b2](https://github.com/Viren070/AIOStreams/commit/a6969b26ac89e3ca8ea6b16c1aa34ab279d6602a)), closes [#1031](https://github.com/Viren070/AIOStreams/issues/1031)
* **presets:** ingest Easynews++ subtitle languages from the 💬 line ([#1133](https://github.com/Viren070/AIOStreams/issues/1133)) ([20fbd41](https://github.com/Viren070/AIOStreams/commit/20fbd41962f6a8464e8d746dbce0c3142f83d54d))
* **sel:** add `folderSize()` function ([#1258](https://github.com/Viren070/AIOStreams/issues/1258)) ([f0de21b](https://github.com/Viren070/AIOStreams/commit/f0de21b4051d6212ddd55bf7a798f3dadae67ef8))
* **server:** add configurable max JSON request body size ([c72bad4](https://github.com/Viren070/AIOStreams/commit/c72bad479257f24b2f4b115a6f2a74779dcd2955))
* **shares:** expose the usenet library as a virtual filesystem ([edbf3c1](https://github.com/Viren070/AIOStreams/commit/edbf3c1acdeda42d55331f5f5d47c90f74c4fbfd))
* **shares:** serve the library over WebDAV, NFS and FUSE ([6458135](https://github.com/Viren070/AIOStreams/commit/64581352d26777cdb3e9fa706633419f275f4700))
* **usenet:** recheck library entries against your providers on a schedule ([568f35b](https://github.com/Viren070/AIOStreams/commit/568f35b242a3ff1c3e585ec9ea3024d418e98c54))
* **usenet:** reset recorded stats per provider/indexer and flag removed providers ([3d7e9d8](https://github.com/Viren070/AIOStreams/commit/3d7e9d8efe5bdd97b8814b5a53f68f8f008d6a45))
* **usenet:** support serving audio files ([af32429](https://github.com/Viren070/AIOStreams/commit/af32429f2e0f51741ef74c9c468a7a9d501ba446))
* **usenet:** support suffix byte ranges on the native stream route ([9d8df15](https://github.com/Viren070/AIOStreams/commit/9d8df154c633fe01debb0b99d2fbd756b580bc72))
* **usenet:** verify file heads match their extension at import and on rechecks ([568f35b](https://github.com/Viren070/AIOStreams/commit/568f35b242a3ff1c3e585ec9ea3024d418e98c54))
* **variants:** activate a variant from the request and health checks ([9ce46c8](https://github.com/Viren070/AIOStreams/commit/9ce46c87953159a18a394df0176cd660cfac9ca6))


### Bug Fixes

* acknowledge instance-provided TMDB/TVDB keys in the template wizard and config page ([39c6281](https://github.com/Viren070/AIOStreams/commit/39c62815f03e6a84811bef05e9f065de561265b3))
* add link to template browser on your configuration card ([3d77a85](https://github.com/Viren070/AIOStreams/commit/3d77a855fcca3907da7c2ee839cea42da737ec52))
* **anime-database:** correctly handle empty stored sources ([9e59c4a](https://github.com/Viren070/AIOStreams/commit/9e59c4aa98783b57bfc740f2f6350d4ebb5dbec1))
* **anime-database:** make the shared store safe across replicas ([8ef429f](https://github.com/Viren070/AIOStreams/commit/8ef429ffe8702e092c8f47ded3d57edd2016d13c))
* **anime-database:** switch the anime offline database to cedya77's continuation ([5394626](https://github.com/Viren070/AIOStreams/commit/5394626a60ea1c3dee1ae972220bde5d1d73d0c1))
* **builtins/eztv:** match season packs (episode "0") ([#1262](https://github.com/Viren070/AIOStreams/issues/1262)) ([e677c79](https://github.com/Viren070/AIOStreams/commit/e677c79b1a474601085f9f6374cdf77489950b2c))
* **builtins/torznab:** use prowlarrindexer as indexer ([61e8236](https://github.com/Viren070/AIOStreams/commit/61e8236780b080e8ea74c0332271800704583153))
* **builtins:** add server-side category filtering to TorrentGalaxy and TheRARBG ([#1276](https://github.com/Viren070/AIOStreams/issues/1276)) ([16f983f](https://github.com/Viren070/AIOStreams/commit/16f983f2217443bd1bc43891d422f9f4a942fbb6))
* **config:** trust proxies on private networks by default ([1bd1474](https://github.com/Viren070/AIOStreams/commit/1bd14741d0d5b67e7e82946a30cfe5232c630913))
* **core:** fix emoji-boundary regex ([#1238](https://github.com/Viren070/AIOStreams/issues/1238)) ([c5a253f](https://github.com/Viren070/AIOStreams/commit/c5a253fa2e67bc5ac38536aaa7ad3d02adf79f27))
* **core:** let real probe data override indexer and filename-derived language/subtitle guesses ([#1185](https://github.com/Viren070/AIOStreams/issues/1185)) ([6fdbc62](https://github.com/Viren070/AIOStreams/commit/6fdbc622bc6a2ebd0cfcfa7263d7d7a569ce8a75))
* **core:** match titles that carry a country tag or year ([7a0f2c1](https://github.com/Viren070/AIOStreams/commit/7a0f2c14f40c26dd411076c8297113ac84d77460))
* **core:** preserve DebridError identity across distributed lock ([#1184](https://github.com/Viren070/AIOStreams/issues/1184)) ([448d7c5](https://github.com/Viren070/AIOStreams/commit/448d7c5208e321a4e90fa541898daf0115b08487))
* **core:** skip language/subtitle filters for P2P streams pending service wrap ([#1187](https://github.com/Viren070/AIOStreams/issues/1187)) ([7e0a73a](https://github.com/Viren070/AIOStreams/commit/7e0a73a3c910e9ebbcd9fc3ddec9a7fa74685732))
* **core:** stop stremthru treating subtitle flags as audio languages ([#1241](https://github.com/Viren070/AIOStreams/issues/1241)) ([a91ac4b](https://github.com/Viren070/AIOStreams/commit/a91ac4b01444559fd5730b9f0984e34948fbacb3))
* **distributed-lock:** fix crash reviving errors with a getter-only name ([#1274](https://github.com/Viren070/AIOStreams/issues/1274)) ([b4ebc5c](https://github.com/Viren070/AIOStreams/commit/b4ebc5cead2a4fe1b7b73b13ac47c8ec92fc6479))
* **distributed-lock:** let a file-lock waiter take over a stale lock ([a554c9f](https://github.com/Viren070/AIOStreams/commit/a554c9f0d89e7888b4c7922b8b4843ed063aa619))
* **frontend/alert:** align description-only text correctly ([d7c5f01](https://github.com/Viren070/AIOStreams/commit/d7c5f0100c2dc255ec56f194fcdaaf0e069d96d5))
* **frontend/combobox:** allow limiting displayed item pills ([b86d30b](https://github.com/Viren070/AIOStreams/commit/b86d30b67ea2ef4ff8d4bf33eeaf96cb9b3bcc2e))
* **frontend/templates:** validate select defaults in validator ([8c6f778](https://github.com/Viren070/AIOStreams/commit/8c6f7781d9e1f77873fe2abf03421b36a0aa7dfa))
* **frontend:** add back sign in/out triggers to about page/page controls ([5e450a5](https://github.com/Viren070/AIOStreams/commit/5e450a54dced692b9d3d7ddfa3faad5a221e108a))
* **frontend:** add back simple/advanced toggle ([9450b36](https://github.com/Viren070/AIOStreams/commit/9450b36bfddee4ceb4b6918cda6c9648b63b01f7))
* **frontend:** adjust interface mode switch styles ([16b2bba](https://github.com/Viren070/AIOStreams/commit/16b2bbac08a6436fd09203bb6825a5cb9715f364))
* **frontend:** adjust modal and nzb browser styling/layout ([9555e95](https://github.com/Viren070/AIOStreams/commit/9555e95e27cf05ef2a930d564f6a8ab377120979))
* **frontend:** detect earlier visits for first visit path in update modal ([ca9b676](https://github.com/Viren070/AIOStreams/commit/ca9b676a2190d64a2bbd88fbbe2bde49edaaf185))
* **frontend:** ensure correct template details panel opens on back ([d18f338](https://github.com/Viren070/AIOStreams/commit/d18f3384abc16b073e36f8f8ee3c34a26d4e6567))
* **frontend:** expand up to 5 newer releases by default ([ddc9643](https://github.com/Viren070/AIOStreams/commit/ddc9643bde97459cfb3769e1841cf6867ef20ed4))
* **frontend:** fix featured templates fallback when configured IDs are stale ([5ef92d1](https://github.com/Viren070/AIOStreams/commit/5ef92d1bda88f0e6bccbff75625ab6035b1b1899))
* **frontend:** keep menu tabs on one row past five tabs ([6420946](https://github.com/Viren070/AIOStreams/commit/6420946e98ed2c921c0af7d7c6414301a3d2eee3))
* **frontend:** reserve the scrollbar gutter to stop layout shift ([8c2b148](https://github.com/Viren070/AIOStreams/commit/8c2b148ceca1510c972ad30ad15d01c0d0bc02e6))
* **frontend:** restore contrast on surfaces using the desaturated palettes ([3be1af9](https://github.com/Viren070/AIOStreams/commit/3be1af9595ee3341b11284dacd2559405d2c9365))
* **frontend:** route to the configure page for path param variants ([dfa22fe](https://github.com/Viren070/AIOStreams/commit/dfa22fee51b293bbe3fe9af8975a083727f963eb))
* **frontend:** say "just now" for sub-second relative times ([2c88136](https://github.com/Viren070/AIOStreams/commit/2c881362e99a76fa082bd2dfa2ea07fcf11b83e6))
* **frontend:** scope unsaved drafts to the identity that made them ([34e3b15](https://github.com/Viren070/AIOStreams/commit/34e3b1547153946f326edb173363551fe2900840))
* **frontend:** update colour styles ([9a4a1af](https://github.com/Viren070/AIOStreams/commit/9a4a1afee19a5331b1402ae6a4d46a74bcac9d2a))
* **frontend:** use the latest change handler in ui components ([2c88136](https://github.com/Viren070/AIOStreams/commit/2c881362e99a76fa082bd2dfa2ea07fcf11b83e6))
* **frontend:** wrap template detail content in a single scroll container ([e63adcf](https://github.com/Viren070/AIOStreams/commit/e63adcf15d90ea4760b81f56d7888328f5550495))
* key torrent grabs on guid and indexer where available ([e0a5b4c](https://github.com/Viren070/AIOStreams/commit/e0a5b4c559a42cefc5aab0f1aa7a9077db4d68ec)), closes [#1192](https://github.com/Viren070/AIOStreams/issues/1192)
* **linked-accounts:** match installed addons by identity, not URL ([37825d2](https://github.com/Viren070/AIOStreams/commit/37825d2e68365cf1462199b32746b2eb549ec65b))
* **linked-accounts:** push manifest URLs that use an alias ([a47d696](https://github.com/Viren070/AIOStreams/commit/a47d696aa3c524e43b72310ac53393411064c2a8))
* **nab:** answer test queries with a category the client asked for ([b6a51fb](https://github.com/Viren070/AIOStreams/commit/b6a51fbf140f54fcc940283a22b04234058ae0b5))
* **parent-config:** carry trusted over when merging a parent on load ([5920130](https://github.com/Viren070/AIOStreams/commit/5920130b646942455e72e440d40c7aca1c82dc8f))
* preserve word boundary when stripping : and ; in cleanTitle ([#1188](https://github.com/Viren070/AIOStreams/issues/1188)) ([6b9ee1c](https://github.com/Viren070/AIOStreams/commit/6b9ee1c8eaf9fb200c69d083315a58bf4ea54018))
* **presets:** update Marvel Universe default URL ([861ee6b](https://github.com/Viren070/AIOStreams/commit/861ee6b3c38ecc57ce5627c0c36be79d625dc06c))
* recognize Torrin TRN short name ([#1243](https://github.com/Viren070/AIOStreams/issues/1243)) ([44e46b7](https://github.com/Viren070/AIOStreams/commit/44e46b7d598181867933793886ef42b2d35af199))
* remove arr warning ([0839161](https://github.com/Viren070/AIOStreams/commit/083916104075b1f15b67e53e07ed6e7050223afd))
* remove noisy queue cleanup log ([bbaf8a4](https://github.com/Viren070/AIOStreams/commit/bbaf8a409e14e79114ce185aeff77c376259ec42))
* **server:** enable trust proxy and derive cookie Secure from the request ([0dcf57d](https://github.com/Viren070/AIOStreams/commit/0dcf57dbf849b81aed42f35fa51ffa6ba2ece714))
* **server:** properly handle request body too large errors ([c72bad4](https://github.com/Viren070/AIOStreams/commit/c72bad479257f24b2f4b115a6f2a74779dcd2955))
* **templates:** discard saved template inputs the template no longer accepts ([2eed6d8](https://github.com/Viren070/AIOStreams/commit/2eed6d82227a3bdfd689dcc291cbcb22e5144ecc))
* **torrent:** lower the default get-torrent concurrency ([#1193](https://github.com/Viren070/AIOStreams/issues/1193)) ([c01b81a](https://github.com/Viren070/AIOStreams/commit/c01b81a7d2089e9c6ee39ba8cb77a1521f4e9d00))
* use the static middleware by express ([#1171](https://github.com/Viren070/AIOStreams/issues/1171)) ([61d1aca](https://github.com/Viren070/AIOStreams/commit/61d1aca8df5cb0f77e9f2cb37acc821e9af7c843))
* **usenet:** attribute byte-path nzb grab failures and improve error log ([a5bdb4f](https://github.com/Viren070/AIOStreams/commit/a5bdb4fd59bbae18bc89ecee8ea0a7746ef3de4e))
* **usenet:** cap prefetchSegments at 256 ([8ddedd0](https://github.com/Viren070/AIOStreams/commit/8ddedd0daf13bb49d52ffea73880d29e4db0ac70))
* **usenet:** don't size a file from `=ybegin size=` when it holds only some parts ([e211efa](https://github.com/Viren070/AIOStreams/commit/e211efa9d29fe0d36849a4303f2ca2e158f0fb97))
* **usenet:** merge NZBs that list one file per article ([f1ff3c5](https://github.com/Viren070/AIOStreams/commit/f1ff3c51ce93017dc4a69d66ea6f7b5258c57116))
* **usenet:** resume the segment stream for paused-mode readers ([16a2f7b](https://github.com/Viren070/AIOStreams/commit/16a2f7b15618566c1f560dabf00e64a495934a30))
* **usenet:** stop caching non-NZB grab responses ([5e932f6](https://github.com/Viren070/AIOStreams/commit/5e932f6f96ff723f9dca09dde17c1a1709de2167)), closes [#1205](https://github.com/Viren070/AIOStreams/issues/1205)
* **usenet:** sweep parsed nzb cache for eviction at an interval ([1c80936](https://github.com/Viren070/AIOStreams/commit/1c80936e8e4f5299a8d70c5b54e90f7d2f9c2be2))


### Performance Improvements

* **analytics:** drop unreachable and redundant analytics_events indexes ([764a123](https://github.com/Viren070/AIOStreams/commit/764a1230f5322d9d1d7353fe99eb24dab2b3f524))
* **anime-database:** move the canonical store into the database ([efca465](https://github.com/Viren070/AIOStreams/commit/efca46516286280a304dbcadaea500a7297f4869))
* **anime-database:** reduce store memory and rebuild cost ([383b06b](https://github.com/Viren070/AIOStreams/commit/383b06b1268333680bcf1312fe8a88747ffa6df4))
* **id-mappings:** use typed arrays and a binary cache file ([dae294c](https://github.com/Viren070/AIOStreams/commit/dae294c9605a268c59c812e60b0aed3e3879636d))
* lazy load user agents library ([c5b716c](https://github.com/Viren070/AIOStreams/commit/c5b716c4ad3ab857c23bbd77252a2dddd3be70ec))
* set max semi space size to 8 ([2cee29f](https://github.com/Viren070/AIOStreams/commit/2cee29fd80ffbb57fe29d40bd5056234248f487a))
* **usenet/ebml:** scan for cluster headers without copying the chunk ([e770f10](https://github.com/Viren070/AIOStreams/commit/e770f10c59828a742854be2b24767f9134e0f87d))
* **usenet:** decrypt AES-CBC in place with native module ([a5132f1](https://github.com/Viren070/AIOStreams/commit/a5132f1fef8ca73d2e040dec28f8b3b86e4f3c7a))
* **usenet:** don't decode abandoned article fetches ([773bb07](https://github.com/Viren070/AIOStreams/commit/773bb07e940a83a78466088c607e2b42c1937cc6))
* **usenet:** grow read-ahead with what the player has consumed ([8d9713b](https://github.com/Viren070/AIOStreams/commit/8d9713bd745d135351a3a8367f5a808429a7bd5c))
* **usenet:** manually run GC on engine eviction ([d63d240](https://github.com/Viren070/AIOStreams/commit/d63d240eb083a7dfbd69b8a9bec6a3169f65a428))
* **usenet:** recycle serve-path slot buffers across range streams ([98eb2f4](https://github.com/Viren070/AIOStreams/commit/98eb2f47babf02b0d1e91e38f369559f6e1011b3))
* **usenet:** resolve lazy RAR fragments off the seek path ([74accda](https://github.com/Viren070/AIOStreams/commit/74accda43da8e5d28d1ba1bb3a02cbb2e98e502b))
* **usenet:** share a measured part grid across an archive set's volumes ([125fe03](https://github.com/Viren070/AIOStreams/commit/125fe032651ffd3eb87e517a0cc394e15fb37b5b))
* **usenet:** size an archive range stream's first window to one segment ([0a674ba](https://github.com/Viren070/AIOStreams/commit/0a674ba8e7781749cbe0e27753f67abe1a711d2d))
* **usenet:** size pooled article buffers from the declared segment size ([2dbd222](https://github.com/Viren070/AIOStreams/commit/2dbd222838398bf30685e36c3095e47540b93fe5))
* **usenet:** start an archive range stream narrow ([e23e363](https://github.com/Viren070/AIOStreams/commit/e23e3636420646e70c2b72e06b989870f9979d21))

## [2.33.2](https://github.com/Viren070/AIOStreams/compare/v2.33.1...v2.33.2) (2026-08-10)


### Bug Fixes

* **usenet:** type archive inner files by magic bytes ([9a1b6d7](https://github.com/Viren070/AIOStreams/commit/9a1b6d7f4954dc38113153893c070580ecd1faef))
* **variants:** support path param based selector and make default ([9778afc](https://github.com/Viren070/AIOStreams/commit/9778afcf07f2b994b226d69031caa454d5127aec))

## [2.33.1](https://github.com/Viren070/AIOStreams/compare/v2.33.0...v2.33.1) (2026-08-09)


### Bug Fixes

* **presets/mediafusion:** add torrin as supported service ([#1176](https://github.com/Viren070/AIOStreams/issues/1176)) ([a2231a9](https://github.com/Viren070/AIOStreams/commit/a2231a9ec3687b5af7c10c880b8498267be9ede2))


### Miscellaneous Chores

* update header presets ([2e12d3d](https://github.com/Viren070/AIOStreams/commit/2e12d3d3f2d5efcd37208c0e53c871dc7ad1ebbb))

## [2.33.0](https://github.com/Viren070/AIOStreams/compare/v2.32.1...v2.33.0) (2026-08-09)


### Features

* add configuration variants with CEL ([b912080](https://github.com/Viren070/AIOStreams/commit/b912080a7ec11fb709c9d4ba3a7b7caa4acc34d4))


### Bug Fixes

* **builtins/nab:** apply seasonEpisodeStrategy for indexers without ID support ([#1165](https://github.com/Viren070/AIOStreams/issues/1165)) ([877b6c4](https://github.com/Viren070/AIOStreams/commit/877b6c4ff821fd5865343c821670779c2076e7be))
* **builtins/nab:** break down ID search support by media type in connection test ([#1166](https://github.com/Viren070/AIOStreams/issues/1166)) ([1ddb54a](https://github.com/Viren070/AIOStreams/commit/1ddb54a1346a21b1da750385461c041cace6846e))

## [2.32.1](https://github.com/Viren070/AIOStreams/compare/v2.32.0...v2.32.1) (2026-08-05)


### Bug Fixes

* **config/oidc:** preserve trailing slashes ([36bd3a9](https://github.com/Viren070/AIOStreams/commit/36bd3a9b50b0516d359d115e69f7b2a603732599)), closes [#1157](https://github.com/Viren070/AIOStreams/issues/1157)
* preserve addon-provided subtitles field on Stream objects ([#1155](https://github.com/Viren070/AIOStreams/issues/1155)) ([6f8b078](https://github.com/Viren070/AIOStreams/commit/6f8b07841e417b3ca062333e81b2d3b2736d4b81)), closes [#1154](https://github.com/Viren070/AIOStreams/issues/1154)
* **sel:** update service list for `service()` ([ee3d39b](https://github.com/Viren070/AIOStreams/commit/ee3d39be9aa71fc9db253b49ab4b1a20c2fd52e9))

## [2.32.0](https://github.com/Viren070/AIOStreams/compare/v2.31.1...v2.32.0) (2026-08-05)


### Features

* add `repack` and `proper` to smart detect attributes ([8aab913](https://github.com/Viren070/AIOStreams/commit/8aab913206142cdd65df651fbc6fe2dbcfe10638)), closes [#1110](https://github.com/Viren070/AIOStreams/issues/1110)
* **builtins/nab:** send daily params (season=YYYY&ep=MM/DD) for date-based shows instead of numeric season/ep ([3cf7f84](https://github.com/Viren070/AIOStreams/commit/3cf7f84862be964e2298b07ef0b22f308ffedb63))
* **builtins:** absolute-episode search for non-anime titles ([3cf7f84](https://github.com/Viren070/AIOStreams/commit/3cf7f84862be964e2298b07ef0b22f308ffedb63))
* **builtins:** add `scene` as spec for title lang map ([50c0734](https://github.com/Viren070/AIOStreams/commit/50c07341dd411326a4cc06fdc310fde76585f530))
* **builtins:** drop non-Latin-script titles from search queries ([3cf7f84](https://github.com/Viren070/AIOStreams/commit/3cf7f84862be964e2298b07ef0b22f308ffedb63))
* **builtins:** query scene, year and country variants for same-name series ([7e0c268](https://github.com/Viren070/AIOStreams/commit/7e0c268642d22f75df331c470d82c85e28a067b6))
* **config-profiles:** initial implementation ([5bcfe34](https://github.com/Viren070/AIOStreams/commit/5bcfe347a4554f4b109c809bfc22780d82b5624c))
* **core:** add `ambiguousResults` option to title matching ([7e0c268](https://github.com/Viren070/AIOStreams/commit/7e0c268642d22f75df331c470d82c85e28a067b6))
* **core:** add `country` and `episodeTitle` to smart detect attributes ([7e0c268](https://github.com/Viren070/AIOStreams/commit/7e0c268642d22f75df331c470d82c85e28a067b6))
* **core:** add `idMatched` to flag results a source identified by external ID ([d25c781](https://github.com/Viren070/AIOStreams/commit/d25c7815e08e0a645b2cc1dc11b3253c06807183))
* **core:** add episode title matching filter ([7e0c268](https://github.com/Viren070/AIOStreams/commit/7e0c268642d22f75df331c470d82c85e28a067b6))
* **core:** add language inference toggle ([7e0c268](https://github.com/Viren070/AIOStreams/commit/7e0c268642d22f75df331c470d82c85e28a067b6))
* **core:** apply year matching strict mode to any request type ([7e0c268](https://github.com/Viren070/AIOStreams/commit/7e0c268642d22f75df331c470d82c85e28a067b6))
* **core:** consume `proper` field from parser ([d0e0a47](https://github.com/Viren070/AIOStreams/commit/d0e0a4747cc333df6cd5a9a071d6ee28b6e5da81))
* **core:** detect date-based series and search/match them by episode air date ([3cf7f84](https://github.com/Viren070/AIOStreams/commit/3cf7f84862be964e2298b07ef0b22f308ffedb63))
* **core:** infer stream language from a matched episode title ([7e0c268](https://github.com/Viren070/AIOStreams/commit/7e0c268642d22f75df331c470d82c85e28a067b6))
* **core:** passthrough all behaviorHints on stream object ([3e13704](https://github.com/Viren070/AIOStreams/commit/3e13704ec4573ee1031f3df2226da9accb6054fd)), closes [#1129](https://github.com/Viren070/AIOStreams/issues/1129)
* **dashboard/usenet:** add per page option to library ([1bcff8b](https://github.com/Viren070/AIOStreams/commit/1bcff8bb7609bc2320cf0dcedc916f8873d1f7b1))
* **dashboard:** add unblock release button to usenet library ([8f98dff](https://github.com/Viren070/AIOStreams/commit/8f98dff3f77301d35b662e09527f017857199395))
* **dashboard:** reorganise settings and improve settings search ([2ee6ba3](https://github.com/Viren070/AIOStreams/commit/2ee6ba334cc199ec7eb702324034492be2d0b859))
* **dashboard:** unify proxy and usenet stream tracking ([059dd28](https://github.com/Viren070/AIOStreams/commit/059dd28a93ba79a8a9a5f6134f6d46b87dbcfc95))
* db backed task state ([f5496b8](https://github.com/Viren070/AIOStreams/commit/f5496b87ca007aa018feb068fcaee6cdaa05c3b9))
* **debrid:** add torrin service ([d465e6b](https://github.com/Viren070/AIOStreams/commit/d465e6bf2443e0e131dc4c22bf3ad118d2f9b43a)), closes [#1014](https://github.com/Viren070/AIOStreams/issues/1014)
* **deduplicator:** add `idMatched` to the merged metadata fields ([d25c781](https://github.com/Viren070/AIOStreams/commit/d25c7815e08e0a645b2cc1dc11b3253c06807183))
* **formatter:** add `{stream.idMatched}` ([f1c17fe](https://github.com/Viren070/AIOStreams/commit/f1c17fee9a55977f573ed8bc436a2488dbddfb20))
* **formatter:** add `country` and `episodeTitle` variables ([7e0c268](https://github.com/Viren070/AIOStreams/commit/7e0c268642d22f75df331c470d82c85e28a067b6))
* **formatter:** add `languagecode` and `languageemoji` string/array modifiers ([abc2e6c](https://github.com/Viren070/AIOStreams/commit/abc2e6c22f631ea4c3cc1992165c97428c605721))
* **formatter:** add all metadata fields ([23ef02f](https://github.com/Viren070/AIOStreams/commit/23ef02fad9377c1c5fdc6ca500d9333910efaf98))
* **formatter:** add better diagnostics ([412a14a](https://github.com/Viren070/AIOStreams/commit/412a14a4e9d467743016f115a5b79b306be65f93))
* **formatter:** add rich editor and update snippets ([5d81720](https://github.com/Viren070/AIOStreams/commit/5d817201a1ebb52091fe2414514bae6be6765f7f))
* **formatter:** rewrite template engine with parser, compiler and new syntax ([bbf1098](https://github.com/Viren070/AIOStreams/commit/bbf1098cfdaead0cb68f299ae3bcd3bce592b062))
* **frontend/menu-tabs:** switch to standard motion tabs ([80629e1](https://github.com/Viren070/AIOStreams/commit/80629e1ae83be0b1819f25e67749484cf461dc34))
* **frontend:** redesign formatter preview and include all inputs ([96cbf96](https://github.com/Viren070/AIOStreams/commit/96cbf96ffabd25b22d78bf6406b47b210ce8f859))
* **frontend:** shift-click filter list arrows to move to top/bottom ([73889af](https://github.com/Viren070/AIOStreams/commit/73889af68917660e883b8dfcae02a8d62000b446))
* **frontend:** support drag-and-drop for filter input lists ([#1123](https://github.com/Viren070/AIOStreams/issues/1123)) ([09e6013](https://github.com/Viren070/AIOStreams/commit/09e6013f14fbe99d11d902efc98de3b500d8395e))
* **metadata/skyhook:** fall back when a keyed tvdb lookup fails ([e1f1681](https://github.com/Viren070/AIOStreams/commit/e1f168101b7d43024e7220d131ac50f5bd6393f0))
* **metadata:** add episode-facts resolver (numbering-agnostic date-based detection + per-episode air-date resolution via TVDB/TMDB/Cinemeta) ([3cf7f84](https://github.com/Viren070/AIOStreams/commit/3cf7f84862be964e2298b07ef0b22f308ffedb63))
* **metadata:** add Wikidata imdb/tvdb/tmdb id-mapping dataset (IdMappingDataset) ([3cf7f84](https://github.com/Viren070/AIOStreams/commit/3cf7f84862be964e2298b07ef0b22f308ffedb63))
* **metadata:** choose primary title by explicit per-media-type provider priority ([3cf7f84](https://github.com/Viren070/AIOStreams/commit/3cf7f84862be964e2298b07ef0b22f308ffedb63))
* **metadata:** detect same-name series conflicts and origin country ([7e0c268](https://github.com/Viren070/AIOStreams/commit/7e0c268642d22f75df331c470d82c85e28a067b6))
* **metadata:** fetch Sonarr scene-mapping title aliases (SceneMappingDataset) ([3cf7f84](https://github.com/Viren070/AIOStreams/commit/3cf7f84862be964e2298b07ef0b22f308ffedb63))
* **metadata:** resolve each field by explicit source priority ([e1f1681](https://github.com/Viren070/AIOStreams/commit/e1f168101b7d43024e7220d131ac50f5bd6393f0))
* **metadata:** resolve episode titles in every language a source provides ([7e0c268](https://github.com/Viren070/AIOStreams/commit/7e0c268642d22f75df331c470d82c85e28a067b6)), closes [#1126](https://github.com/Viren070/AIOStreams/issues/1126) [#749](https://github.com/Viren070/AIOStreams/issues/749) [#635](https://github.com/Viren070/AIOStreams/issues/635) [#741](https://github.com/Viren070/AIOStreams/issues/741)
* **metadata:** resolve the years a release may legitimately be tagged with ([7e0c268](https://github.com/Viren070/AIOStreams/commit/7e0c268642d22f75df331c470d82c85e28a067b6))
* **metadata:** resolve TVDB English translation instead of the original-language name ([3cf7f84](https://github.com/Viren070/AIOStreams/commit/3cf7f84862be964e2298b07ef0b22f308ffedb63))
* **metadata:** skyhook TVDB metadata fallback ([3cf7f84](https://github.com/Viren070/AIOStreams/commit/3cf7f84862be964e2298b07ef0b22f308ffedb63))
* **metadata:** surface tmdb air dates and tvdb original language ([85a4c61](https://github.com/Viren070/AIOStreams/commit/85a4c6164c0ff77328562c7dc7ce183549922b2b))
* **nab:** add test button and remove apiPath setting ([a84432a](https://github.com/Viren070/AIOStreams/commit/a84432af6bf0cefb406e16d6e33ee3926a75969e)), closes [#1124](https://github.com/Viren070/AIOStreams/issues/1124)
* **oidc:** initial support ([c8b725e](https://github.com/Viren070/AIOStreams/commit/c8b725ee568d082d9d53c50579933e75897271de))
* **parser:** expose `country` and `episodeTitle` from release names ([7e0c268](https://github.com/Viren070/AIOStreams/commit/7e0c268642d22f75df331c470d82c85e28a067b6))
* **release-blocklist:** blocklist compressed/solid/unsupported archives globally ([78ed29a](https://github.com/Viren070/AIOStreams/commit/78ed29a42cf7529a64197e3452dc8d0e27ee6f52))
* **release-blocklists:** support batch source operations ([#1109](https://github.com/Viren070/AIOStreams/issues/1109)) ([68edbe9](https://github.com/Viren070/AIOStreams/commit/68edbe98fc37700246791003fdcd1e7987b5fce3))
* **sel:** add `idMatched()` stream expression function ([d25c781](https://github.com/Viren070/AIOStreams/commit/d25c7815e08e0a645b2cc1dc11b3253c06807183))
* **streams:** add bandwidth accounting with optional global and per-user limits ([059dd28](https://github.com/Viren070/AIOStreams/commit/059dd28a93ba79a8a9a5f6134f6d46b87dbcfc95))
* **streams:** add temporary user and per-title stream blocks ([059dd28](https://github.com/Viren070/AIOStreams/commit/059dd28a93ba79a8a9a5f6134f6d46b87dbcfc95))
* **streams:** count the connection limit across proxy and usenet together ([059dd28](https://github.com/Viren070/AIOStreams/commit/059dd28a93ba79a8a9a5f6134f6d46b87dbcfc95))
* **usenet/pool:** add negative cache ([2eb84eb](https://github.com/Viren070/AIOStreams/commit/2eb84ebdc968736fc028ed3953cf280795733120))
* **usenet:** add indexer metrics ([0331ef5](https://github.com/Viren070/AIOStreams/commit/0331ef54f8b3e9b4bc6fc0748c543d5973795035))
* **usenet:** add short-lived failing stream cache ([8b92b2b](https://github.com/Viren070/AIOStreams/commit/8b92b2b62ea48fdfd4a7dc311b080d21ad56eca2))
* **usenet:** repair MKV holes with EBML Void fill instead of raw zeros ([faf9542](https://github.com/Viren070/AIOStreams/commit/faf95422fd799f8cfd8f7ad78e9ac84968fd1b56))
* **usenet:** rework strict damage policy to skip degraded releases ([4f0c4aa](https://github.com/Viren070/AIOStreams/commit/4f0c4aace62d5981f495f42659b1ae4e83764b11)), closes [#1101](https://github.com/Viren070/AIOStreams/issues/1101)
* **usenet:** support failover/hole-filling for undecodable articles ([3351417](https://github.com/Viren070/AIOStreams/commit/3351417b04ad041b8262dae5eaf2e5b0042dc128))


### Bug Fixes

* add `releaseGroup` to default smart detect attributes ([45a111b](https://github.com/Viren070/AIOStreams/commit/45a111b34b8ddc8550e4d4a1cfc0dc17299fa474))
* allow hiding fields from command pallete ([f1d70fa](https://github.com/Viren070/AIOStreams/commit/f1d70fac46af70968700dfa2b7d52dc9beaab39a))
* **builtins/nab:** add numeric param fallback for daily searches ([73c0e3b](https://github.com/Viren070/AIOStreams/commit/73c0e3b196676a4f2fefcc98097993b109a5902a))
* **builtins/nab:** make guid optional ([0954fc8](https://github.com/Viren070/AIOStreams/commit/0954fc80ac5473e4f732aa2db78b53e530b853be))
* **builtins/nab:** retain repeated attrs and region-qualified languages ([941f5dd](https://github.com/Viren070/AIOStreams/commit/941f5dd5bc788cec23cf6509f90f0c533810e827)), closes [#1152](https://github.com/Viren070/AIOStreams/issues/1152)
* **builtins/newznab:** loosen enclosure check ([7f9a9b6](https://github.com/Viren070/AIOStreams/commit/7f9a9b6620104205155d1f4349d5490c3c9cd707))
* **builtins/newznab:** parse prowlarr indexer name field ([2ab8d48](https://github.com/Viren070/AIOStreams/commit/2ab8d48dcc51d15dfbd7811b92fa277acda6731c))
* **builtins:** always search non-prefixed absolute episode ([cbf8761](https://github.com/Viren070/AIOStreams/commit/cbf87618c3531a6ca15f9a379090b69ca860a505))
* **builtins:** only use sceneTitles for date based ([5c22564](https://github.com/Viren070/AIOStreams/commit/5c22564e00ec07fb79b41f6be3cde527d50febfe))
* **cache:** add max cached value size ([1668652](https://github.com/Viren070/AIOStreams/commit/16686521518d8feb306969549b1c3607ad05d21b))
* **config:** add sane min/step values for `usenet.streamingPriority` ([6900423](https://github.com/Viren070/AIOStreams/commit/69004232c4839faefde816b5e73f304bbb11f7a2))
* **core:** discard results whose country tag names a different series ([7e0c268](https://github.com/Viren070/AIOStreams/commit/7e0c268642d22f75df331c470d82c85e28a067b6))
* **core:** match series years pointwise instead of across the whole run ([7e0c268](https://github.com/Viren070/AIOStreams/commit/7e0c268642d22f75df331c470d82c85e28a067b6))
* **dashboard/blocklist:** disable certain batch actions on local source selection ([#1122](https://github.com/Viren070/AIOStreams/issues/1122)) ([90717a4](https://github.com/Viren070/AIOStreams/commit/90717a4589add2ed18f3fe775f680bd6d6fc3e79))
* **dashboard/overview:** update section links ([f8637a5](https://github.com/Viren070/AIOStreams/commit/f8637a540c95c74b053e77c908a4dd203a145a5c))
* **dashboard/streams:** fix bandwidth graph, add per-user view, adjust mobile active streams view ([01171d2](https://github.com/Viren070/AIOStreams/commit/01171d27ce30712e59031838510bbdad5e9f1d02))
* **dashboard:** fix speed reporting ([cbea712](https://github.com/Viren070/AIOStreams/commit/cbea712c2bb3c2ca95f95f6f3e01f6c3fcdae888))
* **debrid:** improve error video mapping ([670d931](https://github.com/Viren070/AIOStreams/commit/670d93170a03eec89f10c6f8a11118c45a3c4bbc))
* **debrid:** map timeout to downloading video ([929aabd](https://github.com/Viren070/AIOStreams/commit/929aabd1b3add70315d8851655a92abeb7549fdb))
* disable trakt alias fetching by default and require client ID ([ba5d9eb](https://github.com/Viren070/AIOStreams/commit/ba5d9eb7c5861316e4b711260166679b21584fcb))
* **filterer:** match date-named releases in seasonEpisodeMatching ([3cf7f84](https://github.com/Viren070/AIOStreams/commit/3cf7f84862be964e2298b07ef0b22f308ffedb63))
* fix some typing issues ([7c66a13](https://github.com/Viren070/AIOStreams/commit/7c66a133231573261f23fbeb730efa8d17093456))
* **formatter:** add render budget ([0878f35](https://github.com/Viren070/AIOStreams/commit/0878f35aa65ebe440bc877847e8dfe70c469d317))
* **formatter:** make boolean-chain presence independent of operator mix ([e072e0a](https://github.com/Viren070/AIOStreams/commit/e072e0a52848b34ebe971e207aa4f0dc2ea72d2d))
* **formatter:** normalise duration in time modifier to support metadata.runtime ([7315281](https://github.com/Viren070/AIOStreams/commit/7315281d6732c919d017127eafb5b0e546ab5f4e))
* **frontend/checkbox:** stop calling a stale onValueChange ([ad02abe](https://github.com/Viren070/AIOStreams/commit/ad02abef71eb1f0a6bf6956c7792f70d70a6f535))
* **frontend/config-modal:** focus password input when initialUuid present ([2c1e303](https://github.com/Viren070/AIOStreams/commit/2c1e3037908e72155803c86b9770bb800155178c))
* **frontend/formtter:** re-order tabs ([3c24ba9](https://github.com/Viren070/AIOStreams/commit/3c24ba9dd9a6280e9a9badd47e270b210b68819b))
* **frontend:** walk through subOptions when redacting/removing preset options ([13deafc](https://github.com/Viren070/AIOStreams/commit/13deafc23e4dac6c3d255e4e632f393a3468aa28))
* **metadata/cinemeta:** check number field for episode too ([6672990](https://github.com/Viren070/AIOStreams/commit/667299033db8af3a485253f3c509bd7ea17e9b95))
* **metadata/cinemeta:** parse en dash year ranges ([e1f1681](https://github.com/Viren070/AIOStreams/commit/e1f168101b7d43024e7220d131ac50f5bd6393f0))
* **metadata/id-mappings:** drop conflicting records ([4834b70](https://github.com/Viren070/AIOStreams/commit/4834b7078077496cd2beada87bbab37858171120))
* **metadata/tmdb:** keep primary title the en-US title ([29596a2](https://github.com/Viren070/AIOStreams/commit/29596a25d2864605688f0af73415df6fb257fb56))
* **metadata/tvdb:** allow nullable averageRuntime ([1c7cc83](https://github.com/Viren070/AIOStreams/commit/1c7cc833d08e6c873a02c6ab266995cb683c850a))
* **metadata:** always fetch skyhook ([a8b7184](https://github.com/Viren070/AIOStreams/commit/a8b7184fbff4c75a054fc891feec8caad6c72a86))
* **metadata:** keep original-language tag on ambiguously-tagged titles ([4f7e815](https://github.com/Viren070/AIOStreams/commit/4f7e81503731128260cf82808cedfcc88b482231))
* **metadata:** only fetch skyhook for series ([e4610b5](https://github.com/Viren070/AIOStreams/commit/e4610b5045438c66cd67bb73da15e7c1dc14275f))
* **metadata:** resolve episode titles in the request's own numbering ([2ca7a08](https://github.com/Viren070/AIOStreams/commit/2ca7a08c316c05cf57396b3084192bb2abf7a044))
* **presets/debridioScraper:** override parser and set indexer regex to undefined ([035d685](https://github.com/Viren070/AIOStreams/commit/035d685f78eefffd8074dae077885019391abbb1))
* **presets:** show addon name in service error  ([#1117](https://github.com/Viren070/AIOStreams/issues/1117)) ([8a7cf49](https://github.com/Viren070/AIOStreams/commit/8a7cf49c5e54f6d4644302fa9b484760b2ecbb9f))
* **release-blocklists:** update backbone map ([d5629e1](https://github.com/Viren070/AIOStreams/commit/d5629e19ef8675deefa83c952d04256ab1140b89))
* **server:** apply rate limit middleware before user data ([a6f850b](https://github.com/Viren070/AIOStreams/commit/a6f850b8bb152ec89de8e8f32ad0463cc1749e66))
* **server:** await initialisation tasks on startup ([16dbda4](https://github.com/Viren070/AIOStreams/commit/16dbda4fe14c259d3d6a00debab1d19482c8d6d1))
* **serviceWrapper:** only use fileIdx when no metadata available ([b652c4e](https://github.com/Viren070/AIOStreams/commit/b652c4e742031e6114386f5160dd62650c40d226))
* some fixes ([3f8396b](https://github.com/Viren070/AIOStreams/commit/3f8396b6eaaaf0c94701be75af3b211f81c8f2d6))
* **streams:** some fixes ([67b7dcb](https://github.com/Viren070/AIOStreams/commit/67b7dcb78787fc4b790c985c01627a67a1f72997))
* **usenet:** adjust segment timeout settings ([9fec385](https://github.com/Viren070/AIOStreams/commit/9fec385c1e5a21e85115059c2f8bcd47bf753bb9))
* **usenet:** group unnamed rar volumes by header identity ([dfc4428](https://github.com/Viren070/AIOStreams/commit/dfc442892056589dd7ea3550b3ac79d3cf93eae7)), closes [#1113](https://github.com/Viren070/AIOStreams/issues/1113)
* **usenet:** only report playable files and fail imports lacking one ([5f91bcb](https://github.com/Viren070/AIOStreams/commit/5f91bcb11a8681c9cd673b4910de1418322f944f))
* **usenet:** redirect to static video on byte-serving path errors ([9983f87](https://github.com/Viren070/AIOStreams/commit/9983f877f027b29d9de8cc72d3447af04a8430c5))
* **usenet:** resolve backing sets from the captured archive layout ([55bedba](https://github.com/Viren070/AIOStreams/commit/55bedbacbc5ac0e3ca44aae9d0b9a864d78e443e))
* **wrapper:** ensure timeout is cleared in _request method ([fd05cf6](https://github.com/Viren070/AIOStreams/commit/fd05cf65999c27694e16301222801c0028d3bc82))
* **wrapper:** limit background requests and negative cache manifest failures ([0abc7a2](https://github.com/Viren070/AIOStreams/commit/0abc7a2eda9c93fd116a55bddf0ada1a03e909c1))


### Performance Improvements

* **auth:** cache the derived config key per credential ([b0bf5f4](https://github.com/Viren070/AIOStreams/commit/b0bf5f4943c6ee2aa8034af1c632e97e53e2ed20))
* extend derived key cache ttl ([1846d0a](https://github.com/Viren070/AIOStreams/commit/1846d0a2f234a64254820b81e60e2651c7b9326d))
* memoise title parsing ([f9e202a](https://github.com/Viren070/AIOStreams/commit/f9e202ac7b016324030b65682911722ebc21eac7))
* only build pipeline cache key when necessary ([82087a8](https://github.com/Viren070/AIOStreams/commit/82087a876aafb6eee4be87185f296663773b92ba))
* only compile resource regex once ([6e2053d](https://github.com/Viren070/AIOStreams/commit/6e2053ded5b170ae7987c7ec7ab2c3bce329cd5d))
* **usenet:** match par2 descriptors during the probe pass ([c34cff5](https://github.com/Viren070/AIOStreams/commit/c34cff5f1c357395d10103819f0e8f052793f1a9))


### Reverts

* **dashboard:** remove proxy and usenet streams page ([a313869](https://github.com/Viren070/AIOStreams/commit/a31386940aab2de909e0f4fd266bfa48da741333))

## [2.31.1](https://github.com/Viren070/AIOStreams/compare/v2.31.0...v2.31.1) (2026-07-17)


### Features

* add `DISK_CACHE_DIR` for overriding disk backed cache directory ([d27bbab](https://github.com/Viren070/AIOStreams/commit/d27bbab0c864cf6b3ea053b8c19a84521b9745f4)), closes [#1100](https://github.com/Viren070/AIOStreams/issues/1100)
* **config:** support marking settings as deprecated ([f0e6eea](https://github.com/Viren070/AIOStreams/commit/f0e6eea85d95cf1977f8e7734982f6377fe04973))
* **dashboard:** add clear logs button ([#1076](https://github.com/Viren070/AIOStreams/issues/1076)) ([2159015](https://github.com/Viren070/AIOStreams/commit/21590151e10cab558f1b122899ec042b1f92fb65))
* **parser/regex:** add `DVD REMUX` quality ([#1103](https://github.com/Viren070/AIOStreams/issues/1103)) ([d0ce2a3](https://github.com/Viren070/AIOStreams/commit/d0ce2a30b21a8030982b26708641506a20b95e5d))
* **seadex:** always apply group matching and expose match method ([28c82eb](https://github.com/Viren070/AIOStreams/commit/28c82eb6b0fcee4b5a58e69bd737c23ead7147e9)), closes [#990](https://github.com/Viren070/AIOStreams/issues/990)


### Bug Fixes

* **api/nab:** handle rss request and other fixes ([8c08077](https://github.com/Viren070/AIOStreams/commit/8c080770aeb4cc99c6d927ea3a2ece6810febdfd))
* **blocklists:** derivce source name from username for raw gist urls automatically ([8ae4914](https://github.com/Viren070/AIOStreams/commit/8ae49146e8bd2d9fc53d9df6d1fce2bd753804d4)), closes [#1102](https://github.com/Viren070/AIOStreams/issues/1102)
* **builtins/knaben:** calculate age based on lastSeen ([21814d4](https://github.com/Viren070/AIOStreams/commit/21814d43399e9e01f4dad62345c742a38239bbbf))
* **builtins:** only create infoHash field for torrents ([06256f7](https://github.com/Viren070/AIOStreams/commit/06256f768e430c8fa027ab5a15ab97032b5420bc))
* **config:** fix parsing for builtin title lang setting ([f9afa75](https://github.com/Viren070/AIOStreams/commit/f9afa75b289cbd2c978dbed159d884e67a2d77a0))
* **core/formatter:** update small caps map ([edf9ca5](https://github.com/Viren070/AIOStreams/commit/edf9ca5a3480a0f8723c8ed47bad92747380fa45)), closes [#1112](https://github.com/Viren070/AIOStreams/issues/1112)
* **debrid:** encode webdav path for webdav based playback services ([50d199f](https://github.com/Viren070/AIOStreams/commit/50d199fd450a90c791671268d4a1910b8d2c962a)), closes [#1006](https://github.com/Viren070/AIOStreams/issues/1006)
* **deduplicator:** handle stremio-usenet type when detecting usenet stream ([c0be37d](https://github.com/Viren070/AIOStreams/commit/c0be37d74600d8561155294b93d5be727c115e42))
* **filterer:** only apply digital release tolerance to unreleased content ([35315d1](https://github.com/Viren070/AIOStreams/commit/35315d108350f1f2d1f57da85309e7484c5c5145))
* **filterer:** re-evaluate included stream expressions on the full result set ([e7aee6b](https://github.com/Viren070/AIOStreams/commit/e7aee6bb863cabc0bc3e043f8047ea31f86a04f8)), closes [#387](https://github.com/Viren070/AIOStreams/issues/387)
* **frontend:** try to improve password manager compatibility ([a9542b6](https://github.com/Viren070/AIOStreams/commit/a9542b605a96c2bddcddc1dabb0b16cd2e4e208a))
* **http:** follow redirects manually to re-evaluate header/proxy rules ([8d582af](https://github.com/Viren070/AIOStreams/commit/8d582af3ae06d9703edc22437d0f74dcf6f69702))
* improve failover logs ([5585ee7](https://github.com/Viren070/AIOStreams/commit/5585ee7d7c9614c7e790be0812ce3acd3790c2e6))
* **logging:** redact sensitive info in all log sinks and hash credentials in cache/lock keys ([3f2a970](https://github.com/Viren070/AIOStreams/commit/3f2a9701fb0534bd87aa24827c0b2e96a2de9310)), closes [#849](https://github.com/Viren070/AIOStreams/issues/849) [#952](https://github.com/Viren070/AIOStreams/issues/952)
* loosen released schema to string instead of strict datetime ([87967d2](https://github.com/Viren070/AIOStreams/commit/87967d29987e12170e5707e66a95cddc2a54dbaf)), closes [#831](https://github.com/Viren070/AIOStreams/issues/831)
* **metadata/tmdb:** use `original_name` field for TVDetails ([f3aea6b](https://github.com/Viren070/AIOStreams/commit/f3aea6b03ed21cd5c51dd543310c82ffe55b2593))
* **parser/regex:** adjust `AI` filter and add separate `Upscaled` filter ([#1105](https://github.com/Viren070/AIOStreams/issues/1105)) ([4db1272](https://github.com/Viren070/AIOStreams/commit/4db12724d2ce576366b5b3e9a844075cbe4c9b3e))
* **parser:** adjust bluray regex ([bf80194](https://github.com/Viren070/AIOStreams/commit/bf80194cb62e1a79fa98c3c4215e0a104994071c))
* **parser:** check for plus symbol separately to avoid false positives in service parser ([f5c84b1](https://github.com/Viren070/AIOStreams/commit/f5c84b1ada59da27144b0288b8028d53bcec449d))
* **parser:** use language-aware transliteration for scrape queries and title matching ([7c51cec](https://github.com/Viren070/AIOStreams/commit/7c51cec9837d7453d14781b3c7cb5bcdce6771d7)), closes [#1030](https://github.com/Viren070/AIOStreams/issues/1030)
* **presets/argentinaTv:** only override streams with URL as live ([4cae141](https://github.com/Viren070/AIOStreams/commit/4cae14179e7bada45dc3cb6acdc6423646cc4242)), closes [#859](https://github.com/Viren070/AIOStreams/issues/859)
* **release-blocklist:** only write an override when a remote source flags the release ([#1104](https://github.com/Viren070/AIOStreams/issues/1104)) ([b527742](https://github.com/Viren070/AIOStreams/commit/b52774277cc65aa33ebb02072cb122653a5dbd18))
* split at first colon only to allow passwords with colons in `AIOSTREAMS_AUTH` ([041a2c3](https://github.com/Viren070/AIOStreams/commit/041a2c3c272188c682bf5dbacf73b81311eedec4))
* update parser ([4f4a866](https://github.com/Viren070/AIOStreams/commit/4f4a8661512a91ff88ae9611b3166e99523aba7c))
* **usenet:** name archive-inner downloads by their display name ([dc05750](https://github.com/Viren070/AIOStreams/commit/dc05750409f4669e8482b5ef51badb2c634187d3))
* **usenet:** recognize old-style .sNN–.zNN rar volume rollover ([98c33db](https://github.com/Viren070/AIOStreams/commit/98c33dbf304028bce72530806ab36094dd61c0b6))
* **usenet:** report the specific reason for unstreamable archives ([9569bc5](https://github.com/Viren070/AIOStreams/commit/9569bc58d42f036374dd91d46868517a5848e3bd))
* **usenet:** use PAR2 names when obfuscation fragments a rar set ([7fd76c1](https://github.com/Viren070/AIOStreams/commit/7fd76c1c49416567f29ecde2283d302e6998ba38))


### Code Refactoring

* centralise auth check and give detailed reason ([16d3e09](https://github.com/Viren070/AIOStreams/commit/16d3e0998bb08160d8421a547ecfec2d00051049))

## [2.31.0](https://github.com/Viren070/AIOStreams/compare/v2.30.6...v2.31.0) (2026-07-14)


### Features

* add newznab/torznab indexer endpoints ([5e5ee1c](https://github.com/Viren070/AIOStreams/commit/5e5ee1cea6316d68ed40fe5d72a1e2141f6ac554))
* add option to enable failover during pre-caching ([#1038](https://github.com/Viren070/AIOStreams/issues/1038)) ([bc42579](https://github.com/Viren070/AIOStreams/commit/bc425794f57c085b696e41c5fe21f29bf48b173e))
* **altmount:** use native /api/nzb/streams API instead of SABnzbd+WebDAV ([#1023](https://github.com/Viren070/AIOStreams/issues/1023)) ([8886054](https://github.com/Viren070/AIOStreams/commit/8886054e1551963b442bf096ad0a35145cdf9516))
* **builtins/easynews-search:** attach probed media info and support v3 api ([df1539e](https://github.com/Viren070/AIOStreams/commit/df1539efc053578a32e8f7f19db88142032ab50d))
* **builtins/nab:** add configurable season pack search strategy for auto-mode series search ([#1061](https://github.com/Viren070/AIOStreams/issues/1061)) ([46eb329](https://github.com/Viren070/AIOStreams/commit/46eb329298615a8553e5b3a18852441ed773a987))
* **builtins:** adjust for aiostreams service ([7dabf46](https://github.com/Viren070/AIOStreams/commit/7dabf4625fc5a375651dbcdef5bd837c897c5fdc))
* **config:** alias renamed setting keys to preserve DB-stored values ([9b60a13](https://github.com/Viren070/AIOStreams/commit/9b60a13e7f42856820c7c5fc1c0c605fe63fa32f))
* **config:** support multiple env names ([6a2c31d](https://github.com/Viren070/AIOStreams/commit/6a2c31d31f2d4563deb0c2c0067b147e991fc289))
* **config:** usenet configuration schema & env metadata ([163198f](https://github.com/Viren070/AIOStreams/commit/163198f7dc8db7f9da7c626e2fa03ce33b16b1c0))
* **core:** add full-pipeline stream result cache ([#1075](https://github.com/Viren070/AIOStreams/issues/1075)) ([a0a82c9](https://github.com/Viren070/AIOStreams/commit/a0a82c96941981d935b218e11c11e613873a716f))
* **core:** consolidate env vars, user-agent & proxy settings ([eecfdbe](https://github.com/Viren070/AIOStreams/commit/eecfdbe1117d0e5c937b1e4c113397db55a9f51a))
* **core:** shared utils for usenet (xml, disk-backed cache, caches) ([6e191f0](https://github.com/Viren070/AIOStreams/commit/6e191f08e174b8b63dd7579494d18fdc046b4552))
* **dashboard/usenet:** move actions into dropdown menu, add requeue action, allow bulk requeue and block ([4910054](https://github.com/Viren070/AIOStreams/commit/4910054e728388ac87f22589d5012ba69fdb3c5e))
* **dashboard/usenet:** show hostname and full nzb url on hover ([aa2eec5](https://github.com/Viren070/AIOStreams/commit/aa2eec5c5328d02bf865675939b145bdd3a5bddc))
* **dashboard/usenet:** show nzb url in entry info modal ([8802e6f](https://github.com/Viren070/AIOStreams/commit/8802e6f2177b76849ab54deb92ef90e0894299ba))
* **dashboard:** add action menu to usenet settings page ([47cbf20](https://github.com/Viren070/AIOStreams/commit/47cbf208258b0cf76461350f950bafdf7b149a3c))
* **dashboard:** add command palette ([#1095](https://github.com/Viren070/AIOStreams/issues/1095)) ([55b1412](https://github.com/Viren070/AIOStreams/commit/55b1412448221a40f295b9999dc3356e75f3b8e2))
* **dashboard:** add confirmation dialog to clear all overrides ([41e20a2](https://github.com/Viren070/AIOStreams/commit/41e20a276d01fc945f723610c496936f19060b4f))
* **db:** usenet persistence (migrations & repositories) ([d2a490f](https://github.com/Viren070/AIOStreams/commit/d2a490fdc9beb81645e7f219af84e440a9d9e1d3))
* **debrid:** usenet streaming & aiostreams provider ([25d33c9](https://github.com/Viren070/AIOStreams/commit/25d33c971b9d396683b0ac248540a491c041c6c5))
* deduplicator merging, allow adding duplicates to failover list, allow external debrid addons for failover targets. fix proxying for failover targets ([dafbd53](https://github.com/Viren070/AIOStreams/commit/dafbd532fbdeaa60616e995733f56d9531435680))
* **formatter:** add `stream.preloading` variable for preload streams transparency ([79c6e28](https://github.com/Viren070/AIOStreams/commit/79c6e28f9bda432fb8afc0dd815d534ee088e13d))
* **frontend:** add logo and link to some compatible clients in install page ([fce8d42](https://github.com/Viren070/AIOStreams/commit/fce8d42ae5c8416fb02913cdfd73a821dd84d13e))
* **frontend:** simplify provider ordering/grouping ([d978aaa](https://github.com/Viren070/AIOStreams/commit/d978aaa73942b3ef42f070e6595735473d3a7a9a))
* **frontend:** UI primitives & dashboard wiring ([a72e945](https://github.com/Viren070/AIOStreams/commit/a72e945619d796a90c5d7fce684c1aee95b69b28))
* **frontend:** usenet dashboard ([c0c3ae9](https://github.com/Viren070/AIOStreams/commit/c0c3ae9d817acb991c7b796b3de28ca69d8d47f5))
* **main:** make failover generic, parallel and cross-type ([8aa62d7](https://github.com/Viren070/AIOStreams/commit/8aa62d7aef1f87b2e7657290ae7673c9d921b6b4))
* make log level and format runtime settings ([f4240df](https://github.com/Viren070/AIOStreams/commit/f4240dff3f969727b8105c249f4ea11c1ab62c14))
* move result limiting after SEL ([b4d513c](https://github.com/Viren070/AIOStreams/commit/b4d513c91eb847eb0e2ffd346978e05708c4755a))
* **presets:** add davex preset ([a7596d8](https://github.com/Viren070/AIOStreams/commit/a7596d8a0d396b8a37a5e4d41a3956d349ebe65a))
* **proxy:** serve nzbs from download manager ([3a5258e](https://github.com/Viren070/AIOStreams/commit/3a5258e318447c8179f720be98cec868ec3ca396))
* **release-blocklists:** add publishing page with gist provider ([e052cad](https://github.com/Viren070/AIOStreams/commit/e052cad8292b76b38171b836943de89450ff4b0b))
* **release-blocklists:** move public export settings to publishing page ([31fc06a](https://github.com/Viren070/AIOStreams/commit/31fc06a3234888874024c4bba52c308621f0d4ee))
* **release-blocklists:** shareable verdicts for dead and fake releases ([#1086](https://github.com/Viren070/AIOStreams/issues/1086)) ([41e20a2](https://github.com/Viren070/AIOStreams/commit/41e20a276d01fc945f723610c496936f19060b4f))
* remove unused nzb proxy ([5c14d71](https://github.com/Viren070/AIOStreams/commit/5c14d7163ab2c9d172cc7c7c61d8769b3e05f49d))
* **server:** usenet & dashboard API routes ([203ae49](https://github.com/Viren070/AIOStreams/commit/203ae495aada0281110e64dc105bd12ffa5a0506))
* **usenet/archive:** 7-Zip reader (LZMA) ([03ad62a](https://github.com/Viren070/AIOStreams/commit/03ad62ad214ccf2c8ac629a74835b954a462e744))
* **usenet/archive:** archive core (random-access fs, volumes, streams) ([8973ff0](https://github.com/Viren070/AIOStreams/commit/8973ff0a235a991e454d931065f34e2d4f012208))
* **usenet/archive:** crypto (AES, RAR/7z KDF) ([c3472aa](https://github.com/Viren070/AIOStreams/commit/c3472aaa7042f587ea13cbd29a42561dc54f7d96))
* **usenet/archive:** opener & set resolution ([3081055](https://github.com/Viren070/AIOStreams/commit/30810551c847ab975ef611788ad4142d38bfd304))
* **usenet/archive:** RAR reader (rar4 & rar5) ([818c878](https://github.com/Viren070/AIOStreams/commit/818c878e9d47447305568a1fcb7302fe2d8db55b))
* **usenet/inspect:** availability inspection & probing ([6faefe9](https://github.com/Viren070/AIOStreams/commit/6faefe93d8e027750fb9d11396743456a7cb96cc))
* **usenet/integration:** integration layer (engine, library, sessions, dashboard adapters) ([28e2aa4](https://github.com/Viren070/AIOStreams/commit/28e2aa47d6b69d73d02cd16628c173917c451f7f))
* **usenet/nntp:** NNTP protocol & connection pool ([b5157be](https://github.com/Viren070/AIOStreams/commit/b5157be945b7a1b89a856c878e8da4b33e92dbbf))
* **usenet/nzb:** NZB parsing module ([74b3c48](https://github.com/Viren070/AIOStreams/commit/74b3c488a325c8b3b0d70148ac886fe4a00f6ca3))
* **usenet/par2:** PAR2 decoding ([f211d17](https://github.com/Viren070/AIOStreams/commit/f211d172d5a96be1c11b71630ed2ef0870e9575c))
* **usenet/pool:** improve affinity handling ([d81acdd](https://github.com/Viren070/AIOStreams/commit/d81acdd88f1e70a1ba57e300790119a76fd60b3f))
* **usenet/pool:** segment pool & streaming primitives ([cce9175](https://github.com/Viren070/AIOStreams/commit/cce91759b8459e2e2554d06c2768a92df74ed677))
* **usenet/pool:** yEnc decoding ([bd4efd5](https://github.com/Viren070/AIOStreams/commit/bd4efd5679c878aa4428f0d3a9af321dd1eaf3d0))
* **usenet/sabnzbd:** SABnzbd-compatible API ([8345a7b](https://github.com/Viren070/AIOStreams/commit/8345a7b1a9001fc2cec4b2211cb5213574de949a))
* **usenet/stats:** stats accumulation ([ca70c59](https://github.com/Viren070/AIOStreams/commit/ca70c59ab0da93460a2ecac25a5553bf546fc272))
* **usenet:** add configurable pre-playback verify mode (stat/body) ([873208f](https://github.com/Viren070/AIOStreams/commit/873208fbdeff0943e4c7f85da7c6ef2fe62cc044))
* **usenet:** add delete all button to library ([#1034](https://github.com/Viren070/AIOStreams/issues/1034)) ([d88a774](https://github.com/Viren070/AIOStreams/commit/d88a7741fbd2e77cecdcaaf645e01b8016b84413))
* **usenet:** add inspect scheduler with max concurrent imports ([187e4aa](https://github.com/Viren070/AIOStreams/commit/187e4aab282b8e5b0ec28efd1c1f6e36b589e0a7))
* **usenet:** add stream stop button and idle-timeout setting ([bffcd97](https://github.com/Viren070/AIOStreams/commit/bffcd97fe0c7c738dd60953c2d39cef8ef6c0c95))
* **usenet:** census verifier and zero-fill hole padding ([57c6444](https://github.com/Viren070/AIOStreams/commit/57c6444165083f4819a8bbe8a5f1067ad20949e0))
* **usenet:** remove default pipeline depth setting ([e6eaeba](https://github.com/Viren070/AIOStreams/commit/e6eaebad95daef726260992ed233f6eeebdc734a))
* **usenet:** remove fail archive options ([d60a9ce](https://github.com/Viren070/AIOStreams/commit/d60a9ce366d418f0483f6de6f52f6bd6a836779e))
* **usenet:** store library aliases and key purely by content hash ([187e4aa](https://github.com/Viren070/AIOStreams/commit/187e4aab282b8e5b0ec28efd1c1f6e36b589e0a7))
* **usenet:** stream dashboard live stats and ease between frames ([713abaa](https://github.com/Viren070/AIOStreams/commit/713abaac441ec0f165014756b07cc25cb338bb7a))


### Bug Fixes

* adjust header handling ([b7f8623](https://github.com/Viren070/AIOStreams/commit/b7f86237264ebf4bb7a1bf43805a8c999f7e3734))
* **anime-database:** resolve season 1 to the first cour for TV-less shows ([10f4f38](https://github.com/Viren070/AIOStreams/commit/10f4f38c8a01509176bbabd0f01943aa81ac06f8))
* **api/user:** dont allow encrypted password for user API ([2852d01](https://github.com/Viren070/AIOStreams/commit/2852d01a2ef4e208497a33691d858e02d9388be2))
* **builtins/easynews-search:** default to 3.0 and add search concurrency of 2 to 2.0 ([1b0c05b](https://github.com/Viren070/AIOStreams/commit/1b0c05b12f3f8f80095216ca6b253048bf6b7608))
* **builtins:** convert parsedMediaInfo duration from seconds to ms when applying to streams ([df61254](https://github.com/Viren070/AIOStreams/commit/df61254cc951ab82535ef9795883dec1a0d84e18))
* **command-palette:** scroll to the selected setting on mobile with accordions ([8de1582](https://github.com/Viren070/AIOStreams/commit/8de1582f57f7dc04ee580e7685cfc1f5fd6258f3))
* **dashboard/usenet:** show toast on non .nzb file upload ([b24fc13](https://github.com/Viren070/AIOStreams/commit/b24fc13cbcd40a42713f9e127b6d026009c2c203))
* **dashboard:** adjust usenet library layout ([e3856e6](https://github.com/Viren070/AIOStreams/commit/e3856e61fd35f9f99be8702ac88402569f7ed00d))
* **disk-backed-cache:** await disk ready on get ([134156a](https://github.com/Viren070/AIOStreams/commit/134156ae43a76d6891838aa486de07c4ae13e81d))
* **disk-backed-cache:** periodically flush index and on server shutdown ([843f926](https://github.com/Viren070/AIOStreams/commit/843f92694633526efa30419279782787ffeaa634))
* **failover:** improve external target probing heuristics ([351560a](https://github.com/Viren070/AIOStreams/commit/351560a6a87f47c579be94a8e2465aad43aa3bc5))
* **filterer:** handle 0 in season/episode matching ([efca9a6](https://github.com/Viren070/AIOStreams/commit/efca9a63155cbbcacf72aa9790dbeab4fa7c69fb))
* **frontend:** description adjustments ([cc552af](https://github.com/Viren070/AIOStreams/commit/cc552afd3c114604cc3d823ea5aa27d52195e8b9))
* **main:** mutate original stream when marking `preloading` ([f64cfe1](https://github.com/Viren070/AIOStreams/commit/f64cfe17709df65766f07bebe0abe5a5b2c7579f))
* **media-info:** derive resolution from both dimensions and map more real-world codec aliases ([1daca60](https://github.com/Viren070/AIOStreams/commit/1daca60a5ffcfebe77e888a7a279b58ee4c75c48))
* **media-info:** ensure duration is in seconds ([aeb2898](https://github.com/Viren070/AIOStreams/commit/aeb289853c914c3bf731a1f6a1b3e292c9fe8e78))
* **presets/easynewsSearch:** valdiate easynews service credentials ([5a98930](https://github.com/Viren070/AIOStreams/commit/5a98930e218211d269757a60f1b70a673621567d))
* **presets/newznab:** move Season Pack Strategy option next to Search Mode ([#1093](https://github.com/Viren070/AIOStreams/issues/1093)) ([20100f6](https://github.com/Viren070/AIOStreams/commit/20100f612e48b8e4df7e7e44455c135668aa3cb4))
* **presets/usenetStreamer:** parse smart play into stream.message ([2237165](https://github.com/Viren070/AIOStreams/commit/2237165f7962ed77f592fa4c932b0853d2b0c3cc))
* **proxy:** pass `nzb_grabs` context to `shouldProxy` and `resolveOverrideHeaders` for `nzb` type ([#1046](https://github.com/Viren070/AIOStreams/issues/1046)) ([26d9601](https://github.com/Viren070/AIOStreams/commit/26d960127f16dfd5a2dfe5e57d364cddbfb83396))
* **sel:** update service list in whitelist and error message for `service()` ([#1043](https://github.com/Viren070/AIOStreams/issues/1043)) ([231a8cb](https://github.com/Viren070/AIOStreams/commit/231a8cbc0f632974770551215ff0b793011e25c1))
* **server:** add unhandled exception/rejection net ([9ee6afc](https://github.com/Viren070/AIOStreams/commit/9ee6afcf07379dc15acfc63ce131542b74671c9d))
* update link to docs ([c077dd1](https://github.com/Viren070/AIOStreams/commit/c077dd124e0043b59b4ed64cb21fa3aa01fbc9b0))
* use special header for ip forwarding ([8fa6cad](https://github.com/Viren070/AIOStreams/commit/8fa6cad1556fded7e5e231e387871a5d409244ab))
* **usenet/archive:** group obfuscated multi-volume archives with per-volume random base names ([d19e90a](https://github.com/Viren070/AIOStreams/commit/d19e90ad2cc599b2e65f2a6567e1e89e349f326c))
* **usenet/archive:** order RAR volumes by RAR5 header volume number, not filename ([f4919c2](https://github.com/Viren070/AIOStreams/commit/f4919c2868b447bd05039e36981c60dc0041957d))
* **usenet/nzb:** harden subject parsing ([06513a2](https://github.com/Viren070/AIOStreams/commit/06513a2898e51e224ada7e4491ea62ef474a4092))
* **usenet:** attribute archive-set missing-article failures to the actual failing volume ([82226ae](https://github.com/Viren070/AIOStreams/commit/82226aec239c7838e922797efa30b669fc5da35f))
* **usenet:** check plausibilty of yenc size ([892e25a](https://github.com/Viren070/AIOStreams/commit/892e25a38468af006333bf5d6f0b69aa70183b17))
* **usenet:** destroy live readers and drop warm sessions on engine close ([47ef36e](https://github.com/Viren070/AIOStreams/commit/47ef36ee98102486475a028b909db57d395c8bc5))
* **usenet:** fetch by message-id only, never send GROUP ([e5e1f82](https://github.com/Viren070/AIOStreams/commit/e5e1f824415a816826b6111492ed17e57e991e03))
* **usenet:** improve connection handling and connection/download stat display ([089aa47](https://github.com/Viren070/AIOStreams/commit/089aa478f6701f4ad42f9f1db2341d89304fe280))
* **usenet:** include password hmac in fingerprint ([bcf36cc](https://github.com/Viren070/AIOStreams/commit/bcf36cc53ac6e5f01e713aadced3d667ac58a4ec))
* **usenet:** invalidate warm engines on config change ([bcf36cc](https://github.com/Viren070/AIOStreams/commit/bcf36cc53ac6e5f01e713aadced3d667ac58a4ec))
* **usenet:** make archive crypt errors generic and use in sevenzip ([30e82d8](https://github.com/Viren070/AIOStreams/commit/30e82d86591107a375678d92eb9fc3b0d0459627))
* **usenet:** make error classification more robust ([bcf36cc](https://github.com/Viren070/AIOStreams/commit/bcf36cc53ac6e5f01e713aadced3d667ac58a4ec))
* **usenet:** measure latency separately ([958777f](https://github.com/Viren070/AIOStreams/commit/958777f674d02a93aa58bfda4f74705d0a3c8d05))
* **usenet:** measure only DATE command latency ([#1035](https://github.com/Viren070/AIOStreams/issues/1035)) ([37ff5f0](https://github.com/Viren070/AIOStreams/commit/37ff5f0b8c9ad6ea22ada1b1ba342652612b88b2))
* **usenet:** mint extension-less stream urls for cloudflare compatibility ([#1070](https://github.com/Viren070/AIOStreams/issues/1070)) ([d0cf369](https://github.com/Viren070/AIOStreams/commit/d0cf369e44ee755d575d2af3c9d7836055ef1801))
* **usenet:** prefer to size archive volumes by par2/part-grid ([b0f2473](https://github.com/Viren070/AIOStreams/commit/b0f2473b52d49036c0c78034ba485a830c8ccb95))
* **usenet:** prevent crashes from unhandled rejections and post-EOF stream errors ([9fe2b68](https://github.com/Viren070/AIOStreams/commit/9fe2b685d462ccf1351c26886831bcd1450e3b6f))
* **usenet:** recover from transient provider failures ([bcf36cc](https://github.com/Viren070/AIOStreams/commit/bcf36cc53ac6e5f01e713aadced3d667ac58a4ec))
* **usenet:** redesign provider speed test ([daddc7a](https://github.com/Viren070/AIOStreams/commit/daddc7a1b7df5a178bc787d7a5e01bb58c900c72))
* **usenet:** share the archive boundary-segment memo per VolumeSet ([4fd2e8f](https://github.com/Viren070/AIOStreams/commit/4fd2e8f6c1d6de50fd85626f76920e11c0d75b65))
* **usenet:** stop obfuscated split-7z inference from absorbing par2 sidecars ([1e98a8e](https://github.com/Viren070/AIOStreams/commit/1e98a8e5a92c19a8f52a3db919ca7ec2acec93a4))
* **usenet:** stream RAR5 -p encrypted splits with non-16-aligned volume fragments ([39464b2](https://github.com/Viren070/AIOStreams/commit/39464b2b80c82af2487f79650db5a387270243fa))
* **usenet:** throw on externally-aborted inspect ([705d66c](https://github.com/Viren070/AIOStreams/commit/705d66c516be28ff35cb60444b0ff366b2f9c95d))
* **usenet:** truncate rar passwords to 127 chars, cap archive passwords at 512 ([23d9f0c](https://github.com/Viren070/AIOStreams/commit/23d9f0c723cacea64be0344a062d16296fbe732c))
* **usenet:** use name from meta ([f809046](https://github.com/Viren070/AIOStreams/commit/f809046e2d3330fa2aaa4889c33b715c5dace88e))


### Performance Improvements

* **docker:** preload mimalloc ([cbee416](https://github.com/Viren070/AIOStreams/commit/cbee416f6b8960a4b8ec5b31b2ba85b912210a48))
* **usenet/nzb:** byte-level segment scanning and chunked hashing ([e546e8b](https://github.com/Viren070/AIOStreams/commit/e546e8b6367270d4990dceb8fff65dd3f9fff0ed))
* **usenet:** lean yEnc decode with pooled output buffers ([7aacb4b](https://github.com/Viren070/AIOStreams/commit/7aacb4bb9096bcce0b5cb8ed9df231af47963ed6))
* **usenet:** rework connection budget and make the segment cache disk-only ([cab8322](https://github.com/Viren070/AIOStreams/commit/cab832292c580eee4484f3475fd3041c33fafb27))
* **usenet:** scale archive windows with read-ahead and cancel stale queued downloads ([2735fb2](https://github.com/Viren070/AIOStreams/commit/2735fb217fef01840370fbc6de907661f961dcc3))
* **usenet:** suffix-anchor near-EOF reads for lazy split-RAR streams ([1a0c1b7](https://github.com/Viren070/AIOStreams/commit/1a0c1b735a38a7fbf9b8e01e573b28886f63c21e))
* **usenet:** zero-alloc onread NNTP read path ([01e3332](https://github.com/Viren070/AIOStreams/commit/01e333228c4fb77c7813719429363573b46af321))
* **usenet:** zero-alloc serve path with a pinned segment arena ([d9f6b9c](https://github.com/Viren070/AIOStreams/commit/d9f6b9ca4b8d2b4e7eb1b0611f94cb1f0a078956))

## [2.30.6](https://github.com/Viren070/AIOStreams/compare/v2.30.5...v2.30.6) (2026-07-05)


### Bug Fixes

* **builtins/easynews:** accept numeric dlFarm in search response schema ([#1054](https://github.com/Viren070/AIOStreams/issues/1054)) ([e640f63](https://github.com/Viren070/AIOStreams/commit/e640f636d23a0c3ab8a426d0305563c9a198b370))
* **builtins/torbox-search:** adjust error parsing ([64aace5](https://github.com/Viren070/AIOStreams/commit/64aace5ea8c9e84e58e8d8a195722296a9959603))
* **presets/baguettio:** add config for Tr4ker ([#1058](https://github.com/Viren070/AIOStreams/issues/1058)) ([da760e7](https://github.com/Viren070/AIOStreams/commit/da760e79976b1e7e9d2d4eec8c08eb361ea391eb))

## [2.30.5](https://github.com/Viren070/AIOStreams/compare/v2.30.4...v2.30.5) (2026-06-29)


### Bug Fixes

* **builtins:** guard detached search-metadata promise against unhandled rejection ([8a1816b](https://github.com/Viren070/AIOStreams/commit/8a1816b55e515df1238f176be276bb6f948c8228))

## [2.30.4](https://github.com/Viren070/AIOStreams/compare/v2.30.3...v2.30.4) (2026-06-28)


### Features

* **anime-database:** refactor, add new source, fix fribbs parsing ([#1026](https://github.com/Viren070/AIOStreams/issues/1026)) ([66453b5](https://github.com/Viren070/AIOStreams/commit/66453b5b2e14b7507640089fb00861701cac5ff0))
* **sel:** enable `ceil`, `floor`, `round`, and `trunc` operators/functions ([7cacd75](https://github.com/Viren070/AIOStreams/commit/7cacd753f3a81f48770a51d7fa32d6d279756aef))


### Bug Fixes

* **builtins/newznab:** read indexer field for davex ([#973](https://github.com/Viren070/AIOStreams/issues/973)) ([c886903](https://github.com/Viren070/AIOStreams/commit/c88690307fb9c21ab7ccd34fc79106b5637b866c))
* **presets/mediafusion:** update parser and config ([#1027](https://github.com/Viren070/AIOStreams/issues/1027)) ([4894cde](https://github.com/Viren070/AIOStreams/commit/4894cde55202f648d87ba8e006a634cddc5c3f11))
* **presets/newznab:** correct mojibake-encoded emojis ([#1039](https://github.com/Viren070/AIOStreams/issues/1039)) ([ae21b76](https://github.com/Viren070/AIOStreams/commit/ae21b76194c40e883bcd75a6ed806a3a33180859))
* **server:** return 404 for non-existent SPA routes ([#1015](https://github.com/Viren070/AIOStreams/issues/1015)) ([d84553e](https://github.com/Viren070/AIOStreams/commit/d84553e29609873cb9bf45f1e3e3f5cd4a89bf73))
* **server:** return api error response for missing meta ([5d1ae75](https://github.com/Viren070/AIOStreams/commit/5d1ae75100d9dfecfae70f0d059d71a1dd1cf4c6))

## [2.30.3](https://github.com/Viren070/AIOStreams/compare/v2.30.2...v2.30.3) (2026-06-11)


### Features

* **deduplicator:** add tiebreakers configuration ([5832f46](https://github.com/Viren070/AIOStreams/commit/5832f467d0dc22de9204cdef4eeeec52f0bdf670))
* **poster/openposterdb:** support custom query parameters ([#994](https://github.com/Viren070/AIOStreams/issues/994)) ([4ee7fe8](https://github.com/Viren070/AIOStreams/commit/4ee7fe86ac045dc22a03cd707fe87e8a7901be8b))


### Bug Fixes

* prefer tvdb over trakt for season number ([ff1ae0c](https://github.com/Viren070/AIOStreams/commit/ff1ae0c892a8ad8aa5e0ce0e06ce0124dbf18a6c))
* **presets/mediafusion:** include additional parameters in cache key ([41597e1](https://github.com/Viren070/AIOStreams/commit/41597e1706aaae2f316292892846b775fe00f385)), closes [#1012](https://github.com/Viren070/AIOStreams/issues/1012)
* **presets/meteor:** parse usenet indexer correctly ([376a013](https://github.com/Viren070/AIOStreams/commit/376a0138033f2b6c65592d354917b31c74741b9c))

## [2.30.2](https://github.com/Viren070/AIOStreams/compare/v2.30.1...v2.30.2) (2026-05-25)


### Features

* remove fun options ([44463c3](https://github.com/Viren070/AIOStreams/commit/44463c360a7f05cadf3fd17b2d8a2e876c0bdd4f))


### Bug Fixes

* **analytics:** use ON CONFLICT in daily rollup upsert ([6ae4bea](https://github.com/Viren070/AIOStreams/commit/6ae4bead38383ffca5e0ee6bc6e6bc630acb9969))
* dont apply non imdb when episode is already absolute ([222d05a](https://github.com/Viren070/AIOStreams/commit/222d05ae73f458f5be1a3551c854f5ee39eda242))
* make RegexAccess/SelAccess cleanup safe to call before init ([#980](https://github.com/Viren070/AIOStreams/issues/980)) ([a63c34e](https://github.com/Viren070/AIOStreams/commit/a63c34efe01ee92325c3219d478882e0eaf943cf))
* **presets/mediafusion:** override cache key via wrapper APi ([ff8edcc](https://github.com/Viren070/AIOStreams/commit/ff8edcc894eed2c4b082c1afcd534e3d3f58332b))
* **presets/stremthru-torz:** bring back overriden stream parser ([#978](https://github.com/Viren070/AIOStreams/issues/978)) ([a210fac](https://github.com/Viren070/AIOStreams/commit/a210fac05b86963c70d078b6a4b31b83ca286151))
* **presets/torbox:** mark as deprecated ([4ea7aa5](https://github.com/Viren070/AIOStreams/commit/4ea7aa5e0a7798a6eb427d533933657ce9af8dd3))

## [2.30.1](https://github.com/Viren070/AIOStreams/compare/v2.30.0...v2.30.1) (2026-05-24)


### Bug Fixes

* **chilllink:** pass streams parameter to toFormatterContext ([#974](https://github.com/Viren070/AIOStreams/issues/974)) ([c661ee6](https://github.com/Viren070/AIOStreams/commit/c661ee6f9e3b4adadeac836db9f5e21a9b9383b3))
* **db:** use pg_advisory_xact_lock to prevent migration lock leak ([#976](https://github.com/Viren070/AIOStreams/issues/976)) ([f0eacdc](https://github.com/Viren070/AIOStreams/commit/f0eacdcbbb4c7e6a81442042e795434e72ee36f3)), closes [#975](https://github.com/Viren070/AIOStreams/issues/975)
* **frontend/dashboard:** fix import/export icons ([#972](https://github.com/Viren070/AIOStreams/issues/972)) ([7d3ec1d](https://github.com/Viren070/AIOStreams/commit/7d3ec1d8fa44031f357a196b454ab0830d4f6f49))
* nullify any input kind if allows null and value is empty string ([d98b2e7](https://github.com/Viren070/AIOStreams/commit/d98b2e7164e23f96614a3006eea8517d4ebacf37))
* pass min value through to KeyValueListField ([d98b2e7](https://github.com/Viren070/AIOStreams/commit/d98b2e7164e23f96614a3006eea8517d4ebacf37))
* **server:** add not found handler for api router ([f645677](https://github.com/Viren070/AIOStreams/commit/f645677b562b9cf18493512d454777663c4a9b1d))

## [2.30.0](https://github.com/Viren070/AIOStreams/compare/v2.29.6...v2.30.0) (2026-05-22)


### ⚠ BREAKING CHANGES

* remove deprecated service specific default/forced credential env vars
* remove deprecated addon specific host/proxy/protocol rewrite env vars
* remove deprecated proxy URL port/protocol/host rewrite env vars
* deprecate `ADDON_PASSWORD` in favour of using `AIOSTREAMS_AUTH` + `AIOSTREAMS_AUTH_REQUIRED` for both dashboard and config access control
* add [v2.30 migration guide](https://docs.aiostreams.viren070.me/migrations/v2.30/) for breaking changes
* **api/user:** switch to basic auth

### Features

* add `AIOSTREAMS_AUTH_PROXY` ([684ac80](https://github.com/Viren070/AIOStreams/commit/684ac8022b08472b13c2737ca63fab71309f4252))
* add `VC-1` encode ([832072b](https://github.com/Viren070/AIOStreams/commit/832072b9100fdf5ad97dc5b34dfb407aaf8dba8f)), closes [#960](https://github.com/Viren070/AIOStreams/issues/960)
* add admin dashboard with analytics, logs, system info, users, proxy, tasks, cache, and settings pages ([1a9892b](https://github.com/Viren070/AIOStreams/commit/1a9892bb42c8f990a93d5d79dfbf3ea862ab91ca))
* add transform API to settings store ([9be1928](https://github.com/Viren070/AIOStreams/commit/9be1928692d30b75e580856292d17fea8de6a43c))
* add user-specific addon statistics ([1a9892b](https://github.com/Viren070/AIOStreams/commit/1a9892bb42c8f990a93d5d79dfbf3ea862ab91ca))
* **api/user:** switch to basic auth ([1a9892b](https://github.com/Viren070/AIOStreams/commit/1a9892bb42c8f990a93d5d79dfbf3ea862ab91ca))
* **dashboard/settings:** add dropdown menu with import. export, reset, import from env actions ([7a67b93](https://github.com/Viren070/AIOStreams/commit/7a67b93657d03e499bf4870e86516794bcd00c8a))
* **dashboard:** add user details view to dashboard, format numbers ([a8bcd2b](https://github.com/Viren070/AIOStreams/commit/a8bcd2b8d4a35a6a215a5877c7b88db3c8a75c8e))
* deprecate `ADDON_PASSWORD` in favour of using `AIOSTREAMS_AUTH` + `AIOSTREAMS_AUTH_REQUIRED` for both dashboard and config access control ([1a9892b](https://github.com/Viren070/AIOStreams/commit/1a9892bb42c8f990a93d5d79dfbf3ea862ab91ca))
* **frontend:** add `right` to swipeDirections for toasts ([687a05c](https://github.com/Viren070/AIOStreams/commit/687a05ce51fec7c881132e3a85f8f876b3612d49))
* **frontend:** show dirty alert as bottom style toast on mobile ([180b8f9](https://github.com/Viren070/AIOStreams/commit/180b8f9952ce164fea75188eb93694d573b8b852))
* **frontend:** switch to tanstack router + rspack/rsbuild for improved performance ([1a9892b](https://github.com/Viren070/AIOStreams/commit/1a9892bb42c8f990a93d5d79dfbf3ea862ab91ca))
* remove deprecated addon specific host/proxy/protocol rewrite env vars ([1a9892b](https://github.com/Viren070/AIOStreams/commit/1a9892bb42c8f990a93d5d79dfbf3ea862ab91ca))
* remove deprecated proxy URL port/protocol/host rewrite env vars ([1a9892b](https://github.com/Viren070/AIOStreams/commit/1a9892bb42c8f990a93d5d79dfbf3ea862ab91ca))
* remove deprecated service specific default/forced credential env vars ([1a9892b](https://github.com/Viren070/AIOStreams/commit/1a9892bb42c8f990a93d5d79dfbf3ea862ab91ca))
* rewrite database layer with migrations. ([1a9892b](https://github.com/Viren070/AIOStreams/commit/1a9892bb42c8f990a93d5d79dfbf3ea862ab91ca))
* use cleaner, structured logging format, recommended to set `LOG_FORMAT=json`. ([1a9892b](https://github.com/Viren070/AIOStreams/commit/1a9892bb42c8f990a93d5d79dfbf3ea862ab91ca))


### Bug Fixes

* add * to character class for user agent map ([7273135](https://github.com/Viren070/AIOStreams/commit/7273135a4f984eb76f1b96b8bf7d7b43d3325035))
* correct key ([3188f9e](https://github.com/Viren070/AIOStreams/commit/3188f9e012e7c6a447cc1291da7482f8bb474511))
* detect string | array&lt;string&gt; as list kind ([c3d4604](https://github.com/Viren070/AIOStreams/commit/c3d4604148c67599f5487227a546c6ad2712577e))
* dont send access key in user api response ([173609b](https://github.com/Viren070/AIOStreams/commit/173609b75cb7750ac9c299c2644c8f2ed9df4736))
* **frontend:** add note to use env var on login page ([32a6556](https://github.com/Viren070/AIOStreams/commit/32a6556c7e637b27f03594baf6a3e2f824fd548f))
* **frontend:** fix layout shifting on dirty alert ([180b8f9](https://github.com/Viren070/AIOStreams/commit/180b8f9952ce164fea75188eb93694d573b8b852))
* **frontend:** ui issues ([9fc73b3](https://github.com/Viren070/AIOStreams/commit/9fc73b3856affa4fc314672a69264c8f93034dbf))
* handle non admin in routes ([6d129ef](https://github.com/Viren070/AIOStreams/commit/6d129ef92fd7dccac370cb1284183694a6b512e9))
* inject access key in right place ([153cdc5](https://github.com/Viren070/AIOStreams/commit/153cdc5ce9e0af390647056d82ab1ba994545a82))
* migrate accessToken to accessKey ([adfbcaa](https://github.com/Viren070/AIOStreams/commit/adfbcaabed1edfa4102d778c4648397cf2dad01f))
* only apply status defaults once ([87209fd](https://github.com/Viren070/AIOStreams/commit/87209fd6117cd3a121916d60895f8e37f2f7af7f))
* **presets/custom:** allow selecting none for pin position ([1a9892b](https://github.com/Viren070/AIOStreams/commit/1a9892bb42c8f990a93d5d79dfbf3ea862ab91ca))
* short circuit on unequal length ([88a5d08](https://github.com/Viren070/AIOStreams/commit/88a5d083e4c655e71190021d34c7c05320ecb44d))
* show error toast if non admin user attempts login to dashboard ([520dadd](https://github.com/Viren070/AIOStreams/commit/520dadd114cab16346f941ecd35a412afdd474ef))
* support literal \n in serviceCredentialsMap ([78e492e](https://github.com/Viren070/AIOStreams/commit/78e492e3a568c90b40ea5e8fcb7359818beed037))
* support multi addon password in migration ([7c937e8](https://github.com/Viren070/AIOStreams/commit/7c937e81afe1d5d1294749ae091fdef1ba731df2))
* unwrap union options before classifying ([6cd5ad7](https://github.com/Viren070/AIOStreams/commit/6cd5ad7022c44f675fa059dba3be37db8c0c14ac))
* use commaSeparated helper for prowlarr indexers env var and disabled stream types ([e75e82a](https://github.com/Viren070/AIOStreams/commit/e75e82aff8710d9a976ce323c8c8c05065679ed4))
* use task manager for initial runs too ([8c4680f](https://github.com/Viren070/AIOStreams/commit/8c4680f8a62ea79dbb5b6bea7d50379252a373f7))


### Documentation

* add [v2.30 migration guide](https://docs.aiostreams.viren070.me/migrations/v2.30/) for breaking changes ([1a9892b](https://github.com/Viren070/AIOStreams/commit/1a9892bb42c8f990a93d5d79dfbf3ea862ab91ca))


### Miscellaneous Chores

* **Dockerfile:** update frontend output location ([1a9892b](https://github.com/Viren070/AIOStreams/commit/1a9892bb42c8f990a93d5d79dfbf3ea862ab91ca))

## [2.29.6](https://github.com/Viren070/AIOStreams/compare/v2.29.5...v2.29.6) (2026-05-14)


### Features

* **sel:** add keyword() stream function ([#942](https://github.com/Viren070/AIOStreams/issues/942)) ([6e73c52](https://github.com/Viren070/AIOStreams/commit/6e73c5240107c43c87546a80a4cd794be689b828))


### Bug Fixes

* **builtins/torrentgalaxy:** use different domain by default ([#940](https://github.com/Viren070/AIOStreams/issues/940)) ([d243cbe](https://github.com/Viren070/AIOStreams/commit/d243cbe73d55457bf80319b7f865c7b97684e04c))
* **core/nab:** redact apikey query param in INFO/DEBUG logs ([#947](https://github.com/Viren070/AIOStreams/issues/947)) ([1c142de](https://github.com/Viren070/AIOStreams/commit/1c142de0ec3377321bf006506600af3669bf920e))
* load subsection sub-option defaults ([#944](https://github.com/Viren070/AIOStreams/issues/944)) ([9d0a2fb](https://github.com/Viren070/AIOStreams/commit/9d0a2fb61e1d0890004c2cb9a571e06552718d02))
* **presets/newznab:** set appropriate fallbacks for singleIp and showUnknown options ([9d0a2fb](https://github.com/Viren070/AIOStreams/commit/9d0a2fb61e1d0890004c2cb9a571e06552718d02))

## [2.29.5](https://github.com/Viren070/AIOStreams/compare/v2.29.4...v2.29.5) (2026-05-09)


### Bug Fixes

* **parser/regex:** fix false negatives with HDR ([1c17097](https://github.com/Viren070/AIOStreams/commit/1c17097c3dc8dad879c56a7e3364475433bd3475)), closes [#925](https://github.com/Viren070/AIOStreams/issues/925)

## [2.29.4](https://github.com/Viren070/AIOStreams/compare/v2.29.3...v2.29.4) (2026-05-07)


### Bug Fixes

* **precomputer:** persist ranked expression mutations across iterations ([07fc9de](https://github.com/Viren070/AIOStreams/commit/07fc9deb28ed49c063ddb50829d32e8d61299084))

## [2.29.3](https://github.com/Viren070/AIOStreams/compare/v2.29.2...v2.29.3) (2026-05-07)


### Bug Fixes

* **builtins/knaben:** remove restrictions on virusDetection field ([fb14a04](https://github.com/Viren070/AIOStreams/commit/fb14a04e050f49383b6e6a4693a84783ee3adaad))
* **frontend/modal:** prevent dismissal when an inner select/popover was open on touch ([11dd0ae](https://github.com/Viren070/AIOStreams/commit/11dd0ae987ffed7f464eaa47607d43ac2256b016))
* **frontend:** fix template update dismissal behaviour ([0ebbb02](https://github.com/Viren070/AIOStreams/commit/0ebbb02dd5fe0292d9d399dd223b9c390237a05c))
* **frontend:** layout issue with placeholder synced URL ([2f639e1](https://github.com/Viren070/AIOStreams/commit/2f639e11a612966ae7472ae0fc814c1f6cb4ae7f))
* **precomputer:** make rseMatched() see prior expression matches ([#933](https://github.com/Viren070/AIOStreams/issues/933)) ([412c09e](https://github.com/Viren070/AIOStreams/commit/412c09e84582d21a14aeada83eef15e1ff4b8e14)), closes [#932](https://github.com/Viren070/AIOStreams/issues/932)
* synced URL overrides not persisting after updates ([#931](https://github.com/Viren070/AIOStreams/issues/931)) ([d5ded1a](https://github.com/Viren070/AIOStreams/commit/d5ded1a68498335a4d2c3c7a31627e8fd3c2e0c3))

## [2.29.2](https://github.com/Viren070/AIOStreams/compare/v2.29.1...v2.29.2) (2026-05-03)


### Bug Fixes

* fix hashNzbUrl for newznab api t=get ([e659578](https://github.com/Viren070/AIOStreams/commit/e6595784ded71d3b5e23819e90f196aec63846ec))

## [2.29.1](https://github.com/Viren070/AIOStreams/compare/v2.29.0...v2.29.1) (2026-05-03)


### Bug Fixes

* append iso 3166-1 to lang code in certain cases ([7264ad7](https://github.com/Viren070/AIOStreams/commit/7264ad71626ae053a27fe8483317f448b33d218b))
* ensure stale merged catalog references are not kept ([d2bd1ac](https://github.com/Viren070/AIOStreams/commit/d2bd1acbc6c09eef2cfeb47b10f63ebf36bee5f7)), closes [#878](https://github.com/Viren070/AIOStreams/issues/878)
* **frontend:** remove unused code, add missing page controls ([baff369](https://github.com/Viren070/AIOStreams/commit/baff369e88421ce702f0e0c5481a7cff0b581fad))

## [2.29.0](https://github.com/Viren070/AIOStreams/compare/v2.28.0...v2.29.0) (2026-05-02)


### Features

* add branding section to parent/child merge strategies ([cfaefb3](https://github.com/Viren070/AIOStreams/commit/cfaefb37d326c0b82dec47b00fb812c8a9cdb0d0))
* add per field overrides to parent/child configs ([cfaefb3](https://github.com/Viren070/AIOStreams/commit/cfaefb37d326c0b82dec47b00fb812c8a9cdb0d0))
* add Portuguese (Brazil) to languages ([573cb23](https://github.com/Viren070/AIOStreams/commit/573cb233972de141b62fec4540954b884f61e68b)), closes [#906](https://github.com/Viren070/AIOStreams/issues/906)
* **frontend:** add command palette with search ([35eb545](https://github.com/Viren070/AIOStreams/commit/35eb545be538c60ad07f3d0631439a23033f4c11))
* **presets/nekoBt:** add option to leave auto title tags in filename ([b4538bc](https://github.com/Viren070/AIOStreams/commit/b4538bc073bdb709002001ec16e6a96b5d387994))


### Bug Fixes

* **frontend:** add missing IDs  to builtin-settings page for search bar ([69536e5](https://github.com/Viren070/AIOStreams/commit/69536e57078ba8a7cfe56be6c19dcde7022ce3ba))
* **frontend:** update mode toggle quick action text ([44f9821](https://github.com/Viren070/AIOStreams/commit/44f9821ad3204dca35b7ff581370ffcb88e0f490))
* **media-info:** use title field to narrow down regional variants ([2fef9d3](https://github.com/Viren070/AIOStreams/commit/2fef9d3e20f969ea13a131fbe5df7cf4ff2c7971))
* merge parent config before validation on save/create/catalog refresh ([c8b9f1c](https://github.com/Viren070/AIOStreams/commit/c8b9f1cb796e8abfb0f0616700e93fde19b6c659)), closes [#908](https://github.com/Viren070/AIOStreams/issues/908)
* **presets/mediafusion:** update config ([9a571fe](https://github.com/Viren070/AIOStreams/commit/9a571fe15ac61216744655fc462ace96ca71fb8a))
* **presets/nekoBt:** fix lang tag parsing and handle missing dash ([3a72a24](https://github.com/Viren070/AIOStreams/commit/3a72a248fd91b5d3cf8b7fe28c6c8bc18a9269f8))
* **presets/yastream:** fix yastream catalog id for movie ([#912](https://github.com/Viren070/AIOStreams/issues/912)) ([fb3acf6](https://github.com/Viren070/AIOStreams/commit/fb3acf626dffe2973724b335080695d4269433e2))
* remove notes field from custom source ext manifest ([d598c98](https://github.com/Viren070/AIOStreams/commit/d598c984fd1e641b0db4c171e9c957f1676c47cd))

## [2.28.0](https://github.com/Viren070/AIOStreams/compare/v2.27.3...v2.28.0) (2026-04-27)


### Features

* add `REMOVED_ADDONS` to hide addons from marketplace ([1993e01](https://github.com/Viren070/AIOStreams/commit/1993e0122fc61cb2a5a7417b55033b1d6a3d3472)), closes [#611](https://github.com/Viren070/AIOStreams/issues/611)
* add parent/child config linking ([2cadd66](https://github.com/Viren070/AIOStreams/commit/2cadd66795bfe492fd7ade8461339dba67a6c7df))
* add subtitle filter and sort settings ([4c450ab](https://github.com/Viren070/AIOStreams/commit/4c450ab6c0101025279f7a47ef9fb11bf2dbb28d)), closes [#332](https://github.com/Viren070/AIOStreams/issues/332)
* add unified DEFAULT_SERVICE_CREDENTIALS and FORCED_SERVICE_CREDENTIALS env vars, deprecating service specific env vars ([6878fed](https://github.com/Viren070/AIOStreams/commit/6878fed2cd1aae98b909aae69d1bfadef33215f6))
* allow overiding built-in formats, seeing code from UI ([67d631f](https://github.com/Viren070/AIOStreams/commit/67d631f63e2da02537086fce0fe8df6dc824a21a))
* **frontend:** allow saving formatters in config ([67d631f](https://github.com/Viren070/AIOStreams/commit/67d631f63e2da02537086fce0fe8df6dc824a21a))
* **presets/nekoBt:** add search mode setting ([16a9a94](https://github.com/Viren070/AIOStreams/commit/16a9a94b289ca1fdcf499525a1af261f061ef152))
* **presets/stremthru:** parse audio and subtitle languages ([#898](https://github.com/Viren070/AIOStreams/issues/898)) ([65a8a60](https://github.com/Viren070/AIOStreams/commit/65a8a60b04eae272686f8c5c4a9ce0bc60969cfd))
* **presets/torrentio:** support URL list for env var ([c7bc486](https://github.com/Viren070/AIOStreams/commit/c7bc4863aaa7c68545b0a17e5ec435b30bcdf622)), closes [#892](https://github.com/Viren070/AIOStreams/issues/892)
* **presets:** add yastream marketplace preset ([#896](https://github.com/Viren070/AIOStreams/issues/896)) ([dfae452](https://github.com/Viren070/AIOStreams/commit/dfae4523d92e98fb41401325d5c6777edfd73b4c))


### Bug Fixes

* apply non-imdb episode check to relative absolute episode ([6f39d65](https://github.com/Viren070/AIOStreams/commit/6f39d65c122cf25637e42f97d1416f260ff39b9c))
* **builtins/dataset:** trigger sync if local data is stale ([9999eb9](https://github.com/Viren070/AIOStreams/commit/9999eb99f957baca08f1ab2b7fc95ec8787632c8))
* **builtins/torrent-galaxy:** use string instead of url for `t` field. ([2f0b265](https://github.com/Viren070/AIOStreams/commit/2f0b265a55642f01fd81117b9abb470245097ebe))
* **config:** ignore non-enabled services in merge ([ae8e4b4](https://github.com/Viren070/AIOStreams/commit/ae8e4b4d4b7ab2f1d4176441c830b124ad7c5df7))
* **core/formatter:** use grapheme segmentation in truncate to avoid splitting emoji ([274eb41](https://github.com/Viren070/AIOStreams/commit/274eb41faf8adb977ee432bef7d085310caa3760))
* **debrid/torbox:** mark direct unpack state as downloaded ([6e02fa2](https://github.com/Viren070/AIOStreams/commit/6e02fa2d1b1f9edf6d5946800679bafce13336df)), closes [#903](https://github.com/Viren070/AIOStreams/issues/903)
* **debrid:** log full error for torbox when it cannot be parsed and fix rate limit check being too loose ([61183c9](https://github.com/Viren070/AIOStreams/commit/61183c99fabcc5e6994ad21809c9e7453a220691))
* don't use merged user data to frontend ([ae8e4b4](https://github.com/Viren070/AIOStreams/commit/ae8e4b4d4b7ab2f1d4176441c830b124ad7c5df7))
* **frontend:** remove beta tag from seanime ([2c6da1a](https://github.com/Viren070/AIOStreams/commit/2c6da1a9d30cedea5c6f749fb8745e23e99fe4b7))
* **frontend:** update seanime modal ([0e5f246](https://github.com/Viren070/AIOStreams/commit/0e5f246f51e13ddc0a1e3ab08cd5aa7dbf02d655))
* **presets/mediafusion:** set max_streams to 100 ([9f3cda5](https://github.com/Viren070/AIOStreams/commit/9f3cda5c3f3d15c4af23df2d79c92151dcda158c))

## [2.27.3](https://github.com/Viren070/AIOStreams/compare/v2.27.2...v2.27.3) (2026-04-22)


### Features

* add configurator for stremio custom source seanime extension ([27ab582](https://github.com/Viren070/AIOStreams/commit/27ab582746e4b9c59a8a91f5538eafe48e0a6834))
* **presets:** add Baguettio ([#869](https://github.com/Viren070/AIOStreams/issues/869)) ([c440502](https://github.com/Viren070/AIOStreams/commit/c4405024ad830c69fbe036a1e3203355712b7afa))
* **presets:** add Flix-Streams ([#845](https://github.com/Viren070/AIOStreams/issues/845)) ([4496934](https://github.com/Viren070/AIOStreams/commit/4496934167c4295bb5591ce200fe3a21e7445f10))


### Bug Fixes

* **builtins/library:** attach serviceItemId in skip processing path ([a58d0aa](https://github.com/Viren070/AIOStreams/commit/a58d0aa37527910a9a0dcfd2c29288deab8d1bb9))
* consistently fallback to true for showOnFilter for digital release filter ([49ba1e2](https://github.com/Viren070/AIOStreams/commit/49ba1e2db021a456b8db89f121c06c278682a01a))
* **seanime-extensions:** use consistent requiresConfig value ([d9d100c](https://github.com/Viren070/AIOStreams/commit/d9d100c2a3aca75697eda4652b9f9783fbdf0127))

## [2.27.2](https://github.com/Viren070/AIOStreams/compare/v2.27.1...v2.27.2) (2026-04-18)


### Features

* add seanime routes and redesign save & install menu ([7d5150e](https://github.com/Viren070/AIOStreams/commit/7d5150e197044406cf47d30c6bb9372372ebfe17))
* **frontend:** add unofficial app cards and disable seanime card if search api disabled ([9dd1ccf](https://github.com/Viren070/AIOStreams/commit/9dd1ccf24f0bb6f9c537ddfa72f600524c12bd2c))
* **seanime-extension:** add files and update scripts, configs, and dockerfiles ([74395c8](https://github.com/Viren070/AIOStreams/commit/74395c85e7da2e30df100c2c2377bd23931e35fa))


### Bug Fixes

* **builtins/library:** apply service proxying to catalog streams ([5892a6b](https://github.com/Viren070/AIOStreams/commit/5892a6be5f6b389fbac8d529dd0f9628d528fb68))
* **frontend/clipboard:** improve clipboard handling ([ce429bb](https://github.com/Viren070/AIOStreams/commit/ce429bb300b58cc3612dcd461df5f3180c6c2460))
* **presets/meteor:** parse usenet stream type ([d4f75e8](https://github.com/Viren070/AIOStreams/commit/d4f75e8c415ea1637f09f24fc1e9099da0e5d327))

## [2.27.1](https://github.com/Viren070/AIOStreams/compare/v2.27.0...v2.27.1) (2026-04-16)


### Bug Fixes

* account for release year being same as year in title ([2e6478b](https://github.com/Viren070/AIOStreams/commit/2e6478b137100f1ee4c6a7b86ff88d6371de1ad4))
* add square brackets to separator pattern ([0626ba2](https://github.com/Viren070/AIOStreams/commit/0626ba2e9c16708a55e409db7f330f802587cd7c))
* **core:** loosen IP validator to string ([d6ef2db](https://github.com/Viren070/AIOStreams/commit/d6ef2db5da5ba9b46eed251525fe810bf3695057))
* **parser/streams:** update service parser ([105714b](https://github.com/Viren070/AIOStreams/commit/105714bce9bf478737e74218e806f1f090fbc6ca))
* **presets/meteor:** add custom parser for library parsing and custom language / subtitle parsing ([a50391d](https://github.com/Viren070/AIOStreams/commit/a50391d3638bc8cbb9700d6877c41c955dfe6db2))
* **presets/meteor:** add usenet and your media options, update types and resources ([a50391d](https://github.com/Viren070/AIOStreams/commit/a50391d3638bc8cbb9700d6877c41c955dfe6db2))
* **presets/meteor:** hardcode logo URL ([a50391d](https://github.com/Viren070/AIOStreams/commit/a50391d3638bc8cbb9700d6877c41c955dfe6db2))
* **transformers/api:** include statistics in response ([510ac9d](https://github.com/Viren070/AIOStreams/commit/510ac9dd8e89e786c5b8464e3cc068165d980baf))

## [2.27.0](https://github.com/Viren070/AIOStreams/compare/v2.26.0...v2.27.0) (2026-04-06)


### Features

* add option to show filter stats on 0 streams ([874fa11](https://github.com/Viren070/AIOStreams/commit/874fa116bae3e1a0e1690b58a50835b9bc8ef942))
* add option to show info stream when digital release filter triggers ([874fa11](https://github.com/Viren070/AIOStreams/commit/874fa116bae3e1a0e1690b58a50835b9bc8ef942)), closes [#817](https://github.com/Viren070/AIOStreams/issues/817)
* allow disabling stream types ([#593](https://github.com/Viren070/AIOStreams/issues/593)) ([c54e4c0](https://github.com/Viren070/AIOStreams/commit/c54e4c0f2814095a3be1946be1249d99907c1d2e))
* allow inline reordering of synced URL expression filters ([#852](https://github.com/Viren070/AIOStreams/issues/852)) ([8adf2ef](https://github.com/Viren070/AIOStreams/commit/8adf2ef4a67fa5787e1e8e07ffdc23c6d2a27998))
* **core/formatter:** sort visual tags, audio tags, and audio channels by user pref ([#722](https://github.com/Viren070/AIOStreams/issues/722)) ([9ed93da](https://github.com/Viren070/AIOStreams/commit/9ed93da92ef239c30d632596d9e841f61e9ec54a))
* **media-info:** extract `hasChapters` and expose as formatter field. ([338fc29](https://github.com/Viren070/AIOStreams/commit/338fc29614fcc14022fe7d05ef21df0dab94ce3d))
* **poster:** add openposterdb as poster service ([#821](https://github.com/Viren070/AIOStreams/issues/821)) ([bdd65a3](https://github.com/Viren070/AIOStreams/commit/bdd65a3f6858dc2ff4857a4110cf35ab15c5d122))
* **presets:** add HdHub preset ([#856](https://github.com/Viren070/AIOStreams/issues/856)) ([408ca22](https://github.com/Viren070/AIOStreams/commit/408ca223833a71cfb6cabc5ea3c608f121d8f39a))
* **sel:** add multiEpisode filter function ([#798](https://github.com/Viren070/AIOStreams/issues/798)) ([e297ca9](https://github.com/Viren070/AIOStreams/commit/e297ca921fbc2e03edf1dc0644ce350f88795451))


### Bug Fixes

* **db/postgres:** handle pool error events and enable keepAlive ([ae5db0a](https://github.com/Viren070/AIOStreams/commit/ae5db0a556694976ff33273535fc944fdb9be577))
* extract hash from magnet URL in `url` field ([fe8fb3a](https://github.com/Viren070/AIOStreams/commit/fe8fb3acba3cb3c19d94fd518c08de62819ff9e4))
* **frontend/TemplateOption:** ensure modal is always rendered for subsection and create SubsectionTrigger component ([4975224](https://github.com/Viren070/AIOStreams/commit/4975224edc5eb0a38932ab50a58934189ddfd0d6))
* **frontend/templates:** handle stremio NNTP server input and improve service handling ([#568](https://github.com/Viren070/AIOStreams/issues/568)) ([9f07fe3](https://github.com/Viren070/AIOStreams/commit/9f07fe319e9fd2df2bb1ff2a13902d0bda9d88d0))
* **frontend:** only drag on handle for addon reorder modal ([e2415e4](https://github.com/Viren070/AIOStreams/commit/e2415e494cbce6803146c96b78dd4c1a06623c46))
* **frontend:** order categories by order of appearance in list ([fa848b4](https://github.com/Viren070/AIOStreams/commit/fa848b4be08870c0e02bdd438bcddf5690869b3a))
* **frontend:** use ref for userData in catalog fetch ([3e2a775](https://github.com/Viren070/AIOStreams/commit/3e2a775f3dcba3dd3e06427da74d55c8049398aa))
* match ranked regexes against `folderName` too ([#846](https://github.com/Viren070/AIOStreams/issues/846)) ([3aa25e8](https://github.com/Viren070/AIOStreams/commit/3aa25e8ce4a82a797b91dbc18a6ecad061aaec6a))
* **media-info:** prefer width when determining resolution ([d43aef6](https://github.com/Viren070/AIOStreams/commit/d43aef694e1589149549c4f4db8a15c530d97107))
* **posters/top-posters:** update domain, add user agent for validation request, and update UI text ([#868](https://github.com/Viren070/AIOStreams/issues/868)) ([77c0b4c](https://github.com/Viren070/AIOStreams/commit/77c0b4c536f3f6e4262156fec0350408504efc9a)), closes [#768](https://github.com/Viren070/AIOStreams/issues/768)
* **presets:** remove duplicate hdhub preset ([b54f130](https://github.com/Viren070/AIOStreams/commit/b54f130cc08b46c32097faa3b7e238531449ef3a))

## [2.26.0](https://github.com/Viren070/AIOStreams/compare/v2.25.4...v2.26.0) (2026-03-25)


### Features

* add `subsectionIntent` for TemplateOption ([7d29942](https://github.com/Viren070/AIOStreams/commit/7d29942f4b93dbd2af641bf51eedcb898cd4b637))
* **core/formatter:** add subtitle fields ([03df4ba](https://github.com/Viren070/AIOStreams/commit/03df4ba03ec2e1a192d0865bc299685641c1c3a9))
* **core/formatters:** support variable resolution in replace() first argument ([#793](https://github.com/Viren070/AIOStreams/issues/793)) ([0de87f1](https://github.com/Viren070/AIOStreams/commit/0de87f13f42f959cf41665a3406f8fab9707758c))
* **frontend:** redesign my addons card, allowing batch editing, deleting, toggling, categorisation, and searching ([4652ef1](https://github.com/Viren070/AIOStreams/commit/4652ef1314ed1a426dfa24887e298ad29741f2ea)), closes [#816](https://github.com/Viren070/AIOStreams/issues/816) [#659](https://github.com/Viren070/AIOStreams/issues/659) [#570](https://github.com/Viren070/AIOStreams/issues/570)
* parse media info from stremthru ([03df4ba](https://github.com/Viren070/AIOStreams/commit/03df4ba03ec2e1a192d0865bc299685641c1c3a9)), closes [#235](https://github.com/Viren070/AIOStreams/issues/235)
* **sel:** add `subtitle()` function and `subtitle` `perGroup()` attributem, ([03df4ba](https://github.com/Viren070/AIOStreams/commit/03df4ba03ec2e1a192d0865bc299685641c1c3a9))
* **TemplateOption:** add `pill` subsectionIntent and `buttonIntent` field ([59c6954](https://github.com/Viren070/AIOStreams/commit/59c69548b9c45cdd0eff8e8c728a3e0c6424803e))


### Bug Fixes

* always fetch metadata ([11f5cd4](https://github.com/Viren070/AIOStreams/commit/11f5cd4ef8769506369652c6e49b117514a337cb))
* **builtins/library:** pass item ID for stream results ([bc1fbaa](https://github.com/Viren070/AIOStreams/commit/bc1fbaa2a883a9d2bfdf5390c75be645d331a282))
* expand year range for yearWithinTitle ([da36c00](https://github.com/Viren070/AIOStreams/commit/da36c00af1ced383b987203584ea47ecd7cb1429))
* **frontend/manifest-diff:** group idPrefixes changes, filter out order changes, and dont show modal on no effective changes ([29e4006](https://github.com/Viren070/AIOStreams/commit/29e40066c26da0ca212458cf02fab71a6e3de4fa))
* give externalUrl field priority in type ([33d73bd](https://github.com/Viren070/AIOStreams/commit/33d73bdff53d45a9c47b307247b4543d4c336dd7))
* if no year present after removing title year, treat as undefined ([a57c2c1](https://github.com/Viren070/AIOStreams/commit/a57c2c17867d42df55e9e9172f84589d36de7c47))
* **metadata/trakt:** set version header to 2 and add user agent ([1eeb034](https://github.com/Viren070/AIOStreams/commit/1eeb034402525070b766fa4b3c2f211e8de3b415)), closes [#837](https://github.com/Viren070/AIOStreams/issues/837)
* **presets/dmmCast:** update stream parser ([31b8832](https://github.com/Viren070/AIOStreams/commit/31b88323f690b7bd5c75a474f3857e9003910d52))
* **presets/meteor:** include source, seeders, and audiolang in format config ([e818475](https://github.com/Viren070/AIOStreams/commit/e81847536d50d522531194ca04f3d7ae983e0037))
* **presets/streamnzb:** make everything cached, show availability via message ([#828](https://github.com/Viren070/AIOStreams/issues/828)) ([830e915](https://github.com/Viren070/AIOStreams/commit/830e9152a3d166ed03256913a41c82b85205a797))
* round bytes when extracting from string ([e361341](https://github.com/Viren070/AIOStreams/commit/e361341c6efc78d4f92bb6f7be682451cac640a2))
* **server:** resolve synced URLs on search API route ([85adf28](https://github.com/Viren070/AIOStreams/commit/85adf2875c9a410c457869065d2bf60daa0ddf37)), closes [#836](https://github.com/Viren070/AIOStreams/issues/836)
* trigger pre-fetch to ensure synced patterns are always present ([190a895](https://github.com/Viren070/AIOStreams/commit/190a8954ad0d13788f444a347d4b16aeda74a8fa))
* **usenet-stream-base:** automatically select correct file when no fileIndex provided for library item ([f6cdc0b](https://github.com/Viren070/AIOStreams/commit/f6cdc0b8e31a759818151f53badb1a7aeccf645b))
* **usenet-stream-base:** make categories dynamic and include category in ID to ensure correct path is chosen ([7e4e4fc](https://github.com/Viren070/AIOStreams/commit/7e4e4fc2f7fef55b611449eda5484736d6a4ff56))
* validate all patterns ([68e5e2f](https://github.com/Viren070/AIOStreams/commit/68e5e2fd5fe1d521dd9020efb0d86c4ffe59117a))

## [2.25.4](https://github.com/Viren070/AIOStreams/compare/v2.25.3...v2.25.4) (2026-03-12)


### Bug Fixes

* **builtins/nab:** determine private flag from type property ([#803](https://github.com/Viren070/AIOStreams/issues/803)) ([94660bc](https://github.com/Viren070/AIOStreams/commit/94660bcd8c10d853b4563553454294f33019ba20))
* **presets/meteor:** update logo URL ([#812](https://github.com/Viren070/AIOStreams/issues/812)) ([47b104c](https://github.com/Viren070/AIOStreams/commit/47b104c4b5dfa990c9da3b1745fec76e6fb7601a))
* **presets/meteor:** use urlSafe base64 ([#809](https://github.com/Viren070/AIOStreams/issues/809)) ([89bb403](https://github.com/Viren070/AIOStreams/commit/89bb40328da787685b0408ffc8b2dd7f43b991f3))

## [2.25.3](https://github.com/Viren070/AIOStreams/compare/v2.25.2...v2.25.3) (2026-03-08)


### Bug Fixes

* **frontend:** fix Danger Zone buttons overflowing card on narrow screens ([#795](https://github.com/Viren070/AIOStreams/issues/795)) ([d41034b](https://github.com/Viren070/AIOStreams/commit/d41034b2df364871914f764af9f6beb14257bc67))

## [2.25.2](https://github.com/Viren070/AIOStreams/compare/v2.25.1...v2.25.2) (2026-03-08)


### Features

* change password + confirm password ([#789](https://github.com/Viren070/AIOStreams/issues/789)) ([c18d9b4](https://github.com/Viren070/AIOStreams/commit/c18d9b42fa021a07d7f2acd28fd081442c76c652))
* **frontend:** add diff viewer for manifest changes and increase width of diff viewers ([9124df5](https://github.com/Viren070/AIOStreams/commit/9124df5aeabb4a19a0ed4855d5db150170b74008))
* **frontend:** provide high level summary of manifest changes ([608245a](https://github.com/Viren070/AIOStreams/commit/608245a3566377d73fdbb19ebf3275585542cd99))
* **frontend:** support auto expand accordion in menu tabs ([1af1ac7](https://github.com/Viren070/AIOStreams/commit/1af1ac706b74ca08be8405fce3c267c88ae7cbb8))
* **frontend:** use tabs in addons menu ([b7e5a70](https://github.com/Viren070/AIOStreams/commit/b7e5a709db5cd410c47302c8df4fb87a5e3be844))


### Bug Fixes

* **anime-database:** allow other types with explicit season info to be included when mapping season ([ac0c939](https://github.com/Viren070/AIOStreams/commit/ac0c9397b8dd1e0a2fc1b76486861b74a2dbce71))
* **builtins/nab:** merge string torznab:attr instead of overwriting them ([#792](https://github.com/Viren070/AIOStreams/issues/792)) ([59163a0](https://github.com/Viren070/AIOStreams/commit/59163a09b6707c03e753c0db256e8cc10a14bd94))
* **frontend:** auto expand services accordion ([4209cbe](https://github.com/Viren070/AIOStreams/commit/4209cbef885b01bcf4c558c538b367925f4b0460))
* **frontend:** make dont show again permanent ([bbcf404](https://github.com/Viren070/AIOStreams/commit/bbcf404ac49961919fd18d21b5f8f7e9574802f2))
* **frontend:** prevent dead scroll space in menu tabs ([ae232b1](https://github.com/Viren070/AIOStreams/commit/ae232b10c5598096c08bdff56128ab9845fbbf36))
* **frontend:** update quick links ([c675768](https://github.com/Viren070/AIOStreams/commit/c675768c084d904d86ebe81eb7ad70f16483d02c))


### Performance Improvements

* **filterer:** test regex directly for exclude/required/include ([b311a21](https://github.com/Viren070/AIOStreams/commit/b311a2109ee9adc53dabb5a084efcaec65bbe648))

## [2.25.1](https://github.com/Viren070/AIOStreams/compare/v2.25.0...v2.25.1) (2026-03-06)


### Features

* add timing statistic streams ([ed88f6a](https://github.com/Viren070/AIOStreams/commit/ed88f6a01792fa0e9a449d731a8a6f455b945917))
* **core/formatters:** add `date` field ([2bc9db9](https://github.com/Viren070/AIOStreams/commit/2bc9db9df7fd5da30afcdb6ee64d4023a8bcce25))
* **core/formatters:** add `subbed` and `dubbed` attributes ([3792f29](https://github.com/Viren070/AIOStreams/commit/3792f29bd12b1c5059db978254411ca491c73bef))
* **frontend:** redesign sorting menu ([0737ec5](https://github.com/Viren070/AIOStreams/commit/0737ec5602ecb5d8b11c1d5b1d58e12a9ccf6925))
* **frontend:** redesign whats new section ([cbb29ac](https://github.com/Viren070/AIOStreams/commit/cbb29acf9d1ae592130b03efb238ad08c8457bf2))
* **templates:** add changelog + update notifications ([21561d5](https://github.com/Viren070/AIOStreams/commit/21561d5631cb10939d5f8b7561b88816807be79e))


### Bug Fixes

* allow socks5h protocol proxy urls ([#786](https://github.com/Viren070/AIOStreams/issues/786)) ([1fd08fa](https://github.com/Viren070/AIOStreams/commit/1fd08faab0f767c984e347a52c13165a8818e3f0))
* **builtins/eztv:** do not fail with missing torrents prop ([#788](https://github.com/Viren070/AIOStreams/issues/788)) ([c44cc25](https://github.com/Viren070/AIOStreams/commit/c44cc25c6368f77f4943448b90350fa621d68ed9))
* **debrid:** adjust file selection scoring algorithm ([6de94af](https://github.com/Viren070/AIOStreams/commit/6de94aff10177e34f4f8cadacd029967b5a36912))
* **debrid:** use specified file index in playback info ([34684d2](https://github.com/Viren070/AIOStreams/commit/34684d28b8af664874b5ae946acfdf01592e2d24))
* filter required stream expressions for enabled before applying ([e868b0b](https://github.com/Viren070/AIOStreams/commit/e868b0b34692d17860890f3dc7c35466895c06f1))
* **frontend/templates:** try and fix tapping out of select closing modal ([300a248](https://github.com/Viren070/AIOStreams/commit/300a248238e0c64cc5e89e33af344a668b8def07))
* **frontend:** add skeleton during loading state for featured templates ([5535951](https://github.com/Viren070/AIOStreams/commit/55359517dd1f15f54206988e80007a606c813186))
* **frontend:** fix scrollbar on navbar ([c03c05c](https://github.com/Viren070/AIOStreams/commit/c03c05ce7aba59343d04c0f8babb0848b5a42cf2))
* **frontend:** update wiki links to point to new docs site ([6867535](https://github.com/Viren070/AIOStreams/commit/6867535f3ce7f60b90dc26b9b1a75427f5e898c6))
* handle services option during preset generation with service wrap ([acbf274](https://github.com/Viren070/AIOStreams/commit/acbf274b520eb0196f689fcfed4452ae99c439b7))
* improve infohash extraction ([cdae32d](https://github.com/Viren070/AIOStreams/commit/cdae32dfa9a4e6a8596e7b892320a4a29079ec8c))
* load templates recursively ([452d6e8](https://github.com/Viren070/AIOStreams/commit/452d6e813780126995d71c96f3bbe41c5f1b156e))
* **metadata/imdb:** adjust schema ([cdff10a](https://github.com/Viren070/AIOStreams/commit/cdff10a54a79fde18295de14f18e0e6a795507a9))
* **metadata:** only apply tmdb episode offset in certain cases ([2f34050](https://github.com/Viren070/AIOStreams/commit/2f34050cb542d4b0967096718f404c464b26cf03))
* **presets/meteor:** add torrent service when no services ([5f38339](https://github.com/Viren070/AIOStreams/commit/5f38339ecafddc7c38ad4a39abdc2a2f4c17f3d9))
* **presets/meteor:** include separate P2P addon for `includeP2P` ([578376c](https://github.com/Viren070/AIOStreams/commit/578376cd99d1bc8bba345bad9666cf3c6586c566))
* **presets/streamnzb:** add hook to report filtered streams back to streamnzb ([#771](https://github.com/Viren070/AIOStreams/issues/771)) ([3d1325f](https://github.com/Viren070/AIOStreams/commit/3d1325fafbeff2dadcf656465db75754de7e30a5))
* remove selected services during service wrap ([efe0f60](https://github.com/Viren070/AIOStreams/commit/efe0f605d332c428e083d4297662b1281760d31c))
* **serviceWrap:** consider wrapped results as confirmed ([d92e482](https://github.com/Viren070/AIOStreams/commit/d92e4826391014a3594a572cd0608593221a0888))
* **serviceWrap:** use fileIdx field when missing season/episode ([34684d2](https://github.com/Viren070/AIOStreams/commit/34684d28b8af664874b5ae946acfdf01592e2d24))
* **stremthru:** round total size of files in magnet list ([bd376c5](https://github.com/Viren070/AIOStreams/commit/bd376c5dae03e411b208e20fad109ea1145e1d4b))
* use dynamic lock ttls / timeouts ([b8fe887](https://github.com/Viren070/AIOStreams/commit/b8fe8873efd1e5743e5fa80348a8665b17b1e6fb))


### Performance Improvements

* optimise processing of torrents/nzbs ([6de94af](https://github.com/Viren070/AIOStreams/commit/6de94aff10177e34f4f8cadacd029967b5a36912))

## [2.25.0](https://github.com/Viren070/AIOStreams/compare/v2.24.5...v2.25.0) (2026-03-03)


### Features

* add customisable nzb failover position ([3cc2b88](https://github.com/Viren070/AIOStreams/commit/3cc2b880a9e84d9055302cac435d9a15b5d17585))
* add env var for max failover nzbs ([77981c3](https://github.com/Viren070/AIOStreams/commit/77981c3a965b55eb8a29e36dff877e7c21e6668f))
* add nzb failover ([03da152](https://github.com/Viren070/AIOStreams/commit/03da15278f854445401030bd208a358f21d172ec)), closes [#578](https://github.com/Viren070/AIOStreams/issues/578)
* add per service configurable max wait time and poll interval ([77981c3](https://github.com/Viren070/AIOStreams/commit/77981c3a965b55eb8a29e36dff877e7c21e6668f))
* add preload streams with SEL selector ([b0687b7](https://github.com/Viren070/AIOStreams/commit/b0687b79f2a0ee729fad9fcbb47490ccb290880e))
* add single stream setting to prelaod ([77981c3](https://github.com/Viren070/AIOStreams/commit/77981c3a965b55eb8a29e36dff877e7c21e6668f))
* allow precaching more than 1 stream ([b0687b7](https://github.com/Viren070/AIOStreams/commit/b0687b79f2a0ee729fad9fcbb47490ccb290880e))
* **builtins/knaben:** add `BUILTIN_KNABEN_DOWNLOAD_TORRENTS` to disable torrent downloads from knaben ([510289b](https://github.com/Viren070/AIOStreams/commit/510289be87b3cbbaaf9dc903fc67fcca37f1c616))
* cache debrid errors ([03da152](https://github.com/Viren070/AIOStreams/commit/03da15278f854445401030bd208a358f21d172ec))
* **core/formatters:** Allow multiple remove modifier parameters ([#745](https://github.com/Viren070/AIOStreams/issues/745)) ([c3609b9](https://github.com/Viren070/AIOStreams/commit/c3609b93661a7837518e204992bc4913765cc994))
* **frontend:** redesign services and miscellaneous menu ([ead41f0](https://github.com/Viren070/AIOStreams/commit/ead41f04ec012c2d1ba9a351442dbe55c299c769))
* **sel:** add perGroup function ([aa3e221](https://github.com/Viren070/AIOStreams/commit/aa3e221dfb2e97ce182b0186dbe345aac97e0a56))


### Bug Fixes

* allow undefined value for builtin when checking to reconfigure service ([301ebc5](https://github.com/Viren070/AIOStreams/commit/301ebc5ec42ade43721d7ae389b2f99ef0ad366c))
* **builtins/knaben:** allow null lastSeen ([ccd5507](https://github.com/Viren070/AIOStreams/commit/ccd5507b4157b04e09215f4b9e8d06dcee64df3a))
* **frontend/templates:** ensure sub-options are filtered for visibility ([f4fe357](https://github.com/Viren070/AIOStreams/commit/f4fe3570651a1193e1b05b901b0c06558927e457))
* **frontend/templates:** expand featured template when clicked ([46ac577](https://github.com/Viren070/AIOStreams/commit/46ac5771e92df7eca87d1ff87517ca53ba8c2136))
* **frontend:** add missing service logos ([572a29c](https://github.com/Viren070/AIOStreams/commit/572a29c24142a3210326b6224806bd1ad45ea871))
* **frontend:** adjust wizard layouts ([cc3786d](https://github.com/Viren070/AIOStreams/commit/cc3786d07e46fbf5e3eff3e229220d99fd9b9ec1))
* **frontend:** cast subOptions to Option[] in getVisibleOptions ([1a92201](https://github.com/Viren070/AIOStreams/commit/1a92201f3a1234f42d94fca0db88eceacf9e0342))
* **frontend:** fix various react errors ([47bf95d](https://github.com/Viren070/AIOStreams/commit/47bf95da07e819d9d0765cec238a513218952b34))
* **frontend:** show text on simple mode for option-less menus consistently ([747a2f2](https://github.com/Viren070/AIOStreams/commit/747a2f2de37b69f6c0d5eb067fa71cbafb69cde7))
* **frontend:** update mode type ([3d0dcb5](https://github.com/Viren070/AIOStreams/commit/3d0dcb58833372fb9cbfd3a70d5cfe2989affb22))
* **frontend:** use consistent drag handle ([1f41a93](https://github.com/Viren070/AIOStreams/commit/1f41a93b9824bd1c63f7cac4e12a629ea6ccef88))
* **presets/custom:** replace forceToTop with pinPosition ([c7a163e](https://github.com/Viren070/AIOStreams/commit/c7a163e6ff7ab14df4e2158dd6fdf7a3c110a23a))
* **presets/torrentio:** add media types option ([a616ca0](https://github.com/Viren070/AIOStreams/commit/a616ca0fe38e3bf61e1ebfb582412a8036faa5af))
* refresh library on failure during failover ([83ea8f1](https://github.com/Viren070/AIOStreams/commit/83ea8f1bfbd9464b19b1aa5cd821d7ad4aa5a9e8))
* remove length requirement for name and description fields ([4d31e77](https://github.com/Viren070/AIOStreams/commit/4d31e77ccb22d1f65e3c2fdc9717789a4a1bb8cc))
* throw debrid error on timeouts for cache and play ([77981c3](https://github.com/Viren070/AIOStreams/commit/77981c3a965b55eb8a29e36dff877e7c21e6668f))
* **usenet-stream-base:** include failed nzbs from history ([d49ac1f](https://github.com/Viren070/AIOStreams/commit/d49ac1fc02d52e7284cd245b0d47c07fea1c04df))
* **usenet-stream-base:** throw add error separately ([d5eb0e6](https://github.com/Viren070/AIOStreams/commit/d5eb0e6a880a520e3e28c179bf9e70d36f8e087b))


### Continuous Integration

* do not build for armv7 ([65bbad6](https://github.com/Viren070/AIOStreams/commit/65bbad627248c395bba1efeb4233982250f4413c))

## [2.24.5](https://github.com/Viren070/AIOStreams/compare/v2.24.4...v2.24.5) (2026-02-28)


### Features

* **core/formatters:** add `editions` and `regraded` fields, remove `remastered` ([153a41e](https://github.com/Viren070/AIOStreams/commit/153a41e6051e8af038c104212b632c74e1f48cfe))


### Bug Fixes

* ensure invalid addon password is handled correctly ([65c20b6](https://github.com/Viren070/AIOStreams/commit/65c20b6cccfcb53359b924ff10d49b1045d37a99))
* **frontend/templates:** allow bare services in validator ([adcc6bd](https://github.com/Viren070/AIOStreams/commit/adcc6bd8c8d4e0d664c6dddedbffac2ad69aa143))
* **frontend/templates:** pre-select enabled services ([00fb425](https://github.com/Viren070/AIOStreams/commit/00fb4255798e6cc5fbf533ff80f3fea75ff63797))
* **frontend/templates:** support `services` as conditional ([f6d6a8a](https://github.com/Viren070/AIOStreams/commit/f6d6a8a5cfa69579c7de91f40b12fbed732a2ba3))

## [2.24.4](https://github.com/Viren070/AIOStreams/compare/v2.24.3...v2.24.4) (2026-02-28)


### Bug Fixes

* **frontend/templates:** directly import when no inputs/selections are required ([f84673c](https://github.com/Viren070/AIOStreams/commit/f84673cac9afe9bc546c90deea99eed5c3b613a1))
* **frontend/templates:** ensure defaults are applied for subsections ([9f80109](https://github.com/Viren070/AIOStreams/commit/9f80109140872d56d5f9fbeae4f59301940426ad))

## [2.24.3](https://github.com/Viren070/AIOStreams/compare/v2.24.2...v2.24.3) (2026-02-28)


### Features

* **frontend:** redesign about menu with featured templates ([343247f](https://github.com/Viren070/AIOStreams/commit/343247f5e902cbf7b0563b17473339ab0535cf64))
* **frontend:** redesign template browser ([343247f](https://github.com/Viren070/AIOStreams/commit/343247f5e902cbf7b0563b17473339ab0535cf64))
* **templates:** add conditional visibility for template options based on selected services ([fafed9b](https://github.com/Viren070/AIOStreams/commit/fafed9bcff32202e3ee0ada376b6f8be6be74b5c))


### Bug Fixes

* **frontend/templates:** ensure consistent template order ([3ba05f5](https://github.com/Viren070/AIOStreams/commit/3ba05f5307f867597d2d932679eee55b588390ac))

## [2.24.2](https://github.com/Viren070/AIOStreams/compare/v2.24.1...v2.24.2) (2026-02-27)


### Features

* **frontend/templates:** add validation modal ([26e401d](https://github.com/Viren070/AIOStreams/commit/26e401d2e411ea4cd59320556e1938639875b0f8))
* **frontend/templates:** show warning on external links ([26e401d](https://github.com/Viren070/AIOStreams/commit/26e401d2e411ea4cd59320556e1938639875b0f8))
* **presets/streamnzb:** implement preset ([#766](https://github.com/Viren070/AIOStreams/issues/766)) ([2fea58b](https://github.com/Viren070/AIOStreams/commit/2fea58b520f5f0fa3ddcc3bb8936bd023b8ee96b))


### Bug Fixes

* **frontend/templates:** dont show warnings twice when importing and loading ([d771e9c](https://github.com/Viren070/AIOStreams/commit/d771e9ca2054f65f340c54ad4b6d7776aa4c6480))
* **frontend/templates:** show warning on duplicate keys ([d771e9c](https://github.com/Viren070/AIOStreams/commit/d771e9ca2054f65f340c54ad4b6d7776aa4c6480))
* **parser/file:** escape title before removing from filename for parsing ([11507b0](https://github.com/Viren070/AIOStreams/commit/11507b0fdbc9ab56a3a1fff4e3c792ce386610e2))


### Code Refactoring

* **frontend/templates:** move export modal into templates folder and update wiki text ([0d67c58](https://github.com/Viren070/AIOStreams/commit/0d67c58dfe3117526e0e034e74c9bb01179c92f5))

## [2.24.1](https://github.com/Viren070/AIOStreams/compare/v2.24.0...v2.24.1) (2026-02-26)


### Bug Fixes

* **templates:** handle directives when registering trusted access ([bda9303](https://github.com/Viren070/AIOStreams/commit/bda9303a154a669709ee2435249817d7a485021e))

## [2.24.0](https://github.com/Viren070/AIOStreams/compare/v2.23.3...v2.24.0) (2026-02-26)


### Features

* add aioratings as poster service| ([38c1e6e](https://github.com/Viren070/AIOStreams/commit/38c1e6ef92e1dee51071929bb9d460303116aa0b))
* add Brazuca Torrents preset ([a79bcc6](https://github.com/Viren070/AIOStreams/commit/a79bcc61c07396570690c4868803f014f0ceec63)), closes [#551](https://github.com/Viren070/AIOStreams/issues/551)
* add builtin library addon ([38c1e6e](https://github.com/Viren070/AIOStreams/commit/38c1e6ef92e1dee51071929bb9d460303116aa0b))
* add check owned option for all builtins ([38c1e6e](https://github.com/Viren070/AIOStreams/commit/38c1e6ef92e1dee51071929bb9d460303116aa0b))
* add conjuctive mode to result limiting ([1da914d](https://github.com/Viren070/AIOStreams/commit/1da914ded9096eae9399c1beefd2ffa2f0093824))
* add meteor preset ([275d1de](https://github.com/Viren070/AIOStreams/commit/275d1dec6ca9d803c196e322287d0d981d905e94))
* add opt-in `TORBOX_USENET_VIA_STREMTHRU` environment variable to delegate torbox usenet access via StremThru ([bb9815c](https://github.com/Viren070/AIOStreams/commit/bb9815c1316009f9247f81c9723603cf0ab2ada8))
* add service wrapping ([38c1e6e](https://github.com/Viren070/AIOStreams/commit/38c1e6ef92e1dee51071929bb9d460303116aa0b))
* add stremthru newz service ([bb9815c](https://github.com/Viren070/AIOStreams/commit/bb9815c1316009f9247f81c9723603cf0ab2ada8))
* add toggle to SEL filters ([38c1e6e](https://github.com/Viren070/AIOStreams/commit/38c1e6ef92e1dee51071929bb9d460303116aa0b))
* add use initial air date option for year matching ([1da914d](https://github.com/Viren070/AIOStreams/commit/1da914ded9096eae9399c1beefd2ffa2f0093824))
* **builtins/library:** add hideStreams option ([f45436f](https://github.com/Viren070/AIOStreams/commit/f45436f66cb1a1e27bc3c2e61bc8b7a4e4837f66))
* **builtins/znab:** add languages from extended attributes to parsed languages ([1da914d](https://github.com/Viren070/AIOStreams/commit/1da914ded9096eae9399c1beefd2ffa2f0093824))
* **builtins:** add per-domain title language scraping config ([2b367e5](https://github.com/Viren070/AIOStreams/commit/2b367e509d1f6a2d680fe372d3e41d51b0b95d1c)), closes [#606](https://github.com/Viren070/AIOStreams/issues/606)
* **builtins:** add torznab freeleech info ([#761](https://github.com/Viren070/AIOStreams/issues/761)) ([36d0ef5](https://github.com/Viren070/AIOStreams/commit/36d0ef585b6926f75fa9bf8ade2e1dc320621310))
* **builtins:** support addon ID and indexer name keys from known aggregates in title language config ([21fd447](https://github.com/Viren070/AIOStreams/commit/21fd447bb2c0ff2e43a40dfe73459dde0495eb0c))
* change forceToTop option to pinPosition to allow pinning streams from an addon to the bottom. ([1da914d](https://github.com/Viren070/AIOStreams/commit/1da914ded9096eae9399c1beefd2ffa2f0093824))
* **core/formatters:** Add remove array and string modifier ([#744](https://github.com/Viren070/AIOStreams/issues/744)) ([1052d0d](https://github.com/Viren070/AIOStreams/commit/1052d0d1244a7949b76b83599799263cdc2b828e))
* **debrid/stremthru:** add publicUrl field for playback link rewriting ([5753eeb](https://github.com/Viren070/AIOStreams/commit/5753eeb1d94d7d432b16246e50662c6bdb630167))
* **debrid/stremthru:** remove publicUrl field in favour of `STREMTHRU_BASE_URL` ([1da914d](https://github.com/Viren070/AIOStreams/commit/1da914ded9096eae9399c1beefd2ffa2f0093824))
* **deduplicator:** add smart detect attributes and library behaviour options ([426f3c4](https://github.com/Viren070/AIOStreams/commit/426f3c46b95d06de85dd2d9f8d9173b12b9cd7d3))
* **frontend/templates:** add support for __remove key ([1d5bcd4](https://github.com/Viren070/AIOStreams/commit/1d5bcd49ab0a4d94833acbeee44f7343cc0518c0))
* **frontend/templates:** add support for __value and numeric comparisons ([a4ed081](https://github.com/Viren070/AIOStreams/commit/a4ed08191d9cfc71167fdc93982daece2dc13a5a))
* **frontend/templates:** dynamic template inputs, conditional expressions, deep link templates ([a75dbda](https://github.com/Viren070/AIOStreams/commit/a75dbdad7a3268260b6accb1e64c7ef69084be83))
* **frontend/templates:** support service credential interpolation ([80c7cc6](https://github.com/Viren070/AIOStreams/commit/80c7cc6f0ba931b3fb958a51764f3e425679526f))
* **frontend:** add always visible save icon ([0fa6860](https://github.com/Viren070/AIOStreams/commit/0fa686006f155aa67ba4e0fc63665630b0b4e3d0))
* **frontend:** show alert when manifest changes ([1d2eef9](https://github.com/Viren070/AIOStreams/commit/1d2eef984f71b9ae4b4a51b7ba5d510641b381cf))
* infer languages from title matching ([1da914d](https://github.com/Viren070/AIOStreams/commit/1da914ded9096eae9399c1beefd2ffa2f0093824)), closes [#436](https://github.com/Viren070/AIOStreams/issues/436) [#490](https://github.com/Viren070/AIOStreams/issues/490)
* **presets/torznab:** add configurable result limit ([#751](https://github.com/Viren070/AIOStreams/issues/751)) ([c2af6d3](https://github.com/Viren070/AIOStreams/commit/c2af6d3650e141c4f70a3c06893f2efd16b7d363))
* **sel:** add `seMatched`, `seMatchedInRange`, and `rseMatched` functions ([11f9524](https://github.com/Viren070/AIOStreams/commit/11f9524c51515371c1afdb45cc4267c9f713d082))
* **sel:** add pin() function ([1da914d](https://github.com/Viren070/AIOStreams/commit/1da914ded9096eae9399c1beefd2ffa2f0093824))
* sync templates from URLs (for custom tewmplates in browser) ([38c1e6e](https://github.com/Viren070/AIOStreams/commit/38c1e6ef92e1dee51071929bb9d460303116aa0b))
* **tests:** add tests for applyTemplateConditionals with __if and __remove logic ([97c41ea](https://github.com/Viren070/AIOStreams/commit/97c41ea565dbeaee70e4ea0d8f790627136a3810))


### Bug Fixes

* accept return value as parameter for `pin()` ([34d4a45](https://github.com/Viren070/AIOStreams/commit/34d4a452bd4aacd66c10281dc99b09c62575e2af))
* adjust padding in config templates modal for better layout ([3c2ab02](https://github.com/Viren070/AIOStreams/commit/3c2ab02b83c024d293b727f62b09ec03f0adf126))
* **anime-database:** handle tvdbId ([9f732d9](https://github.com/Viren070/AIOStreams/commit/9f732d932d5bf962c8d6e8811f647053f9895278))
* **api/search:** add missing fields: `service`, `cached`, `private`, `seadex`, `seadexBest`, `bingeGroup`, `bitrate`, `zipUrls` ([f0edb4b](https://github.com/Viren070/AIOStreams/commit/f0edb4b9368b537dcf58a8d7c8d129d351eaf815))
* assign context for meta streams formatting ([38c1e6e](https://github.com/Viren070/AIOStreams/commit/38c1e6ef92e1dee51071929bb9d460303116aa0b))
* **builtins/library:** don't use file index of -1 as fileId ([c07a1e9](https://github.com/Viren070/AIOStreams/commit/c07a1e9ecfbc75ee18dc2c578351826eaa71095e))
* **builtins/library:** update refresh stream URL to use BASE_URL instead of INTERNAL_URL ([0e404b6](https://github.com/Viren070/AIOStreams/commit/0e404b6e26a030f83d11761099157f2cc7ae34a4))
* **builtins/znab:** include subs attribute parsing ([21a28bb](https://github.com/Viren070/AIOStreams/commit/21a28bbb3da675411b0113f7ace339c3db0d28f3))
* **builtins:** skip torrents with failed status during processing ([81a3383](https://github.com/Viren070/AIOStreams/commit/81a33833da19c88c63a1f1afd81a472fc8a63426))
* **debrid/stremthru:** lower cache & play poll interval to 2s ([6e6c235](https://github.com/Viren070/AIOStreams/commit/6e6c235d24fca967fd5214a77cd0405d90ba68ea))
* **debrid/stremthru:** pass down failed status during checkNzbs/checkMagnets ([1195b5d](https://github.com/Viren070/AIOStreams/commit/1195b5d48586c09e8f514d9cfc1a71529d2c8098))
* **debrid/stremthru:** throw on failed/invalid status during cache & play ([d0743de](https://github.com/Viren070/AIOStreams/commit/d0743ded81c50854a950ec2a143b7d4da16f857f))
* **debrid/usenet-stream-base:** get size from history slot for listNzbs ([#757](https://github.com/Viren070/AIOStreams/issues/757)) ([e3c3d1f](https://github.com/Viren070/AIOStreams/commit/e3c3d1f2e9bf5143212d2659b8e9bfbc950e7eee))
* **debrid:** log warnings and skip processing for unsupported torrent and usenet services instead of throwing an error ([89eb09e](https://github.com/Viren070/AIOStreams/commit/89eb09eda94b9a2e8ed4cde72952ffa6808f26a7))
* don't re-hash empty nzb URLs ([21108cf](https://github.com/Viren070/AIOStreams/commit/21108cf55789c46ddfa1a4f3036d023c30ec6356))
* **frontend/templates:** adjust steps order to put service selection before template inputs ([bdaaf71](https://github.com/Viren070/AIOStreams/commit/bdaaf7186741a0f95dfb8b215019f14afda4d201))
* **frontend/templates:** fix back handling on all steps during wizard ([6e65321](https://github.com/Viren070/AIOStreams/commit/6e653218f70462988962c3e7621615283c1574f2))
* **frontend/templates:** handle template directives in template before loading ([6e65321](https://github.com/Viren070/AIOStreams/commit/6e653218f70462988962c3e7621615283c1574f2))
* **frontend:** add alert to exclude credentials option about addon URLs ([75aa86e](https://github.com/Viren070/AIOStreams/commit/75aa86e555290f770076ea683a262bfd59cf0a86))
* **frontend:** adjust dont show this again switch for manifest change alert ([59f9890](https://github.com/Viren070/AIOStreams/commit/59f9890ebdebfb2fbaadc1f34930cc513350d759))
* **frontend:** default exclude credentials to true ([75aa86e](https://github.com/Viren070/AIOStreams/commit/75aa86e555290f770076ea683a262bfd59cf0a86))
* **frontend:** synchronise current tab with query params ([9f5154d](https://github.com/Viren070/AIOStreams/commit/9f5154dbb2237aec38847500bedb8a5f4f7d2652)), closes [#718](https://github.com/Viren070/AIOStreams/issues/718)
* improve AI regex ([#763](https://github.com/Viren070/AIOStreams/issues/763)) ([04deb61](https://github.com/Viren070/AIOStreams/commit/04deb61cbee974ada5df62d97d2dd4060c929c0b))
* improve language inference via title matching ([18a0c05](https://github.com/Viren070/AIOStreams/commit/18a0c05dd7ce6e1b3eefe6252fe0a4e37670b462))
* improve separator pattern handling in preprocessTitle function ([6dc36c7](https://github.com/Viren070/AIOStreams/commit/6dc36c762608f4ea7105b4428a0fbf7a9b5cfcf7))
* **metadata:** adjust season and episode number handling for anime entries with TMDB and use correct property name ([95b583b](https://github.com/Viren070/AIOStreams/commit/95b583bf7fd89e9e4ab6a9b085acc116d25d20e3))
* **metadata:** handle stale cached entries ([c818ffe](https://github.com/Viren070/AIOStreams/commit/c818ffe174475cf18f55e59b44d1e13c57aa3d9e))
* **metadata:** make rank optional and log warnings for error during imdb suggestion fetch ([e60a038](https://github.com/Viren070/AIOStreams/commit/e60a038a98af5524695d1cbd2b5b62aed18e5e0e))
* only prevent poster modification of current services poster ([38983d6](https://github.com/Viren070/AIOStreams/commit/38983d68077bef056eb0bb0ccf929fa928a6e978))
* optimise titleMatch function for exact match threshold ([313f36e](https://github.com/Viren070/AIOStreams/commit/313f36e7b7e92f6f962d1ac328a899cf724e7dc5))
* parse foldername in formatter preview ([#721](https://github.com/Viren070/AIOStreams/issues/721)) ([0f328f4](https://github.com/Viren070/AIOStreams/commit/0f328f40f6878f753ae239f5adb24007edeab17d))
* **parser:** extend 10bit regex to match hi10p (H.264 High 10 Profile) ([#732](https://github.com/Viren070/AIOStreams/issues/732)) ([aa38313](https://github.com/Viren070/AIOStreams/commit/aa38313ebf063b16e0bbc6b63c5c0d81d82ac9a0))
* **parser:** extend 10bit visual tag to match hi10 (in addition to hi10p) ([#743](https://github.com/Viren070/AIOStreams/issues/743)) ([b0c2ca4](https://github.com/Viren070/AIOStreams/commit/b0c2ca44d7a8b8faf3446fb11336c8cb12feeb6a))
* **parser:** prefer resolution from PTT ([ded946b](https://github.com/Viren070/AIOStreams/commit/ded946b91ce79f0306a6b7b3ab3a3b2ef5bb8b1c))
* **parser:** stop 266 from being parsed as 240p ([00c4d00](https://github.com/Viren070/AIOStreams/commit/00c4d009ad676e0a3fce9cfeafd5b868d9b55496))
* prefer title from parsed file with more info ([57df827](https://github.com/Viren070/AIOStreams/commit/57df827c7db1faf7e844409062f962b776d6710e))
* **presets/brazuca-torrents:** parse filename and foldername when available ([69ee99f](https://github.com/Viren070/AIOStreams/commit/69ee99f2a710213a7010738720c1dd0c5e9deee1))
* **presets/comet:** add option to enable debrid library scrape ([38c1e6e](https://github.com/Viren070/AIOStreams/commit/38c1e6ef92e1dee51071929bb9d460303116aa0b))
* **presets/comet:** support api token ([38c1e6e](https://github.com/Viren070/AIOStreams/commit/38c1e6ef92e1dee51071929bb9d460303116aa0b))
* **presets/comet:** support parsing action stream to sync. ([38c1e6e](https://github.com/Viren070/AIOStreams/commit/38c1e6ef92e1dee51071929bb9d460303116aa0b))
* **presets/library:** add resources option ([#746](https://github.com/Viren070/AIOStreams/issues/746)) ([72946f0](https://github.com/Viren070/AIOStreams/commit/72946f0a4986ef65eeeb139f915db30eea4e07e1))
* **presets/meteor:** use `debridService` and `debridApiKey` for single service configs instead of `debridServices` ([1186f66](https://github.com/Viren070/AIOStreams/commit/1186f66639c8b362102b74f363022e3a41f24ad9))
* **presets/stremthru:** handle stremthru service, add hide streams option, handle missing url path ([4bbeb4e](https://github.com/Viren070/AIOStreams/commit/4bbeb4e65d91a0ac48940ecfc21c863e42857068))
* **presets/stremthru:** implement correct indexer parsing ([#750](https://github.com/Viren070/AIOStreams/issues/750)) ([ba68139](https://github.com/Viren070/AIOStreams/commit/ba681395c37d81f740d6275ef186c5600bd6443d))
* re-parse when necessary during service wrap ([f226ae6](https://github.com/Viren070/AIOStreams/commit/f226ae67a8bbf716e3e804b34270034190696253))
* recompute preferred on new resolved results ([857b225](https://github.com/Viren070/AIOStreams/commit/857b225b078cb6e3668fe2bfe2ec0c5d08c2f9b1))
* remove batching for torbox usenet getcached ([0d66f29](https://github.com/Viren070/AIOStreams/commit/0d66f29dcb9ce3aed4786fd959772d10092e3fc4))
* remove URL from minimal preset metadata ([6abd483](https://github.com/Viren070/AIOStreams/commit/6abd483786405ebc0eaa2048d4c896c82bcd4c23))
* **sel:** evaluate passthrough dynamically and fix pin behavior in required expressions ([3ec4320](https://github.com/Viren070/AIOStreams/commit/3ec4320c92132f5fd29e691703ffa1fb62a00206))
* **serviceWrap:** dont reconfigure builtin addon results ([3555475](https://github.com/Viren070/AIOStreams/commit/3555475aba2dc9ab970e1155119dded56db0dd4b))
* stop overrides from mismatching ([#731](https://github.com/Viren070/AIOStreams/issues/731)) ([bc1965f](https://github.com/Viren070/AIOStreams/commit/bc1965fde00e8d7bb491ad1f27c0eda439146089))
* **torbox:** update hash parameter format for getUsenetCachedAvailability ([e8b1335](https://github.com/Viren070/AIOStreams/commit/e8b13352e4d5cd86c840e60e15baae7c981edee9))
* type template config as any to support dynamic configs ([3161729](https://github.com/Viren070/AIOStreams/commit/31617291cd787c6675f33e7c42b4bd1db03b947a))
* update comet API token documentation and improve string handling in env validator ([5881a4b](https://github.com/Viren070/AIOStreams/commit/5881a4b5a35103afa9080d08b0f3e770d67134aa))
* use allowedUrl properties during valdiation for synced urls ([f910603](https://github.com/Viren070/AIOStreams/commit/f9106039c67685ee0911ea4b77b3d92997d288bc))

## [2.23.3](https://github.com/Viren070/AIOStreams/compare/v2.23.2...v2.23.3) (2026-02-16)


### Bug Fixes

* Allow embedded quotes ([#738](https://github.com/Viren070/AIOStreams/issues/738)) ([e0c5cdc](https://github.com/Viren070/AIOStreams/commit/e0c5cdcc27ca54f740680f0d53e3eeeb84fa3f05))

## [2.23.2](https://github.com/Viren070/AIOStreams/compare/v2.23.1...v2.23.2) (2026-02-16)


### Bug Fixes

* add sync urls in templates as allowed sync URLs ([afe74f9](https://github.com/Viren070/AIOStreams/commit/afe74f98bb19eb1184c0e4873216212c08b3ebb7))
* **core/formatter:** allow replace modifier to replace with empty string ([#720](https://github.com/Viren070/AIOStreams/issues/720)) ([7140f03](https://github.com/Viren070/AIOStreams/commit/7140f038888d48795797e042c6bb4288daf4f9b7))
* **frontend:** clear uuid and trusted from imported configuration ([#724](https://github.com/Viren070/AIOStreams/issues/724)) ([e7a6069](https://github.com/Viren070/AIOStreams/commit/e7a6069679c8ba5c1307f61b88f8b3db11a51471))
* **metadata:** make averageRuntime nullable ([0e44a8c](https://github.com/Viren070/AIOStreams/commit/0e44a8cc0260ffe8bf3b873e19729b2c99454f66))
* Prevent formatter regex backtracking and limit template nesting depth ([#737](https://github.com/Viren070/AIOStreams/issues/737)) ([36972ae](https://github.com/Viren070/AIOStreams/commit/36972aef38c385efdc77da2b23cb6b9fd9baaa42))
* support loading template arrays ([3e61ea7](https://github.com/Viren070/AIOStreams/commit/3e61ea7c738403db3702335260f58890f75dba35))

## [2.23.1](https://github.com/Viren070/AIOStreams/compare/v2.23.0...v2.23.1) (2026-02-11)


### Bug Fixes

* add fallback to handle previously stored exprNames ([5e024fa](https://github.com/Viren070/AIOStreams/commit/5e024fa5d5bb473e18d58d03ca462ee2fda2fda3))
* compute PSE last after RSE ([c060fc6](https://github.com/Viren070/AIOStreams/commit/c060fc6337509b09ef93cb63b5e18f651d9b5627))
* dont match por as portuguese ([781171c](https://github.com/Viren070/AIOStreams/commit/781171c292138f63488df3edd543c19a44574b37)), closes [#595](https://github.com/Viren070/AIOStreams/issues/595)
* ensure size is finite and positive before returning ([d11f3d6](https://github.com/Viren070/AIOStreams/commit/d11f3d617a6b8f82aba17f6f2b2f20b62599d7bf))
* **fronted:** Allow negatives in overrides ([#715](https://github.com/Viren070/AIOStreams/issues/715)) ([e49259a](https://github.com/Viren070/AIOStreams/commit/e49259a4ffc9d9ccdcef34b780cc969a24837f7f))
* **frontend:** dont merge with existing user data upon login ([839e023](https://github.com/Viren070/AIOStreams/commit/839e023551626e24e0b6cb39007a04055d6d3539))
* increase ttl of lock to higher than timeout ([639e41b](https://github.com/Viren070/AIOStreams/commit/639e41b0f25fd80d737ce30e2c3bcc8a08520712))
* only assign nextAirDate when in future and correctly handle errors ([6e35979](https://github.com/Viren070/AIOStreams/commit/6e35979e1a7015d3dff9f70d63543f3015b62a18))
* use # comments for override names ([#716](https://github.com/Viren070/AIOStreams/issues/716)) ([71d172b](https://github.com/Viren070/AIOStreams/commit/71d172b3d39c6fb4ad931fb57b428e0c9026bafd))

## [2.23.0](https://github.com/Viren070/AIOStreams/compare/v2.22.0...v2.23.0) (2026-02-09)


### Features

* add 'language' passthrough stage ([b350c83](https://github.com/Viren070/AIOStreams/commit/b350c832489bf75758347fd8df0a2da5343f4b71))
* add `daysSinceFirstAired` and `daysSinceLastAired`, refactor context constants assigment, cache resolved tvdb ids ([1c16a5b](https://github.com/Viren070/AIOStreams/commit/1c16a5b499fe1f109fb8c103c0bac8c11002557c))
* add `latestSeason` constant ([2c4097f](https://github.com/Viren070/AIOStreams/commit/2c4097fc38be074e130d303059f9e6d5fd4d0e68))
* add `ongoingSeason` constant ([2314c7b](https://github.com/Viren070/AIOStreams/commit/2314c7b7fb411d1a78f7d74fb4c8ee522adc72c4))
* Add hasNextEpisode and dasUntilNextEpisode SEL constants ([#670](https://github.com/Viren070/AIOStreams/issues/670)) ([bbed45d](https://github.com/Viren070/AIOStreams/commit/bbed45d44977e88ba80460e5654f89d571683afc))
* add metadata to formatter. add star, pstar modifiers. add seScore, nSeScore, seMatched, rseMatched, nRegexScore attributes ([a16c37f](https://github.com/Viren070/AIOStreams/commit/a16c37fe324c888c065bad9f999ffab32ab91fd8))
* add precache selector to allow customising when precaching happens and what is selected ([8f864e9](https://github.com/Viren070/AIOStreams/commit/8f864e95bd21ec2f5c1578b445dae67e9480c103))
* add predefined tamtaro formatter ([0207d20](https://github.com/Viren070/AIOStreams/commit/0207d204f79f07c7c74f1089852f263d19df231a))
* add ranked regex filter ([fb7880d](https://github.com/Viren070/AIOStreams/commit/fb7880d11d6199ebb3b22546ee973724eb4f28f3))
* add ranked stream expressions with scoring sort ([f5b5484](https://github.com/Viren070/AIOStreams/commit/f5b5484210395fccd6967cda073a18eda0692aac))
* add sbitrate and update predefined formatters to use it ([778a158](https://github.com/Viren070/AIOStreams/commit/778a1583e63a73afc3dab56c43d5dede74cb1354))
* add sbytes number modifier ([d98c377](https://github.com/Viren070/AIOStreams/commit/d98c3772331565312c1a7fe7424e2698c32aa8e9))
* add sort & filter for release groups ([#682](https://github.com/Viren070/AIOStreams/issues/682)) ([881054f](https://github.com/Viren070/AIOStreams/commit/881054f45960f0eba92df8c5d18e770013e881f3))
* add synced stream expressions ([c9b1508](https://github.com/Viren070/AIOStreams/commit/c9b1508746bfe24e0d6a8b66eb7ac796164816d6))
* Add toggle to show changes on save + confirm and reset changes ([#648](https://github.com/Viren070/AIOStreams/issues/648)) ([2ef5c4a](https://github.com/Viren070/AIOStreams/commit/2ef5c4af3fdcd4f609839ba88245a10bf1d8b0ab))
* added EZTV as an builtin addon, uses EZTVs API to fetch torrents ([#666](https://github.com/Viren070/AIOStreams/issues/666)) ([b6a084d](https://github.com/Viren070/AIOStreams/commit/b6a084d42d16c1e3dcff300e9958c12f91cf57a3))
* allow toggling ranked stream expressions ([b868e8d](https://github.com/Viren070/AIOStreams/commit/b868e8deeb64543aa0a2452d33969df82348f771))
* Allow users to auto sync regex urls ([#671](https://github.com/Viren070/AIOStreams/issues/671)) ([794cfea](https://github.com/Viren070/AIOStreams/commit/794cfeadc7719a54e5ded22e970232f553b1dc51))
* **builtins/eztv:** implement pagination ([ee448a8](https://github.com/Viren070/AIOStreams/commit/ee448a81fd147be9cf23752f970f6a866d9c847e))
* **builtins:** make use of torrent private flag ([#644](https://github.com/Viren070/AIOStreams/issues/644)) ([b1dd534](https://github.com/Viren070/AIOStreams/commit/b1dd53431a64686df723f8e166a0b1ae6cf0269a))
* **core/formatter:** Add `slice(start, end)`, `rsort`, `lsort`, and numerical sorting to `sort` ([#493](https://github.com/Viren070/AIOStreams/issues/493)) ([65d1576](https://github.com/Viren070/AIOStreams/commit/65d15765e1d2f26a3a9a14892cd637ad0f0d4ad3))
* **core/formatter:** explicitly handle arrays with $,^, and ~ modifiers for predictable behaviour and add string array modifier ([6937689](https://github.com/Viren070/AIOStreams/commit/69376890b4e626fa34ecfdf80f05ae21bf46b9ea))
* **debrid:** implement adding torrent via download URL ([#664](https://github.com/Viren070/AIOStreams/issues/664)) ([98ba217](https://github.com/Viren070/AIOStreams/commit/98ba21718aebabfac9d9fb69ee15141db86a0c02))
* deprecate always precache with customisable precache SEL condition ([11b6e05](https://github.com/Viren070/AIOStreams/commit/11b6e05319ed9a1a30ca62ddc3996727b2455e56))
* **frontend:** add ability to reorder sel, regex, keyword and group addons ([#646](https://github.com/Viren070/AIOStreams/issues/646)) ([5f4737d](https://github.com/Viren070/AIOStreams/commit/5f4737d61c32aeac9276b291604eba78cf33dfee))
* **frontend:** add Checkbox and CheckboxGroup components ([4a2b94c](https://github.com/Viren070/AIOStreams/commit/4a2b94c71219be483daf8fe0623d6ecbf863ab49))
* Override synced regexes ([#689](https://github.com/Viren070/AIOStreams/issues/689)) ([c864d9f](https://github.com/Viren070/AIOStreams/commit/c864d9f3703a4e12f38de779878a9ef865509486))
* **seadex:** replace SeaDexAPI with SeaDexDataset ([d7f04e6](https://github.com/Viren070/AIOStreams/commit/d7f04e65b629e4e9060e0c134ed645ff5af248b1))
* **sel:** add `age` in days constant for expression filters ([b804961](https://github.com/Viren070/AIOStreams/commit/b8049610596c05ccdecf4c9c8665f4ca821eb098))
* **sel:** add `seasonPack` function ([bc25eaf](https://github.com/Viren070/AIOStreams/commit/bc25eaf22b8034083b5a4f2550d478e99945383f))
* **sel:** add originalLanguage constant to expression filters ([7fdd89d](https://github.com/Viren070/AIOStreams/commit/7fdd89d5b445d25fe5f7438a87356a1672334a85))
* **sel:** add regexScore and streamExpressionScore functions ([f66bec5](https://github.com/Viren070/AIOStreams/commit/f66bec5d8245d726f06857be44d351cd9a0336cf))
* **sel:** allow `seScore` and `regexScore` in values function ([5834e18](https://github.com/Viren070/AIOStreams/commit/5834e183ce4c8af996f2df48ec63e4ddf3e36df2))
* **status:** add maxStreamExpressionFilters and maxAddons to limits ([c5e1b07](https://github.com/Viren070/AIOStreams/commit/c5e1b07faafdc62bfb04ca7fcd3cfcd21c04c39f))
* support skipping names in expressions starting with # ([5c581ef](https://github.com/Viren070/AIOStreams/commit/5c581ef52f2a0d7a85f5068b18d2b88b7c02d1bc))
* use global stream expression limit with global character limit ([de8e052](https://github.com/Viren070/AIOStreams/commit/de8e0520e88cc1585da194200209ce50cb27ecba))
* use sbytes in predefined formatters ([17fa20c](https://github.com/Viren070/AIOStreams/commit/17fa20ca8aeea31d4def03627c22ee2933dcbfd7))


### Bug Fixes

* actually enable seadex by default ([770fc7f](https://github.com/Viren070/AIOStreams/commit/770fc7f4ac3f8d535f3ffa5fe5702da516d1d41b))
* add thunder emoji to cached symbols in StreamParser ([d0ef44d](https://github.com/Viren070/AIOStreams/commit/d0ef44d5c06be2a3d0de1d5c2317503cdcddfa65))
* add TMDB fallback for nextAirDate ([#673](https://github.com/Viren070/AIOStreams/issues/673)) ([d821bf4](https://github.com/Viren070/AIOStreams/commit/d821bf436186940bb320e2086d8d86e7b6211aeb))
* allow partial user data in template ([91254cb](https://github.com/Viren070/AIOStreams/commit/91254cb02f38eeebc55931deccd758afc429c60b))
* allow streams when digital release is within tolerance window ([#658](https://github.com/Viren070/AIOStreams/issues/658)) ([9ced8ec](https://github.com/Viren070/AIOStreams/commit/9ced8ec6d9ffffe29496e85cafcc45ff48b58be1))
* **anime-database:** handle new format ([caa6047](https://github.com/Viren070/AIOStreams/commit/caa60473ea68f28e43bf1629f8c521b71ef9423d))
* **builtins:** fix library detection ([6181e9c](https://github.com/Viren070/AIOStreams/commit/6181e9c038ea966a20c97e67bfc4a1e9750d2a22))
* **builtins:** only set private flag if torrent was parsed ([#675](https://github.com/Viren070/AIOStreams/issues/675)) ([ce7721b](https://github.com/Viren070/AIOStreams/commit/ce7721b0724e78820f8f441725d57ef11cf95da7))
* Change default for BUILTIN_DEBRID_USE_TORRENT_DOWNLOAD_URL to false temporarily ([2b38bf4](https://github.com/Viren070/AIOStreams/commit/2b38bf45c3a216899e1dd07c5ff00f45bc276dc8))
* consistent score handling ([db7d0d7](https://github.com/Viren070/AIOStreams/commit/db7d0d7f8ac86374b8f13f78cc128092f2e0f401))
* correctly handle falllback season pack detection ([41dbd53](https://github.com/Viren070/AIOStreams/commit/41dbd531203ec2a22a357981cd999dae4e43c4d5))
* **debrid:** exclude private torrents from auto-removal ([#694](https://github.com/Viren070/AIOStreams/issues/694)) ([db78c2d](https://github.com/Viren070/AIOStreams/commit/db78c2db35b5374347ab86880e4de854238728ff))
* **debrid:** only add torrent via URL if it is not cached already ([#696](https://github.com/Viren070/AIOStreams/issues/696)) ([17b57b1](https://github.com/Viren070/AIOStreams/commit/17b57b1f8b1136d417f5be30603858e8a08400b5))
* **debrid:** only add torrent via URL if it was downloaded before ([#678](https://github.com/Viren070/AIOStreams/issues/678)) ([df07f45](https://github.com/Viren070/AIOStreams/commit/df07f45a1f697bd275b668ab1bc4a17ac3634e71))
* disable dynamic addon fetching during pre-caching ([e3de765](https://github.com/Viren070/AIOStreams/commit/e3de7653053459e7c6db1c6ca95100b08f15b033))
* don't use runtime of 1 min from cinemeta ([c4c1a73](https://github.com/Viren070/AIOStreams/commit/c4c1a7376d12fb7db8172f5c7a398a3f4c93c400))
* dont save report ([efa488d](https://github.com/Viren070/AIOStreams/commit/efa488d02e40b4c8c84829ccc0dd8f89c00d2e40))
* dont throw error on missing context on meta route ([0e517bd](https://github.com/Viren070/AIOStreams/commit/0e517bd779bd46d90db3c8fc98e89df036a88851))
* dont use volumes as season ([69c66e4](https://github.com/Viren070/AIOStreams/commit/69c66e40753d71eadf7f830652835024e7697c18))
* enforce correct score range limits in ranked expressions ([31975fa](https://github.com/Viren070/AIOStreams/commit/31975fa665111ea5e6fd00dbba7a79ef5d00f9ca))
* extract names from expression filters for statistics ([bf2f88c](https://github.com/Viren070/AIOStreams/commit/bf2f88cb2fbd108f05eaa10b442e9d5e2e9b177c))
* **fetcher:** improve exit condition handling and logging during stream fetching ([8f1a934](https://github.com/Viren070/AIOStreams/commit/8f1a9344f5ec173c16d0aa4e8330f4e2718313b8))
* **filterer:** add truncation for long filter conditions in statistics ([068bdb9](https://github.com/Viren070/AIOStreams/commit/068bdb9083fd1e3d4ed3687823788e13b43440f6))
* Fix excludedStreamExpressions for anime series in starter tempalte ([d045720](https://github.com/Viren070/AIOStreams/commit/d045720d62c30331f4313925c5e535d326414e24))
* fix seasonPack detection ([b576804](https://github.com/Viren070/AIOStreams/commit/b576804f62be2f8dad4e8598d7b372d82902ce4e))
* **frontend:** allow negative inputs in score inputs in formatter preview ([58e7cda](https://github.com/Viren070/AIOStreams/commit/58e7cda59ee5b17683497b8c2afbbea8709b6300))
* **frontend:** correct operator precedence in RPDB input conditional rendering ([#683](https://github.com/Viren070/AIOStreams/issues/683)) ([94b076c](https://github.com/Viren070/AIOStreams/commit/94b076cc5b6693b1b4f9109360fa47a4475abad7))
* **frontend:** fix layout inconsistency in ranked stream expression action buttons ([1b9d249](https://github.com/Viren070/AIOStreams/commit/1b9d24958eb50fb2dc94de250a19a4494ca8c359))
* **frontend:** show changes for ranked sel + future proofing ([#668](https://github.com/Viren070/AIOStreams/issues/668)) ([c8add1d](https://github.com/Viren070/AIOStreams/commit/c8add1d8f86ea65823c0c3a47e0c91bda7c333d1))
* **frontend:** use correct function when loading templates ([cad95b7](https://github.com/Viren070/AIOStreams/commit/cad95b7571a751d32b6eaf9027722fdab68531e4))
* **frontend:** use correct state for SE matched input ([7670302](https://github.com/Viren070/AIOStreams/commit/76703029dacf149607b4c7b4a10261d85a3d5a5b))
* handle enabled flag in RSE and add alerts to expression filter tab ([36aa6fe](https://github.com/Viren070/AIOStreams/commit/36aa6fe7607243e0a2de8c52994274bd6091ef21))
* handle errors during syncing appropriately and keep resolved syncs cached for a minimuim of 24 hours ([7904cbf](https://github.com/Viren070/AIOStreams/commit/7904cbffd7e3ec29ad8a2f9f7b2af649e8cdca26))
* handle errors properly in checkNzbs ([9599db2](https://github.com/Viren070/AIOStreams/commit/9599db249954051ede2b54c65a0e249b87198331))
* handle torbox errors for usenet ([03967d6](https://github.com/Viren070/AIOStreams/commit/03967d61a70329f50ce5914ce8548e7a015a0eef)), closes [#582](https://github.com/Viren070/AIOStreams/issues/582)
* handle undefined score correctly during n score calculation ([53679b0](https://github.com/Viren070/AIOStreams/commit/53679b0b1a8a2975a9d80389f9234d5b9fbcd3c4))
* improve file selection ([f583201](https://github.com/Viren070/AIOStreams/commit/f58320108596b712d7d3717126a97ff1f16e585d))
* include parsed titles and use seasonYear for selection ([3a27125](https://github.com/Viren070/AIOStreams/commit/3a271251005ac853238a5918f7c8dd2330eea5c6))
* include streams during formatter context creation ([93d99f3](https://github.com/Viren070/AIOStreams/commit/93d99f36f0d10d70fe353fe3721e5f73d8ed9ac7))
* increase lock timeout for torbox usenet resolve during cache & play ([1ce11fd](https://github.com/Viren070/AIOStreams/commit/1ce11fdcebda6952e3f6f7cddb7689c257bee0c8))
* Move when bitrate is calculated ([#672](https://github.com/Viren070/AIOStreams/issues/672)) ([bddd417](https://github.com/Viren070/AIOStreams/commit/bddd417be54e61e2ac3942d5697b2d71ab073e2c))
* pass resolved original language to formatter for uLanguages ([91d2c52](https://github.com/Viren070/AIOStreams/commit/91d2c52fa5f7ca029d6ff00f0d97a7dbed2a46fc))
* **presets/nekloBt:** make api key optional ([eb4acff](https://github.com/Viren070/AIOStreams/commit/eb4acff4c61bf3ad0ed835e47fb32031508308f5))
* **presets/subhero:** update url ([#667](https://github.com/Viren070/AIOStreams/issues/667)) ([f55325c](https://github.com/Viren070/AIOStreams/commit/f55325ccee0ed5de34299b35faf6eaccc88be750))
* remove accept-encoding header ([6fba3da](https://github.com/Viren070/AIOStreams/commit/6fba3da7827974c6a3766fe30b32f662e305fc39))
* round normalised scores ([fda1063](https://github.com/Viren070/AIOStreams/commit/fda1063cd4362ae2d28020f2a72653c1ca20e164))
* **seadex/api:** lower timeout ([9c2fc0d](https://github.com/Viren070/AIOStreams/commit/9c2fc0d1172f7bd652e3a2cf5e75ed06264caa36))
* **sel:** allow passing no release group to `releaseGroup` to select any release group ([82c5b33](https://github.com/Viren070/AIOStreams/commit/82c5b339786b26d7c47cf228039ce34a08e71090))
* **sel:** rename `age` constant to `daysSinceRelease` ([ad12037](https://github.com/Viren070/AIOStreams/commit/ad12037a62a269d28d1b4da7dad65a4c8f496ce7))
* **sel:** use -1 as default for daysSinceRelease and absoluteEpisode ([b3b22f9](https://github.com/Viren070/AIOStreams/commit/b3b22f97425f116f2d5b9aed21a4a3c2f43dfe6b))
* **stremthru:** add torrent filename as display name to magnet ([#663](https://github.com/Viren070/AIOStreams/issues/663)) ([cb6f3b5](https://github.com/Viren070/AIOStreams/commit/cb6f3b5016936094e15fff0edc94ecf93bfb5160))
* update expression name extraction to handle multiple names ([191ab56](https://github.com/Viren070/AIOStreams/commit/191ab56bd25b07d8bb8c59796f11500371ff4120))
* update service data parser emojis ([7742eed](https://github.com/Viren070/AIOStreams/commit/7742eed6e656aaf9e69bfade560ee919872cc9d1))
* **usenet-stream-base:** check webdav contents during checkNzbs ([d2a0f31](https://github.com/Viren070/AIOStreams/commit/d2a0f316bcf7f664a502296371625329de4b7ac7))
* validate ranked regexes ([461130f](https://github.com/Viren070/AIOStreams/commit/461130f923343d2ecb3616792c611961628e6291))

## [2.22.0](https://github.com/Viren070/AIOStreams/compare/v2.21.4...v2.22.0) (2026-01-22)


### Features

* add 'Original' option in language filters ([72e37ea](https://github.com/Viren070/AIOStreams/commit/72e37eaa105a0392093902f8233117c54dc77c66)), closes [#526](https://github.com/Viren070/AIOStreams/issues/526) [#468](https://github.com/Viren070/AIOStreams/issues/468)
* add bitrate to filters, sorting, formatter, and SEL ([#631](https://github.com/Viren070/AIOStreams/issues/631)) ([073724f](https://github.com/Viren070/AIOStreams/commit/073724ff74dd6d0b2143d05b1cf1f5efb69e6cf1))
* allow configuring max sel / formatter length ([384ccda](https://github.com/Viren070/AIOStreams/commit/384ccdabcbc2a9d8a604768f39a4e31a6d947a76))
* allow customising cache TTLs per preset/hostname ([47eabef](https://github.com/Viren070/AIOStreams/commit/47eabefd64308ea45955311325a187d734cc6b9e)), closes [#581](https://github.com/Viren070/AIOStreams/issues/581) [#580](https://github.com/Viren070/AIOStreams/issues/580)
* **anime-database:** add new source and other improvements ([f47a441](https://github.com/Viren070/AIOStreams/commit/f47a441b6db3afe366e3b3af77ecafbe330dae1a))
* **build/docker:** switch to debian based distroless image ([74653a3](https://github.com/Viren070/AIOStreams/commit/74653a323a295db7840b6accbe35b179fa8a934e))
* **builtins/newznab:** add `BUILTIN_NAB_HTTP_PROXY` ([28eaafa](https://github.com/Viren070/AIOStreams/commit/28eaafa9be94b07ae77c09ee184169904b598963))
* enable seadex integration by default ([1af1932](https://github.com/Viren070/AIOStreams/commit/1af1932c02d81d4fef394422c84a2533bee9d7d9))
* fallback to cached manifest on save/refresh if available ([df39400](https://github.com/Viren070/AIOStreams/commit/df394007812e124477dae1b2a2e1ef4b93337778))
* **formatter:** add `smallcaps` string modifier ([0e186dc](https://github.com/Viren070/AIOStreams/commit/0e186dc25147c1a9b11622028f7b071b2402538c))
* improve seasonPack detection and add folderSeasons, formattedFolderSeasons, folderEpisodes, formattedFolderEpisodes to formatter ([47ea735](https://github.com/Viren070/AIOStreams/commit/47ea735d0d93c4aee05cc1bfc4c5723b92b9268c))
* **sel:** add `values` &`avg`, functions; custom `min` & `max` functions; enable `random` function. ([60d3445](https://github.com/Viren070/AIOStreams/commit/60d34458a87ab04a30220a9c43a3f7b8707f597b))
* **sel:** add median, sum, variance ([267c75d](https://github.com/Viren070/AIOStreams/commit/267c75d1d464df1ac21088be638398accf8a7e15))
* **sel:** add metadata constants to expression filters ([e0ae160](https://github.com/Viren070/AIOStreams/commit/e0ae16004531352ae0eddfaed72cda97f66bcef4))
* **sel:** add percentile, range, iqr, stddev, mode, skewness, kurtosis functions ([9513378](https://github.com/Viren070/AIOStreams/commit/951337806a6ee391084fa8278082cb655ca20c9d))
* **sel:** enable sqrt ([267c75d](https://github.com/Viren070/AIOStreams/commit/267c75d1d464df1ac21088be638398accf8a7e15))
* update predefined formatters ([f4bfb31](https://github.com/Viren070/AIOStreams/commit/f4bfb31f1bfc3ecea049992bb132393208d9ca90))


### Bug Fixes

* **anime-database:** dont use tmdb episode offset ([3ebfc9b](https://github.com/Viren070/AIOStreams/commit/3ebfc9ba99343e2a7466c8389dbc68a9078be12e))
* **build/docker:** add /bin/sh for backwards compatability ([1568296](https://github.com/Viren070/AIOStreams/commit/1568296cfdb628fff73cc3538f76b5fa49a5e9e3))
* **builtins/newznab:** always set user agent by default ([dc031ea](https://github.com/Viren070/AIOStreams/commit/dc031ea5ff918d9e59b378912cc1261ba88bb600))
* **builtins/newznab:** prefer usenetdate for age and fallback to enclosure length for size ([2ac54d6](https://github.com/Viren070/AIOStreams/commit/2ac54d668dcdaf65fca367850ccaf47378a04c05))
* **builtins/znab:** append search params from apiPath to params ([9bb7099](https://github.com/Viren070/AIOStreams/commit/9bb7099037708e159ab8683b094c9fbf98255217))
* **cache:** flush stale entrie on write when necessary and add separate size variable ([6cabe65](https://github.com/Viren070/AIOStreams/commit/6cabe6520c485cf2fd91e751e6ba361c1287af3a))
* **debrid:** handle TOO_MANY_REQUESTS with specific error video ([b893191](https://github.com/Viren070/AIOStreams/commit/b8931915a964abdffa9bee005a4129e01484c186))
* **debrid:** improve error handling for file info and store auth parsing ([5656af4](https://github.com/Viren070/AIOStreams/commit/5656af4e1638d197ade14fdb7ebc6f344800da57))
* **debrid:** pass zod error through, and use 307 status code. ([5ced1a5](https://github.com/Viren070/AIOStreams/commit/5ced1a5b4975a9eebf7314695de7021487417cde))
* divide by episode count for episode packs during bitrate calculation ([58111dc](https://github.com/Viren070/AIOStreams/commit/58111dc62e046ead537fd1d7ae6bdd21457ef295))
* dont calculate bitrate using runtime for season packs ([14e5b60](https://github.com/Viren070/AIOStreams/commit/14e5b60e1e7b7a6f0edbd2c5cbd05db53aee30ef))
* **env:** update regex for user agent mappings to allow wildcard characters ([d29c0a3](https://github.com/Viren070/AIOStreams/commit/d29c0a3820d701cb0e9064bf1721ac87c740ee36))
* estimate bitrate for season packs using season data from metadata ([6b84fbc](https://github.com/Viren070/AIOStreams/commit/6b84fbcc9fc1987bf1231e0a0ef07f003f629bb1))
* fallback to volumes for season ([93ee286](https://github.com/Viren070/AIOStreams/commit/93ee2861b87d1042f0920f7cdee28ff197bc4232))
* **healthcheck:** use status endpoint ([d8d1f06](https://github.com/Viren070/AIOStreams/commit/d8d1f0638d9f8b2c13ce2415c01e4e80eeb6bfeb))
* ignore usenet types for seeder range ([fdbca21](https://github.com/Viren070/AIOStreams/commit/fdbca21757bfe335b4b02527a3a1812f46f003f3))
* **presets/nzbhydra:** pass through pagination and add initial limit option ([a67ff08](https://github.com/Viren070/AIOStreams/commit/a67ff085566bb79c6d1c28fc92ff52965e67c525))
* **presets/orion:** increase max constraint to 500 ([dba96f1](https://github.com/Viren070/AIOStreams/commit/dba96f14431f67a4a191377d0959b6f822c2396d))
* reduce filter log noise ([e11649d](https://github.com/Viren070/AIOStreams/commit/e11649d5cf9da41777fa428599996c68a30352a1))
* **usenet-stream-base:** cache resolve errors ([abe8dbc](https://github.com/Viren070/AIOStreams/commit/abe8dbca167de6494aa2b568a0061fd222ea2282))


### Miscellaneous Chores

* **Dockerfile:** add opencontainer labels ([d1e288f](https://github.com/Viren070/AIOStreams/commit/d1e288fd01a90cbf9dd38e55fee4dc199cf7f619))

## [2.21.4](https://github.com/Viren070/AIOStreams/compare/v2.21.3...v2.21.4) (2026-01-16)


### Bug Fixes

* handle undefined user agent and ensure only added when valid ([6ad1aba](https://github.com/Viren070/AIOStreams/commit/6ad1aba842eb8be2a1da0f40fd035bbea10acf3b))

## [2.21.3](https://github.com/Viren070/AIOStreams/compare/v2.21.2...v2.21.3) (2026-01-15)


### Bug Fixes

* **presets/sootio:** ensure httpProviders only added if defined, remove scraper options ([73894a4](https://github.com/Viren070/AIOStreams/commit/73894a46c0dbbb92d546dadb9fcc3fdad5516710))

## [2.21.2](https://github.com/Viren070/AIOStreams/compare/v2.21.1...v2.21.2) (2026-01-15)


### Bug Fixes

* allow setting user agent to false to disable it, disable by default for newznab ([9f88bc6](https://github.com/Viren070/AIOStreams/commit/9f88bc6875c35105688054e637ea309c75f61ed1))
* **presets/sootio:** add indexer option, easynews support, and correctly handle multiple services ([afc4523](https://github.com/Viren070/AIOStreams/commit/afc4523b02a202097333a921373783264e858407))
* **presets/sootio:** update HTTP stream provider options ([#626](https://github.com/Viren070/AIOStreams/issues/626)) ([e0bd36e](https://github.com/Viren070/AIOStreams/commit/e0bd36e631303a31b2c8c6add7e0b9f7a5d1cf90))
* use correct timeout ([df4160c](https://github.com/Viren070/AIOStreams/commit/df4160c387ecde867cd2146f8aa46c9b3a8b75a3))

## [2.21.1](https://github.com/Viren070/AIOStreams/compare/v2.21.0...v2.21.1) (2026-01-11)


### Bug Fixes

* **anime-database:** enrich mappings where possible ([f31b701](https://github.com/Viren070/AIOStreams/commit/f31b7019612fa5867c35ab1eb6c8375ced13c48b))
* **builtins:** prefer size from debrid ([b3470d6](https://github.com/Viren070/AIOStreams/commit/b3470d6816949772c5f92c227acc91dedc9d490f))
* **env:** handle commas within user agent in hostname mapping ([b20c226](https://github.com/Viren070/AIOStreams/commit/b20c2260c0e56c075299b17412f64ea69f3347a2)), closes [#623](https://github.com/Viren070/AIOStreams/issues/623)
* handle many entries for one id, fallback to synonym matching ([2feed67](https://github.com/Viren070/AIOStreams/commit/2feed6791908ec6e1a652e43c21cd30ae802f3be))
* prefer exact episode matches to batches ([86b771f](https://github.com/Viren070/AIOStreams/commit/86b771f8787cf21f647163519f24401413f1de14))
* **seadex:** pass season/episode to get correct mapping ([9cc333a](https://github.com/Viren070/AIOStreams/commit/9cc333a0c1763db47a4787a00ed5dac1b068374b))
* **usenet-stream:** add nzb url to lock key ([a1dcd52](https://github.com/Viren070/AIOStreams/commit/a1dcd52592d15423a42703cd629327007d68a4b2))

## [2.21.0](https://github.com/Viren070/AIOStreams/compare/v2.20.1...v2.21.0) (2026-01-09)


### Features

* **builtins/seadex:** add addon ([fe6ce9d](https://github.com/Viren070/AIOStreams/commit/fe6ce9d210dd7382e6e8ef8d03ff4417d4e516a4))
* **builtins:** add auto remove downloads option ([#605](https://github.com/Viren070/AIOStreams/issues/605)) ([2cf73eb](https://github.com/Viren070/AIOStreams/commit/2cf73eb562a50625a4e13c0c554aa1242372078e))


### Bug Fixes

* adjust poster service option ([616838a](https://github.com/Viren070/AIOStreams/commit/616838a51e13f270819aaf57717b9895dc662204))
* allow 'removing' presets, handle disabled presets explicitly., handle initialisation errors in catalog route ([e8c961a](https://github.com/Viren070/AIOStreams/commit/e8c961ae1a1ab41b78e5836442cce7dd5a331cae))
* **builtins/seadex:** add torrent sources for Nyaa ([83259b7](https://github.com/Viren070/AIOStreams/commit/83259b75ad295dd7b951edd010e49cf761a00fd8))
* **builtins:** pass release group through ([f1e3096](https://github.com/Viren070/AIOStreams/commit/f1e309608cd72aaa8d2bdea1a61735fc58944c66))
* filter out top poster api key ([4ebf159](https://github.com/Viren070/AIOStreams/commit/4ebf159ff3c595a5105e74612cea1dc848cefb9f))
* fix digital release ([#600](https://github.com/Viren070/AIOStreams/issues/600)) ([de956de](https://github.com/Viren070/AIOStreams/commit/de956deb9472f5a85be660030199d6fac72b36de))
* handle sub client redis errors ([2fee58d](https://github.com/Viren070/AIOStreams/commit/2fee58d82ff591b31dd771d9f5ab1a848f4cc723))
* make domain user agent env var consistent ([80a244b](https://github.com/Viren070/AIOStreams/commit/80a244b7a2a55b5e5c56e924d6f3878e4feaea6d))
* **parser/regex:** handle optional 'a' after ddp for audio channel patterns ([#601](https://github.com/Viren070/AIOStreams/issues/601)) ([60ca210](https://github.com/Viren070/AIOStreams/commit/60ca210d7eaeffea4d4cbadd0a65460711492407))
* pass folder size in builtins, add folderName support ([e2b9a19](https://github.com/Viren070/AIOStreams/commit/e2b9a19638b3053a72e52bf15d0fb22ee162eb6a))
* **presets/comet:** change Comet default url to developers' own instance ([#619](https://github.com/Viren070/AIOStreams/issues/619)) ([20d3c40](https://github.com/Viren070/AIOStreams/commit/20d3c40b48990918a7b88c0b589a7263dbbc42a4))
* **presets/comet:** update logo url ([438b0cd](https://github.com/Viren070/AIOStreams/commit/438b0cd125704c33963160a46a8a0eb287a23328))
* **presets/debridio-ic4a:** mark preset as removed ([65cfcf6](https://github.com/Viren070/AIOStreams/commit/65cfcf669299eec369d9b593dd67536540060bc2))
* **presets/sootio:** update default url to developers' own instance ([#618](https://github.com/Viren070/AIOStreams/issues/618)) ([533eb61](https://github.com/Viren070/AIOStreams/commit/533eb61144b3b5cbbb534149d515f799e26d2141))
* **templates:** Apply migrations before parsing the config ([#604](https://github.com/Viren070/AIOStreams/issues/604)) ([21fec28](https://github.com/Viren070/AIOStreams/commit/21fec287dbe432d74dc646d0177930c62855ac6c))
* update default zilean URL ([67f9062](https://github.com/Viren070/AIOStreams/commit/67f906289a09e947946f02cf3aab8ed55ab2e208))
* use logical OR for public webdav URL fallback ([1dd01c4](https://github.com/Viren070/AIOStreams/commit/1dd01c49e7dffa44f1f46e109208d91167737092))

## [2.20.1](https://github.com/Viren070/AIOStreams/compare/v2.20.0...v2.20.1) (2026-01-03)


### Bug Fixes

* allow only on discover modification application when no extras are present ([694ca3f](https://github.com/Viren070/AIOStreams/commit/694ca3f137b89dcbfc917384825afbce74dc4ecf))

## [2.20.0](https://github.com/Viren070/AIOStreams/compare/v2.19.0...v2.20.0) (2026-01-02)


### Features

* add 'Use Poster Service for Library/Continue Watching' option ([bbe9ed8](https://github.com/Viren070/AIOStreams/commit/bbe9ed86d79e4d803f3cb8fe3f55a659416a0b25)), closes [#566](https://github.com/Viren070/AIOStreams/issues/566)
* add DTS-X audio tag support which was previously being misclassified  ([#523](https://github.com/Viren070/AIOStreams/issues/523)) ([8c4485a](https://github.com/Viren070/AIOStreams/commit/8c4485a019f37f863230147f863ba298c404e6f3))
* add HLG visual tag support ([#562](https://github.com/Viren070/AIOStreams/issues/562)) ([ac3bba7](https://github.com/Viren070/AIOStreams/commit/ac3bba7bf457e996c1fa9c5d8d733a0e2827cd9c))
* add merged catalogs ([#520](https://github.com/Viren070/AIOStreams/issues/520)) ([8dc730a](https://github.com/Viren070/AIOStreams/commit/8dc730a7467c4ed9e78096a758f1f3e697f60214))
* add only on searh catalog modifier ([ab4691d](https://github.com/Viren070/AIOStreams/commit/ab4691dafde47758c7fc58f6c4807d53da805564))
* add passthrough() SEL function ([#522](https://github.com/Viren070/AIOStreams/issues/522)) ([7ea0cbb](https://github.com/Viren070/AIOStreams/commit/7ea0cbb4192e1bfeb4289694d88146987c74da63))
* adjustments to merged catalogs ([47d2ba4](https://github.com/Viren070/AIOStreams/commit/47d2ba48dcc75875bbdb0e214cc98e3a7c2caac3))
* allow removing catalogs from merged catalogs via quick access close icon ([ab4691d](https://github.com/Viren070/AIOStreams/commit/ab4691dafde47758c7fc58f6c4807d53da805564))
* apply digital release filter to series, add more filtering options ([#590](https://github.com/Viren070/AIOStreams/issues/590)) ([22ec202](https://github.com/Viren070/AIOStreams/commit/22ec202068389bef59575a5208a171741c80f06d))
* **builtins/nab:** add specific env var for user agent ([c3c3184](https://github.com/Viren070/AIOStreams/commit/c3c31843911a3c82aa44e4aa84c7292db985e478))
* **chilllink:** initial protocol support ([#586](https://github.com/Viren070/AIOStreams/issues/586)) ([cba790c](https://github.com/Viren070/AIOStreams/commit/cba790cfaf22c41e07b61157a97d72ae7bdafda8))
* **frontend:** make sign out / log in always visible ([6a3aaa9](https://github.com/Viren070/AIOStreams/commit/6a3aaa91883293578a3090382e220d62c0decb1d))
* implement top poster api option ([#583](https://github.com/Viren070/AIOStreams/issues/583)) ([fd62d9b](https://github.com/Viren070/AIOStreams/commit/fd62d9b23873b8d5f47f274b9f4c7bb7b3c94fe0))
* **newznab:** Add crowdsourced health check support via Zyclops ([#552](https://github.com/Viren070/AIOStreams/issues/552)) ([285cf11](https://github.com/Viren070/AIOStreams/commit/285cf110de833724da029c9b8a7f6efe4e48901c))
* **presets/debridio-ic4a:** add initial preset ([#591](https://github.com/Viren070/AIOStreams/issues/591)) ([4c5bc93](https://github.com/Viren070/AIOStreams/commit/4c5bc93bb784de74543de418f8344cfd533658d9))
* support sub section template option ([99090fe](https://github.com/Viren070/AIOStreams/commit/99090feeaffce540c4e1d70231f52ddbaed4d3a6))
* use logo without background ([81cc5ee](https://github.com/Viren070/AIOStreams/commit/81cc5ee37e280cd72ad98e56e05b03f4e686f675))


### Bug Fixes

* add missing NextFunction type to request handler ([3374950](https://github.com/Viren070/AIOStreams/commit/337495002fe547f1fd0985fd7116190e721a9aee))
* add Teaser as valid type for trailer ([094d029](https://github.com/Viren070/AIOStreams/commit/094d02999c26129167f3b469d4cc6d61ea1324aa))
* always provide stream data in meta endpoint ([1d317a0](https://github.com/Viren070/AIOStreams/commit/1d317a05b5297dd1d1d48c63119ab227f6f6b072))
* **anime-db:** add error handling for data source refresh in AnimeDatabase ([6eab1ca](https://github.com/Viren070/AIOStreams/commit/6eab1ca3e0a5dc39ceba00ff8c90f6a5fc149b4c))
* **anime-db:** allow undefined year ([e4b591d](https://github.com/Viren070/AIOStreams/commit/e4b591df228ecf42f272fee2f8619dabee754f8f))
* **anime-db:** update manami db url ([68e2755](https://github.com/Viren070/AIOStreams/commit/68e27555cb1c7a70a98527d9ca4185c9c9c79de0))
* avoid re-parsing extras causing double encoding ([d7ee994](https://github.com/Viren070/AIOStreams/commit/d7ee9947c287766a3b299149a2c208d978591d21))
* Change included SEL behaviour so it respects passthrough flags ([#577](https://github.com/Viren070/AIOStreams/issues/577)) ([29d2fa9](https://github.com/Viren070/AIOStreams/commit/29d2fa912159bf4fd210b62ad4e1bd7ce523c1d2))
* check imdb_id when deduplicating merged catalogs and refactor ([878254c](https://github.com/Viren070/AIOStreams/commit/878254c12e7ef01a3fff75191b2e76e57c569b45))
* **constants:** update default auto play attributes ([689b8a2](https://github.com/Viren070/AIOStreams/commit/689b8a2dc3d40faaab2c113305c31d5c335dd6f2))
* **frontend:** add pading ([dae366c](https://github.com/Viren070/AIOStreams/commit/dae366c11ce0f87e2cd8387590965e5fb3d169f0))
* **frontend:** disable strict if yearMatching is disabled, improve descriptions ([#589](https://github.com/Viren070/AIOStreams/issues/589)) ([7bdfa82](https://github.com/Viren070/AIOStreams/commit/7bdfa82f8d4f2dac52c69cc321c18cadec6b21a2))
* **frontend:** provide textinput with manifest URL ([b0b5515](https://github.com/Viren070/AIOStreams/commit/b0b5515297d15c84e7d561c4068da001ca7f66a3)), closes [#517](https://github.com/Viren070/AIOStreams/issues/517)
* only set length requirement when cred is required ([7ee8342](https://github.com/Viren070/AIOStreams/commit/7ee834221d46cd6219d62a95b09f00d773c3c6d9))
* **parser/regex:** handle optional `a` after ddp for atmos([#561](https://github.com/Viren070/AIOStreams/issues/561)) ([a501b13](https://github.com/Viren070/AIOStreams/commit/a501b13d17389eba2f4a39e14bf5e30af6ab3b20))
* **parser:** dont use country handler ([304b032](https://github.com/Viren070/AIOStreams/commit/304b032de9e35c35e1a7980b26f14ff8dc89626c))
* **presets/comet:** update logo URL ([6b6f747](https://github.com/Viren070/AIOStreams/commit/6b6f747538b438fd83cfba8f9171111bf19817ae))
* **presets/nuviostreams:** correct label casing and add VixSrc entry to nuivo streams ([#592](https://github.com/Viren070/AIOStreams/issues/592)) ([395d65f](https://github.com/Viren070/AIOStreams/commit/395d65fa5fa93df77907c718a8061ed2231b28a8))
* **presets/stremthru-torz:** use correct default timeout env variable ([#579](https://github.com/Viren070/AIOStreams/issues/579)) ([56dc39f](https://github.com/Viren070/AIOStreams/commit/56dc39f42021b0b904ee18d5f25fe0fe8f6230de))
* **proxy:** handle errors safely ([dec001e](https://github.com/Viren070/AIOStreams/commit/dec001edeb5af72499b244f4e2f4369e173df4e0))
* skip catalog if requires extra that is not available ([403ca3e](https://github.com/Viren070/AIOStreams/commit/403ca3e1b57e043de923f685ceeef5a50d3be20e))

## [2.19.0](https://github.com/Viren070/AIOStreams/compare/v2.18.1...v2.19.0) (2025-12-17)


### Features

* add easynews search built-in addon ([7c5ea8a](https://github.com/Viren070/AIOStreams/commit/7c5ea8a58c61dd8cc5f80031cb2769e8c9ede728))
* add SeaDex preference support for anime streams ([#512](https://github.com/Viren070/AIOStreams/issues/512)) ([b4b6929](https://github.com/Viren070/AIOStreams/commit/b4b69291e601452799393fa57ced497bbe133ecc))
* add separate size filter for anime content ([#483](https://github.com/Viren070/AIOStreams/issues/483)) ([ff168cf](https://github.com/Viren070/AIOStreams/commit/ff168cf25594a5729a12b72583d8aebb033bc9fd))
* **metadata:** add FETCH_TRAKT_ALIASES env var to toggle Trakt alias fetching ([#543](https://github.com/Viren070/AIOStreams/issues/543)) ([a40bcc5](https://github.com/Viren070/AIOStreams/commit/a40bcc5844f56f810848f1da569ee0caad13dd36))
* **presets/stremthru-store:** add usenet option ([7c5ea8a](https://github.com/Viren070/AIOStreams/commit/7c5ea8a58c61dd8cc5f80031cb2769e8c9ede728))
* **proxy:** add connections limit, closes [#457](https://github.com/Viren070/AIOStreams/issues/457) ([7c5ea8a](https://github.com/Viren070/AIOStreams/commit/7c5ea8a58c61dd8cc5f80031cb2769e8c9ede728))
* **seadex:** add release group fallback matching ([#521](https://github.com/Viren070/AIOStreams/issues/521)) ([7ed51bc](https://github.com/Viren070/AIOStreams/commit/7ed51bc6f08c6f3cf7395f3a53c60ae39d441ada))


### Bug Fixes

* Avoid expensive user count when not exposing users anyway ([#547](https://github.com/Viren070/AIOStreams/issues/547)) ([1165371](https://github.com/Viren070/AIOStreams/commit/11653713c29b414383b5d16fecadc18c220eaf96))
* **builtins/easnews-search:** validate aiostreamsAuth if provided ([309928d](https://github.com/Viren070/AIOStreams/commit/309928de2cbdf07f4485f49d98421ac8ccf6cd9f))
* **builtins/easynews-search:** update nzb route to include filename ([c0a222f](https://github.com/Viren070/AIOStreams/commit/c0a222f19a5ab709b54e4726343ea5e17638f863))
* **builtins/newznab:** use available filename for proxied urls ([9e14ab2](https://github.com/Viren070/AIOStreams/commit/9e14ab27b94933ddf3c8a5acba6dbab68e82654b))
* **builtins:** add year only for movies in debrid addons search ([#539](https://github.com/Viren070/AIOStreams/issues/539)) ([36b5358](https://github.com/Viren070/AIOStreams/commit/36b5358623b3efaffd5dfaf0e5756ca102f7c059))
* **debrid:** capitalize TV category name for Usenet streams ([#538](https://github.com/Viren070/AIOStreams/issues/538)) ([d5f5611](https://github.com/Viren070/AIOStreams/commit/d5f561123f048f5161373df55a6fef1e85a4adac))
* force include season/ep in params for certain indexers ([1137195](https://github.com/Viren070/AIOStreams/commit/11371958f2ececa4103cd5947e901026154d3021))
* **frontend:** added missing space to proxy url ([#515](https://github.com/Viren070/AIOStreams/issues/515)) ([1e06ad9](https://github.com/Viren070/AIOStreams/commit/1e06ad987af8a9cd656fdea62560c9be7f81c743))
* improve logging for fetch failed errors ([b0950fe](https://github.com/Viren070/AIOStreams/commit/b0950fe9e04f009d69a029a553582507e4111723))
* optimise getUserCount by only using count, cherry picked from [#548](https://github.com/Viren070/AIOStreams/issues/548) ([7c5ea8a](https://github.com/Viren070/AIOStreams/commit/7c5ea8a58c61dd8cc5f80031cb2769e8c9ede728))
* **parser:** remove ind from filename before lang parsing if group, closes [#530](https://github.com/Viren070/AIOStreams/issues/530) ([7c5ea8a](https://github.com/Viren070/AIOStreams/commit/7c5ea8a58c61dd8cc5f80031cb2769e8c9ede728))
* **parser:** replace German umlauts with ASCII equivalents in normaliseTitle ([#525](https://github.com/Viren070/AIOStreams/issues/525)) ([f7c1124](https://github.com/Viren070/AIOStreams/commit/f7c1124ebccef46e70ea63c7c430e359604ad63f))
* passthrough precomputed seadex and stream expression matched from wrapped aiostreams ([eb704a4](https://github.com/Viren070/AIOStreams/commit/eb704a42c86af9705359f099d4c50ca54933225d))
* **seadex:** prevent matching by release group when there are streams matched by hash ([#534](https://github.com/Viren070/AIOStreams/issues/534)) ([3b3ec2b](https://github.com/Viren070/AIOStreams/commit/3b3ec2ba1e716d173244e4b30e6c160a7b2fa07f))

## [2.18.1](https://github.com/Viren070/AIOStreams/compare/v2.18.0...v2.18.1) (2025-11-29)


### Bug Fixes

* **presets/usenet-streamer:** correctly identify type and service ([58caf63](https://github.com/Viren070/AIOStreams/commit/58caf63d134feddb15e0c0fe2d350be66da652b1))
* remove length requirement on addonName ([2e7622e](https://github.com/Viren070/AIOStreams/commit/2e7622e1b24f88194445e470850d5416d82b3a08))

## [2.18.0](https://github.com/Viren070/AIOStreams/compare/v2.17.6...v2.18.0) (2025-11-28)


### Features

* add check owned option ([5434da5](https://github.com/Viren070/AIOStreams/commit/5434da5777c45a7c06e77ea3d9d70d6bd4da0bdc))
* allow excluding addons from deduplication ([44be565](https://github.com/Viren070/AIOStreams/commit/44be5657cb35f56e28ecf19c53a2566149adeb1a))
* allow providing nntp servers in stremio nntp service ([e92d68e](https://github.com/Viren070/AIOStreams/commit/e92d68e92528c28ab9997667328fefe7752222ef))
* **api/search:** add format param for name/description fields ([c0a6921](https://github.com/Viren070/AIOStreams/commit/c0a69215b1ba0d147ced321eaeb081c41a54a79a))
* **builtins:** search with background refresh ([ece56a2](https://github.com/Viren070/AIOStreams/commit/ece56a2da8647c362a1f3de6fe1792eede183c8e))
* **presets/aiostreams:** add custom addon options (library, passthrough etc.) ([c6d79c4](https://github.com/Viren070/AIOStreams/commit/c6d79c4898d08b1afc895d1c49a468467ff78ac4))
* **presets/nekoBt:** add preset ([e96fb95](https://github.com/Viren070/AIOStreams/commit/e96fb95151676aae073c77d2c34901dea88c37bc))
* **sel:** add message function ([6cd7fb5](https://github.com/Viren070/AIOStreams/commit/6cd7fb58aaa35521702d132456e44ab3b30e3693))
* **sel:** enable division and multiplication ([550d8d7](https://github.com/Viren070/AIOStreams/commit/550d8d77fbe129171695795fb29879cf55879947))
* support nzbUrl and archive url fields ([e92d68e](https://github.com/Viren070/AIOStreams/commit/e92d68e92528c28ab9997667328fefe7752222ef))
* update builtin addons to support stremio nntp ([e92d68e](https://github.com/Viren070/AIOStreams/commit/e92d68e92528c28ab9997667328fefe7752222ef))


### Bug Fixes

* add | as separator ([dd89372](https://github.com/Viren070/AIOStreams/commit/dd893725f1672b45b460c98d2182c02da83844a2))
* add CORS middleware to static file route ([5e6e134](https://github.com/Viren070/AIOStreams/commit/5e6e1340ad6a920ae3958f6591d71b1f41fe8c8d))
* **builtins/nab:** handle no title and empty channel ([7b77640](https://github.com/Viren070/AIOStreams/commit/7b776405e17cce39313cbdcf7253db504286ad2b))
* **debrid/usenet-stream:** use transformed params and dont set default start or limit ([d74c840](https://github.com/Viren070/AIOStreams/commit/d74c840a7753490b261bf1304280bd5071d3528d))
* filter out nzbs with failed status ([174e813](https://github.com/Viren070/AIOStreams/commit/174e81312769fd9dbd6ffe0b47ea64c282e4e5ef))
* **frontend:** filter out stremio-usenet and archive stream type in type select ([3c535ed](https://github.com/Viren070/AIOStreams/commit/3c535ed4f60c5421b8467711b4fb5f3ec4d7c6fe))
* pass intent field in service credentials ([47d7eb0](https://github.com/Viren070/AIOStreams/commit/47d7eb097f16e970750be23056e010d43b1f1cda))
* **presets/nzbhydra:** use value of checkOwned option ([c1b5c3c](https://github.com/Viren070/AIOStreams/commit/c1b5c3c4e71d9aad06503f5facc1282b7b0e4033))
* **presets/prowlarr:** add stremio nntp as supported service ([96e7c56](https://github.com/Viren070/AIOStreams/commit/96e7c566b629a5a15a9fda227a1a9d6211b640c7))
* remove min character requirement in addon name in catalog modification ([fd7c6d1](https://github.com/Viren070/AIOStreams/commit/fd7c6d1b673d08b88235fff50f8f8697dfb625a6))
* **sel:** add stremio_nntp as valid service ([0ba11b1](https://github.com/Viren070/AIOStreams/commit/0ba11b17dd8f37bede8670c7cbabd8e1b090c8d2))
* **sel:** correct filter function syntax for stream message comparison ([86ae86a](https://github.com/Viren070/AIOStreams/commit/86ae86a2728c0c134539716aaf1050e72fddffde))

## [2.17.6](https://github.com/Viren070/AIOStreams/compare/v2.17.5...v2.17.6) (2025-11-23)


### Features

* add `private` sort criterion ([f04072b](https://github.com/Viren070/AIOStreams/commit/f04072b33903ed42af3941e066430a388941d803))
* add private torrent detection for stremthru torz  ([#499](https://github.com/Viren070/AIOStreams/issues/499)) ([32d2119](https://github.com/Viren070/AIOStreams/commit/32d21193b1d35a5fb31504cf45a706b4d620029d))
* **frontend/formatter:** add private switch to preview ([4bc2a88](https://github.com/Viren070/AIOStreams/commit/4bc2a88f9bc4971b3d60e9efe6ddc0b693e94106))
* **nab:** add pagination handling ([af79a18](https://github.com/Viren070/AIOStreams/commit/af79a18c6ae384d3e882ab96f27365c2f6500497)), closes [#489](https://github.com/Viren070/AIOStreams/issues/489)
* **parser:** use parsed languages from parse-torrent-title ([24d36a8](https://github.com/Viren070/AIOStreams/commit/24d36a8ae3e9876563f9eac6e8ef6fe5df899811))


### Bug Fixes

* add file store to handle long nzb urls ([4961014](https://github.com/Viren070/AIOStreams/commit/49610148cade3b69112a154d481ac266f8cdec1a))
* **frontend/services:** store modal values in local state ([abd802c](https://github.com/Viren070/AIOStreams/commit/abd802cc7449fbf7c9e4cf2cac4a28a13e86df81)), closes [#503](https://github.com/Viren070/AIOStreams/issues/503)
* **frontend:** make switch size responsive ([78eb16c](https://github.com/Viren070/AIOStreams/commit/78eb16c50ee389cb552cb0c4940db1d46d6ae29c))
* **frontend:** move addon modal outside of animate presence ([b925e04](https://github.com/Viren070/AIOStreams/commit/b925e04650ee156fe44738dc1954824d9adf1daf))
* **metadata:** add placeholder promise when imdbId is missing ([f607131](https://github.com/Viren070/AIOStreams/commit/f607131d339382091c64b534a108748c6a7ae05c)), closes [#497](https://github.com/Viren070/AIOStreams/issues/497)
* only allow absolute episode match when seasons has 1 or is empty ([3be5261](https://github.com/Viren070/AIOStreams/commit/3be526172d68a6bb8d04875bb711f1bd1a2345c0))
* only block proxying of nzbdav/altmount streams via built-in addons ([57bded3](https://github.com/Viren070/AIOStreams/commit/57bded3414ee1bbc1493060471c2b36f2870d3a1))
* only infer proxied attribute for nzbdav/altmount with built-in addons ([cf43d7f](https://github.com/Viren070/AIOStreams/commit/cf43d7f0a607284d364688c0e22d1167cc44176a))
* only use file info store when length exceeds certain amount ([6a5d38a](https://github.com/Viren070/AIOStreams/commit/6a5d38a797bf067002f2996c1d5f31330b73ce05))
* **presets/aiostreams:** allow leaving name empty ([c00ad25](https://github.com/Viren070/AIOStreams/commit/c00ad259fc1fd3953070f369f9649a2663f161cd)), closes [#491](https://github.com/Viren070/AIOStreams/issues/491)
* **presets/usenet-streamer:** add elf emoji to nzb status regex ([#504](https://github.com/Viren070/AIOStreams/issues/504)) ([dbe86ed](https://github.com/Viren070/AIOStreams/commit/dbe86edc92fc057536d2ef1e0c72707827eda72b))
* use shared normaliseTitle in filterer ([2e739bc](https://github.com/Viren070/AIOStreams/commit/2e739bc2775ef0db073484b58013c0b89ad04ea3))

## [2.17.5](https://github.com/Viren070/AIOStreams/compare/v2.17.4...v2.17.5) (2025-11-19)


### Bug Fixes

* **presets/newznab:** remove trailing space in Tabula Rasa URL ([#494](https://github.com/Viren070/AIOStreams/issues/494)) ([394b76b](https://github.com/Viren070/AIOStreams/commit/394b76b5b275fa23c45f8f043854a2c7bac70609))

## [2.17.4](https://github.com/Viren070/AIOStreams/compare/v2.17.3...v2.17.4) (2025-11-18)


### Bug Fixes

* **presets/newznab:** use correct url for usenet crawler ([04e7554](https://github.com/Viren070/AIOStreams/commit/04e7554349bbc0462cc11ef370908f019bd1dfcc))

## [2.17.3](https://github.com/Viren070/AIOStreams/compare/v2.17.2...v2.17.3) (2025-11-18)


### Features

* add memory lock ([e1a24dc](https://github.com/Viren070/AIOStreams/commit/e1a24dc392a87dcd4d7361fae4bb1f5cd370fa63))
* **frontend:** redesign marketplace ([94e747d](https://github.com/Viren070/AIOStreams/commit/94e747d0a78f16d4db30be1c12fc59236ff8a0d8))
* **metadata:** fetch from imdb suggestion data ([98c398b](https://github.com/Viren070/AIOStreams/commit/98c398ba4673e8ab9158ee825b48221c13fedf0a))
* **presets/*znab:** add search mode option with Both and remove force query search. ([78124bd](https://github.com/Viren070/AIOStreams/commit/78124bd802f101fa6dc16d9db8372c1a6d386ba6))


### Bug Fixes

* **frontend:** adjust layout for StaticTabs to fix issues on smaller screens ([90a83ed](https://github.com/Viren070/AIOStreams/commit/90a83ed06c374e6c6aa03b746315bd475cdc037d))
* **frontend:** adjust logo for installed addon card ([7cd5f11](https://github.com/Viren070/AIOStreams/commit/7cd5f116b8297b2d540660f125e30efc2adcfb10))
* **frontend:** ensure description is always rendered with MarkdownLite ([b4de155](https://github.com/Viren070/AIOStreams/commit/b4de1559820a22a3c92f48faa6fceb8f7d5e2a97))
* **frontend:** marketplace adjustments ([ca7c49b](https://github.com/Viren070/AIOStreams/commit/ca7c49b3b1f3aee084af1cc0e9fc24c2bb7e0c46))
* **frontend:** update label from 'Meta & Catalogues' to 'Metadata & Catalogs' ([da4d282](https://github.com/Viren070/AIOStreams/commit/da4d282dd38d728a3eda19b31b18e34be3923107))
* lower timeout for imdb data ([6b47487](https://github.com/Viren070/AIOStreams/commit/6b47487636ea18b7cd77be244ff8d889317cbc0c))
* **metadata/tmdb:** always check title and name in translation data ([c8af6c6](https://github.com/Viren070/AIOStreams/commit/c8af6c682f49e804d63dc58a03effcec8f2ad13e))
* parse fileIdx to prevent deduplication of different files within same torrent ([bec118c](https://github.com/Viren070/AIOStreams/commit/bec118c8c66bb54060b4bb89e354d1a27e6d27b6))
* **presets/usenet-streamer:** parse instant and triage status info ([1b4835d](https://github.com/Viren070/AIOStreams/commit/1b4835d25a7d1170cb30deec036a8f1e803ca6ad))
* **presets:** add missing constraints to timeout options ([a22bc9d](https://github.com/Viren070/AIOStreams/commit/a22bc9d836552b6d955d9427af75cef9de10e8e7))
* prevent duration being incorrectly parsed for builtin addons ([14fc584](https://github.com/Viren070/AIOStreams/commit/14fc584b2b88b852885e26632b936770e4409a81))
* replace umlaut characters with ASCII equivalents in cleanTitle ([#481](https://github.com/Viren070/AIOStreams/issues/481)) ([2b33aba](https://github.com/Viren070/AIOStreams/commit/2b33abab2612028b216ceb96f68e0bf09c60ef4f))
* update newznab url list ([e10702e](https://github.com/Viren070/AIOStreams/commit/e10702e9f8e5060866b7f8e931e3c4173e7b8b9e))
* use memory lock for metadata ([97f61ea](https://github.com/Viren070/AIOStreams/commit/97f61ea3224f4550e17b669e1565ca93d3b326e0))
* use select-with-custom for newznab url and hide some options in simple mode ([b01f135](https://github.com/Viren070/AIOStreams/commit/b01f135cff406227569af7bd2d3e5304a65882e5))

## [2.17.2](https://github.com/Viren070/AIOStreams/compare/v2.17.1...v2.17.2) (2025-11-11)


### Bug Fixes

* adjust scoring for file selection and add .iso as a valid video file extension ([2d918bc](https://github.com/Viren070/AIOStreams/commit/2d918bcf781115d174b758454cf034eb33f4059c))
* **builtins/prowlarr:** set limit value ([fc5674d](https://github.com/Viren070/AIOStreams/commit/fc5674d6b64061478ada8a2792cc281bf3ca604d))

## [2.17.1](https://github.com/Viren070/AIOStreams/compare/v2.17.0...v2.17.1) (2025-11-10)


### Features

* **builtin:** provide age in hours ([ed9a3f1](https://github.com/Viren070/AIOStreams/commit/ed9a3f14a69759a0465a9d044efcc872384ce9c6))
* **core/formatter:** add `ageHours` attribute to `stream` variable ([c590e91](https://github.com/Viren070/AIOStreams/commit/c590e918a865a8eddac6320577ed824438e4c4d0))
* **core/formatter:** implement short circuit for comparators ([5b16957](https://github.com/Viren070/AIOStreams/commit/5b16957411e232ce05e71bf014807f8c4788580d))
* make webdav credentials optional for nzbdav ([2ba2677](https://github.com/Viren070/AIOStreams/commit/2ba267746614f5dc750d2775f7eae991aeedcab9)), closes [#480](https://github.com/Viren070/AIOStreams/issues/480)


### Bug Fixes

* **builtins/torbox-search:** handle when age is string obtained via cache ([285d14f](https://github.com/Viren070/AIOStreams/commit/285d14ff212cada30ffa0bc738867122a9cbe2ad))
* **core/formatter:** ensure boolean attributes in stream variable ([dc9c7da](https://github.com/Viren070/AIOStreams/commit/dc9c7dae3612dbf4b67038915eb00ce383e73461))
* **core/formatter:** handle null property when getting error message ([32bbbd4](https://github.com/Viren070/AIOStreams/commit/32bbbd4bbc13b8694d6b0e92945b006d9423461d))
* **core/formatter:** only short-circuit when remaining operators are the same ([8184442](https://github.com/Viren070/AIOStreams/commit/8184442cce38319e52998480a7aa33cdea87a336))
* **debrid:** validate aiostreamsAuth during nzb check ([8f29d01](https://github.com/Viren070/AIOStreams/commit/8f29d017ba81cfd0ef60cb71e34767eea21cccaa))
* immediately throw if error during stat check is a 401 ([40e2893](https://github.com/Viren070/AIOStreams/commit/40e2893df502b84c2c663598a15deec97a32e3a1))
* **presets/usenet-streamer:** add bmc link ([daa31b7](https://github.com/Viren070/AIOStreams/commit/daa31b76d70fff0466c80a969f475c9628ca3904))
* **sel:** allow nzbdav and altmount in service function ([06c0f33](https://github.com/Viren070/AIOStreams/commit/06c0f33365b19a9e4cb2660bed5a419a3b126501))

## [2.17.0](https://github.com/Viren070/AIOStreams/compare/v2.16.7...v2.17.0) (2025-11-08)


### Features

* add age as filter menu, SEL function, and sort criteria ([1be0a5d](https://github.com/Viren070/AIOStreams/commit/1be0a5d9df473536a9d935b1c0ab941f643eaaa6))
* add previous type as suffix to queryType e.g. `anime.series` and migrate existing SEL ([a034bea](https://github.com/Viren070/AIOStreams/commit/a034bea2d9fa6b627e2ba39ecc154ac48fdd287d))
* allow logging in with aliases ([0eb7de4](https://github.com/Viren070/AIOStreams/commit/0eb7de41f30b94f286f943c146cbbf3531584514))
* **altmount:** add integration ([9ba07ae](https://github.com/Viren070/AIOStreams/commit/9ba07aef449bcd3e2bef17fd1d8ccd7dfc956391))
* **core/formatter:** add `seasonPack` attribute to `stream` ([b45e03c](https://github.com/Viren070/AIOStreams/commit/b45e03c3e25258a27dc4474006314a0a83b7dbb0))
* **core/formatter:** Add truncate(N) modifier ([#470](https://github.com/Viren070/AIOStreams/issues/470)) ([a951b9f](https://github.com/Viren070/AIOStreams/commit/a951b9f1590eb343b8f95af94582590fd581ef78))
* **debrid:** don't make proxy required and add public URL field for nzbdav/altmount ([d71d53c](https://github.com/Viren070/AIOStreams/commit/d71d53cc273a29c449edcc63b470f1ac991652fc))
* make exclude season packs option hidden ([8c39421](https://github.com/Viren070/AIOStreams/commit/8c394216765ae2bfbcd506d882d2f1881ed077b7))
* **nzbdav:** add initial integration ([1afc44a](https://github.com/Viren070/AIOStreams/commit/1afc44a752a0d0cb9314d78ca9e172b47d883a69))
* **presets/usenet-streamer:** add preset ([344c902](https://github.com/Viren070/AIOStreams/commit/344c902b38c4e0a9ed03f8803edcde5974b06d9e))
* **prowlarr:** add usenet support ([ffcff0c](https://github.com/Viren070/AIOStreams/commit/ffcff0c0f72d2048baeaaa735e4c88b0acafa660))


### Bug Fixes

* add back auth to nzbdav/altmount urls and restrict to built-in proxy ([b106cfd](https://github.com/Viren070/AIOStreams/commit/b106cfdc003566139be938cb7f3563ec5b665a7d))
* add CORS middleware to debrid and proxy routes ([ff8593c](https://github.com/Viren070/AIOStreams/commit/ff8593c8856b273b8bcd5cda6c2a965985bb56bc))
* allow redirects and remove auth from webdav url ([d4fcc50](https://github.com/Viren070/AIOStreams/commit/d4fcc501edf4719996e884789972b0b14b80fecb))
* **builtins:** ensure hash is in lowercase ([078ef3c](https://github.com/Viren070/AIOStreams/commit/078ef3c49d3769d155f2c9c8c41bb082b7e14fd2))
* **core/formatter:** handle semi-colons in english_name when converting to code ([5d2aef8](https://github.com/Viren070/AIOStreams/commit/5d2aef8cace6b677165489be75d201547de98b3a))
* **core/formatter:** remove trailing whitespace before truncating ([#476](https://github.com/Viren070/AIOStreams/issues/476)) ([dd7b723](https://github.com/Viren070/AIOStreams/commit/dd7b723aac9b0f4eeb1d8120c9d332cd2dcdff42))
* **debrid:** add auth for nzbdav/altmount via proxyHeaders ([b94ad20](https://github.com/Viren070/AIOStreams/commit/b94ad204d7b9d8c8ac995b6d0a5ee07a3c6b3e82))
* **debrid:** allow null value for storage in slot schema ([2c4ea05](https://github.com/Viren070/AIOStreams/commit/2c4ea0510e94ac0db4dc12565929bbb309c12d60))
* **debrid:** ensure cache is committed before returning playback link ([71b5d34](https://github.com/Viren070/AIOStreams/commit/71b5d34a255d5925237f4b3fd3c2ea650accb5e4))
* **debrid:** handle missing appropriate service for result type ([9693da8](https://github.com/Viren070/AIOStreams/commit/9693da8bc5265a8d3eb325d99f7d1751150df0bd))
* **frontend:** only show string based credential inputs in template loader ([a43fbec](https://github.com/Viren070/AIOStreams/commit/a43fbec0d95137a465dc3895586ea11b7fc8d99a))
* **metadata:** adjust schemas ([4a4aa40](https://github.com/Viren070/AIOStreams/commit/4a4aa403403abb0438ca556426a61807c8e66973))
* normalise headers to lowercase when proxifying streams ([15f3a9f](https://github.com/Viren070/AIOStreams/commit/15f3a9fde0126fd379f50707e5051220da91ed88))
* **nzbdav:** gracefully handle invalid proxy auth / other proxy errors ([ea9c4b9](https://github.com/Viren070/AIOStreams/commit/ea9c4b934053d0ac6fe0e2b69e68f9765821b4c7))
* **nzbdav:** improve error handling for NzbDAV API responses ([115fb45](https://github.com/Viren070/AIOStreams/commit/115fb45dbb4f57ce35a0e1efdcf93f4601abcaa6))
* **presets/usenet-streamer:** parse indexer ([88f14f5](https://github.com/Viren070/AIOStreams/commit/88f14f52fe24c98a36a39c998042622291e5f163))
* **prowlarr:** consolidate supported services in ProwlarrPreset ([3084e1f](https://github.com/Viren070/AIOStreams/commit/3084e1fd2e740095a509d2985328049745afb057))
* **proxifier:** remove auth in URLs when proxying ([b40c448](https://github.com/Viren070/AIOStreams/commit/b40c448b5c1bf288fe64a36feb45f9e2725ed06b))
* **proxy:** convert auth in URL to basic auth header ([45a3c00](https://github.com/Viren070/AIOStreams/commit/45a3c00db0e4722b252414fcec1ec2f5dce17bb9))
* update credential validation to respect required status ([9f16926](https://github.com/Viren070/AIOStreams/commit/9f16926850ca977169dd639cc3600da3a7b3f57a))
* update import path for CORS middleware ([7e84a49](https://github.com/Viren070/AIOStreams/commit/7e84a4909ed6b0d59f80d323d57833c0af223910))
* **wrapper:** pass through query params for resource requests ([ca1a825](https://github.com/Viren070/AIOStreams/commit/ca1a8252efcd2ce79be43cac2b64e2b4ed8555b8))

## [2.16.7](https://github.com/Viren070/AIOStreams/compare/v2.16.6...v2.16.7) (2025-11-02)


### Features

* add `episodes` to formatter ([a3c7288](https://github.com/Viren070/AIOStreams/commit/a3c7288b982b5196ec68b6640e30f067d7958c14))
* add `extension` attribute ([551a46f](https://github.com/Viren070/AIOStreams/commit/551a46f07134abcb32476522c3ef738e8581c51b))
* add `network`, `container`, `edition`, `remastered`, `repack`, `uncensored`, `unrated`, `upscaled`,  attributes to formatter ([b1dba0d](https://github.com/Viren070/AIOStreams/commit/b1dba0d24be9c28c3c1598fd2497689c795b2b9a))
* assume season is 1 in strict mode for season/episode matching when episode is present ([e464f7d](https://github.com/Viren070/AIOStreams/commit/e464f7d3e437476ffd44ac010e5b728be3131f59))
* **formatter:** add `formattedSeason` and `formattedEpisode` attributes ([e464f7d](https://github.com/Viren070/AIOStreams/commit/e464f7d3e437476ffd44ac010e5b728be3131f59))
* handle multi-season/episode files in season/episode matching ([e464f7d](https://github.com/Viren070/AIOStreams/commit/e464f7d3e437476ffd44ac010e5b728be3131f59))


### Bug Fixes

* always use tcp ([87667f1](https://github.com/Viren070/AIOStreams/commit/87667f16dbf44b374fc19198b03761b8ce7455c3))
* correctly handle empty languages for key value in sorter ([3989dde](https://github.com/Viren070/AIOStreams/commit/3989dde254be32f207d9ec9a9bdd00f9e5a66bcf))
* **debrid:** handle undefined files from stremthru in addMagnet ([cc243ed](https://github.com/Viren070/AIOStreams/commit/cc243edb1296f1a497c59e33c9f7331d152b7182))
* **formatter:** update light gdrive and prism formats to correctly display multi-season / episode files ([f1b8a7b](https://github.com/Viren070/AIOStreams/commit/f1b8a7b2fa75d78388da06f9543a379d4b803ba7))
* **parser/regex:** correctly escape slashes, and match bd for bluray ([c50611d](https://github.com/Viren070/AIOStreams/commit/c50611d88e25db20923b2b4db3a9ffdfb58747f7))
* **presets/streamfusion:** simplify config and allow disabling torrent providers ([76ddf4a](https://github.com/Viren070/AIOStreams/commit/76ddf4a725c2bad4f3d5709a15c322d739bb1169))
* **proxy:** filter out old connections ([950c3d0](https://github.com/Viren070/AIOStreams/commit/950c3d0680764f8e5c50396a354d56e0d8c39a2d))
* update deps ([a7cf7d1](https://github.com/Viren070/AIOStreams/commit/a7cf7d1e6f2f57e213a4cf96757e72d99b006e10))

## [2.16.6](https://github.com/Viren070/AIOStreams/compare/v2.16.5...v2.16.6) (2025-10-31)


### Bug Fixes

* increase timeout on tmdb validation and improve error messages ([5e34d55](https://github.com/Viren070/AIOStreams/commit/5e34d551a5fe737e125b49ad26ebf8058b119c33))

## [2.16.5](https://github.com/Viren070/AIOStreams/compare/v2.16.4...v2.16.5) (2025-10-29)


### Bug Fixes

* **presets/streamasia:** update version ([141771c](https://github.com/Viren070/AIOStreams/commit/141771c305dd348de546d6db1b5c4eef22b25520))

## [2.16.4](https://github.com/Viren070/AIOStreams/compare/v2.16.3...v2.16.4) (2025-10-27)


### Features

* add dynamic checkpoint extraction for exit conditions ([8ce12cd](https://github.com/Viren070/AIOStreams/commit/8ce12cd94cfd610c1758d878a26acdabfedbd082))


### Bug Fixes

* add parsedFile in search api result ([373286b](https://github.com/Viren070/AIOStreams/commit/373286be67a536304e76017f636e38998faf3a8c))
* improve IP handling in user data via schema and middleware ([#461](https://github.com/Viren070/AIOStreams/issues/461)) ([deb6b58](https://github.com/Viren070/AIOStreams/commit/deb6b58a131d7a4203eeeecdb2d4ddf0474278f6))
* invalidate stream cache entry if search only produces errors ([5083b06](https://github.com/Viren070/AIOStreams/commit/5083b0607dc352ce034fbde8b427dc7f5387f282))
* **presets/streamasia:** default to 0 hidden kisskh catalogues & update version to 1.3.4 ([e9a9cc2](https://github.com/Viren070/AIOStreams/commit/e9a9cc275a226ac8a4c751d97c997819011f2878))
* remove .iso from non video files list ([a2a1946](https://github.com/Viren070/AIOStreams/commit/a2a19463ed19b718329f21d4cb739908463b9feb))

## [2.16.3](https://github.com/Viren070/AIOStreams/compare/v2.16.2...v2.16.3) (2025-10-26)


### Features

* remove background processing ([26d1181](https://github.com/Viren070/AIOStreams/commit/26d1181627060f3b704427a7fe4cbd6ff015c376))


### Bug Fixes

* **builtins:** processing adjustments ([e435f1c](https://github.com/Viren070/AIOStreams/commit/e435f1c7bdd6189ae8ebb4c57d53a0325a241674))
* improve processing of torrents and nzbs ([099cd62](https://github.com/Viren070/AIOStreams/commit/099cd62ca82ef2468e524685509845cce93f3055))

## [2.16.2](https://github.com/Viren070/AIOStreams/compare/v2.16.1...v2.16.2) (2025-10-25)


### Bug Fixes

* **frontend:** provide initialUuid, adjust start setup button text when logged in ([852ba9c](https://github.com/Viren070/AIOStreams/commit/852ba9c485e16091501bcccf93f8df6d2464eace))
* improve patterns for detecting 2 titles ([5812346](https://github.com/Viren070/AIOStreams/commit/5812346da5a6e72fe4537db84bdd8448934a7973))
* normalise redirect url when extracting infohash ([c8cce41](https://github.com/Viren070/AIOStreams/commit/c8cce4176a0eb09a44edc8dc1a6db84c5fff6c13))
* parse size strings using bytes library for accurate size conversion ([108099b](https://github.com/Viren070/AIOStreams/commit/108099b30da62c01e90d985db870937471266337))
* **presets/sootio:** update for http providers ([297c4c0](https://github.com/Viren070/AIOStreams/commit/297c4c068bd1ea79a1b877eea4d3f6774e0bfaf1))
* update ip fields to accept any string ([4a25c1a](https://github.com/Viren070/AIOStreams/commit/4a25c1aee10477895486cfb55b06e211bc43a961)), closes [#453](https://github.com/Viren070/AIOStreams/issues/453)

## [2.16.1](https://github.com/Viren070/AIOStreams/compare/v2.16.0...v2.16.1) (2025-10-23)


### Features

* add strict filtering option for year matching ([9818513](https://github.com/Viren070/AIOStreams/commit/98185137bae95676d1a8da2f15bcfdbfe2ff42c9))
* add strict mode to season/episode matching ([703e284](https://github.com/Viren070/AIOStreams/commit/703e284e0a21e8fc43292a8524ff202f27c25a29))
* **metadata/tmdb:** use original titles from response and refactor alternative title fetching ([3f97c6f](https://github.com/Viren070/AIOStreams/commit/3f97c6f1e81e46dd4ba42cca57475f52d6ecbf35)), closes [#442](https://github.com/Viren070/AIOStreams/issues/442)
* **templates:** add auto updating of external templates, allow overriding builtin/custom templates through imports, caching ([d6b9657](https://github.com/Viren070/AIOStreams/commit/d6b965738755ab8fa91c3e487ca473f7cc58970f))


### Bug Fixes

* **builtins/newznab:** update url hash after proxying ([236935d](https://github.com/Viren070/AIOStreams/commit/236935d923e856212e5283ca20e8e8f8fff1b69b))
* correctly handle fallback of seasonEpisode ([6a5e26d](https://github.com/Viren070/AIOStreams/commit/6a5e26dc29af5b5c9ea4c65f55078b586f5126f2))
* handle & in title normalisation/cleaning ([e91307b](https://github.com/Viren070/AIOStreams/commit/e91307b39d6cf7c38c8f2f22b0ca24feb535af23))
* improve detection of separators in title preprocessing ([90bbe8b](https://github.com/Viren070/AIOStreams/commit/90bbe8b5977487367f93d01810b5fc76f858ae16))
* improve handling of title matching ([3fa7bc7](https://github.com/Viren070/AIOStreams/commit/3fa7bc757dd1f68c93a33da8298a5f7450570920)), closes [#441](https://github.com/Viren070/AIOStreams/issues/441)
* improve logging of errors during public ip retrieval ([d29d268](https://github.com/Viren070/AIOStreams/commit/d29d268b869aaf9d8a2b7f03e12fc95ca18a5314))
* improve tmdb validation behaviour ([cb3c143](https://github.com/Viren070/AIOStreams/commit/cb3c14348af894118c9b1b2a17f201aa69d6e43c))
* **metadata:** don't use tvdb id mapping for movies and only use cinemetaData.released when necessary ([86e65e7](https://github.com/Viren070/AIOStreams/commit/86e65e71ae5f1427a81d8d030440c22bf5ee0920))
* **metadata:** parse and format release date from cinemetaData if available ([d8b6460](https://github.com/Viren070/AIOStreams/commit/d8b6460dccffa92d78174c1f4119c215193f7810))
* only apply excludeSeasonPacks option to series type ([d9730a0](https://github.com/Viren070/AIOStreams/commit/d9730a0f330ffeab057d021cb430d3e04f86fb94))
* replace certain characters with spaces ([533e477](https://github.com/Viren070/AIOStreams/commit/533e477da99113bf67b0c1777cb625e5fa8ba7e8))

## [2.16.0](https://github.com/Viren070/AIOStreams/compare/v2.15.4...v2.16.0) (2025-10-20)


### Features

* add "Are You Still there?" workaround ([#431](https://github.com/Viren070/AIOStreams/issues/431)) ([5ddd111](https://github.com/Viren070/AIOStreams/commit/5ddd111ec04238f9b97a695252d406aee8214e36))
* add debrid-starter template ([a3d00e0](https://github.com/Viren070/AIOStreams/commit/a3d00e0be7465f4724eca2fd461fbcb80d35b850))
* add digital release filter to miscellaneous filter tab ([2bd98ea](https://github.com/Viren070/AIOStreams/commit/2bd98ea6f95f8b95f9481610131d7d4b2a2f0429)), closes [#280](https://github.com/Viren070/AIOStreams/issues/280)
* add exclude season packs option ([4c7b28d](https://github.com/Viren070/AIOStreams/commit/4c7b28d7448f3f129cd8eecd9b0f677f0f60d87a))
* add regexes from custom/built-in templates to trusted regexes. ([feddab6](https://github.com/Viren070/AIOStreams/commit/feddab63a235b6faaa48dcacf0168c27bf07be95))
* add template system ([#438](https://github.com/Viren070/AIOStreams/issues/438)) ([481338a](https://github.com/Viren070/AIOStreams/commit/481338afa3f3b3d633950838f0382133c43aa2b2))
* **core/formatters:** add `rbytes`, `rbytes10`, `rbytes2` number modifiers for rounded bytes formatting ([edc771c](https://github.com/Viren070/AIOStreams/commit/edc771c0ec1fd9fabb7813b9d7841ebc462c1393))
* filter out movie results with season/episode info ([d475ae6](https://github.com/Viren070/AIOStreams/commit/d475ae6ea22d019380ec0adc2e61f72d8c7bb369))
* **frontend:** allow importing templates in install menu ([6ef0ae1](https://github.com/Viren070/AIOStreams/commit/6ef0ae10e0004de8164e507a1d29a26c18e44067))
* **frontend:** allow more extensive markdown (bold, itallics, bullet points, new lines) ([21458ca](https://github.com/Viren070/AIOStreams/commit/21458ca447a198f94fa4cd7bbb886f06d6211808))
* **templates:** add setToSaveInstallMenu option set to true by default ([924a85a](https://github.com/Viren070/AIOStreams/commit/924a85ae78ac31f73ca49a1f18084e9e36d1df68))
* **templates:** add version field to templates ([21458ca](https://github.com/Viren070/AIOStreams/commit/21458ca447a198f94fa4cd7bbb886f06d6211808))
* **templates:** allow importing several templates at once. ([21458ca](https://github.com/Viren070/AIOStreams/commit/21458ca447a198f94fa4cd7bbb886f06d6211808))
* **templates:** allow specifying ID and handle overwriting existing templates during import ([e43e9ad](https://github.com/Viren070/AIOStreams/commit/e43e9adad84dea0615de8404d097cf7fe4fee107))
* **templates:** improve ui and fix ID generation ([4fb44be](https://github.com/Viren070/AIOStreams/commit/4fb44be97ff8f7302db60f113e92be4515b791cf))
* **templates:** load existing user data values when loading templates ([21458ca](https://github.com/Viren070/AIOStreams/commit/21458ca447a198f94fa4cd7bbb886f06d6211808))
* **templates:** store imported templates in local storage and show in list with confirmation dialog showing metadata ([21458ca](https://github.com/Viren070/AIOStreams/commit/21458ca447a198f94fa4cd7bbb886f06d6211808))
* **templates:** use PasswordInput for password inputs. ([21458ca](https://github.com/Viren070/AIOStreams/commit/21458ca447a198f94fa4cd7bbb886f06d6211808))


### Bug Fixes

* **anime-database:** force refresh on failure during load ([bc23628](https://github.com/Viren070/AIOStreams/commit/bc23628890ba6d5aa77d93e4e738de27b3fc3fdf))
* **builtins/torbox-search:** handle null title ([e0bae60](https://github.com/Viren070/AIOStreams/commit/e0bae60a817737c2da2a7c3e4e9745a88a9b8163))
* **debrid:** update error message for missing file link ([413bb59](https://github.com/Viren070/AIOStreams/commit/413bb5953a7d5146f653686162de359bfdb856c8))
* **debrid:** use toUrlSafeBase64 for encoding fileInfo in playback URL ([69d24f2](https://github.com/Viren070/AIOStreams/commit/69d24f287655f5f9bbbdd9176a2bf014ba4d268c)), closes [#433](https://github.com/Viren070/AIOStreams/issues/433)
* **frontend/templates:** enable selected services ([bda2c61](https://github.com/Viren070/AIOStreams/commit/bda2c61792752a54ba310fcc79a91e78d14099a0))
* **frontend/templates:** handle optional input values ([56a02f9](https://github.com/Viren070/AIOStreams/commit/56a02f97ce3d495438fc8f279765c4f6b1b20dc0))
* **frontend/templates:** improve validation and warning tooltip ([b273402](https://github.com/Viren070/AIOStreams/commit/b273402efa78f51d618f1de646026a2b8cffcf0a))
* **frontend:** automatically filter out unavailable/disabled presets in templates ([18807bd](https://github.com/Viren070/AIOStreams/commit/18807bd10534f7662fe342cfce9645e928707744))
* **frontend:** set addonDescription to undefined when falsy ([af67ca8](https://github.com/Viren070/AIOStreams/commit/af67ca8f87a14c59a814e4f8205bfd5ebefeb98b))
* **frontend:** throw error when importing template through config import ([78662c8](https://github.com/Viren070/AIOStreams/commit/78662c8dc949ddb350cd94f8250f73a9cbdcdb23))
* **frontend:** validate template schema with zod ([3e4f23a](https://github.com/Viren070/AIOStreams/commit/3e4f23a443660e060bd4cbfa4f2d0500f5192e0a))
* increase timeout for rpdb ([2ce87e4](https://github.com/Viren070/AIOStreams/commit/2ce87e40c505c0a70fccb1b955277e01ae390165))
* **metadata/tvdb:** handle season result ([c6f92ab](https://github.com/Viren070/AIOStreams/commit/c6f92ab6b4a2df4726883f45d0b4ad7b59e7e732))
* **presets/streamfusion:** add option to disable public torrent cache server ([982567f](https://github.com/Viren070/AIOStreams/commit/982567f28d4475d0fd00898af466456bd4c57d3a))
* **proxy:** make proxied nzb URLs static ([f8847bf](https://github.com/Viren070/AIOStreams/commit/f8847bfd195a679a03b31ae36f04693de64ac23f))
* update default timeout value from 5000ms to 7000ms ([58fbbf1](https://github.com/Viren070/AIOStreams/commit/58fbbf1c56ba923d6f9168a6d84c88a9022f4f39))
* use esm import paths ([a2f46a6](https://github.com/Viren070/AIOStreams/commit/a2f46a6c6e9dec7b49f45d47af00d6b4b3900f45))
* use zod prettifyError function to format Zod errors ([3e4f23a](https://github.com/Viren070/AIOStreams/commit/3e4f23a443660e060bd4cbfa4f2d0500f5192e0a))

## [2.15.4](https://github.com/Viren070/AIOStreams/compare/v2.15.3...v2.15.4) (2025-10-13)


### Bug Fixes

* **builtins/prowlarr:** make guid optional ([b85b8ad](https://github.com/Viren070/AIOStreams/commit/b85b8adb7966f56b91b5055b5fc10db6ee843d64))

## [2.15.3](https://github.com/Viren070/AIOStreams/compare/v2.15.2...v2.15.3) (2025-10-13)


### Bug Fixes

* **debrid:** adjust scoring logic for file selection based on season and episode presence ([7f3faf7](https://github.com/Viren070/AIOStreams/commit/7f3faf70232e6f425de8a0e40acd31b433c45541))
* **presets/newznab:** use correct env var name in proxyAuth description ([0790cf3](https://github.com/Viren070/AIOStreams/commit/0790cf327df641da6f0be485004bb978745f758c))
* remove length requirement on addonPassword ([9cb2202](https://github.com/Viren070/AIOStreams/commit/9cb2202804028a3cce03a234fd940e7ed3db2086))

## [2.15.2](https://github.com/Viren070/AIOStreams/compare/v2.15.1...v2.15.2) (2025-10-12)


### Bug Fixes

* add logging of headers ([65de9c6](https://github.com/Viren070/AIOStreams/commit/65de9c6089b04c71c8a7400cc7069ab2078cf345))
* **presets/subsource:** use password type for api key ([27ab37b](https://github.com/Viren070/AIOStreams/commit/27ab37b0441ee0958a258caf82b4a8fcfaf065fa))
* **proxy:** remove all hop-by-hop headers ([3d6f36c](https://github.com/Viren070/AIOStreams/commit/3d6f36cfcc57ba8c60d3d26bd2cdfed2992003e0))
* **proxy:** remove certain headers ([bdb79ae](https://github.com/Viren070/AIOStreams/commit/bdb79aec000807468f4154c6299f9fc5819331de))
* **proxy:** remove public url field for built-in proxy ([2569f70](https://github.com/Viren070/AIOStreams/commit/2569f70960149798acf7251c62bc0548431e3e9f))

## [2.15.1](https://github.com/Viren070/AIOStreams/compare/v2.15.0...v2.15.1) (2025-10-12)


### Bug Fixes

* **frontend:** clear uuid and password on log out ([ed840bd](https://github.com/Viren070/AIOStreams/commit/ed840bd541bc6225ec12a3ff13a6f1dd8aedc84b))
* improve zod error handling during stream selection ([98f3d02](https://github.com/Viren070/AIOStreams/commit/98f3d0203d559072ce5f55e3b7b50caeea1dbaf3))
* **proxy:** improve auth validation during validity check ([29dd38d](https://github.com/Viren070/AIOStreams/commit/29dd38d4820004a49e8af47c68b131beafca9fb4))
* **proxy:** trim ip response ([ba97977](https://github.com/Viren070/AIOStreams/commit/ba979778d284e07d735339f64dec26fac30630d6))
* validate public IP response ([3d08959](https://github.com/Viren070/AIOStreams/commit/3d089591215c5c62132fd74f15b7c9106d23a52a))

## [2.15.0](https://github.com/Viren070/AIOStreams/compare/v2.14.3...v2.15.0) (2025-10-12)


### Features

* add built-in proxy ([4fdc691](https://github.com/Viren070/AIOStreams/commit/4fdc691362d9629307452153e0c8aaf3399fe2ba))
* add cache and play ([c11583e](https://github.com/Viren070/AIOStreams/commit/c11583e14aefc9c77b20fe86497985132e258186))
* add similarity threshold setting for title matching ([c5c10c1](https://github.com/Viren070/AIOStreams/commit/c5c10c12fff09adf16a89d9324300e8908495487))
* adjust default sort order ([c820ff5](https://github.com/Viren070/AIOStreams/commit/c820ff5bfa1ef0fb006da629eec85be135f05813))
* allow built-in addons to bypass title matching when needed ([19c4ca1](https://github.com/Viren070/AIOStreams/commit/19c4ca10aa5b4b004a38f72b7cabf19a9cd636cf))
* **frontend:** redesign about menu ([750ebc1](https://github.com/Viren070/AIOStreams/commit/750ebc1f42c03e4bbbfc3f4f7e1dca20e55ad06c))
* **frontend:** show proxy menu in simple mode but remove proxy controls ([01f1c4f](https://github.com/Viren070/AIOStreams/commit/01f1c4f6d90bde7dfbfc4eba124acbc18df38b20))
* **prowlarr:** add indexer env var to limit indexer options and only use torrent protocol indexers ([cc37356](https://github.com/Viren070/AIOStreams/commit/cc37356683e8d3b6735406e79aa5d06bba363dfe))
* **prowlarr:** allow customising indexers in config, remove indexer env var ([6c4c87b](https://github.com/Viren070/AIOStreams/commit/6c4c87ba81da76108d5aa8ceee9fe326b6427ff3))
* **proxy:** cache public IP and improve connection tracking accuracy ([0f575fb](https://github.com/Viren070/AIOStreams/commit/0f575fbc53c2a310941124b49561dd199029fdb5))
* **proxy:** improve user connection tracking with active and historical stats and encryption ([e3dfa23](https://github.com/Viren070/AIOStreams/commit/e3dfa23cccd409a250b3be6604080ab9a138ef8d))
* show unconfigured addons in marketplace with a disabled flag. ([079240b](https://github.com/Viren070/AIOStreams/commit/079240bb18eeed72c98940422b9fe746379a456c))
* use lock during debrid resolve ([c038492](https://github.com/Viren070/AIOStreams/commit/c038492733fa757d383c7caac08af361f6f82f18))


### Bug Fixes

* add confirmed property to BaseFile ([4fc8475](https://github.com/Viren070/AIOStreams/commit/4fc8475722cdf8b120eaf1acd55d25594ace5005))
* adjust timeouts for metadata ([8cc6399](https://github.com/Viren070/AIOStreams/commit/8cc639983bc4797c74d074d5bf843284cd85eb8c))
* always use year from tmdb or tvdb ([b9a2f3c](https://github.com/Viren070/AIOStreams/commit/b9a2f3cd1473c4b10aa7e1a47ef1c11f0f7a1984))
* **builtins/newznab:** make proxy auth optional ([3fb3014](https://github.com/Viren070/AIOStreams/commit/3fb301445a7eadbe2f1b1b8c8ad49d98092bb150))
* **builtins/prowlarr:** add params to cache key ([a796a6c](https://github.com/Viren070/AIOStreams/commit/a796a6c8dc054b4235c2fac0d067984ded14c7d0))
* **builtins/prowlarr:** use prefetched indexers for preconfigured instance ([8c12644](https://github.com/Viren070/AIOStreams/commit/8c12644e07220a18fed737797e4ec30f2929ddca))
* change default timeout to 5000 ([d7e364a](https://github.com/Viren070/AIOStreams/commit/d7e364a09872c233a2e205b0cd2b8291f31e90d8))
* handle empty seederRangeTypes ([727e42d](https://github.com/Viren070/AIOStreams/commit/727e42d873682d37eba92a9c0d919143d6fdb264))
* **presets/debridio-tv:** add 24/7 to channel list ([3eae246](https://github.com/Viren070/AIOStreams/commit/3eae246e4121d45faad237149dbb9000b079e9c2))
* **presets/jackett:** hide Jackett URL and API Key fields in simple mode when preconfigured ([8c2ffbd](https://github.com/Viren070/AIOStreams/commit/8c2ffbd69c0aa70f536354d1e3cd4755c4f23642))
* **presets/newznab:** add series and anime to media types option and pass mediaTypes to Addon ([406d113](https://github.com/Viren070/AIOStreams/commit/406d1130d90022e5d6f55eca5ba77484265a7fd2))
* **presets/opensubtitles-v3-plus:** update languages array to match upstream ([84dbede](https://github.com/Viren070/AIOStreams/commit/84dbede718ff4d79b76097d15a4c54c7e7a54382)), closes [#427](https://github.com/Viren070/AIOStreams/issues/427)
* **presets/prowlarr:** hide custom url fields when preconfigured in simple mode ([f7abf12](https://github.com/Viren070/AIOStreams/commit/f7abf125bd2af770561e7bde0172d811ca159657))
* **presets/prowlarr:** only use indexer option when its an array for preconfigured prowlarr instance ([ed852dd](https://github.com/Viren070/AIOStreams/commit/ed852dd925bbbf42d619011f6864fe82b88e48b6))
* **presets/sootio:** update config generation with multi-service support, update supported services ([b2dbb84](https://github.com/Viren070/AIOStreams/commit/b2dbb8484e4beb7bfeef6066913c9de839edbcab))
* **presets/sootio:** use undefined serviceIds for overriden URLs ([b9aa6f3](https://github.com/Viren070/AIOStreams/commit/b9aa6f39768065848a0987d97382857fef65aab0))
* **presets/subsource:** add apiKey and types to config and manifest generation ([678fe5c](https://github.com/Viren070/AIOStreams/commit/678fe5c2ac30c1c4e0a5e03b13b5db0792fc26d1))
* **presets/torbox:** improve parsing of your media catalogue streams ([a7c7012](https://github.com/Viren070/AIOStreams/commit/a7c701264948aadcb8119daf86a794a51e8d3bf2))
* **presets/zilean:** hide url field in simple mode ([c74b56b](https://github.com/Viren070/AIOStreams/commit/c74b56b8daa948af8233243521d45b5167613338))
* **prowlarr:** add debug logs and fetch after db init ([ef20218](https://github.com/Viren070/AIOStreams/commit/ef20218cd591436624323440fe5b2ae2d207f1aa))
* **prowlarr:** use enum for protocol and add debug log ([cf767af](https://github.com/Viren070/AIOStreams/commit/cf767af645acced2428fe9a306cacd97fa6510e2))
* **proxy:** follow redirects ([95b5201](https://github.com/Viren070/AIOStreams/commit/95b5201eb443cbb6d8914f031e7b669676b53457))
* **proxy:** sanitise upstream headers ([078b41c](https://github.com/Viren070/AIOStreams/commit/078b41caaf4e989a57507cea2d4f81bb617d8536))
* **proxy:** use correct url and improve logs ([7ae0ed6](https://github.com/Viren070/AIOStreams/commit/7ae0ed65d42da1bde0857afad30662f0f44eeb48))
* rename showInNoobMode to showInSimpleMode ([8251171](https://github.com/Viren070/AIOStreams/commit/825117108072e357a8c918210ab0abd0c4ad5533))
* update timeout field names to include units (ms) ([97da7c0](https://github.com/Viren070/AIOStreams/commit/97da7c00db0f47e79c70889797eb4761023cbcc6))
* use partial_ratio scorer in builtin addon title matching ([1957def](https://github.com/Viren070/AIOStreams/commit/1957def81942c0c345db38b36d38e8e797b85717))

## [2.14.3](https://github.com/Viren070/AIOStreams/compare/v2.14.2...v2.14.3) (2025-10-04)


### Bug Fixes

* improve regex parser ([#419](https://github.com/Viren070/AIOStreams/issues/419)) ([e67d286](https://github.com/Viren070/AIOStreams/commit/e67d2866ffbe56a97434bc4877553ce0191224d9))
* set default value of store to undefined ([2d488c1](https://github.com/Viren070/AIOStreams/commit/2d488c15994b3ed6708deb9b7fa391e53bcebee2))


### Performance Improvements

* improve playback link generation and cache writes ([7770bb1](https://github.com/Viren070/AIOStreams/commit/7770bb18d51bd9840ea34d60891536bfd878d43f))

## [2.14.2](https://github.com/Viren070/AIOStreams/compare/v2.14.1...v2.14.2) (2025-10-02)


### Bug Fixes

* add mediaTypes to more stream addons ([2aa2886](https://github.com/Viren070/AIOStreams/commit/2aa2886ba5692f71f2be938e46cbb5207635fd27))
* **debrid:** improve error handling and file selection ([9b84e89](https://github.com/Viren070/AIOStreams/commit/9b84e89cc1e90424b3e445cce214a1cedc347c3c))
* increase Redis timeout ([b8ad764](https://github.com/Viren070/AIOStreams/commit/b8ad7641b0a4bfabf9ca869c6c62793987273cba))
* **presets/torbox:** adjust extraction of cache status and infohash ([309e655](https://github.com/Viren070/AIOStreams/commit/309e6556dd50a6d5d95fc90c901c3dbc0c6f150c))

## [2.14.1](https://github.com/Viren070/AIOStreams/compare/v2.14.0...v2.14.1) (2025-09-30)


### Features

* add debug logs to ip middleware ([36d0464](https://github.com/Viren070/AIOStreams/commit/36d04644efaa1f808bcebd9735b97dcdae8e3b2b))
* add use multiple instances option to built-in addons ([d400db8](https://github.com/Viren070/AIOStreams/commit/d400db8c40a42b77fdb62ddc1bf9444ccc5b3a24))
* allow customising playback link validity and store ([a31c160](https://github.com/Viren070/AIOStreams/commit/a31c1600049d3f99d29d148108b8953b4eb40100))

## [2.14.0](https://github.com/Viren070/AIOStreams/compare/v2.13.3...v2.14.0) (2025-09-29)


### Features

* add `allAddons` variable to dynamic exit condition and add placeholder exit conditions ([b7280a9](https://github.com/Viren070/AIOStreams/commit/b7280a97eb34fb0ea6660f563f263885a53e3244))
* add `queriedAddons` and `queryType` to exit conditions and improve descriptions ([a09a03c](https://github.com/Viren070/AIOStreams/commit/a09a03c1ef7ff022a04510088d3ccefb52b5cfa0))
* add dynamic fetching strategy with redesigned strategy card and fix parallel groups ([48dbadd](https://github.com/Viren070/AIOStreams/commit/48dbaddf67acd3c028f0218e7e61ba74ffcb71c7)), closes [#410](https://github.com/Viren070/AIOStreams/issues/410)
* allow limiting certain addons to specific media types ([59e611a](https://github.com/Viren070/AIOStreams/commit/59e611aebbac7e3ac5b8f5773b74f208598d9c09))
* **builtins:** add support for using alternative titles in scraping ([4f4b044](https://github.com/Viren070/AIOStreams/commit/4f4b04495b0d31b9292efe8598465356b160c8ad))
* make redis store optional for rate limiting ([b47c293](https://github.com/Viren070/AIOStreams/commit/b47c293fd3e8a715277a2b8876a60de6a5c116ee))
* **sel:** enable the `in` operator ([6a10f7c](https://github.com/Viren070/AIOStreams/commit/6a10f7c623b527e6c7dc9aff8927e002e6a504f8))
* use urlsafe encoded configs, add requiredFields, adjust playback URL handling, and sql cache store. ([9a9d3d2](https://github.com/Viren070/AIOStreams/commit/9a9d3d2775965dca6854d98c78fb25ca2d622e12))


### Bug Fixes

* add debug logs to redirect handling and follow additional redirects ([5e3f6fb](https://github.com/Viren070/AIOStreams/commit/5e3f6fb188b65d8ecd536252baaf2377f5aaa0e7))
* add error handling for URL parsing in Proxifier class ([6e0e6f5](https://github.com/Viren070/AIOStreams/commit/6e0e6f587bc2bebb865bf7b33608a1e5efd20304))
* adjust key for metadata lock ([028e772](https://github.com/Viren070/AIOStreams/commit/028e77288b6e9c09e0d95941d29ee512473fe86d))
* adjust lock, refactor retry operations, remove minimum length requirement for condition, increase max length for conditions to 3000 ([136ca58](https://github.com/Viren070/AIOStreams/commit/136ca58cea4cfea70811c41698e9ef610feb1087))
* always validate dynamic addon fetching condition when enabled ([778bbf7](https://github.com/Viren070/AIOStreams/commit/778bbf7cc8d8e7acb338c876e9dfd113541116e4))
* cache adjustments ([8772ab7](https://github.com/Viren070/AIOStreams/commit/8772ab706e5d15dc067db70bf2c622559e2952c6))
* default catalogs to empty array to allow manifests without catalogs ([d5f4c93](https://github.com/Viren070/AIOStreams/commit/d5f4c9352183d547e84ff7dc95b7d4fc7adc3ec3))
* fix filtering of null/undefined attributes ([5313969](https://github.com/Viren070/AIOStreams/commit/53139697f9ffd2593928fef1d0cf7eb0701d43b1))
* handle unknown resolution in prism formatter ([97bd672](https://github.com/Viren070/AIOStreams/commit/97bd6728a8c1dda548e6dc50ed772cffc981e393))
* handle zod errors gracefully ([60fd28c](https://github.com/Viren070/AIOStreams/commit/60fd28cd72804a3398fe38ae93721d8c0af6aa54))
* improve error message for expression evaluation error ([37a9de3](https://github.com/Viren070/AIOStreams/commit/37a9de365743d1a4f7c2a847a3e69e50d3a2ee80))
* improve releaseGroup regex ([#403](https://github.com/Viren070/AIOStreams/issues/403)) ([2c9c887](https://github.com/Viren070/AIOStreams/commit/2c9c887fae4662189e3bce8b07cbf5ef3158e280))
* increase max length of group and dynamic addon fetching condition to 1500 ([f965b44](https://github.com/Viren070/AIOStreams/commit/f965b448d0d8fa420724aa09c2e4fc0d916a0973))
* increase ttl in metadata lock ([b30810a](https://github.com/Viren070/AIOStreams/commit/b30810a5e08d6e886bb0e694a5ae2bad568e14b1))
* **presets/mediafusion:** clean filename ([820a5e0](https://github.com/Viren070/AIOStreams/commit/820a5e0b064db1a0603467920b85cb5e2b3b5511))
* **presets/more-like-this:** update manifest generation ([1ca7f55](https://github.com/Viren070/AIOStreams/commit/1ca7f55eae1a12b614cd9550b8f23f7ccaf800e5))
* **presets/stremthru-store:** add Usenet stream type handling and info hash extraction ([aa3ae24](https://github.com/Viren070/AIOStreams/commit/aa3ae2478aa3ce632cb5bb782cd94c7ee5965d47))
* **presets/torbox:** handle Usenet stream type in hash extraction ([967cff2](https://github.com/Viren070/AIOStreams/commit/967cff29ac5ffd5cc71b1ca94c9c61e940cf237a))
* use correct cache key for tvdb token ([63aacd1](https://github.com/Viren070/AIOStreams/commit/63aacd1874c214bbb1e89220875745fb0136ab27))
* use fetchAndProcessAddons instead of fetchFromAddon in dynamic fetch strategy ([b0cddfc](https://github.com/Viren070/AIOStreams/commit/b0cddfcc8f9ebad1ef39812deda7bdf3eae9807e))

## [2.13.3](https://github.com/Viren070/AIOStreams/compare/v2.13.2...v2.13.3) (2025-09-26)


### Bug Fixes

* **debrid/utils:** allow season 1 with correct absolute episode to pass validation ([bd05313](https://github.com/Viren070/AIOStreams/commit/bd0531388897767507fad9265b2a8a9f0b059554))
* **metadata:** adjust timeouts ([7ec4774](https://github.com/Viren070/AIOStreams/commit/7ec4774151ee2aa6ca4fe2c1e1c3c864bebc9053))
* **presets/nzbhydra:** add force query search option to nzbhydra preset ([ab38242](https://github.com/Viren070/AIOStreams/commit/ab38242812124bda6004829accdd5d6b0c3f0166))

## [2.13.2](https://github.com/Viren070/AIOStreams/compare/v2.13.1...v2.13.2) (2025-09-26)


### Bug Fixes

* **builtins/znab:** make link field optional item schemas ([af4ce46](https://github.com/Viren070/AIOStreams/commit/af4ce46bbe4899e0841d71f45d15f46571e7397c))
* correct default value of STREMTHRU_STORE URL ([b5e1538](https://github.com/Viren070/AIOStreams/commit/b5e1538c466bcee16a98f132a86ce950d4330b3e))
* **debrid/stremthru:** add error handling and logging for no data response ([4b48fef](https://github.com/Viren070/AIOStreams/commit/4b48fef27b014b6fe49c3bff6e57a0efc252228e))
* don't filter out result with season of 1 if absolute episode matches ([85d1a14](https://github.com/Viren070/AIOStreams/commit/85d1a149986885b17688a67d5a594c06ec69c513))
* improve lock mechanism ([f6d5425](https://github.com/Viren070/AIOStreams/commit/f6d54254d13d4a7b848ace882793eefb6f7960dd))
* update English name for Romanian language entry ([a745ff2](https://github.com/Viren070/AIOStreams/commit/a745ff25da498412ca4f1c521cfa252002e7e166))

## [2.13.1](https://github.com/Viren070/AIOStreams/compare/v2.13.0...v2.13.1) (2025-09-26)


### Bug Fixes

* **debrid/stremthru:** handle undefined data ([9aa2303](https://github.com/Viren070/AIOStreams/commit/9aa230397f4a147efcb035a6d4263fa12349d65a))
* **http:** ensure proxyIndex defaults to 0 when no config is defined ([68196ae](https://github.com/Viren070/AIOStreams/commit/68196ae321d7e8fab9bf2893d77c59ed832330b1))
* **metadata/tvdb:** handle episode result in remote id search and choose first correct media type ([51878ce](https://github.com/Viren070/AIOStreams/commit/51878cec35a1c45644582456a4692049785ee9a2))
* only add stats when enabled ([36c07f0](https://github.com/Viren070/AIOStreams/commit/36c07f08b872c3d8a841338c6d8611345ca9f5dd))
* prefix magnet check cache key with service name ([4a6ab81](https://github.com/Viren070/AIOStreams/commit/4a6ab81ff310fa8ed31cc816132df997df36ece8))

## [2.13.0](https://github.com/Viren070/AIOStreams/compare/v2.12.2...v2.13.0) (2025-09-26)


### Features

* add `ALTERNATE_DESIGN` env var ([8f0bfc5](https://github.com/Viren070/AIOStreams/commit/8f0bfc50049349aa6304e51664fee3d8758ec096))
* add ability to customise group behaviour ([8dc85ba](https://github.com/Viren070/AIOStreams/commit/8dc85ba5941fcd36b0206987009bba2527a5000f))
* add bigmagnet preset and adjust envs and startup logs ([1c6d8a1](https://github.com/Viren070/AIOStreams/commit/1c6d8a12a9b2c4e169172c13896884d07c226d59))
* add filter statistics ([26713aa](https://github.com/Viren070/AIOStreams/commit/26713aa38d177bfc86fc8b809bb0c79411f9eede))
* add knaben builtin addon ([2790f45](https://github.com/Viren070/AIOStreams/commit/2790f4554193b3de24eaa8943388cab4cf1f6f24))
* add new logo assets and manifest for frontend ([c11690c](https://github.com/Viren070/AIOStreams/commit/c11690c22bf69c2a2a15bb1f846deb0f17463e45))
* add presets for jackett and nzbhydra ([4739d17](https://github.com/Viren070/AIOStreams/commit/4739d17bdd930c9858a21aa8819d9139a3e9b7b8))
* add PTT_PORT and PTT_SOCKET environment variables for PTT server configuration ([7d79322](https://github.com/Viren070/AIOStreams/commit/7d79322f01b4fd4fa607ba31604d4a5f9f514d5d))
* add queryType to SEL filters ([26713aa](https://github.com/Viren070/AIOStreams/commit/26713aa38d177bfc86fc8b809bb0c79411f9eede))
* add sootio preset ([36ed320](https://github.com/Viren070/AIOStreams/commit/36ed320a2dc3a80aeb49c046752d9550424fd56c))
* add torrent galaxy builtin addon ([5f537af](https://github.com/Viren070/AIOStreams/commit/5f537af30a620de4ae3bbda71475e86c0d8a2e9f))
* adjust querying for knaben ([c39ed44](https://github.com/Viren070/AIOStreams/commit/c39ed44ba46a05f5d6bbb82429feef919cc0d6fd))
* allow custom prowlarr/jackett/nzhydra instances ([4739d17](https://github.com/Viren070/AIOStreams/commit/4739d17bdd930c9858a21aa8819d9139a3e9b7b8))
* allow customising level of detail for anime db ([0046dfd](https://github.com/Viren070/AIOStreams/commit/0046dfdcde1af6b39ae03deb525be68892da4eb9))
* allow customising which stats are shown ([f84fb25](https://github.com/Viren070/AIOStreams/commit/f84fb25de11acb9c6b019a02249e789a6445537e))
* **builtins/knaben:** add blacklisted categories and filter search results accordingly ([c74654a](https://github.com/Viren070/AIOStreams/commit/c74654adaab8bd72fd937250d23e02805b4407ea))
* **builtins/prowlarr:** allow specifying custom tags ([e451e96](https://github.com/Viren070/AIOStreams/commit/e451e96e52a89c48ea16f24118bc1f952aa65f0a))
* **builtins:** refactor query building for debrid addons to use a shared method ([6306c7c](https://github.com/Viren070/AIOStreams/commit/6306c7c33aee6b185940f37a0c929c40ddd19c94))
* **core/formatters:** add ::&lt;comparator&gt;:: to formatter for Advanced Custom Formatting Logic! ([#381](https://github.com/Viren070/AIOStreams/issues/381)) ([bc2e065](https://github.com/Viren070/AIOStreams/commit/bc2e065645efebad267e61a2bcb8c7ed30cd6b12))
* **core/formatters:** add replace("needle", "replaceValue") modifier for strings ([#386](https://github.com/Viren070/AIOStreams/issues/386)) ([cc26bf9](https://github.com/Viren070/AIOStreams/commit/cc26bf92950b228ee9b239cd1bdc3945317fba79))
* **core/formatters:** allow multiple sequential modifiers ([#368](https://github.com/Viren070/AIOStreams/issues/368)) ([ab5de5c](https://github.com/Viren070/AIOStreams/commit/ab5de5ce04b2c267dd4be41cf442874a46260012))
* **core/formatters:** improve and refactor base formatter ([224810d](https://github.com/Viren070/AIOStreams/commit/224810dcc3854363d053eee1b712e7c0ee5b4e4c))
* extract jackett indexer in torznab implementation ([ef10cf0](https://github.com/Viren070/AIOStreams/commit/ef10cf0becd3763e976b7265a62db0c6028c502c))
* fetch torrent metadata lazily in background ([a6fc147](https://github.com/Viren070/AIOStreams/commit/a6fc1474f38e8b70d2ec537becb259744d2f7aa8))
* **formatters:** add prism predefined format ([5dadd98](https://github.com/Viren070/AIOStreams/commit/5dadd98f00e14bbf90baf18b642bf1ea5feea876))
* **frontend:** add reset configuration button into new danger zone card ([039081b](https://github.com/Viren070/AIOStreams/commit/039081b9da59ddd457381ac2c7542b435c012f77))
* **frontend:** implement formatter import/export functionality with refactored ImportModal component ([edbcc27](https://github.com/Viren070/AIOStreams/commit/edbcc272e7cfa8fa307bc23e7cf8fed17d565448))
* **frontend:** persist user data to local storage ([#353](https://github.com/Viren070/AIOStreams/issues/353)) ([213d3cf](https://github.com/Viren070/AIOStreams/commit/213d3cf700c8a201caeca624b6679bfb28da5290))
* handle downloadUrls for torrents. ([4739d17](https://github.com/Viren070/AIOStreams/commit/4739d17bdd930c9858a21aa8819d9139a3e9b7b8))
* handle saga and years in titles ([b3a09bf](https://github.com/Viren070/AIOStreams/commit/b3a09bf56cd2e5fd1ae1bec7cef1b7538a287308))
* **http:** re-use proxy agents ([#379](https://github.com/Viren070/AIOStreams/issues/379)) ([427efa9](https://github.com/Viren070/AIOStreams/commit/427efa9b0320faef7406eec85ac97a79c71c2e79))
* increase manifest cache and allow bypassing cache/longer timeouts when necessary ([f37249c](https://github.com/Viren070/AIOStreams/commit/f37249c4d4947b4b1bef80b0d08e9ca7dc54125a))
* log transformation duration for streams in StremioTransformer ([075b816](https://github.com/Viren070/AIOStreams/commit/075b8162d4b1ee8a9e0a16712348270842001edd))
* **metadata/tmdb:** add support for fetching movie and TV translations alongside alternative titles ([14de859](https://github.com/Viren070/AIOStreams/commit/14de859527ceb94e3f5ceb706d75404d3e61ebd8)), closes [#370](https://github.com/Viren070/AIOStreams/issues/370)
* move H-OU and H-SBS to visualTags ([b5e6d72](https://github.com/Viren070/AIOStreams/commit/b5e6d722f388fb8ce6feb5bb3301b4b182a667ee))
* perform title matching, improve season/episode handling ([b365108](https://github.com/Viren070/AIOStreams/commit/b365108189e3ab8a77205006fd044fd2bf6b5c9f))
* simplify anime db data source refresh logic ([62163fe](https://github.com/Viren070/AIOStreams/commit/62163fe381f50ff25e5b71f66b4ae0a90b323580))
* sort statistics streams by time ascending ([6e82a00](https://github.com/Viren070/AIOStreams/commit/6e82a004d206e30d92cfec7f476bf686cdc48654))
* stuff ([54573b5](https://github.com/Viren070/AIOStreams/commit/54573b571bf4901a7f3e373cca01fc0425656e01))
* support encrypted password in search API ([69963fa](https://github.com/Viren070/AIOStreams/commit/69963fa581cf63ccf4d41d9a17a95513d7a2bde5))
* support getting metadata from tvdb ([ca407f3](https://github.com/Viren070/AIOStreams/commit/ca407f36ce8bfb0a8a7965fd4d7e8cf444a46cd9))
* use anime entry title as primary title when using kitsu/mal IDs ([203236c](https://github.com/Viren070/AIOStreams/commit/203236c1ccce8bbea81169a0f9a146493fe33604))
* use minimal validation in anime database ([8f8b25d](https://github.com/Viren070/AIOStreams/commit/8f8b25d400085895c2d8dbcb12ec945cb085e8b6))
* use user-friendly labels for resource options ([34384a4](https://github.com/Viren070/AIOStreams/commit/34384a4b96b04e6aff12f925d4896eb55eb4f30c))


### Bug Fixes

* . ([7cdd7c0](https://github.com/Viren070/AIOStreams/commit/7cdd7c0b8e516bdd0910d4543b47a831e1010abb))
* adjust absolute episode calculation for non-IMDB episodes ([079a0a3](https://github.com/Viren070/AIOStreams/commit/079a0a38cc4d22357d13c1ef95484151062fcbc9))
* adjust bluray remux regex ([b3549cd](https://github.com/Viren070/AIOStreams/commit/b3549cd989a9f32c42fec7bdc39254cbc68a6451))
* adjust episode number using imdb episode offset for kitsu/mal ids ([c923cf2](https://github.com/Viren070/AIOStreams/commit/c923cf295f820ce40168563e7e55ee8585b6aa18))
* adjust private IP regex ([8d3e4f9](https://github.com/Viren070/AIOStreams/commit/8d3e4f9356d6ba693d13ae0742286ef3e63793f9))
* allow any string for URL ([c77dcd8](https://github.com/Viren070/AIOStreams/commit/c77dcd82f533b3eceb229b0d47f6bdd54ecda847))
* avoid importing other paths ([0266adb](https://github.com/Viren070/AIOStreams/commit/0266adb7afec9fe8368a8c94e971341495e73b9e))
* await parse torrent ([48aaca2](https://github.com/Viren070/AIOStreams/commit/48aaca255fdf52cf38901c3710ce1293ffec8e56))
* **builtins/knaben:** allow null values for URL and correct default value of searchType ([3ef62c2](https://github.com/Viren070/AIOStreams/commit/3ef62c2e2bb2c29461f8cebefea533278c95df7d))
* **builtins/prowlarr:** update indexerFlags type to string array ([b3cac30](https://github.com/Viren070/AIOStreams/commit/b3cac302f106355f46112971a972e389faaf0f90))
* **builtins/torbox-search:** get metadata from cache ([5246c2a](https://github.com/Viren070/AIOStreams/commit/5246c2adb4334a362528f3f5eecc3d7245bc41df))
* **builtins/torznab:** extract size from torznab attribute too ([d7c8e3f](https://github.com/Viren070/AIOStreams/commit/d7c8e3fc15a6252d7ab1d2d9d45a3ce85b91a31e))
* **builtins/torznab:** support infohash extraction from magnet URLs in enclosure ([ac3791b](https://github.com/Viren070/AIOStreams/commit/ac3791b34ef1e1bb24592ac8d47e857d6ae2ad7d))
* **builtins/znab:** improve error handling ([2d13747](https://github.com/Viren070/AIOStreams/commit/2d137473e61654e6a0df7aebc4127bd3bb08c7b0))
* clean title in base debrid addon ([3b23022](https://github.com/Viren070/AIOStreams/commit/3b2302226f6326f0180206c8dd444779259a7f84))
* **core/formatters:** correctly handle post-processing of strings ([#389](https://github.com/Viren070/AIOStreams/issues/389)) ([9fb21c7](https://github.com/Viren070/AIOStreams/commit/9fb21c7ba609dc6b2f8b7fa079372f420c7e290b))
* **core/formatters:** ensure null values trigger the false check case in conditional modifiers ([#348](https://github.com/Viren070/AIOStreams/issues/348)) ([dae054f](https://github.com/Viren070/AIOStreams/commit/dae054fd6b58e673b7814271acc01ceced983cac))
* **core/formatters:** fix ordering of parsed variables ([#386](https://github.com/Viren070/AIOStreams/issues/386)) ([cc26bf9](https://github.com/Viren070/AIOStreams/commit/cc26bf92950b228ee9b239cd1bdc3945317fba79))
* **core/formatters:** update Conditional check to properly typecheck ([#361](https://github.com/Viren070/AIOStreams/issues/361)) ([9a305ea](https://github.com/Viren070/AIOStreams/commit/9a305ea6ee9486949e1ac594c39db4efc685e831))
* **core/formatters:** Update Multiple Modifiers Feature to properly parse modifiers, check_tf, etc... ([#369](https://github.com/Viren070/AIOStreams/issues/369)) ([36fdeb4](https://github.com/Viren070/AIOStreams/commit/36fdeb467287408f292dc91d06f7fda009666386))
* correctly count statistics for stream expression filters ([ef28f41](https://github.com/Viren070/AIOStreams/commit/ef28f41f827bc1baf97b7857a5063ed2316d0c65))
* correctly format IMDb ID value when using anime mappings for RPDB ([f65dea3](https://github.com/Viren070/AIOStreams/commit/f65dea3a3a5ff5a16ebea9c47a2c893f8d85376e))
* **debrid:** cache non-downloaded status temporarily ([50ac3b5](https://github.com/Viren070/AIOStreams/commit/50ac3b5c5803f32f0d8eab0b453ea3c49e6e106c))
* decrease timeout for stremthru ([dada10f](https://github.com/Viren070/AIOStreams/commit/dada10f675e9bdaffd7bc1f00fd40892a7086946))
* default skip failed addons to true by explicitly checking for false ([4b06825](https://github.com/Viren070/AIOStreams/commit/4b068255c95e6d0fc60219eac62d1f868a9fc4c8))
* **Dockerfile:** add patches folder to image ([4739d17](https://github.com/Viren070/AIOStreams/commit/4739d17bdd930c9858a21aa8819d9139a3e9b7b8))
* don't use anime title as primary title ([9d570a8](https://github.com/Viren070/AIOStreams/commit/9d570a8e85a7a9d8625c7fb6b281774b9f8a9b39))
* ensure existing statistic settings remain during migration ([f494a1c](https://github.com/Viren070/AIOStreams/commit/f494a1c4c979a4edfe0f8e59770ac9156ac7fced))
* ensure missing tmdb credentials don't throw errors in metadata service ([2fddf90](https://github.com/Viren070/AIOStreams/commit/2fddf902827d23a2bc24ad5dd6fcb3cb2624d7ed))
* ensure remaining groups are skipped when condition evaluates to false in parallel behaviour (regression) ([0574ea3](https://github.com/Viren070/AIOStreams/commit/0574ea359942984f96ad651e5334ce5296c40f9f))
* ensure remaining rules are always checked ([6873eba](https://github.com/Viren070/AIOStreams/commit/6873eba62b1c39a30ceea11e21d1592f03f2778d))
* ensure responses are still cached with bypassCache ([2591835](https://github.com/Viren070/AIOStreams/commit/2591835eb8cffb5a0a9abe56d264b3b8876a51be))
* ensure to exit attempt loop if data source successfully loads ([3d706ea](https://github.com/Viren070/AIOStreams/commit/3d706ea48427eac7891a6a886f1547ace1cd684f))
* format bytes in removal reason detail ([7860546](https://github.com/Viren070/AIOStreams/commit/78605468949016b3140e53eb582e9da0184d24d3))
* **frontend:** add new-password autoComplete attribute to RPDB API Key input ([86f88fd](https://github.com/Viren070/AIOStreams/commit/86f88fd7357f40f87e745e956ba0268ea817670d))
* **frontend:** ensure migrations are applied when loading user data from local storage ([e182609](https://github.com/Viren070/AIOStreams/commit/e1826095e2e0cab66e97428b26e5508e6a9ff760))
* **frontend:** filter out tvdb api key in exports ([e562fc1](https://github.com/Viren070/AIOStreams/commit/e562fc10a42dab6b81cba86305bd688207d1d000))
* **frontend:** fully reset user data when set to null ([242b870](https://github.com/Viren070/AIOStreams/commit/242b87055180f5d69c6fd7f0e19b33848a05932d))
* **frontend:** set a default value for statistics to show ([5ad2909](https://github.com/Viren070/AIOStreams/commit/5ad290978771d23f459634107896d260bb8895d3))
* handle errors during addon generation without throwing when necessary ([e0ce580](https://github.com/Viren070/AIOStreams/commit/e0ce5807a2b6ede70faa59a097686b583fcc348f))
* handle errors when fetching search metadata in BaseDebridAddon ([862ea36](https://github.com/Viren070/AIOStreams/commit/862ea364eac680b4978a99f7c9da6eccdfb189b2))
* improve error handling for search metadata and processing errors in BaseDebridAddon ([6ba433e](https://github.com/Viren070/AIOStreams/commit/6ba433e4243a72987a1c0c44716a6dd43e2dfa29))
* improve filename extraction ([512fe62](https://github.com/Viren070/AIOStreams/commit/512fe6282e8fbd734795f161063903cb1db5c71f))
* improve pattern fetching with retry logic and increased timeout ([f190a87](https://github.com/Viren070/AIOStreams/commit/f190a87f2a6efa9fd4d18ae68f6a32cc10c47b73))
* increase timeout for IMDB metadata ([3f1ef8b](https://github.com/Viren070/AIOStreams/commit/3f1ef8b66b4819b9d74f9f23fe784ae36f350ff4))
* make bluray regex more robust ([#396](https://github.com/Viren070/AIOStreams/issues/396)) ([2e9c270](https://github.com/Viren070/AIOStreams/commit/2e9c2703c0b1bf04d3fdf914ab8e1567232b7d5b))
* parse uncached titles during nzb processing ([4739d17](https://github.com/Viren070/AIOStreams/commit/4739d17bdd930c9858a21aa8819d9139a3e9b7b8))
* **parser:** add more edge cases to saga handling ([cfa854d](https://github.com/Viren070/AIOStreams/commit/cfa854d2427dac7784a3a6c2383cb36d3dd56167))
* prefer tvdb id for series media type in newznab. ([4739d17](https://github.com/Viren070/AIOStreams/commit/4739d17bdd930c9858a21aa8819d9139a3e9b7b8))
* **presets/ai-search:** use correct structure for body in manifest generation ([93bb543](https://github.com/Viren070/AIOStreams/commit/93bb5434a4db9d78dff090f10ac7462cb9930ab6))
* **presets/debridio-tv:** update url and channels list ([4650233](https://github.com/Viren070/AIOStreams/commit/465023336f65e8afedf35f19fafd220c28eedb78))
* **presets/debridio-watchtower:** handle no streams found message stream ([33090a4](https://github.com/Viren070/AIOStreams/commit/33090a45ebcd0d7638b93046075293f7d66843fc))
* **presets/jackett:** use correct torznab endpoint ([89f3c63](https://github.com/Viren070/AIOStreams/commit/89f3c637875bea01af7256ef913a71c6ca85eaf2))
* **presets/sootio:** add torbox to supported services ([93ecb87](https://github.com/Viren070/AIOStreams/commit/93ecb8716a80da0ca80c05bb6288d29cb487f901))
* **presets/stremthru:** add filename regex ([39ab86d](https://github.com/Viren070/AIOStreams/commit/39ab86dccfe75516cbe5632e4d3af12de71398ae))
* reduce false positives for 2.0 regex ([cd4f1c3](https://github.com/Viren070/AIOStreams/commit/cd4f1c32076abc09b6246515dd57f1dd659eaa48))
* remove length requirement from stream attributes ([9651eea](https://github.com/Viren070/AIOStreams/commit/9651eeacb3b9406c645ba71efc0445c0011645b4))
* rename script to cjs extension ([46fe7fd](https://github.com/Viren070/AIOStreams/commit/46fe7fd8a1a8e842099fd66ec04bda24b9b47615))
* rethrow errors during manifest generation when skip failed addons is false ([7dc865d](https://github.com/Viren070/AIOStreams/commit/7dc865d4c4834989d14cffc8f65fb64b2bd4fcb3))
* set forceInUi to false for all timeout options ([8d2bbf4](https://github.com/Viren070/AIOStreams/commit/8d2bbf4899e3095d1e8438099607f4cb08636d81))
* store correct type for expires_at ([684cd5e](https://github.com/Viren070/AIOStreams/commit/684cd5e843274eb0af57042271f7f92228427d66))
* **torznab:** add filter to exclude magnet links from download URLs ([73f6658](https://github.com/Viren070/AIOStreams/commit/73f6658e25af74a982599584de971bf935a342c3))
* update season number extraction for anime entries in BaseDebridAddon ([29b935a](https://github.com/Viren070/AIOStreams/commit/29b935ad606d2acebd530ff6669bef0d74c99088))
* update year handling in metadata processing ([be2728f](https://github.com/Viren070/AIOStreams/commit/be2728f33b38f9180763234888fb1fa54da274fe))
* use copy of applyMigrations function to avoid go-ptt import path ([ee79578](https://github.com/Viren070/AIOStreams/commit/ee79578730b6d25a50e2f77ede7736ccac69d8cc))
* validate infohashes ([0e54ae5](https://github.com/Viren070/AIOStreams/commit/0e54ae59f4579dd9143d93b6f937e993dbbf2d0e))

## [2.12.2](https://github.com/Viren070/AIOStreams/compare/v2.12.1...v2.12.2) (2025-09-02)


### Bug Fixes

* await regexAllowed check in validateRegexes function ([be1a257](https://github.com/Viren070/AIOStreams/commit/be1a257477f8a8f82a49b06e1cc35dc526c79f6e))
* **debridio-scraper:** add debrider to supported services ([24d0974](https://github.com/Viren070/AIOStreams/commit/24d097464c3a09f65dec5a16726786cc61d85e66))
* move cache hit message into debug level ([c515e19](https://github.com/Viren070/AIOStreams/commit/c515e19f196ce3b8c42604bf6c1f0c36f3f615c1))

## [2.12.1](https://github.com/Viren070/AIOStreams/compare/v2.12.0...v2.12.1) (2025-08-31)


### Bug Fixes

* add groups to pro mode ([cc51cc0](https://github.com/Viren070/AIOStreams/commit/cc51cc006c4fe19897219b1280a88d30e3f05c55))
* assign trusted and ip in userdata for search api ([78c94df](https://github.com/Viren070/AIOStreams/commit/78c94dfec3d56757f77aeb4ddc1435f282972c80))
* handle default undefined value of select-with-custom during validation ([6acc26f](https://github.com/Viren070/AIOStreams/commit/6acc26f9879874fbbfc3cc4e4420280e464a0a2c))
* make global size filter optional to allow only resolution-specific ([735bba5](https://github.com/Viren070/AIOStreams/commit/735bba5e33436753eea630a7079ece6be67fb14a))
* remove debug logging in year matching ([408a288](https://github.com/Viren070/AIOStreams/commit/408a28825942186bdc94001658cb537b8f62d845))
* remove size and type from default auto play attributes ([1968a1c](https://github.com/Viren070/AIOStreams/commit/1968a1c7e18be78064d94bceb64eb9c17eef234f))
* remove trailing slashes in presetUrls validator ([f613772](https://github.com/Viren070/AIOStreams/commit/f6137721adf7316dc077e9c46eaccfc1be1742ba))
* support year ranges during year matching ([a39a85b](https://github.com/Viren070/AIOStreams/commit/a39a85b97ba0f28aa927bee3fb8232b34ad6d502))
* update alias route to handle requested path correctly with express 5 ([bd88d3d](https://github.com/Viren070/AIOStreams/commit/bd88d3de8b534fba227881b68d4dfdf93081f0cb))
* use partial record instead of record in schemas ([61cd2bc](https://github.com/Viren070/AIOStreams/commit/61cd2bc29e1e1c53b4add011b8352be24b49c574))
* use slice instead of splice to avoid modifying value of environment variable ([ee2ea41](https://github.com/Viren070/AIOStreams/commit/ee2ea419ba3c8d03403b0d02540c4d324d496a24))

## [2.12.0](https://github.com/Viren070/AIOStreams/compare/v2.11.6...v2.12.0) (2025-08-30)


### Features

* add pro/noob mode ([571ea7f](https://github.com/Viren070/AIOStreams/commit/571ea7fbc30f5216cbe439be7333b310eafbb2c1))
* add search API ([571ea7f](https://github.com/Viren070/AIOStreams/commit/571ea7fbc30f5216cbe439be7333b310eafbb2c1))
* add stream type as auto play attribute ([571ea7f](https://github.com/Viren070/AIOStreams/commit/571ea7fbc30f5216cbe439be7333b310eafbb2c1))
* allow specifying multiple URLs for comet and mediafusion in .env ([571ea7f](https://github.com/Viren070/AIOStreams/commit/571ea7fbc30f5216cbe439be7333b310eafbb2c1))
* **frontend:** move more stuff into pro only mode ([c68bb0e](https://github.com/Viren070/AIOStreams/commit/c68bb0e60ecf421f1f59a7b7edebb52a5cd15266))
* move more stuff into pro only ([73ccd15](https://github.com/Viren070/AIOStreams/commit/73ccd15f7e11351ae7b13acf15405b7330b10b2b))
* remove `ALLOW_UNAUTHENTICATED_SEARCH_API` env var ([df97bde](https://github.com/Viren070/AIOStreams/commit/df97bde45cd058e3c6e68645e495bb054ef557a0))
* use redis store in rate limiter when possible ([571ea7f](https://github.com/Viren070/AIOStreams/commit/571ea7fbc30f5216cbe439be7333b310eafbb2c1))


### Bug Fixes

* add rate limit to legacy endpoint ([0702d4f](https://github.com/Viren070/AIOStreams/commit/0702d4fb932a8cd601d8cac329ecef06be0dd76f))
* allow empty credential value in schema and add min length constraint for config validation ([4962465](https://github.com/Viren070/AIOStreams/commit/49624654b6f5be852e455df23683f6edbdafa336))
* behaviorHint passthrough in meta response ([571ea7f](https://github.com/Viren070/AIOStreams/commit/571ea7fbc30f5216cbe439be7333b310eafbb2c1))
* ensure catalog resource has correct types ([9a5339e](https://github.com/Viren070/AIOStreams/commit/9a5339e1385e853daf6432acb7df41a5ee16b2a6))
* **frontend:** dynamically determine menus based on mode ([5e969ff](https://github.com/Viren070/AIOStreams/commit/5e969ff2dc46d0d0897b86b7df0452e80da84f20))
* give priority to URL/service over infoHash ([085d394](https://github.com/Viren070/AIOStreams/commit/085d394c03c33cee6b30ba26026a19e5e0fdfd10))
* remove required attribute from service credential fields, ([571ea7f](https://github.com/Viren070/AIOStreams/commit/571ea7fbc30f5216cbe439be7333b310eafbb2c1))
* set value of default URL to undefined so updates to env apply for all users when using multiple URLs ([a3007e6](https://github.com/Viren070/AIOStreams/commit/a3007e659f57ea61edfba2e8066f67853d58eeec))

## [2.11.6](https://github.com/Viren070/AIOStreams/compare/v2.11.5...v2.11.6) (2025-08-28)


### Bug Fixes

* correctly extract json error for error metas ([5ddab33](https://github.com/Viren070/AIOStreams/commit/5ddab3308219aa17c0f89b3d522d3408f20e2ebf))
* **presets/aiostreams:** passthrough the proxied attribute ([62bf6de](https://github.com/Viren070/AIOStreams/commit/62bf6de6d9087ee5cd74942585b286fd2eda8296)), closes [#321](https://github.com/Viren070/AIOStreams/issues/321)

## [2.11.5](https://github.com/Viren070/AIOStreams/compare/v2.11.4...v2.11.5) (2025-08-26)


### Bug Fixes

* **parser:** improve BluRay REMUX regex ([4a658a1](https://github.com/Viren070/AIOStreams/commit/4a658a11159cfd9e15198b8f4f0dfa53e5e0b56e))
* **presets/webstreamr:** return original parsed file when no resolution matched ([07db3d9](https://github.com/Viren070/AIOStreams/commit/07db3d9d542d51c15f5364a1be543c6c8578c9c4))

## [2.11.4](https://github.com/Viren070/AIOStreams/compare/v2.11.3...v2.11.4) (2025-08-26)


### Bug Fixes

* fallback to undefined when name is null ([757138e](https://github.com/Viren070/AIOStreams/commit/757138ee4073cc1badec96cb0208d483ddf94df9))
* only define bingeGroup when auto play is enabled ([de47fff](https://github.com/Viren070/AIOStreams/commit/de47fffdee081669c82808c7986f2aabd833b49d))
* **presets/webstreamr:** update provider list, add show error option, parse error streams, only use resolution from stream name, ([1fd6730](https://github.com/Viren070/AIOStreams/commit/1fd67309b0306058f04f31502d49045524d004d8))

## [2.11.3](https://github.com/Viren070/AIOStreams/compare/v2.11.2...v2.11.3) (2025-08-25)


### Features

* add alternate `u` prefixed formatter language variables and sort language variables based on language settings ([271c183](https://github.com/Viren070/AIOStreams/commit/271c1836a81a352466158a44629be991277bf9ea)), closes [#323](https://github.com/Viren070/AIOStreams/issues/323)


### Bug Fixes

* add helper function for adding usenet download ([34075d5](https://github.com/Viren070/AIOStreams/commit/34075d58865cdf7d51abf8eb41338d372c67956d))
* **frontend:** improve clarity of descriptions and add alerts for auto play and exporting ([4855cf9](https://github.com/Viren070/AIOStreams/commit/4855cf97d7e1d348454ebe334bcf466939035896))
* **presets/mediafusion:** include encoded user data hash in manifest url ([200d1b7](https://github.com/Viren070/AIOStreams/commit/200d1b7b44bb0d0f1d5066923ff8e64bf4b716db))

## [2.11.2](https://github.com/Viren070/AIOStreams/compare/v2.11.1...v2.11.2) (2025-08-24)


### Bug Fixes

* add 'DB' to known names for debrider ([8ac29e0](https://github.com/Viren070/AIOStreams/commit/8ac29e0d19bcf583da9fdf2bc6fd31a02445400d))
* add rpdb api key to cache key ([d81206f](https://github.com/Viren070/AIOStreams/commit/d81206ff200f484bc7dbd8eee6b5422ec2b3b4dc))

## [2.11.1](https://github.com/Viren070/AIOStreams/compare/v2.11.0...v2.11.1) (2025-08-24)


### Bug Fixes

* add handling for RATE_LIMIT_EXCEEDED errors in middleware ([3af18db](https://github.com/Viren070/AIOStreams/commit/3af18db213f787baca55a5fa5e5293040815a660))
* determine useProxy after mapping ([9effbf8](https://github.com/Viren070/AIOStreams/commit/9effbf84b03b291c850667b7307461bd59981277))
* make description optional in manifest ([7bcbccb](https://github.com/Viren070/AIOStreams/commit/7bcbccb573fcff8935d6e2d45f9e76fa51c4c7f4))
* **presets/ai-companion:** adjust validation schema ([8f9f68b](https://github.com/Viren070/AIOStreams/commit/8f9f68bdf8c27a24adbdf152fb76a3122fd51c1b)), closes [#319](https://github.com/Viren070/AIOStreams/issues/319)
* **presets/comet:** add debrider to supported services ([a30419d](https://github.com/Viren070/AIOStreams/commit/a30419da0051fe80c1f4eec6f98917b9aa162576))
* **redis:** prevent setting cache with zero TTL ([69e76e1](https://github.com/Viren070/AIOStreams/commit/69e76e1a3054f4d54a570f2e552e2083fb34a889))

## [2.11.0](https://github.com/Viren070/AIOStreams/compare/v2.10.0...v2.11.0) (2025-08-24)


### Features

* add reverse order option for catalogs ([#310](https://github.com/Viren070/AIOStreams/issues/310)) ([1d941f0](https://github.com/Viren070/AIOStreams/commit/1d941f0707b4780fadcc782ec8e36035a76cb8ab)), closes [#299](https://github.com/Viren070/AIOStreams/issues/299)
* add size as auto play attribute ([dbe629a](https://github.com/Viren070/AIOStreams/commit/dbe629a0384422a3b9890056c19f83e541cf4088)), closes [#312](https://github.com/Viren070/AIOStreams/issues/312)
* **core/formatter:** add `stream.languageCodes` property ([ea724a6](https://github.com/Viren070/AIOStreams/commit/ea724a635fae90dd89887fd996c87c8ca5dfb907))
* **core/formatter:** add `stream.smallLanguageCodes` and fix for Latino ([4197fa5](https://github.com/Viren070/AIOStreams/commit/4197fa543876bfff666ec7e505748ba2a5b9f0de))
* enable deduplicator by default ([3366919](https://github.com/Viren070/AIOStreams/commit/336691954f7974a277897a63c9f353142a80927f))
* merge shuffle and reverse into one modifier button and make them mutually exclusive ([5b3aba1](https://github.com/Viren070/AIOStreams/commit/5b3aba1008939b19aeb8d6968cb3382c4460e94d))


### Bug Fixes

* **builtins/torbox-search:** correctly handle search user engine when caching ([d17da3d](https://github.com/Viren070/AIOStreams/commit/d17da3d7b27d993fdc3b7afb30f97a1f43e4ef1e))
* **builtins/torbox-search:** handle timeout errors and log errors in torrent handler ([4757db0](https://github.com/Viren070/AIOStreams/commit/4757db06992f20f26ce86a26a9cb327ff7b36bcf))
* **builtins/torbox-search:** move log for results above early exit in usenet handler ([72005a5](https://github.com/Viren070/AIOStreams/commit/72005a5c50acddc80e193d336bb2d99d265441f8))
* check if poster is from RPDB before converting ([3067ac3](https://github.com/Viren070/AIOStreams/commit/3067ac3cc36a9c4d826f12abea55c17cac1437ef))
* check URL path when using stremthru for proxy check ([db003db](https://github.com/Viren070/AIOStreams/commit/db003db7d59ad104b9cd53cf509e474b073ae5f3))
* **core/formatters:** convert language code fallback to uppercase ([4903114](https://github.com/Viren070/AIOStreams/commit/4903114f05995a804d2f77efa555880e3bf57ad3))
* **core/formatters:** convert to uppercase before mapping ([c32039d](https://github.com/Viren070/AIOStreams/commit/c32039d862c7dfcebb7eebee1b1978c370435e38))
* **Dockerfile:** add static files to image ([7edf671](https://github.com/Viren070/AIOStreams/commit/7edf671aa00b3bc15a53de0f42e99dfc2b0fb9aa))
* **frontend:** wrap regex pattern alert buttons ([955fe97](https://github.com/Viren070/AIOStreams/commit/955fe977367b42489d4d311b178302def87c0fd6))
* handle errors on status route and improve error messages ([90f0097](https://github.com/Viren070/AIOStreams/commit/90f00977b49026849101903b1b14bd8076dd0e1f))
* handle forced/default values for preset options in frontend and config validation ([766ff02](https://github.com/Viren070/AIOStreams/commit/766ff021679cef8fb80c774b3fbc655566ecf0ee))
* improve season extraction logic from metadata ([28775fa](https://github.com/Viren070/AIOStreams/commit/28775fab6617f14d0d683094f2d6549fc5ca8be3))
* mention addon in timeout error ([49a0413](https://github.com/Viren070/AIOStreams/commit/49a04137c0a194172676605c40155b336a07650f))
* validate TMDB API Key during config validation ([4c50f35](https://github.com/Viren070/AIOStreams/commit/4c50f3578ad8dad5528dc003da2ab175685572a8))

## [2.10.0](https://github.com/Viren070/AIOStreams/compare/v2.9.0...v2.10.0) (2025-08-21)


### Features

* add customisable auto play settings ([6159789](https://github.com/Viren070/AIOStreams/commit/6159789a9566c8bf6d61d32cd0f5cf0bde9357d9))
* add debrider as service and update mediafusion preset ([#305](https://github.com/Viren070/AIOStreams/issues/305)) ([5d27944](https://github.com/Viren070/AIOStreams/commit/5d279442b62fc13d25ae09f506a52a4ecda2bfa8))
* add first file auto play method ([a7d0650](https://github.com/Viren070/AIOStreams/commit/a7d06504f05ded2f524a1833756da42b057e2f23))
* add redis support ([bc9dd5c](https://github.com/Viren070/AIOStreams/commit/bc9dd5c85902872a9e8b8ca5647bcff341304819))
* add separate URL mappings option for stream URLs and outgoing request URLs ([a09f1f2](https://github.com/Viren070/AIOStreams/commit/a09f1f2347c70d83b59baaf9bce89cca46dc9425))
* add URL mappings configuration for outgoing requests ([a996624](https://github.com/Viren070/AIOStreams/commit/a996624875e6c220ed9b28b355ceff8d828f6589))
* allow filtering files with undefined size with SEL ([7d5911e](https://github.com/Viren070/AIOStreams/commit/7d5911e4079af54d121b18c21b3c18aabd81d214))
* allow setting allowed regexes through URLs ([1af4175](https://github.com/Viren070/AIOStreams/commit/1af4175fbe256c7f342c785a1957b1b6d49979d9))
* **builtins/torbox-search:** add debrider support ([6159789](https://github.com/Viren070/AIOStreams/commit/6159789a9566c8bf6d61d32cd0f5cf0bde9357d9))
* **builtins/torbox-search:** check instant availability for cached usenet searches ([beeb07d](https://github.com/Viren070/AIOStreams/commit/beeb07d182ac04aadf373086ba742464aab73f5b))
* **builtins/torbox-search:** mark items in torbox library as your media ([00a4187](https://github.com/Viren070/AIOStreams/commit/00a41877c129daad37874ed6e1edc723225518b0))
* **frontend:** show allowed import URLs in UI ([f4a9c5d](https://github.com/Viren070/AIOStreams/commit/f4a9c5dad83b332a16f128a6bb90210467317ab7))
* **frontend:** show configure button for marketplace addons with overriden URLs ([6159789](https://github.com/Viren070/AIOStreams/commit/6159789a9566c8bf6d61d32cd0f5cf0bde9357d9))
* process addon resource requests in background after initial timeout ([c31e7fc](https://github.com/Viren070/AIOStreams/commit/c31e7fca42ac47fc5d3ad4f7d55f95450117a776))
* refresh regex patterns from URLs in intervals ([0cd2afb](https://github.com/Viren070/AIOStreams/commit/0cd2afb577e79d69b790dc393cf3639e908d04c0))
* remove p2p streams when necessary during deduplication and update deduplicator multi group option values ([054781a](https://github.com/Viren070/AIOStreams/commit/054781a695f4387be4d43e6a097ff400edd98b04))
* update ([6159789](https://github.com/Viren070/AIOStreams/commit/6159789a9566c8bf6d61d32cd0f5cf0bde9357d9))


### Bug Fixes

* add DER to knownNames for Debrider ([b22c5c2](https://github.com/Viren070/AIOStreams/commit/b22c5c209215c72e6c055eaf4e157153946df388))
* always prefix bingeGroup with addon id, ([a7d0650](https://github.com/Viren070/AIOStreams/commit/a7d06504f05ded2f524a1833756da42b057e2f23))
* always prefix redis keys with aiostreams ([95f2c12](https://github.com/Viren070/AIOStreams/commit/95f2c12748c1ba469966dd608a19c16f8c674a03))
* **builtins/torbox-search:** continue if metadata can't be fetched ([2159cd3](https://github.com/Viren070/AIOStreams/commit/2159cd36c3a171a7afa62dc25dd330b4d59123af))
* **builtins/torbox-search:** don't cache empty search results ([6159789](https://github.com/Viren070/AIOStreams/commit/6159789a9566c8bf6d61d32cd0f5cf0bde9357d9))
* convert requests to BASE_URL to INTERNAL_URL to avoid hairpinning issues ([6159789](https://github.com/Viren070/AIOStreams/commit/6159789a9566c8bf6d61d32cd0f5cf0bde9357d9))
* correct parsing of error ID to ensure proper error metadata generation ([048bc02](https://github.com/Viren070/AIOStreams/commit/048bc02b3366f7ddfd36d44e0804c696d33a7036))
* correctly handle undefined/0 year tolerance during year matching ([967af82](https://github.com/Viren070/AIOStreams/commit/967af824489333965a3c3f1e833df69f578ff80e))
* correctly sanitise keywords to create a valid regex pattern ([88a071e](https://github.com/Viren070/AIOStreams/commit/88a071e9dd877157b65c9596bac90097bfe2aa62)), closes [#307](https://github.com/Viren070/AIOStreams/issues/307)
* don't cache empty stream results ([7b833ed](https://github.com/Viren070/AIOStreams/commit/7b833ed36d261f25548ef5b907e02efdd268b7c2))
* fetch metadata if year matching is enabled too and apply request types and addon ([98fd9d3](https://github.com/Viren070/AIOStreams/commit/98fd9d3fae3417da002c7e77df71850a299fde38))
* filter out references to non-existent presets during validation ([6159789](https://github.com/Viren070/AIOStreams/commit/6159789a9566c8bf6d61d32cd0f5cf0bde9357d9))
* fix debug log for uncached usenet download detection ([d1eb04d](https://github.com/Viren070/AIOStreams/commit/d1eb04d5d68f247b086f651ea246987570916461))
* force memory cache for regexes ([3145734](https://github.com/Viren070/AIOStreams/commit/314573480d550be07a8c230ef1858cb0d7e631c0))
* **frontend:** ensure services array is updated with missing services when it changes ([751e411](https://github.com/Viren070/AIOStreams/commit/751e411d63d62c1867cfc810af00a501ead1a512))
* **frontend:** filter out addonPassword and tmdbApiKey in export when exclude credentials is true ([6159789](https://github.com/Viren070/AIOStreams/commit/6159789a9566c8bf6d61d32cd0f5cf0bde9357d9))
* **frontend:** return null for non-existent services and improve type saftey ([ea2c692](https://github.com/Viren070/AIOStreams/commit/ea2c692d9790502ce06265475f9f47e5e4123a78))
* only log cache stats for memory cache ([5ddf430](https://github.com/Viren070/AIOStreams/commit/5ddf4309308a3da2332b6e0a8f332a8e1e7fe4a5))
* **presets/comet:** add scraping in progress to error messages ([6159789](https://github.com/Viren070/AIOStreams/commit/6159789a9566c8bf6d61d32cd0f5cf0bde9357d9))
* **presets/debridio:** update logo and create constants for common options ([86f17e8](https://github.com/Viren070/AIOStreams/commit/86f17e80dbb2945b417eeca47fcdda535edc1172))
* **presets/mediafusion:** append user data hash to manifest URL to have unique cache entries ([6e30b7b](https://github.com/Viren070/AIOStreams/commit/6e30b7b4ce768000f1b80f151ba22c7f7c5dd049))
* **presets/more-like-this:** update manifest generation logic ([6159789](https://github.com/Viren070/AIOStreams/commit/6159789a9566c8bf6d61d32cd0f5cf0bde9357d9))
* **presets/nuviostreams:** add new providers and fix title parsing ([6159789](https://github.com/Viren070/AIOStreams/commit/6159789a9566c8bf6d61d32cd0f5cf0bde9357d9))
* **presets/nuviostreams:** allow leaving providers blank to use default ([6159789](https://github.com/Viren070/AIOStreams/commit/6159789a9566c8bf6d61d32cd0f5cf0bde9357d9))
* **presets/streaming-catalogs:** add new catalogues ([6159789](https://github.com/Viren070/AIOStreams/commit/6159789a9566c8bf6d61d32cd0f5cf0bde9357d9))
* **presets/stremthru:** add debrider to supported services ([6159789](https://github.com/Viren070/AIOStreams/commit/6159789a9566c8bf6d61d32cd0f5cf0bde9357d9))
* **presets/subdl:** use correct option type for subdl api key and link to panel ([74b16f2](https://github.com/Viren070/AIOStreams/commit/74b16f24e8e3e933b4bd576d852209d9d1fc6e7b))
* **presets/torbox-search:** enforce minimum source and fix description ([6159789](https://github.com/Viren070/AIOStreams/commit/6159789a9566c8bf6d61d32cd0f5cf0bde9357d9))
* **presets/torrentio:** leave providers blank by default ([6159789](https://github.com/Viren070/AIOStreams/commit/6159789a9566c8bf6d61d32cd0f5cf0bde9357d9))
* **presets/torrentsdb:** add debrider to supported services ([6159789](https://github.com/Viren070/AIOStreams/commit/6159789a9566c8bf6d61d32cd0f5cf0bde9357d9))
* return modified stream URL after applying mappings ([3b25701](https://github.com/Viren070/AIOStreams/commit/3b257011e758f70b93e140e8ed2f78099423a714))
* support pattern only exports for allowed import URLs ([bb90592](https://github.com/Viren070/AIOStreams/commit/bb905923acbfbecf079c018e5e8559caa2f82d66))

## [2.9.0](https://github.com/Viren070/AIOStreams/compare/v2.8.2...v2.9.0) (2025-08-15)


### Features

* add 'DV Only' and 'HDR Only' visual tags ([01d4ecf](https://github.com/Viren070/AIOStreams/commit/01d4ecf76d96935e531cd2f9e33ac2e78e01d83b))
* add AI Companion ([93fd611](https://github.com/Viren070/AIOStreams/commit/93fd61169f84846ac30135e02c27e95124d547a7))
* add AStream ([5fc4cea](https://github.com/Viren070/AIOStreams/commit/5fc4cea2ea61835ea24ed8644b226796af4ee012)), closes [#298](https://github.com/Viren070/AIOStreams/issues/298)
* add configurable year tolerance during year matching ([05d3cac](https://github.com/Viren070/AIOStreams/commit/05d3cac778b896c5f596f4cdd5ef33c24712487c))
* add content deep dive to marketplace, closes [#284](https://github.com/Viren070/AIOStreams/issues/284) ([c48d37c](https://github.com/Viren070/AIOStreams/commit/c48d37c389404ae47de236a4a971e718f4143e5f))
* add forceInUi option to min/max constraints for better UX ([6308f8f](https://github.com/Viren070/AIOStreams/commit/6308f8fb45034aeb7cb9d4bccd87a9e32564ef88))
* add gdrive builtin addon ([05d3cac](https://github.com/Viren070/AIOStreams/commit/05d3cac778b896c5f596f4cdd5ef33c24712487c))
* add modal for viewing allowed regex patterns in regex filter menu ([5b31f0c](https://github.com/Viren070/AIOStreams/commit/5b31f0cb784b7f00ea21675c94237431f1500934))
* add multi group behaviour option for deduplicator ([a564e02](https://github.com/Viren070/AIOStreams/commit/a564e02d196e15732d12be9f50ac069e23eaefb8))
* add torbox search builtin addon ([05d3cac](https://github.com/Viren070/AIOStreams/commit/05d3cac778b896c5f596f4cdd5ef33c24712487c))
* allow deleting user ([05d3cac](https://github.com/Viren070/AIOStreams/commit/05d3cac778b896c5f596f4cdd5ef33c24712487c))
* allow setting allowed regexes for all users ([05d3cac](https://github.com/Viren070/AIOStreams/commit/05d3cac778b896c5f596f4cdd5ef33c24712487c)), closes [#244](https://github.com/Viren070/AIOStreams/issues/244)
* assign unassigned addons to the first group in StreamFetcher ([11c52cb](https://github.com/Viren070/AIOStreams/commit/11c52cb1f96bfb76278596bff7fea907ddf62dd0))
* **builtins/torbox-search:** add caching option for user-specific search engines in TorBox Search ([3c2b5b7](https://github.com/Viren070/AIOStreams/commit/3c2b5b778b725baab762201dbcf527b594831878))
* **builtins/torbox-search:** add only show user search results option ([eef55af](https://github.com/Viren070/AIOStreams/commit/eef55afbe0395e89740a98681221a2d4076bcef4))
* **builtins/torbox-search:** general improvements ([c48d37c](https://github.com/Viren070/AIOStreams/commit/c48d37c389404ae47de236a4a971e718f4143e5f))
* centralise TMDB credentials and automatically provide to addons when needed ([ed5893e](https://github.com/Viren070/AIOStreams/commit/ed5893ea50e6580879fea6be21857614d003eb1d))
* **frontend:** show logo from manifest for custom addons ([604ab02](https://github.com/Viren070/AIOStreams/commit/604ab023a85bcdfc21e62574d35d367a94510e44))
* handle streams provided in meta responses ([8014790](https://github.com/Viren070/AIOStreams/commit/8014790821c74cb3c3f7b1e03bd90f38a1261238))
* make `BASE_URL` required ([05d3cac](https://github.com/Viren070/AIOStreams/commit/05d3cac778b896c5f596f4cdd5ef33c24712487c))
* separate year matching into independent option, closes [#292](https://github.com/Viren070/AIOStreams/issues/292) ([c48d37c](https://github.com/Viren070/AIOStreams/commit/c48d37c389404ae47de236a4a971e718f4143e5f))
* support multiple `ADDON_PASSWORD`s ([1413075](https://github.com/Viren070/AIOStreams/commit/14130752a4116454f302f68964e672840dd9c615))
* update ([c48d37c](https://github.com/Viren070/AIOStreams/commit/c48d37c389404ae47de236a4a971e718f4143e5f))
* update ([05d3cac](https://github.com/Viren070/AIOStreams/commit/05d3cac778b896c5f596f4cdd5ef33c24712487c))


### Bug Fixes

* adjust error logging for metadata fetching ([1187f1a](https://github.com/Viren070/AIOStreams/commit/1187f1a8572e7353d185e367b5f2565a563857fc))
* **ai-search:** correctly check for tmdb api key ([a27a308](https://github.com/Viren070/AIOStreams/commit/a27a308ce584e934bab806f3c2652f686f6e107c))
* **astream:** add github link ([24124c4](https://github.com/Viren070/AIOStreams/commit/24124c43698c924168e10f583a1790bc0dd08117))
* block head requests on debrid resolve and add missing return ([c643cbb](https://github.com/Viren070/AIOStreams/commit/c643cbb3e764ec19a2c7bf0bae8dd61cd7ad6c67))
* **builtins/gdrive:** improve logging ([bba4e56](https://github.com/Viren070/AIOStreams/commit/bba4e5614e8b0a2c436ea6be9c3f8178cb00fb0a))
* **builtins/torbox-search:** adjust validation schemas for api ([6d8ea42](https://github.com/Viren070/AIOStreams/commit/6d8ea4274d07f2c257ce2dce0da7d6e68c420671))
* **builtins/torbox-search:** cache playback links for usenet ([7ae6127](https://github.com/Viren070/AIOStreams/commit/7ae612732f10a2898664bc01e1742e7e663e1c95))
* **builtins/torbox-search:** ensure errors are logged during usenet fetch ([4147ea3](https://github.com/Viren070/AIOStreams/commit/4147ea3c7e735f804dae63c6eadf86985bdc7534))
* **builtins/torbox-search:** ensure files are always added during scrape ([23b8aa1](https://github.com/Viren070/AIOStreams/commit/23b8aa1c18daccb43dd78441251fc82c5c682bd0))
* **builtins/torbox:** set type property at root to workaround https://github.com/colinhacks/zod/issues/2655 ([c66ef9e](https://github.com/Viren070/AIOStreams/commit/c66ef9e2f45606c495fc90be272617ad29b936c4))
* check for allowed regexes during filtering ([7b0b98f](https://github.com/Viren070/AIOStreams/commit/7b0b98f135cf7b68be309ff4c2ac313efef67b7c))
* correctly handle server side forcing of deprecated public proxy URLs ([1cdb0f3](https://github.com/Viren070/AIOStreams/commit/1cdb0f376efc72cf49d0842fd2f7725e353468a9))
* **debrid:** correctly handle request download link response ([91772fe](https://github.com/Viren070/AIOStreams/commit/91772fe0d3e045de90066075ea9266c56dd9ba85))
* don't allow empty URLs in environment variables ([53ca896](https://github.com/Viren070/AIOStreams/commit/53ca8969c717fa47e45d564b50a6d7e7e300356c))
* don't show errors during catalog pagination to avoid repeated requests ([d623305](https://github.com/Viren070/AIOStreams/commit/d62330531d4ae4cde716655a1bc474a3fa9dbbb8))
* don't validate config on get and adjust error handling ([063446e](https://github.com/Viren070/AIOStreams/commit/063446eedd2479b4b08f5e33c93d40e0d08304a3))
* ensure forced proxy information is always checked/used when provided ([05d3cac](https://github.com/Viren070/AIOStreams/commit/05d3cac778b896c5f596f4cdd5ef33c24712487c))
* ensure items are always removed from cache when TTL expires ([5325e50](https://github.com/Viren070/AIOStreams/commit/5325e5048c5a6b3ddd68e508a423d7ed18b3697d))
* fallback to stream addon name when stream name is not provided when stream passthrough is enabled ([c48d37c](https://github.com/Viren070/AIOStreams/commit/c48d37c389404ae47de236a4a971e718f4143e5f))
* **frontend:** add spacing between alerts in regex tab ([682c187](https://github.com/Viren070/AIOStreams/commit/682c18786b2a4b602bd7b7fafdf936a7250897e0))
* **frontend:** fix css issues in filter menu ([5e99e7a](https://github.com/Viren070/AIOStreams/commit/5e99e7adf7274b0992ca90dafa7d82c606a5be68))
* **frontend:** only break-all on code ([8e97599](https://github.com/Viren070/AIOStreams/commit/8e97599639a433385546e329b889ca503ed8c72a))
* improve error messages ([633f2d2](https://github.com/Viren070/AIOStreams/commit/633f2d24bbea0ad1b41204319d715dcd529567b1))
* log full error for unexpected errors during stream retrieval ([043de07](https://github.com/Viren070/AIOStreams/commit/043de074bdb3488ab7ab511cdc186aed4886ec43))
* match HDR10P for HDR10+ ([0d7c8d9](https://github.com/Viren070/AIOStreams/commit/0d7c8d92b19b89893daeaa254bd4767d60d9c127))
* only add access token header when present ([498282f](https://github.com/Viren070/AIOStreams/commit/498282fd8298df33a3d1e55d98cf37c01df48b18))
* override type to live for usa tv, argentina tv, and debridio tv ([05d3cac](https://github.com/Viren070/AIOStreams/commit/05d3cac778b896c5f596f4cdd5ef33c24712487c))
* pass name when creating usenet download ([9832f5e](https://github.com/Viren070/AIOStreams/commit/9832f5e60c5de8fe1d343f4bd86544d1a1ef207a))
* remove base when forming url object for addon validation ([40657bb](https://github.com/Viren070/AIOStreams/commit/40657bbc523840cded14cd639f3cff74111b32a2))
* remove debug logging and adjust builtin torbox search logs ([2a027ca](https://github.com/Viren070/AIOStreams/commit/2a027ca49b6fd48012eb614bfcd78ec9c96bbfb4))
* remove request headers from stream when proxied ([9dc718e](https://github.com/Viren070/AIOStreams/commit/9dc718e6b073c80514495d5af018b3a26023733d))
* set default year tolerance to 1 during migration and only if not already set ([3a3972b](https://github.com/Viren070/AIOStreams/commit/3a3972b76309bba9935fa7c0a0bc0cf6c72a4f63))
* simplify and fix bluray remux detection ([05d3cac](https://github.com/Viren070/AIOStreams/commit/05d3cac778b896c5f596f4cdd5ef33c24712487c))
* skip internal middleware in development environment ([8f4724e](https://github.com/Viren070/AIOStreams/commit/8f4724e5b3978378e297b2dcbdc9cb7020630b7c))
* skip mediafusion found but filtered message stream ([05d3cac](https://github.com/Viren070/AIOStreams/commit/05d3cac778b896c5f596f4cdd5ef33c24712487c))
* **stremthru-store:** ensure release groups don't get parsed as indexer ([05d3cac](https://github.com/Viren070/AIOStreams/commit/05d3cac778b896c5f596f4cdd5ef33c24712487c))
* **subhero:** add Portuguese (Brazil) option ([76801e2](https://github.com/Viren070/AIOStreams/commit/76801e2fe23e354b0d1c3fc0f1b8cf5e8b54417e))
* temporarily switch to fork for torbox api package ([c388ef3](https://github.com/Viren070/AIOStreams/commit/c388ef3fab264d54f866b43c3f86784c14a19eef))
* throw error on rate limit exceeded streams ([05d3cac](https://github.com/Viren070/AIOStreams/commit/05d3cac778b896c5f596f4cdd5ef33c24712487c))
* **webstreamr:** add missing emojis to message parser ([#294](https://github.com/Viren070/AIOStreams/issues/294)) ([3a53e35](https://github.com/Viren070/AIOStreams/commit/3a53e3575672a299c98e297b31d6f9bc692b7e6b))

## [2.8.2](https://github.com/Viren070/AIOStreams/compare/v2.8.1...v2.8.2) (2025-07-30)


### Bug Fixes

* allow all extra keys ([f8388ed](https://github.com/Viren070/AIOStreams/commit/f8388edfa04e7392c300742d44123f56dd32e1fc))
* assign encoded token to correct credential ID ([4963123](https://github.com/Viren070/AIOStreams/commit/49631231a1f2581b32f3deffc0584a369fb90326))
* **streamasia:** url encode mediaflow proxy password ([5bd55b5](https://github.com/Viren070/AIOStreams/commit/5bd55b5a58684fbb07293615a9118f06b5715ca3))
* url encode extra values ([2eea0a9](https://github.com/Viren070/AIOStreams/commit/2eea0a9ed5ea285d084973edfb4f63e9c5550525))

## [2.8.1](https://github.com/Viren070/AIOStreams/compare/v2.8.0...v2.8.1) (2025-07-30)


### Features

* support socks5 proxy for `ADDON_PROXY` ([de587bb](https://github.com/Viren070/AIOStreams/commit/de587bb2ff0c9f163453f9a67785dc6c3c440f50))


### Bug Fixes

* add explicit handling of passthrough type in deduplicator ([4797a33](https://github.com/Viren070/AIOStreams/commit/4797a33f7f4503298253489c00d32f56f88d73c4))
* adjust forced to top sort handling to avoid modifying sort criterias ([146cf16](https://github.com/Viren070/AIOStreams/commit/146cf16fbdcef338b352d6abb0506178ba8ba13a))
* correctly sanitise filename ([aa66213](https://github.com/Viren070/AIOStreams/commit/aa66213450739d3b5fdb0dc93551978a585b1311))
* enable result passthrough for tmdb collections ([2408109](https://github.com/Viren070/AIOStreams/commit/2408109bf2c17565c53a4dfc1f76e7521af3164c))

## [2.8.0](https://github.com/Viren070/AIOStreams/compare/v2.7.0...v2.8.0) (2025-07-29)


### Features

* add explicit redirect handling to avoid external requests and refactor precaching logic ([0e40299](https://github.com/Viren070/AIOStreams/commit/0e4029901bc3dd75570778ec937afa50fc2084f1))
* add force to top option for custom addons ([6a26e11](https://github.com/Viren070/AIOStreams/commit/6a26e11efcab5d96c4c96c8c79b06c44b42db2af))
* add more like this ([b1e46a2](https://github.com/Viren070/AIOStreams/commit/b1e46a2bd35a53c85c85ef568c68725a039a0940))
* add options to force streams to the top of the list in MoreLikeThis and TmdbCollections presets ([08adc25](https://github.com/Viren070/AIOStreams/commit/08adc25218549ab9f57a6511003b10d8bfeae54b))
* add result passthrough option ([86f7057](https://github.com/Viren070/AIOStreams/commit/86f7057a9fcc32ce2a603525719d49af4ed0b50d))
* add streamasia ([03afc6e](https://github.com/Viren070/AIOStreams/commit/03afc6e9aa1874b741c504bea1a32c0d73c7284b))
* **debridio-tv:** enable result passthrough by default and remove debug logs ([096751a](https://github.com/Viren070/AIOStreams/commit/096751a74ac7b7264ff58ba827ce19feb7817bbd))


### Bug Fixes

* allow empty id prefixes ([d39a301](https://github.com/Viren070/AIOStreams/commit/d39a301be60e8a3cf99d1cd1bfd795c333ee62d0))
* correctly handle encrypted public proxy url ([7c08137](https://github.com/Viren070/AIOStreams/commit/7c081377d12f36ac433541a2fe61e2a0d8f5cf5e))
* enable result passthrough for usa tv, argentina tv, and more like this ([74179aa](https://github.com/Viren070/AIOStreams/commit/74179aab4c929756a4ee178a0098df78cabc43ed))
* prevent streams from being proxied if urls match proxy or already have proxied set to true ([5320fcf](https://github.com/Viren070/AIOStreams/commit/5320fcf80f832955d7d4cefe9c6b1dca652293ae))

## [2.7.0](https://github.com/Viren070/AIOStreams/compare/v2.6.1...v2.7.0) (2025-07-28)


### Features

* add proxy public url option, deprecate `FORCE_PUBLIC_PROXY_` env vars and replace with `FORCE_PROXY_PUBLIC_URL` and `DEFAULT_PROXY_PUBLIC_URL` ([feb4651](https://github.com/Viren070/AIOStreams/commit/feb465176039e3cd5d2308dd8381775b7b1704f1))
* add RPDB redirect API with fallback support ([884b77e](https://github.com/Viren070/AIOStreams/commit/884b77ecd950962f0ee95c5540a7aeca6431bff8))
* allow customising addon description ([161a278](https://github.com/Viren070/AIOStreams/commit/161a2781668151ae04b8ac59fd871d65af08399d))
* allow disabling groups ([dddf80a](https://github.com/Viren070/AIOStreams/commit/dddf80ae438b742e254d6c7436a2bd5a394b7337))
* **frontend:** allow action prop in SettingsCard and use for catalogue and changelog card ([66d0823](https://github.com/Viren070/AIOStreams/commit/66d08234ac4fc9d9aac8daa1a81775d001159155))
* **frontend:** automatically refresh catalogs ([c5d6f06](https://github.com/Viren070/AIOStreams/commit/c5d6f064e8c75c0a0db62c50e9611fa855f57217))
* **frontend:** improve changelog card ([0bf3331](https://github.com/Viren070/AIOStreams/commit/0bf3331b6476db099c8e32771bbd2928b7b8b665))
* **frontend:** improve handling of old current versions and show available updates ([482ffc0](https://github.com/Viren070/AIOStreams/commit/482ffc04bdd6d99fa811b8051631213a72facee9))
* **frontend:** improve whats new card ([6508f70](https://github.com/Viren070/AIOStreams/commit/6508f7018a1335f05b99220e9bf01a79c87396c2))
* **frontend:** remove glowing effect ([0bcba95](https://github.com/Viren070/AIOStreams/commit/0bcba9599e0d7bbe7e967b5b2e4d935be390b9b1))
* **frontend:** update ui ([52179e1](https://github.com/Viren070/AIOStreams/commit/52179e1bd8bbcacf9a4880d6802b29d1ee51afb9))
* smarter caching for catalogs, meta, and manifests ([f259e4e](https://github.com/Viren070/AIOStreams/commit/f259e4ed7683ddf257cfa6c2887b84d60ab888aa))
* use separate cache instances per resource ([0a8e8e4](https://github.com/Viren070/AIOStreams/commit/0a8e8e4fe4ef9cbbe3a7e8a01b4c9698753cad0c))


### Bug Fixes

* add custom handlers for 3 digit season numbers ([31e1f34](https://github.com/Viren070/AIOStreams/commit/31e1f3422883c317dba3c07febfff97aa5e2a23c))
* add logs for parsing times and format time correctly ([a8bc9d1](https://github.com/Viren070/AIOStreams/commit/a8bc9d13a15fb83f0b45b43c21f59703ed961efa))
* add support for 'postgresql' scheme ([3065dfc](https://github.com/Viren070/AIOStreams/commit/3065dfcedd3c76cc0d7747eeef28523d736c2b9b))
* **core:** carry out deep link conversion on full meta responses too ([1d2699f](https://github.com/Viren070/AIOStreams/commit/1d2699f018fc2db4ab64bea9ef1c4908f184c0a1)), closes [#264](https://github.com/Viren070/AIOStreams/issues/264)
* **debridio-tmdb:** use exact language options ([762ce59](https://github.com/Viren070/AIOStreams/commit/762ce5968b96853ff1662512f231ca9b4caf037c))
* **debridio-tv:** correctly generate cache key ([4be707d](https://github.com/Viren070/AIOStreams/commit/4be707dbeeaf340511d28e7a8ed64506879cf1b9))
* **debridio-tvdb:** append preset ID to cache key ([1b3e8bf](https://github.com/Viren070/AIOStreams/commit/1b3e8bfee46130f3d45055bb9cc62682deb1d501))
* dont log errors when attempting to convert discover deep links ([f4c09c9](https://github.com/Viren070/AIOStreams/commit/f4c09c94220f46b5f9a6572cd9f21617fef4ebcf))
* encrypt default proxy public URL in status response if provided ([78229ee](https://github.com/Viren070/AIOStreams/commit/78229eea5bf0f23979e6b42dda0ac8ee9378ea67))
* ensure trusted is checked before validation on updateUser ([c805e49](https://github.com/Viren070/AIOStreams/commit/c805e49417b83540b9d699e1095ab5f089b02724))
* filter out unspecified resources from supported resources ([98c82c2](https://github.com/Viren070/AIOStreams/commit/98c82c27b4c8ec008d4c4161723e59f3438ed854)), closes [#277](https://github.com/Viren070/AIOStreams/issues/277)
* **frontend:** correctly set default channel ([c2a2541](https://github.com/Viren070/AIOStreams/commit/c2a2541fa0a70c26a96d65d52acada430ec67762))
* **frontend:** fix layout issues on changelog card on smaller screens ([ce2673e](https://github.com/Viren070/AIOStreams/commit/ce2673e39bf109db7514be70a80cbda296c389d1))
* **frontend:** wrap addon description in MarkdownLite in addon modal ([b7d4173](https://github.com/Viren070/AIOStreams/commit/b7d417367abea4c8aa1d0eec5ac35bf5593a40b3))
* handle edge cases for title during parsing ([913d591](https://github.com/Viren070/AIOStreams/commit/913d5913271670f5d9b5881b66be71197678386b))
* improve cache key generation ([4ae1370](https://github.com/Viren070/AIOStreams/commit/4ae13700c6e2a4a9eb693600d7f302a2fb845172))
* improve german regex pattern ([1da1e9e](https://github.com/Viren070/AIOStreams/commit/1da1e9e32263f6bf8c1846552ad00528192f872e))
* make 'end' parameter optional in slice function ([2d21435](https://github.com/Viren070/AIOStreams/commit/2d21435a45dba9fbd9d792ff490007e6a9c86d38))
* only add error and statistic streams to final list if condition allows processing ([b45a37d](https://github.com/Viren070/AIOStreams/commit/b45a37d7e4b95103e4d9df7ccf92b079c757bcff))
* **peerflix:** update default value of PEERFLIX_URL and update .env.sample ([5161c3c](https://github.com/Viren070/AIOStreams/commit/5161c3c6bf741ab8c4e7dcd273a756d0d683e35c))
* push error and statistic streams from first group results ([84976b6](https://github.com/Viren070/AIOStreams/commit/84976b63898e7ee9d0d0e95dd9d266197c2a78df))
* **tmdb-collections:** add stream parser to add collection name to stream.message and improve collection from movie option description ([b99fff0](https://github.com/Viren070/AIOStreams/commit/b99fff08b02fcb21ec9444ada26c022e40701232))
* **tmdb-collections:** use exact language options ([44ae0f6](https://github.com/Viren070/AIOStreams/commit/44ae0f68e6f97f26d3bfc821c6a9d4a44b7ae292))
* **tmdb:** use exact language options ([b72bbcc](https://github.com/Viren070/AIOStreams/commit/b72bbcc530a0e3dcf8af78051bee36bbd73be3eb))
* update German regex pattern for improved language detection ([01e9a99](https://github.com/Viren070/AIOStreams/commit/01e9a9979c4cac96728200a31b78e2920b8e677b))
* use correct warn method for logging for meta failure during precaching ([1514724](https://github.com/Viren070/AIOStreams/commit/15147249c0a2ed79a4d4e878bce2dbd79c05b920))

## [2.6.1](https://github.com/Viren070/AIOStreams/compare/v2.6.0...v2.6.1) (2025-07-16)


### Bug Fixes

* correctly extract extras for subtitle requests ([a1cbeb2](https://github.com/Viren070/AIOStreams/commit/a1cbeb2880a4abaf43f3c2fe9eabab8239e024df))
* **debridio-tv:** add new zealand option ([3dd2e7a](https://github.com/Viren070/AIOStreams/commit/3dd2e7a3c5189da1b31dbc6f3044477cd065dc91))
* **fkstream:** allow overriding services ([952dda8](https://github.com/Viren070/AIOStreams/commit/952dda8bd106a5176d12d554280e620219576d12)), closes [#268](https://github.com/Viren070/AIOStreams/issues/268)

## [2.6.0](https://github.com/Viren070/AIOStreams/compare/v2.5.4...v2.6.0) (2025-07-16)


### Features

* add ai search addon to marketplace ([c9c1bab](https://github.com/Viren070/AIOStreams/commit/c9c1babc2acaa5d92e3230382bf3dcfca2f874d5))
* add AIO Subtitle addon to marketplace ([db191fd](https://github.com/Viren070/AIOStreams/commit/db191fd430b17b8452fc6e4a0b2f776f9463f3b3))
* add fkstream to marketplace ([ee72f3a](https://github.com/Viren070/AIOStreams/commit/ee72f3a1ed4f137ba07a1e23c381b257acaa2bde)), closes [#260](https://github.com/Viren070/AIOStreams/issues/260)
* add statistics position option to control where statistic streams appear ([47656d0](https://github.com/Viren070/AIOStreams/commit/47656d0413996ae475b6c25d9503fb60595f8429))
* add subhero to the marketplace ([e70920a](https://github.com/Viren070/AIOStreams/commit/e70920a2701db19796146c486558a59939e616cd))
* extract episode count during precaching to automatically precache next season when necessary ([6f0e79a](https://github.com/Viren070/AIOStreams/commit/6f0e79a5d9a8951e882251dc7a48d7a70046a0d8))
* **frontend:** move tmdb access token setting to services menu ([9101acb](https://github.com/Viren070/AIOStreams/commit/9101acb72f02ec5d5573e41e138797040ef39c0a))
* **webstreamr:** update provider list and automatically provide mediaflow details if possible ([dbde122](https://github.com/Viren070/AIOStreams/commit/dbde1225e4b7c3505009b97e1454fd3f09840625))


### Bug Fixes

* add fkstream, subhero, aio subtitle to startup logs and sample .env ([130be7d](https://github.com/Viren070/AIOStreams/commit/130be7dc16ce2e4e37d59d7ff3c66afe5b08f5b6))
* add socials option to ai search ([28f7863](https://github.com/Viren070/AIOStreams/commit/28f786339e12b182856764d31605c76610a75335))
* adjust extras schema to allow more than 1 extra ([7ba880e](https://github.com/Viren070/AIOStreams/commit/7ba880e9a74b5f6e7b49b2bcff8dbda6b13a159d)), closes [#263](https://github.com/Viren070/AIOStreams/issues/263)
* **aiosubtitle:** rename language option to languages and use correct default timeout ([603af9a](https://github.com/Viren070/AIOStreams/commit/603af9a7e97226272300377f5ac6dc2bb62e816b))
* allow any string for thumbnail ([4652eb6](https://github.com/Viren070/AIOStreams/commit/4652eb650273f780cb77e42c8aaab34e63ce90a0))
* **core:** set groups to undefined during precaching ([02d4cf7](https://github.com/Viren070/AIOStreams/commit/02d4cf742b0d6be75b4cf281b47ef7dd75a9affb))
* **core:** use structuredClone for cache item values to ensure immutability ([465b7a4](https://github.com/Viren070/AIOStreams/commit/465b7a40a34909bc84290da37cefbe82f3131ea4))
* correct spelling of ALLEDEBRID_SERVICE to ALLDEBRID_SERVICE ([b67f38a](https://github.com/Viren070/AIOStreams/commit/b67f38ac85033f48efea412f90945f7f15802ee0))
* **debridio-tv:** update channel list ([67509a4](https://github.com/Viren070/AIOStreams/commit/67509a43def9e01250beaa62bddb6207d399b5be))
* ensure number types always have integer step of at least 1 ([ac4d209](https://github.com/Viren070/AIOStreams/commit/ac4d209879b64a64d7df600a2b01c8164fe726c5))
* ensure string validations are carried out against password type ([66d4a96](https://github.com/Viren070/AIOStreams/commit/66d4a96ad20cea105cc23c19945febdf4cf10e56))
* **frontend:** revert 3a82b796c56627d21ede53b91f47315cbb46c1e4 and clean options before processing ([880817a](https://github.com/Viren070/AIOStreams/commit/880817a1ad100799826dbde10e87c303b74b958e))
* **frontend:** show puzzle icon for addons without logo ([f74fbb2](https://github.com/Viren070/AIOStreams/commit/f74fbb289b208f1ea082e74675b7bd274153d5f4))
* **frontend:** strictly rely on value during selection ([3a82b79](https://github.com/Viren070/AIOStreams/commit/3a82b796c56627d21ede53b91f47315cbb46c1e4))
* improve parsing for debridio watchtower, nuviostreams, and webstreamr ([9febeeb](https://github.com/Viren070/AIOStreams/commit/9febeeb86af023fed32dc25dc89dfdad09406886))
* **nuviostreams:** add animepahe provider ([00862c0](https://github.com/Viren070/AIOStreams/commit/00862c05926a18766592bc3a177075b14ced90a4))
* only move to next season when it exists and correct logs ([3050b41](https://github.com/Viren070/AIOStreams/commit/3050b41e937fa24dcfb146a953862c4054cf4a0f))
* remove unnecessary debug logs ([0e24a6a](https://github.com/Viren070/AIOStreams/commit/0e24a6aa961c0dee200ea018caec06b23134d6cb))
* replace discover deep links where possible ([aa084d3](https://github.com/Viren070/AIOStreams/commit/aa084d35d646f05cc2dea7111ad34ba5d1a6d661)), closes [#264](https://github.com/Viren070/AIOStreams/issues/264)


### Performance Improvements

* always fetch from all groups in parallel ([0ce1338](https://github.com/Viren070/AIOStreams/commit/0ce13389a066a05184bc1aaea0b2806b22d01a1f))

## [2.5.4](https://github.com/Viren070/AIOStreams/compare/v2.5.3...v2.5.4) (2025-07-12)


### Bug Fixes

* ensure catalog.extra is initialised before pushing new genre options ([dc9c8a4](https://github.com/Viren070/AIOStreams/commit/dc9c8a40775ba13d66ff7a762147b50e4b414974))

## [2.5.3](https://github.com/Viren070/AIOStreams/compare/v2.5.2...v2.5.3) (2025-07-11)


### Bug Fixes

* only add aiostreamserror to idPrefixes if already defined ([ebe46d7](https://github.com/Viren070/AIOStreams/commit/ebe46d7c43acc70fdb52f7aeca41aeda27bf7df7))
* only log warning for missing idPrefixes when needed ([08ec779](https://github.com/Viren070/AIOStreams/commit/08ec779be3bd307e0fda9766301d80fdc39a8f3e))

## [2.5.2](https://github.com/Viren070/AIOStreams/compare/v2.5.1...v2.5.2) (2025-07-11)


### Features

* add statistic stream options to see statistics in stremio ([261b878](https://github.com/Viren070/AIOStreams/commit/261b87872a2882886ec26970614a504dc2f7cd97))


### Bug Fixes

* account for query parameters in manifest urls for custom addons during validation ([3ad1e7c](https://github.com/Viren070/AIOStreams/commit/3ad1e7c61f36d12dfb046c676a401b0e3f97604b))
* add skipReasons logging for seeder ranges ([a06ac34](https://github.com/Viren070/AIOStreams/commit/a06ac34061e571fe7599eeca5a0fce6d9607b37f))
* correct spelling of 'Crunchyroll' in streaming catalogs preset ([cb423d1](https://github.com/Viren070/AIOStreams/commit/cb423d152dc015b37b3d317c80907b357f7ee154))
* **debridio-watchtower:** ensure resolution is always parsed ([6a0bf09](https://github.com/Viren070/AIOStreams/commit/6a0bf09de660198cd317bcd97ec8777aa4723e74))
* **debridio-watchtower:** update stream parser ([542863e](https://github.com/Viren070/AIOStreams/commit/542863e2a807d18cd6d32c7ba8fa111a711ec37a))
* forward manifest parsing errors ([9748ecb](https://github.com/Viren070/AIOStreams/commit/9748ecb576320db85c3a5c81a9d67e8f80dd5a4c))
* **frontend:** remove menu query param on start/'about' menu ([275a2de](https://github.com/Viren070/AIOStreams/commit/275a2de9605c01911714574a040d27f2c3977c76))
* only log warning for missing idPrefixes for non 'catlaog' resources ([f8065c9](https://github.com/Viren070/AIOStreams/commit/f8065c9e9ad6959c51f664f377ee75a221a92c32))
* only standardise upon valdiation ([e980c1e](https://github.com/Viren070/AIOStreams/commit/e980c1e0b3a5026b5efdfd8bd812b6bfef90bc45))
* pass fileIdx through for p2p streams ([0076339](https://github.com/Viren070/AIOStreams/commit/00763397a1b2952f2a99c2e57e8c275863d5aa54))
* provide meta for catalog errors ([f4050d6](https://github.com/Viren070/AIOStreams/commit/f4050d6f388a774751412f89a1e1ff1210aa76c0))
* set customised logo to undefined when empty ([7d0b60e](https://github.com/Viren070/AIOStreams/commit/7d0b60efa1f4ec1fc2de6402ffe8b2f6b2c9d2ca))
* set loading to false in the case of an error upon fetching the new manifest URL ([707a1f3](https://github.com/Viren070/AIOStreams/commit/707a1f3fecb781650078d5c3ca7db3842c102869))
* standardise manifest URL during validation for custom addon updates ([8314cae](https://github.com/Viren070/AIOStreams/commit/8314cae4811d7e2307498dc0cda12b7822518708))
* update director to allow string ([2c924ba](https://github.com/Viren070/AIOStreams/commit/2c924bac56e2a3d81cc1fe6ae380286e7fe93b58))
* update publicIp schema to allow empty string in addition to valid IP ([0539fe4](https://github.com/Viren070/AIOStreams/commit/0539fe49a8cfe8d18525262256388a60691b8e23)), closes [#250](https://github.com/Viren070/AIOStreams/issues/250)
* use correct property in skipReasons for seeder ranges ([c54b2b6](https://github.com/Viren070/AIOStreams/commit/c54b2b66f050827b6e41db1bf486da3140683487))

## [2.5.1](https://github.com/Viren070/AIOStreams/compare/v2.5.0...v2.5.1) (2025-07-04)


### Bug Fixes

* ensure proxy IP is only used when enabled ([12434b2](https://github.com/Viren070/AIOStreams/commit/12434b29decb55deb6a99d99e727fc3750ab25f3))
* ensure searchable is false when no extras are defined ([ff5c9b2](https://github.com/Viren070/AIOStreams/commit/ff5c9b28cb19e89171254d832a53989d4474f6e9))
* support configuring custom addons with stremio:// protocol ([5040980](https://github.com/Viren070/AIOStreams/commit/5040980c82f019fa8543a7f74a1ac153430620b0))

## [2.5.0](https://github.com/Viren070/AIOStreams/compare/v2.4.2...v2.5.0) (2025-07-03)


### Features

* add 'donate' option to social icons ([bcbc793](https://github.com/Viren070/AIOStreams/commit/bcbc7936e5049fc7d42a183298b473c2bd324509))
* add configurable minimum interval for precaching same episode by same user ([dd9b476](https://github.com/Viren070/AIOStreams/commit/dd9b476fd1ec9210cb0f1566894b6af6faf39ee2))
* add configure button for custom addons ([4ebd110](https://github.com/Viren070/AIOStreams/commit/4ebd1107737080bbe561b7e7e5735c6fb7d58a00))
* add disable search catalog modifier ([7a824d0](https://github.com/Viren070/AIOStreams/commit/7a824d0d2d525ac7d10ca5f4efc8b47e9dbec754))
* add included stream expression filters ([102c71f](https://github.com/Viren070/AIOStreams/commit/102c71f53164b950bba03e30571f8a2432b8aafd))
* add OpenSubtitles V3 +/Pro ([64e0d4d](https://github.com/Viren070/AIOStreams/commit/64e0d4df39c2405d72a5c14fde93070e55b30708))
* add separate configurable timeouts for different resource requests ([be18508](https://github.com/Viren070/AIOStreams/commit/be18508174d416826e31dc50c434c3a6e283503f))
* add SubDL addon ([5245a7a](https://github.com/Viren070/AIOStreams/commit/5245a7a9b862b78104b616b2ae5fdb197d4a49c1))
* add subsource ([98d890b](https://github.com/Viren070/AIOStreams/commit/98d890bae81509f5eaa106e17841c4ba6cf5c26e))
* add validation for min/max constraints in multi-select options ([e9d74bd](https://github.com/Viren070/AIOStreams/commit/e9d74bd1177f8d8ecc1a1f89fd0a12419d2d3417))
* allow hiding all catalogs from home and preserve 'None' option ([a82edc0](https://github.com/Viren070/AIOStreams/commit/a82edc0911cdea46cca306ad97abc39ad48ac67f))
* allow setting headers for specific domains ([160d9a7](https://github.com/Viren070/AIOStreams/commit/160d9a72a9e734bb2bd209b281448eb2dab83873))
* expose value of LOG_SENSITIVE_INFO through status API ([e8183aa](https://github.com/Viren070/AIOStreams/commit/e8183aa7255c0f5baf2ec2929359a7782f90cb90))
* implement SkipStreamError to handle external download streams from wrapped AIOs ([3631ff6](https://github.com/Viren070/AIOStreams/commit/3631ff6ab55e1fdd5b8c574ac261d4cc1d54636b))
* improve ui consistency for type input in edit modal for catalgos ([e913bd7](https://github.com/Viren070/AIOStreams/commit/e913bd7ea6ca5eb0e0fc0f72a30b600e15868788))
* lower default timeout to 10000 ([4a2998e](https://github.com/Viren070/AIOStreams/commit/4a2998e30ad459d1a6434bfdc11d7eb340c1c112))
* **mediafusion:** add 'Contributor Streams' option and parsing ([838f031](https://github.com/Viren070/AIOStreams/commit/838f0318d49f150acee7f28c2032593d2325f19b))
* perform deduplication on each group fetch ([8d02554](https://github.com/Viren070/AIOStreams/commit/8d02554351ae34c2450bffbe90d72125cc7764f0))
* swap addon name and type position for each catalog ([efc99ab](https://github.com/Viren070/AIOStreams/commit/efc99abb9e02008eebc43f392509ae82197a60d8))
* update .env.sample and startup logging ([16c9958](https://github.com/Viren070/AIOStreams/commit/16c9958162ac897e31165e191790250ff6659f74))
* update OpenSubtitles V3 Pro description ([cfa9cfc](https://github.com/Viren070/AIOStreams/commit/cfa9cfcfefe65f735ea916d73f37ffe552d710a8))


### Bug Fixes

* add space after link in AddonGroupCard for improved readability ([b9ef30c](https://github.com/Viren070/AIOStreams/commit/b9ef30cc519d2c095f0019e72b406eacf3d646a8))
* add validation for all stream expression filters ([6039a57](https://github.com/Viren070/AIOStreams/commit/6039a57e90a11411649990d646b2bc96723ea8bf))
* correctly log headers ([5e2053a](https://github.com/Viren070/AIOStreams/commit/5e2053a73b5b8a60d81d56d1867cd45ad214c759))
* increase maximum length for stream expression filters ([e2d75b4](https://github.com/Viren070/AIOStreams/commit/e2d75b4d311b9ad72cfcf832ec346219489ac860))
* **mediafusion:** ensure contributor streams are only included for one instance ([0e5dd95](https://github.com/Viren070/AIOStreams/commit/0e5dd95980e0efc0bc903d1f7becfe7681540848))
* **nuviostreams:** update provider list ([2867d03](https://github.com/Viren070/AIOStreams/commit/2867d035370854d06ac1984e04685d9cc1285375))
* only allow hiding catalogs that don't have any extra requirement ([6997f1c](https://github.com/Viren070/AIOStreams/commit/6997f1c2eeea1fb63b86528b43b2ad58b920c35e))
* remove addon name and regex matched from external download links ([11e5fec](https://github.com/Viren070/AIOStreams/commit/11e5fecf9d524fe6f3cf7ecd613f83f1496fcb65))
* return an empty array when no included stream expressions are provided ([74c764c](https://github.com/Viren070/AIOStreams/commit/74c764cdac87e15982d0d395c7dc7fa40b2f8c59))
* support selecting unknown visual tags, audio tags, audio channels, and languages in SEL ([735a326](https://github.com/Viren070/AIOStreams/commit/735a326aa4a882667741f7b5773aaa0e54a67978))
* use correct env var name for stream expression limit in startup logs ([e7709e7](https://github.com/Viren070/AIOStreams/commit/e7709e73ab414c0325c9d055d648f9103aff9a05))
* use correct env var name in sample .env for ST Torz/Store URL adjustments ([322a5e1](https://github.com/Viren070/AIOStreams/commit/322a5e14ac1a26428ea12a351a30e12bc621a779))

## [2.4.2](https://github.com/Viren070/AIOStreams/compare/v2.4.1...v2.4.2) (2025-06-27)


### Bug Fixes

* **debridio:** add Italy option ([7774310](https://github.com/Viren070/AIOStreams/commit/77743105de53e5de76ef4f4224883d57cc559bee))

## [2.4.1](https://github.com/Viren070/AIOStreams/compare/v2.4.0...v2.4.1) (2025-06-27)


### Bug Fixes

* add 'Clip' as valid type for Trailer ([025f622](https://github.com/Viren070/AIOStreams/commit/025f622002c1409ed6d0e997ac4ee3d857bf10ba))
* adjust defaults ([78d4d60](https://github.com/Viren070/AIOStreams/commit/78d4d604ca732d4f96ba9927724c7935e9a956d8))

## [2.4.0](https://github.com/Viren070/AIOStreams/compare/v2.3.2...v2.4.0) (2025-06-27)


### Features

* add always precache option ([d4ff4a2](https://github.com/Viren070/AIOStreams/commit/d4ff4a2c0c913e7c6e3754ecb9fd72b45b1f864d))
* add slice function to stream expression ([321b325](https://github.com/Viren070/AIOStreams/commit/321b32584014d20d8e78f66b4cef313d0cd22f0c))
* add USA TV and Argentina TV ([e29800a](https://github.com/Viren070/AIOStreams/commit/e29800a0ab159940cafa11f0d69d4bc3f46c918c))
* allow disabling user agent ([305ebd8](https://github.com/Viren070/AIOStreams/commit/305ebd84c8040866fc45fe1879921e3a7bb93997))


### Bug Fixes

* apply filters and precomputation to streams after each group fetch ([78144d0](https://github.com/Viren070/AIOStreams/commit/78144d02135072681237eae8bd5b11bf8fc3f991))
* fix filtering ([32b1c3c](https://github.com/Viren070/AIOStreams/commit/32b1c3c3b384fad4109520c5730e8076cb2c6ebc))
* include headers in logs ([4b9f268](https://github.com/Viren070/AIOStreams/commit/4b9f268b8f399a30f47d2140ecd9afd2856f284a))
* pass specified services in DebridioPreset ([e264db6](https://github.com/Viren070/AIOStreams/commit/e264db6fc57ce58da476deadef5b3684228eba73))
* set excludeUncached to false during pre-caching ([62aed42](https://github.com/Viren070/AIOStreams/commit/62aed42b07adf24c42cd5ac6c3a43d323e210890))
* skip failed addons on manifest fetch ([cada0de](https://github.com/Viren070/AIOStreams/commit/cada0de63ac8602adabd2af2b04015f87697668e))
* **streamfusion:** remove service requirement, enable torrent providers, lower limits ([3d856a2](https://github.com/Viren070/AIOStreams/commit/3d856a252dd77d27c81d4539ad848af95f1ca0dd))

## [2.3.2](https://github.com/Viren070/AIOStreams/compare/v2.3.1...v2.3.2) (2025-06-24)


### Bug Fixes

* only show warning when no idPrefixes are given ([832deae](https://github.com/Viren070/AIOStreams/commit/832deaed64ea977d493d3815a58f7528aa7b03e1))
* remove folderSize from downloadable streams ([baf4c46](https://github.com/Viren070/AIOStreams/commit/baf4c461682fae5dd30e809897498f5d5a62482b))
* remove length requirement for string properties in ManifestSchema ([b009511](https://github.com/Viren070/AIOStreams/commit/b00951144925f174a30b0e2858f963c6cbee3837))

## [2.3.1](https://github.com/Viren070/AIOStreams/compare/v2.3.0...v2.3.1) (2025-06-24)


### Bug Fixes

* set idPrefixes to undefined for new resources too ([97894be](https://github.com/Viren070/AIOStreams/commit/97894be562ef28a4ddd3887093481f60d4e6b3f1))

## [2.3.0](https://github.com/Viren070/AIOStreams/compare/v2.2.1...v2.3.0) (2025-06-24)


### Features

* add `EXPOSE_USER_COUNT` set to false by default ([3e9820b](https://github.com/Viren070/AIOStreams/commit/3e9820bc3de6bca391259026523a07d63e8c90e7))
* add more fields to bingeGroup ([f53c8ca](https://github.com/Viren070/AIOStreams/commit/f53c8cab1f3465ebf639e035824b7b3c2e069203))
* add tmdb addon ([96bf1de](https://github.com/Viren070/AIOStreams/commit/96bf1de8bd5a44b10bc3ada6dd8e1cd5c11b1d2e))
* add torrentsdb ([aebef33](https://github.com/Viren070/AIOStreams/commit/aebef33432d9d21c5c90577da73fc21803432b83))
* improve parsing for debridio tv ([320dbb2](https://github.com/Viren070/AIOStreams/commit/320dbb29020cc499c4d806f904feb0f4d45730d3))


### Bug Fixes

* add discovery+ option to streaming catalogs ([3b47339](https://github.com/Viren070/AIOStreams/commit/3b473393e201c32afbe5301a1d5ff9026b1f5718))
* make sorting in deduplicator consistent ([b15efd5](https://github.com/Viren070/AIOStreams/commit/b15efd5529d1246e538b25797930bcbab874b73b))
* only extract folder size if difference is large enough ([3d7808b](https://github.com/Viren070/AIOStreams/commit/3d7808b92cde840dac242ad8f52fd671a02199fb))
* set idPrefixes to undefined when an addon for that resource doesn't provide it ([f3ff7c5](https://github.com/Viren070/AIOStreams/commit/f3ff7c53d2ad4d6c809c1f27d5be3177969f4841))

## [2.2.1](https://github.com/Viren070/AIOStreams/compare/v2.2.0...v2.2.1) (2025-06-22)


### Bug Fixes

* add catalog and meta resources to mediafusion preset ([ee492e2](https://github.com/Viren070/AIOStreams/commit/ee492e2b218bbad813426368ec7f30ecedc79e59))
* add min and max constraints validation for options in config ([675eaf0](https://github.com/Viren070/AIOStreams/commit/675eaf0b6340ed52b2d0267442a24448048b04cb))
* allow null values in options array for manifest extras ([99d66e8](https://github.com/Viren070/AIOStreams/commit/99d66e835c421af0ad6c86500dc38f93b8d85ca3))
* correct property name from 'seeders' to 'seeder' in includedReasons ([912fa49](https://github.com/Viren070/AIOStreams/commit/912fa4910e097c2ec1424ac360482d56b51e6022))
* **frontend:** add sensible steps and remove min max constraint in NumberInput for TemplateOption ([1119721](https://github.com/Viren070/AIOStreams/commit/1119721054d77cf7729ed27cf7b4593237bc3675))

## [2.2.0](https://github.com/Viren070/AIOStreams/compare/v2.1.0...v2.2.0) (2025-06-22)


### Features

* add 'not' function to BaseConditionParser for filtering streams ([44d2c4c](https://github.com/Viren070/AIOStreams/commit/44d2c4c8708dae8c07370b16d6ca5e7750369ddb))
* add logging for include details/reasons during filtering ([9de901d](https://github.com/Viren070/AIOStreams/commit/9de901d22b6e3c8ae515f41fccb63447283492b8))
* add merge function in BaseConditionParser ([f223368](https://github.com/Viren070/AIOStreams/commit/f22336800ae952b6f3e703006075b4360da94524))
* add regexMatchedInRange function to BaseConditionParser ([cc2f5f7](https://github.com/Viren070/AIOStreams/commit/cc2f5f7608f8dbd3f9d52031e0e6da377d9031b0))
* add support for required and preferred filter conditions ([d9281bd](https://github.com/Viren070/AIOStreams/commit/d9281bd978f186a50f04ead98c6fcca41bb32bfb))
* adjust wording and naming of expression/condition parser ([a06aea9](https://github.com/Viren070/AIOStreams/commit/a06aea923cdad1540d2edb858ce1de1412d5dd11))
* apply filter conditions last ([41d507a](https://github.com/Viren070/AIOStreams/commit/41d507a679af598fbfb4e9391688f1dc70613a5c))
* enable addition and subtraction in base Parser ([c4e65f8](https://github.com/Viren070/AIOStreams/commit/c4e65f83b3a0157ec87b775d8967017bfd425ee8))
* handle missing debridio api key for clear errors ([ad4a51c](https://github.com/Viren070/AIOStreams/commit/ad4a51caa11c4447cff59ce6f07cf2a870d8f297))
* improve condition parser functions to support multiple parameters ([110146c](https://github.com/Viren070/AIOStreams/commit/110146c088ceebc1472eb8f5442d966faabb0278))
* loop through optionMetas to ensure new options are validated too and ignore individual errors from presets when necessary ([2ffc82c](https://github.com/Viren070/AIOStreams/commit/2ffc82c864878e0d212bbfa6582044555ba6fc78))
* support multiple regex names in regexMatched function ([455f430](https://github.com/Viren070/AIOStreams/commit/455f4307fdee14098c9b3766322dd47682e7d270))
* use title modifier for title in light gdrive formatter ([e542989](https://github.com/Viren070/AIOStreams/commit/e542989038ad253a098cce41e9480a2927c7514a))


### Bug Fixes

* actually use the streams after applying filter conditions ([4bc0259](https://github.com/Viren070/AIOStreams/commit/4bc0259dad92d636f338aae4b0b4af0cb0666d2a))
* allow empty regex names in ParsedStreamSchema and AIOStream ([cf39cdf](https://github.com/Viren070/AIOStreams/commit/cf39cdfee14d41bb67e9a8bff2d720e7d33cffc5))
* **debridio:** update preset to support new version ([#213](https://github.com/Viren070/AIOStreams/issues/213)) ([23e8078](https://github.com/Viren070/AIOStreams/commit/23e8078b3f5aaa7554857e3fefd0a49ba4d2f6b7))
* ensure comparison checks for deduplications are carried out when needed ([c7bb0c8](https://github.com/Viren070/AIOStreams/commit/c7bb0c8bee69b82688f08e005985b3a8e6436048))
* extract streamExpressionMatched from AIOStream parser ([7e65738](https://github.com/Viren070/AIOStreams/commit/7e657380d7f0c2cfd01b3367e9bd876465a710d8))
* fallback to parent get filename method when filename not found in description for mediafusion ([cfb5977](https://github.com/Viren070/AIOStreams/commit/cfb59771fc9bc23b3b982bfbfce75436ca4f37fa))
* fallback to using parsed properties from folder when undefined in file and correctly merge array properties ([8eb9b7a](https://github.com/Viren070/AIOStreams/commit/8eb9b7a92efbbf76991d532b828ab48070f13b6d))
* filter out uuid in filtered export ([bd21b36](https://github.com/Viren070/AIOStreams/commit/bd21b364d27cbcc72a464c14eb372ffbd8e33a51))
* **formatters:** make title modifier return consistent cases with each word titled ([3e6b45a](https://github.com/Viren070/AIOStreams/commit/3e6b45a554bdc15c473e64bc22cee5d0b8c7de7f))
* handle invalid addon password error separately for catalog API to be more clear ([a2275cc](https://github.com/Viren070/AIOStreams/commit/a2275cce1bcdf37ba7dd65016a544b222e8ee3a4))
* ignore port in host check ([e73be92](https://github.com/Viren070/AIOStreams/commit/e73be9298d82dbb2a9b492cb636c5bd5d82fd1e0))
* normalize case sensitivity in condition parser filters for resolutions, qualities, encodes, types, visualTags, audioTags, audioChannels, and languages ([87d2ffb](https://github.com/Viren070/AIOStreams/commit/87d2ffba7f8b8fc3e7ce70372e4f4932aa86bbc5))
* only form keyword patterns when length of array is greater than 0 ([9136694](https://github.com/Viren070/AIOStreams/commit/91366943bb813fd99cd6c4775952c8bc5af9d54f))
* rename 'not' function to 'negate' to avoid conflicts ([8477584](https://github.com/Viren070/AIOStreams/commit/8477584f9e65aae796c7aa432ffdbc36212f3260))
* update credentials field to allow empty strings ([c006321](https://github.com/Viren070/AIOStreams/commit/c00632146d4980ec5a640b54eeb3bbd63f999189))

## [2.1.0](https://github.com/Viren070/AIOStreams/compare/v2.0.1...v2.1.0) (2025-06-20)


### Features

* allow disabling pruning and disable it by default ([85c0ec1](https://github.com/Viren070/AIOStreams/commit/85c0ec1b5436af1115f97149f87b41aba41fe3ff))
* allow specifying providers in torrentio ([8e5f4b5](https://github.com/Viren070/AIOStreams/commit/8e5f4b520cbcf472598a955039dc33bdda676bd5))
* enable conditional operators in parser, allowing ternary statements in filter conditions ([eb6edfc](https://github.com/Viren070/AIOStreams/commit/eb6edfc3f1cb1c6a79400d2311cbe8811f1d284c))
* extract folder size for stremthru torz ([e775562](https://github.com/Viren070/AIOStreams/commit/e775562e3c736fb4d652a161a7e29f3fcd28be1f))
* improve cache stats logging ([d47eee0](https://github.com/Viren070/AIOStreams/commit/d47eee002112f6330d1b74920199bface0105eed))
* improve save install page ([a115e59](https://github.com/Viren070/AIOStreams/commit/a115e5906f568b630425276cf321a931b37aadf1))
* only add foldername if different and parse info from both folder and filename ([6eed23f](https://github.com/Viren070/AIOStreams/commit/6eed23f445d017ae6d18e9874978a8874350d006))


### Bug Fixes

* add enableCollectionFromMovie option to TMDB Collections ([71d9fe0](https://github.com/Viren070/AIOStreams/commit/71d9fe093cad1566172206d0a87662358bd446a6)), closes [#194](https://github.com/Viren070/AIOStreams/issues/194)
* add stream as supported resource for TMDB Collections ([d2ef215](https://github.com/Viren070/AIOStreams/commit/d2ef2154fda902900751c47527ff52390506bd54))
* add validation to pruneUsers method to ensure negative maxDays input is not used ([6b597b3](https://github.com/Viren070/AIOStreams/commit/6b597b31306fbe42d4104a71f9f330db32d9cda5))
* adjust idPrefixes handling to improve compatibility in most cases ([7fa8ba7](https://github.com/Viren070/AIOStreams/commit/7fa8ba71fbb682d077fb5c8ccfbadfb0050bea80))
* change all debrid service name to AllDebrid ([a89cdca](https://github.com/Viren070/AIOStreams/commit/a89cdca583e50c3bf66432bbb721797954323ba6)), closes [#208](https://github.com/Viren070/AIOStreams/issues/208)
* convert live types to http for webstreamr ([64977ca](https://github.com/Viren070/AIOStreams/commit/64977caeffe2cb6b95714916c14bfa006502c386))
* don't pass encoded_user_data header if URL is overriden ([ed2c0f5](https://github.com/Viren070/AIOStreams/commit/ed2c0f5800592c6bf140dc1f9ea8bdb9057d1d55))
* exit auto prune when max days is less than 0 ([ee1ddc0](https://github.com/Viren070/AIOStreams/commit/ee1ddc07389d01b382f19fa46e434ca93f41d3e8))
* explicitly check for unknown in version and default to 0.0.0 for manifest response ([8664e00](https://github.com/Viren070/AIOStreams/commit/8664e004e2553ffb675131488a4c4eab70ede7b3)), closes [#198](https://github.com/Viren070/AIOStreams/issues/198)
* extract size for nuviostreams ([ebbd7ec](https://github.com/Viren070/AIOStreams/commit/ebbd7ec3b24d11abc2806e9edbd2aeaee45faa09))
* fix error handling in config modal ([5182a07](https://github.com/Viren070/AIOStreams/commit/5182a07ac49d1aa79f515d72c71c7494a27866dd))
* **frontend:** filter out proxy credentials and url in export when exclude credentials is true ([3c31939](https://github.com/Viren070/AIOStreams/commit/3c319391b86e6efa530aab5b8cd04ad9341867d1))
* handle empty addon name in stream results and update description for addon name field ([5612140](https://github.com/Viren070/AIOStreams/commit/5612140ffee8b8e8804d36efdfd22e6f110b32ef))
* handle pikpak credentials for mediafusion ([eee444f](https://github.com/Viren070/AIOStreams/commit/eee444f376136ed04257187c4bb1ddc05f05a3f5))
* include addon name in error messages for invalid manifest URLs ([abf99c1](https://github.com/Viren070/AIOStreams/commit/abf99c1768f3cf86d6f58ec256705ae235f9d8f9))
* make types optional in ManifestSchema ([5281756](https://github.com/Viren070/AIOStreams/commit/5281756c78e362d3c48cc4469c07c17df9350d9c))
* make types required and provide array based on resources object array ([01cf37f](https://github.com/Viren070/AIOStreams/commit/01cf37f8340a9fd130ecb19c93dc7a9863eab012))
* manually override type to http for watchtower and nuviostreams ([1fb00a4](https://github.com/Viren070/AIOStreams/commit/1fb00a4317605ee9a5d0da73a4b363bf08b9bf6f))
* map defaultProviders to their values in TorrentioPreset configuration ([9b04403](https://github.com/Viren070/AIOStreams/commit/9b044037d38b46270e23172914d1e35f72f51e1f))
* normalize version check ([#206](https://github.com/Viren070/AIOStreams/issues/206)) ([05cc116](https://github.com/Viren070/AIOStreams/commit/05cc116fafc9ba6d0f40b7e10938e2505085ea10))
* only add to idPrefixes if not null ([6fb5f7b](https://github.com/Viren070/AIOStreams/commit/6fb5f7b841872b0261023766c2472c7f5201be95))
* overlapping snippets modal ([#202](https://github.com/Viren070/AIOStreams/issues/202)) ([195da69](https://github.com/Viren070/AIOStreams/commit/195da69f19ca8e15acd000420c1187fd4116de1f))
* prevent title from being parsed for info ([f8b2e2d](https://github.com/Viren070/AIOStreams/commit/f8b2e2d66ce07ae4342db974ed6f169c0474d1d2))
* remove idPrefixes from top level manifest ([908b4ff](https://github.com/Viren070/AIOStreams/commit/908b4ffa399439ab3f9428357b30a6ae7bc0f29d))
* remove outdated decoding of credentials causing issues with some credentials ([609931e](https://github.com/Viren070/AIOStreams/commit/609931e5318c8b6d782cc04cf6a6691269bba287))
* remove timestamp from cache stats ([509e3bd](https://github.com/Viren070/AIOStreams/commit/509e3bd2098f10d041a2a776d9b4099567fe4370))
* remove unused method handler for unsupported HTTP methods ([7405d27](https://github.com/Viren070/AIOStreams/commit/7405d272ab79321d8b1e97ee4bcd1a2b2f8c12a5))
* rename web_dl to webdl in stremthru store ([3fb57c5](https://github.com/Viren070/AIOStreams/commit/3fb57c5d04e23585e71a5e9f0643735f675671c7))
* simplify and fix configuration generation for services and providers in TorrentioPreset ([cfafeec](https://github.com/Viren070/AIOStreams/commit/cfafeecda3591c342d5f2aeb756fde4adc536024))
* try explicitly setting idPrefixes to an empty array ([c16060f](https://github.com/Viren070/AIOStreams/commit/c16060f7a5ffa5b5142fe5a0753046748f682f0a))
* try removing types ([10c4e2d](https://github.com/Viren070/AIOStreams/commit/10c4e2d51f7a0ba05d6214da1c848b66ec9237ca))
* try setting idPrefixes to null ([a5f32df](https://github.com/Viren070/AIOStreams/commit/a5f32df451c7ba73438322c217ffa431e9a84125))
* update descriptions for filtering options in menu component to clarify behavior ([67bb204](https://github.com/Viren070/AIOStreams/commit/67bb204362951ef3998c690ba1c0055c1a4cc12b))
* use password type where necessary ([0a12d33](https://github.com/Viren070/AIOStreams/commit/0a12d335c34b8181c9ac849bed623ea77b43a84c))

## [2.0.1](https://github.com/Viren070/AIOStreams/compare/v2.0.0...v2.0.1) (2025-06-19)


### Bug Fixes

* add audio channel to skipReasons ([ef1763c](https://github.com/Viren070/AIOStreams/commit/ef1763cbe60fe5c279138a152e1a8d677f30f0ce))
* correctly handle overriding URL for mediafusion ([9bf3838](https://github.com/Viren070/AIOStreams/commit/9bf3838732542c5cac1ef189cd5afefc13fe0204))
* ensure instances is defined ([7e00e32](https://github.com/Viren070/AIOStreams/commit/7e00e32bbe93a5610d4f94bc3d78a78e48d32c6b))

## [2.0.0](https://github.com/Viren070/AIOStreams/compare/v1.22.0...v2.0.0) (2025-06-18)

### 🚀 The Big Upgrades in v2 🚀

- **Beyond Just Streams:** AIOStreams v2 now supports more than just stream addons! You can integrate **any supported Stremio addon type**, including **Catalog addons, Subtitle addons, and even Addon Catalog addons** into your single AIOStreams setup. Now it truly can do _everything_!
- **100% Addon Compatibility:** That's right! AIOStreams v2 is designed to work with **100% of existing Stremio addons** that adhere to the Stremio addon SDK.
- **Sleek New UI**: The entire interface has been redesigned for a more modern, intuitive, and frankly, beautiful configuration experience.

_This new configuration page was only possible thanks to [Seanime](https://seanime.rahim.app), a beautiful application for anime_

---

### ✨ Feature Deep Dive - Get Ready for Control! ✨

This rewrite has paved the way for a TON of new features and enhancements. Here’s a rundown:

**🛠️ Configuration Heaven & Built-in Marketplace:**

- The configuration page now features a **built-in marketplace for addons**. This makes it super easy to discover and add new addons, displaying their supported resources (streams, catalogs, subtitles, etc.), Debrid services they integrate with, and stream types (torrent, http, usenet, live etc.).
- You can now **quickly enable or disable individual addons** within your AIOStreams setup without fully removing them. This is particularly useful because tools like StremThru Sidekick wouldn't be able to detect or manage the individual addons _inside_ your AIOStreams bundle, but with AIOStreams' own UI, you have that fine-grained control.
- Remember, the marketplace is just there for convenience. You can still add any addon you want using the 'Custom' addon at the top of the marketplace and use an addons manifest URL to add it to AIOStreams.

**📚 Supercharged Catalog Management:**

- **Total Catalog Control:** Reorder your catalogs exactly how you want them, **regardless of which addon they originate from!** Mix and match to your heart's content.
- **Granular Management:** Enable/disable specific catalogs, apply **shuffling** to individual catalogs - and control how long a shuffle lasts, **rename catalogs** for a personalized touch, and you can even **disable certain catalogs from appearing on your Stremio home page**, having them only show up in the Discover section for a cleaner look!
- **Universal RPDB Posters:** Ever wanted those sleek posters with ratings on _any_ catalog? Now you can! Apply **RPDB posters (with ratings) to any addon that uses a supported ID type (like IMDB or TMDB ID), even if the original addon doesn't support RPDB itself.** Yes, this means you could add RPDB posters to Cinemeta if you wanted!
- **Why not just use other tools like StremThru Sidekick or the Addon Manager for catalogs?**
  - **Broader Compatibility:** Both StremThru Sidekick and Addon Manager are primarily limited to managing addons _for Stremio itself_. AIOStreams’ catalog features can be utilized by _any application_ that supports Stremio addons, not just Stremio.
  - **True Internal Reordering:** Neither of those tools supports reordering catalogs _within an addon itself_. Since AIOStreams presents all its combined catalogs as coming from _one addon_, those tools wouldn't be able to reorder the catalogs _inside_ your AIOStreams setup. AIOStreams gives you that crucial internal control.
  - **Safety:** AIOStreams does **not** make use of the Stremio API for its core functionality. This means it operates independently and **cannot break your Stremio account** or interfere with its settings.

**🌐 Expanded Addon Ecosystem:**

- The built-in marketplace comes packed with **many more addons than before**.
- Some notable new stream addons include: **StremThru Torz, Nuvio Streams, Debridio Watchtower, StreamFusion**, and even built-in support for **wrapping AIOStreams within AIOStreams** (AIOception!).

**💎 Revolutionary Grouping Feature:**

- This is a big one! I've implemented a **new grouping feature** that allows you to group your addons and apply highly customizable conditions.
- Streams from addons in Group 1 are always fetched. Then, you can set conditions for subsequent groups. For example, for Group 2, you could set a condition like `count(previousStreams) < 5`. This means addons in Group 2 will only be queried if the total number of streams found by Group 1 is less than 5. This means you can tell AIOStreams, for instance, to only tap into your backup/slower addon group if your main, preferred addons don't find enough streams first – super efficient!
- This allows for incredibly optimized and tailored stream fetching. (For more advanced setups and details, I highly recommend checking out the **[Wiki](https://github.com/Viren070/AIOStreams/wiki/Groups)**).

**🔎 Next-Level Filtering System:**

- The filtering system has been completely revamped. Previously, you could mainly exclude or prefer. Now, for _every_ filter criteria, you can set **four different filter types**:
  - **Include:** If matched, this item won't be excluded by other exclude/required filters for _any other exclude/required filter_.
  - **Required:** Exclude the stream if this criteria is _not_ detected.
  - **Exclude:** Exclude the stream if this criteria _is_ detected.
  - **Preferred:** This is used for ranking when you use that filter as a sort criteria.
- **New Filters Added:**
  - **Conditions Filter:** This incredibly flexible filter uses the same powerful condition parser as the "Groups" feature. You can now enter **multiple filter conditions**, and any stream that matches _any_ of the conditions you define will be filtered out. This allows for an almost infinite number of ways to combine and exclude streams with surgical precision! For example, a condition like `addon(type(streams, 'debrid'), 'TorBox')` would exclude all Debrid-type streams _only_ from the "TorBox" addon, leaving its Usenet streams untouched.
  - **Matching:** This powerful filter helps ensure you get the right content. It includes:
    - **Title Matching:** Filter out results that don't match the requested title. You can choose between an "exact match" mode or a "contains" mode for flexibility. **You can optionally also match the year too.**
    - **Season/Episode Matching:** Specifically for series, this mode filters out results with incorrect season or episode numbers, ensuring accuracy. This can be granularly applied to only specific addons or request types.
  - **Audio Channels:** This was previously part of the Audio Tag filter but is now its own dedicated filter for more precise control (e.g., filter for 5.1, 7.1).
  - **Seeders:** Define include/required/exclude ranges for seeders. Finally, you can set a **minimum seeder count** and automatically exclude results below that threshold!
- **Adjusted & Enhanced Filters:**
  - **Cache:** Get fine-grained control over cached/uncached content. You can now exclude uncached/cached content from specific Debrid services or addons, and even for specific stream types. For example, you could filter out all uncached _torrents_ but still allow uncached _Usenet_ results.
  - **Clean Results (now "Deduplicator"):** This is now far more customizable! You can modify what attributes are used to identify duplicates (e.g., infohash, filename) and how duplicates are removed for each stream type. For instance, for cached results, you might want one result from each of your Debrid services, while for uncached results, you might only want the single best result from your highest priority service.
  - **Size:** You can now set **individual file size ranges for each resolution** (e.g., 1-2GB for 720p, 3-5GB for 1080p, etc.).

**📺 Smarter Sorting & Display:**

- Define **different sorting priorities for cached vs. uncached media**, and also **different sorting for movies vs. series.**
- **New "Light GDrive" Formatter:** For those who prefer a cleaner look but still need key information from the filename, this formatter only shows the title, year, and season/episode info (e.g., "Movie Title (2023) S01E01"), making sure you don't potentially choose an incorrect result while still keeping the text to a minimal level.
  - And of course, you can always join our Discord server to discover custom display formats shared by the community and easily use them with AIOStreams' custom formatter feature!

**✨ Quality of Life Enhancements:**

- **Import/Export Configurations:** You can now easily **export your entire AIOStreams configuration into a file.** This file can then be imported into any AIOStreams instance at any time – perfect for backups or migrating to a new setup.
  - **Shareable Templates:** There's an "Exclude Credentials" option when exporting, making it easy to share template configurations with others!
  - **⚠️ Important Warning:** While the "Exclude Credentials" feature removes sensitive information you enter _directly_ into AIOStreams (like API keys), it **does not** modify or exclude URLs you provide for "Custom" addons or when you override an addon's default URL. These URLs can potentially contain sensitive tokens or identifiers, so please review them carefully before sharing a configuration file.
- **External Downloads:** For added convenience, AIOStreams v2 now adds an "External Download" link below each stream result. Clicking this will open the direct download link for that stream in your browser, making it easy to grab a copy of the content if needed.
- **Hide Errors:** Optionally hide error messages, and you can even specify this for particular resources (e.g., hide errors only for stream fetching, but show them for catalog fetching).
- **Precache Next Episode:** When you're watching a series, AIOStreams can automatically request results for the _next_ episode in the background. If it finds that all available results are uncached, it can **ping the first uncached result for your preferred Debrid service to start downloading it.** The goal? By the time you finish your current episode, the next one might already be cached and ready to stream instantly!

**A Note on Options:** AIOStreams v2 offers a vast array of configuration options, especially within the filtering system. While this provides incredible power and flexibility for advanced users, please remember that **most users won't need to dive deep into every setting.** The default configurations are designed to be sensible and provide a great experience out-of-the-box! For a detailed explanation of every option and how to fine-tune your setup, the **[AIOStreams v2 Configuration Guide](https://guides.viren070.me/stremio/addons/aiostreams)** has been fully updated and is your best resource.

---

### 💾 Under The Hood: The New Database Foundation 💾

- **Database-Driven:** AIOStreams is now database-based! This means your configurations are stored securely. When you create a configuration, it's assigned a **unique UUID** that you'll use to access it in Stremio.
- **Password Protected:** You'll protect your configurations with a **password**. Without it, no one else can access your configuration.
- **Seamless Updates (Mostly!):** A huge benefit of being database-driven is that for most setting changes, there’s **no longer a need to reinstall the addon in Stremio!** Just update your configuration, and the changes apply automatically.
  - **Note:** The only exception is if you make changes to your catalogs that affect their order or which addons provide them (e.g., reordering addons in the list, adding/removing catalog-providing addons). In this specific case, a reinstall of the AIOStreams addon in Stremio is needed for Stremio to pick up the new catalog structure.

---

### ⚠️ Important Notes & Caveats for v2 ⚠️

- **Migration Requires Reconfiguration:** Due to the extensive changes and the new database system, existing AIOStreams users will need to **reconfigure their setups for v2.** Think of it as a fresh start with a much more powerful system! The **[v1 to v2 Migration Guide](https://github.com/Viren070/AIOStreams/wiki/Migrate-to-V2)** on the Wiki can help. For a deep dive into all the new settings, refer to the comprehensive **[AIOStreams v2 Configuration Guide](https://guides.viren070.me/stremio/addons/aiostreams)**. **If you use custom formatters, you should also check the migration guide for minor syntax adjustments.**
- **Torrentio support (on public instance)?** Torrentio, the most popular addon, was disabled for most of v1's history due to the way it works (multiple requests appear to come from one IP, which is problematic for public instances). Torrentio remains **disabled on the public instance**, and this will not change. Self-hosted instances will have Torrentio enabled by default. The developer of Torrentio has personally stated that he does not want ElfHosted's public instances scraping Torrentio.
- **Cloudflare Worker Support Dropped:** Maintaining compatibility with Cloudflare Workers alongside the new database requirements and feature set became infeasible. It was essentially like writing and maintaining two different versions of the addon. As such, direct Cloudflare Worker support has been dropped.
- **Free Hosting Challenges:** AIOStreams v2 now **requires a database** for storing configurations. Many free hosting services do not provide persistent database storage (or have very limited free tiers), which can lead to your configurations being wiped when the instance restarts.
  - For example, **Hugging Face Spaces** requires a paid tier for persistent storage.
  - **Koyeb's** free tier does not offer persistent file storage for the SQLite database, however, Koyeb _does_ provide a free PostgreSQL database instance which AIOStreams v2 can use, offering a viable free hosting path if configured correctly.
    I recommend looking for hosting solutions that offer persistent storage or a compatible free database tier if you plan to self-host on a free platform.

---

### 🔧 Self-Hosting AIOStreams & Self-Hosting Guides 🔧

For those of you who like to have full control over your setup, **AIOStreams v2 is, of course, _still_ self-hostable!**

If you're migrating your instance from v1 to v2, read the [Migration](https://github.com/Viren070/AIOStreams/wiki/Migrate-to-V2) page on the Wiki to ensure nothing unexpected happens.

A few months back, I started out knowing very little about self-hosting (I was using Hugging Face to host my personal AIOStreams instance back then) and I've since decided to dive into self-hosting.

As a result, I've put together a **set of comprehensive self-hosting guides** that I'm excited to share with the community. My goal with these guides is to take you **from scratch to hosting all sorts of addons and applications**, including AIOStreams, without spending a dime or needing any hardware other than a laptop/computer. (Some of you may even be able to set this all up just using your phone/tablet)

The guides cover:

- Securing a **free Oracle Cloud VPS** (yes, free!).
- Installing **Docker** and getting comfortable with its basics.
- Utilizing my **highly flexible and detailed template compose project.** This Docker Compose setup is designed to be a launchpad for your self-hosting adventures and includes configurations for **countless apps, with AIOStreams v2 ready to go!**

If you've ever been curious about self-hosting but didn't know where to start, I believe these guides can help you get up and running with a powerful, remote, and secure setup.

- **https://guides.viren070.me/selfhosting**

---

### 💬 Join the AIOStreams Community on Discord! 💬

AIOStreams v2 wouldn't be where it is today without the feedback, bug reports, and ideas from our community. A Massive **THANK YOU** to everyone on Discord who took part in testing, shared suggestions, and patiently helped polish every feature. Your involvement genuinely shaped this release!

To celebrate the launch, I'm running a **1-year Real-Debrid giveaway (with 2 winners)** exclusively in the Discord server! Just join the server for your chance to win.

Outside of the giveaway, you can also join our server for:

- Questions about and support for AIOStreams
- Receive help with self hosting
- Discover setups shared by the community like formats, regexes, group filters, condition filters etc. (and possibly even share your own!)
- Staying updated on the latest AIOStreams developments

Join our server using the link below:

- **https://discord.viren070.me**

---

### ❤️ Support AIOStreams Development ❤️

AIOStreams is a passion project that I develop solo in my free time. Countless hours have gone into this v2 rewrite, and I'm committed to making it the best it can be.

If you find AIOStreams useful and want to support its continued development, please consider donating. Any amount is hugely appreciated and helps me dedicate more time to new features, bug fixes, and support.

- **[Sponsor me on GitHub](https://github.com/sponsors/Viren070)**
- **[Buy me a coffee on Ko-fi](https://ko-fi.com/viren070)**

---

### 🚀 Get Started with AIOStreams v2! 🚀

I'm incredibly excited for you all to try out AIOStreams v2! I believe it's a massive step forward. Please give it a go, explore the new features, and share your feedback.

Here’s how you can jump in:

**1. Try the Public Instance (Easiest Way!)**

- **ElfHosted (Official Public Instance):** Generously hosted and maintained.
  - **Link:** **https://aiostreams.elfhosted.com/**

**2. Self-Host AIOStreams v2**

- **For New Self-Hosters:** If you know what you're doing - follow the [Deployment Wiki](https://github.com/Viren070/AIOStreams/wiki/Deployment). Otherwise, check out my comprehensive **[Self-Hosting Guides](https://guides.viren070.me/selfhosting)** to get started from scratch.
- **Migrating from v1?** If you're currently self-hosting v1, ensure your setup supports persistent storage and then follow the **[v1 to v2 Migration Guide](https://github.com/Viren070/AIOStreams/wiki/Migrate-to-V2)**.

**3. Managed Private Instance via ElfHosted (Support AIOStreams Development!)**

- Want AIOStreams without the self-hosting hassle? ElfHosted offers private, managed instances.
- ✨ **Support My Work:** If you sign up using my referral link, **33% of your subscription fee directly supports AIOStreams development!**
  - **Get your ElfHosted AIOStreams Instance:** **https://store.elfhosted.com/product/aiostreams/elf/viren070**

This release marks a new chapter for AIOStreams, and I can't wait to see how you all use it to enhance your Stremio experience.

Cheers,

Viren.

See the commit breakdown below:

### Features

- add 'onlyOnDiscover' catalog modifier ([4024c01](https://github.com/Viren070/AIOStreams/commit/4024c01b0a55cdd18023cf4d9328f38d3b5c29d0))
- add alert and socials options to schema, implement SocialIcon component, and update TemplateOption to render new option types ([a0a3c82](https://github.com/Viren070/AIOStreams/commit/a0a3c8231ae77cd379eb39ba68ef437b15b0a4e5))
- add alert option to DebridioTmdbPreset and TmdbCollectionsPreset for language selector clarification ([093f90a](https://github.com/Viren070/AIOStreams/commit/093f90a3eeafb540aaf28638557ad75a8f1e44d9))
- add aliased configuration support ([5df60d7](https://github.com/Viren070/AIOStreams/commit/5df60d7085a0b5f938c8f135c93c29286aed566b))
- add anime catalogs ([5968685](https://github.com/Viren070/AIOStreams/commit/59686852d3b7c2e3f0f8e204bcf8b765aadb29f7))
- add anime specific sorting and add help box to sort menu ([77ee7b4](https://github.com/Viren070/AIOStreams/commit/77ee7b48c465d67e2e105d1c134d88cd96b27093))
- add api key field and handle encrypted values correctly. ([6a5759d](https://github.com/Viren070/AIOStreams/commit/6a5759d60e27ec83101a3f1b02284ad8242faea9))
- add asthetic startup logs ([fdbd282](https://github.com/Viren070/AIOStreams/commit/fdbd2821101bd8de0f9ffc4030a6b4938c43ec70))
- add audio channel filter and fix unknown filtering not working in some cases ([df546d3](https://github.com/Viren070/AIOStreams/commit/df546d3a0c9ca39e772a64980a6aa582a4e9c81a))
- add built-in torrentio format ([6fa1b2b](https://github.com/Viren070/AIOStreams/commit/6fa1b2b0c0cb45e9344163989009238d528d330b))
- add configurable URL modifications for Stremthru Store and Torz ([3ce9dd0](https://github.com/Viren070/AIOStreams/commit/3ce9dd0ff5e5b7e9298bef87b3c5abe12c96afc9))
- add delete icon to preferred list, only load valid values, fix password requirement check for new logins, fix spellings and add types ([d845c0c](https://github.com/Viren070/AIOStreams/commit/d845c0ce8bfb040c800355e97ea552758ad3c719))
- add doctor who universe ([048c612](https://github.com/Viren070/AIOStreams/commit/048c612896723acffe908459c381dd1ee6f63784))
- add donation modal button at top of about menu ([0170267](https://github.com/Viren070/AIOStreams/commit/01702671d59d7b924f4693e30b4f8fb1efaeaa15))
- add external download streams option ([952a050](https://github.com/Viren070/AIOStreams/commit/952a05057cfbd9446f19ea4e7c71e26ae8acee89)), closes [#191](https://github.com/Viren070/AIOStreams/issues/191)
- add folder size, add smart detect deduplicator, parse folder size for mediafusion, improve size parsing ([52fb3bb](https://github.com/Viren070/AIOStreams/commit/52fb3bb41c9b59433e00695c61fd643724c1bff4))
- add health check to dockerfile ([8c68051](https://github.com/Viren070/AIOStreams/commit/8c680511edb2c5936bebdab5931bd32a968bcc9e))
- add infohash extractor in base stream parser ([4b1f45d](https://github.com/Viren070/AIOStreams/commit/4b1f45da3a8c3eff9b9a2d675332267cbedf6722))
- add keepOpenOnSelect prop to Combobox for customizable popover behavior and set it to true by default ([f32a1a1](https://github.com/Viren070/AIOStreams/commit/f32a1a1002937023cb50a9b5d230950f9981aaba))
- add link to wiki in groups and link to predefined formatter definitions ([7f4405e](https://github.com/Viren070/AIOStreams/commit/7f4405e3574cdd230cc2112125163408738d2685))
- add more addons and fix stuff ([51f6bd6](https://github.com/Viren070/AIOStreams/commit/51f6bd606c1d4db184b7e9c497f8e63aaf3c03cc))
- add nuviostreams and anime kitsu ([34ed384](https://github.com/Viren070/AIOStreams/commit/34ed3846da218065ad89f840e739ec541109158a))
- add opensubtitles v3 ([b4f6927](https://github.com/Viren070/AIOStreams/commit/b4f69273a4de6572dafcd5b121910048da3cb3aa))
- add P2P option and enhance service handling in StremthruTorzPreset ([6390995](https://github.com/Viren070/AIOStreams/commit/6390995eebbd96ab524c3980b103500ecc8300ad))
- add predefined format definitions for torbox, gdrive, and light gdrive ([e3294eb](https://github.com/Viren070/AIOStreams/commit/e3294eb7e9403e457d622e848bbf81534e92c9e6))
- add public ip option and load forced/default value to proxy menu ([3c2c59e](https://github.com/Viren070/AIOStreams/commit/3c2c59e676144dba70ba9c3675f3767eab4991ea))
- add regex functions to condition parser ([731c1d0](https://github.com/Viren070/AIOStreams/commit/731c1d002cb2fa2bce79f7b20df27f4e6e726e2b))
- add season/episode matching ([4cd6522](https://github.com/Viren070/AIOStreams/commit/4cd6522417bb15eb37d23a39b6556ff8aa41838e))
- add seeders filters ([653b306](https://github.com/Viren070/AIOStreams/commit/653b30632154c31c1036b76bc84e013253539a47))
- add sensible built-in limits and configurable limits, remove unused variables from Env ([37259d9](https://github.com/Viren070/AIOStreams/commit/37259d90f133e57571a896929aa9c023027fad6e))
- add shuffle persistence setting and improve shuffling ([e6286bc](https://github.com/Viren070/AIOStreams/commit/e6286bcf9bdbf509722e68879803485cc7926c62))
- add size filters, allowing resolution specific limit ([fcec2b9](https://github.com/Viren070/AIOStreams/commit/fcec2b9ed850a852c4254306421c91b82c8a6c54))
- add social options to various presets ([ea02be9](https://github.com/Viren070/AIOStreams/commit/ea02be99a714e03687b603848f4157e1150aa817))
- add source addon name to catalog and improve ui/ux ([878cd7c](https://github.com/Viren070/AIOStreams/commit/878cd7c71fd648072dc9ec2c8de53428eb79a93c))
- add stream passthrough option, orion, jackettio, dmm cast, marvel, peerflix, ([0383671](https://github.com/Viren070/AIOStreams/commit/038367126eb4e9fa327101163a12b4ef6dc9b7e6))
- add stream type exclusions for cached and uncached results ([18e034f](https://github.com/Viren070/AIOStreams/commit/18e034f7bfb092c053405244a6f972aff44cf1d1))
- add StreamFusion ([8b34be3](https://github.com/Viren070/AIOStreams/commit/8b34be3845a86bddf0b95d9aab43607cf9223a92))
- add streaming catalogs ([4ce36f1](https://github.com/Viren070/AIOStreams/commit/4ce36f1ba0a8b3149cb9823b7499d625e0e285dd))
- add strict title matching ([c4991c6](https://github.com/Viren070/AIOStreams/commit/c4991c678db0333587e57a632e68f26a650ea24a))
- add support for converting ISO 639_2 to languages and prevent languages being detected as indexer in Easynews++ ([938323f](https://github.com/Viren070/AIOStreams/commit/938323f1dd5a4a333275c506afa1c85a8c9af361))
- add support for includes modifier for array ([90432ae](https://github.com/Viren070/AIOStreams/commit/90432ae9c8b93b7bc1ba4a7a677f7a576b946cd7))
- add webstreamr, improve parsing of nuviostream results, validate tmdb access token, always check for languages ([dc50c6c](https://github.com/Viren070/AIOStreams/commit/dc50c6c70b94df7cc0124bbc8b2f96df01011b38))
- adjust addons menu ([6d0a088](https://github.com/Viren070/AIOStreams/commit/6d0a088c395aacb7123a66c12d01df1547733f37))
- adjust default user data ([dea5950](https://github.com/Viren070/AIOStreams/commit/dea595055a1cb5ce07f26b64faa209bbaa71dd7a))
- adjust handling of meta requests by trying multiple supported addons until one succeeds ([9fab116](https://github.com/Viren070/AIOStreams/commit/9fab1162c004fa7c5f4b73b522527ec0ed142b8a))
- adjustments and proxy menu ([0c5479c](https://github.com/Viren070/AIOStreams/commit/0c5479c12997dc755b34897a4ed1814c2140dacb))
- allow editing catalog type ([d99a29f](https://github.com/Viren070/AIOStreams/commit/d99a29fd6e97b010d41047d61522ce49a7084ade))
- allow passing flags through ([bec91a8](https://github.com/Viren070/AIOStreams/commit/bec91a8a5835b340003381d99ebd5b02596dca4b))
- cache RPDB API Key validation ([63622e0](https://github.com/Viren070/AIOStreams/commit/63622e0a07c64b45a228a1f3f653449744ec96e4))
- changes ([e8c61a9](https://github.com/Viren070/AIOStreams/commit/e8c61a986066e1bdd06f00c5e3a4ff215ae5f968))
- changes ([13a20a7](https://github.com/Viren070/AIOStreams/commit/13a20a7b610da0f41b40ccaf454a31805b445e9e))
- clean up env vars and add rate limit to catalog api ([20fc37c](https://github.com/Viren070/AIOStreams/commit/20fc37cc123bacf729c57ae0718d6e85d02d4bb9))
- **conditions:** add support for multiple groupings, and add type constant ([2a525b2](https://github.com/Viren070/AIOStreams/commit/2a525b292ef98a8e5a6697f967474714d0ceec23))
- enhance language detection in MediaFusionStreamParser to parse languages from stream descriptions ([50db0e2](https://github.com/Viren070/AIOStreams/commit/50db0e2714f5f040660f47efa3012b41ae8da55d))
- enhance stream parsing to prefer folder titles when available ([4001fae](https://github.com/Viren070/AIOStreams/commit/4001faede127a5712c3112ea334726bd18717c7d))
- enhance strict title matching with configuration options for request types and addons ([3378851](https://github.com/Viren070/AIOStreams/commit/3378851ff8048216529a9d1a6715d3b9d1439d39))
- enhance title matching by adding year matching option and updating metadata handling ([62752ef](https://github.com/Viren070/AIOStreams/commit/62752ef98c75741e59e70a08ce811b1e032dc8a9))
- expand cache system and add rate limiting to all routes, attempt to block recursive requests ([c9356db](https://github.com/Viren070/AIOStreams/commit/c9356db83ab311261c001702ea5a31193a4b0432))
- filter out invalid items in wrapper repsponses, rather than failing whole request. add message parsing for torbox ([da7dc3a](https://github.com/Viren070/AIOStreams/commit/da7dc3a935d29ec66c9c7509313268c16c3e4f1a))
- fix condition parsing for unknown values and separate cached into cached and uncached function for simplicity ([3d26421](https://github.com/Viren070/AIOStreams/commit/3d26421b6878cf21edd6c648f5b61f125bf6cb4d))
- **frontend:** add customization options for addon name and logo in AboutMenu ([47cc8f6](https://github.com/Viren070/AIOStreams/commit/47cc8f6dd6287d214ba34b0413fee784adbc52a7))
- **frontend:** add descriptions to addons and catalog cards ([98c5b71](https://github.com/Viren070/AIOStreams/commit/98c5b71f1e364dc2eb9d97448c2cf5d2bf42b12a))
- **frontend:** add shuffle indicator to catalog item ([edd1e4f](https://github.com/Viren070/AIOStreams/commit/edd1e4f8093a9cbb24278f4470d05ff6732acd15))
- **frontend:** add tooltip for full service name in service tags for addon card ([5b8ec4d](https://github.com/Viren070/AIOStreams/commit/5b8ec4d9e75822d3ec39e55d5ae503d5f7c5a51f))
- **frontend:** add valid formatter snippets and add valid descriptions for proxy services ([12b3f42](https://github.com/Viren070/AIOStreams/commit/12b3f423c0fd1706b9014996978e737d246fcac1))
- **frontend:** enhance nightly version display with clickable commit link ([84d53cb](https://github.com/Viren070/AIOStreams/commit/84d53cbdcf835d797312245dc9377da71b0b54d7))
- **frontend:** hide menu control button text on smaller screens ([2361e5c](https://github.com/Viren070/AIOStreams/commit/2361e5c373253db928027c2da0ca0eaa54f35579))
- **frontend:** improve addons menu, preserve existing catalog settings ([2c5c642](https://github.com/Viren070/AIOStreams/commit/2c5c642b022601e3a41ed74934bd29538eec9d71))
- **frontend:** improve services page ([384bdc3](https://github.com/Viren070/AIOStreams/commit/384bdc3a52d67bc85b33f2338b0076d7bd165fc1))
- **frontend:** make catalog card title consistent with other cards ([5197331](https://github.com/Viren070/AIOStreams/commit/5197331a79093065f8de326f76bfb2add9c0050a))
- **frontend:** services page, parse markdown, toast when duplicate addon ([3bc2538](https://github.com/Viren070/AIOStreams/commit/3bc25387f521792d5a2455a600d459176767497e))
- **frontend:** update addon item layout for improved readability ([589e639](https://github.com/Viren070/AIOStreams/commit/589e639870fe9618dcee6e7e221750b1d8a9e17c))
- **frontend:** use NumberInput component ([77edb07](https://github.com/Viren070/AIOStreams/commit/77edb07831ac6c4daf628e044fd369534fb58fcc))
- **frontend:** use queue and default regex matched to undefined ([2c97ec0](https://github.com/Viren070/AIOStreams/commit/2c97ec04cde252ffdeafac25ecbe5c02148b4385))
- identify casted streams from DMM cast as library streams and include full message ([6fd5f5b](https://github.com/Viren070/AIOStreams/commit/6fd5f5b9c03e46667255c9949b3c98b176724ebd))
- implement advanced stream filtering with excluded conditions ([302b4cb](https://github.com/Viren070/AIOStreams/commit/302b4cb5c99fe00f21b5b775ef2187f4088717a9)), closes [#57](https://github.com/Viren070/AIOStreams/issues/57)
- implement cache statistics logging and configurable interval ([8594ca0](https://github.com/Viren070/AIOStreams/commit/8594ca0374be534cb89dbbee427805202cc08ce6))
- implement config validation and addon error handling ([f7b14cd](https://github.com/Viren070/AIOStreams/commit/f7b14cd1dbe54d714fe41881ff9993107746b895))
- implement detailed statistics tracking and reporting for stream deduplication process ([89eac41](https://github.com/Viren070/AIOStreams/commit/89eac415a422189d80a3c3c66cde26762bd7f437))
- implement disjoint set union (DSU) for stream deduplication, ensuring multiple detection methods are handled correctly ([b0cc718](https://github.com/Viren070/AIOStreams/commit/b0cc718a094f22b4c0cec870e5b06e2ec9e1e7e9))
- implement import functionality via modal for JSON files and URLs in TextInputs component ([32b5a5b](https://github.com/Viren070/AIOStreams/commit/32b5a5b7bdfc9b2b27e15eddf060555e6b9c0596))
- implement MAX_ADDONS and fix error returning ([ae74926](https://github.com/Viren070/AIOStreams/commit/ae74926ce2e04710771a7166e946f87166985188))
- implement pre-caching of the next episode ([980682c](https://github.com/Viren070/AIOStreams/commit/980682cd28e40f84caf1c8f1072fd79ec49ac62b))
- implement timeout constraints in preset options using MAX_TIMEOUT and MIN_TIMEOUT ([e415a70](https://github.com/Viren070/AIOStreams/commit/e415a70485fdd33bf5d9b1379d3ede633ea60475))
- implement user pruning functionality with configurable intervals and maximum inactivity days ([0bf6fcb](https://github.com/Viren070/AIOStreams/commit/0bf6fcbe9c484c4df6582d76d3bd8fd10567f34b))
- improve config handling, define all skip reasons, add env vars to disable addons/hosts/services, ([a301002](https://github.com/Viren070/AIOStreams/commit/a301002ba49fce87e40a28a650e411e5078f769b))
- improve formatting of zod errors when using unions ([9c2a970](https://github.com/Viren070/AIOStreams/commit/9c2a970c7d612c9432db70a011663f3f241072ca))
- improve French language regex to include common indicators ([163352a](https://github.com/Viren070/AIOStreams/commit/163352a1909faf4e4b45b56222ba08afa023fd7e))
- improve handling of unsupport meta id and type ([3779ea0](https://github.com/Viren070/AIOStreams/commit/3779ea09d392ffb3f14b7efcba989ec7cc44bf89))
- improve preset/parser system and add mediafusion, comet, stremthru torz, torbox, debridio, en, en+, en+ ([b70a763](https://github.com/Viren070/AIOStreams/commit/b70a763e8b6dc9cfbaf865c8526dd078e1965cb8))
- include preset id in formatter ([6053855](https://github.com/Viren070/AIOStreams/commit/6053855f9a3dc5b32bcd8296161ef8ac6df18df8))
- make `BASE_URL` required and disable self scraping by default ([d572c04](https://github.com/Viren070/AIOStreams/commit/d572c047e9da4d3cf5be645fd2125b3781b80898))
- make caching more configurable and add to sample .env ([1e65fd9](https://github.com/Viren070/AIOStreams/commit/1e65fd9e7dddfe3a0bb9bcf07d77d03fbadf846a))
- match years for series too, but don't filter out episode results without a year ([8394f09](https://github.com/Viren070/AIOStreams/commit/8394f0969da665b31074c8e6b9fc15bf9e731b2a))
- move 'custom' preset to the beginning ([0b85ff3](https://github.com/Viren070/AIOStreams/commit/0b85ff35e7eba5f62579e117621b212122fd8eca))
- **parser:** add support for additional video quality resolutions (144p, 180p, 240p, 360p, 576p) in regex parser ([59d86ff](https://github.com/Viren070/AIOStreams/commit/59d86ffcbfe4d576c49903cdeb8adf197b811963))
- prefer results with higher seeders when deduping ([aed775c](https://github.com/Viren070/AIOStreams/commit/aed775c6d5a2b983dc04adbd15b7409a8b11a3a0))
- proxy fixes and log adjustments ([091394b](https://github.com/Viren070/AIOStreams/commit/091394b837565f59815bb968dea13fdc356b6160))
- remove duplicated info from download streams ([4901745](https://github.com/Viren070/AIOStreams/commit/49017450b9958eabc5a04a098401f2a2561a8e26))
- remove useMultipleInstances and debridDownloader options for simplicity and force multiple instances. ([8c0622e](https://github.com/Viren070/AIOStreams/commit/8c0622ea984082dc8c8f678c12d8c962967a70c1))
- rename API Key to Addon Password and update related help text in save-install component ([b63813c](https://github.com/Viren070/AIOStreams/commit/b63813c29db53b5a3fbf83c6c042ee10fdda739d))
- rename cache to cached in condition parser ([db68a5c](https://github.com/Viren070/AIOStreams/commit/db68a5c0266a5aa05068c4bcbc0c0f0532cd6097))
- replace custom HTML div with SettingsCard component for consistent styling ([8611523](https://github.com/Viren070/AIOStreams/commit/86115230bfd5958374294896adc59c83f28d3fee))
- revert 89eac415a422189d80a3c3c66cde26762bd7f437 ([34b57c9](https://github.com/Viren070/AIOStreams/commit/34b57c9883901722736cb5d52e0911f6434ddfe3))
- service cred env vars, better validation, handling of encrypted values ([61e21cd](https://github.com/Viren070/AIOStreams/commit/61e21cd803981899b4e445c5058fb546db79096d))
- start ([3517218](https://github.com/Viren070/AIOStreams/commit/35172188081b688011031439ec26b11e428dd02d))
- stuff ([0c9c86c](https://github.com/Viren070/AIOStreams/commit/0c9c86c218c5754e62ff94c0d26d398f32da92a1))
- switch to different arrow icons and use built-in hideTextOnSmallScreen prop ([8d307a0](https://github.com/Viren070/AIOStreams/commit/8d307a0c2f755b16074e1a7262204e635853ddfd))
- ui improvements ([7e031e5](https://github.com/Viren070/AIOStreams/commit/7e031e51b12cd1fa09e1ed70b90467e8a6bd956e))
- ui improvements, check for anime type using kitsu id, loosen schema definitions ([9668a15](https://github.com/Viren070/AIOStreams/commit/9668a152fd116ed9fa9657e935b3b0ed711ce06d))
- ui improvments ([39b1e84](https://github.com/Viren070/AIOStreams/commit/39b1e84d87ea4422ebbdab2495d242aeee231562))
- update About component with new guide URLs and enhance Getting Started section ([5232e38](https://github.com/Viren070/AIOStreams/commit/5232e3847b4aeb812c44ad0e153b95189ceda607))
- update static file serving rate limiting and refactor file path handling ([010b63c](https://github.com/Viren070/AIOStreams/commit/010b63c8725bfb3968c6678b2615675b393fb449))
- update TMDB access token input to password type with placeholder ([2378869](https://github.com/Viren070/AIOStreams/commit/23788695e2cedad3a1491c78f17f7e900aa77aeb))
- use `API_KEY` as fallback for `ADDON_PASSWORD` to maintain backwards compatability ([5424490](https://github.com/Viren070/AIOStreams/commit/5424490a284aa74e98071a36f3848706f81f5033))
- use button for log in/out ([62911ad](https://github.com/Viren070/AIOStreams/commit/62911adfacde25c9f9e7b3551c277c4a7a6340db))
- use shorter function names in condition parser ([3bd2751](https://github.com/Viren070/AIOStreams/commit/3bd27519fdfa8cbf9435a48b49f3aeb2992aae42))
- use sliders for seeder ranges and fix some options not being multi-option ([915187a](https://github.com/Viren070/AIOStreams/commit/915187a6120dff969dcfe9d4bf9e473673f8ebf0))
- validate regexes on config validation ([dd0f45c](https://github.com/Viren070/AIOStreams/commit/dd0f45c731938c37575fb376a981d3c0d2c7a45a))

### Bug Fixes

- (mediafusion) increase max streams per resolution limit to 500 ([322b4f3](https://github.com/Viren070/AIOStreams/commit/322b4f375ebbd1047f3e457cf48d75ac9b610d15))
- adapt queries for PostgreSQL and SQLite ([e2834d5](https://github.com/Viren070/AIOStreams/commit/e2834d571c709cc9ca3db541da6c1374fb201490))
- adapt query for SQLite dialect in DB class ([a7bb898](https://github.com/Viren070/AIOStreams/commit/a7bb8983de03d5f1fb044636133c6f01aaeebf1f))
- add back library marker to LightGDriveFormatter ([871f54e](https://github.com/Viren070/AIOStreams/commit/871f54e896a4315f197e6a15b779d4b2a957e8a4))
- add back logo.png to v1 path for backwards compatability ([ce5a5b9](https://github.com/Viren070/AIOStreams/commit/ce5a5b99059cd2902d60c9e865503d995ed46df9))
- add back y flag ([0e0a18b](https://github.com/Viren070/AIOStreams/commit/0e0a18b9c1f7e65f84af762aab785aa7a79e1222))
- add block scope for array modifier handling in BaseFormatter ([02a2885](https://github.com/Viren070/AIOStreams/commit/02a2885d33dfbe355203d4f561408eb82355d939))
- add description for stremthru torz ([6e7c142](https://github.com/Viren070/AIOStreams/commit/6e7c14224e5fe90d56dbda7f6ac91d5b87091444))
- add extras to cache key for catalog shuffling ([1cdfc6e](https://github.com/Viren070/AIOStreams/commit/1cdfc6e0e3a44f983ac43f1c210257c63c0a78a9))
- add France option to DebridioTvPreset language selection ([bd19d01](https://github.com/Viren070/AIOStreams/commit/bd19d01b5434070384ac69278fbc8e21a65bafe9))
- add missing audio tags to constant ([fda5ffe](https://github.com/Viren070/AIOStreams/commit/fda5ffe2062f1e6953380c4904c174b81b3b07ef))
- add missing braces in parseConnectionURI function for sqlite and postgres cases ([807b681](https://github.com/Viren070/AIOStreams/commit/807b6810ea2b29900408a96e15f934d49b4407d9))
- add timeout to fetch requests in TMDBMetadata class to prevent hanging requests ([1a0d57a](https://github.com/Viren070/AIOStreams/commit/1a0d57af43efd68d41a623e2a81b23cb217011da))
- add validation for encrypted data format in decryptString function ([843b535](https://github.com/Viren070/AIOStreams/commit/843b535d7ca47c362e254669d0a3f149abe9ffc2))
- add verbose logging for resources and fix addon catalog support ([4daa644](https://github.com/Viren070/AIOStreams/commit/4daa6441eede8aa630108c21f8760fa7c19a3745))
- adjust cache stat logging behaviour ([d921070](https://github.com/Viren070/AIOStreams/commit/d921070192a4e07e3702b521a7b3819f42da3529))
- adjust default rate limit values ([aa98e7b](https://github.com/Viren070/AIOStreams/commit/aa98e7b491a1f7ab9360af8d69490c39bbfd8268))
- adjust grid layout in AddonFilterPopover ([632fbf9](https://github.com/Viren070/AIOStreams/commit/632fbf9206dcf5d9532557ca69df42683b5f7ffd))
- adjust grouping in season presence check logic ([d89e796](https://github.com/Viren070/AIOStreams/commit/d89e796cb07e534691401e307d28fc89f4176dad))
- adjust option name to keep backwards compatability with older configs ([eb651b5](https://github.com/Viren070/AIOStreams/commit/eb651b517db2bf8b91e3c60488f5336049a6bb69))
- adjust spacing in predefined formatters and add p2p marker to torbox format ([d8f5d1a](https://github.com/Viren070/AIOStreams/commit/d8f5d1a2d152d2930c0cb03c533748f81f742869))
- allow empty strings for formatter definitions ([dba54f5](https://github.com/Viren070/AIOStreams/commit/dba54f5c426e8b0391d3f2b2979b473574968036))
- allow null for released in MetaVideoSchema ([ca8d744](https://github.com/Viren070/AIOStreams/commit/ca8d74448ac2479c948a1cc8509cee8a76db0042))
- allow null value for description in MetaPreview ([0f16575](https://github.com/Viren070/AIOStreams/commit/0f165752db011c5d525c59bb915edda43afea718))
- allow null value in MetaVideoSchema ([73b4d0b](https://github.com/Viren070/AIOStreams/commit/73b4d0b99fc587f7f82515553d92bf7c69647157))
- always apply seeder ranges, defaulting seeders to 0 ([0f5dd76](https://github.com/Viren070/AIOStreams/commit/0f5dd764d9577944c587a75423db5256942b583b))
- apply negativity to all addon and encode sorting ([411ae7c](https://github.com/Viren070/AIOStreams/commit/411ae7cee234ec8fefe08bf3d844d4711dc37645))
- assign unique IDs to each stream to allow consistent comparison ([673ecb2](https://github.com/Viren070/AIOStreams/commit/673ecb2133d3dc5435db7be23cf116b2a6ad34c3))
- await precomputation of sort regexes ([56994ef](https://github.com/Viren070/AIOStreams/commit/56994ef9e83248d49e890af99181943c7715d9bb))
- call await on all compileRegex calls ([8e87004](https://github.com/Viren070/AIOStreams/commit/8e87004a07a8b5612356f5d346b4b1140a866b64))
- carry out regex check for new users too ([1555199](https://github.com/Viren070/AIOStreams/commit/155519951bd5422da9d9fc112e1eca89c4d1fb51))
- change image class from object-cover to object-contain in AddonCard component ([734bd88](https://github.com/Viren070/AIOStreams/commit/734bd88d34ba84267934862117a846c8c246e96e))
- check if title matching is enabled before attempting to fetch titles ([fd03112](https://github.com/Viren070/AIOStreams/commit/fd03112288bdf00504a6e614993a50170bd7fb43))
- coerce runtime to string type in MetaSchema for improved validation ([cc6eea7](https://github.com/Viren070/AIOStreams/commit/cc6eea7e52cc7604806f04459439c7256e1b5aee))
- coerce year field to string type in ParsedFileSchema for consistent data handling ([10bef68](https://github.com/Viren070/AIOStreams/commit/10bef68c3625b855a473406dbd9bc4e852fe3cb2))
- **comet:** don't make service required for comet ([826edae](https://github.com/Viren070/AIOStreams/commit/826edae8030627bb94591a07c6343ee64e0108f9))
- **constants:** add back Dual Audio, Dubbed, and Multi ([7c10930](https://github.com/Viren070/AIOStreams/commit/7c109304ffdf035532514284c021171e91c0fe93))
- **core:** actually apply exclude uncached/cached filters ([413a29d](https://github.com/Viren070/AIOStreams/commit/413a29d2d85b50b62042c26f9bed665c7822d11d))
- correct handling of year matching and improved normalisation ([bd53adc](https://github.com/Viren070/AIOStreams/commit/bd53adc8f7538243caf121c9b3583cd257dc9181))
- correct library marker usage in LightGDriveFormatter ([2470ae9](https://github.com/Viren070/AIOStreams/commit/2470ae94ec2f52f869e3c2edf904500095502b27))
- correct spelling of 'committed' in UserRepository class ([551335b](https://github.com/Viren070/AIOStreams/commit/551335bcbaef570a6c6b81d023c1985f6fd19cd2))
- correctly handle negate flag ([a65ef19](https://github.com/Viren070/AIOStreams/commit/a65ef19f555d34103cd68e8c021707a61e54cdde))
- correctly handle overriden URLs for mediafusion ([46e7e67](https://github.com/Viren070/AIOStreams/commit/46e7e6748e461ec77575efb5ebec4dc7ee50eba7))
- correctly handle required filters and remove HDR+DV as a tag after filtering/sorting ([113c150](https://github.com/Viren070/AIOStreams/commit/113c150e143b65eeea5dc2e5e1d74df6c096b8be))
- correctly handle undefined parsed file ([8b85a53](https://github.com/Viren070/AIOStreams/commit/8b85a5332d2b33fb6d79139fb6e771d6446b7957))
- correctly handle usenet results during deduping ([153366b](https://github.com/Viren070/AIOStreams/commit/153366b41a6b8a08cff8a4cd29ab10dfc1c7d3ac))
- correctly import/export FeatureControl ([654b1bc](https://github.com/Viren070/AIOStreams/commit/654b1bc0585d3403836159ac2efde495f4cd44d4))
- **custom:** replace 'stremio://' with 'https://' in manifest URL ([0a4a761](https://github.com/Viren070/AIOStreams/commit/0a4a76187d78e924222512f1ca971292463270b7))
- **custom:** update manifest URL option to use 'manifestUrl' ([6370ac7](https://github.com/Viren070/AIOStreams/commit/6370ac7d00a75bd626cad67fa448dcaaa9b0a6ba))
- decode data before attempting validation ([bdf9a91](https://github.com/Viren070/AIOStreams/commit/bdf9a9198f06e550e0fb3681936e6bfacf483731))
- decrypt values for catalog fetching ([6cf8436](https://github.com/Viren070/AIOStreams/commit/6cf843666f97dedc247e52cf6946842d66c50229))
- default seeders to 0 for included seeder range ([b0aea2d](https://github.com/Viren070/AIOStreams/commit/b0aea2ddec56da2428f515615251712313138cec))
- default seeders to 0 in condition parser too ([53123a3](https://github.com/Viren070/AIOStreams/commit/53123a314c45d39c9d482e5105f47de712fcc7fc))
- default value to mediaflow if neither forced or proxy is defined and remove fallback from select value ([61781b7](https://github.com/Viren070/AIOStreams/commit/61781b7e0650713777c7475416e1fc8b837c13fa))
- default version to 0.0.0 when not defined ([f031f1a](https://github.com/Viren070/AIOStreams/commit/f031f1a50eabad7d122021ce9b6556694c49af76))
- don't fail on invalid external api keys when skip errors is true ([c2db243](https://github.com/Viren070/AIOStreams/commit/c2db243b5798032b75843faf7254969d63ff14b6))
- don't make base_url required ([3d7b0da](https://github.com/Viren070/AIOStreams/commit/3d7b0da93fb1add0c6f1d4523411fc0e9512a2b9))
- don't make name required in MetaPreview schema ([062247a](https://github.com/Viren070/AIOStreams/commit/062247a89a38d3fad1129a8965a92b6245d5e08e))
- don't pass idPrefixes in manifest response ([35ceb87](https://github.com/Viren070/AIOStreams/commit/35ceb87ff325960fc035db735ac8009ab636e09d))
- don't validate user data on retrieval within UserRepository ([17873bb](https://github.com/Viren070/AIOStreams/commit/17873bb476d280e6f533cd7cabf8bb8e3e91d518))
- enable passthrough on all stremio response schemas ([377d215](https://github.com/Viren070/AIOStreams/commit/377d215c0f5801ff93ec1b0065d0c64ce1fd8217))
- encrypt forced proxy URL and credentials before assignment ([e741de3](https://github.com/Viren070/AIOStreams/commit/e741de378775baecd00ee9a8838f3f9fc6ca2bb1))
- enhance Japanese language regex to include 'jpn' as an abbreviation ([7a02f12](https://github.com/Viren070/AIOStreams/commit/7a02f12818f64971971bc49b3ec80de594c4a1fe))
- ensure debridDownloader defaults to an empty string when no serviceIds are present in StreamFusionPreset ([886a8cb](https://github.com/Viren070/AIOStreams/commit/886a8cb98190fb0e6b4b3d2358103485c9cc6f47))
- ensure early return on error handling in catalog route ([6cc20e1](https://github.com/Viren070/AIOStreams/commit/6cc20e124dfe751051f61a700eb4765e8083310e))
- ensure tmdb access token, rpdb api key, and password options are filtered out when exclude credentials is on ([299a6d5](https://github.com/Viren070/AIOStreams/commit/299a6d578cef763528095cb80b2337c44d1994e0))
- ensure transaction rollback only occurs if not committed in deleteUser method ([67b188e](https://github.com/Viren070/AIOStreams/commit/67b188e7d76b6d0a424f5b86360c2b8a20ddc3b9))
- ensure uniqueness of preset instanceIds and disallow dots in instanceId ([3a9be38](https://github.com/Viren070/AIOStreams/commit/3a9be38c77bb7a1b4b991c46902241a6e265b327))
- export formatZodError ([af90131](https://github.com/Viren070/AIOStreams/commit/af90131787616a091373e69bf6f8de67e06f1e78))
- fallback to undefined when both default and forced value are undefined for proxy id ([efb57bf](https://github.com/Viren070/AIOStreams/commit/efb57bfc3e1a2819712e54c03aee78f967427837))
- **formatters:** add message to light gdrive and remove unecessary spacing ([5cb1b0a](https://github.com/Viren070/AIOStreams/commit/5cb1b0a21ed6b29dccf1a56e59434c28da39d1be))
- **frontend:** encode password when loading config ([e8971df](https://github.com/Viren070/AIOStreams/commit/e8971df66d8ed79dec7d93bbc790c3de13f54a01))
- **frontend:** load existing overriden type in newType ([caeb282](https://github.com/Viren070/AIOStreams/commit/caeb282438edfa8c731b32775840cc5f71c3ec36))
- **frontend:** pass seeder info through to formatter ([2ec06a6](https://github.com/Viren070/AIOStreams/commit/2ec06a6f9905c7e1f9c32cc0a5ef56e96872933b))
- **frontend:** set default presetInstanceId to 'custom' to pass length check ([ec7a19a](https://github.com/Viren070/AIOStreams/commit/ec7a19a92d2ffc2b06046ab0176f02a4f5b2014e))
- **frontend:** try and make dnd better on touchscreen devices ([6aa1130](https://github.com/Viren070/AIOStreams/commit/6aa11301a5dc06eb8674cfb6a834bf181a41eeee))
- **frontend:** update filter options to use textValue to correctly show addon name when selected ([6a87480](https://github.com/Viren070/AIOStreams/commit/6a874806b893dbd6382082563f2c45c274e2650b))
- give more descriptive errors when no service is provded ([c0b6fd3](https://github.com/Viren070/AIOStreams/commit/c0b6fd3e7dac933b7fd0f10d999a48850c70244e))
- handle when drag ends outside drag context ([7a8655d](https://github.com/Viren070/AIOStreams/commit/7a8655dd4326821f2445b1055a819a87a2c3270b))
- handle when item doesn't exist in preferred list ([d728bb6](https://github.com/Viren070/AIOStreams/commit/d728bb67bdd872b2d812e3fa0ce1e5352860dff4))
- ignore language flags in Torrentio streams if Multi Subs is present ([6d08d7c](https://github.com/Viren070/AIOStreams/commit/6d08d7c0336366c185ad43a89657cbe94dc30278))
- ignore recursion checks for certain requests ([d266026](https://github.com/Viren070/AIOStreams/commit/d26602631e030f59ef0f0098633b7f4909db87bc))
- improve error handling in TMDBMetadata by including response status and status text ([2f37187](https://github.com/Viren070/AIOStreams/commit/2f371876c151a9b4b0b7db3a4cf1fa14868d4db6))
- improve filename sanitization in StreamParser by using Emoji_Presentation to keep numbers and removing identifiers ([714fedb](https://github.com/Viren070/AIOStreams/commit/714fedb2c318a115836faa939c5f888c7785b34c))
- include overrideType in catalog modification check ([db473f3](https://github.com/Viren070/AIOStreams/commit/db473f3a32788bb34ed9cede11a24be45979d040))
- increase recursion threshold limit and window for improved request handling ([cc2acde](https://github.com/Viren070/AIOStreams/commit/cc2acdeb7ab7dcfdaadc767450065dc8df520f57))
- log errors in more cases, correctly handle partial proxy configuration, correctly handle undefined value in tryDecrypt, only decrypt when defined ([56734f0](https://github.com/Viren070/AIOStreams/commit/56734f0956b38998ea802d23e312e0dda2379c88))
- make adjustments to how internal addon IDs are determined and fix some things ([a6515de](https://github.com/Viren070/AIOStreams/commit/a6515de2718138cefdad5c4c53617a745ff044c5))
- make behaviorHints optional in manifest schema ([313c6bc](https://github.com/Viren070/AIOStreams/commit/313c6bc14e119d62c65bd2cea61eca23af4f4463))
- make keyword pattern case insensitive ([795adb3](https://github.com/Viren070/AIOStreams/commit/795adb3e2521a766c92889cc0701e1a8b0d68d96))
- make object validation less strict for parsed streams ([e39e690](https://github.com/Viren070/AIOStreams/commit/e39e6900b452b565c6f4c6ed7de151eceb54d38d))
- **mediaflow:** add api_password query param when getting public IP ([00e305f](https://github.com/Viren070/AIOStreams/commit/00e305f4f31d9c78741fb0d8d2585b8478d732ea))
- **mediaflow:** include api_password in public IP endpoint URL only ([279ff00](https://github.com/Viren070/AIOStreams/commit/279ff003be87febed59ac6f8edb3f0d0d439659a))
- **mediafusion:** correctly return encoded user data, and fix parsing ([c6a6350](https://github.com/Viren070/AIOStreams/commit/c6a63502b6049fd403816114547be42e5f44b305))
- only add addons that support the type only when idPrefixes is undefined ([d7355cb](https://github.com/Viren070/AIOStreams/commit/d7355cb5983202d08c5d6f863cf5f2f742a6ad97))
- only allow p2p on its own addon in StremThruTorzPreset ([510c086](https://github.com/Viren070/AIOStreams/commit/510c086ab0dfbedd089e06ec063837f9e465695f))
- only carry out missing title check after checking addons and request types ([eff8d50](https://github.com/Viren070/AIOStreams/commit/eff8d50006d3814af7a4140b0ad9f599eea6bddc))
- only exclude a file with excludedLanguages if all its languages are excluded ([2dfb718](https://github.com/Viren070/AIOStreams/commit/2dfb718fa1bca8ae188c5ff55b2f7b1bf7fbbb10))
- only filter out resources using specified resources when length greater than 0 ([cd78ead](https://github.com/Viren070/AIOStreams/commit/cd78ead297b8641d4f45ca224d5455ec649ee429))
- only use the movie/series specific cached/uncached sort criteria if defined ([049f65b](https://github.com/Viren070/AIOStreams/commit/049f65b18069a0b8c8b8ae7d34e5981cfa34244e))
- override stream parser for torz to remove indexer ([f0a448b](https://github.com/Viren070/AIOStreams/commit/f0a448b489585e22af6bcfffbc3ff0a383e35085))
- **parser:** match against stream.description and apply fallback logic to stream.title ([a1d2fc9](https://github.com/Viren070/AIOStreams/commit/a1d2fc9981c967254dcb91d1779310c2fd1f8fba))
- **parser:** safely access parsedFile properties to handle potential undefined values ([e995f97](https://github.com/Viren070/AIOStreams/commit/e995f97e2f43063f7e69b179237279d5aaba51e8))
- pass user provided TMDB access token to TMDBMetadata ([d2f4dc1](https://github.com/Viren070/AIOStreams/commit/d2f4dc1b8dbe17c17e80ac4698398af5a3757cc9))
- potentially fix regex sorting ([9771c7b](https://github.com/Viren070/AIOStreams/commit/9771c7be7f8e19c25cebac4439c42a7ae6766459))
- potentially fix sorting ([887d285](https://github.com/Viren070/AIOStreams/commit/887d2850f23e883734f2b56d4545e546c07a5694))
- prefix addon instance ID to ensure uniquenes of stream id ([009d7d1](https://github.com/Viren070/AIOStreams/commit/009d7d1cf40a1e4041690d5c217b34003f7d51a2))
- prevent fetching from aiostreams instance of the same user ([963a3f7](https://github.com/Viren070/AIOStreams/commit/963a3f7064abf0387d0ce49ffb7773659ea88577))
- prevent mutating options object in OrionPreset ([f8b08b3](https://github.com/Viren070/AIOStreams/commit/f8b08b3093e49e50acd52aed439ed3e5c7a0674b))
- prevent pushing errors for general type support to avoid blocking requests to other addons ([b390534](https://github.com/Viren070/AIOStreams/commit/b390534dae906235836c3fc4a43b3db27dee8324))
- reduce timeout duration for resetting values in AddonModal to ensure new modals properly keep their initial values ([9213d78](https://github.com/Viren070/AIOStreams/commit/9213d781d176101f8e7826cc187e44188cf346c4))
- refine year matching logic in title filtering for movies ([21f1d3e](https://github.com/Viren070/AIOStreams/commit/21f1d3e0210c84936d2c06b238ede488715d0165))
- remove check of non-existent url option in OpenSubtitlesPreset ([dbd5dd6](https://github.com/Viren070/AIOStreams/commit/dbd5dd6bd73abf26ad4c408c17af653dae6ed949))
- remove debug logging in getServiceCredentialDefault ([27932a5](https://github.com/Viren070/AIOStreams/commit/27932a54ff683faa01052e5cec1cf450ec5d8603))
- remove emojis from filename ([b8bbb17](https://github.com/Viren070/AIOStreams/commit/b8bbb178a8c66eaad6fc5b1637492b1358f12645))
- remove log pollution ([5b72292](https://github.com/Viren070/AIOStreams/commit/5b7229299e0f0dfd80a57ed4367a554574b8a9d8))
- remove max connections limit from PostgreSQL pool configuration ([bff13dc](https://github.com/Viren070/AIOStreams/commit/bff13dc22c59bb358926867bceefceca1c36574d))
- remove unecessary formatBytes function and display actual max size ([5c9406f](https://github.com/Viren070/AIOStreams/commit/5c9406f88e13e538e3683b82c8045899498ec185))
- remove unnecessary UUID assignment in UserRepository class ([c8224bc](https://github.com/Viren070/AIOStreams/commit/c8224bc21e496686971e99176d48eb1c859d675e))
- remove unused regex environment variables from status route ([2fd0522](https://github.com/Viren070/AIOStreams/commit/2fd05220a480bd70fca5d383d7477be6e7eb5fb2))
- remove unused regex fields from StatusResponseSchema ([dfef789](https://github.com/Viren070/AIOStreams/commit/dfef7895b2ad0c2c0b879ad0ce7e1d4410431eeb))
- replace crypto random UUID generation with a simple counter for unique ID assignment in StreamParser ([11b2204](https://github.com/Viren070/AIOStreams/commit/11b220443c67c22de475ab22d32ced033e083740))
- replace hardcoded SUPPORTED_RESOURCES with supportedResources in NuvioStreamsPreset ([4eeeb59](https://github.com/Viren070/AIOStreams/commit/4eeeb59186668ad1b2d7975e21ea7b90b501bfa7))
- replace incorrect hardcoded SUPPORTED_RESOURCES with supportedResources in DebridioPreset ([ed73f5d](https://github.com/Viren070/AIOStreams/commit/ed73f5de6c66ef408f513f54cafee8d2a22e6965))
- restore TMDBMetadata import in main.ts and enable metadata export in index.ts ([2cd7d4d](https://github.com/Viren070/AIOStreams/commit/2cd7d4dfd1ada052dad8b21f79a2ffd24eafc178))
- return original URL when no modifications are made in CometStreamParser ([cbfb4b7](https://github.com/Viren070/AIOStreams/commit/cbfb4b7838f5a91a401ce7f4d5b5c1a566b222ee))
- return url when no modifications are needed in JackettioStreamParser ([4791f36](https://github.com/Viren070/AIOStreams/commit/4791f360da880758ab5d227d2ada8f27ad2f9c64))
- **rpdbCatalogs:** correct spelling of 'movies' to 'movie' ([9e1960a](https://github.com/Viren070/AIOStreams/commit/9e1960a6ddd19e6ad705cab30539d6f2c2107321))
- **rpdb:** improve id parsing logic and include type for tmdb ([18621ca](https://github.com/Viren070/AIOStreams/commit/18621ca646bb3765963849fd10e25866b253759d))
- safely access catalogs options and default to false for streamfusion ([9c48fad](https://github.com/Viren070/AIOStreams/commit/9c48fad6a620e30730b9da9a8074daf016e24105))
- save preferred values when adjusting from select menu ([2b329fe](https://github.com/Viren070/AIOStreams/commit/2b329fe6feabdcefcb4c4603a772ec8cf8791a0b))
- set default sizeK value to 1024 in StreamParser and remove overridden method in TorrentioParser ([a09dcea](https://github.com/Viren070/AIOStreams/commit/a09dcead9bc6107b25dd8829c66d0b49d1dc49e8))
- set public IP to undefined when empty ([32f90fb](https://github.com/Viren070/AIOStreams/commit/32f90fb0f3e5a067ba8f3486bfeb366387b28f01))
- simplify and improve validation checks ([dde5af0](https://github.com/Viren070/AIOStreams/commit/dde5af02d9dab1634a2c7cd9e9346b4707011848))
- simplify duration formatting in getTimeTakenSincePoint function ([f1afe5f](https://github.com/Viren070/AIOStreams/commit/f1afe5f5a26024b6fbc860abbba902da201996d7))
- truncate addon name and update modal value states to handle changes in props ([14f56d1](https://github.com/Viren070/AIOStreams/commit/14f56d12479580033123bbbd312b5bc4ff67f4df))
- update addon name formatting in AIOStreamsStreamParser to prefix aiostreams addon name ([eefa184](https://github.com/Viren070/AIOStreams/commit/eefa184b7c0e8e3a2f7779360da94254858f6e6f))
- update AIOStream schema export and enhance AIOStreamsStreamParser with validation ([edc310f](https://github.com/Viren070/AIOStreams/commit/edc310fe5f213b4e03976aeb815fd51c81be7976))
- update Bengali regex to not match ben the men ([90980c7](https://github.com/Viren070/AIOStreams/commit/90980c76363abdec3d1f53ad2b27eb4181bd8131))
- update cached sorting to prefer all streams that are not explicitly marked as uncached ([b16f36d](https://github.com/Viren070/AIOStreams/commit/b16f36d4ea80d4a842281814239aaa23430c5c65))
- update default apply mode for cached and uncached filters from 'and' to 'or' ([3fe5027](https://github.com/Viren070/AIOStreams/commit/3fe50274dcfdfaea68103f6477cbc30563327f65))
- update default value for ADDON_PASSWORD and SECRET_KEY ([65a4c91](https://github.com/Viren070/AIOStreams/commit/65a4c9177cc8da04990c82fbde939fa4c5452637))
- update Dockerfile to use default port fallback for healthcheck and expose ([0ffca95](https://github.com/Viren070/AIOStreams/commit/0ffca9560460a640b763c2a4cabdd3c4a420b6ca))
- update duration state to use milliseconds and adjust input handling ([3d43673](https://github.com/Viren070/AIOStreams/commit/3d43673a66f695a1a7547d95a1ef36cd45d27864))
- update error handling in OrionStreamParser to throw an error instead of returning an error stream for partial success ([bb30b4a](https://github.com/Viren070/AIOStreams/commit/bb30b4a19a66c6eb8c3b408e64eea33d927bd8ea))
- update error message for missing addons to suggest reinstallation ([78a0d7f](https://github.com/Viren070/AIOStreams/commit/78a0d7f788aaa4ea10e2e69ccbd5d79c72bb17d1))
- update formatter preview ([f3d84bc](https://github.com/Viren070/AIOStreams/commit/f3d84bc9778a345e837a698c68c2e28ea71752a4))
- update GDriveFormatter to use 'inLibrary' instead of 'personal' ([f6ef47f](https://github.com/Viren070/AIOStreams/commit/f6ef47f3a8f7c781a084ffb3d5ba26615edf77fa))
- update handling of default/forced values ([c60ef6f](https://github.com/Viren070/AIOStreams/commit/c60ef6fde9c0de6abc98f2cb2de2a7e981719f3e))
- update help text to include selected proxy name rather than mediaflow only ([af24d67](https://github.com/Viren070/AIOStreams/commit/af24d674d1c265f9fe9a37f4528548b25790638e))
- update MediaFlowProxy to conditionally include api_password in proxy URL for /proxy/ip endpoint ([d0faecc](https://github.com/Viren070/AIOStreams/commit/d0faecc563cd7d2c9ed52310ce658b13ee3fc076))
- update MediaFusion logo URL ([3648f94](https://github.com/Viren070/AIOStreams/commit/3648f94d0acdebfde842818335f473fb4564d0e7))
- update NameableRegex schema to allow empty name and remove useless regex check ([96d355f](https://github.com/Viren070/AIOStreams/commit/96d355ffdabeb4a308b0f99a9f9a198b8a7d8733))
- update Peerflix logo URL ([ab1c216](https://github.com/Viren070/AIOStreams/commit/ab1c21695e596d8fb482f299d31bf44f51ba78fa))
- update seeder condition in TorrentioFormatter to allow zero seeders ([c890671](https://github.com/Viren070/AIOStreams/commit/c890671a444f6d82e48d9fdce1308913779d7123))
- update service links ([fea2675](https://github.com/Viren070/AIOStreams/commit/fea26752ac521415bf8f23ae022d4ecad7b7e731))
- update size filter constraints to allow zero values ([4a8e9c3](https://github.com/Viren070/AIOStreams/commit/4a8e9c3f7d2d463c0e800e542ef63ad0dab813b7))
- update social link from Buy Me a Coffee to Ko-fi in DcUniversePreset ([671567c](https://github.com/Viren070/AIOStreams/commit/671567cb433a4912e472d02cf975a1f8037ff223))
- update table schema ([f3b4088](https://github.com/Viren070/AIOStreams/commit/f3b4088397a7a09bfc0199bcbf769262a0cb1f75))
- update user data merging logic in configuration import ([5ebb539](https://github.com/Viren070/AIOStreams/commit/5ebb539a3e2e5d623a3682dfeeb626781bb2dde0))
- update user data reset logic ([9bd9810](https://github.com/Viren070/AIOStreams/commit/9bd9810a7a11132c814024e5182229135e23b42f))
- use correct input change handlers ([6f3013c](https://github.com/Viren070/AIOStreams/commit/6f3013cdc2883ef9214538bb9cafba475f692604))
- use nullish coalescing for seeder info in formatter to allow values of 0 ([3e5d581](https://github.com/Viren070/AIOStreams/commit/3e5d581cb0861bfd09a26dbb4bfc318abb579d9a))
- use structuredClone for config decryption to ensure immutability ([a67603d](https://github.com/Viren070/AIOStreams/commit/a67603d669439465756809b3e1ee9c2637a7bcc5))
- wrap handling for join case in block ([85a7775](https://github.com/Viren070/AIOStreams/commit/85a777544593b9a76d7cb8930db8e0321e6511fa))
- wrap switch cases in blocks ([16b208b](https://github.com/Viren070/AIOStreams/commit/16b208b05b2450771834954cd54a193af79fdc2d))
- **wrapper:** allow empty arrays as valid input in wrapper class ([c64a4f4](https://github.com/Viren070/AIOStreams/commit/c64a4f43ceb1b1eb85658a919ce3759df81556a9))
- **wrapper:** enhance error logging for manifest and resource parsing by using formatZodError ([ffc974e](https://github.com/Viren070/AIOStreams/commit/ffc974ede622e970fc5f7396d4f1d1658726228a))

## [1.22.0](https://github.com/Viren070/AIOStreams/compare/v1.21.1...v1.22.0) (2025-05-22)

### Features

- pass `baseUrl` in Easynews++ config and add optional `EASYNEWS_PLUS_PLUS_PUBLIC_URL`. ([b41e210](https://github.com/Viren070/AIOStreams/commit/b41e210c04777b349629dc98f28982bfb2e54886))
- stremthru improvements ([#172](https://github.com/Viren070/AIOStreams/issues/172)) ([72b5ab6](https://github.com/Viren070/AIOStreams/commit/72b5ab648e511220d7ff8b4bf453db94bb952b30))
