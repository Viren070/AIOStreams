import React from 'react';
import type { IconType } from 'react-icons';
import { LuExternalLink } from 'react-icons/lu';
import {
  SiAnilist,
  SiImdb,
  SiKitsu,
  SiMyanimelist,
  SiThemoviedatabase,
  SiTrakt,
} from 'react-icons/si';
import { IconButton } from '@aiostreams/ui/button';
import { Tooltip } from '@aiostreams/ui/tooltip';
import { currentHost } from '@/lib/hosts';
import { AnidbIcon, TvdbIcon } from '@/components/brand-icons';
import { Anchor } from '@/components/anchor';

const ICONS: Record<string, IconType> = {
  imdb: SiImdb,
  tmdb: SiThemoviedatabase,
  trakt: SiTrakt,
  anilist: SiAnilist,
  myanimelist: SiMyanimelist,
  kitsu: SiKitsu,
  thetvdb: TvdbIcon,
  anidb: AnidbIcon,
};

type Links = { Name?: string | null; Url?: string | null }[] | null | undefined;

export function shownLinks(links: Links) {
  // A TV has no browser to open them in.
  if (currentHost().tv) return [];
  return (links ?? []).filter(
    (link): link is { Name: string; Url: string } => !!link.Name && !!link.Url
  );
}

export const ExternalLinks = React.memo(function ExternalLinks({
  links,
}: {
  links: Links;
}) {
  const usable = shownLinks(links);
  if (!usable.length) return null;
  return (
    <div
      data-ui="external-links"
      className="flex flex-wrap items-center gap-0.5"
    >
      {usable.map((link) => {
        const Icon = ICONS[link.Name.toLowerCase()] ?? LuExternalLink;
        return (
          <Tooltip
            key={link.Url}
            trigger={
              <Anchor
                data-ui="external-link"
                data-name={link.Name.toLowerCase()}
                href={link.Url}
                target="_blank"
                rel="noreferrer"
                aria-label={link.Name}
              >
                <IconButton
                  size="sm"
                  intent="gray-link"
                  className="px-1.5"
                  icon={<Icon className="text-xl" />}
                  tabIndex={-1}
                />
              </Anchor>
            }
          >
            {link.Name}
          </Tooltip>
        );
      })}
    </div>
  );
});
