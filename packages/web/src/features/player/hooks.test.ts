/* eslint-disable lingui/no-unlocalized-strings */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlayerController } from '@/lib/playback/controller';
import { createLive } from '@/lib/live-value';

vi.mock('react', () => ({
  default: {
    useRef: (value: unknown) => ({ current: value }),
    useState: (value: unknown) => [value, vi.fn()],
    useEffect: vi.fn(),
    useCallback: (callback: unknown) => callback,
  },
}));
vi.mock('@/hooks/use-latest', () => ({
  useLatest: (value: unknown) => ({ current: value }),
}));

import { useBurstSeek } from './hooks';

afterEach(() => vi.useRealTimers());

function playerFor(
  seek: PlayerController['seek'],
  positionMs: number,
  state: { waiting: boolean; instantBufferedSeek: boolean }
): PlayerController {
  return {
    state: {
      started: true,
      loaded: true,
      paused: false,
      waiting: state.waiting,
      instantBufferedSeek: state.instantBufferedSeek,
      durationMs: 60_000,
      volume: 1,
      maxVolume: 1,
      muted: false,
      rate: 1,
      fullscreen: false,
      audio: null,
      subtitle: null,
      subtitleDelayMs: 0,
      error: null,
    },
    playhead: {
      positionMs,
      buffered: [{ startMs: 0, endMs: 30_000 }],
      seekable: null,
      subscribe: () => () => {},
    },
    audioTracks: [],
    subtitleTracks: [],
    togglePlay: vi.fn(),
    setPaused: vi.fn(),
    seek,
    setVolume: vi.fn(),
    toggleMute: vi.fn(),
    setAudio: vi.fn(),
    setSubtitle: vi.fn(),
    subtitleText: createLive<string | undefined>(undefined),
    subtitleLift: createLive(0),
  };
}

describe('burst seeking', () => {
  it('sends repeated buffered remux skips immediately without a duplicate', () => {
    vi.useFakeTimers();
    const seek = vi.fn();
    const player = playerFor(seek, 10_000, {
      waiting: false,
      instantBufferedSeek: true,
    });
    const [seekBy] = useBurstSeek(player);
    seekBy(5_000);
    seekBy(5_000);
    expect(seek.mock.calls).toEqual([[15_000], [20_000]]);
    vi.advanceTimersByTime(800);
    expect(seek).toHaveBeenCalledTimes(2);
  });

  it('still coalesces repeated skips outside the buffered range', () => {
    vi.useFakeTimers();
    const seek = vi.fn();
    const player = playerFor(seek, 30_000, {
      waiting: false,
      instantBufferedSeek: true,
    });
    const [seekBy] = useBurstSeek(player);
    seekBy(5_000);
    seekBy(5_000);
    expect(seek.mock.calls).toEqual([[35_000]]);
    vi.advanceTimersByTime(400);
    expect(seek.mock.calls).toEqual([[35_000], [40_000]]);
  });

  it.each([
    { instantBufferedSeek: false, waiting: false },
    { instantBufferedSeek: true, waiting: true },
  ])(
    'does not bypass coalescing for $instantBufferedSeek/$waiting',
    (state) => {
      vi.useFakeTimers();
      const seek = vi.fn();
      const player = playerFor(seek, 10_000, state);
      const [seekBy] = useBurstSeek(player);
      seekBy(5_000);
      seekBy(5_000);
      expect(seek).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(400);
      expect(seek).toHaveBeenCalledTimes(2);
    }
  );
});
