/* eslint-disable lingui/no-unlocalized-strings */
import { describe, expect, it, vi } from 'vitest';
import { watchSubtitleReadiness } from './surface';

describe('subtitle readiness', () => {
  it('tracks frame readiness, seeks and loading, and removes listeners', () => {
    const video = Object.assign(new EventTarget(), {
      readyState: 0,
      seeking: false,
      currentTime: 0,
    });
    const changed = vi.fn();
    const stop = watchSubtitleReadiness(video as HTMLVideoElement, changed);
    expect(changed).toHaveBeenLastCalledWith(false);
    video.readyState = 3;
    video.dispatchEvent(new Event('canplay'));
    expect(changed).toHaveBeenLastCalledWith(false);
    video.currentTime = 1;
    video.dispatchEvent(new Event('timeupdate'));
    expect(changed).toHaveBeenLastCalledWith(true);
    video.seeking = true;
    video.dispatchEvent(new Event('seeking'));
    expect(changed).toHaveBeenLastCalledWith(false);
    video.seeking = false;
    video.readyState = 2;
    video.dispatchEvent(new Event('seeked'));
    expect(changed).toHaveBeenLastCalledWith(false);
    video.readyState = 3;
    video.dispatchEvent(new Event('canplay'));
    expect(changed).toHaveBeenLastCalledWith(true);
    video.readyState = 0;
    video.dispatchEvent(new Event('emptied'));
    expect(changed).toHaveBeenLastCalledWith(false);
    stop();
    changed.mockClear();
    video.dispatchEvent(new Event('timeupdate'));
    expect(changed).not.toHaveBeenCalled();
  });
});
