import React from 'react';
import { watch } from '@/hooks/use-in-view';

/**
 * Marks the cards in `box` out of sight of `root` (and `rootMargin` around it)
 * `data-nav-out`, so arrow navigation needn't measure them. `cardsKey` changes
 * with which cards are drawn.
 */
export function useMarkOutOfView(
  box: React.RefObject<HTMLElement | null>,
  cardsKey: number | string,
  root: React.RefObject<Element | null> | Element | null,
  rootMargin?: string,
  enabled = true
) {
  React.useEffect(() => {
    const cards = box.current?.children;
    if (!cards || !enabled) return;

    const stops: (() => void)[] = [];
    for (const card of cards) {
      if (!card.firstElementChild) card.removeAttribute('data-nav-out');
      else
        stops.push(
          watch(
            card,
            root && 'current' in root ? root.current : root,
            rootMargin ?? '0px',
            (entry) =>
              card.toggleAttribute('data-nav-out', !entry.isIntersecting)
          )
        );
    }
    return () => stops.forEach((stop) => stop());
  }, [box, cardsKey, root, rootMargin, enabled]);
}
