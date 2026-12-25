import { z } from 'zod';

const TorBoxRateLimitErrorResponseSchema = z.object({
  error: z.string(),
});

const TorBoxApiErrorResponseSchema = z.object({
  success: z.literal(false),
  error: z.string(),
  detail: z.string().optional(),
  message: z.string().optional(),
  data: z.null(),
});

const TorBoxApiSuccessResponseSchema = <T>(dataSchema: z.ZodType<T>) =>
  z.object({
    success: z.literal(true),
    message: z.string().optional(),
    detail: z.string().optional(),
    data: dataSchema.nullable(),
  });

export const TorBoxApiResponseSchema = <T>(dataSchema: z.ZodType<T>) =>
  z.union([
    TorBoxApiErrorResponseSchema,
    TorBoxApiSuccessResponseSchema(dataSchema),
    TorBoxRateLimitErrorResponseSchema,
  ]);

const TorBoxSearchApiMetadataSchema = z.object({
  globalID: z.string(),
  title: z.string().nullable(),
  titles: z.array(z.string()),
  imdb_id: z.string().nullable(),
  tmdb_id: z.number().nullable(),
});

const TorBoxSearchApiResultSchema = z.object({
  hash: z.string(),
  raw_title: z.string(),
  title: z.string(),
  title_parsed_data: z.object({
    resolution: z.string().optional(),
    quality: z.string().optional(),
    year: z.number().optional(),
    codec: z.string().optional(),
    audio: z.string().optional(),
    bitDepth: z.number().optional(),
    hdr: z.boolean().optional(),
    title: z.string().optional(),
    encoder: z.string().optional(),
    site: z.string().optional(),
  }),
  magnet: z.string().nullable(),
  torrent: z.string().nullable().optional(),
  last_known_seeders: z.number(),
  last_known_peers: z.number(),
  size: z.coerce.number(),
  tracker: z.string(),
  categories: z
    .array(z.union([z.string(), z.number()]))
    .nullable()
    .optional(),
  files: z.coerce.number(),
  type: z.enum(['torrent', 'usenet']),
  nzb: z.string().nullable(),
  age: z.string(),
  user_search: z.boolean(),
  cached: z.boolean().optional(),
  owned: z.boolean().optional(),
});

export const TorBoxSearchApiDataSchema = z.object({
  metadata: TorBoxSearchApiMetadataSchema.nullable().optional(),
  torrents: z.array(TorBoxSearchApiResultSchema).nullable().optional(),
  nzbs: z.array(TorBoxSearchApiResultSchema).nullable().optional(),
});

export const TorBoxApiUsenetDownloadSchema = z.object({
  hash: z.string(),
  usenetdownload_id: z.number(),
  auth_id: z.string(),
});

export const TorBoxApiUsenetDownloadLinkSchema = z.string();
