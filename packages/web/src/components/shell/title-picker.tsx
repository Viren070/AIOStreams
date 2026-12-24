import React from 'react';
import { LuChevronDown } from 'react-icons/lu';
import { cn } from '@aiostreams/ui/core/styling';
import { OptionMenu, type MenuSection } from '@/components/option-menu';

const LOOK =
  'flex items-center gap-2 rounded-full px-3 py-1 text-3xl font-bold transition-colors hover:bg-white/10 focus-visible:bg-white/20';

export function TitlePicker<T>({
  title,
  label,
  sections,
  value,
  onChange,
}: {
  title: React.ReactNode;
  label: string;
  sections: MenuSection<T>[];
  value: T;
  onChange(value: T): void;
}) {
  const [open, setOpen] = React.useState(false);
  const button = React.useRef<HTMLButtonElement>(null);
  const face = (turned: boolean) => (
    <>
      <span className="min-w-0 truncate">{title}</span>
      <LuChevronDown
        className={cn(
          'size-6 flex-none text-[--muted] transition-transform duration-300',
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
        data-ui="title-picker"
        data-focus="own"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        // Its padding overhangs, so the title's text sits where a plain one would.
        className={cn(LOOK, '-my-1 -ms-3 max-w-[calc(100%+0.75rem)]')}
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
            data-focus="own"
            onClick={() => setOpen(false)}
            className={cn(LOOK, 'max-w-full')}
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
