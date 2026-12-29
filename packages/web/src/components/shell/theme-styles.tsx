import React from 'react';
import { createPortal } from 'react-dom';
import { t } from '@lingui/core/macro';
import { useQueries } from '@tanstack/react-query';
import { toast } from '@/lib/toast';
import { themeVariables } from '@aiostreams/ui/utils/palette';
import {
  settings,
  useSetting,
  CUSTOM_CSS_OFF,
  type CssItem,
} from '@/lib/settings';
import { useServerInfo, useSharedServerInfo } from '@/lib/jellyfin/server-info';
import { clearArtBackground } from '@/lib/artwork/background';
import { appTag } from '@/lib/community';
import { checkCssItems, loadCss, storedCss } from '@/lib/css-items';
import { storage } from '@/lib/storage';

const CHECKED_KEY = 'aiostreams-web-css-items-checked';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Each item's CSS, in order; an item without its exact CSS yet adds nothing. */
function useItemCss(items: CssItem[], community: string | null): string[] {
  const on = items.filter((item) => item.on);
  const results = useQueries({
    queries: on.map((item) => ({
      queryKey: ['css-item', item.hash],
      queryFn: () => loadCss(item, community),
      initialData: storedCss(item.hash) ?? undefined,
      // An answer made before the community site is known would be kept for good.
      enabled: item.kind !== 'community' || !!community,
      staleTime: Infinity,
      gcTime: Infinity,
      retry: 1,
    })),
  });
  return results.flatMap((result) => (result.data ? [result.data] : []));
}

/** Switches off community CSS that staff took down; updates wait for the settings page. */
function useTakedownCheck(
  items: CssItem[],
  setItems: (next: CssItem[]) => void
) {
  const server = useSharedServerInfo();
  React.useEffect(() => {
    const fromSite = items.filter(
      (item) => item.kind === 'community' && item.on
    );
    if (!server.community || !fromSite.length) return;
    if (Date.now() - (storage.get<number>(CHECKED_KEY) ?? 0) < DAY_MS) return;
    storage.set(CHECKED_KEY, Date.now());
    void checkCssItems(fromSite, server.community, appTag(server.tag))
      .then((updates) => {
        const removed = items.filter(
          (item) => updates.get(item.ref)?.kind === 'removed'
        );
        if (!removed.length) return;
        setItems(
          items.map((item) =>
            removed.includes(item) ? { ...item, on: false } : item
          )
        );
        for (const { name } of removed)
          toast(t`${name} was taken down from the community site, so it's off`);
      })
      .catch(() => undefined);
  }, [items, server.community, server.tag, setItems]);
}

/** Last on the page, so the user's colours and CSS win ties. */
export function ThemeStyles() {
  const [colors] = useSetting(settings.theme.colors);
  const [css] = useSetting(settings.theme.customCss);
  const [items, setItems] = useSetting(settings.theme.cssItems);
  const [blurSpoilers] = useSetting(settings.interface.blurSpoilers);
  const [artPages] = useSetting(settings.theme.artBackground);
  const server = useSharedServerInfo();
  const itemCss = useItemCss(items, server.community);
  useTakedownCheck(items, setItems);
  const artOff = !artPages.length;
  React.useEffect(() => {
    if (artOff) clearArtBackground();
  }, [artOff]);
  React.useEffect(() => {
    document.documentElement.toggleAttribute(
      'data-blur-spoilers',
      blurSpoilers
    );
  }, [blurSpoilers]);
  const vars = React.useMemo(
    () =>
      Object.entries(themeVariables(colors))
        .map(([name, value]) => `${name}: ${value};`)
        .join(' '),
    [colors]
  );
  return createPortal(
    <>
      {vars && <style data-ui="theme-colors">{`:root { ${vars} }`}</style>}
      {!CUSTOM_CSS_OFF &&
        itemCss.map((text, i) => (
          <style key={i} data-ui="css-item">
            {text}
          </style>
        ))}
      {css && !CUSTOM_CSS_OFF && <style data-ui="custom-css">{css}</style>}
    </>,
    document.body
  );
}

/** The server's CSS, in the head so the user's own after it wins ties. */
export function ServerStyles() {
  const { css } = useServerInfo();
  const [on] = useSetting(settings.theme.serverCss);
  if (!css || !on || CUSTOM_CSS_OFF) return null;
  return createPortal(<style data-ui="server-css">{css}</style>, document.head);
}
