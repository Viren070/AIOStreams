import { appBridge, appPlayer, bridgeStore } from './bridge';

const pip = bridgeStore('pip');

/**
 * The app shrunk to its video: the desktop app's window, or Android's
 * picture-in-picture. Kept here rather than in the player, whose page the
 * next title replaces while it lasts.
 */
export const useAppPip = (): boolean => !!pip.use()?.value;

/** The app's own small window takes its size back; the system's leaves on its own. */
export function leaveAppPip(): void {
  if (pip.get()?.value && appPlayer().features.includes('pipControls'))
    appBridge()?.send({ type: 'pip', value: false });
}
