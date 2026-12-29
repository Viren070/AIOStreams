import {
  overlayCanvas,
  type LayerStart,
  type PictureSurface,
  type SubtitleLayer,
} from '../surface';
import { canRunJassub, jassubLayer } from './jassub';
import { hasNativeLibass, nativeContext, nativeLayer } from './native';

export { PRUNE_AFTER_MS } from './jassub';
export { hasNativeLibass } from './native';

/** A Matroska block's fields and its time in the file. */
export interface AssEvent {
  text: string;
  startMs: number;
  endMs: number;
}

/** A whole script, a track's header whose events come as `addEvents`, or plain text's lines as ASS. */
export type AssSource = { url: string } | { header: string } | { text: true };

export interface AssLayer extends SubtitleLayer {
  /** Events libass already has are skipped. */
  addEvents(events: AssEvent[]): void;
  addFonts(fonts: Uint8Array[]): void;
  /** Font files the app wrote, by their paths, which only its own libass reads. */
  addFontFiles?(paths: string[]): void;
}

export const canDrawAss = () => hasNativeLibass() || canRunJassub();

/** With the app's own libass where it has one. */
export function assLayer(
  surface: PictureSurface,
  source: AssSource,
  start: LayerStart,
  onFail: (error: unknown) => void
): AssLayer {
  let moved = () => {};
  const overlay = overlayCanvas(surface, () => moved());
  const context = nativeContext(overlay.canvas);
  if (!context) return jassubLayer(overlay, surface, source, start, onFail);
  const layer = nativeLayer(context, overlay, surface, source, start, onFail);
  moved = layer.resize;
  return layer;
}
