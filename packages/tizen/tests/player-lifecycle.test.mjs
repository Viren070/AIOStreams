import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Use the actual shell engine, substituting only its unrelated dependencies
// (no renderer or native decoder is present in Node).
const playerUrl = new URL('../../web/src/lib/hosts/shell/player.ts', import.meta.url);
const native = readFileSync(new URL('../src/TvPlayer.cs', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.cs', import.meta.url), 'utf8');
const crashes = readFileSync(new URL('../src/Crashes.cs', import.meta.url), 'utf8');
const log = readFileSync(new URL('../src/Log.cs', import.meta.url), 'utf8');

const modules = {
  '@lingui/core/macro': 'export const t = (s) => String(s);',
  '@/lib/format': 'export const fullTitle = () => "";',
  '@/lib/subtitles/files': 'export const base64 = () => "", checkSubtitleFile = () => {}, readSubtitleFile = () => {};',
  '@/lib/settings': 'export const settings = {};',
  '@/lib/jellyfin/user-config': 'export const subtitleLanguages = () => [];',
  '@/lib/subtitles/style': 'export const MPV_OUTLINE = {}, MPV_SHADOW = {}, mpvColor = () => "", shownFont = () => "", subtitleScale = () => 1;',
  '@/lib/playback/chapters': 'export const parseChapters = () => [];',
  '@/lib/playback/upscaling': 'export const upscalingOn = () => false;',
  '@/lib/playback/controller': 'export const ownTrackLabel = () => "";',
  '@/lib/playback/engine': 'export const liveHeaders = (h) => h;',
  '@/lib/playback/track-picks': 'export const audioCodes = () => [];',
  '..': 'export const currentHost = () => ({});',
  './bridge': 'export const appBridge = () => globalThis.__tizenLifecycleBridge, appPlayer = () => ({ features: [] }), ask = () => {};',
  './player-stats': 'export const sentStats = () => ({});',
  './sound': 'export const passthroughFormats = () => ({});',
};
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL === playerUrl.href && Object.hasOwn(modules, specifier)) {
      return {
        url: 'data:text/javascript,' + encodeURIComponent(modules[specifier]),
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});
const { appEngine } = await import(playerUrl.href);
hooks.deregister();

function shellPlayer() {
  const commands = [];
  const events = [];
  let receive;
  globalThis.__tizenLifecycleBridge = {
    send: (message) => commands.push(message),
    subscribe: (listener) => {
      receive = listener;
      return () => { receive = undefined; };
    },
  };
  const engine = appEngine((event) => events.push(event), {});
  engine.load({ url: 'https://example.invalid/video', item: {}, source: {}, subtitles: [] });
  commands.length = 0;
  events.length = 0;
  return { engine, commands, events, receive: (message) => receive(message) };
}

test('prepared-paused Tizen player enables Play without issuing a start', () => {
  const { engine, commands, events, receive } = shellPlayer();
  try {
    receive({ type: 'player-event', name: 'loaded' });
    receive({ type: 'player-event', name: 'ready-paused' });
    assert.deepEqual(events, [
      { type: 'loaded' },
      { type: 'state', state: { started: true, waiting: false, paused: true } },
    ]);
    assert.deepEqual(commands, []);
    // This is the command the enabled Play action sends.
    engine.setPaused(false);
    assert.deepEqual(commands, [{ type: 'player-set', paused: false }]);
    receive({ type: 'player-event', name: 'restart' });
    assert.deepEqual(events.at(-1), { type: 'state', state: { started: true, waiting: false } });
  } finally {
    engine.close();
    delete globalThis.__tizenLifecycleBridge;
  }
});

test('ready-paused preserves pending seek and buffering until native state clears them', () => {
  const { engine, commands, events, receive } = shellPlayer();
  try {
    receive({ type: 'player-state', seeking: true, buffering: false });
    receive({ type: 'player-event', name: 'ready-paused' });
    assert.deepEqual(events.at(-1), {
      type: 'state', state: { started: true, waiting: true, paused: true },
    });
    receive({ type: 'player-state', seeking: false, buffering: true });
    receive({ type: 'player-event', name: 'ready-paused' });
    assert.equal(events.at(-1).state.waiting, true);
    receive({ type: 'player-state', seeking: false, buffering: false });
    assert.equal(events.at(-1).state.waiting, false);
    assert.deepEqual(commands, []);
  } finally {
    engine.close();
    delete globalThis.__tizenLifecycleBridge;
  }
});

test('ordinary first-frame events retain their existing contract', () => {
  const { engine, commands, events, receive } = shellPlayer();
  try {
    receive({ type: 'player-event', name: 'loaded' });
    receive({ type: 'player-event', name: 'restart' });
    assert.deepEqual(events, [
      { type: 'loaded' },
      { type: 'state', state: { started: true, waiting: false } },
    ]);
    assert.deepEqual(commands, []);
  } finally {
    engine.close();
    delete globalThis.__tizenLifecycleBridge;
  }
});

// Source-level checks of the native half when the Tizen SDK is unavailable.
// They complement, not replace, a device test of asynchronous preparation.
test('native load and foreground return announce the prepared pause without starting', () => {
  assert.match(native, /if \(firstStartPending\)\s*\{\s*Report\(\);\s*NotifyPreparedPause\(\);\s*\}\s*else\s*\{\s*Event\("restart"\);/);
  const foreground = native.slice(native.indexOf('public void SetForeground'), native.indexOf('void PauseForBackground'));
  assert.match(foreground, /StopPauseRetry\(\);\s*if \(lifecyclePauseRequested \|\| backgroundPausePending\) PauseForBackground\(\);[\s\S]*?if \(loaded\)[\s\S]*?NotifyPreparedPause\(\)/);
  assert.doesNotMatch(foreground, /\.Start\(/);
  assert.match(native, /if \(loaded && firstStartPending && paused && !inBackground && !backgroundPausePending\)\s*Event\("ready-paused"\);/);
  assert.match(native, /if \(!paused && !inBackground\)\s*\{\s*next\.Start\(\)/);
});

test('diagnostic marker cannot prevent pause or base lifecycle completion', () => {
  const pause = app.slice(app.indexOf('protected override void OnPause'), app.indexOf('protected override void On', app.indexOf('protected override void OnPause') + 1));
  assert.match(pause, /try\s*\{[\s\S]*?player\?\.SetForeground\(false\)[\s\S]*?Crashes\.InFront\(false\)[\s\S]*?finally\s*\{ base\.OnPause\(\); \}/);
  const marker = crashes.slice(crashes.indexOf('public static void InFront'), crashes.indexOf('public static Dictionary'));
  assert.match(marker, /catch \(IOException/);
  assert.match(marker, /catch \(UnauthorizedAccessException/);
  assert.match(log, /catch \(UnauthorizedAccessException\)/);
});
