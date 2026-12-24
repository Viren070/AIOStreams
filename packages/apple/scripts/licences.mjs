// licences.mjs <SourcePackages folder> <file> : the licences of the player's Swift packages and the native library's crates,
// as a list like the renderer's.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const [sources, file] = process.argv.slice(2);

const LIBRARIES = [
  {
    from: 'aetherengine',
    name: 'AetherEngine',
    licence: 'LGPL-3.0-only',
    files: ['LICENSE'],
  },
  {
    from: 'ffmpegbuild',
    name: 'FFmpeg',
    licence: 'LGPL-2.1-or-later',
    files: ['LICENSES/LGPL-2.1.txt'],
  },
  {
    from: 'ffmpegbuild',
    name: 'dav1d',
    licence: 'BSD-2-Clause',
    files: ['LICENSES/dav1d.BSD-2-Clause.txt'],
  },
  {
    from: 'ffmpegbuild',
    name: 'libzvbi',
    licence: 'LGPL-2.0-or-later AND MIT',
    files: ['LICENSES/LGPL-2.1.txt', 'LICENSES/libzvbi-ure.MIT.txt'],
  },
  {
    from: 'ffmpegbuild',
    name: 'zimg',
    licence: 'WTFPL',
    files: ['LICENSES/zimg.WTFPL.txt'],
  },
  { from: 'libdovi', name: 'libdovi', licence: 'MIT', files: ['LICENSE'] },
  {
    from: 'libtruehd',
    name: 'LibTrueHD',
    licence: 'MIT AND Apache-2.0',
    files: ['LICENSE', 'NOTICE', 'LICENSE-APACHE'],
  },
];

const texts = [];
const libraries = [];

function text(content) {
  const known = texts.indexOf(content);
  return known < 0 ? texts.push(content) - 1 : known;
}

const { dependencies } = JSON.parse(
  readFileSync(join(sources, 'workspace-state.json'), 'utf8')
).object;

for (const { from, name, licence, files } of LIBRARIES) {
  const found = dependencies.find((d) => d.packageRef.identity === from);
  const { revision } = found.state.checkoutState;
  const folder = join(sources, 'checkouts', found.subpath);
  libraries.push({
    name,
    licence,
    url: `${found.packageRef.location}/tree/${revision}`,
    texts: files.map((path) => text(readFileSync(join(folder, path), 'utf8'))),
  });
}
libraries.push({
  name: 'Anime4K',
  licence: 'MIT',
  url: 'https://github.com/bloc97/Anime4K',
  texts: [text(readFileSync(join(root, 'licences/Anime4K.txt'), 'utf8'))],
});

const crateList = join(root, 'build/crates.json');
if (!existsSync(crateList)) {
  const { status } = spawnSync(
    'cargo',
    [
      'about',
      'generate',
      '--config=about.toml',
      '--format=json',
      '-o',
      crateList,
    ],
    { cwd: join(root, 'natives'), stdio: 'inherit' }
  );
  if (status !== 0) throw new Error('cargo-about failed');
}
const crates = new Map();
for (const licence of JSON.parse(readFileSync(crateList, 'utf8')).licenses) {
  const id = text(licence.text);
  for (const { crate } of licence.used_by) {
    const { name, version, license, repository } = crate;
    const key = `${name} ${version}`;
    if (!crates.has(key))
      crates.set(key, {
        name,
        version,
        licence: license,
        url: repository,
        texts: [],
      });
    crates.get(key).texts.push(id);
  }
}
libraries.push(...crates.values());

writeFileSync(file, JSON.stringify({ texts, libraries }));
