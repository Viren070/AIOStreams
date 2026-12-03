import React from 'react';
import type { IconType } from 'react-icons';
import { BiSearch } from 'react-icons/bi';
import { cn } from '@aiostreams/ui/core/styling';
import { Drawer } from '@aiostreams/ui/drawer';
import { useStatus } from '@/context/status';

/** Shared by every sidebar, so one swapped in starts as the last one was. */
function sidebarStore<T>(read: () => T, write: (value: T) => void) {
  const listeners = new Set<() => void>();
  return {
    use: () =>
      React.useSyncExternalStore((onChange) => {
        listeners.add(onChange);
        return () => listeners.delete(onChange);
      }, read),
    set: (value: T) => {
      write(value);
      listeners.forEach((l) => l());
    },
  };
}

const COLLAPSED_KEY = 'aiostreams-sidebar-collapsed';

const collapsedStore = sidebarStore(
  () => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  },
  (collapsed: boolean) => {
    try {
      localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0');
    } catch {}
  }
);

let hovering = false;
const hoverStore = sidebarStore(
  () => hovering,
  (value: boolean) => {
    hovering = value;
  }
);

/** Drawn as the rail of its icons: folded, and not opened by a hover. */
const SidebarRail = React.createContext(false);

export const useRail = () => React.useContext(SidebarRail);

/**
 * The rail is the sidebar clipped to its icons, which sit in one column at
 * every width, so folding only hides the labels.
 */
export const fades = (rail: boolean) =>
  cn('transition-opacity duration-150', rail && 'opacity-0');

export function Brand({
  logo,
  title,
  subtitle,
}: {
  logo: string;
  title: string;
  subtitle: string;
}) {
  const rail = useRail();
  return (
    <div className="flex h-9 shrink-0 items-center gap-3 overflow-hidden whitespace-nowrap px-1.5">
      <img
        src={logo}
        alt=""
        className="h-8 w-8 max-w-none shrink-0 object-contain"
      />
      <div className={cn('min-w-0', fades(rail))}>
        <p className="truncate text-sm font-semibold text-white">{title}</p>
        <p className="truncate text-xs text-[--muted]">{subtitle}</p>
      </div>
    </div>
  );
}

export interface FooterItem {
  label: string;
  icon: IconType;
  onClick: (e: React.MouseEvent) => void;
}

/** As tall as the search, folded or not, so folding moves nothing up or down. */
export const sidebarRow =
  'flex w-full items-center gap-3 overflow-hidden whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none';

export const rowIcon = 'h-5 w-5 shrink-0';

export function SidebarFooter({ items }: { items: FooterItem[] }) {
  const rail = useRail();
  return (
    <div className="space-y-0.5">
      {items.map(({ label, icon: Icon, onClick }) => (
        <button
          key={label}
          type="button"
          onClick={onClick}
          className={cn(
            sidebarRow,
            'text-gray-300 hover:bg-[--subtle] focus-visible:bg-[--subtle]'
          )}
        >
          <Icon className={cn(rowIcon, 'text-[--muted]')} />
          <span className={fades(rail)}>{label}</span>
        </button>
      ))}
    </div>
  );
}

function SidebarSearch({
  label,
  onOpen,
}: {
  label: string;
  onOpen: () => void;
}) {
  const rail = useRail();
  return (
    // A slot of the box's height, so its growing moves nothing below it.
    <div className="flex h-9 shrink-0 items-center">
      <button
        type="button"
        onClick={onOpen}
        aria-label={label}
        className={cn(
          'flex items-center gap-3 overflow-hidden whitespace-nowrap rounded-lg border text-sm text-[--muted] transition-[width,height,margin,padding,background-color,border-color] duration-200 ease-out hover:bg-[--subtle] hover:text-[--foreground]',
          // The rail's square sits on the icon column, the box grows out of it.
          rail
            ? 'ml-1.5 h-8 w-8 border-transparent px-1.5'
            : 'h-9 w-full border-[--border] bg-white/[0.03] px-[11px]'
        )}
      >
        <BiSearch
          className={cn(
            'shrink-0 transition-[width,height] duration-200 ease-out',
            rail ? 'h-[18px] w-[18px]' : 'h-5 w-5'
          )}
        />
        <span className={fades(rail)}>{label}…</span>
      </button>
    </div>
  );
}

function FoldIcon({ folded }: { folded: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      aria-hidden
      className={rowIcon}
    >
      <rect x="3" y="4" width="18" height="16" rx="4" />
      <path
        d="M8 8v8"
        strokeWidth={2}
        className={cn(
          'transition-transform duration-200 ease-out',
          folded && 'translate-x-[8px]'
        )}
      />
    </svg>
  );
}

export function useVersion(): string | undefined {
  const { status } = useStatus();
  return status?.channel === 'nightly' ? 'nightly' : status?.tag;
}

function BottomBar({ children }: { children?: React.ReactNode }) {
  const rail = useRail();
  const version = useVersion();
  return (
    <div className="-mx-3 -mb-5 flex h-[3.25rem] shrink-0 items-center border-t border-[--border] px-3">
      {children}
      {version && (
        <span
          className={cn(
            'ml-auto truncate whitespace-nowrap pl-3 text-[11px] text-[--muted]',
            fades(rail)
          )}
        >
          {version}
        </span>
      )}
    </div>
  );
}

/** Long enough for a pointer passing over the rail not to open it. */
const PEEK_DELAY_MS = 120;

/**
 * Beside the page on wide screens, where it folds to its icons and opens over
 * the page while hovered, else a drawer from the left that closes once
 * anything in it is picked, short of a toggle.
 */
export function ShellSidebar({
  drawer,
  brand,
  search,
  footer,
  children,
}: {
  drawer?: { open: boolean; onOpenChange: (open: boolean) => void };
  brand: React.ReactNode;
  search: { label: string; onOpen: () => void };
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  const collapsed = collapsedStore.use();
  const hovered = hoverStore.use();
  const [focused, setFocused] = React.useState(false);
  const panel = React.useRef<HTMLDivElement>(null);
  const timer = React.useRef(0);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  // One swapped in while hovered hears no leave from a pointer outside it.
  React.useEffect(() => {
    if (!hovered) return;
    const onMove = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node)) hoverStore.set(false);
    };
    document.addEventListener('pointermove', onMove);
    return () => document.removeEventListener('pointermove', onMove);
  }, [hovered]);
  const peek = collapsed && (hovered || focused);
  const rail = collapsed && !peek;
  const content = (
    <>
      {brand}
      <SidebarSearch {...search} />
      <div className="-mx-3 min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3">
        {children}
      </div>
      {footer}
    </>
  );
  if (!drawer)
    return (
      <SidebarRail.Provider value={rail}>
        {/* Holds the rail's room, so a hover opens the sidebar over the page
            rather than reflowing it. */}
        <aside
          className={cn(
            'sticky top-0 z-30 h-screen shrink-0 transition-[width] duration-200 ease-out',
            collapsed ? 'w-[4.25rem]' : 'w-60'
          )}
        >
          <div
            ref={panel}
            onPointerEnter={(e) => {
              if (e.pointerType !== 'mouse') return;
              clearTimeout(timer.current);
              timer.current = window.setTimeout(
                () => hoverStore.set(true),
                PEEK_DELAY_MS
              );
            }}
            onPointerLeave={() => {
              clearTimeout(timer.current);
              hoverStore.set(false);
            }}
            // A click leaves focus behind too; only the keyboard's opens it.
            onFocus={(e) =>
              setFocused((e.target as Element).matches(':focus-visible'))
            }
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                setFocused(false);
            }}
            className={cn(
              'absolute inset-y-0 left-0 flex flex-col gap-5 overflow-hidden border-r border-[--border] bg-[--background] px-3 py-5 transition-[width,box-shadow] duration-200 ease-out',
              rail ? 'w-[4.25rem]' : 'w-60',
              peek && 'shadow-[0.5rem_0_2rem_rgb(0_0_0/0.5)]'
            )}
          >
            {content}
            <BottomBar>
              <button
                type="button"
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                onClick={() => {
                  hoverStore.set(false);
                  setFocused(false);
                  collapsedStore.set(!collapsed);
                }}
                className="flex h-9 items-center rounded-lg px-3 text-[--muted] transition-colors hover:bg-[--subtle] hover:text-white focus-visible:bg-[--subtle] focus-visible:outline-none"
              >
                <FoldIcon folded={collapsed} />
              </button>
            </BottomBar>
          </div>
        </aside>
      </SidebarRail.Provider>
    );
  return (
    <Drawer
      open={drawer.open}
      onOpenChange={drawer.onOpenChange}
      side="left"
      hideCloseButton
      contentClass="flex w-64 flex-col gap-5 overflow-hidden rounded-none border-0 border-r border-[--border] px-3 py-5"
    >
      <div
        className="contents"
        onClick={(e) => {
          const picked = (e.target as Element).closest('button, a');
          if (picked && !picked.hasAttribute('aria-expanded'))
            drawer.onOpenChange(false);
        }}
      >
        {content}
        <BottomBar />
      </div>
    </Drawer>
  );
}
