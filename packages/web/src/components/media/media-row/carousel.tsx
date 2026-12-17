import React from 'react';
import {
  Carousel,
  CarouselContent,
  CarouselNext,
  CarouselPrevious,
  useCarousel,
} from '@aiostreams/ui/carousel';
import { currentHost } from '@/lib/hosts';
import { keyboardFocus } from '@/lib/input';

function ViewWatcher({
  onView,
}: {
  onView: (first: number, last: number) => void;
}) {
  const { api } = useCarousel();
  React.useEffect(() => {
    if (!api) return;
    const check = () => {
      const seen = api.slidesInView();
      if (seen.length) onView(Math.min(...seen), Math.max(...seen));
    };
    check();
    api.on('slidesInView', check);
    return () => {
      api.off('slidesInView', check);
    };
  }, [api, onView]);
  return null;
}

/** Asks for more once the row is scrolled most of the way. */
function EndWatcher({ onEnd }: { onEnd: () => void }) {
  const { api } = useCarousel();
  React.useEffect(() => {
    if (!api) return;
    const check = () => {
      if (api.scrollProgress() > 0.7 || !api.canScrollNext()) onEnd();
    };
    api.on('scroll', check);
    api.on('settle', check);
    return () => {
      api.off('scroll', check);
      api.off('settle', check);
    };
  }, [api, onEnd]);
  return null;
}

/** The row's arrows, only while there is somewhere to scroll and not on a TV, where focus scrolls it. */
export function RowNav() {
  const { canScrollPrev, canScrollNext } = useCarousel();
  if (currentHost().tv || (!canScrollPrev && !canScrollNext)) return null;
  return (
    <div data-ui="media-row-nav" className="hidden gap-1 md:flex">
      <CarouselPrevious />
      <CarouselNext />
    </div>
  );
}

/** Keys, a remote or a gamepad keep focus where a row's first card starts, until its end. */
const anchored = () => !!keyboardFocus();

export function CarouselRow({
  restoreKey,
  start,
  head,
  onEnd,
  onView,
  children,
}: {
  restoreKey: string | undefined;
  start: number;
  head: React.ReactNode;
  onEnd?: () => void;
  onView: (first: number, last: number) => void;
  children: React.ReactNode;
}) {
  return (
    <Carousel
      opts={{ align: 'start', dragFree: true, startIndex: start }}
      restoreKey={restoreKey}
      anchor={anchored}
    >
      {onEnd && <EndWatcher onEnd={onEnd} />}
      <ViewWatcher onView={onView} />
      {head}
      {/* Embla counts the last card's margin as the row's end gap. */}
      <CarouselContent
        contentClass="-mb-1.5 -me-4 -ms-1.5 pb-1.5 lg:-me-10"
        className="mt-3 ps-1.5 [&>*:last-child]:me-4"
      >
        {children}
      </CarouselContent>
    </Carousel>
  );
}
