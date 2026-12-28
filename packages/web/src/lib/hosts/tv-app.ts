import { t } from '@lingui/core/macro';
import type { AppIdentity } from '.';

export const tvAppIdentity = (
  system: 'tizen' | 'webos',
  release: string,
  version: string | undefined
): AppIdentity => ({
  id: system,
  get label() {
    return system === 'tizen' ? t`Samsung TV app` : t`LG TV app`;
  },
  // eslint-disable-next-line lingui/no-unlocalized-strings -- how the server lists sign-ins
  clientName: system === 'tizen' ? 'AIOStreams Tizen' : 'AIOStreams webOS',
  version,
  release,
  system,
});
