import { z } from 'zod';
import type { Meta } from '../db/schemas.js';
import { Time } from '../utils/time.js';

type MetaVideo = NonNullable<Meta['videos']>[number];

/**
 * The requested episode as its meta dates it. Meta addons number episodes
 * their own way, even under IMDb ids, so the id alone may not say which one.
 */
export interface MetaHint {
  /** A valid date, as `Date.toISOString` writes it. */
  released: string;
}

const IsoDateSchema = z.union([
  z.iso.date(),
  z.iso.datetime({ offset: true, local: true }),
]);

/**
 * The hint a meta gives for one of its videos, from the video's `released`
 * (its initial air date in the Stremio meta spec, as an ISO 8601 date), if
 * usable. A future date is kept: the episode hasn't aired yet.
 */
export function metaHintFromMeta(
  meta: Pick<Meta, 'released'> | null | undefined,
  video: Pick<MetaVideo, 'released'> | null | undefined
): MetaHint | undefined {
  const released = IsoDateSchema.safeParse(video?.released);
  if (!released.success) return undefined;
  const aired = Date.parse(released.data);
  // A date before the show's own is inconsistent.
  if (aired < Date.parse(String(meta?.released)) - Time.Day) return undefined;
  return { released: new Date(aired).toISOString() };
}
