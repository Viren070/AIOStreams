import React from 'react';
import { usingKeys } from './dispatch';
import { firstIn, focusOn, startOf } from './focus';

/** For a dialog's `onOpenAutoFocus`: it holds focus itself rather than its first control. */
export function focusDialog(e: Event): void {
  e.preventDefault();
  (e.target as HTMLElement).focus();
}

const START_MS = 1500;

/**
 * Keys start on the `data-nav-start` in the dialog around `box`, or in `box`,
 * else on `box`'s first item, once `ready`, unless they have moved on inside.
 */
export function useStart(
  box: React.RefObject<HTMLElement | null>,
  ready: boolean
): void {
  React.useEffect(() => {
    if (!ready) return;
    const until = performance.now() + START_MS;
    let frame = 0;
    const look = () => {
      const el = box.current;
      const holder = el?.closest<HTMLElement>('[role=dialog]') ?? el;
      if (!el || !holder || !usingKeys()) return;
      const at = document.activeElement;
      const free = !at || at === document.body || at === holder;
      if (!free && holder.contains(at)) return;
      // Focus can still be on what opened a dialog that has yet to take it.
      const start = free && (startOf(holder) ?? firstIn(el));
      if (start) focusOn(start);
      else if (performance.now() < until) frame = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, [box, ready]);
}
