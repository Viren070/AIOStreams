import {
  overlay,
  type LayerStart,
  type PictureSurface,
  type SubtitleLayer,
} from './surface';

/** A subtitle that is a picture, placed in shares of the canvas it was made for. */
export interface SubtitlePicture {
  /** One added again takes the last one's place. */
  id: number;
  startMs: number;
  endMs: number;
  x: number;
  y: number;
  width: number;
  height: number;
  canvasWidth: number;
  canvasHeight: number;
  src: string;
}

export interface PictureLayer extends SubtitleLayer {
  addPictures(pictures: SubtitlePicture[]): void;
}

const PRUNE_AFTER_MS = 60_000;

export function pictureLayer(
  surface: PictureSurface,
  start: LayerStart
): PictureLayer {
  const root = document.createElement('div');
  const kept = new Map<
    number,
    { picture: SubtitlePicture; image: HTMLImageElement }
  >();
  let { delayMs, height: lift, scale } = start;

  const layOut = () => {
    const { width, height } = box();
    for (const { picture: p, image } of kept.values()) {
      // The canvas is as wide as the video, and a cropped video has lost its top and bottom.
      const tall = p.canvasWidth
        ? (width * p.canvasHeight) / p.canvasWidth
        : height;
      const w = p.width * width * Math.min(1, scale);
      const h = p.height * tall * Math.min(1, scale);
      const centreY = (p.y + p.height / 2) * tall + (height - tall) / 2;
      const raise = centreY > height / 2 ? (lift / 100) * height : 0;
      Object.assign(image.style, {
        left: `${(p.x + p.width / 2) * width - w / 2}px`,
        top: `${Math.min(centreY - h / 2, height - h) - raise}px`,
        width: `${w}px`,
        height: `${h}px`,
      });
    }
  };
  const { place, box, unwatch } = overlay(surface, root, layOut);

  const drop = (id: number) => {
    kept.get(id)?.image.remove();
    kept.delete(id);
  };

  const stopFrames = surface.frames(({ mediaTime }) => {
    const ms = mediaTime * 1000 - delayMs;
    for (const [id, { picture, image }] of kept) {
      const shown = picture.startMs <= ms && ms < picture.endMs;
      image.style.visibility = shown ? 'visible' : 'hidden';
      if (picture.endMs < ms - PRUNE_AFTER_MS) drop(id);
    }
  });

  return {
    addPictures(pictures) {
      for (const picture of pictures) {
        const had = kept.get(picture.id);
        const image = had?.image ?? new Image();
        kept.set(picture.id, { picture, image });
        if (had) continue;
        Object.assign(image.style, {
          position: 'absolute',
          maxWidth: 'none',
          visibility: 'hidden',
        });
        image.src = picture.src;
        root.append(image);
      }
      layOut();
    },
    setDelay(ms) {
      delayMs = ms;
    },
    setHeight(percent) {
      lift = percent;
      layOut();
    },
    setScale(next) {
      scale = next;
      layOut();
    },
    place,
    destroy() {
      stopFrames();
      unwatch();
      root.remove();
    },
  };
}
