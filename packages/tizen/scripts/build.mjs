// build.mjs [--inspectable] [--skip-web]
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchRenderer } from '../../../scripts/fetch-renderer.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const inspectable = args.includes('--inspectable');

function run(command, commandArgs, options = {}) {
  const { status, error } = spawnSync(command, commandArgs, {
    cwd: root,
    stdio: 'inherit',
    ...options,
  });
  if (error) throw error;
  if (status !== 0) process.exit(status ?? 1);
}

const libs = process.env.RENDERER_LIBS || (await fetchRenderer(root));
if (!libs) {
  console.error(
    'Set RENDERER_LIBS to a folder with the renderer TV libraries, librenderer.so and libscript.so, or pin a release in renderer.pin.'
  );
  process.exit(1);
}

if (!args.includes('--skip-web'))
  run('pnpm', ['-F', '@aiostreams/web', 'build:standalone'], {
    env: { ...process.env, LEAVE_OUT: 'webgpu-player,wasm' },
    shell: process.platform === 'win32',
  });
rmSync(join(root, 'res/web'), { recursive: true, force: true });
cpSync(join(root, '../web/dist-standalone'), join(root, 'res/web'), {
  recursive: true,
});

mkdirSync(join(root, 'lib'), { recursive: true });
for (const name of ['librenderer.so', 'libscript.so'])
  cpSync(join(libs, name), join(root, 'lib', name));
const licences = join(libs, 'licenses.json');
if (existsSync(licences))
  cpSync(licences, join(root, 'res/web/renderer-licenses.json'));

const { version } = JSON.parse(
  readFileSync(join(root, 'package.json'), 'utf8')
);
const manifest = join(root, 'tizen-manifest.xml');
const text = readFileSync(manifest, 'utf8');
const versioned = text.replace(
  /(<manifest [^>]*?\sversion=")[^"]*/,
  `$1${version}`
);
if (versioned !== text) writeFileSync(manifest, versioned);

rmSync(join(root, 'bin/Release'), { recursive: true, force: true });
run(process.env.DOTNET ?? 'dotnet', [
  'build',
  'AIOStreams.csproj',
  '-c',
  'Release',
  '-nologo',
  '-v',
  'quiet',
  `-p:Version=${version}`,
  ...(inspectable ? ['-p:Inspectable=true'] : []),
]);

const out = join(root, 'out');
mkdirSync(out, { recursive: true });
const built = readdirSync(join(root, 'bin/Release'), {
  recursive: true,
}).find((name) => String(name).endsWith('.tpk'));
const name = `io.github.viren070.aiostreams-${version}.tpk`;
cpSync(join(root, 'bin/Release', String(built)), join(out, name));
console.log(`out/${name}`);
