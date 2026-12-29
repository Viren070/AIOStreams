type Attributes = Map<string, string>;

const ATTRIBUTE = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/g;
const KEPT = ['#EXT-X-VERSION', '#EXT-X-INDEPENDENT-SEGMENTS'];

function attributesOf(list: string): Attributes {
  return new Map([...list.matchAll(ATTRIBUTE)].map((m) => [m[1], m[2]]));
}

const unquoted = (value: string | undefined) => value?.replace(/^"|"$/g, '');

const listOf = (attributes: Attributes) =>
  [...attributes].map(([name, value]) => `${name}=${value}`).join(',');

interface Variant {
  attributes: Attributes;
  uri: string;
  height: number;
  bandwidth: number;
}

export interface Trim {
  /** As `CODECS` begins them: `avc1`, `mp4a`. */
  codecs: readonly string[];
  /** Taller variants go, unless all are. */
  height: number;
  onlyBest?: boolean;
  /** Whose audio is the default. */
  language?: string;
}

/**
 * A master playlist cut to the variants a player takes, the best first, all of the best one's audio group, which players
 * keep to. Subtitles are left out. Null when no variant is left.
 */
export function trimMaster(
  master: string,
  base: string,
  { codecs, height: tallest, onlyBest = false, language }: Trim
): string | null {
  const lines = master.split(/\r?\n/);
  const absolute = (uri: string) => new URL(uri, base).href;
  const kept = lines.filter((line) =>
    KEPT.some((tag) => line.split(':')[0] === tag)
  );
  const taken: Variant[] = [];
  const audio: Attributes[] = [];
  lines.forEach((line, i) => {
    if (line.startsWith('#EXT-X-STREAM-INF:')) {
      const attributes = attributesOf(line.slice(18));
      const uri = lines[i + 1]?.trim();
      const families = unquoted(attributes.get('CODECS'))?.split(',') ?? [];
      const takes = families.every((c) =>
        codecs.includes(c.trim().split('.')[0])
      );
      if (!uri || !families.length || !takes) return;
      const height = Number(attributes.get('RESOLUTION')?.split('x')[1] ?? 0);
      const bandwidth = Number(attributes.get('BANDWIDTH') ?? 0);
      taken.push({ attributes, uri: absolute(uri), height, bandwidth });
    } else if (line.startsWith('#EXT-X-MEDIA:')) {
      const attributes = attributesOf(line.slice(13));
      if (attributes.get('TYPE') === 'AUDIO') audio.push(attributes);
    }
  });
  if (!taken.length) return null;
  const shortest = Math.min(...taken.map((v) => v.height));
  const variants = taken.filter((v) => v.height <= Math.max(tallest, shortest));
  variants.sort((a, b) => b.height - a.height || b.bandwidth - a.bandwidth);
  const group = variants[0].attributes.get('AUDIO');
  const renditions = audio.filter((a) => a.get('GROUP-ID') === group);
  const lead = Math.max(
    0,
    renditions.findIndex((a) => unquoted(a.get('LANGUAGE')) === language)
  );
  const out = ['#EXTM3U', ...kept];
  renditions.forEach((rendition, i) => {
    const uri = unquoted(rendition.get('URI'));
    if (uri) rendition.set('URI', `"${absolute(uri)}"`);
    rendition.set('DEFAULT', i === lead ? 'YES' : 'NO');
    out.push(`#EXT-X-MEDIA:${listOf(rendition)}`);
  });
  for (const { attributes, uri } of onlyBest
    ? variants.slice(0, 1)
    : variants) {
    if (attributes.get('AUDIO') !== group) continue;
    attributes.delete('SUBTITLES');
    out.push(`#EXT-X-STREAM-INF:${listOf(attributes)}`, uri);
  }
  return out.join('\n') + '\n';
}
