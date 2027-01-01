import React from 'react';
import { Button } from '@aiostreams/ui/button';
import { cn } from '@aiostreams/ui/core/styling';
import { haptic } from '@/lib/hosts';
import { tab, tabList } from '@/lib/input';

const PILL_LIMIT = 12;
const PILL_CHARACTERS = 120;

/** A few short options read as pills; a long list wants a searchable picker. */
export const fitsAsPills = (labels: string[]) =>
  labels.length <= PILL_LIMIT &&
  labels.reduce((n, label) => n + label.length, 0) <= PILL_CHARACTERS;

export interface PillOption<T> {
  value: T;
  label: string;
  note?: string;
  icon?: React.ReactNode;
}

/**
 * A row of pills picking one option; `name` tells rows apart for custom CSS.
 * Alone on its line, a pill picks as the keys reach it; beside other controls
 * (`pick="press"`), only on a press, so keys can cross it.
 */
export function PillTabs<T>({
  name,
  options,
  value,
  onChange,
  pick = 'focus',
  className,
}: {
  name: string;
  options: PillOption<T>[];
  value: T;
  onChange: (value: T) => void;
  pick?: 'focus' | 'press';
  className?: string;
}) {
  const choose = (next: T) => {
    if (next !== value) haptic('selection');
    onChange(next);
  };
  return (
    <div
      data-ui="pill-tabs"
      data-name={name}
      {...(pick === 'focus'
        ? tabList
        : { role: 'radiogroup', 'data-nav-enter': '[aria-checked=true]' })}
      className={cn(
        'over-art flex w-fit max-w-full flex-none gap-1 overflow-x-auto rounded-full bg-gray-900 p-1 [scrollbar-width:none]',
        className
      )}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Button
            key={String(option.value)}
            data-ui="pill-tab"
            data-selected={selected || undefined}
            size="xs"
            intent={selected ? 'white' : 'gray-basic'}
            className="over-art h-7 rounded-full px-3 fold-book:px-2.5"
            aria-label={option.icon ? option.label : undefined}
            {...(pick === 'focus'
              ? tab(selected, () => choose(option.value))
              : { role: 'radio', 'aria-checked': selected })}
            onClick={() => choose(option.value)}
          >
            {option.icon ?? option.label}
            {option.note && (
              <span data-ui="pill-tab-note" className="ms-1.5 opacity-60">
                {option.note}
              </span>
            )}
          </Button>
        );
      })}
    </div>
  );
}
