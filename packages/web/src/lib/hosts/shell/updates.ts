import { t } from '@lingui/core/macro';
import type { UpdateChannelSetting } from '@/lib/settings';
import type { AppUpdates, UpdateState } from '..';
import { appBridge, bridgeStore } from './bridge';

const status = bridgeStore('update-state');

function check(channel: UpdateChannelSetting): void {
  appBridge()?.send({
    type: 'update-check',
    channel: channel === 'installed' ? null : channel,
  });
}

export const shellUpdates = (installs: boolean): AppUpdates => ({
  installs,
  check,
  apply: () => appBridge()?.send({ type: 'update-apply' }),
  useStatus: status.use,
});

export const applyLabel = ({ installs }: AppUpdates) =>
  installs ? t`Install` : t`Restart now`;

export function updateStatus(
  update: UpdateState | null,
  { installs }: AppUpdates
): string {
  switch (update?.state) {
    case undefined:
      return t`Not checked yet.`;
    case 'off':
      return t`This copy does not update itself.`;
    case 'checking':
      return t`Checking…`;
    case 'downloading': {
      const version = update.version ?? '';
      return t`Downloading version ${version}…`;
    }
    case 'ready': {
      const version = update.version ?? '';
      return installs
        ? t`Version ${version} is ready to install.`
        : t`Version ${version} installs on the next start.`;
    }
    case 'current':
      return t`Up to date.`;
    case 'error': {
      const error = update.error ?? '';
      return t`Could not check: ${error}`;
    }
  }
}
