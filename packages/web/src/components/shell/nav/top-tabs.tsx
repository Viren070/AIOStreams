import React from 'react';
import { t } from '@lingui/core/macro';
import {
  BarWindowButtons,
  pageDrawsWindowButtons,
} from '@/components/shell/window-controls';
import { Tooltip } from '@aiostreams/ui/tooltip';
import type { SidebarItem } from '@aiostreams/ui/shared/sidebar';
import { cn } from '@aiostreams/ui/core/styling';
import type { TopBar } from '@/lib/settings';
import { BrandLogo } from '@/components/brand-logo';
import { GlassSurface } from '@/components/shell/glass-surface';
import { useScrollAway } from '@/components/shell/page-scroll';
import { HistoryButtons } from '@/components/shell/history-buttons';
import { useLatest } from '@/hooks/use-latest';
import { ENTER_CURRENT, NavEntry, select } from './common';
import { AVATAR_BUTTON, YouIcon } from './account';
import { TopAccountMenu } from './top-account-menu';
import { fittingNavigationCount } from '@/lib/navigation-items';

/**
 * How much of the page the top bar covers: pages start below it and their
 * heroes reach up under it.
 */
export const TOP_BAR_HEIGHT: Record<TopBar, string> = {
  pill: 'calc(5.75rem + 2px)',
  bar: 'calc(5rem + 1px)',
  fade: '5.5rem',
};

let measurer: CanvasRenderingContext2D | null | undefined;

function textWidth(text: string, font: string): number {
  measurer ??= document.createElement('canvas').getContext('2d');
  if (!measurer) return Infinity;
  measurer.font = font;
  return Math.ceil(measurer.measureText(text).width);
}

const px = (value: string) => parseFloat(value) || 0;

interface BarParts {
  start: HTMLElement;
  tabs: HTMLElement;
  end: HTMLElement;
}

/**
 * How many of `ids` fit while the tabs stay centred. A hidden one
 * is sized from a shown tab and its name, never by showing it: a moment's
 * overflow zooms a TV's page out. `widths` keeps sizes it has seen, so a
 * short estimate can't flicker.
 */
function roomFor(
  { start, tabs, end }: BarParts,
  ids: string[],
  widths: Map<string, number>
): number {
  const row = tabs.parentElement;
  const sample = [...tabs.querySelectorAll<HTMLElement>('[data-shown]')].find(
    (el) => el.getClientRects().length
  );
  const sampleLabel = sample?.lastElementChild;
  if (!row || !sample || !(sampleLabel instanceof HTMLElement))
    return Math.min(4, ids.length);
  const gap = px(getComputedStyle(tabs).columnGap);
  const named = sampleLabel.offsetWidth > 0;
  let base = tabs.offsetWidth;
  let visible = 0;
  const sizes = ids.map((id) => {
    const el = tabs.querySelector<HTMLElement>(`[data-name="${id}"]`);
    const label = el?.lastElementChild?.textContent ?? '';
    const key = `${id}\n${named}\n${label}`;
    // Kept out of the bar by CSS.
    if (el?.hasAttribute('data-shown') && !el.getClientRects().length) return 0;
    if (el?.getClientRects().length) {
      widths.set(key, el.offsetWidth);
      base -= el.offsetWidth;
      visible++;
    }
    return (
      widths.get(key) ??
      sample.offsetWidth -
        sampleLabel.offsetWidth +
        (named ? textWidth(label, getComputedStyle(sampleLabel).font) : 0)
    );
  });
  base -= Math.max(0, visible - 1) * gap;
  const style = getComputedStyle(row);
  const free =
    row.clientWidth -
    px(style.paddingLeft) -
    px(style.paddingRight) -
    2 * (Math.max(start.offsetWidth, end.offsetWidth) + px(style.columnGap)) -
    base;
  // Keep a measuring tab even on an unusually narrow TV viewport, so a
  // later resize can bring other tabs back. The account menu holds overflow.
  const firstVisible = sizes.findIndex((width) => width > 0) + 1;
  return Math.max(firstVisible, fittingNavigationCount(sizes, free, gap));
}

/** The navigation along the top, over the page. */
export function TopTabs({
  style,
  names,
  tv,
  items,
  settings,
  you,
}: {
  style: TopBar;
  names: boolean;
  tv: boolean;
  /** Every page, `data-shown` on those the bar shows; the account menu lists the rest. */
  items: SidebarItem[];
  settings: SidebarItem;
  you: SidebarItem;
}) {
  const entry = (
    item: Pick<SidebarItem, 'id' | 'name' | 'isCurrent'>,
    icon: React.ReactNode,
    onClick: React.MouseEventHandler<HTMLButtonElement>,
    {
      named = false,
      shown = false,
      className,
    }: { named?: boolean; shown?: boolean; className?: string } = {}
  ) => {
    const button = (
      <NavEntry
        key={item.id}
        aria-label={named ? undefined : item.name}
        data-shown={shown || undefined}
        item={item}
        icon={icon}
        onClick={onClick}
        labelClassName={named ? undefined : 'hidden'}
        className={cn(named && 'pe-5', !tv && 'hover:text-white', className)}
      />
    );
    return tv || named ? (
      button
    ) : (
      <Tooltip key={item.id} side="bottom" trigger={button}>
        {item.name}
      </Tooltip>
    );
  };
  const nav = React.useRef<HTMLElement>(null);
  // Give all tabs the same priority in saved order. The first four may no
  // longer be short labels, so measure them too rather than forcing them in.
  const ordered = items.flatMap((item) => (item.id ? [item.id] : []));
  const [fitting, setFitting] = React.useState(4);
  const widths = React.useRef(new Map<string, number>());
  const start = React.useRef<HTMLDivElement>(null);
  const parts = React.useCallback((): BarParts | null => {
    const tabs = nav.current?.querySelector<HTMLElement>(
      '[data-ui=top-tabs-pages]'
    );
    const end = nav.current?.querySelector<HTMLElement>(
      '[data-ui=top-tabs-end]'
    );
    return start.current && tabs && end
      ? { start: start.current, tabs, end }
      : null;
  }, []);
  const fit = useLatest(() => {
    const bar = parts();
    if (bar) setFitting(roomFor(bar, ordered, widths.current));
  });
  const labels = items.map((item) => item.id + ':' + item.name).join('\n');
  React.useLayoutEffect(() => {
    fit.current();
    const bar = parts();
    if (!bar?.tabs.parentElement) return;
    const observer = new ResizeObserver(() => fit.current());
    for (const el of [bar.tabs.parentElement, bar.tabs, bar.end])
      observer.observe(el);
    return () => observer.disconnect();
  }, [fit, parts, names, labels, style]);
  const inBar = (item: SidebarItem) =>
    !!item.id && ordered.slice(0, fitting).includes(item.id);
  const tab = (item: SidebarItem) => {
    const Icon = item.iconType;
    return entry(item, Icon && <Icon />, select(item), {
      named: names,
      shown: inBar(item),
    });
  };
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [covered, setCovered] = React.useState(false);
  const account = React.useRef<HTMLDivElement>(null);
  const inMenu = items.some((item) => !inBar(item) && item.isCurrent);
  // With every page in the bar, the menu would hold the account's entry alone.
  const openAccount = (e: React.MouseEvent<HTMLButtonElement>) => {
    const pages = nav.current?.querySelectorAll(
      '[data-ui=top-tabs-pages] [data-ui=nav-item]'
    );
    if ([...(pages ?? [])].some((el) => !el.getClientRects().length))
      setMenuOpen(true);
    else select(you)(e);
  };
  const SettingsIcon = settings.iconType;
  const logo = (
    <div
      ref={start}
      className="flex flex-none items-center gap-3 justify-self-start"
    >
      <BrandLogo className="h-8 w-6 flex-none object-contain" />
      {!tv && <HistoryButtons top />}
    </div>
  );
  const tabs = items.map(tab);
  // Equal sides keep the tabs centred on the window, however wide each end is.
  const row = 'relative grid grid-cols-[1fr_auto_1fr] items-center gap-6 px-10';
  const endClass = cn(
    'flex items-center justify-self-end',
    covered && 'opacity-0'
  );
  const [away, show] = useScrollAway(nav, !tv);
  const windowButtons = !tv && pageDrawsWindowButtons();
  const holding = windowButtons && !away;
  React.useEffect(() => {
    if (!holding) return;
    const root = document.documentElement;
    root.dataset.windowButtons = 'bar';
    return () => {
      delete root.dataset.windowButtons;
    };
  }, [holding]);
  // Grouped so CSS can also split the window buttons into a pill of their own.
  const end = (
    <>
      <div
        ref={account}
        data-ui="top-tabs-actions"
        className="flex items-center gap-1"
      >
        {entry(settings, SettingsIcon && <SettingsIcon />, select(settings), {
          shown: true,
        })}
        {entry(
          { id: 'account', name: t`Account`, isCurrent: inMenu },
          <YouIcon large />,
          openAccount,
          { shown: true, className: AVATAR_BUTTON }
        )}
      </div>
      <TopAccountMenu
        anchor={account}
        style={style}
        windowButtons={windowButtons}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onCover={setCovered}
        places={items}
        inBar={inBar}
        settings={settings}
        you={you}
      />
      {windowButtons && (
        <>
          <span
            aria-hidden
            data-ui="top-tabs-divider"
            className="mx-1 h-6 w-px bg-white/15"
          />
          <div data-ui="top-window-buttons" className="flex items-center gap-1">
            <BarWindowButtons />
          </div>
        </>
      )}
    </>
  );
  return (
    <nav
      ref={nav}
      data-ui="top-tabs"
      data-style={style}
      data-away={away || undefined}
      data-nav-enter={ENTER_CURRENT}
      data-nav-back="up"
      onFocus={show}
      className={cn(
        'inset-x-0 top-0 z-40 transition-transform duration-200 ease-out will-change-transform',
        tv ? 'absolute' : 'fixed hidden lg:block',
        // Past its scrim too. A slide rather than a fade, as fading would stop
        // its glass blurring the page.
        '[[data-in-rows]_&]:-translate-y-[180%] data-[away]:-translate-y-[180%]'
      )}
    >
      {style !== 'bar' && (
        // Keeps what sits straight on the page readable over a bright hero.
        <div
          aria-hidden
          className={cn(
            'pointer-events-none absolute inset-x-0 top-0 h-[180%] bg-gradient-to-b to-transparent',
            style === 'fade' ? 'from-black/85 via-black/55' : 'from-black/50'
          )}
        />
      )}
      {style === 'bar' ? (
        <GlassSurface
          className={cn(row, 'rounded-none border-x-0 border-t-0 py-4')}
        >
          {logo}
          <div data-ui="top-tabs-pages" className="flex items-center gap-1">
            {tabs}
          </div>
          <div data-ui="top-tabs-end" className={cn(endClass, 'gap-1')}>
            {end}
          </div>
        </GlassSurface>
      ) : style === 'pill' ? (
        <div className={cn(row, 'pb-2 pt-6')}>
          {logo}
          <GlassSurface
            data-ui="top-tabs-pages"
            className="flex items-center gap-1 rounded-full p-1.5"
          >
            {tabs}
          </GlassSurface>
          <GlassSurface
            data-ui="top-tabs-end"
            className={cn(endClass, 'gap-1 rounded-full p-1.5')}
          >
            {end}
          </GlassSurface>
        </div>
      ) : (
        <div className={cn(row, 'pb-2 pt-8')}>
          {logo}
          <div data-ui="top-tabs-pages" className="flex items-center gap-1">
            {tabs}
          </div>
          <div data-ui="top-tabs-end" className={cn(endClass, 'gap-1')}>
            {end}
          </div>
        </div>
      )}
    </nav>
  );
}
