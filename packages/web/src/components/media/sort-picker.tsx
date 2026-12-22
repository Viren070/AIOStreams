import { t } from '@lingui/core/macro';
import { LuArrowDownWideNarrow, LuArrowUpNarrowWide } from 'react-icons/lu';
import { useSearchParam } from '@/hooks/use-search-param';
import { FilterChip } from '@/components/filter-bar';

/* eslint-disable lingui/no-unlocalized-strings -- Jellyfin's sort names */
export const SORTS = {
  name: 'SortName',
  added: 'DateCreated,SortName',
  released: 'PremiereDate,ProductionYear,SortName',
  rating: 'CommunityRating,SortName',
  runtime: 'Runtime,SortName',
} as const;
/* eslint-enable lingui/no-unlocalized-strings */

export type SortKey = keyof typeof SORTS;

export interface Sort {
  key: SortKey;
  descending: boolean;
}

const label = (key: SortKey) =>
  ({
    name: t`Name`,
    added: t`Date added`,
    released: t`Release date`,
    rating: t`Rating`,
    runtime: t`Runtime`,
  })[key];

/** Names start from A; the rest from the newest, best or longest. */
export const sortFor = (key: SortKey): Sort => ({
  key,
  descending: key !== 'name',
});

export function useSortParam(
  keys: SortKey[],
  fallback: SortKey
): [Sort, (next: Sort) => void] {
  const [param, setParam] = useSearchParam('sort');
  const [name, way] = (param ?? '').split('-');
  const key = keys.find((k) => k === name) ?? fallback;
  const sort =
    way === 'asc' || way === 'desc'
      ? { key, descending: way === 'desc' }
      : sortFor(key);
  const set = (next: Sort) => {
    const turned = next.descending !== sortFor(next.key).descending;
    const value = turned
      ? `${next.key}-${next.descending ? 'desc' : 'asc'}`
      : next.key;
    setParam(value === fallback ? undefined : value);
  };
  return [sort, set];
}

export function SortPicker({
  keys,
  value,
  onChange,
}: {
  keys: SortKey[];
  value: Sort;
  onChange(next: Sort): void;
}) {
  return (
    <div
      data-ui="sort-picker"
      className="over-art flex flex-none items-center rounded-full bg-white/[0.08]"
    >
      <FilterChip
        name="sort"
        label={t`Sort by`}
        bare
        sections={[
          { options: keys.map((key) => ({ value: key, label: label(key) })) },
        ]}
        value={value.key}
        onChange={(next) => onChange(sortFor(next))}
        className="bg-transparent pe-3 hover:bg-white/10"
      />
      <span aria-hidden className="h-5 w-px flex-none bg-white/10" />
      <button
        type="button"
        data-name="sort-order"
        aria-label={value.descending ? t`Descending` : t`Ascending`}
        onClick={() => onChange({ ...value, descending: !value.descending })}
        className="flex h-9 w-11 flex-none items-center justify-center rounded-full transition-colors hover:bg-white/10"
      >
        {value.descending ? <LuArrowDownWideNarrow /> : <LuArrowUpNarrowWide />}
      </button>
    </div>
  );
}
