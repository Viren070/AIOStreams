import React from 'react';
import { t } from '@lingui/core/macro';
import { LuCheck, LuSearch } from 'react-icons/lu';
import { cn } from '@aiostreams/ui/core/styling';
import { haptic } from '@/lib/hosts';
import { GrowMenu } from './grow-menu';

export interface MenuOption<T> {
  value: T;
  label: string;
  note?: string;
}

export interface MenuSection<T> {
  title?: string;
  options: MenuOption<T>[];
}

type Row<T> = { title: string } | { option: MenuOption<T> };

const SEARCH_FROM = 12;
const WINDOW_FROM = 50;
const OPTION_REM = 2.5;
const TITLE_REM = 2;
/** Rows drawn past each edge, so keys moving along always find the next. */
const OVERSCAN = 8;
/** A windowed list's width, in characters: only some of its rows are there to size it. */
const MOST_CHARACTERS = 36;

const folded = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

const heightOf = <T,>(row: Row<T>) => ('title' in row ? TITLE_REM : OPTION_REM);

export function OptionMenu<T>({
  anchor,
  open,
  onClose,
  label,
  head,
  sections,
  value,
  onPick,
}: {
  anchor: React.RefObject<HTMLElement | null>;
  open: boolean;
  onClose(): void;
  label: string;
  head: React.ReactNode;
  sections: MenuSection<T>[];
  value: T;
  onPick(value: T): void;
}) {
  const [query, setQuery] = React.useState('');
  const field = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (!open) setQuery('');
  }, [open]);
  const searchable =
    sections.reduce((n, s) => n + s.options.length, 0) > SEARCH_FROM;
  const wanted = folded(query.trim());
  const rows = React.useMemo(
    () =>
      sections.flatMap((s): Row<T>[] => {
        const options = wanted
          ? s.options.filter((o) => folded(o.label).includes(wanted))
          : s.options;
        if (!options.length) return [];
        return [
          ...(s.title ? [{ title: s.title }] : []),
          ...options.map((option) => ({ option })),
        ];
      }),
    [sections, wanted]
  );
  return (
    <GrowMenu
      anchor={anchor}
      open={open}
      onClose={onClose}
      label={label}
      head={head}
    >
      <div
        className="flex min-h-0 flex-col"
        onKeyDown={(e) => {
          const typed =
            e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey;
          if (typed && searchable && e.target !== field.current)
            field.current?.focus();
        }}
      >
        {searchable && (
          <>
            <label
              data-ui="menu-search"
              className="flex flex-none items-center gap-3 rounded-full py-2 pe-5 ps-3 transition-colors hover:bg-white/10 focus-within:bg-white/10"
            >
              <LuSearch className="size-4 flex-none text-[--muted]" />
              <input
                ref={field}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t`Search`}
                aria-label={t`Search`}
                className="min-w-0 flex-1 appearance-none border-0 bg-transparent p-0 shadow-none outline-none ring-0 placeholder:text-[--muted] focus:ring-0"
              />
            </label>
            <div className="mx-3 my-1 h-px flex-none bg-white/10" />
          </>
        )}
        <MenuRows
          key={wanted}
          rows={rows}
          value={value}
          onPick={(picked) => {
            haptic('selection');
            onPick(picked);
            onClose();
          }}
        />
        {wanted && !rows.length && (
          <p className="px-4 py-3 text-sm text-[--muted]">
            {t`Nothing matches.`}
          </p>
        )}
      </div>
    </GrowMenu>
  );
}

function MenuRows<T>({
  rows,
  value,
  onPick,
}: {
  rows: Row<T>[];
  value: T;
  onPick(value: T): void;
}) {
  const windowed = rows.length > WINDOW_FROM;
  const scroller = React.useRef<HTMLDivElement>(null);
  const [rem] = React.useState(
    () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  );
  const tops = React.useMemo(() => {
    const out = [0];
    for (const row of rows) out.push(out.at(-1)! + heightOf(row) * rem);
    return out;
  }, [rows, rem]);
  const current = rows.findIndex(
    (r) => 'option' in r && r.option.value === value
  );
  // Opens around the picked option, which the menu then focuses.
  const [range, setRange] = React.useState(() => {
    const at = Math.max(0, current);
    return { first: Math.max(0, at - OVERSCAN), last: at + 2 * OVERSCAN };
  });
  const follow = React.useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const top = el.scrollTop;
    const bottom = top + el.clientHeight;
    let first = 0;
    while (first < rows.length - 1 && tops[first + 1] <= top) first++;
    let last = first;
    while (last < rows.length - 1 && tops[last] < bottom) last++;
    const next = {
      first: Math.max(0, first - OVERSCAN),
      last: Math.min(rows.length - 1, last + OVERSCAN),
    };
    setRange((r) =>
      r.first === next.first && r.last === next.last ? r : next
    );
  }, [rows.length, tops]);
  React.useLayoutEffect(() => {
    const el = scroller.current;
    if (windowed && el && current > 0)
      el.scrollTop = tops[current] - (el.clientHeight - OPTION_REM * rem) / 2;
  }, [windowed]); // eslint-disable-line react-hooks/exhaustive-deps -- only on opening
  React.useLayoutEffect(() => {
    if (windowed) follow();
  }, [windowed, follow]);

  const first = windowed ? range.first : 0;
  const last = windowed ? range.last : rows.length - 1;
  const longest = Math.min(
    MOST_CHARACTERS,
    Math.max(
      0,
      ...rows.map((r) =>
        'title' in r
          ? r.title.length
          : r.option.label.length + (r.option.note?.length ?? 0)
      )
    )
  );
  return (
    <div
      ref={scroller}
      onScroll={windowed ? follow : undefined}
      className="min-h-0 min-w-full overflow-y-auto overscroll-contain [scrollbar-width:thin]"
      // eslint-disable-next-line lingui/no-unlocalized-strings -- a CSS length
      style={windowed ? { width: `calc(${longest}ch + 5rem)` } : undefined}
    >
      {windowed && <div style={{ height: tops[first] }} />}
      {rows.slice(first, last + 1).map((row, i) =>
        'title' in row ? (
          <p
            key={`title-${first + i}`}
            className="flex items-end truncate px-4 pb-1 text-xs font-semibold uppercase tracking-wide text-[--muted]"
            style={{ height: `${TITLE_REM}rem` }}
          >
            {row.title}
          </p>
        ) : (
          <MenuButton
            key={String(row.option.value)}
            option={row.option}
            picked={row.option.value === value}
            onPick={onPick}
          />
        )
      )}
      {windowed && <div style={{ height: tops.at(-1)! - tops[last + 1] }} />}
    </div>
  );
}

function MenuButton<T>({
  option,
  picked,
  onPick,
}: {
  option: MenuOption<T>;
  picked: boolean;
  onPick(value: T): void;
}) {
  return (
    <button
      type="button"
      data-ui="menu-option"
      data-focus="own"
      aria-current={picked || undefined}
      onClick={() => onPick(option.value)}
      className={cn(
        'flex w-full items-center gap-3 rounded-full pe-5 ps-3 text-start transition-colors hover:bg-white/10 focus-visible:bg-white/20',
        picked && 'font-semibold'
      )}
      style={{ height: `${OPTION_REM}rem` }}
    >
      <LuCheck className={cn('size-4 flex-none', !picked && 'invisible')} />
      <span className="min-w-0 flex-1 truncate">{option.label}</span>
      {option.note && (
        <span className="text-sm text-[--muted]">{option.note}</span>
      )}
    </button>
  );
}
