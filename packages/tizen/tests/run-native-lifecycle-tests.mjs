import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Compile the actual production TvPlayer with deterministic native API doubles.
// Use a temporary project outside the Tizen SDK's default source glob.
const dir = mkdtempSync(join(tmpdir(), 'aio-native-lifecycle-'));
try {
  copyFileSync(new URL('../src/TvPlayer.cs', import.meta.url), join(dir, 'TvPlayer.cs'));
  copyFileSync(new URL('./native-lifecycle.cs.txt', import.meta.url), join(dir, 'NativeTests.cs'));
  writeFileSync(join(dir, 'NativeTests.csproj'), `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net8.0</TargetFramework>
    <Nullable>disable</Nullable>
  </PropertyGroup>
</Project>\n`);
  const result = spawnSync(process.env.DOTNET || 'dotnet', ['run', '--project', join(dir, 'NativeTests.csproj'), '-c', 'Release'], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  if (result.error) throw result.error;
  const lines = result.stdout.split(/\r?\n/);
  const traces = lines.filter((line) => line.startsWith('BRIDGE_TRACE '));
  process.stdout.write(lines.filter((line) => !line.startsWith('BRIDGE_TRACE ')).join('\n'));
  process.stderr.write(result.stderr);
  process.exitCode = result.status ?? 1;
  if (result.status === 0) {
    if (traces.length !== 1) throw new Error('Expected exactly one native bridge trace');
    const trace = JSON.stringify(JSON.parse(traces[0].slice('BRIDGE_TRACE '.length)));
    // Feed the real native messages through the actual shell and key handlers.
    const cross = spawnSync(process.execPath, ['--test', '--test-name-pattern=queued Play is cancellable', fileURLToPath(new URL('./player-lifecycle.test.mjs', import.meta.url))], {
      stdio: 'inherit', env: { ...process.env, TIZEN_PLAY_TRACE: trace },
    });
    if (cross.error) throw cross.error;
    process.exitCode = cross.status ?? 1;
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
