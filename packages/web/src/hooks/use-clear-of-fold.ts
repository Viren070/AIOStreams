import React from 'react';
import { useFold } from '@/lib/fold';
import { pageRtl } from '@/lib/direction';

const BESIDE = 8;

/**
 * Moves the control of a row that would lie in a book's crease past it, and
 * those after it along. `data-clear-of-fold` marks text to treat as one.
 */
export function useClearOfFold(row: React.RefObject<HTMLElement | null>) {
  const fold = useFold();
  const crease = fold?.axis === 'vertical' ? fold : null;
  const bent = React.useRef(!!crease);
  const moved = React.useRef<{ el: HTMLElement; by: number }>(undefined);
  const slide = React.useRef<Animation>(undefined);
  // On every render, as what the row holds decides which one lies there.
  React.useLayoutEffect(() => {
    const was = moved.current;
    if (!was && !crease) {
      bent.current = false;
      return;
    }
    // Still sliding, it would be measured short of where it rests.
    slide.current?.cancel();
    if (was) was.el.style.marginInlineStart = '';
    const next = crease && row.current && inCrease(row.current, crease);
    moved.current = next || undefined;
    if (next) {
      next.el.style.marginInlineStart = `${next.by}px`;
      // A full row gives way before it, which brings it back in.
      next.by += past(next.el, crease!);
      next.el.style.marginInlineStart = `${next.by}px`;
    }
    const turned = bent.current !== !!crease;
    bent.current = !!crease;
    if (!turned || matchMedia('(prefers-reduced-motion: reduce)').matches)
      return;
    const at = next ?? was;
    slide.current = at?.el.animate(
      { marginInlineStart: [`${next ? 0 : at.by}px`, `${next ? at.by : 0}px`] },
      { duration: 300, easing: 'ease-out' }
    );
  });
}

type Crease = { start: number; end: number };

function inCrease(row: HTMLElement, crease: Crease) {
  const controls = row.querySelectorAll<HTMLElement>(
    'button, [data-clear-of-fold]'
  );
  for (const el of controls) {
    const by = past(el, crease);
    if (by) return { el, by };
  }
  return null;
}

/** How far on `el` has to go to lie past the crease, if it lies in it. */
function past(el: HTMLElement, crease: Crease): number {
  const start = crease.start - BESIDE;
  const end = crease.end + BESIDE;
  const { left, right } = el.getBoundingClientRect();
  if (left >= end || right <= start) return 0;
  return pageRtl() ? right - start : end - left;
}
