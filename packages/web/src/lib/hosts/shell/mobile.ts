import { t } from '@lingui/core/macro';
import type { Host } from '..';
import { backGesture, backPressed } from './back-slide';
import { appBridge, ask } from './bridge';

let fullscreen = false;

export function followPhoneApp(backSwipes: boolean): () => void {
  return (
    appBridge()?.subscribe((m) => {
      if (m.type === 'fullscreen') fullscreen = m.value;
      else if (m.type === 'back') backPressed();
      else if (m.type === 'back-gesture' && backSwipes) backGesture(m);
    }) ?? (() => {})
  );
}

/** A panel takes this long to move clear of the keyboard. */
const PANEL_MOVES_MS = 350;

/** The keyboard opening over a field that already had focus doesn't bring it into view. */
export function keepFieldInView(): () => void {
  let moved: ReturnType<typeof setTimeout>;
  const show = () => {
    const field = document.activeElement;
    if (
      field instanceof HTMLInputElement ||
      field instanceof HTMLTextAreaElement
    )
      field.scrollIntoView({ block: 'nearest' });
  };
  const size = () => ({
    width: innerWidth,
    height: window.visualViewport?.height ?? innerHeight,
  });
  let last = size();
  const resized = () => {
    const was = last;
    last = size();
    // Both events tell of one change.
    if (last.width === was.width && last.height === was.height) return;
    clearTimeout(moved);
    // Folding or turning leaves the page where it was read, far from a field that kept its focus.
    if (last.width !== was.width || last.height > was.height) return;
    show();
    moved = setTimeout(show, PANEL_MOVES_MS);
  };
  window.addEventListener('resize', resized);
  window.visualViewport?.addEventListener('resize', resized);
  return () => {
    clearTimeout(moved);
    window.removeEventListener('resize', resized);
    window.visualViewport?.removeEventListener('resize', resized);
  };
}

export const appFullscreen: NonNullable<Host['fullscreen']> = {
  active: () => fullscreen,
  set: (on) => appBridge()?.send({ type: 'fullscreen', value: on }),
};

export const appLevels: NonNullable<Host['levels']> = {
  read: () => ask({ type: 'levels' }, 'levels'),
  set: (level, value) => appBridge()?.send({ type: 'set-level', level, value }),
  release: () =>
    appBridge()?.send({ type: 'set-level', level: 'brightness', value: null }),
};

export const appSaveFile: NonNullable<Host['saveFile']> = (name, type, text) =>
  appBridge()?.send({ type: 'save-file', name, mime: type, text });

const voiceErrors = () => ({
  'no-speech': t`Nothing was heard`,
  failed: t`Voice search failed`,
});

export const appListen: NonNullable<Host['listen']> = ({ hearing, signal }) =>
  new Promise((resolve, reject) => {
    const bridge = appBridge();
    let level = 0;
    const cancel = () => bridge?.send({ type: 'voice-cancel' });
    const stop = bridge?.subscribe((m) => {
      if (m.type === 'voice-hearing') {
        level = m.level ?? level;
        hearing({ level, text: m.text });
        return;
      }
      if (m.type !== 'voice-result') return;
      stop?.();
      signal.removeEventListener('abort', cancel);
      if (m.error) reject(new Error(voiceErrors()[m.error]));
      else resolve(m.text);
    });
    signal.addEventListener('abort', cancel, { once: true });
    bridge?.send({ type: 'voice-search' });
  });
