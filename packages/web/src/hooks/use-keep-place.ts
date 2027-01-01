import React from 'react';
import { isFoldingPhone } from '@/lib/fold';
import { currentHost } from '@/lib/hosts';
import { usePageShown } from '@/lib/page-shown';

/** How long a page takes to settle after the screen folds or turns, its own motion included. */
const SETTLE_MS = 600;
const SEEN_AFTER_MS = 120;

interface Place {
  el: Element;
  top: number;
}

/**
 * Keeps the first of `selector` in view where it was while a folding phone
 * changes shape: the browser's own anchoring gives up when columns change.
 */
export function useKeepPlace(
  root: React.RefObject<HTMLElement | null>,
  selector: string,
  enabled = true
) {
  const shown = usePageShown();
  React.useEffect(() => {
    const { fold, statusColumn } = currentHost();
    if (!enabled || !shown || !fold) return;
    let place: Place | null = null;
    let seen: ReturnType<typeof setTimeout> | undefined;
    let frame = 0;
    let until = 0;
    // Where this left the page; the place holds through several folds until it's scrolled on.
    let left = -1;
    const look = () => {
      place = root.current && window.scrollY > 0 ? find(root.current) : null;
    };
    const lookSoon = () => {
      if (!isFoldingPhone()) return;
      if (frame || Math.abs(window.scrollY - left) < 2) return;
      clearTimeout(seen);
      seen = setTimeout(look, SEEN_AFTER_MS);
    };
    const find = (within: HTMLElement): Place | null => {
      for (const el of within.querySelectorAll(selector)) {
        const { top, height } = el.getBoundingClientRect();
        if (top > window.innerHeight / 2) return null;
        if (height && top + height / 2 > 0) return { el, top };
      }
      return null;
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };
    const hold = () => {
      if (!place?.el.isConnected || performance.now() > until) {
        left = window.scrollY;
        return stop();
      }
      const by = place.el.getBoundingClientRect().top - place.top;
      if (Math.abs(by) >= 1) window.scrollBy({ top: by, behavior: 'instant' });
      frame = requestAnimationFrame(hold);
    };
    const settle = () => {
      if (!place) return lookSoon();
      clearTimeout(seen);
      until = performance.now() + SETTLE_MS;
      if (!frame) hold();
    };
    const taken = () => {
      if (!frame) return;
      stop();
      place = null;
      left = -1;
      lookSoon();
    };
    const unfollow = fold.subscribe(settle);
    const unfollowColumn = statusColumn?.subscribe(settle);
    window.addEventListener('resize', settle);
    window.addEventListener('scroll', lookSoon, { passive: true });
    window.addEventListener('pointerdown', taken, { passive: true });
    lookSoon();
    return () => {
      unfollow();
      unfollowColumn?.();
      stop();
      clearTimeout(seen);
      window.removeEventListener('resize', settle);
      window.removeEventListener('scroll', lookSoon);
      window.removeEventListener('pointerdown', taken);
    };
  }, [root, selector, enabled, shown]);
}
