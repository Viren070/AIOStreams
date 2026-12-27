import { z } from 'zod';
import { createRequire } from 'module';
import type UserAgentType from 'user-agents';
import { parseTime } from '../../utils/time.js';
import { Env } from '../../utils/env.js';
import { LEGACY_SERVICE_IDS } from '../../utils/constants.js';

const requireCjs = createRequire(import.meta.url);
let UserAgent: typeof UserAgentType | undefined;

const randomUserAgent = (): string => {
  UserAgent ??= requireCjs('user-agents') as typeof UserAgentType;
  const filters =
    typeof process.env.RANDOM_USER_AGENT_FILTERS === 'string'
      ? (() => {
          try {
            return JSON.parse(process.env.RANDOM_USER_AGENT_FILTERS as string);
          } catch {
            return undefined;
          }
        })()
      : undefined;
  return new UserAgent(filters).toString();
};

/**
 * Replace `{version}` / `{random}` placeholders in user-agent strings.
 */
export const applyUserAgentTemplate = (value: string): string => {
  const trimmed = value.toLowerCase().trim();
  if (['false', 'none', ''].includes(trimmed)) return 'false';
  return value
    .replace(/{version}/g, Env.VERSION || 'unknown')
    .replace(/{random}/g, () => randomUserAgent());
};

export const applyNullableUserAgentTemplate = (
  v: string | null
): string | null => (v === null ? null : applyUserAgentTemplate(v));

/**
 * A non-empty URL string. Strips trailing slashes for consistency.
 */
export const urlString = z
  .url({ error: (iss) => `Invalid URL: "${iss.input}"` })
  .overwrite((value) => (value.endsWith('/') ? value.slice(0, -1) : value));

/** A URL or null, where an empty env value means null. */
export const optionalUrlString = z
  .string()
  .trim()
  .transform((value) => value || null)
  .pipe(urlString.nullable())
  .nullable();

/**
 * Accepts a single URL string, an array of URL strings, or a JSON-encoded
 * array of URL strings (env shape). Produces a non-empty `string[]`.
 */
export const urlOrUrlList = z.union([
  z.array(urlString),
  z.string().transform((value, ctx) => {
    const trimmed = value.trim();
    if (!trimmed) return [] as string[];
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      const single = urlString.safeParse(trimmed);
      if (single.success) return [single.data];
      ctx.addIssue({ code: 'custom', message: `Invalid URL: "${value}"` });
      return z.NEVER;
    }
    const list = z.array(urlString).safeParse(parsed);
    if (!list.success) {
      const itemIssue = list.error.issues[0];
      const message =
        itemIssue?.code === 'invalid_type'
          ? 'Expected a JSON array of URL strings.'
          : (itemIssue?.message ?? 'Expected a JSON array of URL strings.');
      ctx.addIssue({ code: 'custom', message });
      return z.NEVER;
    }
    return list.data;
  }),
]);

/**
 * Cache TTL specification: per-key TTL (seconds) with a `*` wildcard fallback.
 * Accepts:
 *   - a `Record<string, number>` (DB-stored shape),
 *   - a single integer (becomes `{ '*': n }`),
 *   - a comma-separated `key:value` env string.
 *
 * `-1` is the conventional "disabled" sentinel.
 */
export const cacheTtlMap = z.union([
  z.record(z.string(), z.int()),
  z.int().transform((n) => ({ '*': n }) as Record<string, number>),
  z.string().transform((value, ctx) => {
    const trimmed = value.trim();
    if (/^-?\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      return { '*': n } as Record<string, number>;
    }
    const out: Record<string, number> = {};
    for (const entry of trimmed
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean)) {
      const [k, v] = entry.split(':').map((s) => s.trim());
      if (!k || !v) {
        ctx.addIssue({
          code: 'custom',
          message:
            'Cache TTL must be a comma-separated list of key:value pairs.',
        });
        return z.NEVER;
      }
      const n = Number(v);
      if (!Number.isInteger(n) || (n !== -1 && n <= 0)) {
        ctx.addIssue({
          code: 'custom',
          message: `Invalid cache TTL value "${v}" for key "${k}". Must be -1 (disabled) or a positive integer.`,
        });
        return z.NEVER;
      }
      out[k] = n;
    }
    return out;
  }),
]);

/**
 * Service credentials map env format:
 *   `serviceId.credentialId=value` per line, separated by newlines.
 * Stored as a nested `Record<serviceId, Record<credentialId, string>>`.
 *
 * Empty / missing yields an empty record.
 */
export const serviceCredentialsMap = z.union([
  z
    .record(z.string(), z.record(z.string(), z.string()))
    .transform((map) =>
      Object.fromEntries(
        Object.entries(map).map(([id, c]) => [LEGACY_SERVICE_IDS[id] ?? id, c])
      )
    ),
  z.string().transform((value, ctx) => {
    const out: Record<string, Record<string, string>> = {};
    if (!value.trim()) return out;
    for (const rawLine of value.split(/\\n|\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) {
        ctx.addIssue({
          code: 'custom',
          message: `Service credential line must be "serviceId.credentialId=value": "${line}"`,
        });
        return z.NEVER;
      }
      const lhs = line.slice(0, eq).trim();
      const val = line.slice(eq + 1);
      const dot = lhs.indexOf('.');
      if (dot === -1) {
        ctx.addIssue({
          code: 'custom',
          message: `Service credential key must be "serviceId.credentialId": "${lhs}"`,
        });
        return z.NEVER;
      }
      const typed = lhs.slice(0, dot).trim();
      const sid = LEGACY_SERVICE_IDS[typed] ?? typed;
      const cid = lhs.slice(dot + 1).trim();
      if (!sid || !cid) {
        ctx.addIssue({
          code: 'custom',
          message: `Invalid service credential key: "${lhs}"`,
        });
        return z.NEVER;
      }
      (out[sid] ||= {})[cid] = val;
    }
    return out;
  }),
]);

/**
 * Comma-separated `serviceId:duration` map. Values may be plain integer
 * milliseconds or a duration string (e.g. `"30s"`). `*` is a wildcard.
 * Output is `Record<string, number>` (milliseconds).
 */
export const serviceTimeMap = z.union([
  z.record(z.string(), z.int()),
  z.string().transform((value, ctx) => {
    const out: Record<string, number> = {};
    if (!value.trim()) return out;
    for (const entry of value
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean)) {
      const colon = entry.indexOf(':');
      if (colon === -1) {
        ctx.addIssue({
          code: 'custom',
          message: `Invalid service-time entry: "${entry}". Expected serviceId:<time>.`,
        });
        return z.NEVER;
      }
      const k = entry.slice(0, colon).trim();
      const t = entry.slice(colon + 1).trim();
      if (!k || !t) {
        ctx.addIssue({
          code: 'custom',
          message: `Invalid service-time entry: "${entry}"`,
        });
        return z.NEVER;
      }
      let ms: number;
      if (/^\d+$/.test(t)) {
        ms = Number(t);
      } else {
        try {
          ms = parseTime(t);
        } catch {
          ctx.addIssue({
            code: 'custom',
            message: `Invalid duration "${t}" for "${k}".`,
          });
          return z.NEVER;
        }
      }
      if (!Number.isInteger(ms) || ms < 0) {
        ctx.addIssue({
          code: 'custom',
          message: `Duration for "${k}" must be a non-negative integer.`,
        });
        return z.NEVER;
      }
      out[k] = ms;
    }
    return out;
  }),
]);

/**
 * Map of key → user-agent. Env shape: `key1:ua1,key2:ua2,...`. A key is either a
 * hostname pattern (`host`, `*.host`, `*`) or a `[context]` label (e.g.
 * `[nzb_grabs]`) describing the kind of request. A value is either a literal
 * user-agent or a `{preset}` reference to a built-in header set (see
 * `header-presets.ts`). Stores raw template values; use
 * `applyUserAgentMapTemplates` as the field's `transform`.
 */
export const userAgentMap = z.union([
  z.record(z.string(), z.string()),
  z.string().transform((value, ctx) => {
    const out: Record<string, string> = {};
    if (!value.trim()) return out;
    const regex = /([a-zA-Z0-9.\-*[\]_]+):([^,]*(?:,[^a-zA-Z0-9.\-*[][^,]*)*)/g;
    let match;
    let any = false;
    while ((match = regex.exec(value)) !== null) {
      any = true;
      const key = match[1].trim();
      const ua = match[2].trim();
      if (!key || !ua) continue;
      out[key] = ua;
    }
    if (!any) {
      ctx.addIssue({
        code: 'custom',
        message: 'Expected key:user-agent pairs.',
      });
      return z.NEVER;
    }
    return out;
  }),
]);

export const applyUserAgentMapTemplates = (
  record: Record<string, string>
): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [host, ua] of Object.entries(record)) {
    out[host] = applyUserAgentTemplate(ua);
  }
  return out;
};

/**
 * `addonProxyConfig` env format: comma-separated `key:bool|number` pairs, where
 * a key is a hostname (`host`, `*.host`, `*`) or a `[context]` label (e.g.
 * `[newznab]`). The value enables/disables proxying or selects an `addonProxy`
 * index. Stored as `Record<key, boolean|number>`.
 */
export const addonProxyConfigMap = z.union([
  z.record(z.string(), z.union([z.boolean(), z.int()])),
  z.string().transform((value, ctx) => {
    const out: Record<string, boolean | number> = {};
    if (!value.trim()) return out;
    for (const entry of value
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean)) {
      const [host, raw] = entry.split(':').map((s) => s.trim());
      if (!host || raw === undefined) {
        ctx.addIssue({ code: 'custom', message: `Invalid entry: "${entry}"` });
        return z.NEVER;
      }
      if (raw === 'true' || raw === 'false') {
        out[host] = raw === 'true';
      } else if (/^\d+$/.test(raw)) {
        out[host] = Number(raw);
      } else {
        ctx.addIssue({
          code: 'custom',
          message: `Invalid value for "${host}": "${raw}"`,
        });
        return z.NEVER;
      }
    }
    return out;
  }),
]);

const splitList = (value: string) =>
  value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

/**
 * `bool | string[]` field. Env shape: `true|false|1|0` or comma-separated list.
 */
export const boolOrList = z.union([
  z.boolean(),
  z.array(z.string()),
  z
    .string()
    .trim()
    .pipe(z.stringbool({ truthy: ['true', '1'], falsy: ['false', '0'] })),
  z.string().transform(splitList),
]);

const BYTE_MULTIPLIERS: Record<string, number> = {
  b: 1,
  kb: 1000,
  mb: 1_000_000,
  gb: 1_000_000_000,
  tb: 1_000_000_000_000,
};

/**
 * Parse a size string ("20MB", "1.5tb", "1024") to bytes. Returns null when the
 * value is not a size, so callers can raise their own issue.
 */
export function parseByteSize(value: string): number | null {
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const m = trimmed.match(/^(\d+(?:\.\d+)?)\s*([kmgt]?b)?$/i);
  if (!m) return null;
  return Math.floor(
    Number(m[1]) * BYTE_MULTIPLIERS[(m[2] || 'b').toLowerCase()]
  );
}

/**
 * A size value: integer bytes or a human-readable string like "20MB".
 */
export const byteSize = z
  .union([
    z.int().nonnegative(),
    z.string().transform((value, ctx) => {
      const bytes = parseByteSize(value);
      if (bytes === null) {
        ctx.addIssue({ code: 'custom', message: `Invalid size: "${value}"` });
        return z.NEVER;
      }
      return bytes;
    }),
  ])
  .meta({ uiKind: 'size' });

const numericInput = z.union([z.number(), z.string()]);

/**
 * Strictly positive integer. Accepts a number or a numeric string (env-supplied).
 */
export const positiveInt = numericInput.pipe(
  z.coerce.number<string | number>().int().positive()
);

/**
 * Non-negative integer (0 allowed). Accepts a number or a numeric string (env-supplied).
 */
export const nonNegativeInt = numericInput.pipe(
  z.coerce.number<string | number>().int().nonnegative()
);

/**
 * Positive integer or null. Accepts number, null, or a numeric string.
 */
export const optionalPositiveInt = z
  .union([
    z.number(),
    z.string().transform((value) => {
      const trimmed = value.trim();
      return trimmed === '' || trimmed === 'null' ? null : Number(trimmed);
    }),
  ])
  .nullable()
  .pipe(z.int().positive().nullable());

function durationSeconds(allowDisabled: boolean) {
  const numericBounds = allowDisabled
    ? z.union([z.literal(-1), z.int().nonnegative()])
    : z.int().nonnegative();
  const numericMessage = allowDisabled
    ? 'Must be -1 (disabled), 0, or a positive integer.'
    : 'Must be a non-negative integer or duration string (e.g. 30s, 5m, 1h).';
  const durationMessage = allowDisabled
    ? 'Use seconds, -1 to disable, or a duration string (e.g. 30s, 5m, 1h).'
    : 'Use seconds (e.g. 60) or a duration string (e.g. 30s, 5m, 1h).';

  return z
    .union([
      numericBounds,
      z.string().transform((value, ctx) => {
        const trimmed = value.trim();
        if (/^-?\d+$/.test(trimmed)) {
          const n = Number(trimmed);
          if (!numericBounds.validate(n)) {
            ctx.addIssue({ code: 'custom', message: numericMessage });
            return z.NEVER;
          }
          return n;
        }
        try {
          return Math.floor(parseTime(trimmed) / 1000);
        } catch {
          ctx.addIssue({
            code: 'custom',
            message: `Invalid duration: "${value}". ${durationMessage}`,
          });
          return z.NEVER;
        }
      }),
    ])
    .meta({ uiKind: 'duration' });
}

/**
 * Accepts either:
 * - a non-negative integer (interpreted as seconds), or
 * - a string in the parseTime() format ("30s", "5m", "1h", "2d").
 *
 * Coerces to a non-negative integer number of seconds.
 *
 * Use for any user-editable interval/TTL where we want human-friendly input.
 */
export const seconds = durationSeconds(false);

/**
 * Accepts either a string array (DB-stored shape) or a comma-separated string
 * (env-supplied shape) and produces a trimmed string array.
 */
export const commaSeparatedList = z.union([
  z.array(z.string()),
  z.string().transform(splitList),
]);

export function commaSeparatedEnumList<
  const T extends readonly [string, ...string[]],
>(values: T) {
  return z.union([
    z.array(z.enum(values)),
    z
      .string()
      .transform(splitList)
      .pipe(z.array(z.enum(values))),
  ]);
}

/**
 * Same as `seconds` but allows -1 as a sentinel (commonly used for "disabled").
 */
export const secondsAllowingDisabled = durationSeconds(true);
