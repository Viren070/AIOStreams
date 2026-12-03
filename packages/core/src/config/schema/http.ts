import { z } from 'zod';
import {
  addonProxyConfigMap,
  applyUserAgentMapTemplates,
  applyUserAgentTemplate,
  urlOrUrlList,
  userAgentMap,
  userAgentString,
} from './helpers.js';
import type { RuntimeConfigSection } from '../types.js';

const stringRecord = z.record(z.string(), z.string());

export const httpSchema = {
  defaultUserAgent: {
    schema: userAgentString,
    transform: applyUserAgentTemplate,
    default: 'AIOStreams/{version}',
    label: 'Default user agent',
    description:
      'Default User-Agent header for outbound HTTP requests. Supports `{version}` and `{random}` placeholders.',
    env: 'DEFAULT_USER_AGENT',
    requiresRestart: true,
    secret: false,
  },
  aiostreamsUserAgent: {
    schema: userAgentString,
    transform: applyUserAgentTemplate,
    default: 'AIOStreams/{version}',
    label: 'AIOStreams user agent',
    description:
      'User-Agent identifying AIOStreams to upstream services. Supports `{version}` and `{random}` placeholders.',
    env: 'AIOSTREAMS_USER_AGENT',
    requiresRestart: true,
    secret: false,
  },
  hostnameUserAgentOverrides: {
    schema: userAgentMap,
    transform: applyUserAgentMapTemplates,
    default: {} as Record<string, string>,
    label: 'Request header overrides',
    description:
      'Per-key request header overrides. A key is a hostname (`host`, `*.host`, ' +
      '`*`) or a `[context]` label for a request purpose - `[nzb_grabs]`, ' +
      '`[torrent_grabs]`, `[newznab]`, `[torznab]`. A value is a literal ' +
      'User-Agent (which may use the `{version}` / `{random}` placeholders, like ' +
      '`DEFAULT_USER_AGENT`) or a `{preset}` reference to a built-in header set ' +
      '(`{sabnzbd}`, `{nzbget}`, `{sonarr}`, `{radarr}`, `{prowlarr}`, ' +
      '`{nzbhydra2}`, `{vlc}`, `{chrome}`). Env shape: `key1:value1,key2:value2,...`. When several keys ' +
      'match a request the most specific one wins - exact host, then wildcard ' +
      'host (`*.host`), then `[context]`, then global `*` - and the chosen value ' +
      'overrides the default user agent. Example: ' +
      '`[nzb_grabs]:{sabnzbd},indexer.com:{prowlarr}`. A preset also sends the ' +
      'request the way that client does, with its TLS and HTTP/2 fingerprint, when the `impersonate` program is available.',
    env: ['REQUEST_HEADER_OVERRIDES', 'HOSTNAME_USER_AGENT_OVERRIDES'],
    requiresRestart: false,
    secret: false,
  },
  impersonationPath: {
    schema: z.string().min(1),
    default: 'impersonate',
    label: 'Impersonation program',
    description:
      'The program that sends requests for `{preset}` overrides exactly as that client would. Leave it as **impersonate** to use the one on the PATH, which the Docker image includes. Without it, presets only change the headers.',
    env: 'IMPERSONATION_PATH',
    requiresRestart: true,
    secret: false,
    ui: { hidden: true },
  },
  addonProxy: {
    schema: urlOrUrlList,
    default: [] as string[],
    label: 'Addon proxy URL(s)',
    description:
      "Outbound HTTP proxy URL(s) for this instance's own requests, such as to addons, indexers and metadata providers. Without **Addon proxy config**, every request uses the first one.",
    env: 'ADDON_PROXY',
    requiresRestart: false,
    secret: false,
    ui: { kind: 'list' },
  },
  addonProxyConfig: {
    schema: addonProxyConfigMap,
    default: {} as Record<string, boolean | number>,
    label: 'Addon proxy config',
    description:
      'Per-key proxy enablement / index. A key is a hostname (`host`, `*.host`, ' +
      '`*`) or a `[context]` label (`[nzb_grabs]`, `[torrent_grabs]`, ' +
      '`[newznab]`, `[torznab]`). Env shape: `key1:bool|index,...` - `true`/' +
      '`false` enable/disable, an index selects an `addonProxy` entry. When ' +
      'several keys match the most specific one wins - exact host, then wildcard ' +
      'host (`*.host`), then `[context]`, then global `*`. Example: ' +
      '`[newznab]:true`.',
    env: 'ADDON_PROXY_CONFIG',
    requiresRestart: false,
    secret: false,
  },
  requestUrlMappings: {
    schema: z.union([stringRecord, z.string()]).transform((value) => {
      if (typeof value === 'object') return value;
      const trimmed = value.trim();
      if (!trimmed) return {} as Record<string, string>;
      const parsed = JSON.parse(trimmed) as Record<string, string>;
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        const ku = new URL(k.replace(/\/$/, ''));
        const vu = new URL(v.replace(/\/$/, ''));
        out[ku.origin] = vu.origin;
      }
      return out;
    }),
    default: {} as Record<string, string>,
    label: 'Request URL mappings',
    description:
      'Origin-level URL rewrites applied to outbound requests. JSON object of `{origin: replacement}` URLs.',
    env: 'REQUEST_URL_MAPPINGS',
    requiresRestart: false,
    secret: false,
  },
  allowPrivateUrls: {
    schema: z.boolean(),
    default: true,
    label: 'Allow private addresses',
    description:
      'Let this server connect to private, loopback and link-local addresses, such as `http://addon:3000` on a Docker network, for any URL a user enters or an addon returns. Turn it off on a public instance, or anyone who can create a configuration can make this server send requests into your internal network. Addresses you set yourself in any setting or environment variable are always allowed.',
    env: [
      'ALLOW_PRIVATE_URLS',
      'WATCH_STATE_ALLOW_PRIVATE_URLS',
      'LINKED_ACCOUNTS_ALLOW_PRIVATE_URLS',
      'HEALTH_CHECK_ALLOW_PRIVATE_URLS',
      'SYNC_ALLOW_PRIVATE_URLS',
    ],
    requiresRestart: false,
    secret: false,
  },
} as const satisfies RuntimeConfigSection;
