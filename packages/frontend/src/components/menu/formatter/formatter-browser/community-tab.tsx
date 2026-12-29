import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Heart, Search, Share2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import type { FormatterDefinition } from '../../../../../../core/src/utils/formatter-definitions';
import { useUserData } from '@/context/userData';
import { useStatus } from '@/context/status';
import {
  browseCommunity,
  communityOf,
  communityTags,
  countInstall,
  itemPage,
  shareToCommunity,
  type CommunityCard,
} from '@/lib/community';
import { POPUP_BLOCKED } from '@/lib/templates/share';
import { Button } from '@aiostreams/ui/button';
import { TextInput } from '@aiostreams/ui/text-input';
import { cn } from '@aiostreams/ui/core/styling';
import { getTemplates } from '../templates';
import { FormatterCard } from './formatter-card';
import { useCardPreviews } from './use-card-previews';

export interface CommunityTabProps {
  enabled: boolean;
  onInstall: (
    name: string,
    definition: FormatterDefinition,
    from: { id: string; version: string | null }
  ) => void;
}

const NO_CARDS: CommunityCard[] = [];

export function CommunityTab({ enabled, onInstall }: CommunityTabProps) {
  const { userData } = useUserData();
  const { status } = useStatus();
  const community = communityOf(status);
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 300);
    return () => clearTimeout(timer);
  }, [typed]);

  const items = useQuery({
    queryKey: [
      'community',
      'formatter',
      community?.base,
      community?.tag,
      search,
      tag,
    ],
    queryFn: () =>
      browseCommunity(community!, {
        kind: 'formatter',
        q: search || undefined,
        tags: tag ?? undefined,
      }),
    enabled: enabled && !!community,
    staleTime: 5 * 60_000,
  });
  const tags = useQuery({
    queryKey: ['community-tags', 'formatter', community?.base],
    queryFn: () => communityTags(community!, 'formatter'),
    enabled: enabled && !!community,
    staleTime: 10 * 60_000,
  });

  // Stable fallback: a fresh `[]` per render would re-fire the preview effect.
  const cards = items.data?.items ?? NO_CARDS;
  const definitions = useMemo(() => {
    const out: Record<string, FormatterDefinition> = {};
    for (const card of cards) {
      if (card.formatter) out[`community:${card.id}`] = card.formatter;
    }
    return out;
  }, [cards]);
  const previews = useCardPreviews(definitions, enabled);

  if (!community) {
    return (
      <p className="text-sm text-gray-500 text-center py-8">
        The community site is turned off on this instance.
      </p>
    );
  }

  const share = () => {
    const opened = shareToCommunity(community, {
      kind: 'formatter',
      payload: getTemplates(userData),
    });
    if (!opened) toast.error(POPUP_BLOCKED);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-[--muted] flex-1 min-w-[12rem]">
          Shared on the community site, and reviewed there before they're
          listed.
        </p>
        <Button
          size="sm"
          intent="primary-subtle"
          leftIcon={<Share2 className="w-4 h-4" />}
          onClick={share}
        >
          Share current formatter
        </Button>
      </div>

      <div className="space-y-2">
        <TextInput
          value={typed}
          onValueChange={setTyped}
          placeholder="Search by name, summary or author"
          leftIcon={<Search className="w-4 h-4" />}
          className="text-sm"
        />
        {(tags.data?.length ?? 0) > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {tags.data!.slice(0, 24).map(({ tag: t }) => (
              <button
                key={t}
                type="button"
                onClick={() => setTag(tag === t ? null : t)}
                className={cn(
                  'text-xs px-2 py-0.5 rounded-full border transition-colors',
                  tag === t
                    ? 'border-[--brand] bg-brand/10 text-[--brand]'
                    : 'bg-gray-800/60 border-gray-700 text-gray-300 hover:border-gray-500'
                )}
              >
                {t}
              </button>
            ))}
          </div>
        )}
      </div>

      {items.isPending ? (
        <p className="text-sm text-gray-500 text-center py-8">Loading...</p>
      ) : items.isError ? (
        <p className="text-sm text-gray-500 text-center py-8">
          The community site didn't answer. Try again in a moment.
        </p>
      ) : cards.length === 0 ? (
        <p className="text-sm text-gray-500 text-center py-8">
          {search || tag
            ? 'No formatters match this filter.'
            : 'Nothing shared for this version yet.'}
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[560px] overflow-y-auto pr-2">
          {cards.map((card) => (
            <FormatterCard
              key={card.id}
              title={card.name}
              description={card.summary}
              preview={previews[`community:${card.id}`]}
              badge={
                card.version ? (
                  <span className="text-xs px-2 py-0.5 rounded border whitespace-nowrap bg-gray-800 text-gray-400 border-gray-700">
                    v{card.version}
                  </span>
                ) : undefined
              }
              tags={card.tags}
              actions={
                <>
                  <Button
                    size="sm"
                    intent="primary-subtle"
                    disabled={!card.formatter}
                    onClick={() => {
                      if (!card.formatter) return;
                      onInstall(card.name, card.formatter, {
                        id: card.id,
                        version: card.version,
                      });
                      countInstall(community, card.id);
                    }}
                  >
                    Install
                  </Button>
                  {card.author && (
                    <span className="text-xs text-[--muted] truncate">
                      by {card.author.displayName || card.author.handle}
                    </span>
                  )}
                  <a
                    href={itemPage(community, card)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ml-auto flex items-center gap-1 text-xs text-[--muted] hover:text-gray-300"
                  >
                    <Heart className="w-3.5 h-3.5" />
                    {card.likes}
                  </a>
                </>
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
