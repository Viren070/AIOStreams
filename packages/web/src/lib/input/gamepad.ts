import { currentHost, type Host } from '@/lib/hosts';
import { dispatch, holdable, pressAndHold } from './dispatch';
import { sendKey } from './focus';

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
/** How much larger the other axis must be to take over from a held one; near the diagonal they would swap every poll. */
const AXIS_SWITCH = 1.5;
const REPEAT_AFTER_MS = 400;
const REPEAT_MS = 110;

function press(input: string, repeat: boolean): void {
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
          const release =
            !input.startsWith('Arrow') && holdable(input)
              ? pressAndHold(input, () => dispatch(input))
              : undefined;
          held.set(input, { since: now, last: now, release });
          if (!release) press(input, false);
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

// Older engines return a GamepadList, which has no array methods. Outside the
// standard mapping an axis can rest at -1.
const gamepads = () =>
  Array.from(navigator.getGamepads()).filter(
    (pad): pad is Gamepad => pad?.mapping === 'standard'
  );

type Arrow = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

/** The larger axis alone, as both would move a slanted push twice; held until the stick is nearly back. */
function stickArrow(x: number, y: number, held?: Arrow): Arrow | undefined {
  if (Math.hypot(x, y) < (held ? STICK_OFF : STICK_ON)) return undefined;
  const bias = held ? AXIS_SWITCH : 1;
  const across =
    held === 'ArrowUp' || held === 'ArrowDown'
      ? Math.abs(x) > Math.abs(y) * bias
      : Math.abs(x) * bias >= Math.abs(y);
  if (across) return x < 0 ? 'ArrowLeft' : 'ArrowRight';
  return y < 0 ? 'ArrowUp' : 'ArrowDown';
}

function pressed(sticks: Map<number, Arrow>): Set<string> {
  const down = new Set<string>();
  for (const pad of gamepads()) {
    pad.buttons.forEach((button, i) => {
      if (button.pressed && BUTTONS[i]) down.add(BUTTONS[i]);
    });
    const [x = 0, y = 0] = pad.axes;
    const arrow = stickArrow(x, y, sticks.get(pad.index));
    if (arrow) {
      sticks.set(pad.index, arrow);
      down.add(arrow);
    } else sticks.delete(pad.index);
  }
  return down;
}

export function startGamepads(): () => void {
  const { gamepad } = currentHost();
  if (gamepad) return hearButtons(gamepad.listen);
  if (!navigator.getGamepads || currentHost().console) return () => {};
  return pollGamepads();
}

/**
 * An app that reads its controllers itself sends their buttons as they change,
 * so nothing polls, as a web view may from the first gamepad listener on.
 * Sticks and d-pads come as keys.
 */
function hearButtons(
  listen: NonNullable<Host['gamepad']>['listen']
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
  const stop = listen((input, pressed) => {
    if (pressed) down.add(input);
    else down.delete(input);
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
  const sticks = new Map<number, Arrow>();
  let frame = 0;
  const poll = (now: number) => {
    frame = requestAnimationFrame(poll);
    if (!document.hasFocus()) {
      sticks.clear();
      return state.letGo(true);
    }
    state.update(pressed(sticks), now);
  };
  const connected = () => gamepads().length > 0;
  const start = () => {
    if (!frame && connected()) frame = requestAnimationFrame(poll);
  };
  const stop = () => {
    if (connected()) return;
    cancelAnimationFrame(frame);
    frame = 0;
    sticks.clear();
    state.letGo(true);
  };
  window.addEventListener('gamepadconnected', start);
  window.addEventListener('gamepaddisconnected', stop);
  start();
  return () => {
    window.removeEventListener('gamepadconnected', start);
    window.removeEventListener('gamepaddisconnected', stop);
    cancelAnimationFrame(frame);
    state.letGo(true);
  };
}
