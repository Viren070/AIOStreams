import React from 'react';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  useCarousel,
} from '@aiostreams/ui/carousel';
import { cn } from '@aiostreams/ui/core/styling';
import { currentHost } from '@/lib/hosts';
import { scrolled, scrollToStart, startOf } from '@/lib/direction';
import { tabList } from '@/lib/input';

type PillRowProps = Omit<React.HTMLAttributes<HTMLDivElement>, 'className'> & {
  selected: number;
};

/** A row of `tab()` pills that scrolls by wheel, drag or arrows. */
export function PillRow({
  selected,
  children,
  'aria-label': label,
  ...props
}: PillRowProps) {
  // Embla watches its slides with an intersection observer (see hooks/use-in-view.ts).
  if (currentHost().tv)
    return (
      <TvRow selected={selected} aria-label={label} {...props}>
        {children}
      </TvRow>
    );
  return (
    <Carousel
      {...props}
      gap="sm"
      opts={{ align: 'start', dragFree: true, slidesToScroll: 'auto' }}
      className="flex items-center gap-2"
    >
      <PillArrow arrow="prev" />
      <PillTrack selected={selected} aria-label={label}>
        {React.Children.map(children, (pill) => (
          // On the pill, so one hidden by custom CSS leaves no gap.
          <CarouselItem className="basis-auto ps-0 [&>*]:ms-2">
            {pill}
          </CarouselItem>
        ))}
      </PillTrack>
      <PillArrow arrow="next" />
    </Carousel>
  );
}

/** Starts scrolled to the picked pill. */
function TvRow({ selected, children, ...props }: PillRowProps) {
  const track = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const el = track.current;
    const pill = el?.querySelector<HTMLElement>(
      '[role=tab][aria-selected=true]'
    );
    if (!el || !pill) return;
    const at = startOf(pill, el);
    if (
      at < scrolled(el) ||
      at + pill.offsetWidth > scrolled(el) + el.clientWidth
    )
      scrollToStart(el, at);
  }, [selected]);
  return (
    <div
      ref={track}
      {...props}
      {...tabList}
      // Room for a focused pill's ring, which the scroller would clip.
      className="relative -m-1 flex gap-2 overflow-x-auto p-1 [scrollbar-width:none] [&>*]:flex-none"
    >
      {children}
    </div>
  );
}

function PillArrow({ arrow }: { arrow: 'prev' | 'next' }) {
  const { canScrollPrev, canScrollNext } = useCarousel();
  if (!canScrollPrev && !canScrollNext) return null;
  const Arrow = arrow === 'prev' ? CarouselPrevious : CarouselNext;
  return (
    <Arrow className="hidden flex-none disabled:opacity-30 md:inline-flex" />
  );
}

function PillTrack({
  selected,
  children,
  'aria-label': label,
}: {
  selected: number;
  children: React.ReactNode;
  'aria-label'?: string;
}) {
  const { api, canScrollPrev, canScrollNext } = useCarousel();
  React.useEffect(() => {
    const node = api?.slideNodes()[selected];
    if (!api || !node) return;
    const root = api.rootNode().getBoundingClientRect();
    const rect = node.getBoundingClientRect();
    if (rect.left < root.left || rect.right > root.right)
      api.scrollTo(Math.min(selected, api.scrollSnapList().length - 1));
  }, [api, selected]);
  return (
    <CarouselContent
      {...tabList}
      aria-label={label}
      contentClass={cn(
        'min-w-0 flex-1',
        canScrollPrev && canScrollNext
          ? '[mask-image:linear-gradient(to_right,transparent,black_2.5rem,black_calc(100%-2.5rem),transparent)]'
          : canScrollPrev
            ? '[mask-image:linear-gradient(to_right,transparent,black_2.5rem)] rtl:[mask-image:linear-gradient(to_left,transparent,black_2.5rem)]'
            : canScrollNext &&
              '[mask-image:linear-gradient(to_left,transparent,black_2.5rem)] rtl:[mask-image:linear-gradient(to_right,transparent,black_2.5rem)]'
      )}
    >
      {children}
    </CarouselContent>
  );
}
