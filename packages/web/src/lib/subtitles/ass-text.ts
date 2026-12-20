import type { SubtitleCue } from './cues';
import type { AssEvent } from './libass';

/** Plain text's script, at the size FFmpeg gives converted text, whose plain default style the user's look replaces. */
export const ASS_TEXT_HEADER = `[Script Info]
ScriptType: v4.00+
PlayResX: 384
PlayResY: 288
ScaledBorderAndShadow: yes
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,sans-serif,16,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,1,0,2,8,8,14,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

const SWITCHES = new Set(['b', 'i', 'u', 's']);

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  nbsp: '\u00a0',
};

function colorTag(attributes: string): string | null {
  const hex = /color\s*=\s*["']?#([0-9a-f]{6}|[0-9a-f]{3})\b/i.exec(
    attributes
  )?.[1];
  if (!hex) return null;
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  return `\\c&H${full.slice(4, 6)}${full.slice(2, 4)}${full.slice(0, 2)}&`;
}

/** A line's text as ASS: its HTML tags as override tags, and what ASS would read as tags kept as text. */
function assText(text: string): string {
  // SubRip places a line with ASS's own tag.
  const placed = /^\s*\{\\an([1-9])\}/.exec(text);
  let out = placed && placed[1] !== '2' ? `{\\an${placed[1]}}` : '';
  const body = placed ? text.slice(placed[0].length) : text;
  for (const part of body.split(/(<[^>]*>)/)) {
    const tag = /^<(\/?)([a-z]+)([^>]*)>$/i.exec(part);
    if (tag) {
      const [, closing, name, attributes] = tag;
      const lower = name.toLowerCase();
      if (SWITCHES.has(lower)) out += `{\\${lower}${closing ? 0 : 1}}`;
      else if (lower === 'font' && closing) out += '{\\c}';
      else if (lower === 'font') {
        const color = colorTag(attributes);
        if (color) out += `{${color}}`;
      }
      continue;
    }
    out += part
      .replace(/&(amp|lt|gt|quot|nbsp);/g, (_, name: string) => ENTITIES[name])
      // A word joiner, so `\N` or `\h` written in the text stays text.
      .replace(/\\/g, '\\\u2060')
      .replace(/[{}]/g, (c) => `\\${c}`)
      .replace(/\r?\n/g, '\\N');
  }
  return out;
}

/** Text cues as Matroska carries ASS lines, numbered from `from` in the order given, as libass keeps a line per number. */
export function assTextEvents(cues: SubtitleCue[], from = 0): AssEvent[] {
  return cues.flatMap((cue, i) => {
    const text = assText(cue.text);
    if (!text.trim()) return [];
    return [
      {
        text: `${from + i},0,Default,,0,0,0,,${text}`,
        startMs: cue.startMs,
        endMs: cue.endMs,
      },
    ];
  });
}
