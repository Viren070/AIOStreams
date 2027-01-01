import React from 'react';
import { t } from '@lingui/core/macro';
import type { SidebarItem } from '@aiostreams/ui/shared/sidebar';
import { cn } from '@aiostreams/ui/core/styling';
import { useMediaQuery } from '@aiostreams/ui/hooks/media-query';
import { GlassSurface } from '@/components/shell/glass-surface';
import { useScrollAway } from '@/components/shell/page-scroll';
import { currentHost } from '@/lib/hosts';
import { useLive } from '@/lib/live-value';
import { columnTop } from './column';
import { NavTab, onBar } from './common';
import { AccountMenu, YouIcon } from './account';

/** A column's tab, as tall as it likes and at the least; the gap between two; and what the pill adds round them. */
const TAB = 48;
const TIGHT_TAB = 44;
const TAB_GAP = 4;
const PILL = 10;
/** Between Back and the pill. */
const BACK_GAP = 8;

export function MobileNav({
  items,
  places,
  menuItems,
  wide,
  named,
}: {
  items: SidebarItem[];
  places: SidebarItem[];
  menuItems: SidebarItem[];
  /** Shown on wide screens too, in place of the sidebar. */
  wide: boolean;
  named: boolean;
}) {
  // Zoomed out, a page may be wide enough for the sidebar instead.
  const sidebar = useMediaQuery('(min-width: 1024px)') && !wide;
  const statusColumn = useLive(currentHost().statusColumn);
  const column = sidebar ? null : statusColumn;
  const nav = React.useRef<HTMLElement>(null);
  const tabs = items.filter(onBar);
  const { tight, fits } = useColumnRoom(nav, !!column, tabs.length);
  const kept = new Set(tabs.slice(0, fits).map((item) => item.id));
  const shown = (item: SidebarItem) => kept.has(item.id);
  const inMenu = [...places.filter((item) => !shown(item)), ...menuItems].some(
    (item) => item.isCurrent
  );
  const shownNames = named && !column;
  // The same height either way, as pages keep the bar's room free.
  const tab = cn(
    'gap-0.5 rounded-full px-1 text-[0.65rem]',
    column
      ? cn('w-11 flex-none justify-center', tight ? 'h-11' : 'h-12')
      : shownNames
        ? 'flex-1 py-1.5'
        : 'w-12 py-3'
  );
  const [away, show] = useScrollAway(nav, true);
  const inColumn = !!column;
  React.useLayoutEffect(() => {
    if (!inColumn) return;
    const { style } = document.documentElement;
    style.setProperty('--nav-bar', '0px');
    return () => void style.removeProperty('--nav-bar');
  }, [inColumn]);
  return (
    <nav
      ref={nav}
      data-ui="mobile-nav"
      data-names={shownNames ? 'shown' : 'hidden'}
      data-column={column?.side}
      data-away={(!column && away) || undefined}
      onFocus={show}
      style={column ? { width: column.width } : undefined}
      className={cn(
        'pointer-events-none fixed z-40 flex',
        column
          ? cn(
              'side-bar-column bottom-[--side-bar-bottom] top-[--side-bar-top] flex-col items-center justify-between',
              column.side === 'left' ? 'left-0' : 'right-0'
            )
          : 'inset-x-0 bottom-0 justify-center px-3 pb-[calc(0.25rem+env(safe-area-inset-bottom))] transition-transform duration-200 ease-out will-change-transform data-[away]:translate-y-full',
        !wide && 'lg:hidden'
      )}
    >
      {column && <div ref={columnTop.set} data-ui="side-bar-top" />}
      <GlassSurface
        className={cn(
          'pointer-events-auto flex items-center gap-1 rounded-full p-1.5',
          column && cn('flex-none flex-col p-1', tight && 'gap-0'),
          shownNames && 'w-full max-w-md'
        )}
      >
        {items.map((item) => {
          const Icon = item.iconType;
          return (
            <NavTab
              key={item.id}
              data-ui="mobile-nav-item"
              data-shown={shown(item) || undefined}
              item={item}
              icon={
                Icon && <Icon className={shownNames ? 'text-xl' : 'text-2xl'} />
              }
              onClick={item.onClick}
              named={shownNames}
              className={tab}
            />
          );
        })}
        <AccountMenu
          side={column ? (column.side === 'left' ? 'right' : 'left') : 'top'}
          align="end"
          sideOffset={12}
          places={places}
          onBar={shown}
          items={menuItems}
          trigger={
            <NavTab
              data-ui="mobile-nav-item"
              aria-label={t`Account`}
              item={{ id: 'account', name: t`You`, isCurrent: inMenu }}
              icon={<YouIcon />}
              named={shownNames}
              className={tab}
            />
          }
        />
      </GlassSurface>
    </nav>
  );
}

/** How many tabs a column has the height for, besides the account's; those left over go in its menu. */
function useColumnRoom(
  nav: React.RefObject<HTMLElement | null>,
  on: boolean,
  tabs: number
) {
  const [height, setHeight] = React.useState(Infinity);
  React.useLayoutEffect(() => {
    const column = nav.current;
    const top = column?.querySelector<HTMLElement>('[data-ui="side-bar-top"]');
    if (!on || !column || !top) return setHeight(Infinity);
    const measure = () => {
      const back = top.offsetHeight;
      setHeight(column.clientHeight - (back && back + BACK_GAP));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(column);
    observer.observe(top);
    return () => observer.disconnect();
  }, [nav, on]);
  const all = tabs + 1;
  const tight = height < all * TAB + (all - 1) * TAB_GAP + PILL;
  return {
    tight,
    fits: tight
      ? Math.max(0, Math.min(all, Math.floor((height - PILL) / TIGHT_TAB)) - 1)
      : tabs,
  };
}
