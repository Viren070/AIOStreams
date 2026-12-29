import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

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
  const result = spawnSync(process.env.DOTNET || 'dotnet', ['run', '--project', join(dir, 'NativeTests.csproj'), '-c', 'Release'], { stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
