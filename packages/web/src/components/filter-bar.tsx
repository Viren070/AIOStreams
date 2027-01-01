import React from 'react';
import { t } from '@lingui/core/macro';
import { LuChevronDown } from 'react-icons/lu';
import { Button } from '@aiostreams/ui/button';
import { cn } from '@aiostreams/ui/core/styling';
import { OptionMenu, type MenuSection } from '@/components/option-menu';
import { useClearOfFold } from '@/hooks/use-clear-of-fold';

export function FilterBar({ children }: { children: React.ReactNode }) {
  const bar = React.useRef<HTMLDivElement>(null);
  useClearOfFold(bar);
  return (
    <div
      ref={bar}
      data-ui="filter-bar"
      role="toolbar"
      data-nav-group
      data-nav-resume
      className="flex flex-wrap items-center gap-2 py-1 fold-book:flex-nowrap fold-book:[&>[data-name=filter]]:flex-initial fold-book:[&>[data-ui=filter-chip]]:min-w-0 fold-book:[&>[data-ui=filter-chip]]:flex-initial"
    >
      {children}
    </div>
  );
}

export const TABS_ROW = 'max-sm:w-full max-sm:[&>*]:flex-1';

const CHIP =
  'flex h-9 max-w-full flex-none items-center gap-1.5 rounded-full px-4 text-sm font-medium';
const FILLED = 'bg-white/[0.08] transition-colors hover:bg-white/[0.14]';

export function BarButton({
  icon,
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon?: React.ReactNode }) {
  return (
    <button
      type="button"
      data-ui="bar-button"
      {...props}
      className={cn('over-art', CHIP, FILLED, 'disabled:opacity-60', className)}
    >
      {icon}
      {children}
    </button>
  );
}

export function FilterChip<T>({
  name,
  label,
  bare = false,
  sections,
  value,
  onChange,
  className,
}: {
  name: string;
  label: string;
  bare?: boolean;
  sections: MenuSection<T>[];
  value: T;
  onChange(value: T): void;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const button = React.useRef<HTMLButtonElement>(null);
  const shown =
    sections
      .flatMap((section) => section.options)
      .find((option) => option.value === value)?.label ?? '';
  const face = (turned: boolean) => (
    <>
      {!bare && <span className="text-[--muted]">{label}</span>}
      <span className="min-w-0 truncate">{shown}</span>
      <LuChevronDown
        className={cn(
          'size-4 flex-none text-[--muted] transition-transform duration-300',
          turned && 'rotate-180'
        )}
      />
    </>
  );
  return (
    <>
      <button
        ref={button}
        type="button"
        data-ui="filter-chip"
        data-name={name}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={bare ? t`${label}: ${shown}` : undefined}
        onClick={() => setOpen(true)}
        className={cn('over-art', CHIP, FILLED, className)}
      >
        {face(false)}
      </button>
      <OptionMenu
        anchor={button}
        open={open}
        onClose={() => setOpen(false)}
        label={label}
        head={
          <button
            type="button"
            onClick={() => setOpen(false)}
            className={cn(CHIP, 'hover:bg-white/10')}
          >
            {face(true)}
          </button>
        }
        sections={sections}
        value={value}
        onPick={onChange}
      />
    </>
  );
}
