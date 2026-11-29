import React from 'react';
import type { IconType } from 'react-icons';
import { BiSearch } from 'react-icons/bi';
import { LuChevronLeft, LuHeart, LuMenu } from 'react-icons/lu';
import { cn } from '@aiostreams/ui/core/styling';

export function DonateButton({
  onClick,
  icon: Icon = LuHeart,
  className,
}: {
  onClick: () => void;
  icon?: IconType;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label="Donate"
      onClick={onClick}
      className={cn(
        'rounded-full p-2 text-[--muted] hover:text-red-300',
        className
      )}
    >
      <Icon className="h-5 w-5" />
    </button>
  );
}

export function SearchButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="rounded-full p-2 text-[--muted] hover:text-white"
    >
      <BiSearch className="h-5 w-5" />
    </button>
  );
}

export function NavIconButton({
  icon,
  label,
  onClick,
}: {
  icon: 'menu' | 'back';
  label: string;
  onClick: () => void;
}) {
  const Icon = icon === 'menu' ? LuMenu : LuChevronLeft;
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="-ml-2 rounded-full p-2 text-[--muted] hover:text-white"
    >
      <Icon className="h-5 w-5" />
    </button>
  );
}

export function ShellHeader({
  width,
  leading,
  title,
  description,
  actions,
  below,
  belowClassName,
}: {
  /** The page body's max width, so the header lines up with it. */
  width: string;
  leading?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  below?: React.ReactNode;
  belowClassName?: string;
}) {
  return (
    <header
      data-slide-above
      className="sticky top-0 z-20 border-b border-[--border] bg-gray-950/85 backdrop-blur"
    >
      <div
        className={cn(
          'mx-auto flex items-center gap-3 px-4 py-3 sm:px-8',
          width
        )}
      >
        {leading}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-semibold text-white">{title}</h1>
          {description && (
            <p className="hidden truncate text-sm text-[--muted] sm:block">
              {description}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex shrink-0 items-center gap-2">{actions}</div>
        )}
      </div>
      {below && (
        <div
          className={cn('mx-auto -mb-px px-4 sm:px-8', width, belowClassName)}
        >
          {below}
        </div>
      )}
    </header>
  );
}

export const tabClass = (current: boolean) =>
  cn(
    'shrink-0 border-b-2 pb-2.5 pt-1 text-left text-sm font-medium transition-colors focus-visible:outline-none',
    current
      ? 'border-brand-400 text-white'
      : 'border-transparent text-[--muted] hover:text-white'
  );

/** Tabs under a header's title; the current one, marked `aria-current`, scrolls into view. */
export function TabRow({
  label,
  current,
  children,
}: {
  label: string;
  /** Changes whenever another tab becomes current. */
  current: string | null;
  children: React.ReactNode;
}) {
  const nav = React.useRef<HTMLElement>(null);
  // Not scrollIntoView: it also scrolls the window, cutting short a jump in progress.
  React.useEffect(() => {
    const row = nav.current;
    const tab = row?.querySelector<HTMLElement>('[aria-current]');
    if (!row || !tab) return;
    const left = tab.offsetLeft - row.offsetLeft;
    const right = left + tab.offsetWidth;
    if (left < row.scrollLeft || right > row.scrollLeft + row.clientWidth) {
      row.scrollTo({ left: left - 16, behavior: 'smooth' });
    }
  }, [current]);
  return (
    <nav
      ref={nav}
      aria-label={label}
      className="flex gap-5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {children}
    </nav>
  );
}
