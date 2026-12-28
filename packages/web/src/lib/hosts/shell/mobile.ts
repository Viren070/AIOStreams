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
