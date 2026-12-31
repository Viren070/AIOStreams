import {
  isField,
  textMatcher,
  toRegExp,
  type Matcher,
  type VersionField,
  type VersionText,
} from './versions';
import { readPackLinks } from './packs';

export interface BadgeLook {
  label: string;
  /** Shown in place of the label. */
  image?: string;
  color?: string;
  background?: string;
  border?: string;
}

export interface Badge extends BadgeLook {
  /** A regular expression, matched without regard to case. */
  match: string;
  /** Badges sharing a group are alternatives: only the first match shows. */
  group?: string;
  /** Only these parts of the version are matched; otherwise all of it. */
  fields?: VersionField[];
  /** How good the badge is, among those of its group: higher is better. */
  rank?: number;
  /** Shown instead while no other version has a higher rank in its group. */
  best?: BadgeLook;
}

export interface BadgeSettings {
  links: string[];
  badges: Badge[];
}

export interface CompiledBadge {
  badge: Badge;
  test: Matcher;
  keys: string[];
}

type Loose = Record<string, unknown>;

const isObject = (value: unknown): value is Loose =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const text = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

const COLOR =
  /^(#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|transparent|rgba?\([\d\s.,%/]+\))$/i;

const color = (value: unknown) => {
  const found = text(value);
  return found && COLOR.test(found) ? found : undefined;
};

const link = (value: unknown) => {
  const found = text(value);
  return found && /^https?:\/\//i.test(found) ? found : undefined;
};

/** Drops the fields left unset, so saved badges stay small. */
function compact<T extends BadgeLook>(badge: T): T {
  return Object.fromEntries(
    Object.entries(badge).filter(([, value]) => value !== undefined)
  ) as unknown as T;
}

function ownLook(value: unknown): BadgeLook | undefined {
  if (!isObject(value)) return undefined;
  const label = text(value.label);
  return label
    ? compact({
        label,
        image: link(value.image),
        color: color(value.color),
        background: color(value.background),
        border: color(value.border),
      })
    : undefined;
}

function ownBadge(value: unknown): Badge | null {
  if (!isObject(value)) return null;
  const look = ownLook(value);
  const match = text(value.match);
  if (!look || !match) return null;
  const named = Array.isArray(value.fields) ? value.fields : [];
  const fields = named.filter(isField);
  // A badge naming only fields this app lacks would otherwise match everything.
  if (named.length && !fields.length) return null;
  const group = text(value.group);
  const rank =
    group && Number.isFinite(value.rank) ? (value.rank as number) : undefined;
  return compact({
    ...look,
    match,
    group,
    fields: fields.length ? fields : undefined,
    rank,
    best: rank === undefined ? undefined : ownLook(value.best),
  });
}

/** Fusion writes eight-digit colours alpha first. */
function fusionColor(value: unknown): string | undefined {
  const found = text(value);
  const argb = found?.match(/^#([0-9a-f]{2})([0-9a-f]{6})$/i);
  return argb ? `#${argb[2]}${argb[1]}` : color(found);
}

/** One of Fusion's filters, the format Nuvio reads too. */
function fusionBadge(value: unknown): Badge | null {
  if (!isObject(value) || value.isEnabled === false) return null;
  const label = text(value.name);
  const match = text(value.pattern);
  if (!label || !match) return null;
  const filled = text(value.tagStyle)?.toLowerCase().startsWith('filled');
  return compact({
    label,
    match,
    image: link(value.imageURL),
    color: fusionColor(value.textColor),
    background: filled ? fusionColor(value.tagColor) : undefined,
    border: fusionColor(value.borderColor),
  });
}

const all = (values: unknown[], read: (value: unknown) => Badge | null) =>
  values.map(read).filter((badge): badge is Badge => !!badge);

/**
 * Badges in this app's format or Fusion's, or the active import of Nuvio's
 * saved settings. Null when the data holds none of them.
 */
export function readBadges(data: unknown): Badge[] | null {
  if (Array.isArray(data)) {
    const found = data.flatMap((entry) => readBadges(entry) ?? []);
    return found.length ? found : null;
  }
  if (!isObject(data)) return null;
  if (Array.isArray(data.badges)) return all(data.badges, ownBadge);
  if (Array.isArray(data.filters)) return all(data.filters, fusionBadge);
  const rules = isObject(data.settings)
    ? data.settings.streamBadgeRules
    : data.streamBadgeRules;
  const imports = isObject(rules) ? rules.imports : data.imports;
  if (Array.isArray(imports)) {
    const active =
      imports.find((entry) => isObject(entry) && entry.isActive !== false) ??
      imports[0];
    return isObject(active) && Array.isArray(active.filters)
      ? all(active.filters, fusionBadge)
      : null;
  }
  const one = ownBadge(data) ?? fusionBadge(data);
  return one && [one];
}

export function readBadgeSettings(raw: string | undefined): BadgeSettings {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!isObject(parsed)) return { links: [], badges: [] };
    return {
      links: readPackLinks(parsed.links),
      badges: Array.isArray(parsed.badges) ? all(parsed.badges, ownBadge) : [],
    };
  } catch {
    return { links: [], badges: [] };
  }
}

/** Two looks with the same label or image are the same badge to a reader. */
const keysOf = ({ label, image }: BadgeLook) => [
  label.toLowerCase(),
  ...(image ? [image] : []),
];

/** A pattern this browser cannot compile is left out. */
export function compileBadges(badges: Badge[]): CompiledBadge[] {
  return badges.flatMap((badge) => {
    const regex = toRegExp(badge.match);
    return regex
      ? [
          {
            badge,
            test: textMatcher(regex, badge.fields),
            keys: keysOf(badge),
          },
        ]
      : [];
  });
}

interface Matched {
  shown: Badge[];
  /** The groups that matched, with the version's rank in each. */
  ranks: Map<string, number | undefined>;
}

function matchVersion(text: VersionText, compiled: CompiledBadge[]): Matched {
  const seen = new Set<string>();
  const ranks: Matched['ranks'] = new Map();
  const shown: Badge[] = [];
  for (const { badge, test, keys } of compiled) {
    const { group, rank } = badge;
    if (group && ranks.has(group)) continue;
    const repeated = keys.some((key) => seen.has(key));
    // A ranked badge that another stands in for still ranks the version.
    if ((repeated && rank === undefined) || !test(text)) continue;
    if (group) ranks.set(group, rank);
    if (repeated) continue;
    for (const key of keys) seen.add(key);
    shown.push(badge);
  }
  return { shown, ranks };
}

/** In list order, skipping a repeated label or image, and the first of each group. */
export function matchBadges(
  text: VersionText,
  compiled: CompiledBadge[]
): Badge[] {
  return matchVersion(text, compiled).shown;
}

/**
 * What each version of a list shows: its badges, where those with the highest
 * rank of their group take their `best` look, unless another shows it already.
 */
export function matchList(
  texts: VersionText[],
  compiled: CompiledBadge[]
): BadgeLook[][] {
  const matched = texts.map((text) => matchVersion(text, compiled));
  const top = new Map<string | undefined, number>();
  for (const { ranks } of matched) {
    for (const [group, rank] of ranks) {
      if (rank === undefined) continue;
      top.set(group, Math.max(rank, top.get(group) ?? rank));
    }
  }
  return matched.map(({ shown }) => {
    const owner = new Map<string, Badge>();
    for (const badge of shown) {
      for (const key of keysOf(badge)) owner.set(key, badge);
    }
    return shown.map((badge) => {
      const best = badge.rank === top.get(badge.group) ? badge.best : undefined;
      // A best look must not repeat what another badge of the version shows.
      if (
        !best ||
        keysOf(best).some((key) => (owner.get(key) ?? badge) !== badge)
      )
        return badge;
      for (const key of keysOf(best)) owner.set(key, badge);
      return best;
    });
  });
}
