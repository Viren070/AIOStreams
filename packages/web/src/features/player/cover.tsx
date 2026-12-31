import React from 'react';
import { cn } from '@aiostreams/ui/core/styling';
import { useSession } from '@/lib/jellyfin/session';
import { backdropUrl, logoUrl } from '@/lib/artwork/urls';
import { useSavedSrc } from '@/lib/cache/images';
import { itemSubtitle, itemTitle } from '@/lib/format';
import { CachedImage } from '@/components/cached-image';
import type { BaseItemDto } from '@/lib/jellyfin/types';

/**
 * What shows from the click until the first frame: the title's logo over its
 * backdrop, which fades out over the video once it plays. Gone once faded, so
 * nothing animates over playback.
 */
export function Cover({
  item,
  hidden = false,
  status,
}: {
  item?: BaseItemDto;
  hidden?: boolean;
  status?: string;
}) {
  const { client } = useSession();
  const [gone, setGone] = React.useState(false);
  const [failedBackdrop, setFailedBackdrop] = React.useState<string>();
  React.useEffect(() => {
    if (!hidden) setGone(false);
  }, [hidden]);
  if (gone) return null;

  const backdrop = item ? backdropUrl(client, item, { maxWidth: 1920 }) : null;
  const logo = item ? logoUrl(client, item) : null;
  const title = item ? itemTitle(item) : '';
  const detail = item?.Type === 'Episode' ? itemSubtitle(item) : '';
  return (
    <div
      data-ui="player-cover"
      data-hidden={hidden || undefined}
      className={cn(
        'fixed inset-0 overflow-hidden bg-black transition-opacity duration-700 ease-out',
        hidden && 'pointer-events-none opacity-0'
      )}
      onTransitionEnd={(e) => {
        if (hidden && e.target === e.currentTarget) setGone(true);
      }}
    >
      {backdrop && backdrop !== failedBackdrop && (
        <CachedImage
          key={backdrop}
          data-ui="player-cover-image"
          src={backdrop}
          alt=""
          onError={() => setFailedBackdrop(backdrop)}
          className="absolute inset-0 h-full w-full object-cover opacity-40 will-change-transform motion-safe:[animation:player-cover-drift_40s_ease-out_forwards]"
        />
      )}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_20%,rgb(0_0_0/0.8)_100%)]" />
      <div
        className={cn(
          'absolute inset-0 flex flex-col items-center justify-center gap-4 px-8 transition-transform duration-700 ease-out',
          hidden && 'scale-105'
        )}
      >
        <CoverTitle logo={logo} title={title} />
        {detail && (
          <p
            data-ui="player-cover-detail"
            className="max-w-xl truncate text-center text-sm text-gray-300 sm:text-base"
          >
            {detail}
          </p>
        )}
        <div className="relative mt-4">
          <div
            data-ui="player-cover-bar"
            className="relative h-0.5 w-40 overflow-hidden rounded-full bg-white/15"
          >
            <div className="absolute inset-y-0 w-1/3 rounded-full bg-white/80 [animation:player-cover-sweep_1.4s_ease-in-out_infinite]" />
          </div>
          <p
            data-ui="player-cover-status"
            role="status"
            className="absolute left-1/2 top-full mt-4 w-max max-w-[80vw] -translate-x-1/2 text-center text-sm text-gray-300 sm:text-base"
          >
            {status}
          </p>
        </div>
      </div>
    </div>
  );
}

/** Show the title while its logo loads, or if it fails. */
function CoverTitle({ logo, title }: { logo: string | null; title: string }) {
  // The cache can replace the displayed URL even when the requested logo is unchanged.
  const src = useSavedSrc(logo ?? undefined, true);
  const [loaded, setLoaded] = React.useState<string>();
  const ready = !!src && loaded === src;
  // An image held by the previous page can be ready before its load event.
  const held = React.useCallback(
    (image: HTMLImageElement | null) => {
      if (image)
        setLoaded(image.complete && image.naturalWidth ? src : undefined);
    },
    [src]
  );
  return (
    <>
      {src && (
        <img
          key={src}
          ref={held}
          data-ui="player-cover-logo"
          src={src}
          alt={title}
          onLoad={() => setLoaded(src)}
          onError={() => setLoaded(undefined)}
          className={cn(
            'max-h-[26vh] w-auto max-w-[min(70vw,32rem)] object-contain drop-shadow-[0_4px_24px_rgb(0_0_0/0.6)]',
            !ready && 'invisible absolute'
          )}
        />
      )}
      {!ready && title && (
        <p
          data-ui="player-cover-title"
          className="max-w-3xl text-balance text-center text-3xl font-semibold drop-shadow-lg sm:text-5xl"
        >
          {title}
        </p>
      )}
    </>
  );
}
