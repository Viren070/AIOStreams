import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { Button } from '@aiostreams/ui/button';
import { Modal } from '@aiostreams/ui/modal';
import { QrCode } from '@/components/qr-code';
import { tizenHost } from '@/lib/hosts/tizen';
import { webosHost } from '@/lib/hosts/webos';
import { useRestoreFocus } from '@/lib/input';
import { useSession } from '@/lib/jellyfin/session';
import { serverAddress } from '@/lib/jellyfin/servers';
import { storage } from '@/lib/storage';

const GUIDE = 'https://aiostreams.org/apps/smart-tv';
const SEEN = 'aiostreams-web-new-tv-app-seen';

/** The TV whose packaged web app this is, which a TV app of its own takes the place of. */
export const packagedTv = () =>
  webosHost() ? 'webos' : tizenHost() ? 'tizen' : null;

export function NewAppNotice() {
  const tv = packagedTv();
  const { client } = useSession();
  const [open, setOpen] = React.useState(() => !storage.get(SEEN));
  const restoreFocus = useRestoreFocus(open);
  const close = (seen: boolean) => {
    if (seen) storage.set(SEEN, true);
    setOpen(false);
  };
  const server = serverAddress(client.base);
  return (
    <Modal
      data-ui="dialog"
      data-name="new-app"
      open={open}
      onOpenChange={(next) => !next && close(false)}
      onCloseAutoFocus={restoreFocus}
      title={
        tv === 'webos' ? t`A new app for LG TVs` : t`A new app for Samsung TVs`
      }
      contentClass="max-w-2xl"
    >
      <div className="flex items-start gap-6">
        <div className="min-w-0 flex-1 space-y-3">
          {tv === 'webos' ? (
            <>
              <p>
                <Trans>
                  The next update replaces this app with a faster one. It keeps
                  nothing this app saved on the TV, so you'll add your server
                  and sign in again. Your profile's settings come back once you
                  do.
                </Trans>
              </p>
              <p>
                <Trans>
                  If this app doesn't update by itself, the page this code opens
                  has the new one.
                </Trans>
              </p>
            </>
          ) : (
            <>
              <p>
                <Trans>
                  A faster app takes this one's place, on TVs from 2018 on. It
                  installs beside this one, the way you installed this one: the
                  page this code opens has it.
                </Trans>
              </p>
              <p>
                <Trans>Sign in there, then you can delete this app.</Trans>
              </p>
            </>
          )}
          <p>
            <Trans>
              Your server: <span className="font-mono">{server}</span>
            </Trans>
          </p>
        </div>
        <QrCode
          text={GUIDE}
          label={t`QR code of the page with the new app`}
          className="size-40 flex-none rounded-lg"
        />
      </div>
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button
          intent="gray-outline"
          className="rounded-full"
          onClick={() => close(false)}
        >
          <Trans>Later</Trans>
        </Button>
        <Button
          intent="white"
          className="rounded-full"
          autoFocus
          onClick={() => close(true)}
        >
          <Trans>OK</Trans>
        </Button>
      </div>
    </Modal>
  );
}
