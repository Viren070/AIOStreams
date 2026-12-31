import React from 'react';
import { t } from '@lingui/core/macro';
import { cn } from '@aiostreams/ui/core/styling';
import {
  compileBadges,
  readBadges,
  type Badge,
  type BadgeLook,
  type CompiledBadge,
} from '@/lib/badges';
import { usePackItems, type PackReader } from '@/lib/packs';
import { settings, useSetting } from '@/lib/settings';

export const BADGE_PACKS: PackReader<Badge> = {
  kind: 'badges',
  read: (data) => readBadges(data) ?? [],
  empty: () => t`There are no badges this app can read at that address.`,
};

/** Your own badges, then each linked pack's, ready to match. */
export function useBadges(): CompiledBadge[] {
  const [{ links, badges }] = useSetting(settings.playback.badges);
  const packs = usePackItems(BADGE_PACKS, links);
  return React.useMemo(
    () => compileBadges([...badges, ...packs]),
    [badges, packs]
  );
}

export function BadgeChip({
  badge,
  className,
}: {
  badge: BadgeLook;
  className?: string;
}) {
  const [broken, setBroken] = React.useState(false);
  const image = broken ? undefined : badge.image;
  return (
    <span
      data-ui="version-badge"
      className={cn(
        'inline-flex h-[1.375rem] flex-none items-center rounded-md border px-1.5 text-[0.6875rem] font-semibold leading-none',
        image ? 'border-transparent' : 'border-white/60 text-white',
        className
      )}
      style={{
        color: badge.color,
        backgroundColor: badge.background,
        borderColor: badge.border,
      }}
    >
      {image ? (
        <img
          src={image}
          alt={badge.label}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className="block max-h-4 w-auto max-w-[5.5rem] object-contain"
        />
      ) : (
        badge.label
      )}
    </span>
  );
}
