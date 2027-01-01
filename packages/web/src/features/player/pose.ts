import React from 'react';
import { pageRtl } from '@/lib/direction';
import { useFold, useFoldingPhone } from '@/lib/fold';
import { currentHost } from '@/lib/hosts';
import { useLive } from '@/lib/live-value';
import type { PlayerController } from '@/lib/playback/controller';
import { pictureArea, type Box } from '@/lib/subtitles/surface';

/*
 * A folding phone's poses. Bent as a book, what's tapped or read keeps to the
 * trailing half; as a laptop, the picture has the top half and the controls
 * the bottom. Styles.css has the rest, under `data-folds`.
 */

const TRAILING = 'fold-book:start-[var(--fold-trailing)]';
/** For a layer over the picture that centres what it shows. */
export const OVER_PICTURE = `${TRAILING} fold-laptop:bottom-[calc(100%-var(--fold-start))]`;
/** For a layer that centres what's tapped. */
export const IN_REACH = `${TRAILING} fold-laptop:top-[var(--fold-end)]`;

/** Marks the page on a phone that folds, whichever display it's on. */
export function useFoldingPlayer(enabled: boolean): void {
  const marked = useFoldingPhone() && enabled;
  React.useLayoutEffect(() => {
    if (!marked) return;
    const root = document.documentElement;
    root.toggleAttribute('data-folds', true);
    return () => root.removeAttribute('data-folds');
  }, [marked]);
}

const onResize = (changed: () => void) => {
  window.addEventListener('resize', changed);
  return () => window.removeEventListener('resize', changed);
};

/** The open sheet's place, without the slide it comes in with. */
function useSheetBox(open: boolean) {
  const [box, setBox] = React.useState<Box | null>(null);
  React.useEffect(() => {
    if (!open) return;
    let observer: ResizeObserver | undefined;
    let unfollow = () => {};
    // Its portal mounts after this.
    const frame = requestAnimationFrame(() => {
      const sheet = document.querySelector<HTMLElement>(
        '[role=dialog][data-ui=dialog][data-state=open]'
      );
      if (!sheet) return;
      const measure = () => {
        const next = {
          x: sheet.offsetLeft,
          y: sheet.offsetTop,
          width: sheet.offsetWidth,
          height: sheet.offsetHeight,
        };
        setBox((last) =>
          last &&
          last.x === next.x &&
          last.y === next.y &&
          last.width === next.width &&
          last.height === next.height
            ? last
            : next
        );
      };
      measure();
      observer = new ResizeObserver(measure);
      observer.observe(sheet);
      unfollow = onResize(measure);
    });
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      unfollow();
      setBox(null);
    };
  }, [open]);
  return box;
}

/** Less than this share of the window beside a sheet is too little for the picture. */
const LEAST_BESIDE = 0.4;

/** What a sheet leaves of the window: above one across it, else to its side. */
function besideSheet(sheet: Box, width: number, height: number): Box | null {
  if (sheet.width >= width)
    return sheet.y < height * LEAST_BESIDE
      ? null
      : { x: 0, y: 0, width, height: sheet.y };
  const x = pageRtl() ? sheet.x + sheet.width : 0;
  const beside = (pageRtl() ? width : sheet.x) - x;
  return beside < width * LEAST_BESIDE
    ? null
    : { x, y: 0, width: beside, height };
}

/**
 * Keeps the app's picture above a laptop's crease, or clear of an open sheet
 * on the inner display. It stays beneath the page, which is transparent over it.
 */
export function usePicturePlace(player: PlayerController, sheetOpen: boolean) {
  const fold = useFold();
  const foldable = useLive(currentHost().fold) != null;
  const width = React.useSyncExternalStore(onResize, () => innerWidth);
  const height = React.useSyncExternalStore(onResize, () => innerHeight);
  const top = fold?.axis === 'horizontal' ? fold.start : null;
  const sheet = useSheetBox(sheetOpen && foldable && top === null);
  const placeable = !!player.setFrame && !player.external;
  const box = React.useMemo<Box | null>(() => {
    if (!placeable) return null;
    if (top !== null) return { x: 0, y: 0, width, height: top };
    return sheet && besideSheet(sheet, width, height);
  }, [placeable, top, sheet, width, height]);

  // A new function each render of the player, which must not move the picture.
  const setFrame = React.useRef(player.setFrame);
  setFrame.current = player.setFrame;
  const placed = React.useRef(false);
  const place = React.useCallback((next: Box | null) => {
    if (!next && !placed.current) return;
    placed.current = !!next;
    pictureArea.set(next);
    setFrame.current?.(
      next && {
        ...next,
        draggable: false,
        hidden: true,
        animate: false,
        radius: 0,
        bottomRadius: 0,
        subtitles: true,
      }
    );
  }, []);
  // A new file's stop puts the picture back over the whole screen.
  const { started } = player.state;
  React.useEffect(() => place(box), [place, box, started]);
  React.useEffect(() => () => place(null), [place]);
}

const MOVE: KeyframeAnimationOptions = { duration: 300, easing: 'ease-out' };

const reducedMotion = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Slides what's marked `data-moves` to where a fold puts it. */
export function useSoftMoves(root: React.RefObject<HTMLElement | null>) {
  const foldable = useLive(currentHost().fold) != null;
  const axis = useFold()?.axis;
  const last = React.useRef({
    axis,
    size: '',
    at: new Map<Element, { x: number; y: number }>(),
  });
  // After each draw, as a fold has already moved everything by the time it's heard of.
  React.useLayoutEffect(() => {
    if (!foldable) return;
    const from = last.current;
    const size = `${innerWidth}x${innerHeight}`;
    const at: typeof from.at = new Map();
    for (const el of root.current?.querySelectorAll('[data-moves]') ?? []) {
      const r = el.getBoundingClientRect();
      if (r.width) at.set(el, { x: r.left + r.width / 2, y: r.top });
    }
    last.current = { axis, size, at };
    // Turned, or on the other display, everything is somewhere new.
    if (from.axis === axis || from.size !== size || reducedMotion()) return;
    for (const [el, to] of at) {
      const was = from.at.get(el);
      if (!was || (was.x === to.x && was.y === to.y)) continue;
      el.animate(
        [
          // eslint-disable-next-line lingui/no-unlocalized-strings -- a CSS value
          { transform: `translate(${was.x - to.x}px, ${was.y - to.y}px)` },
          { transform: 'none' },
        ],
        MOVE
      );
    }
  });
}
