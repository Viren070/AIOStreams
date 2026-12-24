import React from 'react';
import { t } from '@lingui/core/macro';
import type { SidebarItem } from '@aiostreams/ui/shared/sidebar';
import { cn } from '@aiostreams/ui/core/styling';
import { GlassSurface } from '@/components/shell/glass-surface';
import { useScrollAway } from '@/components/shell/page-scroll';
import { currentHost } from '@/lib/hosts';
import { useLive } from '@/lib/live-value';
import { NavTab, onBar } from './common';
import { AccountMenu, YouIcon } from './account';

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
  const inMenu = [...places.filter((item) => !onBar(item)), ...menuItems].some(
    (item) => item.isCurrent
  );
  const column = useLive(currentHost().statusColumn);
  const shownNames = named && !column;
  // The same height either way, as pages keep the bar's room free.
  const tab = cn(
    'gap-0.5 rounded-full px-1 text-[0.65rem]',
    shownNames ? 'flex-1 py-1.5' : 'w-12 py-3'
  );
  const nav = React.useRef<HTMLElement>(null);
  const [away, show] = useScrollAway(nav, true);
  React.useEffect(() => {
    if (!column) return;
    const root = document.documentElement;
    root.style.setProperty('--nav-bar', '0px');
    return () => void root.style.removeProperty('--nav-bar');
  }, [column]);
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
              'inset-y-0 flex-col items-center justify-center',
              column.side === 'left' ? 'left-0' : 'right-0'
            )
          : 'inset-x-0 bottom-0 justify-center px-3 pb-[calc(0.25rem+env(safe-area-inset-bottom))] transition-transform duration-200 ease-out will-change-transform data-[away]:translate-y-full',
        !wide && 'lg:hidden'
      )}
    >
      <GlassSurface
        className={cn(
          'pointer-events-auto flex items-center gap-1 rounded-full p-1.5',
          column && 'flex-col',
          shownNames && 'w-full max-w-md'
        )}
      >
        {items.map((item) => {
          const Icon = item.iconType;
          return (
            <NavTab
              key={item.id}
              data-ui="mobile-nav-item"
              data-shown={onBar(item) || undefined}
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
