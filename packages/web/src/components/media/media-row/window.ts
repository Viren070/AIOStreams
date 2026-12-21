import React from 'react';
import { currentHost } from '@/lib/hosts';
import type { RowShape } from './slide';

type Range = readonly [from: number, to: number];

export const within = ([from, to]: Range, i: number) => i >= from && i < to;

const WHOLE: Range = [0, Infinity];

interface Windowing {
  /** Past this many cards, a row draws only those near its view; the rest hold their places empty. */
  over: number;
  ahead: number;
  /** Cards drawn past each side of the view, so the next one a key moves to is there. */
  margin: number;
}

const WINDOWING: Windowing = { over: 40, ahead: 24, margin: 12 };

function windowing(shape: RowShape): Windowing {
  if (!currentHost().tv) return WINDOWING;
  const screenful = shape === 'wide' ? 6 : 10;
  return { over: screenful, ahead: screenful, margin: 3 };
}

/**
 * The cards a long row draws: around its start at first, then around wherever
 * it has been scrolled, letting go of those left behind. Only the first ones
 * fade in; later ones are drawn ahead of the view.
 */
export function useWindow(count: number, start: number, shape: RowShape) {
  const { over, ahead, margin } = windowing(shape);
  const [first] = React.useState<Range>([
    Math.max(0, start - margin),
    start + ahead,
  ]);
  const [drawn, setDrawn] = React.useState(first);
  const onView = React.useCallback(
    (from: number, to: number, withMargin = true) => {
      const room = withMargin ? margin : 0;
      setDrawn((was) => {
        const short = Math.max(0, from - room) < was[0] || to + room > was[1];
        const long = from - 4 * margin > was[0] || to + 4 * margin < was[1];
        return short || long
          ? [Math.max(0, from - 2 * room), to + 2 * room]
          : was;
      });
    },
    [margin]
  );
  return count > over
    ? { drawn, fading: first, onView }
    : { drawn: WHOLE, fading: WHOLE, onView };
}
