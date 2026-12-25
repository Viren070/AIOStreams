import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import React from 'react';
import { toast } from '@/lib/toast';
import {
  BiCog,
  BiHistory,
  BiMicrophone,
  BiPlayCircle,
  BiSearch,
  BiX,
} from 'react-icons/bi';
import { Button, IconButton } from '@aiostreams/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@aiostreams/ui/context-menu';
import { TextInput } from '@aiostreams/ui/text-input';
import { cn } from '@aiostreams/ui/core/styling';
import { useDebounce } from '@aiostreams/ui/hooks/debounce';
import { tvLayout } from '@/lib/device';
import { currentHost, haptic, type Hearing } from '@/lib/hosts';
import { useAction } from '@/lib/input';
import { useSession } from '@/lib/jellyfin/session';
import { useServerInfo } from '@/lib/jellyfin/server-info';
import type { JellyfinClient } from '@/lib/jellyfin/client';
import { useSearch, useSearchSuggestions } from '@/lib/jellyfin/queries';
import {
  useLiveTvShown,
  useNow,
  useSchedules,
} from '@/features/live-tv/live-tv';
import { settings, useSetting } from '@/lib/settings';
import { linkProblem, parseLink, type PlayLink } from '@/lib/playback/links';
import { useSearchHistory } from './search-history';
import { cardImages, cardShape, animatedPosterOf } from '@/lib/artwork/urls';
import { itemSubtitle, progressOf } from '@/lib/format';
import { href, itemPath, navigate, to } from '@/lib/paths';
import { usePageShown } from '@/lib/page-shown';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import { PageBody } from '@/components/shell/page';
import { MixedGrid } from '@/components/media/mixed-grid';
import { CardPreviewHost } from '@/components/media/card-preview';
import { ChannelCard } from '@/features/live-tv/channel-card';
import { BATCH } from '@/features/live-tv/channel-list';
import { MediaRow } from '@/components/media/media-row';
import { PosterCard } from '@/components/media/cards';
import { ItemMenu } from '@/components/media/item-menu';
import { PeopleRow } from '@/components/media/people';

const SUGGESTIONS = 5;
const SEARCH_AFTER_MS = 1000;

function nameWords(text: string): string[] {
  return (
    text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

export function SearchPage({ initialTerm }: { initialTerm: string }) {
  const { client, user } = useSession();
  const [term, setTerm] = React.useState(initialTerm);
  // A term picked rather than typed, which suggests nothing.
  const [chosen, setChosen] = React.useState(initialTerm);
  const [searched, setSearched] = React.useState(initialTerm);
  const typed = term.trim();
  React.useEffect(() => {
    const timer = setTimeout(() => setSearched(typed), SEARCH_AFTER_MS);
    return () => clearTimeout(timer);
  }, [typed]);
  // A link plays rather than searches, and isn't kept as a recent search.
  const link = React.useMemo(() => parseLink(typed), [typed]);
  const query = link || !typed ? '' : searched;
  const [combine] = useSetting(settings.interface.combineSearch);
  // One search per kind, so neither fills the other's result limit.
  const mixed = useSearch(query, 'Movie,Series', combine);
  const movies = useSearch(query, 'Movie', !combine);
  const shows = useSearch(query, 'Series', !combine);
  const people = useSearch(query, 'Person');
  const live = useLiveTvShown();
  const channels = useSearch(query, 'TvChannel', live);
  // A server's own library also finds these, where catalogs list none.
  const { stock } = useServerInfo();
  const collections = useSearch(query, 'BoxSet', stock);
  const episodes = useSearch(query, 'Episode', stock);
  const collectionItems = collections.isPlaceholderData
    ? []
    : (collections.data?.Items ?? []);
  const episodeItems = episodes.isPlaceholderData
    ? []
    : (episodes.data?.Items ?? []);
  const suggesting = typed !== chosen && !link;
  const suggestions = useSearchSuggestions(
    useDebounce(typed, 200),
    SUGGESTIONS,
    suggesting
  );
  const history = useSearchHistory(user.Id!);
  const choose = (picked: string) => {
    const next = picked.trim();
    setTerm(next);
    setChosen(next);
    setSearched(next);
    history.add(next);
  };
  const voice = useVoice(choose, setTerm);
  // A remote reaches the microphone in one press, and the keyboard only on Select.
  const voiceFirst = !!voice && tvLayout();

  // A delayed search can finish after a title opens. Only update Search's own entry.
  const shown = usePageShown();
  React.useEffect(() => {
    if (shown && query !== initialTerm) {
      navigate(to.search(query), { replace: true });
    }
  }, [shown, query, initialTerm]);

  const hints =
    suggesting && typed.length >= 2
      ? (suggestions.data?.SearchHints ?? [])
      : [];
  useKeyboardCompletions(hints.map((h) => h.Name ?? '').filter(Boolean));
  const searching = query.length >= 2;
  // The kinds answer at different speeds, so a row never shows the last term.
  const movieItems = movies.isPlaceholderData ? [] : (movies.data?.Items ?? []);
  const showItems = shows.isPlaceholderData ? [] : (shows.data?.Items ?? []);
  const moviesLoading = movies.isLoading || movies.isPlaceholderData;
  const showsLoading = shows.isLoading || shows.isPlaceholderData;
  // Only people the term names; a search also matches aliases and near spellings.
  const queryWords = nameWords(query);
  const named = (people.isPlaceholderData ? [] : (people.data?.Items ?? []))
    .map((person) => ({ person, words: nameWords(person.Name ?? '') }))
    .filter(({ words }) =>
      queryWords.every((q) => words.some((w) => w.startsWith(q)))
    );
  const peopleFirst = named.some(
    ({ words }) => words.join(' ') === queryWords.join(' ')
  );
  const peopleRow = (
    <PeopleRow
      id="search:people"
      title={t`People`}
      people={named.map(({ person }) => ({
        person: {
          Id: person.Id,
          Name: person.Name,
          PrimaryImageTag: person.ImageTags?.Primary,
        },
      }))}
    />
  );
  const channelItems = channels.isPlaceholderData
    ? []
    : (channels.data?.Items ?? []);
  const loading =
    (combine ? mixed.isLoading : moviesLoading || showsLoading) ||
    people.isLoading ||
    people.isPlaceholderData;
  const found =
    (combine
      ? !!mixed.data?.Items?.length || !!named.length
      : !!movieItems.length || !!showItems.length || !!named.length) ||
    !!channelItems.length ||
    !!collectionItems.length ||
    !!episodeItems.length;

  return (
    <PageBody>
      <h1 data-ui="page-title" className="text-3xl font-bold">
        <Trans>Search</Trans>
      </h1>
      <div className="flex max-w-xl items-center gap-2">
        {voiceFirst && voice.button}
        <TextInput
          autoFocus={!voiceFirst}
          type="search"
          autoComplete="off"
          enterKeyHint="search"
          value={term}
          onValueChange={setTerm}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            if (!link) choose(term);
            else if (!linkProblem(link)) navigate(to.link(typed));
          }}
          placeholder={
            voice?.hearing ? t`Listening…` : t`Movies, shows, people or a link`
          }
          leftIcon={<BiSearch className="text-xl" />}
          data-ui="search-input"
          fieldClass="flex-1"
        />
        {!voiceFirst && voice?.button}
      </div>
      {link && <LinkRow link={link} text={typed} />}
      {hints.length > 0 && (
        <ul data-ui="search-suggestions" className="-mx-2 max-w-xl">
          {hints.map((hint) => (
            <li
              key={hint.Id}
              data-ui="search-suggestion"
              className="flex rounded-lg transition-colors hover:bg-white/[0.04]"
            >
              <TermButton
                icon={<BiSearch />}
                label={hint.Name ?? ''}
                detail={hint.ProductionYear?.toString()}
                onClick={() => choose(hint.Name ?? '')}
              />
            </li>
          ))}
        </ul>
      )}
      {!typed && history.terms.length > 0 && (
        <section data-ui="search-history" className="max-w-xl space-y-1">
          <div className="flex items-center justify-between gap-3">
            <h2
              data-ui="section-title"
              className="text-sm font-semibold text-[--muted]"
            >
              <Trans>Recent searches</Trans>
            </h2>
            <Button size="sm" intent="gray-link" onClick={history.clear}>
              <Trans>Clear all</Trans>
            </Button>
          </div>
          <ul className="-mx-2">
            {history.terms.map((term) => (
              <li
                key={term}
                data-ui="search-history-item"
                className="flex items-center rounded-lg transition-colors hover:bg-white/[0.04]"
              >
                {/* A TV, with no remove button, holds Select for it. */}
                <ContextMenu onOpenChange={(on) => on && haptic('impact')}>
                  <ContextMenuTrigger asChild>
                    <TermButton
                      icon={<BiHistory />}
                      label={term}
                      onClick={() => choose(term)}
                    />
                  </ContextMenuTrigger>
                  <ContextMenuContent data-ui="search-history-menu">
                    <ContextMenuItem onClick={() => history.remove(term)}>
                      <BiX />
                      <Trans>Remove</Trans>
                    </ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenu>
                {!tvLayout() && (
                  <IconButton
                    size="sm"
                    intent="gray-basic"
                    className="me-1 flex-none rounded-full"
                    icon={<BiX className="text-lg" />}
                    aria-label={t`Remove ${term}`}
                    onClick={() => history.remove(term)}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {searching && (
        <div
          data-ui="search-results"
          className="space-y-8"
          onClickCapture={(e) => {
            if ((e.target as HTMLElement).closest('a')) history.add(query);
          }}
        >
          <CardPreviewHost>
            {peopleFirst && peopleRow}
            {combine ? (
              <MixedGrid
                items={mixed.data?.Items ?? []}
                client={client}
                loading={mixed.isLoading}
              />
            ) : (
              <>
                <ResultRow
                  id="search:movies"
                  title={t`Movies`}
                  items={movieItems}
                  loading={moviesLoading}
                  client={client}
                />
                <ResultRow
                  id="search:shows"
                  title={t`Shows`}
                  items={showItems}
                  loading={showsLoading}
                  client={client}
                />
              </>
            )}
            {!!collectionItems.length && (
              <ResultRow
                id="search:collections"
                title={t`Collections`}
                items={collectionItems}
                loading={false}
                client={client}
              />
            )}
            {!!episodeItems.length && (
              <ResultRow
                id="search:episodes"
                title={t`Episodes`}
                items={episodeItems}
                loading={false}
                client={client}
              />
            )}
            {!peopleFirst && peopleRow}
            {live && (
              <ChannelRow
                items={channelItems}
                loading={channels.isLoading || channels.isPlaceholderData}
              />
            )}
          </CardPreviewHost>
        </div>
      )}
      {searching && !loading && !found && (
        <p className="text-[--muted]">
          <Trans>Nothing found for “{query}”.</Trans>
        </p>
      )}
    </PageBody>
  );
}

function ChannelRow({
  items,
  loading,
}: {
  items: BaseItemDto[];
  loading: boolean;
}) {
  const schedules = useSchedules([items.slice(0, BATCH).map((c) => c.Id!)]);
  const now = useNow();
  return (
    <MediaRow
      id="search:channels"
      title={t`Channels`}
      shape="wide"
      loading={loading}
    >
      {items.map((channel) => (
        <ChannelCard
          key={channel.Id}
          channel={channel}
          programmes={schedules.get(channel.Id!)}
          now={now}
        />
      ))}
    </MediaRow>
  );
}

/** Plays the link, or says why this device can't, opening the settings where one would let it. */
function LinkRow({ link, text }: { link: PlayLink; text: string }) {
  const problem = linkProblem(link);
  const fix = problem?.inSettings;
  const Icon = fix ? BiCog : BiPlayCircle;
  return (
    <div data-ui="search-link" className="-mx-2 flex max-w-xl">
      <button
        type="button"
        data-focus="own"
        disabled={!!problem && !fix}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-start transition-colors focus-visible:bg-white/10 enabled:hover:bg-white/[0.04] disabled:opacity-60 [[data-tv]_&]:py-3"
        onClick={() => navigate(fix ? to.settings('player') : to.link(text))}
      >
        <Icon className="flex-none text-2xl text-[--muted]" />
        <span className="min-w-0 flex-1">
          <span className="block truncate">
            {link.kind === 'file' ? (
              <Trans>Play file</Trans>
            ) : (
              <Trans>Play link</Trans>
            )}
          </span>
          <span
            className={cn(
              'block text-sm text-[--muted]',
              !problem && 'truncate'
            )}
          >
            {problem?.reason ?? link.name}
          </span>
        </span>
      </button>
    </div>
  );
}

/** Offers the suggestions on the on-screen keyboard too, where a remote can reach them while typing. */
function useKeyboardCompletions(names: string[]) {
  const show = currentHost().keyboardCompletions;
  const key = names.join('\n');
  React.useEffect(() => {
    show?.(key ? key.split('\n') : []);
  }, [show, key]);
  React.useEffect(() => () => show?.([]), [show]);
}

const TermButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    icon: React.ReactElement<{ className?: string }>;
    label: string;
    detail?: string;
  }
>(function TermButton({ icon, label, detail, className, ...props }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      data-focus="own"
      className={cn(
        'flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-start focus-visible:bg-white/10 [[data-tv]_&]:py-3',
        className
      )}
      {...props}
    >
      {React.cloneElement(icon, {
        className: 'flex-none text-lg text-[--muted]',
      })}
      <span className="truncate">{label}</span>
      {detail && (
        <span className="flex-none text-sm text-[--muted]">{detail}</span>
      )}
    </button>
  );
});

function ResultRow({
  id,
  title,
  items,
  loading,
  client,
}: {
  id: string;
  title: string;
  items: BaseItemDto[];
  loading: boolean;
  client: JellyfinClient;
}) {
  const landscape =
    items.length > 0 &&
    items.filter((i) => cardShape(i) === 'landscape').length > items.length / 2;
  return (
    <MediaRow
      id={id}
      title={title}
      shape={landscape ? 'wide' : 'poster'}
      loading={loading}
    >
      {items.map((item) => (
        <ItemMenu key={item.Id} item={item}>
          <PosterCard
            href={href(itemPath(item))}
            shape={landscape ? 'landscape' : cardShape(item)}
            image={(width) =>
              cardImages(
                client,
                item,
                landscape ? 'landscape' : cardShape(item),
                { maxWidth: width }
              )
            }
            animated={animatedPosterOf(item)}
            title={item.Name ?? ''}
            subtitle={itemSubtitle(item)}
            itemType={item.Type}
            watched={item.UserData?.Played}
            favourite={item.UserData?.IsFavorite}
            unwatched={item.UserData?.UnplayedItemCount ?? undefined}
            progress={progressOf(item)}
          />
        </ItemMenu>
      ))}
    </MediaRow>
  );
}

function useVoice(
  onHeard: (heard: string) => void,
  onWords: (words: string) => void
) {
  const listen = currentHost().listen;
  const [hearing, setHearing] = React.useState<Hearing | null>(null);
  const listening = React.useRef<AbortController | null>(null);
  React.useEffect(() => () => listening.current?.abort(), []);
  useAction(
    'back',
    () => {
      listening.current?.abort();
    },
    !!hearing
  );
  if (!listen) return null;
  const toggle = () => {
    if (listening.current) return listening.current.abort();
    const current = new AbortController();
    listening.current = current;
    setHearing({ level: 0, text: null });
    listen({
      hearing: (heard) => {
        setHearing(heard);
        if (heard.text) onWords(heard.text);
      },
      signal: current.signal,
    })
      .then((heard) => heard && onHeard(heard))
      .catch((e: Error) => toast(e.message))
      .finally(() => {
        listening.current = null;
        setHearing(null);
      });
  };
  const button = (
    <div className="relative flex-none">
      {hearing && (
        <span
          aria-hidden
          className="absolute inset-0 rounded-full bg-brand-500/40 transition-transform duration-100"
          style={{ transform: `scale(${1 + hearing.level * 0.6})` }}
        />
      )}
      <IconButton
        data-ui="search-voice"
        data-listening={!!hearing || undefined}
        autoFocus={tvLayout()}
        intent={hearing ? 'primary' : 'gray-subtle'}
        className="relative rounded-full"
        icon={<BiMicrophone className="text-xl" />}
        aria-label={hearing ? t`Stop listening` : t`Search by voice`}
        aria-pressed={!!hearing}
        onClick={toggle}
      />
    </div>
  );
  return { hearing, button };
}
