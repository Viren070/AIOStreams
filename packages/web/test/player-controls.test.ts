import assert from 'node:assert/strict';
import test from 'node:test';
import {
  arrangeBottomControls,
  BAR_DIVIDER,
  bottomGroups,
  controlAvailableOnDevice,
  defaultBottomOrder,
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
  type PlayerControlDevice,
} from '../src/lib/player-controls.ts';

test('default preferences reproduce the existing player order for each mode', () => {
  for (const mode of ['vod', 'live'] as const) {
    const value = parsePlayerControls('', mode);
    assert.deepEqual(value.top, [...TOP_CONTROLS]);
    assert.deepEqual(value.bottom, defaultBottomOrder(mode));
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
  assert.equal(bottomGroups(value).end[0], 'audio');
  assert.equal(value.bottom.length, bottomControls('vod').length + 1);
  assert.deepEqual(value.hidden, ['speed']);
});

test('new and missing controls are appended, visible and round-trip safely', () => {
  const value = parsePlayerControls(
    '{"top":["lock"],"bottom":["audio","play"],"hidden":["party"]}',
    'live'
  );
  assert.equal(bottomGroups(value).start[0], 'play');
  assert.equal(bottomGroups(value).end[0], 'audio');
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
  assert.equal(moveControl(value, 'bottom', 'play', -1), value);
  assert.equal(moveControl(value, 'bottom', 'fullscreen', 1), value);
  assert.equal(moveControl(value, 'bottom', 'lock', 1), value);
  const next = moveControl(value, 'bottom', 'back', -1);
  assert.deepEqual(next.bottom.slice(0, 2), ['back', 'play']);
  assert.deepEqual(next.hidden, ['back']);
  assert.equal(defaultValue.bottom[0], 'play');
  assert.deepEqual(moveControl(value, 'top', 'lock', -1).top, [
    'lock',
    'mini-player',
  ]);
});

test('reordering is across transport, volume and option buttons', () => {
  const value = parsePlayerControls(
    '{"bottom":["audio","mute","play","versions","divider"],"hidden":["versions"]}',
    'vod'
  );
  const items = ['play', 'versions', 'mute', 'audio', 'next'].map((id) => ({
    id: id as PlayerControl,
  }));
  assert.deepEqual(
    [
      ...arrangeBottomControls(items, value).start,
      ...arrangeBottomControls(items, value).end,
    ].map(({ id }) => id),
    ['audio', 'mute', 'play', 'next']
  );
  assert.equal(items[0].id, 'play');
});

test('controls not currently available are not injected and their preference is retained', () => {
  const value = parsePlayerControls(
    '{"bottom":["chapters","audio","play","divider"],"hidden":["speed"]}',
    'vod'
  );
  const items = [{ id: 'play' as const }, { id: 'audio' as const }];
  assert.deepEqual(
    arrangeBottomControls(items, value).start.map((x) => x.id),
    ['audio', 'play']
  );
  assert.equal(value.bottom[0], 'chapters');
  assert.deepEqual(
    arrangeBottomControls([...items, { id: 'chapters' }], value).start.map(
      (x) => x.id
    ),
    ['chapters', 'audio', 'play']
  );
});

test('unexpected but available controls survive a mode-specific layout', () => {
  const value = parsePlayerControls(
    '{"bottom":["audio","play","divider"]}',
    'live'
  );
  assert.deepEqual(
    arrangeBottomControls(
      [{ id: 'chapters' }, { id: 'play' }, { id: 'audio' }],
      value
    ).end.map((x) => x.id),
    ['chapters']
  );
});

test('native centre transport order is maintained until its relative order changes', () => {
  for (const mode of ['vod', 'live'] as PlayerMode[]) {
    const value = parsePlayerControls('', mode);
    assert.deepEqual(
      middleControlOrder(value, mode),
      mode === 'vod'
        ? ['previous', 'back', 'play', 'forward', 'next']
        : ['previous', 'play', 'next']
    );
    const optionsOnly = parsePlayerControls(
      '{"bottom":["audio","play","divider"]}',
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
    ].reduce(
      (prefs, id) =>
        id === BAR_DIVIDER ? prefs : showControl(prefs, id, false),
      defaults
    );
    const normal = parsePlayerControls(formatPlayerControls(value, mode), mode);
    assert.deepEqual(
      normal.bottom.filter(
        (id) => id !== BAR_DIVIDER && controlShown(normal, id)
      ),
      ['play']
    );
    assert.equal(normal.top.filter((id) => controlShown(normal, id)).length, 0);
    assert.ok(sameOrder(normal.bottom, defaults.bottom));
    assert.deepEqual(parsePlayerControls('', mode), defaults);
  }
});

test('native sides are restored on migration without discarding visibility or relative ordering', () => {
  const value = parsePlayerControls(
    '{"bottom":["subtitles","next","play","audio"],"hidden":["speed"]}',
    'vod'
  );
  const { start, end } = bottomGroups(value);
  assert.deepEqual(start.slice(0, 2), ['next', 'play']);
  assert.deepEqual(end.slice(0, 2), ['subtitles', 'audio']);
  assert.deepEqual(value.hidden, ['speed']);
  assert.deepEqual(
    parsePlayerControls(formatPlayerControls(value, 'vod'), 'vod'),
    value
  );
});

const tv: PlayerControlDevice = {
  tv: true,
  touch: true,
  pointer: true,
  miniPlayer: true,
  pictureInPicture: true,
  fullscreen: true,
  speed: true,
  fit: true,
  statistics: true,
};

test('TV settings exclude all controls that the TV player never renders', () => {
  for (const id of [
    'lock',
    'mini-player',
    'fullscreen',
    'picture-in-picture',
    'mute',
    'back',
    'forward',
  ] as const) {
    assert.equal(controlAvailableOnDevice(id, tv), false, id);
  }
  for (const id of [
    'play',
    'previous',
    'next',
    'versions',
    'audio',
    'subtitles',
    'speed',
    'quality',
    'fit',
    'party',
    'statistics',
    'channels',
    'episodes',
    'chapters',
    'playlist',
    'from-start',
  ] as const) {
    assert.equal(controlAvailableOnDevice(id, tv), true, id);
  }
});

test('phone and desktop options reflect touch, browser and shell capabilities', () => {
  const phone = {
    ...tv,
    tv: false,
    pointer: false,
    pictureInPicture: false,
    fullscreen: false,
  };
  const desktop = {
    ...phone,
    touch: false,
    pointer: true,
    fullscreen: true,
    pictureInPicture: true,
  };
  for (const id of ['lock', 'mini-player'] as const)
    assert.equal(controlAvailableOnDevice(id, phone), true);
  for (const id of [
    'mute',
    'back',
    'forward',
    'fullscreen',
    'picture-in-picture',
  ] as const)
    assert.equal(controlAvailableOnDevice(id, phone), false);
  assert.equal(controlAvailableOnDevice('lock', desktop), false);
  for (const id of [
    'mute',
    'back',
    'forward',
    'fullscreen',
    'picture-in-picture',
    'mini-player',
  ] as const)
    assert.equal(controlAvailableOnDevice(id, desktop), true);
  assert.equal(
    controlAvailableOnDevice('mini-player', { ...desktop, miniPlayer: false }),
    false
  );
});

test('crossing the divider preserves every other button on its original side', () => {
  for (const mode of ['vod', 'live'] as const) {
    const value = parsePlayerControls('', mode);
    const original = bottomGroups(value);
    const visible = value.bottom.filter(
      (id) => id === BAR_DIVIDER || controlAvailableOnDevice(id, tv)
    );
    const firstRight = original.end[0];
    const moved = moveControl(value, 'bottom', firstRight, -1, visible);
    assert.deepEqual(bottomGroups(moved).start, [
      ...original.start,
      firstRight,
    ]);
    assert.deepEqual(bottomGroups(moved).end, original.end.slice(1));
    const movedVisible = moved.bottom.filter(
      (id) => id === BAR_DIVIDER || controlAvailableOnDevice(id, tv)
    );
    const back = moveControl(moved, 'bottom', firstRight, 1, movedVisible);
    assert.deepEqual(back, value);
    const lastLeft = visible[visible.indexOf(BAR_DIVIDER) - 1];
    if (lastLeft === BAR_DIVIDER) throw Error('expected button');
    const other = moveControl(value, 'bottom', lastLeft, 1, visible);
    assert.deepEqual(
      bottomGroups(other).start,
      original.start.filter((id) => id !== lastLeft)
    );
    assert.deepEqual(bottomGroups(other).end, [lastLeft, ...original.end]);
    const both = parsePlayerControls(formatPlayerControls(other, mode), mode);
    assert.deepEqual(both, other);
  }
});

test('reordering within one side skips unavailable controls and never moves the divider', () => {
  const value = parsePlayerControls('', 'vod');
  const visible = value.bottom.filter(
    (id) => id === BAR_DIVIDER || controlAvailableOnDevice(id, tv)
  );
  const moved = moveControl(value, 'bottom', 'previous', -1, visible);
  assert.deepEqual(bottomGroups(moved).start, [
    'previous',
    'back',
    'forward',
    'play',
    'next',
    'mute',
  ]);
  assert.deepEqual(bottomGroups(moved).end, bottomGroups(value).end);
});

test('hidden and absent controls do not affect runtime placement, including an empty side', () => {
  const value = parsePlayerControls('', 'vod');
  const items = ['play', 'audio', 'subtitles', 'versions'].map((id) => ({
    id: id as PlayerControl,
  }));
  const shifted = {
    ...value,
    bottom: [
      ...bottomGroups(value).start,
      'subtitles' as const,
      BAR_DIVIDER,
      ...bottomGroups(value).end.filter((id) => id !== 'subtitles'),
    ],
  };
  const rendered = arrangeBottomControls(
    items,
    showControl(shifted, 'versions', false)
  );
  assert.deepEqual(
    rendered.start.map(({ id }) => id),
    ['play', 'subtitles']
  );
  assert.deepEqual(
    rendered.end.map(({ id }) => id),
    ['audio']
  );
  const allRight = {
    ...value,
    bottom: [BAR_DIVIDER, ...bottomControls('vod')],
  };
  const restored = parsePlayerControls(
    formatPlayerControls(allRight, 'vod'),
    'vod'
  );
  assert.deepEqual(bottomGroups(restored).start, []);
  assert.deepEqual(arrangeBottomControls(items, restored).start, []);
  assert.deepEqual(
    arrangeBottomControls(items, restored).end.map(({ id }) => id),
    ['play', 'versions', 'audio', 'subtitles']
  );
});

test('malformed explicit separators are deduplicated and new controls use native sides', () => {
  const value = parsePlayerControls(
    '{"bottom":["subtitles","divider","play","divider","channels","unknown"],"hidden":["divider","play"]}',
    'vod'
  );
  assert.equal(value.bottom.filter((id) => id === BAR_DIVIDER).length, 1);
  assert.equal(bottomGroups(value).start[0], 'subtitles');
  assert.ok(bottomGroups(value).start.includes('mute'));
  assert.equal(bottomGroups(value).end[0], 'play');
  assert.ok(bottomGroups(value).end.includes('audio'));
  assert.deepEqual(value.hidden, []);
});

test('engine-specific features are only listed on a device with support', () => {
  const samsung = { ...tv, speed: false, fit: false, statistics: false };
  for (const id of ['speed', 'fit', 'statistics'] as const) {
    assert.equal(controlAvailableOnDevice(id, samsung), false);
    assert.equal(controlAvailableOnDevice(id, tv), true);
  }
  assert.equal(controlAvailableOnDevice('audio', samsung), true);
});

test('every supported button can independently cross the divider in either direction', () => {
  for (const mode of ['vod', 'live'] as const) {
    for (const device of [
      tv,
      { ...tv, tv: false, touch: true, pointer: true },
    ]) {
      let value = parsePlayerControls('', mode);
      const visible = () =>
        value.bottom.filter(
          (id) => id === BAR_DIVIDER || controlAvailableOnDevice(id, device)
        );
      for (const by of [-1, 1] as const) {
        while (true) {
          const order = visible();
          const id = order[order.indexOf(BAR_DIVIDER) - by];
          if (!id || id === BAR_DIVIDER) break;
          const before = bottomGroups(value);
          value = moveControl(value, 'bottom', id, by, order);
          const after = bottomGroups(value);
          assert.deepEqual(
            after.start.filter((item) => item !== id),
            before.start.filter((item) => item !== id)
          );
          assert.deepEqual(
            after.end.filter((item) => item !== id),
            before.end.filter((item) => item !== id)
          );
          assert.equal(
            (by === -1 ? after.start : after.end).includes(id),
            true
          );
          assert.deepEqual(
            parsePlayerControls(formatPlayerControls(value, mode), mode),
            value
          );
        }
      }
      assert.equal(visible()[0], BAR_DIVIDER);
    }
    const allStart = parsePlayerControls(
      JSON.stringify({ bottom: [...bottomControls(mode), BAR_DIVIDER] }),
      mode
    );
    assert.deepEqual(bottomGroups(allStart).end, []);
    const items = bottomControls(mode).map((id) => ({ id }));
    assert.deepEqual(arrangeBottomControls(items, allStart), {
      start: items,
      end: [],
    });
  }
});
