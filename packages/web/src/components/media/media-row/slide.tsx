import React from 'react';
import { CarouselAnatomy } from '@aiostreams/ui/carousel';
import { cn } from '@aiostreams/ui/core/styling';
import { Skeleton } from '@aiostreams/ui/skeleton';
import { fadeIn } from '@/components/media/fade-in';

/**
 * Each shape's card width, narrowed where a box sets `--row-card-h` so its
 * artwork, caption and the slide's padding fit that height.
 */
export const ITEM_WIDTH = {
  poster:
    'basis-[9rem] sm:basis-[10.5rem] lg:basis-[11.5rem] 2xl:basis-[12.5rem] max-w-[calc((var(--row-card-h,100vh)-var(--poster-text))*2/3+1rem)]',
  square:
    'basis-[10rem] sm:basis-[11.5rem] lg:basis-[12.5rem] max-w-[calc(var(--row-card-h,100vh)-var(--poster-text)+1rem)]',
  wide: 'basis-[16rem] sm:basis-[18rem] lg:basis-[20rem] 2xl:basis-[22rem] max-w-[calc((var(--row-card-h,100vh)-3.25rem)*16/9+1rem)]',
};

const SKELETON_SHAPE = {
  poster: 'aspect-[2/3]',
  square: 'aspect-square',
  wide: 'aspect-video',
};

export type RowShape = keyof typeof ITEM_WIDTH;

const slideClasses = new Map<string, string>();

function slideClass(width: string): string {
  let merged = slideClasses.get(width);
  if (!merged)
    slideClasses.set(
      width,
      (merged = cn(CarouselAnatomy.item({ gap: 'md' }), width))
    );
  return merged;
}

/**
 * A row's card, as Embla's slide or a TV row's. Left alone as the row renders
 * again, as a long row has hundreds.
 */
export const Slide = React.memo(function Slide({
  className,
  fade,
  children,
}: {
  className: string;
  /** Where the card is among those fading in. */
  fade?: number;
  children?: React.ReactNode;
}) {
  return (
    <div
      role="group"
      aria-roledescription="slide"
      aria-hidden={children ? undefined : true}
      data-ui="media-row-item"
      className={slideClass(className)}
    >
      {children && (
        <div {...(fade === undefined ? {} : fadeIn(fade))}>{children}</div>
      )}
    </div>
  );
});

export function Placeholder({
  shape,
  still,
}: {
  shape: RowShape;
  still: boolean;
}) {
  return (
    <Skeleton
      data-focus-frame
      className={cn(
        'h-auto w-full rounded-xl',
        SKELETON_SHAPE[shape],
        still && 'animate-none'
      )}
    />
  );
}
