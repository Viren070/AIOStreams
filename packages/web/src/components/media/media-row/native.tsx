import React from 'react';
import { CarouselAnatomy } from '@aiostreams/ui/carousel';
import { cn } from '@aiostreams/ui/core/styling';
import { currentHost } from '@/lib/hosts';
import { scrolled, scrollToStart, startOf } from '@/lib/direction';
import { keyboardFocus } from '@/lib/input';
import { easeLayers, GLIDE_LAYERS } from '@/lib/input/glide';
import { RowScroller } from '@/hooks/use-in-view';
import { useMarkOutOfView } from '@/hooks/use-mark-out-of-view';

const savedScroll = new Map<string, number>();

/** The room after a focused card in a TV row; a card's padding leaves the room before. */
const ROOM = 16;

/**
 * A TV's or touch screen's row: a plain scroller, as Embla's measuring and
 * scripted easing are too much for a TV's CPU and stutter a swipe. Focus jumps
 * it, and an animated transform eases the jump on the compositor.
 */
export function NativeRow({
  restoreKey,
  start,
  onEnd,
  onView,
  count,
  children,
}: {
  restoreKey: string | undefined;
  start: number;
  onEnd?: () => void;
  /** Told the first and last card in view as the row scrolls. */
  onView?: (first: number, last: number) => void;
  /** How many cards, so new ones are watched too. */
  count: number;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const content = React.useRef<HTMLDivElement>(null);
  const layer = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const saved = restoreKey ? savedScroll.get(restoreKey) : undefined;
    const card = content.current?.children[start];
    if (saved !== undefined) el.scrollLeft = saved;
    else if (start && card instanceof HTMLElement && content.current)
      scrollToStart(
        el,
        startOf(content.current, el) + startOf(card, content.current)
      );
    // Once, as the carousel reads its start once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  React.useEffect(() => {
    const el = ref.current;
    const row = content.current;
    if (!el || !row) return;
    const follow = (e: FocusEvent) => {
      const card =
        e.target instanceof Element
          ? e.target.closest('[data-ui=media-row-item]')
          : null;
      if (!(card instanceof HTMLElement) || card.parentElement !== row) return;
      // Layout's own offsets, which a glide under way leaves alone.
      const left = startOf(row, el) + startOf(card, row);
      const right = left + card.offsetWidth;
      const from = scrolled(el);
      const to = keyboardFocus()
        ? Math.min(
            startOf(card, row) -
              startOf(row.firstElementChild as HTMLElement, row),
            el.scrollWidth - el.clientWidth
          )
        : left < from
          ? left
          : right + ROOM > from + el.clientWidth
            ? Math.min(right + ROOM - el.clientWidth, left)
            : from;
      if (to === from) return;
      const was = el.scrollLeft;
      scrollToStart(el, to);
      if (layer.current) easeLayers(layer.current, 'X', el.scrollLeft - was);
    };
    el.addEventListener('focusin', follow);
    return () => el.removeEventListener('focusin', follow);
  }, []);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => {
      if (restoreKey) savedScroll.set(restoreKey, el.scrollLeft);
      const range = el.scrollWidth - el.clientWidth;
      if (onEnd && (range <= 1 || scrolled(el) / range > 0.7)) onEnd();
      const row = content.current;
      const [first, second] = row?.children ?? [];
      if (
        !onView ||
        !row ||
        !(first instanceof HTMLElement) ||
        !(second instanceof HTMLElement)
      )
        return;
      // The cards are all one width.
      const pitch = startOf(second, row) - startOf(first, row);
      const from = scrolled(el) - startOf(row, el) - startOf(first, row);
      if (pitch > 0)
        onView(
          Math.floor(from / pitch),
          Math.ceil((from + el.clientWidth) / pitch)
        );
    };
    // In a frame, which lays the row out anyway, rather than forcing it now.
    const first = requestAnimationFrame(check);
    el.addEventListener('scroll', check, { passive: true });
    return () => {
      cancelAnimationFrame(first);
      el.removeEventListener('scroll', check);
    };
  }, [restoreKey, onEnd, onView, count]);
  useMarkOutOfView(content, count, ref, undefined, !!currentHost().tv);
  return (
    <div
      ref={ref}
      data-nav-self-scroll
      className={cn(
        CarouselAnatomy.content(),
        // Room for a focused card's ring, which the scroller clips; the row pads its start.
        'relative -mb-1.5 -me-4 -ms-1.5 pb-1.5 lg:-me-10',
        // TV rows move only with focus, so they just clip: a scroller is a
        // layer of its own, rebuilt with every frame's layers.
        !currentHost().tv &&
          'overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
      )}
    >
      {Array.from({ length: GLIDE_LAYERS }).reduceRight<React.ReactNode>(
        (inside, _, i) => (
          <div
            ref={i === 0 ? layer : undefined}
            data-glide-layer
            // Kept as layers, since one made as a glide starts draws nothing for a frame.
            className="will-change-transform"
          >
            {inside}
          </div>
        ),
        <div
          ref={content}
          data-nav-row
          className={cn(
            CarouselAnatomy.innerContent({ gap: 'md' }),
            // A scroller leaves the last card's margin out of its end.
            "relative mt-3 ps-1.5 after:shrink-0 after:basis-4 after:content-['']"
          )}
        >
          <RowScroller.Provider value={ref}>{children}</RowScroller.Provider>
        </div>
      )}
    </div>
  );
}
