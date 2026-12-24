import type { Request } from 'express';
import {
  buildBoxSetChild,
  buildContentItem,
  buildEpisode,
  buildGenre,
  buildMediaSource,
  buildPerson,
  buildPlaylist,
  airingAt,
  buildChannelItem,
  buildLiveTvView,
  buildProgramItem,
  channelNumberOf,
  isChannel,
  programmesFor,
  programmesOf,
  buildPlaylistsFolder,
  JellyfinPlaylistRepository,
  type JellyfinPlaylist,
  type PlaylistOwner,
  findPerson,
  imageTagsFor,
  recallImages,
  withPersonDetails,
  buildSeason,
  buildView,
  liveCatalogs,
  Cache,
  collectionMembers,
  collectionParts,
  viewCollectionType,
  config as appConfig,
  contentDescriptor,
  decodeItemId,
  descriptorForWatchRow,
  descriptorOf,
  encodeItemId,
  idNeedsCatalogs,
  episodeDescriptor,
  extractAuth,
  findCatalog,
  groupSeasons,
  hasProgrammeVideos,
  identityFor,
  isLeafEntry,
  isUnairedVideo,
  itemKeyFor,
  placeholderMediaSource,
  offeredSources,
  playableSources,
  airedEpisodeRefs,
  rememberedShowEpisodes,
  showEpisodesOf,
  withPlayedCounts,
  isMemoFresh,
  resolveByItem,
  resolveByMediaSource,
  stripInternal,
  nextTurn,
  turnSpent,
  subtitleFormatFor,
  trackPreferencesFrom,
  msToTicks,
  ratingUserData,
  seasonAnimeIds,
  filmAnimeIds,
  userDataFromRow,
  watchRowEpisode,
  watchRowsAndAirTimesFor,
  watchRowsFor,
  withTrackerAirTime,
  writeMemoPointer,
  type ContentDescriptor,
  type ContentRef,
  type DeviceProfile,
  type JellyfinDescriptor,
  type JellyfinItem,
  type JellyfinMediaSource,
  type MetaPreview,
  type ProgramDescriptor,
  type ParsedMeta,
  type MediaSourceRecord,
  type PlaybackMemo,
  type PlaySupport,
  type WatchStateRow,
  type SeasonGroup,
  type TrackPreferences,
  type UserItemDataDto,
} from '@aiostreams/core';
import { stremioStreamRateLimiter } from '../../middlewares/ratelimit.js';
import { storedPreferences } from './preferences.js';
import { StaticFiles } from '../../utils/static-errors.js';
import {
  ANDROID_PLAYER_CLIENT,
  type JellyfinRequestContext,
} from './context.js';
import {
  getMeta,
  maxVersionsFor,
  resolveMarkerId,
  resolvePlayback,
} from './resolve.js';

export function contentRefOf(d: ContentDescriptor): ContentRef {
  switch (d.k) {
    case 'episode':
      return {
        kind: 'episode',
        type: d.t,
        baseId: d.i,
        season: d.s,
        episode: d.e,
        videoId: d.v,
      };
    case 'movie':
      return { kind: 'movie', type: d.t, baseId: d.i, videoId: d.i };
    case 'season':
      return { kind: 'season', type: d.t, baseId: d.i, season: d.s };
    default:
      return { kind: 'series', type: d.t, baseId: d.i };
  }
}

export function itemKeyOf(d: ContentDescriptor): string {
  return itemKeyFor(contentRefOf(d));
}

export async function decodeForRequest(
  ctx: JellyfinRequestContext,
  raw: string
): Promise<Awaited<ReturnType<typeof decodeItemId>>> {
  if (!idNeedsCatalogs(raw)) return decodeItemId(raw);
  const engine = await ctx.engine();
  return decodeItemId(raw, { catalogs: engine.getCatalogs() ?? [] });
}

/** A show's aired episodes, from a meta this request already fetched or else the cache; never a new fetch. */
async function airedEpisodesOf(
  ctx: JellyfinRequestContext,
  d: { t: string; i: string },
  now: number
): Promise<ContentRef[] | undefined> {
  const pending = ctx.metas.get(`${d.t}|${d.i}`);
  const meta = pending ? await pending : null;
  const show = meta
    ? showEpisodesOf(meta)
    : await rememberedShowEpisodes(ctx.scope(), d.t, d.i);
  return show ? airedEpisodeRefs(show, now) : undefined;
}

/** Whether every aired episode is played, from an episode list that can lag the meta. */
export async function caughtUpOn(
  ctx: JellyfinRequestContext,
  d: { t: string; i: string }
): Promise<boolean> {
  const aired = await airedEpisodesOf(ctx, d, Date.now());
  if (!aired?.length) return false;
  const rows = await watchRowsFor(ctx.watch, aired);
  return aired.every((ref) => rows.get(itemKeyFor(ref))?.played);
}

/** A channel with its number and what airs on it now, from its own schedule or its guide page. */
export async function channelItem(
  ctx: JellyfinRequestContext,
  meta: MetaPreview,
  playstate?: WatchStateRow
): Promise<JellyfinItem> {
  const now = Date.now();
  const scope = ctx.scope();
  const airing =
    airingAt(programmesOf(meta), now) ??
    airingAt(
      (
        await programmesFor(await ctx.engine(), scope, [meta], now, now + 1)
      ).get(`${meta.type}|${meta.id}`)?.programmes ?? [],
      now
    );
  return buildChannelItem(ctx.build, meta, {
    number: await channelNumberOf(scope, meta),
    airing,
    playstate,
  });
}

/** Listed channels with what is on each now, read from their guide pages together. */
export async function channelListItems(
  ctx: JellyfinRequestContext,
  channels: { meta: MetaPreview; number?: string }[],
  current = true
): Promise<JellyfinItem[]> {
  const now = Date.now();
  const guide = current
    ? await programmesFor(
        await ctx.engine(),
        ctx.scope(),
        channels.map((c) => c.meta),
        now,
        now + 1
      )
    : undefined;
  return attachUserData(
    ctx,
    channels.map(({ meta, number }) =>
      buildChannelItem(ctx.build, meta, {
        number,
        airing: airingAt(
          guide?.get(`${meta.type}|${meta.id}`)?.programmes ?? [],
          now
        ),
      })
    )
  );
}

async function programItem(
  ctx: JellyfinRequestContext,
  d: ProgramDescriptor
): Promise<JellyfinItem | null> {
  const meta = await getMeta(ctx, d.t, d.i);
  const channelMeta = meta
    ? { ...meta, id: d.i, type: d.t }
    : ({ id: d.i, type: d.t, name: d.i } as MetaPreview);
  const own = programmesOf(meta).find((p) => p.start === d.at);
  const programme =
    own ??
    (
      await programmesFor(
        await ctx.engine(),
        ctx.scope(),
        [channelMeta],
        d.at,
        d.at + 1
      )
    )
      .get(`${d.t}|${d.i}`)
      ?.programmes.find((p) => p.start === d.at);
  if (!programme) return null;
  const channel = await channelItem(ctx, channelMeta);
  return buildProgramItem(ctx.build, channelMeta, programme, channel);
}

/** Batched user data for every content item in a list. */
export async function attachUserData(
  ctx: JellyfinRequestContext,
  items: JellyfinItem[]
): Promise<JellyfinItem[]> {
  const keyed: { item: JellyfinItem; key: string; ref: ContentRef }[] = [];
  const shows: Promise<ContentRef[] | undefined>[] = [];
  const now = Date.now();
  for (const item of items) {
    const d = descriptorOf(item);
    if (
      !d ||
      d.k === 'view' ||
      d.k === 'genre' ||
      d.k === 'person' ||
      d.k === 'source' ||
      d.k === 'part' ||
      d.k === 'season' ||
      d.k === 'livetv' ||
      d.k === 'program'
    )
      continue;
    keyed.push({ item, key: itemKeyOf(d), ref: contentRefOf(d) });
    shows.push(
      d.k === 'series' && item.Type === 'Series'
        ? airedEpisodesOf(ctx, d, now)
        : Promise.resolve(undefined)
    );
  }
  if (!keyed.length) return items;
  const episodes = await Promise.all(shows);
  const rows = await watchRowsFor(ctx.watch, [
    ...keyed.map((k) => k.ref),
    ...episodes.flatMap((refs) => refs ?? []),
  ]);
  for (const [i, { item, key }] of keyed.entries()) {
    const row = rows.get(key);
    const aired = episodes[i];
    if (aired) {
      const played = aired.filter((r) => rows.get(itemKeyFor(r))?.played);
      item.UserData = withPlayedCounts(
        {
          ...(item.UserData as UserItemDataDto),
          ...(row ? { IsFavorite: row.favorite, ...ratingUserData(row) } : {}),
        },
        played.length,
        aired.length
      );
      continue;
    }
    if (!row) continue;
    if (item.Type === 'Series' || item.Type === 'BoxSet') {
      item.UserData = {
        ...(item.UserData as object),
        IsFavorite: row.favorite,
        ...ratingUserData(row),
      };
    } else {
      const runtimeMs =
        typeof item.RunTimeTicks === 'number'
          ? item.RunTimeTicks / 10_000
          : undefined;
      item.UserData = userDataFromRow(item.Id, row, runtimeMs);
    }
  }
  return items;
}

export function isBoxsetCatalog(
  catalog: { type: string; id: string; name: string } | undefined
): boolean {
  return (
    !!catalog &&
    /collection/i.test(`${catalog.type} ${catalog.id} ${catalog.name}`)
  );
}

/** A `collection` entry, or a movie in a catalog named for collections. */
export function isBoxsetEntry(
  preview: Pick<MetaPreview, 'type' | 'collection'>,
  catalog?: { type: string; id: string; name: string }
): boolean {
  return (
    !!preview.collection ||
    (isBoxsetCatalog(catalog) && preview.type === 'movie')
  );
}

/** A collection's `ChildCount`, when the meta alone says it. */
function knownMemberCount(
  meta: Pick<MetaPreview, 'collection'> & { videos?: unknown[] | null }
): number | undefined {
  if (!meta.collection) return meta.videos?.length;
  if (!meta.collection.sources?.length) return meta.collection.items?.length;
  return undefined;
}

async function withCollectionParts(
  ctx: JellyfinRequestContext,
  item: JellyfinItem,
  d: { t: string; i: string },
  meta: ParsedMeta
): Promise<void> {
  const parts = await collectionParts(await ctx.engine(), meta);
  if (parts.length < 2) return;
  item.aiostreams = {
    ...(item.aiostreams as object | undefined),
    ...(meta.collection?.layout === 'rows' && { layout: 'rows' }),
    ...(meta.collection?.showAll === false && { showAll: false }),
    sources: parts.map(({ source, name, kind }) => ({
      id: encodeItemId({
        k: 'part',
        t: d.t,
        i: d.i,
        ...(source && {
          st: source.type,
          c: source.catalogId,
          ...(source.genre && { g: source.genre }),
        }),
      }),
      name: name ?? item.Name,
      ...(kind && { collectionType: kind }),
    })),
  };
}

export async function itemsFromPreviews(
  ctx: JellyfinRequestContext,
  previews: MetaPreview[],
  opts: {
    parentId?: string;
    catalog?: { type: string; id: string; name: string };
  } = {}
): Promise<JellyfinItem[]> {
  const evidence = await ctx.leafEvidence();
  const items: JellyfinItem[] = [];
  for (const p of previews) {
    if (turnSpent()) await nextTurn();
    items.push(
      buildContentItem(ctx.build, p, {
        parentId: opts.parentId,
        boxset: isBoxsetEntry(p, opts.catalog),
        leaf: isLeafEntry(p, evidence),
        childCount: p.collection ? knownMemberCount(p) : undefined,
        genreCatalog: opts.catalog
          ? { type: opts.catalog.type, id: opts.catalog.id }
          : undefined,
      })
    );
  }
  return attachUserData(ctx, items);
}

export async function viewItems(
  ctx: JellyfinRequestContext
): Promise<JellyfinItem[]> {
  const views = await ctx.views();
  return views.map((v) => buildView(ctx.build, v.catalog, v.collectionType));
}

/** The libraries, Live TV when there are channels, and as in Jellyfin once the user has a playlist, their folder. */
export async function userViews(
  ctx: JellyfinRequestContext
): Promise<JellyfinItem[]> {
  const [views, live, playlists] = await Promise.all([
    viewItems(ctx),
    ctx.engine().then(liveCatalogs),
    JellyfinPlaylistRepository.any(playlistOwner(ctx)),
  ]);
  return [
    ...views,
    ...(live.length ? [buildLiveTvView(ctx.build, live)] : []),
    ...(playlists ? [buildPlaylistsFolder(ctx.build)] : []),
  ];
}

export function playlistOwner(ctx: JellyfinRequestContext): PlaylistOwner {
  return { uuid: ctx.uuid, profile: ctx.profile.id };
}

/** A playlist, pictured by its first title, or that episode's show. */
export async function playlistItem(
  ctx: JellyfinRequestContext,
  playlist: JellyfinPlaylist
): Promise<JellyfinItem> {
  const first = playlist.items[0]
    ? await decodeForRequest(ctx, playlist.items[0])
    : null;
  const built =
    first?.kind === 'descriptor'
      ? await itemFromDescriptor(ctx, first.descriptor, { bare: true }).catch(
          () => null
        )
      : null;
  const pictured =
    built?.Type === 'Episode' ? (built.SeriesId as string) : built?.Id;
  const images = pictured ? ((await recallImages(pictured)) ?? {}) : {};
  return buildPlaylist(
    ctx.build,
    { ...playlist, count: playlist.items.length },
    images
  );
}

function episodeRef(
  meta: ParsedMeta,
  group: SeasonGroup,
  video: SeasonGroup['videos'][number]
): ContentRef {
  return {
    kind: 'episode',
    type: meta.type,
    baseId: meta.id,
    season: group.season,
    episode: video.episode ?? 0,
    videoId: video.id,
  };
}

export function episodeKey(
  meta: ParsedMeta,
  group: SeasonGroup,
  video: SeasonGroup['videos'][number]
): string {
  return itemKeyFor(episodeRef(meta, group, video));
}

export async function seasonsForSeries(
  ctx: JellyfinRequestContext,
  d: { t: string; i: string }
): Promise<{
  meta: ParsedMeta;
  seriesItem: JellyfinItem;
  seasons: JellyfinItem[];
} | null> {
  const meta = await getMeta(ctx, d.t, d.i);
  if (!meta) return null;
  const seriesItem = buildContentItem(ctx.build, { ...meta, type: d.t });
  const groups = groupSeasons(meta, true);
  const seasonRef = (season: number): ContentRef => ({
    kind: 'season',
    type: meta.type,
    baseId: meta.id,
    season,
  });
  const [states, animeIds] = await Promise.all([
    watchRowsFor(ctx.watch, [
      ...groups.flatMap((g) => g.videos.map((v) => episodeRef(meta, g, v))),
      ...groups.map((g) => seasonRef(g.season)),
    ]),
    seasonAnimeIds(
      meta,
      seriesItem.ProviderIds as Record<string, string> | undefined,
      groups.map((g) => g.season)
    ),
  ]);
  const seasons = groups.map((g) =>
    buildSeason(
      ctx.build,
      meta,
      seriesItem,
      g,
      states,
      (v) => episodeKey(meta, g, v),
      {
        row: states.get(itemKeyFor(seasonRef(g.season))),
        providerIds: animeIds.get(g.season),
      }
    )
  );
  return { meta, seriesItem, seasons };
}

/** One of a show's episodes, not yet built into an item. */
export interface EpisodeEntry {
  group: SeasonGroup;
  video: SeasonGroup['videos'][number];
  ref: ContentRef;
}

export interface EpisodeList {
  meta: ParsedMeta;
  seriesItem: JellyfinItem;
  entries: EpisodeEntry[];
  idOf(entry: EpisodeEntry): string;
  /** The entries' watch rows, by {@link itemKeyFor} of each one's `ref`. */
  rowsOf(entries: EpisodeEntry[]): Promise<Map<string, WatchStateRow>>;
  /** `rows` when the caller has read them already. */
  build(
    entries: EpisodeEntry[],
    rows?: Map<string, WatchStateRow>
  ): Promise<JellyfinItem[]>;
}

/**
 * A show's episodes, or a season's, as entries to pick from before building:
 * an item costs far more than its entry, and a long show has thousands.
 */
export async function episodeList(
  ctx: JellyfinRequestContext,
  d: { t: string; i: string },
  season?: number
): Promise<EpisodeList | null> {
  const meta = await getMeta(ctx, d.t, d.i);
  if (!meta) return null;
  const seriesItem = buildContentItem(ctx.build, { ...meta, type: d.t });
  const entries = groupSeasons(meta, true)
    .filter((group) => season == null || group.season === season)
    .flatMap((group) =>
      group.videos.map((video) => ({
        group,
        video,
        ref: episodeRef(meta, group, video),
      }))
    );
  const rowsOf = (picked: EpisodeEntry[]) =>
    watchRowsFor(
      ctx.watch,
      picked.map((entry) => entry.ref)
    );
  return {
    meta,
    seriesItem,
    entries,
    idOf: ({ group, video }) =>
      encodeItemId(episodeDescriptor(meta, group, video)),
    rowsOf,
    build: async (picked, rows) => {
      if (!picked.length) return [];
      const states = rows ?? (await rowsOf(picked));
      return picked.map(({ group, video, ref }) =>
        buildEpisode(
          ctx.build,
          meta,
          seriesItem,
          group,
          video,
          states.get(itemKeyFor(ref))
        )
      );
    },
  };
}

/** Every episode built, for a caller that needs them all. */
export async function episodesForSeries(
  ctx: JellyfinRequestContext,
  d: { t: string; i: string },
  season?: number
): Promise<{
  meta: ParsedMeta;
  seriesItem: JellyfinItem;
  episodes: JellyfinItem[];
} | null> {
  const list = await episodeList(ctx, d, season);
  if (!list) return null;
  const { meta, seriesItem, entries } = list;
  return { meta, seriesItem, episodes: await list.build(entries) };
}

/**
 * Every member of a `collection` meta, or a movie-type meta's `videos` as
 * movies. Reads each source to its cap; a listing pages instead.
 */
export async function boxSetChildren(
  ctx: JellyfinRequestContext,
  d: { t: string; i: string }
): Promise<{
  meta: ParsedMeta;
  boxset: JellyfinItem;
  children: JellyfinItem[];
} | null> {
  const meta = await getMeta(ctx, d.t, d.i);
  if (meta?.collection) {
    const { items } = await collectionMembers(await ctx.engine(), meta, {
      startIndex: 0,
      limit: Infinity,
      exactTotal: true,
    });
    const boxset = buildContentItem(
      ctx.build,
      { ...meta, type: d.t },
      { boxset: true, childCount: items.length }
    );
    const children = await itemsFromPreviews(ctx, items, {
      parentId: boxset.Id,
    });
    return { meta, boxset, children };
  }
  if (!meta?.videos?.length || hasProgrammeVideos(meta)) return null;
  const boxset = buildContentItem(
    ctx.build,
    { ...meta, type: d.t },
    { boxset: true, childCount: meta.videos.length }
  );
  const refs: ContentRef[] = meta.videos.map((v) => ({
    kind: 'movie',
    type: d.t,
    baseId: v.id,
    videoId: v.id,
  }));
  const states = await watchRowsFor(ctx.watch, refs);
  const children = meta.videos.map((v, i) =>
    buildBoxSetChild(
      ctx.build,
      boxset,
      meta,
      v,
      i,
      states.get(itemKeyFor(refs[i]))
    )
  );
  return { meta, boxset, children };
}

function findVideo(
  groups: SeasonGroup[],
  match: (group: SeasonGroup, video: SeasonGroup['videos'][number]) => boolean
): { group: SeasonGroup; video: SeasonGroup['videos'][number] } | null {
  for (const group of groups) {
    const video = group.videos.find((v) => match(group, v));
    if (video) return { group, video };
  }
  return null;
}

const NO_META_OVERVIEW =
  'None of the addons in your configuration has details for this title. Add a metadata addon that covers it, then refresh.';

export async function itemFromDescriptor(
  ctx: JellyfinRequestContext,
  d: JellyfinDescriptor,
  opts: {
    playstate?: WatchStateRow;
    /** Without user data, which a list attaches for all its items at once. */
    bare?: boolean;
  } = {}
): Promise<JellyfinItem | null> {
  switch (d.k) {
    case 'view': {
      const engine = await ctx.engine();
      const catalog = findCatalog(engine, d.t, d.c);
      if (!catalog) return null;
      const view = (await ctx.views()).find((v) => v.catalog === catalog);
      return buildView(
        ctx.build,
        catalog,
        view ? view.collectionType : viewCollectionType(catalog, [])
      );
    }
    case 'genre':
      return buildGenre(ctx.build, d.t, d.c, d.g);
    case 'person': {
      const item = buildPerson(ctx.build, d);
      const found = await findPerson(await ctx.engine(), ctx.userData, d);
      const person = found ? withPersonDetails(item, found) : item;
      if ((person.ImageTags as Record<string, string> | undefined)?.Primary)
        return person;
      // Without TMDB, the photo is the one a cast list already showed.
      const photo = (await recallImages(item.Id))?.Primary;
      return photo
        ? {
            ...person,
            ImageTags: imageTagsFor({ Primary: photo }).ImageTags,
            PrimaryImageAspectRatio: 0.6666,
          }
        : person;
    }
    case 'source':
      return null;
    case 'livetv':
      return buildLiveTvView(ctx.build, liveCatalogs(await ctx.engine()));
    case 'program':
      return programItem(ctx, d);
    case 'boxset': {
      const meta = await getMeta(ctx, d.t, d.i);
      if (!meta || (!meta.collection && !meta.videos?.length)) return null;
      const item = buildContentItem(
        ctx.build,
        { ...meta, type: d.t },
        { boxset: true, childCount: knownMemberCount(meta) }
      );
      await withCollectionParts(ctx, item, d, meta);
      return opts.bare
        ? item
        : attachUserData(ctx, [item]).then(([built]) => built);
    }
    case 'part':
      return null;
    case 'movie':
    case 'series': {
      const meta = await getMeta(ctx, d.t, d.i);
      if (!meta && d.k === 'movie' && d.p) {
        // A collection's movie may exist only as an entry in its parent.
        const id = encodeItemId(d);
        const r = await boxSetChildren(ctx, { t: d.t, i: d.p });
        const child = r?.children.find((c) => c.Id === id);
        if (child) return child;
      }
      const base = meta
        ? { ...meta, id: d.i, type: d.t }
        : ({
            id: d.i,
            type: d.t,
            name: d.i,
            description: NO_META_OVERVIEW,
          } as MetaPreview);
      const asBoxset =
        !(d.k === 'movie' && d.p) &&
        (!!meta?.collection ||
          (d.k === 'movie' &&
            (meta?.videos?.length ?? 0) > 1 &&
            !hasProgrammeVideos(meta)));
      if (d.k === 'movie' && !asBoxset && isChannel(d.t, meta)) {
        const channel = await channelItem(ctx, base, opts.playstate);
        if (!meta) channel.aiostreams = { noMeta: true };
        return opts.bare
          ? channel
          : attachUserData(ctx, [channel]).then(([built]) => built);
      }
      const item = buildContentItem(ctx.build, base, {
        playstate: opts.playstate,
        boxset: asBoxset,
        leaf: d.k === 'movie',
        childCount: asBoxset
          ? knownMemberCount(meta!)
          : d.k === 'series'
            ? meta?.videos?.length || undefined
            : undefined,
      });
      if (asBoxset) {
        item.Id = encodeItemId(d);
        await withCollectionParts(ctx, item, d, meta!);
      }
      if (!meta) item.aiostreams = { noMeta: true };
      if (d.k === 'movie' && !asBoxset) {
        const ids = item.ProviderIds as Record<string, string> | undefined;
        item.ProviderIds = { ...ids, ...(await filmAnimeIds(base, ids)) };
      }
      // A show is played by its episodes, which its own row does not hold.
      if (!opts.bare && (!opts.playstate || d.k === 'series'))
        await attachUserData(ctx, [item]);
      return item;
    }
    case 'season': {
      const r = await seasonsForSeries(ctx, d);
      return r?.seasons.find((s) => s.IndexNumber === d.s) ?? null;
    }
    case 'episode': {
      const meta = await getMeta(ctx, d.t, d.i);
      if (!meta) return null;
      const seriesItem = buildContentItem(ctx.build, { ...meta, type: d.t });
      const groups = groupSeasons(meta, true);
      // Every season by id first: a bare number can match an earlier one.
      const found =
        findVideo(groups, (_, x) => x.id === d.v) ??
        findVideo(groups, (g, x) => g.season === d.s && x.episode === d.e);
      const group = found?.group ?? {
        season: d.s,
        name: d.s === 0 ? 'Specials' : `Season ${d.s}`,
        videos: [],
      };
      const video = found?.video ?? {
        id: d.v,
        title: `Episode ${d.e}`,
        season: d.s,
        episode: d.e,
      };
      const row =
        opts.playstate ??
        (opts.bare
          ? undefined
          : (await watchRowsFor(ctx.watch, [contentRefOf(d)])).get(
              itemKeyOf(d)
            ));
      return buildEpisode(ctx.build, meta, seriesItem, group, video, row);
    }
  }
}

function isResumable(item: JellyfinItem): boolean {
  const ud = item.UserData as {
    Played: boolean;
    PlaybackPositionTicks: number;
  };
  return !ud.Played && ud.PlaybackPositionTicks > 0;
}

const SUMMARY_TTL = 600;
const SUMMARY_MISS_TTL = 30;
const SUMMARY_OMIT = [
  'MediaSources',
  'MediaStreams',
  'People',
  'Tags',
  'RemoteTrailers',
  'UserData',
];

const summaryCache = Cache.getInstance<
  string,
  JellyfinItem | { missing: true }
>('jellyfin-summary-items', 5_000, 'memory');

/** A light item for a watch row, carrying the row's runtime when it has one. */
export async function summaryItem(
  ctx: JellyfinRequestContext,
  row: Pick<
    WatchStateRow,
    | 'itemKey'
    | 'kind'
    | 'mediaType'
    | 'baseId'
    | 'season'
    | 'episode'
    | 'videoId'
  > & { durationMs: number }
): Promise<JellyfinItem | null> {
  const key = `${ctx.userId}|${ctx.scope()}|${row.itemKey}|${row.durationMs}`;
  const hit = await summaryCache.get(key);
  if (hit) return 'missing' in hit ? null : hit;

  const built = await itemFromDescriptor(ctx, descriptorForWatchRow(row)).catch(
    () => null
  );
  if (!built) {
    await summaryCache.set(key, { missing: true }, SUMMARY_MISS_TTL);
    return null;
  }
  const item = stripInternal(built) as JellyfinItem & Record<string, unknown>;
  for (const field of SUMMARY_OMIT) delete item[field];
  if (row.durationMs > 0) item.RunTimeTicks = msToTicks(row.durationMs);
  await summaryCache.set(key, item, SUMMARY_TTL);
  return item;
}

interface EpisodeSlot {
  group: SeasonGroup;
  video: SeasonGroup['videos'][number];
  row?: WatchStateRow;
}

function slotPlayed(slot: EpisodeSlot): boolean {
  return !!slot.row?.played;
}

function slotResumable(slot: EpisodeSlot): boolean {
  return !slot.row?.played && (slot.row?.positionMs ?? 0) > 0;
}

/**
 * A show's episodes and the furthest one watched, which Next Up goes on from,
 * as Jellyfin's does. One part-way through past it comes back as `resume`.
 */
async function watchingPosition(
  ctx: JellyfinRequestContext,
  d: { t: string; i: string },
  last?: WatchStateRow
): Promise<{
  eps: EpisodeSlot[];
  from: number;
  build: (slot: EpisodeSlot) => JellyfinItem;
  resume?: JellyfinItem;
} | null> {
  const meta = await getMeta(ctx, d.t, d.i);
  if (!meta) return null;
  const pairs = groupSeasons(meta, true)
    .filter((g) => g.season !== 0)
    .flatMap((g) => g.videos.map((v) => ({ g, v })));
  const refs = pairs.map(({ g, v }) => episodeRef(meta, g, v));
  const { rows, airTimes } = await watchRowsAndAirTimesFor(ctx.watch, refs);
  const eps: EpisodeSlot[] = pairs.map(({ g, v }, i) => {
    const key = itemKeyFor(refs[i]);
    const airsAt = airTimes.get(key);
    return {
      group: g,
      video: airsAt == null ? v : withTrackerAirTime(v, airsAt),
      row: rows.get(key),
    };
  });
  let seriesItem: JellyfinItem | undefined;
  const build = (slot: EpisodeSlot) =>
    buildEpisode(
      ctx.build,
      meta,
      (seriesItem ??= buildContentItem(ctx.build, { ...meta, type: d.t })),
      slot.group,
      slot.video,
      slot.row
    );
  let from = eps.findLastIndex(slotPlayed);
  if (!last) return { eps, from, build };
  let idx = last.videoId
    ? eps.findIndex((e) => e.video.id === last.videoId)
    : -1;
  // A row from another id space can only name its episode by number.
  const at = watchRowEpisode(last);
  if (idx < 0 && at)
    idx = eps.findIndex(
      (e) => e.group.season === at.season && e.video.episode === at.episode
    );
  if (idx > from) {
    const anchor = eps[idx];
    if (slotResumable(anchor))
      return { eps, from, build, resume: build(anchor) };
    // The list only sees this row when a match key links the two spellings.
    if (!last.played && last.positionMs > 0) {
      const item = build(anchor);
      return {
        eps,
        from,
        build,
        resume: { ...item, UserData: userDataFromRow(item.Id, last) },
      };
    }
    if (last.played) from = idx;
  }
  return { eps, from, build };
}

export async function nextUpForSeries(
  ctx: JellyfinRequestContext,
  d: { t: string; i: string },
  last?: WatchStateRow,
  opts: { includeResumable?: boolean } = {}
): Promise<JellyfinItem | null> {
  const at = await watchingPosition(ctx, d, last);
  if (!at) return null;
  const pick = at.resume
    ? undefined
    : at.eps
        .slice(at.from + 1)
        .find((e) => !isUnairedVideo(e.video) && !slotPlayed(e));
  const next = at.resume ?? (pick ? at.build(pick) : null);
  if (next && opts.includeResumable === false && isResumable(next)) return null;
  return next;
}

/** The next episode to air, or null while the show has a Next Up. */
export async function nextToAir(
  ctx: JellyfinRequestContext,
  d: { t: string; i: string },
  last: WatchStateRow
): Promise<JellyfinItem | null> {
  const at = await watchingPosition(ctx, d, last);
  if (!at || at.resume) return null;
  const ahead = at.eps.slice(at.from + 1).filter((e) => !slotPlayed(e));
  if (ahead.some((e) => !isUnairedVideo(e.video))) return null;
  return ahead[0] ? at.build(ahead[0]) : null;
}

function resolveOnOpen(ctx: JellyfinRequestContext, asked = false): boolean {
  // An API key looks items up and never plays them.
  if (ctx.apiKey) return false;
  switch (appConfig.jellyfin.resolveOnOpen) {
    case 'always':
      return true;
    case 'never':
      return false;
    default:
      return asked || (ctx.userData.jellyfin?.resolveOnOpen ?? true);
  }
}

/** Relative to the server's base, which clients join it onto, as Jellyfin does. */
export function subtitleUrlFor(itemId: string, msid: string) {
  return (index: number, format: string) =>
    `/Videos/${itemId}/${msid}/Subtitles/${index}/0/Stream.${format}`;
}

export function nothingToPlayPath(
  req: Request,
  ctx: JellyfinRequestContext
): string {
  return `${ctx.baseUrl.replace(req.baseUrl, '')}/static/${StaticFiles.NO_MATCHING_FILE}`;
}

export async function trackPreferences(
  ctx: JellyfinRequestContext
): Promise<TrackPreferences> {
  return trackPreferencesFrom(await storedPreferences(ctx.watch));
}

/** MediaSources for an item, from a memo; the first source carries `firstId`. */
export function mediaSourcesFrom(
  req: Request,
  ctx: JellyfinRequestContext,
  memo: PlaybackMemo,
  opts: {
    firstId: string;
    tracks: TrackPreferences;
    requestedMsid?: string;
    offered?: MediaSourceRecord[];
    fields?: ReadonlySet<string>;
    support?: PlaySupport;
    profile?: DeviceProfile;
    hasSegments?: boolean;
  }
): JellyfinMediaSource[] {
  const format = (sourceExtension: string) =>
    subtitleFormatFor(opts.profile, ctx.client.name, sourceExtension);
  // Not ctx.token, which is minted when the request had none.
  const token = ctx.apiKey
    ? undefined
    : extractAuth({
        header: (name) => req.get(name),
        query: req.query as Record<string, unknown>,
      }).token;
  let ordered =
    opts.offered ??
    offeredSources(memo.sources, opts.support ?? {}, maxVersionsFor(ctx));
  if (opts.requestedMsid) {
    const idx = ordered.findIndex((s) => s.msid === opts.requestedMsid);
    if (idx > 0)
      ordered = [
        ordered[idx],
        ...ordered.slice(0, idx),
        ...ordered.slice(idx + 1),
      ];
  }
  return ordered.map((record, i) =>
    buildMediaSource(record, {
      id: i === 0 ? opts.firstId : record.msid,
      subtitleFormat: format,
      subtitleUrl: subtitleUrlFor(memo.itemId, record.msid),
      subtitleToken: token,
      playSessionId: memo.psid,
      protocol: ctx.client.name === ANDROID_PLAYER_CLIENT ? 'File' : 'Http',
      runtimeMs: memo.runtimeMs,
      includeExtension: true,
      hasSegments: opts.hasSegments,
      noticePath: nothingToPlayPath(req, ctx),
      tracks: opts.tracks,
      originalLanguage: memo.titleMetadata?.originalLanguage,
      fields: opts.fields,
    })
  );
}

/** Lets the "Load versions" id, a hash, lead back to its item. */
function rememberMarker(ctx: JellyfinRequestContext, itemId: string): string {
  const marker = resolveMarkerId(ctx, itemId);
  void writeMemoPointer(marker, {
    uuid: ctx.uuid,
    encryptedPassword: ctx.encryptedPassword,
    itemId,
    profile: ctx.profile.id || undefined,
  }).catch(() => undefined);
  return marker;
}

/** List rows offer the marker as well, for clients that never open the item. */
export function rememberListMarkers(
  ctx: JellyfinRequestContext,
  items: JellyfinItem[]
): void {
  if (!ctx.build.listVersions) return;
  for (const item of items) {
    const sources = item.MediaSources as JellyfinMediaSource[] | undefined;
    const marker = resolveMarkerId(ctx, String(item.Id));
    if (sources?.some((s) => s.Id === marker))
      rememberMarker(ctx, String(item.Id));
  }
}

export function placeholderSources(
  req: Request,
  ctx: JellyfinRequestContext,
  itemId: string,
  resolved: boolean
): JellyfinMediaSource[] {
  const path = nothingToPlayPath(req, ctx);
  if (resolved) {
    return [placeholderMediaSource(itemId, 'No streams found', path)];
  }
  return [
    placeholderMediaSource(itemId, 'Streams resolve on play', path),
    placeholderMediaSource(rememberMarker(ctx, itemId), 'Load versions', path),
  ];
}

/** Item detail: content items carry MediaSources, resolved now or as placeholders. */
export async function detailItem(
  req: Request,
  ctx: JellyfinRequestContext,
  d: ContentDescriptor,
  opts: {
    forceResolve?: boolean;
    requestedMsid?: string;
    overrideId?: string;
    /** `true`: the client asked for versions, which beats the user's switch. `false` never resolves. */
    resolve?: boolean;
  } = {}
): Promise<JellyfinItem | null> {
  const item = await itemFromDescriptor(ctx, d);
  if (!item) return null;
  const playable = item.Type === 'Movie' || item.Type === 'Episode';
  if (!playable) return item;
  const itemId = opts.overrideId ?? item.Id;
  if (opts.overrideId) item.Id = opts.overrideId;
  item.EnableMediaSourceDisplay = true;

  const existing = await resolveByItem(ctx.uuid, ctx.scope(), encodeItemId(d));
  /* A memo that only carries notices is not a result, so it is resolved again. */
  const reusable =
    existing &&
    playableSources(existing.sources).length &&
    isMemoFresh(existing)
      ? existing
      : null;
  const shouldResolve =
    opts.resolve !== false &&
    (opts.forceResolve || resolveOnOpen(ctx, opts.resolve));
  const resolveNow = async () => {
    if (!opts.forceResolve && !(await stremioStreamRateLimiter.tryConsume(req)))
      return null;
    return resolvePlayback(ctx, d, { force: opts.forceResolve });
  };
  const memo = reusable ?? (shouldResolve ? await resolveNow() : null);

  const sources = memo
    ? mediaSourcesFrom(req, ctx, memo, {
        firstId: itemId,
        tracks: await trackPreferences(ctx),
        requestedMsid: opts.requestedMsid,
      })
    : [];
  if (sources.length) {
    item.MediaSources = sources;
    item.MediaStreams = sources[0].MediaStreams;
    item.Container = sources[0].Container;
    if (sources.length > 1) item.MediaSourceCount = sources.length;
  } else {
    const placeholders = placeholderSources(req, ctx, itemId, !!memo);
    item.MediaSources = placeholders;
    item.MediaStreams = [];
    if (placeholders.length > 1) item.MediaSourceCount = placeholders.length;
  }
  return item;
}

/** Decodes an id, following a version's id to its item. */
export async function decodeItemForRequest(
  ctx: JellyfinRequestContext,
  raw: string
): Promise<JellyfinDescriptor | null> {
  let decoded = await decodeForRequest(ctx, raw);
  if (decoded?.kind === 'source') {
    const pointer = await resolveByMediaSource(decoded.msid);
    if (!pointer || pointer.uuid !== ctx.uuid) return null;
    decoded = await decodeForRequest(ctx, pointer.itemId);
  }
  return decoded?.kind === 'descriptor' ? decoded.descriptor : null;
}

/** `/Items/{id}` where id may be a content id, a media source id or a resolve marker. */
export async function itemForId(
  req: Request,
  ctx: JellyfinRequestContext,
  raw: string,
  opts: { resolve?: boolean; listed?: boolean } = {}
): Promise<JellyfinItem | null> {
  const decoded = await decodeForRequest(ctx, raw);
  if (!decoded) return null;
  if (decoded.kind === 'playlists') return buildPlaylistsFolder(ctx.build);
  if (decoded.kind === 'playlist') {
    const playlist = await JellyfinPlaylistRepository.get(
      playlistOwner(ctx),
      decoded.id
    );
    return playlist ? playlistItem(ctx, playlist) : null;
  }
  if (decoded.kind === 'source') {
    const pointer = await resolveByMediaSource(decoded.msid);
    if (!pointer || pointer.uuid !== ctx.uuid) return null;
    const inner = await decodeForRequest(ctx, pointer.itemId);
    if (!inner || inner.kind !== 'descriptor') return null;
    const d = inner.descriptor as ContentDescriptor;
    // The marker id is derived from the item, so recognising it needs no state.
    // Opening it asks for versions; a list only names it.
    if (decoded.msid === resolveMarkerId(ctx, pointer.itemId)) {
      return detailItem(
        req,
        ctx,
        d,
        opts.listed ? { resolve: opts.resolve } : { forceResolve: true }
      );
    }
    // A client asking by source id expects it first, under the item's own id.
    return detailItem(req, ctx, d, {
      requestedMsid: decoded.msid,
      overrideId: decoded.msid,
      resolve: opts.resolve,
    });
  }
  const d = decoded.descriptor;
  if (
    d.k === 'movie' ||
    d.k === 'series' ||
    d.k === 'boxset' ||
    d.k === 'season' ||
    d.k === 'episode'
  ) {
    return detailItem(req, ctx, d, { resolve: opts.resolve });
  }
  return itemFromDescriptor(ctx, d);
}

export { stripInternal, contentDescriptor, episodeDescriptor, identityFor };
