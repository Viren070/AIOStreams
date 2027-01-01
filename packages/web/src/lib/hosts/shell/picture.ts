import type { PictureSurface, VideoClock } from '@/lib/subtitles/surface';
import type { ShellAnswer } from './bridge';

export interface AppPicture {
  surface: PictureSurface;
  positionMs(): number;
  isMoving(): boolean;
  start(positionMs: number): void;
  follow(state: ShellAnswer<'player-state'>): void;
}

/** Where the picture of an app's player is under the page, and its clock, told by the app now and then and run on between. */
export function appPicture(): AppPicture {
  let speed = 1;
  const held = { paused: true, buffering: false, seeking: false };
  let clock: VideoClock = { positionMs: 0, rate: 0 };
  let clockAt = performance.now();
  const clocks = new Set<(clock: VideoClock) => void>();
  const moves = new Set<() => void>();
  const positionMs = () =>
    clock.positionMs + (performance.now() - clockAt) * clock.rate;

  // The player letterboxes its picture in the whole window.
  const surface: PictureSurface = {
    box() {
      const { innerWidth: w, innerHeight: h } = window;
      if (!clock.width || !clock.height)
        return { x: 0, y: 0, width: w, height: h };
      const scale = Math.min(w / clock.width, h / clock.height);
      const width = clock.width * scale;
      const height = clock.height * scale;
      return {
        x: (w - width) / 2,
        y: (h - height) / 2,
        width,
        height,
        frameHeight: h,
      };
    },
    zIndex: () => 'auto',
    insert: (canvas) => document.body.prepend(canvas),
    frames(shown) {
      let frame = 0;
      const tick = () => {
        const { width, height } = clock.width ? clock : surface.box();
        shown({
          mediaTime: positionMs() / 1000,
          width: width ?? 0,
          height: height ?? 0,
        });
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(frame);
    },
    clock(changed) {
      clocks.add(changed);
      changed({ ...clock, positionMs: positionMs() });
      return () => clocks.delete(changed);
    },
    watch(moved) {
      moves.add(moved);
      window.addEventListener('resize', moved);
      return () => {
        moves.delete(moved);
        window.removeEventListener('resize', moved);
      };
    },
  };

  return {
    surface,
    positionMs,
    isMoving: () => clock.rate > 0,
    start(at) {
      clock = { positionMs: at, rate: 0 };
      clockAt = performance.now();
    },
    follow(m) {
      held.paused = m.paused ?? held.paused;
      held.buffering = m.buffering ?? held.buffering;
      held.seeking = m.seeking ?? held.seeking;
      speed = m.speed ?? speed;
      const resized =
        (m.videoWidth !== undefined && m.videoWidth !== clock.width) ||
        (m.videoHeight !== undefined && m.videoHeight !== clock.height);
      clock = {
        positionMs: m.positionMs ?? positionMs(),
        rate: held.paused || held.buffering || held.seeking ? 0 : speed,
        width: m.videoWidth ?? clock.width,
        height: m.videoHeight ?? clock.height,
        frameRate: m.frameRate ?? clock.frameRate,
      };
      clockAt = performance.now();
      clocks.forEach((changed) => changed(clock));
      if (resized) moves.forEach((moved) => moved());
    },
  };
}
