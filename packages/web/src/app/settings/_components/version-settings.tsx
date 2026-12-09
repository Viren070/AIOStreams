import React from 'react';
import { plural, t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { toast } from 'sonner';
import {
  BiChevronDown,
  BiChevronUp,
  BiEditAlt,
  BiPlus,
  BiTrash,
} from 'react-icons/bi';
import { Button, IconButton } from '@aiostreams/ui/button';
import { Modal } from '@aiostreams/ui/modal';
import { TextInput } from '@aiostreams/ui/text-input';
import { Textarea } from '@aiostreams/ui/textarea';
import { Combobox } from '@aiostreams/ui/combobox';
import { ColorInput } from '@aiostreams/ui/color-input';
import { copyToClipboard } from '@aiostreams/ui/utils/clipboard';
import { useCommunity } from '@/lib/community';
import { currentHost } from '@/lib/hosts';
import { useRestoreFocus } from '@/lib/input';
import { formatLocale } from '@/lib/i18n';
import { useFeature } from '@/lib/jellyfin/server-info';
import { addPackLink, isAddress, usePackItems } from '@/lib/packs';
import { settings, useSetting } from '@/lib/settings';
import {
  compileQuery,
  readQuickFilterData,
  toRegExp,
  versionText,
  VERSION_FIELDS,
  type QuickFilter,
  type QuickFilterSettings,
  type VersionField,
} from '@/lib/versions';
import {
  compileBadges,
  matchBadges,
  readBadges,
  type Badge,
  type BadgeSettings,
} from '@/lib/badges';
import { SettingsRow } from './settings-card';
import { PackList } from './pack-list';
import { BadgeChip, BADGE_PACKS } from '@/features/versions/version-badges';
import { QUICK_FILTER_PACKS } from '@/features/versions/quick-filters';

const DOCS = 'https://aiostreams.org/reference/version-badges';

const names = (list: string[]) =>
  new Intl.ListFormat(formatLocale(), { type: 'conjunction' }).format(list);

function moved<T>(list: T[], from: number, by: -1 | 1): T[] {
  const to = from + by;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

function EditButton({ onClick }: { onClick: () => void }) {
  // Typing patterns with a remote is not worth it; these follow the account.
  if (currentHost().tv) return null;
  return (
    <Button
      intent="gray-outline"
      size="sm"
      className="w-full rounded-full sm:w-auto"
      onClick={onClick}
    >
      <Trans>Edit</Trans>
    </Button>
  );
}

function TvNote() {
  if (!currentHost().tv) return null;
  return (
    <span className="block">
      <Trans>Change these on a phone, a computer or in a browser.</Trans>
    </span>
  );
}

function RowActions({
  index,
  count,
  onMove,
  onRemove,
  onEdit,
}: {
  index: number;
  count: number;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  onEdit?: () => void;
}) {
  return (
    <div className="flex flex-none items-center gap-1">
      {onEdit && (
        <IconButton
          size="sm"
          intent="gray-subtle"
          className="rounded-full"
          icon={<BiEditAlt />}
          aria-label={t`Edit`}
          onClick={onEdit}
        />
      )}
      <IconButton
        size="sm"
        intent="gray-subtle"
        className="rounded-full"
        icon={<BiChevronUp />}
        aria-label={t`Move up`}
        disabled={index === 0}
        onClick={() => onMove(-1)}
      />
      <IconButton
        size="sm"
        intent="gray-subtle"
        className="rounded-full"
        icon={<BiChevronDown />}
        aria-label={t`Move down`}
        disabled={index === count - 1}
        onClick={() => onMove(1)}
      />
      <IconButton
        size="sm"
        intent="alert-subtle"
        className="rounded-full"
        icon={<BiTrash />}
        aria-label={t`Remove`}
        onClick={onRemove}
      />
    </div>
  );
}

const packCount = (count: number) =>
  plural(count, { one: '# pack', other: '# packs' });

export function QuickFiltersRow() {
  const [{ links, filters }] = useSetting(settings.playback.quickFilters);
  const [open, setOpen] = React.useState(false);
  const own = names(filters.map((f) => f.name));
  const packs = packCount(links.length);
  const summary =
    links.length && filters.length
      ? t`${own}, plus ${packs}`
      : links.length
        ? packs
        : filters.length
          ? own
          : t`Pills above the version list that each apply a search you save, such as one for 4K versions.`;
  return (
    <>
      <SettingsRow
        label={t`Quick filters`}
        help={
          <>
            {summary}
            <TvNote />
          </>
        }
      >
        <EditButton onClick={() => setOpen(true)} />
      </SettingsRow>
      <QuickFiltersModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

const blankFilter = (): QuickFilter => ({ name: '', query: '' });

function QuickFiltersModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [saved, save] = useSetting(settings.playback.quickFilters);
  const [draft, setDraft] = React.useState<QuickFilterSettings>(saved);
  const [pasted, setPasted] = React.useState('');
  const [importError, setImportError] = React.useState<string>();
  const hasFields = useFeature('versions');
  const { base } = useCommunity();
  const restoreFocus = useRestoreFocus(open);
  React.useEffect(() => {
    if (!open) return;
    setDraft({
      links: saved.links,
      filters: saved.filters.length ? saved.filters : [blankFilter()],
    });
    setPasted('');
    setImportError(undefined);
    // Only a fresh opening starts over from what is saved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const setFilters = (next: (filters: QuickFilter[]) => QuickFilter[]) =>
    setDraft((d) => ({ ...d, filters: next(d.filters) }));
  const change = (index: number, patch: Partial<QuickFilter>) =>
    setFilters((list) =>
      list.map((f, i) => (i === index ? { ...f, ...patch } : f))
    );
  const finished = (f: QuickFilter) => f.name.trim() && f.query.trim();
  const done = () => {
    save({ links: draft.links, filters: draft.filters.filter(finished) });
    onClose();
  };
  const importPasted = () => {
    const text = pasted.trim();
    if (isAddress(text)) {
      setDraft({ ...draft, links: addPackLink(draft.links, text, base) });
      setPasted('');
      setImportError(undefined);
      return;
    }
    let found: QuickFilter[] = [];
    try {
      found = readQuickFilterData(JSON.parse(text));
    } catch {}
    if (!found.length) {
      setImportError(t`That has no quick filters this app can read.`);
      return;
    }
    const count = found.length;
    setFilters((list) => [
      ...list.filter((f) => f.name.trim() || f.query.trim()),
      ...found,
    ]);
    setPasted('');
    setImportError(undefined);
    toast.success(
      plural(count, {
        one: 'Added # quick filter',
        other: 'Added # quick filters',
      })
    );
  };
  return (
    <Modal
      data-ui="dialog"
      data-name="quick-filters"
      open={open}
      onOpenChange={(next) => !next && onClose()}
      onCloseAutoFocus={restoreFocus}
      title={t`Quick filters`}
      description={
        <>
          <Trans>
            Each filter shows as a pill above the version list. Its search is
            words that must all appear, or a regular expression between slashes,
            such as /2160p|4k/. Case never matters.
          </Trans>
          {hasFields ? (
            <>
              {' '}
              <Trans>
                Pick fields to search only those parts of a version.
              </Trans>
            </>
          ) : null}
        </>
      }
      contentClass="max-w-2xl"
    >
      <div className="space-y-6">
        <section data-ui="quick-filter-packs" className="space-y-2">
          <p className="font-semibold">
            <Trans>Packs</Trans>
          </p>
          <p className="text-sm text-[--muted]">
            <Trans>
              Link quick filters someone shares. They stay up to date with their
              author's changes.
            </Trans>
          </p>
          <PackList
            reader={QUICK_FILTER_PACKS}
            links={draft.links}
            onChange={(links) => setDraft((d) => ({ ...d, links }))}
            count={(n) =>
              plural(n, { one: '# quick filter', other: '# quick filters' })
            }
            browseTitle={t`Quick filters from the community`}
          />
        </section>

        <section data-ui="own-quick-filters" className="space-y-3">
          <p className="font-semibold">
            <Trans>Your quick filters</Trans>
          </p>
          <p className="text-sm text-[--muted]">
            <Trans>These come before the packs' filters.</Trans>
          </p>
          {draft.filters.map((filter, index) => {
            const invalid =
              !!filter.query.trim() && !compileQuery(filter.query);
            return (
              <div
                key={index}
                data-ui="quick-filter"
                className="space-y-2 rounded-xl border border-white/10 p-3"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                  <div className="sm:w-40 sm:flex-none">
                    <TextInput
                      aria-label={t`Name`}
                      placeholder={t`Name`}
                      value={filter.name}
                      onValueChange={(name) => change(index, { name })}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <TextInput
                      aria-label={t`Search`}
                      placeholder={t`Words or /pattern/`}
                      value={filter.query}
                      onValueChange={(query) => change(index, { query })}
                      error={
                        invalid
                          ? t`That is not a valid regular expression.`
                          : undefined
                      }
                      className="font-mono text-sm"
                    />
                  </div>
                  <RowActions
                    index={index}
                    count={draft.filters.length}
                    onMove={(by) =>
                      setFilters((list) => moved(list, index, by))
                    }
                    onRemove={() =>
                      setFilters((list) => list.filter((_, i) => i !== index))
                    }
                  />
                </div>
                {hasFields ? (
                  <FieldsPicker
                    value={filter.fields}
                    onValueChange={(fields) => change(index, { fields })}
                  />
                ) : null}
              </div>
            );
          })}
          <Button
            intent="gray-outline"
            size="sm"
            className="rounded-full"
            leftIcon={<BiPlus />}
            onClick={() => setFilters((list) => [...list, blankFilter()])}
          >
            <Trans>Add a filter</Trans>
          </Button>
        </section>

        <section data-ui="quick-filter-import" className="space-y-2">
          <Textarea
            label={t`Import`}
            help={t`Paste quick filters as JSON to add them to yours, or paste a pack's address to link it.`}
            value={pasted}
            onValueChange={setPasted}
            error={importError}
            className="min-h-20 font-mono text-xs"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              intent="gray-outline"
              size="sm"
              className="rounded-full"
              disabled={!pasted.trim()}
              onClick={importPasted}
            >
              <Trans>Import</Trans>
            </Button>
            <CopyButton
              json={{ quickFilters: draft.filters.filter(finished) }}
            />
          </div>
        </section>
      </div>
      <ModalFooter onCancel={onClose} onSave={done} />
    </Modal>
  );
}

function CopyButton({ json }: { json: object }) {
  return (
    <Button
      intent="gray-outline"
      size="sm"
      className="rounded-full"
      onClick={() =>
        void copyToClipboard(JSON.stringify(json, null, 2), {
          onSuccess: () => toast.success(t`Copied as JSON`),
          onError: () => toast.error(t`Could not copy them`),
        })
      }
    >
      <Trans>Copy as JSON</Trans>
    </Button>
  );
}

function FieldsPicker({
  label,
  help,
  value,
  onValueChange,
}: {
  label?: string;
  help?: string;
  value: VersionField[] | undefined;
  onValueChange: (fields: VersionField[]) => void;
}) {
  return (
    <Combobox
      multiple
      label={label}
      help={help}
      aria-label={label ? undefined : t`Fields`}
      placeholder={t`All fields`}
      emptyMessage={t`Nothing matches.`}
      options={VERSION_FIELDS.map((field) => ({
        value: field,
        label: field,
        textValue: field,
      }))}
      value={value ?? []}
      onValueChange={(fields) => onValueChange(fields as VersionField[])}
    />
  );
}

function ModalFooter({
  onCancel,
  onSave,
}: {
  onCancel: () => void;
  onSave: () => void;
}) {
  return (
    <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:items-center">
      <a
        href={DOCS}
        target="_blank"
        rel="noreferrer"
        className="text-sm text-[--muted] underline-offset-4 hover:text-white hover:underline sm:me-auto"
      >
        <Trans>How these work</Trans>
      </a>
      <Button intent="gray-outline" className="rounded-full" onClick={onCancel}>
        <Trans>Cancel</Trans>
      </Button>
      <Button intent="white" className="rounded-full" onClick={onSave}>
        <Trans>Save</Trans>
      </Button>
    </div>
  );
}

export function BadgesRow() {
  const [{ links, badges }] = useSetting(settings.playback.badges);
  const [open, setOpen] = React.useState(false);
  const packs = packCount(links.length);
  const own = plural(badges.length, {
    one: '# badge of your own',
    other: '# badges of your own',
  });
  const summary =
    links.length && badges.length
      ? t`${packs} and ${own}`
      : links.length
        ? packs
        : badges.length
          ? own
          : t`Small labels on each version for what it has, from packs you link or badges you make.`;
  return (
    <>
      <SettingsRow
        label={t`Badges`}
        help={
          <>
            {summary}
            <TvNote />
          </>
        }
      >
        <EditButton onClick={() => setOpen(true)} />
      </SettingsRow>
      <BadgesModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

const blankBadge = (): Badge => ({ label: '', match: '' });

function BadgesModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [saved, save] = useSetting(settings.playback.badges);
  const [draft, setDraft] = React.useState<BadgeSettings>(saved);
  const [editing, setEditing] = React.useState<number | null>(null);
  const [pasted, setPasted] = React.useState('');
  const [importError, setImportError] = React.useState<string>();
  const [sample, setSample] = React.useState('');
  const restoreFocus = useRestoreFocus(open);
  React.useEffect(() => {
    if (!open) return;
    setDraft(saved);
    setEditing(null);
    setPasted('');
    setImportError(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const { base } = useCommunity();
  const packs = usePackItems(BADGE_PACKS, draft.links);
  const tried = React.useMemo(() => {
    if (!sample.trim()) return [];
    return matchBadges(
      versionText({ aiostreams: undefined, Name: sample }),
      compileBadges([...draft.badges, ...packs])
    );
  }, [sample, draft.badges, packs]);

  const setBadges = (badges: Badge[]) => setDraft((d) => ({ ...d, badges }));
  const importPasted = () => {
    const text = pasted.trim();
    if (isAddress(text)) {
      setDraft({ ...draft, links: addPackLink(draft.links, text, base) });
      setPasted('');
      setImportError(undefined);
      return;
    }
    let found: Badge[] | null = null;
    try {
      found = readBadges(JSON.parse(text));
    } catch {}
    if (!found?.length) {
      setImportError(t`That has no badges this app can read.`);
      return;
    }
    const count = found.length;
    setBadges([...draft.badges, ...found]);
    setPasted('');
    setImportError(undefined);
    toast.success(
      plural(count, { one: 'Added # badge', other: 'Added # badges' })
    );
  };
  const done = () => {
    save({
      links: draft.links,
      badges: draft.badges.filter((b) => b.label.trim() && b.match.trim()),
    });
    onClose();
  };

  return (
    <Modal
      data-ui="dialog"
      data-name="badges"
      open={open}
      onOpenChange={(next) => !next && onClose()}
      onCloseAutoFocus={restoreFocus}
      title={t`Badges`}
      description={
        <Trans>
          A badge shows on each version whose text matches its pattern: the name
          and description your formatter writes, the file name, and the tags
          read from it.
        </Trans>
      }
      contentClass="max-w-3xl"
    >
      <div className="space-y-6">
        <section data-ui="badge-packs" className="space-y-2">
          <p className="font-semibold">
            <Trans>Packs</Trans>
          </p>
          <p className="text-sm text-[--muted]">
            <Trans>
              Link a pack someone shares, in this app's format or the one Fusion
              and Nuvio use. It stays up to date with its author's changes.
            </Trans>
          </p>
          <PackList
            reader={BADGE_PACKS}
            links={draft.links}
            onChange={(links) => setDraft((d) => ({ ...d, links }))}
            count={(n) => plural(n, { one: '# badge', other: '# badges' })}
            browseTitle={t`Badges from the community`}
          />
        </section>

        <section data-ui="own-badges" className="space-y-2">
          <p className="font-semibold">
            <Trans>Your badges</Trans>
          </p>
          <p className="text-sm text-[--muted]">
            <Trans>
              These come before the packs' badges. Badges that share a group are
              alternatives: only the first that matches shows.
            </Trans>
          </p>
          {draft.badges.map((badge, index) =>
            editing === index ? (
              <BadgeForm
                key={index}
                badge={badge}
                onChange={(next) =>
                  setBadges(
                    draft.badges.map((b, i) => (i === index ? next : b))
                  )
                }
                onDone={() => setEditing(null)}
              />
            ) : (
              <div
                key={index}
                data-ui="own-badge"
                className="flex items-center gap-3 rounded-xl border border-white/10 p-2 ps-3"
              >
                {badge.label && badge.match ? (
                  <BadgeChip badge={badge} />
                ) : (
                  <span className="text-sm text-[--muted]">
                    <Trans>Unfinished</Trans>
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{badge.label}</p>
                  <p className="truncate font-mono text-xs text-[--muted]">
                    {badge.match}
                  </p>
                </div>
                <RowActions
                  index={index}
                  count={draft.badges.length}
                  onEdit={() => setEditing(index)}
                  onMove={(by) => setBadges(moved(draft.badges, index, by))}
                  onRemove={() => {
                    setBadges(draft.badges.filter((_, i) => i !== index));
                    setEditing(null);
                  }}
                />
              </div>
            )
          )}
          <Button
            intent="gray-outline"
            size="sm"
            className="rounded-full"
            leftIcon={<BiPlus />}
            onClick={() => {
              setBadges([...draft.badges, blankBadge()]);
              setEditing(draft.badges.length);
            }}
          >
            <Trans>Add a badge</Trans>
          </Button>
        </section>

        <section data-ui="badge-import" className="space-y-2">
          <Textarea
            label={t`Import`}
            help={t`Paste badges as JSON to add them to yours, or paste a pack's address to link it.`}
            value={pasted}
            onValueChange={setPasted}
            error={importError}
            className="min-h-24 font-mono text-xs"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              intent="gray-outline"
              size="sm"
              className="rounded-full"
              disabled={!pasted.trim()}
              onClick={importPasted}
            >
              <Trans>Import</Trans>
            </Button>
            <CopyButton
              json={{
                badges: draft.badges.filter(
                  (b) => b.label.trim() && b.match.trim()
                ),
              }}
            />
          </div>
        </section>

        <section data-ui="badge-try" className="space-y-2">
          <TextInput
            label={t`Try them`}
            help={t`Type a release name to see the badges it gets.`}
            value={sample}
            onValueChange={setSample}
          />
          {!!sample.trim() && (
            <div className="flex min-h-6 flex-wrap gap-1">
              {tried.length ? (
                tried.map((badge) => (
                  <BadgeChip key={badge.image ?? badge.label} badge={badge} />
                ))
              ) : (
                <span className="text-sm text-[--muted]">
                  <Trans>No badges match.</Trans>
                </span>
              )}
            </div>
          )}
        </section>
      </div>
      <ModalFooter onCancel={onClose} onSave={done} />
    </Modal>
  );
}

const colorFields = () =>
  [
    ['color', t`Text`],
    ['background', t`Background`],
    ['border', t`Border`],
  ] as const;

const OPTIONAL = [
  'image',
  'color',
  'background',
  'border',
  'group',
  'fields',
] as const;

function BadgeForm({
  badge,
  onChange,
  onDone,
}: {
  badge: Badge;
  onChange: (badge: Badge) => void;
  onDone: () => void;
}) {
  const set = (patch: Partial<Badge>) => {
    const next: Badge = { ...badge, ...patch };
    for (const key of OPTIONAL)
      if (!next[key] || next[key].length === 0) delete next[key];
    onChange(next);
  };
  const invalid = !!badge.match.trim() && !toRegExp(badge.match);
  const hasFields = useFeature('versions');
  return (
    <div
      data-ui="badge-form"
      className="space-y-3 rounded-xl border border-white/20 p-3"
    >
      <div className="flex items-center gap-3">
        <span className="text-sm text-[--muted]">
          <Trans>Preview</Trans>
        </span>
        {badge.label ? <BadgeChip badge={badge} /> : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextInput
          label={t`Label`}
          value={badge.label}
          onValueChange={(label) => set({ label })}
        />
        <TextInput
          label={t`Group`}
          help={t`Optional. Only the first badge of a group that matches shows.`}
          value={badge.group ?? ''}
          onValueChange={(group) => set({ group })}
        />
      </div>
      <TextInput
        label={t`Pattern`}
        help={t`A regular expression. Case never matters.`}
        value={badge.match}
        onValueChange={(match) => set({ match })}
        error={invalid ? t`That is not a valid regular expression.` : undefined}
        className="font-mono text-sm"
      />
      {hasFields ? (
        <FieldsPicker
          label={t`Fields`}
          help={t`Optional. Match only these parts of a version, named as the formatter names them, such as seMatched for the stream expression it matched.`}
          value={badge.fields}
          onValueChange={(fields) => set({ fields })}
        />
      ) : null}
      <TextInput
        label={t`Image`}
        help={t`Optional. An image address, shown in place of the label.`}
        placeholder="https://"
        value={badge.image ?? ''}
        onValueChange={(image) => set({ image })}
      />
      <div className="space-y-3">
        {colorFields().map(([key, label]) => (
          <ColorInput
            key={key}
            allowEmpty
            label={label}
            placeholder={t`Default`}
            value={badge[key] ?? ''}
            onValueChange={(value) => set({ [key]: value } as Partial<Badge>)}
          />
        ))}
      </div>
      <Button
        intent="gray-outline"
        size="sm"
        className="rounded-full"
        onClick={onDone}
      >
        <Trans>Done</Trans>
      </Button>
    </div>
  );
}
