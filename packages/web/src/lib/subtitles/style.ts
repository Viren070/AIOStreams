import { t } from '@lingui/core/macro';
import {
  settings,
  SUBTITLE_POSITION_MAX,
  SUBTITLE_POSITION_MIN,
  SUBTITLE_SIZES,
  type SubtitleFont,
  type SubtitleOutline,
  type SubtitleSize,
  type SubtitleStyle,
} from '@/lib/settings';
import { fontFileFamily } from './font-file';

const SCALE: Record<SubtitleSize, number> = {
  tiny: 0.65,
  small: 0.8,
  normal: 1,
  large: 1.25,
  huge: 1.5,
};

export const subtitleSizeLabel = (size: SubtitleSize) =>
  ({
    tiny: t`Tiny`,
    small: t`Small`,
    normal: t`Normal`,
    large: t`Large`,
    huge: t`Huge`,
  })[size];

/** One size up or down; null at either end. */
export function stepSubtitleSize(sign: number): SubtitleSize | null {
  const at = SUBTITLE_SIZES.indexOf(settings.subtitle.size.read());
  const next = SUBTITLE_SIZES[at + sign];
  if (!next) return null;
  settings.subtitle.size.write(next);
  return next;
}

/** A percent higher or lower; null at either end. */
export function stepSubtitleHeight(sign: number): number | null {
  const height = settings.subtitle.position.read();
  const next = Math.min(
    SUBTITLE_POSITION_MAX,
    Math.max(SUBTITLE_POSITION_MIN, height + sign)
  );
  if (next === height) return null;
  settings.subtitle.position.write(next);
  return next;
}

const OUTLINE_PX: Record<SubtitleOutline, number> = {
  none: 0,
  thin: 1,
  normal: 2,
  thick: 3,
};

/** mpv's outline sizes, in its own scaled units. */
export const MPV_OUTLINE: Record<SubtitleOutline, number> = {
  none: 0,
  thin: 1,
  normal: 1.65,
  thick: 3,
};

/** A font file only on a device that keeps one. */
export const shownFont = (style: SubtitleStyle): SubtitleFont =>
  style.font === 'file' && !style.fontFile ? 'default' : style.font;

/** What Windows and Apple call each, then Android. */
/* eslint-disable lingui/no-unlocalized-strings -- CSS font families */
const FONT_FAMILIES: Record<
  Exclude<SubtitleFont, 'default' | 'file'>,
  string
> = {
  'sans-serif': 'sans-serif',
  serif: 'serif',
  monospace: 'Consolas, Menlo, monospace',
  'serif-monospace': '"Courier New", "Cutive Mono", serif-monospace, monospace',
  casual: '"Comic Sans MS", "Chalkboard SE", "Coming Soon", casual, sans-serif',
  cursive: '"Segoe Script", "Snell Roundhand", "Dancing Script", cursive',
};
/* eslint-enable lingui/no-unlocalized-strings */

export function subtitleFontFamily(style: SubtitleStyle): string | undefined {
  const font = shownFont(style);
  if (font === 'default') return undefined;
  return font === 'file' ? fontFileFamily() : FONT_FAMILIES[font];
}

/** mpv's shadow offset, in the same units, from the outline's edge. */
export const MPV_SHADOW = 3;

export const subtitleScale = (style?: SubtitleStyle) =>
  style ? SCALE[style.size] : 1;

/** How long subtitles take to slide above the controls, or back. */
export const SUBTITLE_LIFT_MS = 300;

/** The slide's 1 - (1 - t)³ for CSS. */
export const SUBTITLE_LIFT_EASE = 'cubic-bezier(0.33, 1, 0.68, 1)';

/** How high subtitles sit, in percent: the chosen height, or above what covers the bottom. */
export function subtitleHeight(style?: SubtitleStyle, lift = 0): number {
  const height = style?.position ?? 0;
  return lift ? Math.max(height, lift * 100) : height;
}

/** Percent from the top where an unplaced subtitle's bottom sits, as mpv places it. */
export const subtitleLine = (
  style?: SubtitleStyle,
  height = subtitleHeight(style)
) => 97 - height;

/* eslint-disable lingui/no-unlocalized-strings -- CSS values */
function rgba(hex: string, opacity: number, brightness = 100): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [16, 8, 0].map((shift) =>
    Math.round((((n >> shift) & 255) * brightness) / 100)
  );
  return `rgba(${r}, ${g}, ${b}, ${opacity / 100})`;
}

/** `brightness` is a percent. */
export function subtitleCss(
  style: SubtitleStyle,
  brightness = 100
): {
  color: string;
  backgroundColor: string;
  textShadow: string;
  fontSize: string;
  fontWeight: number;
  fontFamily?: string;
} {
  const px = OUTLINE_PX[style.outline];
  const c = rgba(style.outlineColor, 100, brightness);
  const shadows = px
    ? [
        `${-px}px ${-px}px 0 ${c}`,
        `${px}px ${-px}px 0 ${c}`,
        `${-px}px ${px}px 0 ${c}`,
        `${px}px ${px}px 0 ${c}`,
      ]
    : [];
  // A text shadow starts from the letters, so it clears the outline as mpv's does.
  const offset = `calc(${px}px + 0.08em)`;
  if (style.shadow) shadows.push(`${offset} ${offset} 0 ${c}`);
  return {
    color: rgba(style.textColor, 100, brightness),
    backgroundColor: rgba(
      style.backgroundColor,
      style.backgroundOpacity,
      brightness
    ),
    textShadow: shadows.join(', ') || 'none',
    fontSize: `${SCALE[style.size] * 100}%`,
    fontWeight: style.bold ? 700 : 500,
    fontFamily: subtitleFontFamily(style),
  };
}
/* eslint-enable lingui/no-unlocalized-strings */

/** mpv writes colours with the alpha first: `#AARRGGBB`. */
export function mpvColor(hex: string, opacity = 100): string {
  const alpha = Math.round((opacity / 100) * 255)
    .toString(16)
    .padStart(2, '0');
  return `#${alpha}${hex.slice(1)}`.toUpperCase();
}
