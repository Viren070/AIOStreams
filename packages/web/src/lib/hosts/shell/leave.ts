import { t } from '@lingui/core/macro';
import { toast } from '@/lib/toast';
import { appBridge } from './bridge';

const LEAVE_MS = 2000;
let leaveAsked = 0;

/** Back ends at Home rather than walking the history before it; a second press leaves the app. */
export function leaveOnSecondBack(): boolean {
  if ((location.hash.slice(1).split('?')[0] || '/') !== '/') return false;
  if (Date.now() - leaveAsked < LEAVE_MS) {
    leaveAsked = 0;
    appBridge()?.send({ type: 'exit' });
  } else {
    leaveAsked = Date.now();
    toast(t`Press Back again to leave`, { duration: LEAVE_MS });
  }
  return true;
}
