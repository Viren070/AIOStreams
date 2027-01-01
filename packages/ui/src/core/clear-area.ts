import * as React from 'react';
import { mergeRefs } from './utils';

export interface Edges {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

type Spot = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;

const MARKS = ['data-foldable', 'data-fold', 'data-side-bar'];

/** What a page on a folding screen says of it, or '' anywhere else. */
function readMarks(): string {
  const root = document.documentElement;
  if (!root.hasAttribute('data-foldable') && !root.dataset.sideBar) return '';
  const style = getComputedStyle(root);
  return [
    ...['top', 'right', 'bottom', 'left'].map(
      (side) => parseFloat(style.getPropertyValue(`--clear-${side}`)) || 0
    ),
    root.dataset.fold ?? '',
    parseFloat(style.getPropertyValue('--fold-start')) || 0,
    parseFloat(style.getPropertyValue('--fold-end')) || 0,
  ].join(' ');
}

function followMarks(changed: () => void): () => void {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, {
    attributeFilter: [...MARKS, 'style'],
  });
  window.addEventListener('resize', changed);
  return () => {
    observer.disconnect();
    window.removeEventListener('resize', changed);
  };
}

/** Changes when what `clearEdges` answers may have. */
export const useClearMarks = () =>
  React.useSyncExternalStore(followMarks, readMarks);

/**
 * The room to keep from each edge of the window so that what opens at `spot`
 * stays clear of a bar down the screen's side, and on a bent screen in the half
 * it was opened from. Null on screens that have neither.
 */
export function clearEdges(spot?: Spot | null): Edges | null {
  const marks = readMarks();
  if (!marks) return null;
  const [top, right, bottom, left, fold, start, end] = marks.split(' ');
  const edges = {
    top: Number(top),
    right: Number(right),
    bottom: Number(bottom),
    left: Number(left),
  };
  if (!fold || !spot) return edges;
  const crease = Number(start) + Number(end);
  if (fold === 'vertical') {
    if (spot.left + spot.right < crease)
      edges.right = window.innerWidth - Number(start);
    else edges.left = Number(end);
  } else if (spot.top + spot.bottom < crease)
    edges.bottom = window.innerHeight - Number(start);
  else edges.top = Number(end);
  return edges;
}

/** Room between a menu and those edges. */
const GAP = 8;

/** `clearEdges` as Radix's `collisionPadding`, for a menu while it is open. */
export function useClearPadding(
  anchor: () => Spot | null | undefined
): Edges | undefined {
  const marks = useClearMarks();
  const measure = () => {
    const edges = clearEdges(anchor());
    if (!edges) return undefined;
    return {
      top: edges.top + GAP,
      right: edges.right + GAP,
      bottom: edges.bottom + GAP,
      left: edges.left + GAP,
    };
  };
  const [padding, setPadding] = React.useState(measure);
  const measured = React.useRef(marks);
  React.useLayoutEffect(() => {
    if (measured.current === marks) return;
    measured.current = marks;
    setPadding(measure());
  });
  return padding;
}

/**
 * Goes round a menu's content in its portal, where it is mounted only while
 * open. Passes on the ref by which the portal waits for the closing animation.
 */
export const KeepClear = React.forwardRef<
  HTMLElement,
  {
    anchor: () => Spot | null | undefined;
    children: React.ReactElement<{
      ref?: React.Ref<any>;
      collisionPadding?: number | Partial<Edges>;
    }>;
  }
>(({ anchor, children }, ref) => {
  const padding = useClearPadding(anchor);
  const own = children.props.ref;
  const both = React.useMemo(() => mergeRefs([own, ref]), [own, ref]);
  return React.cloneElement(children, {
    ref: both,
    ...(padding && { collisionPadding: padding }),
  });
});
KeepClear.displayName = 'KeepClear';
