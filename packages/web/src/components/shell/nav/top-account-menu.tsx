import React from 'react';
import { createPortal } from 'react-dom';
import { t } from '@lingui/core/macro';
import type { SidebarItem } from '@aiostreams/ui/shared/sidebar';
import { cn } from '@aiostreams/ui/core/styling';
import type { TopBar } from '@/lib/settings';
import { useSession } from '@/lib/jellyfin/session';
import { useServerInfo } from '@/lib/jellyfin/server-info';
import { serverAddress } from '@/lib/jellyfin/servers';
import { focusOn, usingKeys } from '@/lib/input';
import { pageRtl } from '@/lib/direction';
import { useLatest } from '@/hooks/use-latest';
import { GlassSurface } from '@/components/shell/glass-surface';
import { BarWindowButtons } from '@/components/shell/window-controls';
import { NavEntry, select } from './common';
import { AVATAR_BUTTON, YouIcon } from './account';

/** As long as the surface's transition. */
const GROW_MS = 300;
const RADIUS = 28;
/** Between a `fade` bar's end group and the menu under it. */
const DROP_GAP = 8;

interface Box {
  top: number;
  end: number;
  width: number;
  height: number;
  radius: number;
}

/**
 * Where the menu starts, in `frame`'s box, which a page's scrollbar can leave
 * wider than the document: over the `pill` style's end pill, else under the
 * bar, from nothing.
 */
function startBox(group: HTMLElement, frame: HTMLElement, style: TopBar): Box {
  const g = group.getBoundingClientRect();
  const f = frame.getBoundingClientRect();
  const end = pageRtl() ? g.left - f.left : f.right - g.right;
  if (style === 'pill')
    return {
      top: g.top - f.top,
      end,
      width: g.width,
      height: g.height,
      radius: g.height / 2,
    };
  const bar = group.parentElement?.getBoundingClientRect() ?? g;
  return {
    top: (style === 'bar' ? bar.bottom : g.bottom + DROP_GAP) - f.top,
    end,
    width: 0,
    height: 0,
    radius: RADIUS,
  };
}

/**
 * The pages the top bar leaves out and the account's own entry: grown out of
 * the `pill` style's end pill, else let down under the bar.
 */
export function TopAccountMenu({
  anchor,
  style,
  windowButtons,
  open,
  onClose,
  onCover,
  places,
  inBar,
  settings,
  you,
}: {
  /** Holds the bar's account button, in its end group. */
  anchor: React.RefObject<HTMLElement | null>;
  style: TopBar;
  windowButtons: boolean;
  open: boolean;
  onClose(): void;
  /** While the menu lies over the end group, which shows through its glass. */
  onCover(covered: boolean): void;
  places: SidebarItem[];
  inBar(item: SidebarItem): boolean;
  settings: SidebarItem;
  /** What the account's own entry does. */
  you: SidebarItem;
}) {
  const { client, user } = useSession();
  const info = useServerInfo();
  const [shown, setShown] = React.useState(false);
  const [start, setStart] = React.useState<Box | null>(null);
  const [grown, setGrown] = React.useState(false);
  const [size, setSize] = React.useState({ width: 0, height: 0 });
  const dialog = React.useRef<HTMLDivElement>(null);
  const list = React.useRef<HTMLDivElement>(null);
  const pageList = React.useRef<HTMLDivElement>(null);
  const pill = style === 'pill';

  React.useEffect(() => {
    if (open) {
      setShown(true);
      return;
    }
    setGrown(false);
    const timer = setTimeout(() => {
      setShown(false);
      setStart(null);
    }, GROW_MS);
    return () => clearTimeout(timer);
  }, [open]);

  React.useLayoutEffect(() => {
    const group = anchor.current?.closest<HTMLElement>(
      '[data-ui=top-tabs-end]'
    );
    if (!shown || !open || !group || !dialog.current) return;
    setStart(startBox(group, dialog.current, style));
    // A frame where it starts first, so the menu grows from there.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setGrown(true));
    });
    return () => cancelAnimationFrame(frame);
  }, [shown, open, anchor, style]);

  // The page beneath stays put, or the bar the menu grew from would scroll away.
  React.useEffect(() => {
    const el = dialog.current;
    if (!shown || !el) return;
    const hold = (e: Event) => e.preventDefault();
    el.addEventListener('wheel', hold, { passive: false });
    el.addEventListener('touchmove', hold, { passive: false });
    return () => {
      el.removeEventListener('wheel', hold);
      el.removeEventListener('touchmove', hold);
    };
  }, [shown]);

  const mounted = !!start;
  const cover = useLatest(onCover);
  React.useLayoutEffect(
    () => cover.current(mounted && pill),
    [mounted, pill, cover]
  );

  React.useLayoutEffect(() => {
    const el = list.current;
    if (!mounted || !el) return;
    const measure = () =>
      setSize({ width: el.offsetWidth + 2, height: el.offsetHeight + 2 });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [mounted]);

  // Keys start on the first page, not the account's own entry, so a second
  // press doesn't switch profiles. A pointer leaves nothing marked.
  React.useEffect(() => {
    if (!mounted || !open) return;
    const buttons = pageList.current?.querySelectorAll('button') ?? [];
    const first = [...buttons].find((el) => el.getClientRects().length);
    if (first && usingKeys()) focusOn(first);
    else dialog.current?.focus({ preventScroll: true });
  }, [mounted, open]);

  if (!shown) return null;

  const close = () => {
    onClose();
    const button = anchor.current?.querySelector('button');
    if (button && usingKeys()) focusOn(button);
  };
  const choose =
    (item: SidebarItem) => (e: React.MouseEvent<HTMLButtonElement>) => {
      onClose();
      select(item)(e);
    };
  const box =
    start &&
    (grown
      ? { ...start, ...size, radius: RADIUS }
      : pill
        ? start
        : { ...start, width: size.width });
  const fade = cn('transition-opacity duration-300', !grown && 'opacity-0');
  const who = (
    <span className={cn('min-w-0 flex-1 ps-4', fade)}>
      <span className="block truncate font-medium text-white">
        {user.Name ?? t`You`}
      </span>
      <span className="block truncate text-sm text-[--muted]">
        {info.name ?? serverAddress(client.base)}
      </span>
    </span>
  );
  const hover = 'hover:bg-white/10';

  return createPortal(
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={t`Account`}
      tabIndex={-1}
      data-ui="top-menu"
      data-focus="own"
      data-state={open ? 'open' : 'closed'}
      inert={!open}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        close();
      }}
      className="fixed inset-0 z-50"
    >
      <div
        aria-hidden
        onPointerDown={close}
        className={cn(
          'absolute inset-0 transition-opacity duration-300',
          'ltr:bg-[radial-gradient(ellipse_at_top_right,rgb(0_0_0/0.45),transparent_55%)] rtl:bg-[radial-gradient(ellipse_at_top_left,rgb(0_0_0/0.45),transparent_55%)]',
          !grown && 'opacity-0'
        )}
      />
      {box && (
        <GlassSurface
          className={cn(
            'absolute overflow-hidden duration-300 ease-out',
            pill
              ? 'transition-[width,height,border-radius]'
              : // Only down: its width is the content's from the start.
                ['transition-[height,opacity]', !grown && 'opacity-0'],
            style === 'bar' && 'border-t-0'
          )}
          style={{
            top: box.top,
            insetInlineEnd: box.end,
            width: box.width,
            height: box.height,
            borderRadius: box.radius,
            ...(style === 'bar' && {
              borderTopLeftRadius: 0,
              borderTopRightRadius: 0,
            }),
          }}
        >
          <div
            ref={list}
            className="absolute end-0 top-0 flex w-max min-w-64 flex-col gap-1 p-1.5"
          >
            {pill ? (
              // As the end pill lays it out, so all of it stays in place.
              <div className="flex items-center gap-1">
                {who}
                <NavEntry
                  aria-label={settings.name}
                  item={settings}
                  icon={settings.iconType && <settings.iconType />}
                  labelClassName="hidden"
                  onClick={choose(settings)}
                  className={hover}
                />
                <NavEntry
                  data-ui="top-menu-profile"
                  aria-label={you.name}
                  item={{ id: 'account', name: you.name }}
                  icon={<YouIcon large />}
                  labelClassName="hidden"
                  onClick={choose(you)}
                  className={cn(hover, AVATAR_BUTTON)}
                />
                {windowButtons && (
                  <>
                    <span className="mx-1 h-6 w-px flex-none bg-white/15" />
                    <div className="flex items-center gap-1">
                      <BarWindowButtons />
                    </div>
                  </>
                )}
              </div>
            ) : (
              <button
                type="button"
                data-ui="top-menu-profile"
                data-focus="own"
                aria-label={you.name}
                onClick={choose(you)}
                className={cn(
                  'flex min-h-12 items-center rounded-full pe-4 text-start focus-visible:shadow-[inset_0_0_0_999px_rgb(255_255_255/0.2)]',
                  hover
                )}
              >
                {who}
              </button>
            )}
            <div ref={pageList} className={cn('flex flex-col gap-1', fade)}>
              <div className="mx-3 my-1 h-px bg-white/10" />
              {places.map((item) => {
                const Icon = item.iconType;
                return (
                  <NavEntry
                    key={item.id}
                    data-ui="top-menu-page"
                    data-shown={inBar(item) || undefined}
                    item={item}
                    icon={Icon && <Icon />}
                    onClick={choose(item)}
                    className={cn('w-full ps-3 pe-5', hover)}
                  />
                );
              })}
            </div>
          </div>
        </GlassSurface>
      )}
    </div>,
    document.body
  );
}
