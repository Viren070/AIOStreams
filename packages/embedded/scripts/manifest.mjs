// Writes manifest.json for an embedded Android release from the files in a
// folder: <abi>/lib*.so per processor and aiostreams-server.zip. The apps pin
// this file and refuse any download whose SHA-256 differs.
// Usage: node manifest.mjs <dir> <tag> <repository> <version> <node> <engine> <impersonate>
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const [dir, tag, repository, version, node, engine, impersonate] = process.argv.slice(2);
const base = `https://github.com/${repository}/releases/download/${tag}`;

function describe(file, name) {
  const bytes = fs.readFileSync(file);
  return {
    name,
    url: `${base}/${name}`,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    size: bytes.length,
  };
}

const abis = {};
for (const abi of ['arm64-v8a', 'armeabi-v7a', 'x86_64']) {
  const folder = path.join(dir, abi);
  if (!fs.existsSync(folder)) continue;
  abis[abi] = {};
  for (const file of fs.readdirSync(folder).sort()) {
    // The release holds one flat list, so each ABI's copy gets its own name.
    const name = `${abi}-${file}`;
    fs.copyFileSync(path.join(folder, file), path.join(dir, name));
    abis[abi][file] = describe(path.join(dir, name), name);
  }
}

const manifest = {
  protocol: 1,
  tag,
  version,
  versions: { node, engine, impersonate },
  server: describe(path.join(dir, 'aiostreams-server.zip'), 'aiostreams-server.zip'),
  abis,
};
fs.writeFileSync(path.join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify(manifest, null, 2));
