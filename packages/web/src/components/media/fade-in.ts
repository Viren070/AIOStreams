import { onScreenSoon } from '@/hooks/use-in-view';

const reducedMotion =
  typeof matchMedia === 'function'
    ? matchMedia('(prefers-reduced-motion: reduce)')
    : null;

// Script animations, as CSS ones send each card's start and end through the
// page's event handling. Only cards on screen: an unseen start or end still
// costs a frame.
const CARD_IN = Array.from(
  { length: 20 },
  (_, i) => (el: HTMLElement | null) => {
    if (!el) return;
    onScreenSoon(el, (shown) => {
      if (!shown) return;
      el.animate(
        reducedMotion?.matches
          ? { opacity: [0, 1] }
          : { opacity: [0, 1], transform: ['translateY(8px)', 'none'] },
        { duration: 300, delay: i * 25, easing: 'ease-out', fill: 'backwards' }
      );
    });
  }
);

/** Cards fade in a little after one another, a page at a time. */
export function fadeIn(index: number) {
  return { ref: CARD_IN[index % 20] };
}
