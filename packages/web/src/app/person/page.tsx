import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { Skeleton } from '@aiostreams/ui/skeleton';
import { LuffyError } from '@aiostreams/ui/shared/luffy-error';
import { useSession } from '@/lib/jellyfin/session';
import { useItem, usePersonItems } from '@/lib/jellyfin/queries';
import { posterUrl } from '@/lib/artwork/urls';
import { dateFormat, yearsBetween } from '@/lib/format';
import { useInView } from '@/hooks/use-in-view';
import { to } from '@/lib/paths';
import { FoldingBack } from '@/components/back-button';
import { PageBody, PageMessage } from '@/components/shell/page';
import { MixedGrid } from '@/components/media/mixed-grid';
import { ExternalLinks } from '@/components/media/external-links';
import { Overview } from '@/components/media/overview';
import { KindTabs, useKindParam } from '@/components/media/kind-tabs';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import { CachedImage } from '@/components/cached-image';

function longDate(iso: string): string {
  return dateFormat({ day: 'numeric', month: 'long', year: 'numeric' }).format(
    new Date(iso)
  );
}

function bornLine(
  born: string | null | undefined,
  died: string | null | undefined,
  place: string | undefined
): string | null {
  if (!born) return place ? t`Born in ${place}` : null;
  const date = longDate(born);
  if (died) return place ? t`Born ${date} in ${place}` : t`Born ${date}`;
  const age = yearsBetween(born);
  return place
    ? t`Born ${date} (age ${age}) in ${place}`
    : t`Born ${date} (age ${age})`;
}

function diedLine(
  born: string | null | undefined,
  died: string | null | undefined
): string | null {
  if (!died) return null;
  const date = longDate(died);
  if (!born) return t`Died ${date}`;
  const age = yearsBetween(born, died);
  return t`Died ${date} (aged ${age})`;
}

/** Born and died lines as Jellyfin shows them, with the age reached. */
function LifeDates({ person }: { person: BaseItemDto }) {
  const born = person.PremiereDate;
  const died = person.EndDate;
  const place = person.ProductionLocations?.[0];
  const lines = [bornLine(born, died, place), diedLine(born, died)].filter(
    Boolean
  );
  if (!lines.length) return null;
  return (
    <div data-ui="person-dates" className="space-y-0.5 text-sm text-gray-300">
      {lines.map((line) => (
        <p key={line as string}>{line}</p>
      ))}
    </div>
  );
}

function Header({ person }: { person: BaseItemDto }) {
  const { client } = useSession();
  const photo = posterUrl(client, person, { maxWidth: 192 });
  return (
    <div
      data-ui="person-header"
      className="flex flex-col gap-6 sm:flex-row sm:items-start sm:gap-8"
    >
      <div
        data-ui="person-photo"
        className="aspect-[2/3] w-36 flex-none overflow-hidden rounded-xl bg-gray-900 shadow-2xl ring-1 ring-white/10 sm:w-48 foldable:w-32"
      >
        {photo && (
          <CachedImage
            src={photo}
            alt=""
            className="h-full w-full object-cover"
          />
        )}
      </div>
      <div
        data-ui="person-about"
        className="min-w-0 max-w-3xl flex-1 space-y-3"
      >
        <h1
          data-ui="page-title"
          className="text-3xl font-bold leading-tight sm:text-4xl"
        >
          {person.Name}
        </h1>
        <LifeDates person={person} />
        <ExternalLinks links={person.ExternalUrls} />
        <Overview
          title={person.Name ?? ''}
          overview={person.Overview}
          image={[]}
          clampClass="max-h-[5lh]"
          className="text-sm leading-relaxed text-gray-300 sm:text-base"
        />
      </div>
    </div>
  );
}

function Filmography({ personId }: { personId: string }) {
  const { client } = useSession();
  const [types, setTypes] = useKindParam();
  const pages = usePersonItems(personId, types);
  const items = pages.data?.pages.flatMap((p) => p.Items ?? []) ?? [];
  const total = pages.data?.pages[0]?.TotalRecordCount;
  // Keyed on pages, not items: a page can hold nothing this setup can open.
  const sentinel = useInView<HTMLDivElement>(
    () => {
      if (pages.hasNextPage && !pages.isFetchingNextPage)
        void pages.fetchNextPage();
    },
    '800px',
    [pages.data?.pages.length, types]
  );
  return (
    <section data-ui="section" data-name="filmography" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 data-ui="section-title" className="text-xl font-semibold">
          <Trans>Filmography</Trans>
          {total != null && (
            <span className="ms-2 text-base font-normal text-[--muted]">
              {total}
            </span>
          )}
        </h2>
        <KindTabs types={types} onChange={setTypes} />
      </div>
      {pages.isError ? (
        <LuffyError title={t`Could not load their work`} />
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
              <Trans>Nothing found.</Trans>
            </p>
          )}
        </>
      )}
      {pages.isFetchingNextPage && (
        <Skeleton className="h-40 w-full rounded-xl" />
      )}
      <div ref={sentinel} />
    </section>
  );
}

/** A person's details and their work, found through TMDB when set up. */
export function PersonPage({ personId }: { personId: string }) {
  const person = useItem(personId);
  if (person.isError) {
    return (
      <PageMessage>
        <FoldingBack fallback={to.home} />
        <LuffyError title={t`Could not load this person`} className="mt-0" />
      </PageMessage>
    );
  }
  return (
    <PageBody>
      <FoldingBack fallback={to.home} />
      {person.data ? (
        <Header person={person.data} />
      ) : (
        <div className="flex gap-8">
          <Skeleton className="aspect-[2/3] h-auto w-36 rounded-xl sm:w-48 foldable:w-32" />
          <div className="flex-1 space-y-3">
            <Skeleton className="h-10 w-1/2" />
            <Skeleton className="h-5 w-1/3" />
            <Skeleton className="h-24 w-full max-w-2xl" />
          </div>
        </div>
      )}
      <Filmography personId={personId} />
    </PageBody>
  );
}
