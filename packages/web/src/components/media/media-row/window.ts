import React from 'react';

/** Past this many cards, a row draws only those near its view; the rest hold their places empty. */
const WINDOWED = 40;
/** Cards drawn past each side of the view, so the next one a key moves to is there. */
const MARGIN = 12;

/**
 * The cards a long row draws: around its start at first, then around wherever
 * it has been scrolled, letting go of those left behind.
 */
export function useWindow(count: number, start: number) {
  const [first] = React.useState<[number, number]>([
    Math.max(0, start - MARGIN),
    start + 2 * MARGIN,
  ]);
  const [range, setRange] = React.useState(first);
  const view = React.useCallback((from: number, to: number) => {
    setRange((r) => {
      const short = Math.max(0, from - MARGIN) < r[0] || to + MARGIN > r[1];
      const long = from - 4 * MARGIN > r[0] || to + 4 * MARGIN < r[1];
      return short || long
        ? [Math.max(0, from - 2 * MARGIN), to + 2 * MARGIN]
        : r;
    });
  }, []);
  if (count <= WINDOWED)
    return { drawn: () => true, fades: () => true, onView: view };
  return {
    drawn: (i: number) => i >= range[0] && i < range[1],
    // Only the first cards fade in; later ones are drawn ahead of the view.
    fades: (i: number) => i >= first[0] && i < first[1],
    onView: view,
  };
}
