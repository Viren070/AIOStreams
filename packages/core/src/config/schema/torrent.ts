import { z } from 'zod';
import { byteSize, nonNegativeInt, seconds } from './helpers.js';
import type { RuntimeConfigSection } from '../types.js';

const GB = 1000 * 1000 * 1000;

export const torrentSchema = {
  enabled: {
    schema: z.boolean(),
    default: false,
    label: 'Torrent engine',
    description:
      "Stream torrents from their swarms on this instance, as the torrent half of the **AIOStreams** service, for anyone whose AIOStreams credential may use the service. The instance's address is visible to the peers of every torrent it streams; **Proxy** or **Bind** keeps that traffic on a VPN.",
    env: 'TORRENT_ENGINE',
    requiresRestart: false,
    secret: false,
  },
  cacheSize: {
    schema: byteSize,
    default: 20 * GB,
    label: 'Disk cache',
    description:
      'How much of what was streamed stays on disk, so seeking back or playing it again reads from disk and the service reports it as cached. When it fills, torrents not playing go first, least recently played. **0** keeps nothing.',
    env: 'TORRENT_CACHE_SIZE',
    requiresRestart: false,
    secret: false,
  },
  libraryRetention: {
    schema: seconds,
    default: 0,
    label: 'Library retention',
    description:
      'How long a torrent stays in the library after it was last played or read, with its downloaded files, once it is done downloading and seeding. **0** keeps torrents until they are deleted. Protected ones always stay. A torrent Sonarr or Radarr imported goes too, which it then shows as missing, so set **0** when one imports from the library.',
    env: 'TORRENT_LIBRARY_RETENTION',
    requiresRestart: false,
    secret: false,
    ui: { kind: 'duration' },
  },
  memoryLimit: {
    schema: byteSize,
    default: 512 * 1000 * 1000,
    label: 'Memory',
    description:
      "The most memory torrents may use. Streams and downloads take only what they're fetching, so it's seldom all in use; to keep what was played for seeking back and watching again, use the disk cache. Lower it on small servers.",
    env: 'TORRENT_MEMORY_LIMIT',
    requiresRestart: false,
    secret: false,
  },
  uploadLimit: {
    schema: byteSize,
    default: 0,
    label: 'Upload limit',
    description:
      'The most sent to peers each second across all torrents, such as **5MB**. **0** has no limit. Peers send more to those that send back.',
    env: 'TORRENT_UPLOAD_LIMIT',
    requiresRestart: false,
    secret: false,
  },
  seedCached: {
    schema: z.boolean(),
    default: true,
    label: 'Seed from the cache',
    description:
      'Torrents with pieces in the disk cache go on sending them to peers after playback ends, for as long as they stay in the cache.',
    env: 'TORRENT_SEED_CACHED',
    requiresRestart: false,
    secret: false,
  },
  seedRatio: {
    schema: z.number().min(0),
    default: 1,
    label: 'Seeding ratio',
    description:
      'A downloaded torrent seeds until it has sent this many times what it received, or for **Seeding time**, whichever comes first. **0** with a seeding time of **0** stops once nobody is downloading from it.',
    env: 'TORRENT_SEED_RATIO',
    requiresRestart: false,
    secret: false,
    ui: { step: 0.1 },
  },
  seedTime: {
    schema: seconds,
    default: 0,
    label: 'Seeding time',
    description:
      'How long a downloaded torrent seeds, such as **72h**. **0** leaves it to the ratio.',
    env: 'TORRENT_SEED_TIME',
    requiresRestart: false,
    secret: false,
    ui: { kind: 'duration' },
  },
  privateTorrents: {
    schema: z.boolean(),
    default: false,
    label: 'Private torrents',
    description:
      "Accept `.torrent` files from private trackers. They are downloaded whole and seeded to the goals above, since private trackers count what each member sends. Streams can't start them from an info hash.",
    env: 'TORRENT_PRIVATE',
    requiresRestart: false,
    secret: false,
  },
  qbittorrentApiEnabled: {
    schema: z.boolean(),
    default: true,
    label: 'qBittorrent-compatible API',
    description:
      'Lets apps like Sonarr and Radarr send torrents to AIOStreams as if it ' +
      'were a qBittorrent download client. Add one with `/api/v1/qbittorrent` ' +
      'as its URL base and an `AIOSTREAMS_AUTH` username and password. Its ' +
      'torrents stream from their swarms like any other, and import from ' +
      '`torrents/completed` on the share.',
    env: 'TORRENT_QBITTORRENT_API_ENABLED',
    requiresRestart: false,
    secret: false,
  },
  seederThreshold: {
    schema: nonNegativeInt,
    default: 3,
    label: 'Seeders for cached',
    description:
      'Torrents not in the cache are reported as cached, so they sort and filter as playable, when trackers report at least this many seeders.',
    env: 'TORRENT_SEEDER_THRESHOLD',
    requiresRestart: false,
    secret: false,
  },
  liveSeeders: {
    schema: z.boolean(),
    default: true,
    label: 'Live seeder counts',
    description:
      'Replace the seeder counts of torrent results with what their trackers report now, for every configuration on this instance. Counts are kept for an hour and shared between configurations.',
    env: 'TORRENT_LIVE_SEEDERS',
    requiresRestart: false,
    secret: false,
  },
  listenPort: {
    schema: nonNegativeInt,
    default: 6881,
    label: 'Listen port',
    description:
      'The port peers can connect to, which reaches peers that cannot be reached themselves and lets others download from this instance. Forward it to the container, TCP and UDP; without that, only peers on the same network can connect. **0** takes no connections.',
    env: 'TORRENT_LISTEN_PORT',
    requiresRestart: false,
    secret: false,
    ui: { max: 65535 },
  },
  portFile: {
    schema: z.union([z.string().min(1), z.null()]),
    default: null,
    label: 'Port file',
    description:
      "A file holding the port to listen on, which a VPN container writes when its provider forwards a port, such as gluetun's `/tmp/gluetun/forwarded_port`. It takes the place of **Listen port**, and the engine starts again when it changes.",
    env: 'TORRENT_PORT_FILE',
    requiresRestart: false,
    secret: false,
  },
  mapPort: {
    schema: z.boolean(),
    default: false,
    label: 'Ask the router to forward the port',
    description:
      'Ask the router to forward the listen port, by NAT-PMP or UPnP. Only works where the router is on the same network, as with host networking, and not with a proxy, bind or WireGuard.',
    env: 'TORRENT_MAP_PORT',
    requiresRestart: false,
    secret: false,
  },
  wireguard: {
    schema: z.union([z.string().min(1), z.null()]),
    default: null,
    label: 'WireGuard',
    description:
      "The `.conf` file a VPN provider gives out for WireGuard, which all torrent traffic then goes through. The engine runs the tunnel itself, so no VPN container is needed. Name lookups go to the file's `DNS`, and while the tunnel is down torrents wait rather than go around it. Not with a proxy.",
    env: 'TORRENT_WIREGUARD',
    requiresRestart: false,
    secret: false,
  },
  proxy: {
    schema: z.union([z.string().regex(/^socks5h?:\/\//), z.null()]),
    default: null,
    label: 'Proxy',
    description:
      "A SOCKS5 proxy all torrent traffic goes through, such as `socks5://user:password@gluetun:1080`. Debrid, addon and indexer requests don't use it. A proxy that relays no UDP leaves torrents on TCP trackers and peers only.",
    env: 'TORRENT_PROXY',
    requiresRestart: false,
    secret: true,
  },
  bind: {
    schema: z.union([z.string().min(1), z.null()]),
    default: null,
    label: 'Bind',
    description:
      "A network interface or address all torrent traffic is sent from, such as a VPN's `wg0`. While it is gone, torrents wait rather than use another network.",
    env: 'TORRENT_BIND',
    requiresRestart: false,
    secret: false,
  },
  blocklist: {
    schema: z.union([z.string().min(1), z.null()]),
    default: null,
    label: 'Blocklist',
    description:
      'Address ranges peers are never connected to or accepted from: a file, or an address the engine downloads it from each time it starts. P2P, DAT and CIDR lists work, gzipped or not.',
    env: 'TORRENT_BLOCKLIST',
    requiresRestart: false,
    secret: false,
  },
} as const satisfies RuntimeConfigSection;
