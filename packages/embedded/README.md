# Embedded AIOStreams

AIOStreams as one folder that a plain Node 24 runs, for apps that run it on the
device itself, such as NuvioTV and NuvioMobile on Android. Nothing in it needs a
native addon built for the device:

| Replaced                 | By                                                |
| ------------------------ | ------------------------------------------------- |
| `better-sqlite3`         | `shims/better-sqlite3.mjs`, on Node's `node:sqlite` |
| `bcrypt`                 | `bcryptjs`, which reads and writes the same hashes |
| `@aiostreams/fsmux-fuse` | `shims/fsmux-fuse.mjs`: the library mount is unavailable |

The usenet and torrent engine, and the `impersonate` helper, are separate
programs as everywhere else: the host app ships them and points the server at
them.

## Building

```sh
pnpm install
pnpm -F core build && pnpm -F server build && pnpm -F frontend build
pnpm -F @aiostreams/embedded bundle            # out/app and out/aiostreams-server.zip
pnpm -F @aiostreams/embedded bundle -- --with-web   # also the Jellyfin web app (/web), left out by default
```

For Android, `scripts/` cross-compiles the programs per ABI (`arm64-v8a`,
`armeabi-v7a`, `x86_64`) with the NDK, each into a PIE executable named
`lib*.so`, so the package manager installs it in the app's native library
folder, the one place an app may run programs from:

| Script                          | Output                          |
| ------------------------------- | ------------------------------- |
| `build-node-android.sh`         | `libaiostreams_node.so`         |
| `build-engine-android.sh`       | `libaiostreams_engine.so`       |
| `build-impersonate-android.sh`  | `libaiostreams_impersonate.so`  |

Each checks that its program needs no library beyond Android's own. The
**Embedded Android runtime** workflow runs them all, smoke-tests the bundle and,
when a push changes `release-tag` (or on a run by hand with a tag), publishes everything as a release with
`manifest.json`, which names each file's URL, size and SHA-256. The release takes the tag named in `release-tag`, made on the pushed commit. Apps pin a
manifest and refuse files that hash differently.

## Running

Unzip `aiostreams-server.zip` and run `node server.mjs` with:

| Variable             | Value                                                              |
| -------------------- | ------------------------------------------------------------------ |
| `AIOSTREAMS_ROOT`    | The unzipped folder: resources, the configure page and static files |
| `AIOSTREAMS_HOST`    | `127.0.0.1` to listen on the device only; unset listens on every interface |
| `PORT`, `BASE_URL`   | The port, and the address clients reach it at                      |
| `SECRET_KEY`         | 64 hex characters, generated once and kept: it encrypts saved configs |
| `DATABASE_URI`       | `sqlite:///absolute/path/db.sqlite`; its folder holds all data and caches |
| `ENGINE_PATH`        | The engine program; without it usenet and torrents are not streamed |
| `IMPERSONATION_PATH` | The impersonate program; optional                                  |
| `AIOSTREAMS_AUTH`    | `user:password`: the admin user, for the dashboard, SABnzbd, qBittorrent, WebDAV and the proxy |
| `TZ`                 | The device's time zone; Android has no `/etc/localtime`            |

Any other AIOStreams variable works as usual, and every setting the dashboard
offers works as on a hosted server. Node is built with full ICU, so every
language formats as it does elsewhere. Only the FUSE library mount is missing:
Android gives apps no FUSE, and WebDAV and NFS shares serve the same library.

The server is ready when `GET /api/v1/health` answers. To give the app a configuration of its own, create
one and install its manifest:

```sh
curl -XPOST -H 'content-type: application/json' \
  -d '{"config":{"presets":[],"formatter":{"id":"gdrive"},"sortCriteria":{"global":[]}},"password":"<random>"}' \
  http://127.0.0.1:<port>/api/v1/user
# → data.uuid, data.encryptedPassword
# manifest: http://127.0.0.1:<port>/stremio/<uuid>/<encryptedPassword>/manifest.json
```

The configure page, at `/stremio/configure`, signs in with the UUID and
password to add services, addons and usenet indexers and providers.
