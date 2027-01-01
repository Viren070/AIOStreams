import type { SubtitleStyle } from '@/lib/settings';
import type { AssEvent, AssLayer, AssSource } from '.';
import { ASS_TEXT_HEADER } from '../ass-text';
import { loadFontFile } from '../font-file';
import { MPV_OUTLINE, MPV_SHADOW, subtitleFontFamily } from '../style';
import type {
  LayerStart,
  Overlay,
  PictureSurface,
  VideoClock,
} from '../surface';

/** Colours as libass takes them: RGB, then an alpha that counts transparency. */
interface AssStyle {
  how: 'none' | 'scale' | 'force';
  fontFamily?: string;
  color: number;
  outlineColor: number;
  backColor: number;
  outline: number;
  shadow: number;
  borderStyle: number;
  bold: boolean;
}

/** The app renderer's `libass` canvas context. */
interface NativeContext {
  setTrack(data: Uint8Array, isWhole?: boolean): void;
  addEvents(events: AssEvent[]): void;
  addFonts(fonts: Uint8Array[]): void;
  addFontFiles(paths: string[]): void;
  setVideo(width: number, height: number, frameRate: number): void;
  setDelay(ms: number): void;
  setLinePosition(percent: number): void;
  setFontScale(scale: number): void;
  setStyle(style: AssStyle): void;
  setClock(positionMs: number, rate: number): void;
  close(): void;
}

const DEFAULT_FRAME_RATE = 24000 / 1001;

export const nativeContext = (canvas: HTMLCanvasElement) =>
  canvas.getContext('libass') as unknown as NativeContext | null;

let native: boolean | undefined;
export const hasNativeLibass = () =>
  (native ??= !!nativeContext(document.createElement('canvas')));

const assColor = (hex: string, opacity = 100) =>
  ((parseInt(hex.slice(1), 16) << 8) |
    (255 - Math.round((opacity / 100) * 255))) >>>
  0;

/** The user's look, which plain text always takes and a script's own styles take with `overrideStyled`. */
function assStyle(style: SubtitleStyle, isText: boolean): AssStyle {
  const box = style.backgroundOpacity > 0;
  return {
    how: isText || style.overrideStyled ? 'force' : 'scale',
    fontFamily: subtitleFontFamily(style),
    color: assColor(style.textColor),
    outlineColor: assColor(style.outlineColor),
    // Outside a box, libass draws the shadow in the back colour.
    backColor: box
      ? assColor(style.backgroundColor, style.backgroundOpacity)
      : assColor(style.outlineColor),
    outline: MPV_OUTLINE[style.outline],
    shadow: style.shadow ? MPV_SHADOW : 0,
    // mpv's numbers for an outline and shadow, and for a box.
    borderStyle: box ? 4 : 1,
    bold: style.bold,
  };
}

/** Drawn by the app, which moves the lines on with the video's clock between the times it's told it. */
export function nativeLayer(
  context: NativeContext,
  { canvas, place, box, unwatch }: Overlay,
  surface: PictureSurface,
  source: AssSource,
  start: LayerStart,
  onFail: (error: unknown) => void
): AssLayer & { resize(): void } {
  const isText = 'text' in source;
  let destroyed = false;
  let scale = start.scale;
  let style: SubtitleStyle | undefined;
  // libass sizes text by the picture's height, which leaves a wide film's smaller than a 16:9 video's.
  const showScale = () => {
    const { width, height } = box();
    const fill = height ? Math.max(1, (width * 9) / 16 / height) : 1;
    context.setFontScale(
      isText || style?.overrideStyled ? scale * fill : scale
    );
  };
  const resize = () => {
    const { width, height } = box();
    canvas.width = Math.max(1, Math.round(width * devicePixelRatio));
    canvas.height = Math.max(1, Math.round(height * devicePixelRatio));
    showScale();
  };
  resize();
  context.setDelay(start.delayMs);
  context.setLinePosition(start.height);
  const showStyle = () => {
    if (destroyed || !style) return;
    context.setStyle(assStyle(style, isText));
    showScale();
  };
  const setStyle = (next: SubtitleStyle) => {
    style = next;
    showStyle();
    // The font is looked up as the style is set, so one that loads later needs it set again.
    if (next.font === 'file') void loadFontFile().then(showStyle);
  };
  if (start.style) setStyle(start.style);
  if ('url' in source)
    void fetch(source.url)
      .then((res) =>
        res.ok
          ? res.arrayBuffer()
          : Promise.reject(new Error(`HTTP ${res.status}`))
      )
      .then((script) => {
        if (!destroyed) context.setTrack(new Uint8Array(script), true);
      })
      .catch((error: unknown) => {
        if (!destroyed) onFail(error);
      });
  else
    context.setTrack(
      new TextEncoder().encode(isText ? ASS_TEXT_HEADER : source.header)
    );

  let video: VideoClock | null = null;
  const follow = (clock: VideoClock) => {
    const { width, height, frameRate } = clock;
    const resized =
      width !== video?.width ||
      height !== video?.height ||
      frameRate !== video?.frameRate;
    if (width && height && resized)
      context.setVideo(width, height, frameRate ?? DEFAULT_FRAME_RATE);
    video = clock;
    context.setClock(clock.positionMs, clock.rate);
  };
  let shownMs = -1;
  const stopClock = surface.clock
    ? surface.clock(follow)
    : surface.frames(({ mediaTime, width, height }) => {
        const positionMs = mediaTime * 1000;
        follow({
          positionMs,
          rate: positionMs === shownMs ? 0 : 1,
          width,
          height,
        });
        shownMs = positionMs;
      });

  return {
    addEvents: (events) => context.addEvents(events),
    addFonts(fonts) {
      if (fonts.length) context.addFonts(fonts);
    },
    addFontFiles: (paths) => context.addFontFiles(paths),
    setDelay: (ms) => context.setDelay(ms),
    setHeight: (percent) => context.setLinePosition(percent),
    setScale(next) {
      scale = next;
      showScale();
    },
    setStyle,
    place() {
      place();
      resize();
    },
    resize,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopClock();
      unwatch();
      context.close();
      canvas.remove();
    },
  };
}
