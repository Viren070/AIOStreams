import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from '@/lib/toast';
import { BasicField } from '@aiostreams/ui/basic-field';
import { Button } from '@aiostreams/ui/button';
import { Modal } from '@aiostreams/ui/modal';
import { Switch } from '@/components/switch';
import { TextInput } from '@aiostreams/ui/text-input';
import { Anchor } from '@/components/anchor';
import { communityItemId, useCommunity } from '@/lib/community';
import {
  checkCssItems,
  communityCssItem,
  fetchUpdate,
  pruneStoredCss,
  urlCssItem,
  type CssUpdate,
} from '@/lib/css-items';
import { currentHost } from '@/lib/hosts';
import {
  settings,
  useSetting,
  MAX_CSS_ITEMS,
  type CssItem,
} from '@/lib/settings';
import { CommunityBrowser } from '@/features/community/browser';
import { OrderedList } from './common';

type Update = Extract<CssUpdate, { kind: 'update' }>;

function confirmTitle(
  confirming: { item: CssItem; update: Update } | null
): string {
  if (!confirming) return '';
  const name = confirming.item.name;
  const version = confirming.update.next.version ?? '';
  return confirming.item.kind === 'community'
    ? t`Update ${name} to version ${version}?`
    : t`Use the changed ${name}?`;
}

export function CssItems() {
  const [items, setItems] = useSetting(settings.theme.cssItems);
  const { base: community, tag } = useCommunity();
  const [browsing, setBrowsing] = React.useState(false);
  const [address, setAddress] = React.useState('');
  const [confirming, setConfirming] = React.useState<{
    item: CssItem;
    update: Update;
  } | null>(null);
  const browse = React.useRef<HTMLButtonElement>(null);
  const save = (next: CssItem[]) => {
    setItems(next);
    pruneStoredCss(next);
  };
  const updates = useQuery({
    queryKey: [
      'css-item-updates',
      community,
      tag,
      items.map((i) => `${i.ref}@${i.hash}`).join(' '),
    ],
    queryFn: () => checkCssItems(items, community, tag),
    enabled: items.length > 0,
    staleTime: 5 * 60_000,
  });
  const removed = items.filter(
    (item) => item.on && updates.data?.get(item.ref)?.kind === 'removed'
  );
  React.useEffect(() => {
    if (!removed.length) return;
    save(
      items.map((item) =>
        removed.includes(item) ? { ...item, on: false } : item
      )
    );
    for (const { name } of removed)
      toast(t`${name} was taken down from the community site, so it's off`);
  }, [updates.data]);
  const add = (item: CssItem) =>
    save(
      [...items.filter((i) => i.ref !== item.ref), item].slice(-MAX_CSS_ITEMS)
    );
  const addUrl = useMutation({
    mutationFn: () => {
      const url = address.trim();
      const id = community ? communityItemId(url, community) : null;
      return community && id
        ? communityCssItem(community, { id }, tag)
        : urlCssItem(url);
    },
    onSuccess: (item) => {
      add(item);
      setAddress('');
    },
    onError: () =>
      toast.error(
        t`Couldn't read CSS from that address. Its host has to allow other sites to read the file.`
      ),
  });
  const apply = useMutation({
    mutationFn: (update: Update) => fetchUpdate(update.next, community),
    onSuccess: (next) => {
      save(items.map((item) => (item.ref === next.ref ? next : item)));
      setConfirming(null);
    },
    onError: () =>
      toast.error(t`Couldn't fetch the update. Try again in a moment.`),
  });
  const detail = (item: CssItem) => {
    const update = updates.data?.get(item.ref);
    const version = item.version ?? '';
    const source =
      item.kind === 'community'
        ? t`Community, version ${version}`
        : (() => {
            try {
              return new URL(item.ref).hostname;
            } catch {
              return item.ref;
            }
          })();
    if (update?.kind === 'removed')
      return t`Taken down from the community site`;
    if (update?.kind !== 'update') return source;
    const next = update.next.version ?? '';
    return item.kind === 'community'
      ? t`${source} · version ${next} is out`
      : t`${source} · the file changed`;
  };
  return (
    <BasicField
      label={t`CSS from the community or an address`}
      help={t`Applied in this order, under your own CSS. Updates wait until you apply them.`}
    >
      <OrderedList
        ui="css-items"
        items={items}
        keyOf={(item) => item.ref}
        nameOf={(item) => item.name}
        detail={detail}
        fallbackFocus={browse}
        onChange={save}
        controls={(item) => {
          const update = updates.data?.get(item.ref);
          const name = item.name;
          return (
            <>
              {update?.kind === 'update' && (
                <Button
                  size="sm"
                  intent="white"
                  className="shrink-0 rounded-full"
                  onClick={() => setConfirming({ item, update })}
                >
                  <Trans>Update</Trans>
                </Button>
              )}
              <Switch
                size="sm"
                aria-label={t`Use ${name}`}
                value={item.on}
                onValueChange={(on) =>
                  save(
                    items.map((i) => (i.ref === item.ref ? { ...i, on } : i))
                  )
                }
              />
            </>
          );
        }}
      />
      {items.length < MAX_CSS_ITEMS && (
        <div className="space-y-2">
          {community && (
            <Button
              ref={browse}
              size="sm"
              intent="gray-outline"
              className="rounded-full max-sm:w-full"
              onClick={() => setBrowsing(true)}
            >
              <Trans>Browse the community</Trans>
            </Button>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (/^https:\/\/\S+$/.test(address.trim())) addUrl.mutate();
            }}
          >
            <TextInput
              value={address}
              onValueChange={setAddress}
              placeholder="https://"
              aria-label={t`Address of a CSS file`}
              className="min-w-0 flex-1"
            />
            <Button
              type="submit"
              size="sm"
              intent="gray-outline"
              className="shrink-0 rounded-full"
              loading={addUrl.isPending}
              disabled={!/^https:\/\/\S+$/.test(address.trim())}
            >
              <Trans>Add</Trans>
            </Button>
          </form>
        </div>
      )}
      {community && (
        <CommunityBrowser
          open={browsing}
          onOpenChange={setBrowsing}
          kind="css"
          title={t`CSS from the community`}
          added={(id) => items.some((item) => item.ref === id)}
          onAdd={async (card) =>
            add(await communityCssItem(community, card, tag))
          }
        />
      )}
      <Modal
        data-ui="dialog"
        data-name="css-update"
        open={!!confirming}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={confirmTitle(confirming)}
      >
        {confirming && (
          <div className="space-y-4">
            {confirming.item.kind === 'community' ? (
              <>
                {confirming.update.major && (
                  <p className="text-sm">
                    <Trans>
                      A new major version can change how it looks a lot.
                    </Trans>
                  </p>
                )}
                {confirming.update.changelog && (
                  <p className="max-h-60 overflow-y-auto whitespace-pre-wrap text-sm text-[--muted]">
                    {confirming.update.changelog}
                  </p>
                )}
                {community && !currentHost().tv && (
                  <Anchor
                    href={`${community}/i/${confirming.item.ref}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm hover:underline"
                  >
                    <Trans>See what changed on the community site</Trans>
                  </Anchor>
                )}
              </>
            ) : (
              <p className="text-sm text-[--muted]">
                <Trans>
                  The file at this address changed since you added it.
                </Trans>
              </p>
            )}
            <div className="flex gap-3">
              <Button
                intent="gray-outline"
                className="flex-1 rounded-full"
                onClick={() => setConfirming(null)}
              >
                <Trans>Not now</Trans>
              </Button>
              <Button
                intent="white"
                className="flex-1 rounded-full"
                loading={apply.isPending}
                onClick={() => apply.mutate(confirming.update)}
              >
                <Trans>Update</Trans>
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </BasicField>
  );
}
