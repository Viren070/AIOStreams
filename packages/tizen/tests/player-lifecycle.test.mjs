import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Use the actual shell engine, substituting only its unrelated dependencies
// (no renderer or native decoder is present in Node).
const playerUrl = new URL('../../web/src/lib/hosts/shell/player.ts', import.meta.url);
const keysUrl = new URL('../../web/src/features/player/keys.ts', import.meta.url);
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
// Use the actual registered remote handlers. Dependencies for unrelated keys
// are inert; only useEffect, onAction and the controller callback are exercised.
const keyModules = {
  '@lingui/core/macro': modules['@lingui/core/macro'],
  react: 'export default {useRef: (current) => ({current}), useEffect: (f) => {const stop=f(); if(stop) globalThis.__tizenKeyCleanup.push(stop);}};',
  '@/lib/device': 'export const tvLayout = () => true;',
  '@/lib/playback/chapters': 'export const CHAPTER_SNAP_MS=0, chapterAt=()=>0, chapterSeekMs=()=>0;',
  '@/lib/hosts': modules['..'],
  '@/lib/input': 'export const focusOn=()=>{}, keyboardFocus=()=>null, movesFocus=()=>false, onAction=(id,fn)=>{globalThis.__tizenKeys.set(id,fn); return ()=>globalThis.__tizenKeys.delete(id);};',
  '@/hooks/use-latest': 'export const useLatest=(current)=>({current});',
  '@/lib/playback/controller': 'export const toggleStats=()=>{};',
  '@/lib/playback/player-choice': 'export const canUpscale=()=>false;',
  '@/lib/playback/upscaling': 'export const pickUpscaling=()=>{}, upscalingOn=()=>false;',
  '@/lib/settings': modules['@/lib/settings'],
  '@/lib/subtitles/delay': 'export const delayNotice=()=>"", SUBTITLE_DELAY_STEP_MS=100;',
  '@/lib/i18n': 'export const formatLocale=()=>"en";',
  '@/lib/subtitles/style': 'export const stepSubtitleHeight=()=>0, stepSubtitleSize=()=>0, subtitleSizeLabel=()=>"";',
};
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    const imports = context.parentURL === playerUrl.href ? modules
      : context.parentURL === keysUrl.href ? keyModules : null;
    if (imports && Object.hasOwn(imports, specifier)) {
      return {
        url: 'data:text/javascript,' + encodeURIComponent(imports[specifier]),
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});
const { appEngine } = await import(playerUrl.href);
const { usePlayerKeys } = await import(keysUrl.href);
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

test('queued Play is cancellable through the actual shell and remote handlers', () => {
  // In the native runner this fixture is replaced by messages emitted by the
  // production TvPlayer. Keep a protocol fixture for the ordinary Node suite.
  const trace = process.env.TIZEN_PLAY_TRACE ? JSON.parse(process.env.TIZEN_PLAY_TRACE) : {
    ready: [{ type: 'player-event', name: 'loaded' }, { type: 'player-event', name: 'ready-paused' }],
    queued: [{ type: 'player-state', paused: true, seeking: true }, { type: 'player-state', paused: false, seeking: true }, { type: 'player-state', paused: false, seeking: true }],
    cancelled: [{ type: 'player-state', paused: true, seeking: true }],
    settled: [{ type: 'player-state', paused: true, seeking: false }, { type: 'player-event', name: 'ready-paused' }],
  };
  for (const cancel of ['player.pause', 'player.playPause']) {
    const { engine, commands, events, receive } = shellPlayer();
    const state = { paused: true, waiting: false, started: false, loaded: false };
    let consumed = 0;
    const deliver = (messages) => {
      for (const m of messages) {
        if (m.type === 'player-state' || m.type === 'player-event') receive(m);
        for (const event of events.slice(consumed)) {
          if (event.type === 'state') Object.assign(state, event.state);
          if (event.type === 'loaded') state.loaded = true;
        }
        consumed = events.length;
      }
    };
    globalThis.__tizenKeys = new Map();
    globalThis.__tizenKeyCleanup = [];
    globalThis.document = { addEventListener() {}, removeEventListener() {} };
    try {
      deliver(trace.ready);
      assert.equal(state.started, true);
      assert.equal(state.paused, true);
      usePlayerKeys({
        player: { state }, root: { current: null }, ready: state.started,
        visible: () => false, endScrub: () => false,
        // Same controller wiring as use-player.ts; the engine is not mocked.
        togglePlay: () => engine.setPaused(!state.paused),
      });
      globalThis.__tizenKeys.get('player.play')('MediaPlay', false);
      assert.deepEqual(commands.at(-1), { type: 'player-set', paused: false });
      deliver(trace.queued);
      assert.equal(state.waiting, true);
      assert.equal(state.paused, false);
      globalThis.__tizenKeys.get(cancel)('MediaPause', false);
      assert.deepEqual(commands, [{ type: 'player-set', paused: false }, { type: 'player-set', paused: true }]);
      deliver(trace.cancelled);
      assert.equal(state.paused, true);
      assert.equal(state.waiting, true);
      deliver(trace.settled);
      assert.equal(state.paused, true);
      assert.equal(state.waiting, false);
    } finally {
      for (const stop of globalThis.__tizenKeyCleanup) stop();
      engine.close();
      delete globalThis.__tizenLifecycleBridge;
      delete globalThis.__tizenKeys;
      delete globalThis.__tizenKeyCleanup;
      delete globalThis.document;
    }
  }
});

// Source-level checks of the native half when the Tizen SDK is unavailable.
// They complement, not replace, a device test of asynchronous preparation.
test('native load and foreground return announce the prepared pause without starting', () => {
  assert.match(native, /if \(firstStartPending\)\s*\{\s*Report\(\);\s*NotifyPreparedPause\(\);\s*\}\s*else\s*\{\s*Event\("restart"\);/);
  const foreground = native.slice(native.indexOf('public void SetForeground'), native.indexOf('void PauseForBackground'));
  assert.match(foreground, /if \(lifecyclePauseRequested \|\| backgroundPausePending\) PauseForBackground\(\);[\s\S]*?if \(loaded\)[\s\S]*?NotifyPreparedPause\(\)/);
  assert.doesNotMatch(foreground, /\.Start\(/);
  assert.match(native, /if \(loaded && firstStartPending && paused && !playAfterSeek && !inBackground && !backgroundPausePending\)\s*Event\("ready-paused"\);/);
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
