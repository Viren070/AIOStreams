import { plural, t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import React from 'react';
import { Skeleton } from '@aiostreams/ui/skeleton';
import { LuffyError } from '@aiostreams/ui/shared/luffy-error';
import { useSession } from '@/lib/jellyfin/session';
import {
  defaultGenre,
  needsGenre,
  useGenres,
  useItemPages,
  libraryTypes,
  useViews,
  type ItemFilter,
} from '@/lib/jellyfin/queries';
import { useInView } from '@/hooks/use-in-view';
import { navigate, to } from '@/lib/paths';
import { genreName } from '@/lib/format';
import { lastCatalog, rememberCatalog } from '@/lib/settings';
import { useFeature, useServerInfo } from '@/lib/jellyfin/server-info';
import {
  SORTS,
  SortPicker,
  useSortParam,
  type SortKey,
} from '@/components/media/sort-picker';
import { useSearchParam } from '@/hooks/use-search-param';
import { FilterChip, TABS_ROW } from '@/components/filter-bar';
import { PillTabs } from '@/components/pill-tabs';
import type { MenuSection } from '@/components/option-menu';
import { MixedGrid } from '@/components/media/mixed-grid';
import { NoCatalogs } from '@/components/media/no-catalogs';
import { PageBody, PageHeader, PageMessage } from '@/components/shell/page';
import { TitlePicker } from '@/components/shell/title-picker';
import type { BaseItemDto } from '@/lib/jellyfin/types';

const FILTERS: { value: ItemFilter | undefined; label: string }[] = [
  {
    value: undefined,
    get label() {
      return t`All`;
    },
  },
  {
    value: 'unplayed',
    get label() {
      return t`Unwatched`;
    },
  },
  {
    value: 'resumable',
    get label() {
      return t`In progress`;
    },
  },
  {
    value: 'played',
    get label() {
      return t`Watched`;
    },
  },
  {
    value: 'favorite',
    get label() {
      return t`Favourites`;
    },
  },
];

/** A catalog finds their few matches only by reading page after page. */
const STOCK_FILTERS: ItemFilter[] = ['resumable', 'played', 'favorite'];

/** A catalog keeps its own order; a server's own library sorts as asked. */
const LIBRARY_SORTS: SortKey[] = [
  'name',
  'added',
  'released',
  'rating',
  'runtime',
];

export type Kind = 'Movie' | 'Series' | 'BoxSet';

const KINDS: { kind: Kind; label: string; collectionType: string }[] = [
  {
    kind: 'Movie',
    collectionType: 'movies',
    get label() {
      return t`Movies`;
    },
  },
  {
    kind: 'Series',
    collectionType: 'tvshows',
    get label() {
      return t`Shows`;
    },
  },
  {
    kind: 'BoxSet',
    collectionType: 'boxsets',
    get label() {
      return t`Collections`;
    },
  },
];

/** Stands for "no filter" in the picker, which has no empty option. */
const ALL = '\u0000all';

function kindOf(view: BaseItemDto | undefined): Kind | undefined {
  return KINDS.find((k) => k.collectionType === view?.CollectionType)?.kind;
}

/**
 * A catalog's genre extra is whatever filter it offers under that name: genres,
 * but also years, services or languages.
 */
function GenreFilter({
  genres,
  withAll,
  value,
  onChange,
}: {
  genres: BaseItemDto[];
  withAll: boolean;
  value: string | null;
  onChange(name: string | null): void;
}) {
  return (
    <FilterChip
      name="genre"
      label={t`Filter`}
      bare
      sections={[
        {
          options: [
            ...(withAll ? [{ value: ALL, label: t`All` }] : []),
            ...genres.map((g) => ({
              value: g.Name ?? '',
              label: genreName(g.Name ?? ''),
            })),
          ],
        },
      ]}
      value={value ?? ALL}
      onChange={(next) => onChange(next === ALL ? null : next)}
    />
  );
}

/** A catalog with no kind of its own goes with the kind shown, which filters it. */
function catalogSections(
  views: BaseItemDto[],
  current: Kind
): MenuSection<string>[] {
  const sections = [...KINDS]
    .sort((a, b) => Number(b.kind === current) - Number(a.kind === current))
    .map((k) => ({
      title: k.label,
      options: views
        .filter(
          (v) =>
            kindOf(v) === k.kind ||
            (k.kind === current && !kindOf(v) && current !== 'BoxSet')
        )
        .map((v) => ({ value: v.Id!, label: v.Name ?? '' })),
    }))
    .filter((section) => section.options.length);
  return sections.length > 1
    ? sections
    : sections.map(({ options }) => ({ options }));
}

export function DiscoverPage({
  viewId,
  genre,
  kind,
}: {
  viewId: string;
  genre?: string;
  kind?: string;
}) {
  const { client } = useSession();
  const views = useViews();
  const genres = useGenres(viewId);
  const all = views.data?.Items ?? [];
  const view = all.find((v) => v.Id === viewId);
  const { stock } = useServerInfo();
  const filters = stock
    ? FILTERS
    : FILTERS.filter((f) => !f.value || !STOCK_FILTERS.includes(f.value));
  const [filterParam, setFilterParam] = useSearchParam('filter');
  const filter = filters.find((f) => f.value === filterParam)?.value;
  const [sort, setSort] = useSortParam(LIBRARY_SORTS, 'name');
  const [sortParam] = useSearchParam('sort');
  const kept = { filter: filterParam, sort: sortParam };

  const current: Kind = (KINDS.find((k) => k.kind === kind)?.kind ??
    kindOf(view) ??
    'Movie') as Kind;
  // A catalog with no kind of its own holds any kind, so every tab offers it
  // and filters it.
  const untyped = all.some((v) => !kindOf(v));
  const offered = KINDS.filter(
    (k) =>
      k.kind === current ||
      all.some((v) => kindOf(v) === k.kind) ||
      (untyped && k.kind !== 'BoxSet')
  );

  const required = useFeature('genreRequired') && needsGenre(view);
  const opening = defaultGenre(genres.data?.Items, required);
  const pickable = React.useMemo(
    () => genres.data?.Items?.filter((g) => g.Name !== 'None') ?? [],
    [genres.data]
  );
  // A catalog that needs a genre and lacks None has no All.
  const withAll = !required || opening?.Name === 'None';
  // The genre travels by name, as its id belongs to the catalog it came from.
  const genreItem = genre
    ? genres.data?.Items?.find(
        (g) => g.Name?.toLowerCase() === genre.toLowerCase()
      )
    : opening;
  const pages = useItemPages(viewId, {
    filter,
    types: view && kindOf(view) === current ? libraryTypes(view) : current,
    genreId: genreItem?.Id,
    recursive: true,
    enabled: !!view && !genres.isLoading,
    ...(stock && { sortBy: SORTS[sort.key], descending: sort.descending }),
  });
  const items = pages.data?.pages.flatMap((p) => p.Items ?? []) ?? [];
  // A catalog's total is a guess until it has been read to the end.
  const total =
    stock || !pages.hasNextPage
      ? pages.data?.pages.at(-1)?.TotalRecordCount
      : undefined;

  React.useEffect(() => {
    if (view) rememberCatalog(viewId, current);
  }, [view, viewId, current]);

  // A genre carried from another catalog is dropped when this one lacks it.
  React.useEffect(() => {
    if (genre && genres.isSuccess && !genreItem)
      navigate(
        to.discover(viewId, { kind, filter: filterParam, sort: sortParam }),
        { replace: true }
      );
  }, [
    genre,
    genres.isSuccess,
    genreItem,
    viewId,
    kind,
    filterParam,
    sortParam,
  ]);

  // Collections excepted, which a catalog with no kind rarely holds.
  const kindFor = (target: BaseItemDto | undefined): Kind =>
    kindOf(target) ?? (current === 'BoxSet' ? 'Movie' : current);

  const open = (id: string, next: Kind) =>
    navigate(
      to.discover(id, {
        genre: genre ?? undefined,
        kind: kindOf(all.find((v) => v.Id === id)) === next ? undefined : next,
        ...(id === viewId && kept),
      })
    );

  /*
   * The type switch: the catalog of the same name in the other type when
   * there is one, else this catalog filtered when it holds both, else the one
   * of that type last browsed.
   */
  const switchKind = (next: Kind) => {
    if (next === current) return;
    const sibling = all.find(
      (v) => v.Name === view?.Name && kindOf(v) === next && v.Id !== viewId
    );
    if (sibling) return open(sibling.Id!, next);
    if (view && !kindOf(view)) return open(viewId, next);
    if (items.some((i) => i.Type === next)) return open(viewId, next);
    const previous = lastCatalog(next);
    const target =
      all.find((v) => v.Id === previous && kindOf(v) === next) ??
      all.find((v) => kindOf(v) === next);
    if (target) return open(target.Id!, next);
  };

  const sentinel = useInView<HTMLDivElement>(
    () => {
      if (pages.hasNextPage && !pages.isFetchingNextPage)
        void pages.fetchNextPage();
    },
    '800px',
    [items.length, viewId, genre, current, filter]
  );

  const name = view?.Name ?? t`Discover`;

  return (
    <PageBody>
      <div className="space-y-6">
        <PageHeader
          title={
            all.length > 1 ? (
              <TitlePicker
                title={name}
                label={t`Catalog`}
                sections={catalogSections(all, current)}
                value={viewId}
                onChange={(id) =>
                  open(id, kindFor(all.find((v) => v.Id === id)))
                }
              />
            ) : (
              name
            )
          }
          beside={
            total != null &&
            !filter && (
              <span data-ui="discover-count" className="text-[--muted]">
                {plural(total, { one: '# title', other: '# titles' })}
              </span>
            )
          }
          bar={
            <>
              {offered.length > 1 && (
                <PillTabs
                  pick="press"
                  name="kind"
                  options={offered.map((k) => ({
                    value: k.kind,
                    label: k.label,
                  }))}
                  value={current}
                  onChange={switchKind}
                  className={TABS_ROW}
                />
              )}
              {pickable.length > 0 && (
                <GenreFilter
                  genres={pickable}
                  withAll={withAll}
                  value={
                    genreItem?.Name ??
                    genre ??
                    (withAll ? null : (opening?.Name ?? null))
                  }
                  onChange={(name) =>
                    navigate(
                      to.discover(viewId, {
                        genre: name ?? undefined,
                        kind: kindOf(view) === current ? undefined : current,
                        ...kept,
                      })
                    )
                  }
                />
              )}
              <PillTabs
                pick="press"
                name="filter"
                options={filters}
                value={filter}
                onChange={setFilterParam}
              />
              {stock && (
                <SortPicker
                  keys={LIBRARY_SORTS}
                  value={sort}
                  onChange={setSort}
                />
              )}
            </>
          }
        />

        {pages.isError ? (
          <LuffyError title={t`Could not load this catalog`} />
        ) : (
          <>
            <div data-nav-start>
              <MixedGrid
                items={items}
                client={client}
                loading={pages.isLoading}
              />
            </div>
            {!pages.isLoading && !items.length && (
              <p className="text-[--muted]">
                <Trans>Nothing here.</Trans>
              </p>
            )}
          </>
        )}
        {pages.isFetchingNextPage && (
          <Skeleton className="h-40 w-full rounded-xl" />
        )}
        <div ref={sentinel} />
      </div>
    </PageBody>
  );
}

/** Opens the catalog last browsed on this device, or the first one. */
export function DiscoverIndex({ lastViewId }: { lastViewId: string | null }) {
  const views = useViews();
  const all = views.data?.Items ?? [];
  const target = all.find((v) => v.Id === lastViewId) ?? all[0];

  React.useEffect(() => {
    if (target?.Id) navigate(to.discover(target.Id), { replace: true });
  }, [target?.Id]);

  if (views.isError) {
    return (
      <PageMessage>
        <LuffyError title={t`Could not load your catalogs`} className="mt-0" />
      </PageMessage>
    );
  }
  if (views.isSuccess && !all.length) {
    return (
      <PageMessage>
        <NoCatalogs />
      </PageMessage>
    );
  }
  return (
    <PageBody>
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </PageBody>
  );
}
