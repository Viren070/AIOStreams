// prepare.mjs [--skip-web] [--skip-natives] : puts the web app, the renderer and the native library in build/, for the
// Xcode project XcodeGen makes.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchRenderer } from '../../../scripts/fetch-renderer.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const build = join(root, 'build');

function run(command, args, env = {}) {
  const { status, error } = spawnSync(command, args, {
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
  if (error) throw error;
  if (status !== 0) process.exit(status ?? 1);
}

if (!process.argv.includes('--skip-web'))
  run('pnpm', ['-F', '@aiostreams/web', 'build:standalone'], {
    LEAVE_OUT: 'webgpu-player,wasm',
  });
if (!process.argv.includes('--skip-natives'))
  run('bash', [join(root, 'scripts/build-natives.sh')]);

function replace(from, name) {
  const to = join(build, name);
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
}

mkdirSync(build, { recursive: true });
replace(join(root, '../web/dist-standalone'), 'web');
const renderer = process.env.RENDERER_LIBS || (await fetchRenderer(root));
replace(join(renderer, 'Renderer.xcframework'), 'Renderer.xcframework');
const licences = join(renderer, 'licenses.json');
if (existsSync(licences)) replace(licences, 'renderer-licenses.json');
else
  writeFileSync(
    join(build, 'renderer-licenses.json'),
    JSON.stringify({ texts: [], libraries: [] })
  );
