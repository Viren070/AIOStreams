import assert from 'node:assert/strict';
import test from 'node:test';
import {
  arrangeControls,
  bottomControls,
  controlShown,
  formatPlayerControls,
  middleControlOrder,
  moveControl,
  parsePlayerControls,
  sameOrder,
  showControl,
  TOP_CONTROLS,
  type PlayerControl,
  type PlayerMode,
} from '../src/lib/player-controls.ts';

test('default preferences reproduce the existing player order for each mode', () => {
  for (const mode of ['vod', 'live'] as const) {
    const value = parsePlayerControls('', mode);
    assert.deepEqual(value.top, [...TOP_CONTROLS]);
    assert.deepEqual(value.bottom, [...bottomControls(mode)]);
    assert.deepEqual(value.hidden, []);
    assert.equal(formatPlayerControls(value, mode), '');
  }
  assert.deepEqual(bottomControls('vod').slice(0, 9), [
    'play',
    'back',
    'forward',
    'previous',
    'next',
    'mute',
    'playlist',
    'episodes',
    'chapters',
  ]);
  assert.deepEqual(bottomControls('live').slice(0, 6), [
    'play',
    'previous',
    'next',
    'mute',
    'playlist',
    'channels',
  ]);
});

test('VOD and Live have separate controls and independent preferences', () => {
  const vod = parsePlayerControls('', 'vod');
  const live = parsePlayerControls('', 'live');
  const changed = showControl(vod, 'versions', false);
  assert.equal(controlShown(changed, 'versions'), false);
  assert.equal(controlShown(live, 'versions'), true);
  assert.equal(controlShown(vod, 'versions'), true);
  assert.ok(vod.bottom.includes('episodes'));
  assert.ok(!live.bottom.includes('episodes'));
  assert.ok(live.bottom.includes('channels'));
  assert.ok(!vod.bottom.includes('channels'));
});

test('invalid, primitive and malformed stored values fall back to defaults', () => {
  for (const mode of ['vod', 'live'] as const)
    for (const raw of [
      '{',
      'null',
      'true',
      '[]',
      '1',
      '"hello"',
      '{"top":0,"bottom":{},"hidden":false}',
    ])
      assert.deepEqual(
        parsePlayerControls(raw, mode),
        parsePlayerControls('', mode)
      );
});

test('unknown, duplicate, cross-region and cross-mode IDs are normalised', () => {
  const value = parsePlayerControls(
    JSON.stringify({
      top: ['lock', 'lock', 'speed', null],
      bottom: ['audio', 'audio', 'lock', 'channels', 4, 'fly'],
      hidden: [
        'play',
        'exit',
        'go-live',
        'speed',
        'speed',
        'channels',
        'from-start',
        null,
      ],
    }),
    'vod'
  );
  assert.deepEqual(value.top, ['lock', 'mini-player']);
  assert.equal(value.bottom[0], 'audio');
  assert.equal(value.bottom.length, bottomControls('vod').length);
  assert.deepEqual(value.hidden, ['speed']);
});

test('new and missing controls are appended, visible and round-trip safely', () => {
  const value = parsePlayerControls(
    '{"top":["lock"],"bottom":["audio","play"],"hidden":["party"]}',
    'live'
  );
  assert.deepEqual(value.bottom.slice(0, 2), ['audio', 'play']);
  assert.equal(controlShown(value, 'quality'), true);
  assert.equal(controlShown(value, 'party'), false);
  assert.equal(controlShown(value, 'from-start'), true);
  assert.deepEqual(
    parsePlayerControls(formatPlayerControls(value, 'live'), 'live'),
    value
  );
});

test('Play cannot be hidden, including through malformed persisted values', () => {
  for (const mode of ['vod', 'live'] as const) {
    const value = parsePlayerControls('{"hidden":["play"]}', mode);
    assert.equal(controlShown(value, 'play'), true);
    assert.equal(showControl(value, 'play', false), value);
    assert.equal(formatPlayerControls(value, mode), '');
    const forged = { ...value, hidden: ['play'] as PlayerControl[] };
    assert.equal(controlShown(forged, 'play'), true);
  }
});

test('moves stop at either end and retain hidden selections', () => {
  const defaultValue = parsePlayerControls('', 'vod');
  const value = showControl(defaultValue, 'back', false);
  assert.equal(moveControl(value, 'bottom', 0, -1), value);
  assert.equal(moveControl(value, 'bottom', value.bottom.length - 1, 1), value);
  assert.equal(moveControl(value, 'bottom', -1, 1), value);
  const next = moveControl(value, 'bottom', 1, -1);
  assert.deepEqual(next.bottom.slice(0, 2), ['back', 'play']);
  assert.deepEqual(next.hidden, ['back']);
  assert.equal(defaultValue.bottom[0], 'play');
  assert.deepEqual(moveControl(value, 'top', 1, -1).top, [
    'lock',
    'mini-player',
  ]);
});

test('reordering is across transport, volume and option buttons', () => {
  const value = parsePlayerControls(
    '{"bottom":["audio","mute","play","versions"],"hidden":["versions"]}',
    'vod'
  );
  const items = ['play', 'versions', 'mute', 'audio', 'next'].map((id) => ({
    id: id as PlayerControl,
  }));
  assert.deepEqual(
    arrangeControls(items, value.bottom, value).map(({ id }) => id),
    ['audio', 'mute', 'play', 'next']
  );
  assert.equal(items[0].id, 'play');
});

test('controls not currently available are not injected and their preference is retained', () => {
  const value = parsePlayerControls(
    '{"bottom":["chapters","audio","play"],"hidden":["speed"]}',
    'vod'
  );
  const items = [{ id: 'play' as const }, { id: 'audio' as const }];
  assert.deepEqual(
    arrangeControls(items, value.bottom, value).map((x) => x.id),
    ['audio', 'play']
  );
  assert.equal(value.bottom[0], 'chapters');
  assert.deepEqual(
    arrangeControls([...items, { id: 'chapters' }], value.bottom, value).map(
      (x) => x.id
    ),
    ['chapters', 'audio', 'play']
  );
});

test('unexpected but available controls survive a mode-specific layout', () => {
  const value = parsePlayerControls('{"bottom":["audio","play"]}', 'live');
  assert.deepEqual(
    arrangeControls(
      [{ id: 'chapters' }, { id: 'play' }, { id: 'audio' }],
      value.bottom,
      value
    ).map((x) => x.id),
    ['audio', 'play', 'chapters']
  );
});

test('native centre transport order is maintained until its relative order changes', () => {
  for (const mode of ['vod', 'live'] as PlayerMode[]) {
    const value = parsePlayerControls('', mode);
    assert.deepEqual(middleControlOrder(value, mode), [
      'previous',
      'back',
      'play',
      'forward',
      'next',
    ]);
    const optionsOnly = parsePlayerControls(
      '{"bottom":["audio","play"]}',
      mode
    );
    assert.deepEqual(
      middleControlOrder(optionsOnly, mode),
      middleControlOrder(value, mode)
    );
    const transport = parsePlayerControls('{"bottom":["next","play"]}', mode);
    assert.equal(middleControlOrder(transport, mode)[0], 'next');
    assert.equal(middleControlOrder(transport, mode)[1], 'play');
  }
});

test('hiding every optional control leaves Play and protected actions unaffected', () => {
  for (const mode of ['vod', 'live'] as const) {
    const defaults = parsePlayerControls('', mode);
    const value = [
      ...defaults.top,
      ...defaults.bottom,
      'from-start' as const,
    ].reduce((prefs, id) => showControl(prefs, id, false), defaults);
    const normal = parsePlayerControls(formatPlayerControls(value, mode), mode);
    assert.deepEqual(
      normal.bottom.filter((id) => controlShown(normal, id)),
      ['play']
    );
    assert.equal(normal.top.filter((id) => controlShown(normal, id)).length, 0);
    assert.ok(sameOrder(normal.bottom, defaults.bottom));
    assert.deepEqual(parsePlayerControls('', mode), defaults);
  }
});
