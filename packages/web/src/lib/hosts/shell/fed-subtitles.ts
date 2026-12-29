import type { EngineFactory } from '@/lib/playback/engine';
import { assHeader } from '@/lib/subtitles/ass-script';
import { assTextEvents } from '@/lib/subtitles/ass-text';
import { assLayer, type AssLayer } from '@/lib/subtitles/libass';
import { pictureLayer, type PictureLayer } from '@/lib/subtitles/picture-layer';
import { subtitleHeight, subtitleScale } from '@/lib/subtitles/style';
import type { LayerStart } from '@/lib/subtitles/surface';
import {
  appBridge,
  appLog,
  type ShellAnswer,
  type ShellMessage,
} from './bridge';
import { appPicture } from './picture';

type FedTrack = ShellAnswer<'player-subtitle-track'>;

/**
 * For an app's player that draws no subtitles but reads them with the video: it hands over the lines of the track it
 * has picked, and the page draws them over its picture.
 */
export const withFedSubtitles =
  (player: EngineFactory): EngineFactory =>
  (emit, opts) => {
    const shell = appBridge()!;
    const picture = appPicture();
    const start: LayerStart = {
      delayMs: 0,
      height: subtitleHeight(),
      scale: subtitleScale(),
    };
    let track: FedTrack | null = null;
    let script: AssLayer | null = null;
    let pictures: PictureLayer | null = null;
    let fonts: string[] = [];
    let numbered = 0;
    let unsubscribe = () => {};

    const layer = () => script ?? pictures;
    const clear = () => {
      layer()?.destroy();
      track = script = pictures = null;
      numbered = 0;
    };

    const draw = (next: FedTrack) => {
      clear();
      track = next;
      if (next.kind === 'pictures') {
        pictures = pictureLayer(picture.surface, start);
        return;
      }
      script = assLayer(
        picture.surface,
        next.kind === 'ass'
          ? { header: assHeader(next.header ?? '', false) }
          : { text: true },
        start,
        (error) =>
          appLog('warn', `subtitles: libass could not start: ${String(error)}`)
      );
      script.addFontFiles?.(fonts);
    };

    const onShell = (m: ShellMessage) => {
      switch (m.type) {
        case 'player-state':
          picture.follow(m);
          if (m.subtitle === null) clear();
          return;
        case 'player-subtitle-track':
          return draw(m);
        case 'player-subtitle-fonts':
          fonts.push(...m.paths);
          return script?.addFontFiles?.(m.paths);
        case 'player-subtitle-events':
          if (m.track !== track?.track) return;
          if (track.kind === 'ass') return script?.addEvents(m.events);
          script?.addEvents(assTextEvents(m.events, numbered));
          numbered += m.events.length;
          return;
        case 'player-subtitle-pictures':
          if (m.track === track?.track) pictures?.addPictures(m.pictures);
      }
    };

    const stop = () => {
      unsubscribe();
      unsubscribe = () => {};
      clear();
      fonts = [];
    };

    const inner = player(emit, opts);
    return {
      ...inner,
      load(next) {
        stop();
        start.delayMs = next.subtitleDelayMs;
        picture.start(next.startMs);
        unsubscribe = shell.subscribe(onShell);
        inner.load(next);
      },
      close() {
        stop();
        inner.close();
      },
      setSubtitleDelay(ms) {
        start.delayMs = ms;
        layer()?.setDelay(ms);
      },
      setStyle(next) {
        inner.setStyle?.(next);
        const { subtitleStyle: style, height } = next;
        Object.assign(start, { style, height, scale: subtitleScale(style) });
        layer()?.setHeight(start.height);
        layer()?.setScale(start.scale);
        if (style) layer()?.setStyle?.(style);
      },
      picksTracks: false,
    };
  };
