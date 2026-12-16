import React from 'react';
import { Trans } from '@lingui/react/macro';
import { LuChevronDown } from 'react-icons/lu';
import {
  Disclosure,
  DisclosureContent,
  DisclosureItem,
  DisclosureTrigger,
} from '@aiostreams/ui/disclosure';
import { SettingsSearch } from './settings-card';

/**
 * Settings few people need, folded into a card's last row. A search opens it, as the
 * card matches rows by the text they show.
 */
export function SettingsAdvanced({ children }: { children: React.ReactNode }) {
  const words = React.useContext(SettingsSearch);
  const [open, setOpen] = React.useState(false);
  const rows = React.Children.toArray(children).filter(Boolean);
  if (!rows.length) return null;
  return (
    <Disclosure
      type="single"
      collapsible
      value={open || words.length ? 'advanced' : ''}
      onValueChange={(value) => setOpen(value === 'advanced')}
    >
      <DisclosureItem value="advanced">
        <DisclosureTrigger>
          <button
            type="button"
            data-ui="settings-advanced"
            className="group -m-3 flex w-[calc(100%+1.5rem)] items-center gap-3 p-3 text-start text-sm font-semibold focus-visible:!-outline-offset-2"
          >
            <span className="min-w-0 flex-1">
              <Trans>Advanced</Trans>
            </span>
            <LuChevronDown className="flex-none text-[--muted] transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
          </button>
        </DisclosureTrigger>
        <DisclosureContent className="mt-3 flex flex-col gap-3">
          {rows.map((row, i) => (
            <div
              key={i}
              className="-mx-3 border-t-2 border-gray-700/40 px-3 pt-3"
            >
              {row}
            </div>
          ))}
        </DisclosureContent>
      </DisclosureItem>
    </Disclosure>
  );
}
