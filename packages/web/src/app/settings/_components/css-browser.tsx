import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { LuHeart } from 'react-icons/lu';
import { Modal } from '@aiostreams/ui/modal';
import { Button } from '@aiostreams/ui/button';
import { TextInput } from '@aiostreams/ui/text-input';
import { LoadingSpinner } from '@aiostreams/ui/loading-spinner';
import {
  browseCommunity,
  communityMedia,
  type CommunityCard,
} from '@/lib/community';
import { communityCssItem } from '@/lib/css-items';
import type { CssItem } from '@/lib/settings';

export function CssBrowser({
  open,
  onOpenChange,
  community,
  tag,
  added,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  community: string;
  tag: string | null;
  added: (id: string) => boolean;
  onAdd: (item: CssItem) => void;
}) {
  const [typed, setTyped] = React.useState('');
  const [search, setSearch] = React.useState('');
  const list = useQuery({
    queryKey: ['community-css', community, tag, search],
    queryFn: () => browseCommunity(community, { kind: 'css', q: search, tag }),
    enabled: open,
    staleTime: 5 * 60_000,
  });
  const add = useMutation({
    mutationFn: (card: CommunityCard) => communityCssItem(community, card, tag),
    onSuccess: (item) => {
      onAdd(item);
      const name = item.name;
      toast.success(t`${name} added`);
    },
    onError: () => toast.error(t`Couldn't add it. Try again in a moment.`),
  });
  return (
    <Modal
      data-ui="dialog"
      data-name="css-browser"
      open={open}
      onOpenChange={onOpenChange}
      title={t`CSS from the community`}
      contentClass="max-w-3xl"
    >
      <div className="space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(typed.trim());
          }}
        >
          <TextInput
            value={typed}
            onValueChange={setTyped}
            placeholder={t`Search names, summaries and authors`}
            aria-label={t`Search`}
          />
        </form>
        {list.isPending ? (
          <div className="flex justify-center py-8">
            <LoadingSpinner />
          </div>
        ) : list.isError ? (
          <p className="text-sm text-[--muted]">
            <Trans>
              The community site didn't answer. Try again in a moment.
            </Trans>
          </p>
        ) : list.data.items.length === 0 ? (
          <p className="text-sm text-[--muted]">
            <Trans>Nothing here runs on this version of the app yet.</Trans>
          </p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {list.data.items.map((card) => {
              const isAdded = added(card.id);
              return (
                <li
                  key={card.id}
                  className="overflow-hidden rounded-xl bg-[--subtle]"
                >
                  {card.screenshot && (
                    <img
                      src={communityMedia(community, card.screenshot)}
                      alt=""
                      loading="lazy"
                      className="aspect-video w-full object-cover"
                    />
                  )}
                  <div className="space-y-2 p-3">
                    <div>
                      <p className="font-semibold">{card.name}</p>
                      <p className="flex items-center gap-3 text-xs text-[--muted]">
                        {card.author && (
                          <span className="truncate">
                            {card.author.displayName || card.author.handle}
                          </span>
                        )}
                        <span className="flex shrink-0 items-center gap-1">
                          <LuHeart aria-hidden /> {card.likes}
                        </span>
                      </p>
                    </div>
                    <p className="line-clamp-2 text-sm text-[--muted]">
                      {card.summary}
                    </p>
                    <Button
                      size="sm"
                      intent={isAdded ? 'gray-outline' : 'white'}
                      className="rounded-full"
                      disabled={isAdded}
                      loading={add.isPending && add.variables?.id === card.id}
                      onClick={() => add.mutate(card)}
                    >
                      {isAdded ? <Trans>Added</Trans> : <Trans>Add</Trans>}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
