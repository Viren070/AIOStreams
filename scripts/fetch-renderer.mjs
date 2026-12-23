import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

export async function fetchRenderer(root) {
  const pinFile = join(root, 'renderer.pin');
  if (!existsSync(pinFile)) return null;
  const pin = Object.fromEntries(
    readFileSync(pinFile, 'utf8')
      .split('\n')
      .filter((line) => line.includes('=') && !line.startsWith('#'))
      .map((line) => line.trim().split(/=(.*)/, 2))
  );
  const response = await fetch(pin.url);
  if (!response.ok) throw new Error(`${pin.url}: ${response.status}`);
  const archive = Buffer.from(await response.arrayBuffer());
  const sha256 = createHash('sha256').update(archive).digest('hex');
  if (sha256 !== pin.sha256)
    throw new Error(
      `${pin.url} hashes to ${sha256}, not the pinned ${pin.sha256}`
    );

  const dir = join(root, 'renderer-libs');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir);
  // From a pipe, Windows' tar silently skips a zip's first entries.
  const file = join(dir, 'archive');
  writeFileSync(file, archive);
  const { status, error } = spawnSync('tar', ['-xf', 'archive'], {
    cwd: dir,
    stdio: 'inherit',
  });
  if (error) throw error;
  if (status !== 0) throw new Error(`tar exited with ${status}`);
  rmSync(file);
  return dir;
}
