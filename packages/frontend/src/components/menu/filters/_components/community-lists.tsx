import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, Heart, Search } from 'lucide-react';
import { Modal } from '@aiostreams/ui/modal';
import { Button } from '@aiostreams/ui/button';
import { TextInput } from '@aiostreams/ui/text-input';
import { useStatus } from '@/context/status';
import {
  browseCommunity,
  communityOf,
  countInstall,
  itemPage,
  syncUrl,
} from '@/lib/community';

/** Lists shared on the community site, added to a slot by their sync URL. */
export function CommunityListsModal({
  open,
  onOpenChange,
  kind,
  added,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: 'regexes' | 'expressions';
  added: string[];
  onAdd: (url: string) => boolean;
}) {
  const community = communityOf(useStatus().status);
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 300);
    return () => clearTimeout(timer);
  }, [typed]);
  const lists = useQuery({
    queryKey: ['community', kind, community?.base, community?.tag, search],
    queryFn: () =>
      browseCommunity(community!, { kind, q: search || undefined }),
    enabled: open && !!community,
    staleTime: 5 * 60_000,
  });
  if (!community) return null;
  const noun = kind === 'regexes' ? 'regex lists' : 'expression lists';
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={`Community ${noun}`}
      description="Each one is added as a synced URL, so it follows the list's reviewed updates. Vouched lists work for everyone on instances that trust the community site."
      contentClass="max-w-2xl"
    >
      <div className="space-y-3">
        <TextInput
          value={typed}
          onValueChange={setTyped}
          placeholder="Search by name, summary or author"
          leftIcon={<Search className="w-4 h-4" />}
        />
        {lists.isPending ? (
          <p className="text-sm text-gray-500 text-center py-6">Loading...</p>
        ) : lists.isError ? (
          <p className="text-sm text-gray-500 text-center py-6">
            The community site didn't answer. Try again in a moment.
          </p>
        ) : lists.data.items.length === 0 ? (
          <p className="text-sm text-gray-500 text-center py-6">
            Nothing shared for this version yet.
          </p>
        ) : (
          <ul className="max-h-[50vh] overflow-y-auto divide-y divide-gray-800 rounded-md border border-gray-800">
            {lists.data.items.map((card) => {
              const url = syncUrl(community, card.id);
              const isAdded = added.includes(url);
              return (
                <li key={card.id} className="flex items-start gap-3 p-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="flex items-center gap-1.5 text-sm font-medium">
                      {card.name}
                      {card.vouched && (
                        <BadgeCheck
                          className="w-4 h-4 text-[--brand]"
                          aria-label="Vouched"
                        />
                      )}
                    </p>
                    <p className="text-xs text-[--muted] line-clamp-2">
                      {card.summary}
                    </p>
                    <p className="flex items-center gap-3 text-xs text-gray-500">
                      {card.author && (
                        <span>
                          by {card.author.displayName || card.author.handle}
                        </span>
                      )}
                      <a
                        href={itemPage(community, card)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 hover:text-gray-300"
                      >
                        <Heart className="w-3 h-3" />
                        {card.likes}
                      </a>
                    </p>
                  </div>
                  <Button
                    size="sm"
                    intent={isAdded ? 'gray-outline' : 'primary-subtle'}
                    disabled={isAdded}
                    onClick={() => {
                      if (onAdd(url)) countInstall(community, card.id);
                    }}
                  >
                    {isAdded ? 'Added' : 'Add'}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-xs text-[--muted]">
          Made your own?{' '}
          <a
            href={`${community.base}/submit`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[--brand] hover:underline"
          >
            Share it on the community site
          </a>
          .
        </p>
      </div>
    </Modal>
  );
}
