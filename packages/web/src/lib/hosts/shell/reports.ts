import type { CrashReports } from '..';
import { appBridge, ask } from './bridge';

export const shellCrashReports: CrashReports = {
  read: () =>
    ask({ type: 'crash-report' }, 'crash-report', { timeoutMs: 15000 }).then(
      ({ at, summary, details, page }) =>
        at && summary
          ? { at, summary, details: details ?? summary, page }
          : null
    ),
  seen: (at) => appBridge()?.send({ type: 'crash-seen', at }),
};

export const shellDiagnostics = (server: string | null): Promise<string> =>
  ask({ type: 'diagnostics', web: __APP_COMMIT__, server }, 'diagnostics', {
    timeoutMs: 5000,
  }).then((m) => m.text);
