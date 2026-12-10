import {
  buildContentItem,
  buildEpisode,
  contentDescriptor,
  episodeDescriptor,
  groupSeasons,
  isChannel,
  persistContentIds,
  stripInternal,
  type ContentDescriptor,
  type JellyfinItem,
} from '@aiostreams/core';
import { z } from 'zod';
import type { JellyfinRequestContext } from './context.js';
import { attachUserData, itemFromDescriptor } from './items.js';
import { getMeta } from './resolve.js';

const id = z
  .string()
  .min(1)
  .refine(
    (value) =>
      value === value.trim() &&
      value.isWellFormed() &&
      !/[|\p{Cc}]/u.test(value)
  );

const launchBody = z.discriminatedUnion('type', [
  z
    .strictObject({
      type: z.literal('movie'),
      metaId: id,
      videoId: id.optional(),
    })
    .refine(
      ({ metaId, videoId }) => videoId === undefined || videoId === metaId
    ),
  z.strictObject({
    type: z.enum(['series', 'anime']),
    metaId: id,
    videoId: id,
  }),
]);

type LaunchResult =
  | { status: 200; item: JellyfinItem }
  | { status: 400 | 404 | 409; message: string };

/** Resolve playback against the exact metadata named by the caller. */
export async function resolveLaunch(
  ctx: JellyfinRequestContext,
  body: unknown
): Promise<LaunchResult> {
  const parsed = launchBody.safeParse(body);
  if (!parsed.success) return { status: 400, message: 'Invalid launch target' };
  const { type, metaId, videoId } = parsed.data;

  const meta = await getMeta(ctx, type, metaId);
  if (
    !meta ||
    meta.id !== metaId ||
    meta.type !== type ||
    meta.collection ||
    isChannel(type, meta)
  )
    return { status: 404, message: 'Exact launch metadata not found' };

  let item: JellyfinItem;
  const descriptor = contentDescriptor(meta);
  const descriptors: ContentDescriptor[] = [descriptor];
  if (type === 'movie') {
    const movie = await itemFromDescriptor(ctx, descriptor, { bare: true });
    if (movie?.Type !== 'Movie')
      return { status: 404, message: 'Exact launch movie not found' };
    item = movie;
  } else {
    const matches = groupSeasons(meta).flatMap((group) =>
      group.videos
        .filter((video) => video.id === videoId)
        .map((video) => ({ group, video }))
    );
    if (matches.length > 1)
      return { status: 409, message: 'Exact launch video is ambiguous' };
    const match = matches[0];
    if (!match) return { status: 404, message: 'Exact launch video not found' };
    const series = buildContentItem(ctx.build, meta);
    item = buildEpisode(ctx.build, meta, series, match.group, match.video);
    descriptors.push(episodeDescriptor(meta, match.group, match.video), {
      k: 'season',
      t: type,
      i: metaId,
      s: match.group.season,
    });
  }

  await attachUserData(ctx, [item]);
  await persistContentIds(descriptors);
  return { status: 200, item: stripInternal(item) };
}
