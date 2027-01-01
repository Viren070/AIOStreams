import { createLive } from '@/lib/live-value';
import type { SubtitleStyle } from '@/lib/settings';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** `mediaTime` is in seconds. */
export interface ShownFrame {
  mediaTime: number;
  width: number;
  height: number;
}

/** Where the video is and how fast it moves, 0 while it doesn't; its size and frame rate once known. */
export interface VideoClock {
  positionMs: number;
  rate: number;
  width?: number;
  height?: number;
  frameRate?: number;
}

export interface PictureSurface {
  /** In the page's pixels. */
  box(): Box;
  zIndex(): string;
  /** Over the picture and under the controls. */
  insert(element: HTMLElement): void;
  frames(shown: (frame: ShownFrame) => void): () => void;
  /** Each time the video's clock changes, for drawing that moves on by itself between them. */
  clock?(changed: (clock: VideoClock) => void): () => void;
  /** A new frame size isn't a move; layers check that per frame. */
  watch(moved: () => void): () => void;
}

export interface SubtitleLayer {
  /** Shows the lines this much later. */
  setDelay(ms: number): void;
  /** Percent of the height from the bottom where lines the file leaves unplaced sit. */
  setHeight(percent: number): void;
  setScale(scale: number): void;
  /** The user's look, where the layer's drawing takes one. */
  setStyle?(style: SubtitleStyle): void;
  /** After a move the surface doesn't watch. */
  place(): void;
  destroy(): void;
}

export interface LayerStart {
  delayMs: number;
  height: number;
  scale: number;
  style?: SubtitleStyle;
}

export function pictureBox(video: HTMLVideoElement, w: number, h: number): Box {
  const r = video.getBoundingClientRect();
  const box = { x: r.left, y: r.top, width: r.width, height: r.height };
  const fit = getComputedStyle(video).objectFit;
  if (!w || !h || fit === 'fill') return box;
  const scale = (fit === 'cover' ? Math.max : Math.min)(
    r.width / w,
    r.height / h
  );
  return {
    x: r.left + (r.width - w * scale) / 2,
    y: r.top + (r.height - h * scale) / 2,
    width: w * scale,
    height: h * scale,
  };
}

export function videoSurface(video: HTMLVideoElement): PictureSurface {
  return {
    box: () => pictureBox(video, video.videoWidth, video.videoHeight),
    zIndex: () => getComputedStyle(video).zIndex,
    insert: (canvas) => video.after(canvas),
    frames(shown) {
      let callback = 0;
      let animation = 0;
      let lastFrameAt = performance.now();
      let lastTime = -1;
      let lastWidth = 0;
      let lastHeight = 0;
      const emit = (frame: ShownFrame) => {
        if (
          frame.mediaTime === lastTime &&
          frame.width === lastWidth &&
          frame.height === lastHeight
        )
          return;
        lastTime = frame.mediaTime;
        lastWidth = frame.width;
        lastHeight = frame.height;
        shown(frame);
      };
      const onFrame: VideoFrameRequestCallback = (now, frame) => {
        lastFrameAt = now;
        callback = video.requestVideoFrameCallback(onFrame);
        emit(frame);
      };
      // Some webOS hardware video surfaces advance without delivering frame callbacks.
      // Sample the media clock until those callbacks arrive or recover.
      const checkClock = (now: number) => {
        animation = requestAnimationFrame(checkClock);
        if (now - lastFrameAt < 100 || video.readyState < 2 || video.seeking)
          return;
        emit({
          mediaTime: video.currentTime,
          width: video.videoWidth,
          height: video.videoHeight,
        });
      };
      if (typeof video.requestVideoFrameCallback === 'function')
        callback = video.requestVideoFrameCallback(onFrame);
      animation = requestAnimationFrame(checkClock);
      return () => {
        if (callback) video.cancelVideoFrameCallback(callback);
        cancelAnimationFrame(animation);
      };
    },
    watch(moved) {
      const resize = new ResizeObserver(moved);
      resize.observe(video);
      video.addEventListener('resize', moved);
      return () => {
        resize.disconnect();
        video.removeEventListener('resize', moved);
      };
    },
  };
}

/** The part of the window an app's picture keeps to, where it leaves the rest to the page. */
export const pictureArea = createLive<Box | null>(null);

/** An app's surface fits its picture to the whole window, which `pictureArea` can be less than. */
function withinArea(box: Box): Box {
  const area = pictureArea.get();
  if (!area || !box.width || !box.height) return box;
  // A picture of a size not known yet.
  if (box.width === innerWidth && box.height === innerHeight) return area;
  const scale = Math.min(area.width / box.width, area.height / box.height);
  const width = box.width * scale;
  const height = box.height * scale;
  return {
    x: area.x + (area.width - width) / 2,
    y: area.y + (area.height - height) / 2,
    width,
    height,
  };
}

export type Overlay = ReturnType<typeof overlayCanvas>;

export function overlayCanvas(surface: PictureSurface, moved?: () => void) {
  const canvas = document.createElement('canvas');
  return { canvas, ...overlay(surface, canvas, moved) };
}

/** Keeps `element` over the picture. `box` is where it was last placed; `moved` hears each move but the first. */
export function overlay(
  surface: PictureSurface,
  element: HTMLElement,
  moved?: () => void
) {
  element.dataset.ui = 'subtitles';
  Object.assign(element.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    pointerEvents: 'none',
  });
  surface.insert(element);
  let placed = '';
  let box = withinArea(surface.box());
  let shift = { x: 0, y: 0 };
  const place = () => {
    box = withinArea(surface.box());
    // A transformed ancestor, as the mini player's frame is, holds a fixed element instead of the window.
    const held = element.getBoundingClientRect();
    const x = box.x - (held.left - shift.x);
    const y = box.y - (held.top - shift.y);
    const { width, height } = box;
    const key = `${x},${y},${width},${height}`;
    if (key === placed) return;
    placed = key;
    shift = { x, y };
    Object.assign(element.style, {
      transform: `translate(${x}px, ${y}px)`,
      width: `${width}px`,
      height: `${height}px`,
      zIndex: surface.zIndex(),
    });
    if (ready) moved?.();
  };
  let ready = false;
  place();
  ready = true;
  const stops = [surface.watch(place), pictureArea.subscribe(place)];
  return {
    place,
    box: () => box,
    unwatch: () => stops.forEach((stop) => stop()),
  };
}
