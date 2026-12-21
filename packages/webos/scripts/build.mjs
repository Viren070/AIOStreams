// build.mjs [--skip-web]
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { fetchRenderer } from '../../../scripts/fetch-renderer.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const now = Math.floor(Date.now() / 1000);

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
    "Set RENDERER_LIBS to a folder with the renderer's LG program, renderer, and the libraries it loads, or pin a release in renderer.pin."
  );
  process.exit(1);
}

if (!args.includes('--skip-web'))
  run('pnpm', ['-F', '@aiostreams/web', 'build:standalone'], {
    env: { ...process.env, LEAVE_OUT: 'webgpu-player,wasm' },
    shell: process.platform === 'win32',
  });

const { version } = JSON.parse(
  readFileSync(join(root, 'package.json'), 'utf8')
);
const { id, ...info } = JSON.parse(
  readFileSync(join(root, 'app/appinfo.json'), 'utf8')
);
const appInfo = JSON.stringify({ id, version, ...info }, null, 2);

const files = new Map();
const add = (path, data, mode = 0o644) => files.set(path, { data, mode });
const addFolder = (folder, into) => {
  for (const name of readdirSync(folder, { recursive: true })) {
    const path = join(folder, name);
    if (statSync(path).isFile())
      add(`${into}/${String(name).split(sep).join('/')}`, readFileSync(path));
  }
};

const web = join(root, '../web/dist-standalone');
const app = `usr/palm/applications/${id}`;
addFolder(join(root, 'app'), app);
add(`${app}/appinfo.json`, Buffer.from(appInfo));
const bridge = readFileSync(join(web, 'bridge.js'), 'utf8');
const start = readFileSync(join(root, 'app/start.js'), 'utf8');
add(`${app}/start.js`, Buffer.from(`(() => {\n${bridge}\n${start}\n})();\n`));
addFolder(web, `${app}/web`);
const licences = join(libs, 'licenses.json');
if (existsSync(licences))
  add(`${app}/web/renderer-licenses.json`, readFileSync(licences));
add(`${app}/renderer`, readFileSync(join(libs, 'renderer')), 0o755);
for (const name of readdirSync(libs).filter((n) => /\.so(\.|$)/.test(n)))
  add(`${app}/lib/${name}`, readFileSync(join(libs, name)), 0o755);
add(
  `usr/palm/packages/${id}/packageinfo.json`,
  Buffer.from(JSON.stringify({ id, version, app: id }, null, 2))
);

const size = [...files.values()].reduce((sum, f) => sum + f.data.length, 0);
const control = [
  `Package: ${id}`,
  `Version: ${version}`,
  'Section: misc',
  'Priority: optional',
  'Architecture: arm',
  `Installed-Size: ${size}`,
  'Maintainer: AIOStreams',
  'Description: AIOStreams',
  'webOS-Package-Format-Version: 2',
  '',
].join('\n');

const out = join(root, 'out');
mkdirSync(out, { recursive: true });
const name = `${id}_${version}_arm.ipk`;
writeFileSync(
  join(out, name),
  ar([
    ['debian-binary', Buffer.from('2.0\n')],
    [
      'control.tar.gz',
      gzipSync(
        tar(new Map([['control', { data: Buffer.from(control), mode: 0o644 }]]))
      ),
    ],
    ['data.tar.gz', gzipSync(tar(files))],
  ])
);
console.log(`out/${name}`);

function tar(entries) {
  const folders = new Set();
  for (const path of entries.keys()) {
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i++)
      folders.add(`${parts.slice(0, i).join('/')}/`);
  }
  const blocks = [];
  const write = (path, data, mode, type) => {
    blocks.push(header(`./${path}`, data.length, mode, type), data);
    blocks.push(Buffer.alloc((512 - (data.length % 512)) % 512));
  };
  for (const folder of [...folders].sort())
    write(folder, Buffer.alloc(0), 0o755, '5');
  for (const [path, { data, mode }] of entries) write(path, data, mode, '0');
  blocks.push(Buffer.alloc(1024));
  return Buffer.concat(blocks);
}

function header(path, size, mode, type) {
  const [prefix, name] = splitPath(path);
  const block = Buffer.alloc(512);
  const field = (at, length, text) => block.write(text, at, length, 'ascii');
  const octal = (at, length, value) =>
    field(at, length, `${value.toString(8).padStart(length - 1, '0')}\0`);
  field(0, 100, name);
  octal(100, 8, mode);
  octal(108, 8, 0);
  octal(116, 8, 0);
  octal(124, 12, size);
  octal(136, 12, now);
  field(148, 8, ' '.repeat(8));
  field(156, 1, type);
  field(257, 8, 'ustar\x0000');
  field(345, 155, prefix);
  const sum = block.reduce((total, byte) => total + byte, 0);
  field(148, 8, `${sum.toString(8).padStart(6, '0')}\0 `);
  return block;
}

function splitPath(path) {
  if (path.length <= 100) return ['', path];
  for (let i = path.indexOf('/'); i !== -1; i = path.indexOf('/', i + 1))
    if (i <= 155 && path.length - i - 1 <= 100)
      return [path.slice(0, i), path.slice(i + 1)];
  throw new Error(`${path} is too long for the package`);
}

function ar(members) {
  const pad = (value, length) => String(value).padEnd(length);
  const parts = [Buffer.from('!<arch>\n')];
  for (const [name, data] of members) {
    const head = `${pad(name, 16)}${pad(now, 12)}${pad(0, 6)}${pad(0, 6)}${pad(100644, 8)}${pad(data.length, 10)}\`\n`;
    parts.push(Buffer.from(head), data);
    if (data.length % 2) parts.push(Buffer.from('\n'));
  }
  return Buffer.concat(parts);
}
