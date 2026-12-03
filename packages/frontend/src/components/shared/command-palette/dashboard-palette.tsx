import React, { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { BiCog } from 'react-icons/bi';
import { DASHBOARD_PAGES, type DashboardPageInfo } from '@/app/dashboard/nav';
import {
  TAB_MANIFEST,
  humanise,
  tabIdForKey,
} from '@/app/dashboard/settings/tabs.config';
import {
  useSettings,
  type SettingsKey,
} from '@/app/dashboard/settings/queries';
import { useDashboardCommandPalette } from '@/context/dashboard-command-palette';
import { buildHaystack, parseQuery, scoreItem, type Haystack } from './scoring';
import { CommandPaletteShell, type CommandPaletteResult } from './shell';

type Target =
  | { kind: 'page'; href: string }
  | { kind: 'settings'; tab: string; field?: string };

interface Indexed {
  id: string;
  label: string;
  trail: string;
  icon: React.ReactNode;
  target: Target;
  haystack: Haystack;
}

const PAGES: DashboardPageInfo[] = Object.values(DASHBOARD_PAGES);

const STATIC_ITEMS: Indexed[] = [
  ...PAGES.map((page) => ({
    id: `page-${page.href}`,
    label: page.title,
    trail: 'Page',
    icon: React.createElement(page.icon),
    target: { kind: 'page', href: page.href } as Target,
    haystack: buildHaystack([page.title, page.href]),
  })),
  ...PAGES.flatMap((page) =>
    (page.sections ?? []).map((section) => ({
      id: `section-${page.href}-${section.id}`,
      label: section.label,
      trail: page.title,
      icon: React.createElement(section.icon),
      target: { kind: 'page', href: `${page.href}/${section.id}` } as Target,
      haystack: buildHaystack([
        section.label,
        section.id,
        page.title,
        `${page.title} ${section.label}`,
      ]),
    }))
  ),
  ...Object.entries(TAB_MANIFEST).map(([section, def]) => ({
    id: `settings-${section}`,
    label: def.label,
    trail: `Settings → ${def.group}`,
    icon: React.createElement(def.icon),
    target: { kind: 'settings', tab: section } as Target,
    haystack: buildHaystack([def.label, section, def.group]),
  })),
];

function indexFields(keys: SettingsKey[]): Indexed[] {
  return keys.map((k) => {
    const parts = k.key.split('.');
    const section = parts[0];
    const tabId = tabIdForKey(k.key);
    const tab = TAB_MANIFEST[tabId];
    const tabLabel = tab?.label ?? humanise(section);
    // Presets alone carries well over a hundred fields, so without the
    // subsection every result there would read the same.
    const subsection = parts.slice(1, -1).map(humanise).join(' → ');
    const base = `Settings → ${tabLabel}`;

    return {
      id: `field-${k.key}`,
      label: k.label,
      trail: subsection ? `${base} → ${subsection}` : base,
      // The tab's own icon, so results from one area read as a block.
      icon: React.createElement(tab?.icon ?? BiCog),
      target: { kind: 'settings', tab: tabId, field: k.key } as Target,
      // Searchable by section and subsection too, so "presets torrentio" finds
      // a field whose own label says neither.
      haystack: buildHaystack(
        [
          k.label,
          k.key,
          k.env,
          tabLabel,
          subsection,
          `${tabLabel} ${k.label}`,
          ...parts.slice(1),
        ],
        [k.description]
      ),
    };
  });
}

export function DashboardCommandPalette() {
  const { isOpen, close } = useDashboardCommandPalette();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const isIdle = deferredQuery.trim().length === 0;

  // Only fetched once the palette is opened
  const { data: settingsData } = useSettings({ enabled: isOpen });

  const fieldItems = useMemo(
    () => indexFields(settingsData?.keys ?? []),
    [settingsData?.keys]
  );

  const go = (target: Target) => {
    close();
    setQuery('');
    switch (target.kind) {
      case 'page':
        navigate({ to: target.href });
        break;
      case 'settings':
        // the page scrolls itself to the field.
        navigate({
          to: '/dashboard/settings',
          search: { tab: target.tab, field: target.field },
          resetScroll: false,
        });
        break;
    }
  };

  const searchResults = useMemo((): CommandPaletteResult[] => {
    if (isIdle) return [];
    const q = parseQuery(deferredQuery);
    const results: CommandPaletteResult[] = [];

    for (const item of [...STATIC_ITEMS, ...fieldItems]) {
      const score = scoreItem(item.haystack, q);
      if (score > 0) {
        results.push({
          id: item.id,
          label: item.label,
          trail: item.trail,
          icon: item.icon,
          score,
          onSelect: () => go(item.target),
        });
      }
    }

    return results.sort((a, b) => b.score - a.score);
  }, [deferredQuery, isIdle, fieldItems]);

  return (
    <CommandPaletteShell
      open={isOpen}
      onClose={() => {
        close();
        setQuery('');
      }}
      label="Dashboard search"
      placeholder="Search dashboard pages, sections, settings…"
      emptyHint="Enter a page or section to search for…"
      query={query}
      onQueryChange={setQuery}
      isIdle={isIdle}
      results={searchResults}
    />
  );
}
