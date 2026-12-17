import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { LuArrowUp, LuArrowDown, LuCheck } from 'react-icons/lu';
import { BasicField } from '@aiostreams/ui/basic-field';
import { Button, IconButton } from '@aiostreams/ui/button';
import { cn } from '@aiostreams/ui/core/styling';
import { focusOn } from '@/lib/input';
import { settings, useSetting } from '@/lib/settings';
import {
  formatNavigation,
  moveNavigation,
  parseNavigation,
  showNavigation,
  type NavigationItem,
} from '@/lib/navigation-items';

function itemName(item: NavigationItem): string {
  switch (item) {
    case 'home':
      return t`Home`;
    case 'discover':
      return t`Discover`;
    case 'search':
      return t`Search`;
    case 'favourites':
      return t`Favourites`;
    case 'live':
      return t`Live TV`;
    case 'calendar':
      return t`Calendar`;
    case 'activity':
      return t`Activity`;
    case 'playlists':
      return t`Playlists`;
    case 'party':
      return t`Watch together`;
    case 'downloads':
      return t`Downloads`;
  }
}

/** Show and order pages across every navigation layout on this device. */
export function NavigationItems() {
  const [stored, setStored] = useSetting(settings.interface.navigationItems);
  const value = React.useMemo(() => parseNavigation(stored), [stored]);
  const moving = React.useRef<HTMLButtonElement | null>(null);
  // A row moved in the DOM can lose focus. Keep the same arrow focused so a
  // remote can move the page several places without finding it again.
  React.useLayoutEffect(() => {
    const button = moving.current;
    moving.current = null;
    if (
      button?.isConnected &&
      (document.activeElement === document.body ||
        document.activeElement === button)
    )
      focusOn(button);
  }, [stored]);
  const move = (
    index: number,
    by: -1 | 1,
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    const next = moveNavigation(value, index, by);
    if (next === value) return;
    if (document.activeElement === e.currentTarget)
      moving.current = e.currentTarget;
    setStored(formatNavigation(next));
  };
  return (
    <BasicField
      label={t`Menu items`}
      help={t`Choose which pages appear in the navigation and use the arrows to change their order. Applies to every navigation style on this device. Some pages appear only when available.`}
    >
      <ol data-ui="navigation-items" className="space-y-1">
        {value.order.map((id, index) => {
          const name = itemName(id);
          const shown = !value.hidden.includes(id);
          const first = index === 0;
          const last = index === value.order.length - 1;
          return (
            <li
              key={id}
              data-ui="navigation-item-setting"
              data-name={id}
              className="flex items-center gap-2 rounded-xl bg-[--subtle] py-1 ps-3 pe-1"
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={shown}
                disabled={id === 'home'}
                onClick={() =>
                  setStored(formatNavigation(showNavigation(value, id, !shown)))
                }
                className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-2 text-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 disabled:opacity-70"
              >
                <span
                  aria-hidden
                  className={cn(
                    'flex size-6 flex-none items-center justify-center rounded-md border text-lg',
                    shown
                      ? 'border-brand-500 bg-brand-500 text-white'
                      : 'border-gray-500 bg-gray-700'
                  )}
                >
                  {shown && <LuCheck />}
                </span>
                <span className="min-w-0 text-sm">{name}</span>
              </button>
              <IconButton
                size="sm"
                intent="gray-subtle"
                className={cn('size-9 rounded-full', first && 'opacity-40')}
                icon={<LuArrowUp />}
                aria-label={t`Move ${name} up`}
                aria-disabled={first || undefined}
                onClick={(e) => move(index, -1, e)}
              />
              <IconButton
                size="sm"
                intent="gray-subtle"
                className={cn('size-9 rounded-full', last && 'opacity-40')}
                icon={<LuArrowDown />}
                aria-label={t`Move ${name} down`}
                aria-disabled={last || undefined}
                onClick={(e) => move(index, 1, e)}
              />
            </li>
          );
        })}
      </ol>
      <p className="text-sm text-[--muted]">
        <Trans>
          Home, Settings and the profile menu are always available. Settings and
          the profile menu keep their positions.
        </Trans>
      </p>
      <Button
        intent="gray-outline"
        size="sm"
        className="w-full rounded-full sm:w-auto"
        onClick={() => setStored('')}
      >
        <Trans>Reset menu items</Trans>
      </Button>
    </BasicField>
  );
}
