import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatter } from '@lingui/format-po';
import {
  defineConfig,
  loadEnv,
  type RsbuildConfig,
  type RsbuildPlugin,
} from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { pluginBridge } from './bridge-plugin';
import { LICENSES_FILE, pluginLicenses } from './licenses-plugin';

const { parsed } = loadEnv({ prefixes: ['PUBLIC_'] });

/**
 * The commit this build comes from, e.g. `a1b2c3d4 (2026-09-25)`: from git, or
 * where there is none, as in the Docker build, from `SOURCE_COMMIT` or the
 * metadata CI writes.
 */
function buildCommit(): string {
  try {
    const [hash, date] = execFileSync(
      'git',
      ['log', '-1', '--format=%h%n%cs', '--abbrev=8'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    )
      .trim()
      .split('\n');
    if (hash) return `${hash} (${date})`;
  } catch {}
  const sourceCommit = process.env.SOURCE_COMMIT;
  if (sourceCommit) return sourceCommit.slice(0, 8);
  try {
    const { commitHash, commitTime } = JSON.parse(
      readFileSync(
        new URL('../../resources/metadata.json', import.meta.url),
        'utf8'
      )
    ) as { commitHash?: string; commitTime?: string };
    if (commitHash && commitHash !== 'unknown')
      return commitTime
        ? `${commitHash} (${commitTime.slice(0, 10)})`
        : commitHash;
  } catch {}
  return 'unknown';
}

/** How much of the template a language needs translated before the app offers it. */
const MIN_TRANSLATED = 0.5;

async function unfinishedLocales(): Promise<string[]> {
  const dir = new URL('./src/locales/', import.meta.url);
  const po = formatter({ lineNumbers: false });
  const read = async (filename: string) =>
    await po.parse(readFileSync(new URL(filename, dir), 'utf8'), {
      locale: filename.slice(0, filename.lastIndexOf('.')),
      sourceLocale: 'en-GB',
      filename,
    });
  // Counted against the template, as a catalog can trail it.
  const ids = Object.keys(await read('messages.pot'));
  const unfinished: string[] = [];
  for (const filename of readdirSync(dir).filter((f) => f.endsWith('.po'))) {
    const catalog = await read(filename);
    const translated = ids.filter((id) => {
      const message = catalog[id];
      const flags = message?.extra?.flags;
      return (
        message?.translation &&
        !(Array.isArray(flags) && flags.includes('fuzzy'))
      );
    }).length;
    if (translated < ids.length * MIN_TRANSLATED)
      unfinished.push(filename.slice(0, -'.po'.length));
  }
  return unfinished;
}

const devServerPort = Number(parsed.PORT) || 21459;
const backendBaseUrl =
  parsed.PUBLIC_BACKEND_BASE_URL || 'http://localhost:3001';

/** The page is served from every mount's `/web`, so its assets need one absolute home. */
const ASSET_PREFIX = '/jellyfin-web/';

const WEB_PAGE = /^\/jellyfin(\/.*)?\/web(\/(index\.html)?)?(\?|$)/i;

/** The icons a server would otherwise serve from its root. */
const BUNDLED_ICONS = [
  'logo.png',
  'favicon.ico',
  'icon0.svg',
  'apple-icon.png',
].map((name) => ({ from: `../frontend/public/${name}`, to: name }));

/** What a browser installs the page from; a server serves its own manifest. */
const WEB_APP_FILES = [
  { from: './manifest.json', to: 'manifest.json' },
  ...['web-app-manifest-192x192.png', 'web-app-manifest-512x512.png'].map(
    (name) => ({ from: `../frontend/public/${name}`, to: name })
  ),
];

/** Under its version, as the server caches its static files for a year. */
function webGpuPlayer() {
  const manifest = createRequire(import.meta.url).resolve(
    '@aiostreams/webgpu-player/package.json'
  );
  const { version } = JSON.parse(readFileSync(manifest, 'utf8')) as {
    version: string;
  };
  const libraries = `static/webgpu-player/${version}/libraries`;
  return {
    // Served as built: the engine's own build minified it.
    copy: {
      from: join(dirname(manifest), 'libraries'),
      to: libraries,
      info: { minimized: true },
    },
    module: `${libraries}/webgpu-player/EmbeddedPlayer.js`,
    root: dirname(manifest),
  };
}

/**
 * Folders of `static/` an app's build leaves out, as `LEAVE_OUT=webgpu-player,wasm`: the WebGPU engine
 * where the app has a player of its own, libass's where it draws subtitles itself.
 */
const LEFT_OUT = new Set(
  (process.env.LEAVE_OUT ?? '').split(',').filter(Boolean)
);

function pluginLeaveOut(): RsbuildPlugin {
  return {
    name: 'leave-out',
    setup(api) {
      api.onAfterBuild(() => {
        for (const folder of LEFT_OUT)
          rmSync(join(api.context.distPath, 'static', folder), {
            recursive: true,
            force: true,
          });
      });
    },
  };
}

/** Set by the apps' release builds only, so forks and local builds send nothing. */
function usageStats(standalone: boolean) {
  const appKey = process.env.APTABASE_APP_KEY;
  const host = process.env.APTABASE_HOST;
  return standalone && appKey && host ? { appKey, host } : null;
}

/**
 * `--env-mode standalone` builds the app on its own, with a server list,
 * instead of the copy each server hosts at `/web`.
 */
export default defineConfig(async ({ envMode }) => {
  const standalone = envMode === 'standalone';
  const engine = webGpuPlayer();
  const define = {
    // Read by @aiostreams/ui components.
    'process.env.NEXT_PUBLIC_PLATFORM': JSON.stringify(''),
    __STANDALONE__: JSON.stringify(standalone),
    __APP_COMMIT__: JSON.stringify(buildCommit()),
    __UNFINISHED_LOCALES__: JSON.stringify(await unfinishedLocales()),
    __LICENSES_FILE__: JSON.stringify(LICENSES_FILE),
    __WEBGPU_PLAYER_MODULE__: JSON.stringify(engine.module),
    __USAGE_STATS__: JSON.stringify(usageStats(standalone)),
    // Set by the TV apps' build: they have no bridge to tell the page.
    __APP_VERSION__: JSON.stringify(process.env.APP_VERSION || null),
  };
  const pageIcons = process.env.PAGE_ICONS === 'true';
  const source = {
    entry: { index: './src/main.tsx' },
    define,
    // Dependencies too, which are otherwise shipped as published: older browsers can't parse some of their syntax.
    include: [/[\\/]node_modules[\\/]/],
  };
  // Lingui's macros compile at build time, and each catalog loads compiled.
  const tools: RsbuildConfig['tools'] = {
    swc: { jsc: { experimental: { plugins: [['@lingui/swc-plugin', {}]] } } },
    rspack: {
      module: {
        rules: [
          {
            test: /\.po$/,
            loader: '@lingui/loader',
            options: {
              config: fileURLToPath(
                new URL('./lingui.build.config.ts', import.meta.url)
              ),
            },
          },
          { test: /\.wgsl$/, type: 'asset/source' },
          // Its worker imports libass's loader from a URL, and its build drops the webpackIgnore comment.
          {
            test: /[\\/]jassub[\\/]dist[\\/]worker[\\/]worker\.js$/,
            parser: { importDynamic: false },
          },
        ],
      },
    },
  };
  if (standalone) {
    const hasEngine = !LEFT_OUT.has('webgpu-player');
    return {
      plugins: [
        pluginReact(),
        pluginLicenses(hasEngine ? [engine.root] : []),
        pluginLeaveOut(),
        pluginBridge(),
      ],
      source,
      tools,
      html: {
        template: './index.html',
        templateParameters: { root: './', icons: pageIcons, splash: true },
      },
      output: {
        distPath: { root: 'dist-standalone' },
        // Relative, since the TV apps load it from their package's files.
        assetPrefix: 'auto',
        copy: [
          ...BUNDLED_ICONS,
          ...(pageIcons ? WEB_APP_FILES : []),
          ...(hasEngine ? [engine.copy] : []),
        ],
      },
      server: { port: devServerPort + 1 },
    };
  }
  return {
    plugins: [pluginReact(), pluginLicenses([engine.root])],
    source,
    tools,
    html: {
      template: './index.html',
      templateParameters: { root: '/', icons: true, splash: false },
    },
    output: { assetPrefix: ASSET_PREFIX, copy: [engine.copy] },
    dev: { assetPrefix: ASSET_PREFIX },
    server: {
      port: devServerPort,
      proxy: {
        '/api': backendBaseUrl,
        '/jellyfin': {
          target: backendBaseUrl,
          // The context matches by prefix, so it also catches this app's own assets.
          bypass: (req) => {
            const url = req.url ?? '';
            if (url.startsWith(ASSET_PREFIX)) return url;
            return WEB_PAGE.test(url) ? '/index.html' : undefined;
          },
        },
        '/logo.png': backendBaseUrl,
        '/favicon.ico': backendBaseUrl,
        '/icon0.svg': backendBaseUrl,
        '/apple-icon.png': backendBaseUrl,
      },
    },
  };
});
