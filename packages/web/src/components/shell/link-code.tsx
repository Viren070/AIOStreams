import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { Modal } from '@aiostreams/ui/modal';
import { QrCode } from '@/components/qr-code';
import { onUnopenedLink } from '@/lib/links';

export function LinkCode() {
  const [url, setUrl] = React.useState('');
  const [open, setOpen] = React.useState(false);
  React.useEffect(
    () =>
      onUnopenedLink((next) => {
        setUrl(next);
        setOpen(true);
      }),
    []
  );
  return (
    <Modal
      data-ui="dialog"
      data-name="link-code"
      open={open}
      onOpenChange={setOpen}
      title={t`Open this on another device`}
      contentClass="max-w-2xl"
    >
      <div className="flex items-center gap-6">
        <div className="min-w-0 flex-1 space-y-3">
          <p>
            <Trans>
              Scan the code with your phone, or open this address in a browser.
            </Trans>
          </p>
          <p className="break-all font-mono text-sm text-[--muted]">{url}</p>
        </div>
        <QrCode
          text={url}
          label={t`QR code of the address`}
          className="size-40 flex-none rounded-lg"
        />
      </div>
    </Modal>
  );
}
