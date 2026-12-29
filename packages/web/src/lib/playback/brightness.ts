import React from 'react';
import { currentHost } from '@/lib/hosts';
import { playbackNow } from './session';

/** Swiped to on the player, it outlasts the titles the playback moves on to. */
let held: number | null = null;

export function holdBrightness(value: number): void {
  held = value;
  currentHost().levels?.set('brightness', value);
}

/** The system's brightness comes back while the player is small, and for good once the playback closes. */
export function usePlaybackBrightness(full: boolean): void {
  React.useEffect(() => {
    if (held === null) return;
    const levels = currentHost().levels;
    if (full) levels?.set('brightness', held);
    else levels?.release();
  }, [full]);
  React.useEffect(
    () => () => {
      if (playbackNow() || held === null) return;
      held = null;
      currentHost().levels?.release();
    },
    []
  );
}
