// Bundles the server into out/app, a folder a plain Node 24 runs with
// `node server.mjs` and AIOSTREAMS_ROOT set to it, then zips it.
//
// Native addons are replaced: better-sqlite3 by node:sqlite, bcrypt by
// bcryptjs (same hashes), and the FUSE mount by a stub that is unavailable.
// Packages the server resolves by path at runtime are copied beside it.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const out = path.join(here, 'out');
const app = path.join(out, 'app');
const serverRequire = createRequire(path.join(repo, 'packages/server/package.json'));
const coreRequire = createRequire(path.join(repo, 'packages/core/package.json'));

// The web app for Jellyfin clients is large and of no use on the device itself.
const withWeb = process.argv.includes('--with-web');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(app, { recursive: true });

await build({
  entryPoints: [path.join(repo, 'packages/server/src/server.ts')],
  outfile: path.join(app, 'server.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  minifyWhitespace: true,
  minifySyntax: true,
  keepNames: true,
  legalComments: 'external',
  sourcemap: false,
  logLevel: 'warning',
  alias: {
    'better-sqlite3': path.join(here, 'shims/better-sqlite3.mjs'),
    '@aiostreams/fsmux-fuse': path.join(here, 'shims/fsmux-fuse.mjs'),
    bcrypt: createRequire(import.meta.url).resolve('bcryptjs'),
  },
  // Resolved by path at runtime, so copied rather than bundled; pg-native is optional.
  external: ['user-agents', '@aiostreams/seanime-extensions', 'pg-native'],
  banner: {
    js: [
      "import { createRequire as __aioCreateRequire } from 'node:module';",
      "import { fileURLToPath as __aioFileURLToPath } from 'node:url';",
      "import { dirname as __aioDirname } from 'node:path';",
      'const require = __aioCreateRequire(import.meta.url);',
      'const __filename = __aioFileURLToPath(import.meta.url);',
      'const __dirname = __aioDirname(__filename);',
    ].join('\n'),
  },
});

function copy(from, to) {
  if (!fs.existsSync(from)) return false;
  fs.cpSync(from, to, { recursive: true, dereference: true });
  return true;
}

// The package's folder, found from its entry since `exports` may hide package.json.
function packageDir(name, resolveFrom) {
  try {
    return path.dirname(resolveFrom.resolve(`${name}/package.json`));
  } catch {
    // not exported: walk up from its entry
  }
  let dir = path.dirname(resolveFrom.resolve(name));
  while (!fs.existsSync(path.join(dir, 'package.json')) ||
    JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).name !== name) {
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error(`no package folder for ${name}`);
    dir = parent;
  }
  return dir;
}

function copyPackage(name, resolveFrom) {
  copy(packageDir(name, resolveFrom), path.join(app, 'node_modules', name));
}

copyPackage('user-agents', coreRequire);
copyPackage('@aiostreams/seanime-extensions', serverRequire);
copy(path.join(repo, 'resources'), path.join(app, 'resources'));
copy(path.join(repo, 'packages/server/src/static'), path.join(app, 'static'));
copy(path.join(repo, 'LICENSE'), path.join(app, 'LICENSE'));
if (!copy(path.join(repo, 'packages/frontend/dist'), path.join(app, 'frontend'))) {
  console.warn('packages/frontend/dist is missing: the configure page will not be served');
}
if (withWeb && !copy(path.join(repo, 'packages/web/dist'), path.join(app, 'web'))) {
  console.warn('packages/web/dist is missing');
}

const version = JSON.parse(
  fs.readFileSync(path.join(repo, 'packages/core/package.json'), 'utf8')
).version;
const release = (() => {
  try {
    return JSON.parse(
      fs.readFileSync(path.join(repo, '.release-please-manifest.json'), 'utf8')
    )['.'];
  } catch {
    return version;
  }
})();
fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ type: 'module', private: true }));
fs.writeFileSync(
  path.join(app, 'embedded.json'),
  JSON.stringify({ version: release, node: '>=24', entry: 'server.mjs' }, null, 2)
);

const zip = path.join(out, 'aiostreams-server.zip');
execFileSync('zip', ['-qrX9', zip, '.'], { cwd: app, stdio: 'inherit' });
const sha256 = createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
fs.writeFileSync(`${zip}.sha256`, `${sha256}  aiostreams-server.zip\n`);
console.log(`${path.relative(repo, zip)} ${(fs.statSync(zip).size / 1e6).toFixed(1)} MB ${sha256}`);
