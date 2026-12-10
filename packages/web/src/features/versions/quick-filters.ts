import React from 'react';
import { t } from '@lingui/core/macro';
import { usePackItems, type PackReader } from '@/lib/packs';
import { settings, useSetting } from '@/lib/settings';
import { readQuickFilterData, type QuickFilter } from '@/lib/versions';

export const QUICK_FILTER_PACKS: PackReader<QuickFilter> = {
  kind: 'quickfilters',
  read: readQuickFilterData,
  empty: () => t`There are no quick filters this app can read at that address.`,
};

/** Your own quick filters, then each linked pack's. */
export function useQuickFilters(): QuickFilter[] {
  const [{ links, filters }] = useSetting(settings.playback.quickFilters);
  const packs = usePackItems(QUICK_FILTER_PACKS, links);
  return React.useMemo(() => [...filters, ...packs], [filters, packs]);
}
