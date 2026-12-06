import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { Button } from '@aiostreams/ui/button';
import { TextInput } from '@aiostreams/ui/text-input';
import { CommunityBrowser } from '@/features/community/browser';
import { communityItemId, syncUrl, useCommunity } from '@/lib/community';
import {
  addPackLink,
  isAddress,
  usePackNames,
  usePacks,
  type PackReader,
} from '@/lib/packs';
import { OrderedList } from './common';

/** Linked packs of one kind, each following its author's changes. */
export function PackList<T>({
  reader,
  links,
  onChange,
  count,
  browseTitle,
}: {
  reader: PackReader<T>;
  links: string[];
  onChange: (links: string[]) => void;
  /** A pack's size, such as "12 badges". */
  count: (n: number) => string;
  browseTitle: string;
}) {
  const { base } = useCommunity();
  const packs = usePacks(reader, links);
  const names = usePackNames(links);
  const [address, setAddress] = React.useState('');
  const [browsing, setBrowsing] = React.useState(false);
  const browse = React.useRef<HTMLButtonElement>(null);
  const addAddress = () => {
    if (!isAddress(address)) return;
    onChange(addPackLink(links, address, base));
    setAddress('');
  };
  const detail = (url: string) => {
    const pack = packs[links.indexOf(url)];
    if (!pack || pack.isPending) return t`Loading…`;
    if (pack.error)
      return <span className="text-red-300">{pack.error.message}</span>;
    return count(pack.data?.length ?? 0);
  };
  return (
    <div className="space-y-2">
      <OrderedList
        ui="packs"
        items={links}
        keyOf={(url) => url}
        nameOf={(url) => names.get(url) ?? url}
        detail={detail}
        fallbackFocus={browse}
        onChange={onChange}
      />
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <TextInput
            aria-label={t`Pack address`}
            placeholder="https://"
            value={address}
            onValueChange={setAddress}
            onKeyDown={(e) => e.key === 'Enter' && addAddress()}
          />
        </div>
        <Button
          intent="white"
          className="rounded-full"
          disabled={!isAddress(address)}
          onClick={addAddress}
        >
          <Trans>Add</Trans>
        </Button>
      </div>
      {base && (
        <>
          <Button
            ref={browse}
            size="sm"
            intent="gray-outline"
            className="rounded-full max-sm:w-full"
            onClick={() => setBrowsing(true)}
          >
            <Trans>Browse the community</Trans>
          </Button>
          <CommunityBrowser
            open={browsing}
            onOpenChange={setBrowsing}
            kind={reader.kind}
            title={browseTitle}
            added={(id) =>
              links.some((url) => communityItemId(url, base) === id)
            }
            onAdd={(card) =>
              onChange(addPackLink(links, syncUrl(base, card.id), base))
            }
          />
        </>
      )}
    </div>
  );
}
