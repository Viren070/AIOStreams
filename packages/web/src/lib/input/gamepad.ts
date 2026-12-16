import { appBridge, type ShellMessage } from '@/lib/hosts/shell/bridge';
import { dispatch, holdable, markGamepadInput, pressAndHold } from './dispatch';
import { scrollByAmount, sendKey } from './focus';

/** The standard mapping's buttons in order; the d-pad sends the arrow keys. */
const BUTTONS = [
  'GamepadA',
  'GamepadB',
  'GamepadX',
  'GamepadY',
  'GamepadLB',
  'GamepadRB',
  'GamepadLT',
  'GamepadRT',
  'GamepadView',
  'GamepadMenu',
  'GamepadLS',
  'GamepadRS',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
];

const STICK_ON = 0.55;
const STICK_OFF = 0.35;
const RIGHT_STICK = 0.35;
const RIGHT_SCROLL_PX_PER_SEC = 900;
const AXIS_CENTER_INIT = 0.35;
const AXIS_CENTER_RECOVER = 0.25;
const AXIS_SETTLE_MS = 150;
const REPEAT_AFTER_MS = 400;
const REPEAT_MS = 110;

type Cardinal = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

function press(input: string, repeat: boolean): void {
  markGamepadInput();
  if (input.startsWith('Arrow')) sendKey(input, { repeat });
  else dispatch(input, repeat);
}

/** Presses what goes down, repeats what stays down and lets go of the rest. */
function presses() {
  const held = new Map<
    string,
    { since: number; last: number; release?: (drop?: boolean) => void }
  >();
  return {
    update(down: ReadonlySet<string>, now: number) {
      for (const [input, state] of held)
        if (!down.has(input)) {
          held.delete(input);
          state.release?.();
        }
      for (const input of down) {
        const state = held.get(input);
        if (!state) {
          if (holdable(input) && !input.startsWith('Arrow')) {
            markGamepadInput();
            const release = pressAndHold(input, () => {
              markGamepadInput();
              dispatch(input);
            });
            held.set(input, { since: now, last: now, release });
          } else {
            held.set(input, { since: now, last: now });
            press(input, false);
          }
        } else if (
          !state.release &&
          now - state.since > REPEAT_AFTER_MS &&
          now - state.last > REPEAT_MS
        ) {
          state.last = now;
          press(input, true);
        }
      }
    },
    letGo(drop: boolean) {
      for (const state of held.values()) state.release?.(drop);
      held.clear();
    },
    /** Something held repeats, which needs a clock. */
    repeating: () => [...held.values()].some((state) => !state.release),
  };
}

// Older engines return a GamepadList, which has no array methods.
const gamepads = () =>
  Array.from(navigator.getGamepads()).filter(
    (pad): pad is Gamepad => !!pad && pad.connected
  );

/**
 * Outside the standard mapping (common on Linux/WebKitGTK evdev pads), trigger
 * axes can rest at -1 while a stick may also be held at an extreme when polling
 * starts. Axes seen near center confirm immediately; axes seen at an extreme
 * stay muted until they rest near center for `AXIS_SETTLE_MS`, so a held stick
 * recovers on release without reconnecting while a resting trigger stays muted.
 */
interface AxisCalibration {
  center: number | null;
  nearCenterSince: number | null;
}

const axisCalibration = new Map<number, Map<number, AxisCalibration>>();

function axisValue(pad: Gamepad, index: number, now: number): number {
  const raw = pad.axes[index] ?? 0;
  if (pad.mapping === 'standard') return raw;
  let perPad = axisCalibration.get(pad.index);
  if (!perPad) {
    perPad = new Map();
    axisCalibration.set(pad.index, perPad);
  }
  let cal = perPad.get(index);
  if (!cal) {
    cal =
      Math.abs(raw) <= AXIS_CENTER_INIT
        ? { center: raw, nearCenterSince: null }
        : { center: null, nearCenterSince: null };
    perPad.set(index, cal);
  }
  if (cal.center === null) {
    if (Math.abs(raw) <= AXIS_CENTER_RECOVER) {
      if (cal.nearCenterSince === null) cal.nearCenterSince = now;
      else if (now - cal.nearCenterSince >= AXIS_SETTLE_MS) cal.center = raw;
    } else {
      cal.nearCenterSince = null;
    }
    return 0;
  }
  return raw - cal.center;
}

/**
 * Dominant-axis cardinal lock with hysteresis so tilting a stick slightly
 * diagonally never fires both vertical and horizontal arrows at once.
 */
function stickDirection(
  x: number,
  y: number,
  previous: Cardinal | null
): Cardinal | null {
  const mag = Math.hypot(x, y);
  const threshold = previous ? STICK_OFF : STICK_ON;
  if (mag < threshold) return null;
  if (Math.abs(x) >= Math.abs(y)) return x < 0 ? 'ArrowLeft' : 'ArrowRight';
  return y < 0 ? 'ArrowUp' : 'ArrowDown';
}

function readPads(
  stickState: Map<number, Cardinal | null>,
  now: number
): {
  down: Set<string>;
  scrollY: number;
} {
  const down = new Set<string>();
  let scrollY = 0;
  const activeIndices = new Set<number>();
  for (const pad of gamepads()) {
    activeIndices.add(pad.index);
    pad.buttons.forEach((button, i) => {
      if (button.pressed && BUTTONS[i]) down.add(BUTTONS[i]);
    });
    const lx = axisValue(pad, 0, now);
    const ly = axisValue(pad, 1, now);
    const dir = stickDirection(lx, ly, stickState.get(pad.index) ?? null);
    stickState.set(pad.index, dir);
    if (dir) down.add(dir);

    const rx = axisValue(pad, 2, now);
    const ry = axisValue(pad, 3, now);
    if (Math.abs(ry) >= RIGHT_STICK && Math.abs(ry) >= Math.abs(rx)) {
      const strength = (Math.abs(ry) - RIGHT_STICK) / (1 - RIGHT_STICK);
      scrollY += Math.sign(ry) * strength * strength;
    }
  }
  for (const idx of stickState.keys()) {
    if (!activeIndices.has(idx)) {
      stickState.delete(idx);
      axisCalibration.delete(idx);
    }
  }
  return { down, scrollY };
}

export function startGamepads(): () => void {
  const bridge = appBridge();
  if (bridge?.gamepadButtons)
    return hearButtons((listener) => bridge.subscribe(listener));
  // The Xbox web view turns its controller into keys itself.
  if (!navigator.getGamepads || /Xbox/.test(navigator.userAgent))
    return () => {};
  return pollGamepads();
}

/**
 * An app that reads its controllers itself sends their buttons as they change,
 * so nothing polls, as a web view may from the first gamepad listener on.
 * Sticks and d-pads come as keys.
 */
function hearButtons(
  subscribe: (listener: (message: ShellMessage) => void) => () => void
): () => void {
  const state = presses();
  const down = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tick = () => {
    clearTimeout(timer);
    if (!document.hasFocus()) {
      down.clear();
      return state.letGo(true);
    }
    state.update(down, performance.now());
    if (state.repeating()) timer = setTimeout(tick, REPEAT_MS);
  };
  const stop = subscribe((m) => {
    if (m.type !== 'gamepad') return;
    if (m.down) down.add(m.input);
    else down.delete(m.input);
    tick();
  });
  return () => {
    stop();
    clearTimeout(timer);
    state.letGo(true);
  };
}

/** Polls connected gamepads while the window has focus. */
function pollGamepads(): () => void {
  const state = presses();
  const stickState = new Map<number, Cardinal | null>();
  let frame = 0;
  let lastFrame = 0;
  const poll = (now: number) => {
    frame = requestAnimationFrame(poll);
    const dt = lastFrame ? Math.min(0.05, (now - lastFrame) / 1000) : 0;
    lastFrame = now;
    if (!document.hasFocus()) {
      stickState.clear();
      return state.letGo(true);
    }
    const { down, scrollY } = readPads(stickState, now);
    state.update(down, now);
    if (scrollY && dt > 0) {
      if (scrollByAmount(scrollY * RIGHT_SCROLL_PX_PER_SEC * dt))
        markGamepadInput();
    }
  };
  const connected = () => gamepads().length > 0;
  const start = () => {
    if (!frame && connected()) {
      lastFrame = 0;
      frame = requestAnimationFrame(poll);
    }
  };
  const stop = (e?: GamepadEvent) => {
    if (e?.gamepad) {
      axisCalibration.delete(e.gamepad.index);
      stickState.delete(e.gamepad.index);
    }
    if (connected()) return;
    cancelAnimationFrame(frame);
    frame = 0;
    lastFrame = 0;
    stickState.clear();
    state.letGo(true);
  };
  window.addEventListener('gamepadconnected', start);
  window.addEventListener('gamepaddisconnected', stop);
  window.addEventListener('focus', start);
  start();
  return () => {
    window.removeEventListener('gamepadconnected', start);
    window.removeEventListener('gamepaddisconnected', stop);
    window.removeEventListener('focus', start);
    cancelAnimationFrame(frame);
    stickState.clear();
    state.letGo(true);
  };
}
