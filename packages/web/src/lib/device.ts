import { useMediaQuery } from '@aiostreams/ui/hooks/media-query';
import { currentHost } from '@/lib/hosts';
import { settings } from '@/lib/settings';

const TOUCH = '(pointer: coarse)';

let laidOut: boolean | undefined;

/**
 * Laid out to be read from across a room and moved through with a remote or a controller. Fixed for the page's life,
 * as the page lays itself out once.
 */
export function tvLayout(): boolean {
  if (laidOut === undefined) {
    const chosen = settings.interface.tvLayout.read();
    const host = currentHost();
    laidOut =
      !phone() &&
      (chosen === 'auto' ? !!(host.tv || host.console) : chosen === 'on');
  }
  return laidOut;
}

/** A TV's pointer counts as coarse too. */
export const touchScreen = (): boolean =>
  !currentHost().tv && matchMedia(TOUCH).matches;

export function useTouchScreen(): boolean {
  return useMediaQuery(TOUCH) && !currentHost().tv;
}

export const phone = (): boolean =>
  touchScreen() && Math.min(screen.width, screen.height) < 600;
