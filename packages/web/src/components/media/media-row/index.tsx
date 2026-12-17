import React from 'react';
import { useRouter } from '@tanstack/react-router';
import { mergeRefs } from '@aiostreams/ui/core/utils';
import { useMediaQuery } from '@aiostreams/ui/hooks/media-query';
import { currentHost } from '@/lib/hosts';
import { settings, useSetting, type PosterLine } from '@/lib/settings';
import { CarouselRow, RowNav } from './carousel';
import { LoadingCard, useHeld } from './loading';
import { NativeRow } from './native';
import { useRushed } from './rushed';
import { ITEM_WIDTH, Placeholder, Slide, type RowShape } from './slide';
import { useWindow, within } from './window';

const RUSHED_CARDS = 2;

/** A poster caption's height, which a `--row-card-h` cap leaves room for. */
const posterText = (lines: PosterLine[]) =>
  // eslint-disable-next-line lingui/no-unlocalized-strings -- CSS
  `calc(${lines.length ? '0.5rem' : '0rem'}${lines.includes('title') ? ' + 1.25rem' : ''}${lines.includes('year') ? ' + 1rem' : ''})`;

/** Per history entry, so a fresh visit to the page starts the row over. */
function useEntryKey(id: string | undefined) {
  const router = useRouter();
  const [entry] = React.useState(() => {
    const location = router.state.location;
    return location.state.__TSR_key ?? location.href;
  });
  return id ? `${entry}|${id}` : undefined;
}

/** A titled, draggable row of cards that pages as it nears its end. */
export function MediaRow({
  id,
  title,
  header,
  shape,
  itemClass,
  loading = false,
  waiting = false,
  loadingMore,
  onEndReached,
  startIndex,
  action,
  rowRef,
  children,
}: {
  id?: string;
  title?: React.ReactNode;
  /** Shown as it is in place of a title. */
  header?: React.ReactNode;
  shape: RowShape;
  /** Replaces the shape's card width, for rows of something else. */
  itemClass?: string;
  loading?: boolean;
  /** Not fetching yet, out of sight, so one still placeholder holds its place. */
  waiting?: boolean;
  loadingMore?: boolean;
  onEndReached?: () => void;
  /** Read once, so the row stays put as its items change. */
  startIndex?: number;
  action?: React.ReactNode;
  rowRef?: React.Ref<HTMLElement>;
  children?: React.ReactNode;
}) {
  const restoreKey = useEntryKey(id);
  const [start] = React.useState(startIndex ?? 0);
  const [lines] = useSetting(settings.interface.posterLines);
  const width = itemClass ?? ITEM_WIDTH[shape];
  const items = React.useMemo(
    () => React.Children.toArray(children),
    [children]
  );
  const empty = !loading && !items.length;
  const { drawn, fading, onView } = useWindow(items.length, start, shape);
  const section = React.useRef<HTMLElement>(null);
  const ref = React.useMemo(() => mergeRefs([section, rowRef]), [rowRef]);
  const rushed = useRushed(section, !loading && !empty);
  const [held, setHeld] = useHeld(section, loading, items, start);
  // A finger scrolls a plain scroller on the compositor; Embla is for a mouse to drag.
  const touch = useMediaQuery('(pointer: coarse)');
  // Focus would be lost with the row it is on.
  if (empty && !held) return null;
  const native = !!currentHost().tv || touch;
  const placeholder = (
    <Placeholder shape={shape} still={waiting || rushed || empty} />
  );
  const placeholders = (count: number) =>
    Array.from({ length: count }, (_, i) => (
      <Slide key={`placeholder-${i}`} className={width}>
        {placeholder}
      </Slide>
    ));
  const card = (child: React.ReactNode, i: number) => {
    if (!within(drawn, i)) return <Slide key={i} className={width} />;
    if (rushed && !within([start, start + RUSHED_CARDS], i))
      return (
        <Slide key={i} className={width}>
          {placeholder}
        </Slide>
      );
    return (
      <Slide key={i} className={width} fade={within(fading, i) ? i : undefined}>
        {child}
      </Slide>
    );
  };
  const cards =
    loading || empty
      ? [
          <Slide key="loading" className={width}>
            <LoadingCard onHeld={setHeld}>{placeholder}</LoadingCard>
          </Slide>,
          ...placeholders(waiting || empty ? 0 : 7),
        ]
      : [...items.map(card), ...placeholders(loadingMore ? 4 : 0)];
  const head = (
    <div className="-me-4 flex items-center justify-between gap-3 pe-4 lg:-me-10">
      {title ? (
        <h2
          data-ui="media-row-title"
          data-nav="skip"
          // Room inside the truncating box for a link's focus outline.
          className="-m-1 min-w-0 truncate p-1 text-lg font-semibold sm:text-xl"
        >
          {title}
        </h2>
      ) : (
        <div className="min-w-0">{header}</div>
      )}
      <div className="flex flex-none items-center gap-2">
        {action && (
          <div data-ui="media-row-action" className="flex">
            {action}
          </div>
        )}
        {!native && <RowNav />}
      </div>
    </div>
  );
  return (
    <section
      ref={ref}
      data-ui="media-row"
      data-row={id}
      data-shape={shape}
      data-nav-group
      data-nav-box
      data-nav-resume
      style={{ '--poster-text': posterText(lines) } as React.CSSProperties}
    >
      {native ? (
        <>
          {head}
          <NativeRow
            restoreKey={restoreKey}
            start={start}
            onEnd={onEndReached}
            onView={onView}
            cardsKey={`${cards.length} ${drawn} ${rushed}`}
          >
            {cards}
          </NativeRow>
        </>
      ) : (
        <CarouselRow
          restoreKey={restoreKey}
          start={start}
          head={head}
          onEnd={onEndReached}
          onView={onView}
        >
          {cards}
        </CarouselRow>
      )}
    </section>
  );
}
