import React from 'react';
import { plural, t } from '@lingui/core/macro';
import { LuArrowDown, LuArrowUp, LuX } from 'react-icons/lu';
import { Trans } from '@lingui/react/macro';
import { toast } from '@/lib/toast';
import { Select } from '@aiostreams/ui/select';
import { Button, IconButton } from '@aiostreams/ui/button';
import { BasicField } from '@aiostreams/ui/basic-field';
import { cn } from '@aiostreams/ui/core/styling';
import { LANGUAGES, languageName } from '@/lib/languages';
import { focusOn } from '@/lib/input';
import { useSettingsLayer } from '@/lib/settings';
import { SettingsRow } from './settings-card';

export const deviceOnly = (help?: string) => {
  const kept = t`Kept on this device.`;
  return help ? `${help} ${kept}` : kept;
};

/** A device setting among a profile's, shown only for this device's own settings. */
export function DeviceOnly({ children }: { children: React.ReactElement }) {
  return useSettingsLayer() ? null : children;
}

export const DOCS_URL = 'https://aiostreams.org';

export const seconds = (count: number) =>
  plural(count, { one: '# second', other: '# seconds' });

export const languageOptions = () =>
  LANGUAGES.map((l) => ({ value: l.code, label: languageName(l) }));

/** Rows in order, each movable and, unless `fixed`, removable. */
export function OrderedList<T>({
  ui,
  items,
  keyOf,
  nameOf,
  detail,
  controls,
  fixed,
  fallbackFocus,
  onChange,
}: {
  ui: string;
  items: T[];
  keyOf: (item: T) => string;
  nameOf: (item: T) => string;
  /** A line under the name. */
  detail?: (item: T) => React.ReactNode;
  /** Before the move buttons. */
  controls?: (item: T, index: number) => React.ReactNode;
  fixed?: boolean;
  /** Takes focus when the last row goes. */
  fallbackFocus?: React.RefObject<HTMLElement | null>;
  onChange: (next: T[]) => void;
}) {
  const list = React.useRef<HTMLOListElement>(null);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };
  // A removed row takes focus with it, so the next row's button takes it over.
  const removed = React.useRef<number | null>(null);
  React.useLayoutEffect(() => {
    const at = removed.current;
    if (at === null) return;
    removed.current = null;
    const left =
      list.current?.querySelectorAll<HTMLElement>('[data-name=remove]');
    const next =
      left?.[Math.min(at, left.length - 1)] ?? fallbackFocus?.current;
    if (next) focusOn(next);
  }, [items, fallbackFocus]);
  const remove = (at: number) => {
    removed.current = at;
    onChange(items.filter((_, i) => i !== at));
  };
  const button = (
    name: string,
    label: string,
    icon: React.ReactElement,
    onClick: () => void,
    dim = false
  ) => (
    <IconButton
      data-name={name}
      size="sm"
      intent={name === 'remove' ? 'alert-subtle' : 'gray-subtle'}
      // Enabled at the ends, as a remote's focus can't rest on a disabled button.
      className={cn('size-8 shrink-0 rounded-full', dim && 'opacity-40')}
      icon={icon}
      aria-label={label}
      aria-disabled={dim || undefined}
      onClick={onClick}
    />
  );
  if (!items.length) return null;
  return (
    <ol ref={list} data-ui={ui} className="space-y-1">
      {items.map((item, i) => {
        const name = nameOf(item);
        return (
          <li
            key={keyOf(item)}
            className="flex items-center gap-2 rounded-xl bg-[--subtle] py-1 ps-3 pe-1"
          >
            <span className="w-4 shrink-0 text-sm tabular-nums text-[--muted]">
              {i + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">{name}</span>
              {detail && (
                <span className="block truncate text-xs text-[--muted]">
                  {detail(item)}
                </span>
              )}
            </span>
            {controls?.(item, i)}
            {button(
              'up',
              t`Move ${name} up`,
              <LuArrowUp />,
              () => move(i, i - 1),
              i === 0
            )}
            {button(
              'down',
              t`Move ${name} down`,
              <LuArrowDown />,
              () => move(i, i + 1),
              i === items.length - 1
            )}
            {!fixed &&
              button('remove', t`Remove ${name}`, <LuX />, () => remove(i))}
          </li>
        );
      })}
    </ol>
  );
}

/** Languages in order, each movable, with a picker for another. */
export function LanguageList({
  label,
  help,
  options,
  value,
  max,
  fixed,
  onChange,
}: {
  label: string;
  help: string;
  options: { value: string; label: string }[];
  value: string[];
  /** One for a server that keeps only Jellyfin's single language. */
  max?: number;
  /** Every option always listed, only reordered. */
  fixed?: boolean;
  onChange: (next: string[]) => void;
}) {
  const add = React.useRef<HTMLButtonElement>(null);
  return (
    <BasicField label={label} help={help}>
      <OrderedList
        ui="language-list"
        items={value}
        keyOf={(code) => code}
        nameOf={(code) => options.find((o) => o.value === code)?.label ?? code}
        fixed={fixed}
        fallbackFocus={add}
        onChange={onChange}
      />
      {!fixed && (max === undefined || value.length < max) && (
        <Select
          ref={add}
          // Required leaves the placeholder out of the list it opens.
          required
          placeholder={
            value.length ? t`Add another language` : t`Add a language`
          }
          options={options.filter((o) => !value.includes(o.value))}
          value=""
          onValueChange={(v) => v && onChange([...value, v])}
        />
      )}
    </BasicField>
  );
}

export function FilesRow({
  label,
  help,
  accept,
  addLabel,
  names,
  add,
  remove,
}: {
  label: string;
  help: string;
  accept: string;
  addLabel: string;
  /** Null until they are read. */
  names: string[] | null;
  add(file: File): Promise<unknown>;
  remove(name: string): Promise<unknown>;
}) {
  const picker = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const run = (task: Promise<unknown>) => {
    setBusy(true);
    task
      .catch((e: Error) => toast.error(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <div className="flex flex-col gap-3">
      <SettingsRow label={label} help={help}>
        <input
          ref={picker}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) run(add(file));
          }}
        />
        <Button
          intent="gray-outline"
          className="w-full rounded-full sm:w-auto"
          disabled={names === null || busy}
          onClick={() => picker.current?.click()}
        >
          {addLabel}
        </Button>
      </SettingsRow>
      {names?.map((name) => (
        <div key={name} className="flex items-center justify-between gap-3">
          <span className="min-w-0 truncate font-mono text-sm">{name}</span>
          <Button
            intent="gray-outline"
            size="sm"
            className="flex-none rounded-full"
            disabled={busy}
            onClick={() => run(remove(name))}
          >
            <Trans>Remove</Trans>
          </Button>
        </div>
      ))}
    </div>
  );
}

export function ShaderFilesRow({
  help,
  accept,
  read,
  add,
  remove,
}: {
  help: string;
  accept: string;
  read(): Promise<string[]>;
  add(name: string, text: string): Promise<string[]>;
  remove(name: string): Promise<string[]>;
}) {
  const [names, setNames] = React.useState<string[] | null>(null);
  React.useEffect(() => {
    read().then(setNames, () => setNames([]));
  }, [read]);
  return (
    <FilesRow
      label={t`Shaders`}
      help={help}
      accept={accept}
      addLabel={t`Add a shader`}
      names={names}
      add={(file) =>
        file
          .text()
          .then((text) => add(file.name, text))
          .then(setNames)
      }
      remove={(name) => remove(name).then(setNames)}
    />
  );
}
