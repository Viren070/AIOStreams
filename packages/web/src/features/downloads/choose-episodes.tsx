import React from 'react';
import { createPortal } from 'react-dom';
import { plural, t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { BiCheck, BiMinus, BiX } from 'react-icons/bi';
import { Button, IconButton } from '@aiostreams/ui/button';
import { cn } from '@aiostreams/ui/core/styling';
import { GlassSurface } from '@/components/shell/glass-surface';
import { useVersionPicker } from '@/features/versions/version-picker';
import { episodeCode, pickable, seasonLabel } from '@/lib/format';
import { focusOn, useAction, usingKeys } from '@/lib/input';
import { useAllEpisodes } from '@/lib/jellyfin/queries';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import { usePageShown } from '@/lib/page-shown';

export interface Pick {
  season: string;
  episode?: string;
}

interface Ends {
  from?: Pick;
  to?: Pick;
}

export type EpisodeMark = 'picked' | 'unpicked' | 'outside';
export type SeasonMark = 'all' | 'some' | 'none';

interface EpisodeChoice {
  choosing: boolean;
  opener: React.RefObject<HTMLButtonElement | null>;
  section: React.RefObject<HTMLElement | null>;
  start(): void;
  pick(pick: Pick): void;
  episodeMark(episodeId: string): EpisodeMark;
  seasonMark(seasonId: string): SeasonMark;
}

const Context = React.createContext<EpisodeChoice | null>(null);

export const useEpisodeChoice = () => React.useContext(Context);

const same = (a: Pick, b: Pick) =>
  a.season === b.season && a.episode === b.episode;

/** An episode inside a whole season's end narrows it: pressing a season is also how its episodes are reached. */
function nextEnds({ from, to }: Ends, pick: Pick): Ends {
  if (!from) return { from: pick };
  if (!to && same(from, pick)) return {};
  if (!from.episode && pick.episode && from.season === pick.season)
    return { from: pick, to };
  return { from, to: pick };
}

function span(episodes: BaseItemDto[], pick: Pick): [number, number] | null {
  let first = -1;
  let last = -1;
  episodes.forEach((e, i) => {
    if (pick.episode ? e.Id !== pick.episode : e.SeasonId !== pick.season)
      return;
    if (first < 0) first = i;
    last = i;
  });
  return first < 0 ? null : [first, last];
}

function rangeOf(episodes: BaseItemDto[], { from, to }: Ends): BaseItemDto[] {
  const a = from && span(episodes, from);
  const b = to ? span(episodes, to) : a;
  if (!a || !b) return [];
  return episodes.slice(Math.min(a[0], b[0]), Math.max(a[1], b[1]) + 1);
}

const seasonOf = (e: BaseItemDto) =>
  seasonLabel({ Name: e.SeasonName, IndexNumber: e.ParentIndexNumber });

const codeOf = (e: BaseItemDto) =>
  episodeCode(e.ParentIndexNumber, e.IndexNumber) || e.Name || '';

function rangeLabel(episodes: BaseItemDto[], range: BaseItemDto[]): string {
  const first = range[0];
  const last = range[range.length - 1];
  const at = episodes.indexOf(first);
  const end = episodes.indexOf(last);
  const wholeSeasons =
    episodes[at - 1]?.SeasonId !== first.SeasonId &&
    episodes[end + 1]?.SeasonId !== last.SeasonId &&
    !!seasonOf(first) &&
    !!seasonOf(last);
  const [start, stop] = wholeSeasons
    ? [seasonOf(first), seasonOf(last)]
    : [codeOf(first), codeOf(last)];
  return start === stop ? start : `${start} – ${stop}`;
}

export function EpisodeChoiceProvider({
  series,
  children,
}: {
  series: BaseItemDto;
  children: React.ReactNode;
}) {
  const picker = useVersionPicker();
  const [ends, setEnds] = React.useState<Ends | null>(null);
  const choosing = !!ends;
  const all = useAllEpisodes(series.Id!, choosing);
  const episodes = React.useMemo(
    () => (all.data?.Items ?? []).filter(pickable),
    [all.data]
  );
  const range = React.useMemo(
    () => (ends ? rangeOf(episodes, ends) : []),
    [episodes, ends]
  );
  const opener = React.useRef<HTMLButtonElement>(null);
  const section = React.useRef<HTMLElement>(null);
  const bar = React.useRef<HTMLDivElement>(null);
  const download = React.useRef<HTMLButtonElement>(null);

  const stop = React.useCallback(() => {
    // Focus left in the bar would go with it.
    if (bar.current?.contains(document.activeElement) && opener.current)
      focusOn(opener.current);
    setEnds(null);
  }, []);
  const pageShown = usePageShown();
  useAction('back', stop, choosing && pageShown);

  React.useEffect(() => {
    if (!choosing) return;
    const enter = () => {
      const titles = [
        ...(section.current?.querySelectorAll<HTMLElement>(
          'button[data-ui=episode-title]'
        ) ?? []),
      ];
      const shown =
        titles.find((el) => {
          const r = el.getBoundingClientRect();
          return r.left >= 0 && r.right <= innerWidth;
        }) ?? titles[0];
      if (shown && usingKeys()) focusOn(shown);
      else
        section.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const button = opener.current;
    // A menu closing hands focus back to its button afterwards.
    if (!button || !document.activeElement?.closest('[role=menu]'))
      return enter();
    button.addEventListener('focus', enter, { once: true });
    return () => button.removeEventListener('focus', enter);
  }, [choosing]);
  // Other rows lie between the episodes and the bar.
  const ready = !!ends?.to && range.length > 0;
  React.useEffect(() => {
    if (ready && usingKeys() && download.current) focusOn(download.current);
  }, [ready]);

  const value = React.useMemo<EpisodeChoice>(() => {
    const picked = new Set(range.map((e) => e.Id));
    const seasons = new Map<string | null | undefined, [number, number]>();
    for (const e of episodes) {
      const [total, inRange] = seasons.get(e.SeasonId) ?? [0, 0];
      seasons.set(e.SeasonId, [
        total + 1,
        inRange + (picked.has(e.Id) ? 1 : 0),
      ]);
    }
    return {
      choosing,
      opener,
      section,
      start: () => setEnds({}),
      pick: (pick) => setEnds((now) => now && nextEnds(now, pick)),
      episodeMark: (id) =>
        picked.has(id) ? 'picked' : picked.size ? 'outside' : 'unpicked',
      seasonMark: (id) => {
        const [total, inRange] = seasons.get(id) ?? [0, 0];
        return !inRange ? 'none' : inRange === total ? 'all' : 'some';
      },
    };
  }, [choosing, episodes, range]);

  const episodeCount = range.length;
  const count = plural(episodeCount, {
    one: '# episode',
    other: '# episodes',
  });
  return (
    <Context.Provider value={value}>
      {children}
      {ends &&
        pageShown &&
        createPortal(
          <div
            ref={bar}
            data-ui="episode-choice"
            className="over-bar pointer-events-none fixed inset-x-0 bottom-[calc(var(--nav-bar,0px)+1.5rem)] z-40 flex justify-center px-4 duration-300 animate-in fade-in-0 slide-in-from-bottom-4"
          >
            <GlassSurface
              role="toolbar"
              aria-label={t`Choose episodes`}
              className="pointer-events-auto flex max-w-full items-center gap-3 rounded-full p-2"
            >
              <IconButton
                data-ui="episode-choice-close"
                intent="gray-subtle"
                className="flex-none rounded-full"
                icon={<BiX />}
                aria-label={t`Stop choosing`}
                onClick={stop}
              />
              <div className="min-w-0 px-1">
                <p className="truncate text-sm font-semibold">
                  {range.length
                    ? rangeLabel(episodes, range)
                    : t`Choose episodes`}
                </p>
                <p className="truncate text-xs text-[--muted]">
                  {!ends.from
                    ? t`Pick where to start: an episode or a whole season`
                    : ends.to
                      ? count
                      : `${count} · ${t`Pick where to stop`}`}
                </p>
              </div>
              <Button
                ref={download}
                data-ui="episode-choice-download"
                intent="white"
                className="flex-none rounded-full"
                loading={all.isLoading}
                disabled={!range.length}
                onClick={() => {
                  const items = range;
                  stop();
                  picker.download(items);
                }}
              >
                <Trans>Download</Trans>
              </Button>
            </GlassSurface>
          </div>,
          document.body
        )}
    </Context.Provider>
  );
}

export function ChoiceMark({
  mark,
  className,
}: {
  mark: EpisodeMark | SeasonMark;
  className?: string;
}) {
  const all = mark === 'picked' || mark === 'all';
  return (
    <span
      data-ui="choice-mark"
      data-mark={mark}
      className={cn(
        'pointer-events-none absolute z-[2] flex items-center justify-center rounded-full shadow transition-colors',
        all || mark === 'some'
          ? 'bg-brand-500 text-white'
          : 'border-2 border-white/80 bg-black/40',
        className ?? 'end-2 top-2 size-6 text-lg'
      )}
    >
      {all ? <BiCheck /> : mark === 'some' ? <BiMinus /> : null}
    </span>
  );
}
