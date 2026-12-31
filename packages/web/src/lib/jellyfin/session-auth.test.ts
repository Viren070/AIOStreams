/* eslint-disable lingui/no-unlocalized-strings -- test strings are never shown in the web app */
import { describe, expect, it, vi } from 'vitest';
import type { JellyfinClient } from './client';
import { includesViewer, loadStoredViewer } from './session-auth';
import type { PickableUser, UserDto } from './types';

const viewer: UserDto = { Id: 'viewer' };
const profiles: PickableUser[] = [
  { user: viewer, avatar: null, needs: null },
  { user: { Id: 'other' }, avatar: null, needs: 'pin' },
];

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function setup() {
  const me = vi.fn<() => Promise<UserDto>>().mockResolvedValue(viewer);
  const users = vi
    .fn<() => Promise<PickableUser[]>>()
    .mockResolvedValue(profiles);
  const get = vi.fn((path: string) => {
    if (path === '/Users/Me') return me();
    if (path === '/AIOStreams/Users') return users();
    throw new Error(`Unexpected request: ${path}`);
  });
  return { client: { get: get as JellyfinClient['get'] }, me, users, get };
}

describe('stored viewer lookup for hosted launch', () => {
  it('confirms the viewer when a same-tab launch arrives during ordinary startup', async () => {
    const { client, me, get } = setup();
    const pending = deferred<UserDto>();
    me.mockReturnValue(pending.promise);
    let launch = false;
    const lookup = loadStoredViewer(client, viewer.Id!, {
      ask: false,
      launch: () => launch,
    });

    expect(get).toHaveBeenCalledExactlyOnceWith('/Users/Me');
    launch = true;
    pending.resolve({ Id: 'different-viewer' });
    await expect(lookup).resolves.toEqual({ kind: 'mismatch' });
  });

  it('requires the picker when a same-tab launch arrives during ordinary startup', async () => {
    const { client, me, users } = setup();
    const pending = deferred<UserDto>();
    me.mockReturnValue(pending.promise);
    const error = new Error('Picker temporarily unavailable');
    users.mockRejectedValue(error);
    let launch = false;
    const lookup = loadStoredViewer(client, viewer.Id!, {
      ask: true,
      launch: () => launch,
    });

    launch = true;
    pending.resolve(viewer);
    await expect(lookup).resolves.toEqual({ kind: 'error', error });
  });

  it('uses the ordinary picker fallback when the tab leaves the launch during verification', async () => {
    const { client, me, users } = setup();
    const pending = deferred<UserDto>();
    me.mockReturnValue(pending.promise);
    users.mockRejectedValue(new Error('Picker temporarily unavailable'));
    let launch = true;
    const lookup = loadStoredViewer(client, viewer.Id!, {
      ask: true,
      launch: () => launch,
    });

    launch = false;
    pending.resolve(viewer);
    await expect(lookup).resolves.toEqual({
      kind: 'confirmed',
      user: viewer,
      users: null,
      launchVerified: false,
    });
  });

  it('requires the picker response and returns both profiles on retry', async () => {
    const { client, users } = setup();
    const error = new Error('Picker temporarily unavailable');
    users.mockRejectedValueOnce(error);
    const lookup = () =>
      loadStoredViewer(client, viewer.Id!, { ask: true, launch: () => true });

    await expect(lookup()).resolves.toEqual({ kind: 'error', error });
    await expect(lookup()).resolves.toEqual({
      kind: 'confirmed',
      user: viewer,
      users: profiles,
      launchVerified: true,
    });
  });

  it('requires the authenticated viewer even when the picker responds', async () => {
    const { client, me } = setup();
    const error = new Error('Viewer temporarily unavailable');
    me.mockRejectedValueOnce(error);
    const lookup = () =>
      loadStoredViewer(client, viewer.Id!, { ask: true, launch: () => true });

    await expect(lookup()).resolves.toEqual({ kind: 'error', error });
    await expect(lookup()).resolves.toMatchObject({ kind: 'confirmed' });
  });

  it('preserves a picker authorization failure for hosted launch handling', async () => {
    const { client, users } = setup();
    const error = Object.assign(new Error('Unauthorized'), { status: 401 });
    users.mockRejectedValue(error);

    await expect(
      loadStoredViewer(client, viewer.Id!, { ask: true, launch: () => true })
    ).resolves.toEqual({ kind: 'error', error });
  });

  it('reports a different viewer even when the picker is unavailable', async () => {
    const { client, me, users } = setup();
    me.mockResolvedValue({ Id: 'other' });
    users.mockRejectedValue(new Error('Picker temporarily unavailable'));

    await expect(
      loadStoredViewer(client, viewer.Id!, { ask: true, launch: () => true })
    ).resolves.toEqual({ kind: 'mismatch' });
  });

  it('distinguishes a picker response that omits the viewer from a failed request', async () => {
    const { client, users } = setup();
    users.mockResolvedValue(profiles.slice(1));

    await expect(
      loadStoredViewer(client, viewer.Id!, { ask: true, launch: () => true })
    ).resolves.toEqual({ kind: 'unavailable' });
  });

  it('accepts a confirmed viewer without a picker when one is unnecessary', async () => {
    const { client, get } = setup();

    await expect(
      loadStoredViewer(client, viewer.Id!, { ask: false, launch: () => true })
    ).resolves.toEqual({
      kind: 'confirmed',
      user: viewer,
      users: null,
      launchVerified: true,
    });
    expect(get.mock.calls).toEqual([['/Users/Me']]);
  });

  it('allows ordinary navigation when a legacy server has no picker', async () => {
    const { client, users } = setup();
    users.mockRejectedValue(new Error('Picker endpoint unavailable'));

    await expect(
      loadStoredViewer(client, viewer.Id!, { ask: true, launch: () => false })
    ).resolves.toEqual({
      kind: 'confirmed',
      user: viewer,
      users: null,
      launchVerified: false,
    });
  });
});

describe('viewer membership in the picker', () => {
  it('requires a list that includes the authenticated user', () => {
    expect(includesViewer([], viewer.Id!)).toBe(false);
    expect(includesViewer(profiles.slice(1), viewer.Id!)).toBe(false);
    expect(includesViewer(profiles, viewer.Id!)).toBe(true);
  });
});
