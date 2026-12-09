import { z } from 'zod';
import { optionalUrlString } from './helpers.js';
import type { RuntimeConfigSection } from '../types.js';

export const communitySchema = {
  url: {
    schema: optionalUrlString,
    default: 'https://community.aiostreams.org' as string | null,
    label: 'Community site',
    description:
      'Where AIOStreams browses shared templates, formatters, CSS and lists, checks them for updates and fetches lists vouched for by its staff. Leave empty to turn all of it off.',
    env: 'COMMUNITY_URL',
    requiresRestart: false,
    secret: false,
  },
  trust: {
    schema: z.boolean(),
    default: true,
    label: 'Trust vouched community lists',
    description:
      "Lets everyone here use the regex patterns and synced lists the community site's staff vouched for, as if you had allowed each one yourself.",
    env: 'COMMUNITY_TRUST',
    requiresRestart: false,
    secret: false,
  },
  mediaInfoLookups: {
    schema: z.boolean(),
    default: false,
    label: 'Look up media info on the community site',
    description:
      'Files with nothing stored here are looked up on the community site, so tracks show without probing them yourself. The list of what the site holds is checked first, so only the keys it has are sent.',
    env: 'COMMUNITY_MEDIA_INFO_LOOKUPS',
    requiresRestart: false,
    secret: false,
  },
  listingToken: {
    schema: z.union([z.string().trim().max(200), z.null()]),
    default: null as string | null,
    label: 'Community listing token',
    description:
      "The token the community site shows on this instance's listing. It's shown on the public status page, where the site reads it to confirm you run this instance.",
    env: 'COMMUNITY_LISTING_TOKEN',
    requiresRestart: false,
    secret: false,
  },
  instanceToken: {
    schema: z.union([z.string().trim().max(200), z.null()]),
    default: null as string | null,
    label: 'Community instance token',
    description:
      "The token made on this instance's page on the community site. With it, the tracks of files probed here are shared there once the site's staff allow it, which shows the site which releases are played here.",
    env: 'COMMUNITY_INSTANCE_TOKEN',
    requiresRestart: false,
    secret: true,
  },
} as const satisfies RuntimeConfigSection;
