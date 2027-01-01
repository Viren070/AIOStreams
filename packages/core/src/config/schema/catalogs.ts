import { z } from 'zod';

/**
 * Catalog-wide behaviour: how far AIOStreams reaches into an upstream
 * catalog when a modification asks for the whole thing at once.
 */
export const catalogsSchema = {
  shuffleAllMaxItems: {
    schema: z.number().int().min(0),
    default: 1000,
    label: 'Max items fetched for "shuffle across all pages"',
    description:
      'A catalog with shuffle scope "all" is fetched in full, shuffled once, and served in slices, so the shuffle covers every page instead of each page independently. This caps how many unique items one such fetch may read; catalogs larger than the cap are shuffled over the fetched window only. 0 disables the cap.',
    env: 'CATALOGS_SHUFFLE_ALL_MAX_ITEMS',
    requiresRestart: false,
    secret: false,
    ui: { min: 0 },
  },
};
