import React from 'react';
import { useFold } from '@/lib/fold';
import { pageRtl } from '@/lib/direction';

const BESIDE = 8;

/**
 * Moves what of a row would lie in a book's crease past it, and what follows
 * along; without the room for that, onto the next line. `data-clear-of-fold`
 * marks text to treat as one.
 */
export function useClearOfFold(
  row: React.RefObject<HTMLElement | null>,
  selector = 'button, [data-clear-of-fold]'
) {
  const fold = useFold();
  const crease = fold?.axis === 'vertical' ? fold : null;
  const bent = React.useRef(!!crease);
  const moved = React.useRef<Move[]>([]);
  const slides = React.useRef<Animation[]>([]);
  // A turn can bend the screen before it has its new size.
  const [, measure] = React.useReducer((n: number) => n + 1, 0);
  const bends = !!crease;
  React.useEffect(() => {
    if (!bends) return;
    addEventListener('resize', measure);
    return () => removeEventListener('resize', measure);
  }, [bends]);
  // On every render, as what the row holds decides which one lies there.
  React.useLayoutEffect(() => {
    const was = moved.current;
    if (!was.length && !crease) {
      bent.current = false;
      return;
    }
    // Still sliding, it would be measured short of where it rests.
    for (const slide of slides.current) slide.cancel();
    for (const { el } of was) el.style.marginInline = '';
    moved.current =
      crease && row.current ? clear(row.current, selector, crease) : [];
    const turned = bent.current !== !!crease;
    bent.current = !!crease;
    if (!turned || matchMedia('(prefers-reduced-motion: reduce)').matches)
      return;
    slides.current = (crease ? moved.current : was).map(({ el, by }) =>
      el.animate(
        { marginInlineStart: crease ? ['0px', `${by}px`] : [`${by}px`, '0px'] },
        { duration: 300, easing: 'ease-out' }
      )
    );
  });
}

type Crease = { start: number; end: number };
/** `by` is 0 for one that only fills its line, which doesn't slide. */
type Move = { el: HTMLElement; by: number };

function clear(row: HTMLElement, selector: string, crease: Crease): Move[] {
  const moves: Move[] = [];
  const edge = row.getBoundingClientRect();
  const room = (el: HTMLElement) => {
    const { left, right } = el.getBoundingClientRect();
    return pageRtl() ? left - edge.left : edge.right - right;
  };
  let before: HTMLElement | undefined;
  for (const el of row.querySelectorAll<HTMLElement>(selector)) {
    const by = past(el, crease);
    if (by && by <= room(el)) {
      el.style.marginInlineStart = `${by}px`;
      moves.push({ el, by });
    } else if (by && before) {
      // The one before takes the rest of the line.
      before.style.marginInlineEnd = `${room(before)}px`;
      moves.push({ el: before, by: 0 });
    }
    before = el;
  }
  return moves;
}

/** How far on `el` has to go to lie past the crease, if it lies in it. */
function past(el: HTMLElement, crease: Crease): number {
  const start = crease.start - BESIDE;
  const end = crease.end + BESIDE;
  const { left, right } = el.getBoundingClientRect();
  if (left >= end || right <= start) return 0;
  return pageRtl() ? right - start : end - left;
}
