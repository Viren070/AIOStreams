import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { Select } from '@aiostreams/ui/select';
import { Switch } from '@aiostreams/ui/switch';
import { Button } from '@aiostreams/ui/button';
import { formatBytes, formatSpeed } from '@aiostreams/ui/core/format';
import { currentHost } from '@/lib/hosts';
import { settings, useSetting, P2P_CACHES, P2P_UPLOADS } from '@/lib/settings';
import type { EngineStreams } from '@/lib/streams';
import { SettingsCard, SettingsRow } from './_components/settings-card';

function CacheRow({ streams }: { streams: EngineStreams }) {
  const [usage, setUsage] = React.useState<{ used: number } | null>(null);
  const [clearing, setClearing] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    streams
      .cache(false)
      .then((u) => live && setUsage(u))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [streams]);
  const clear = () => {
    setClearing(true);
    streams
      .cache(true)
      .then(setUsage)
      .catch(() => undefined)
      .finally(() => setClearing(false));
  };
  const used = formatBytes(usage?.used);
  return (
    <SettingsRow
      label={t`Saved on this device`}
      help={t`${used} of what was played, kept so it plays again without downloading. Clearing waits until nothing is playing.`}
    >
      <Button
        intent="gray-outline"
        className="w-full rounded-full sm:w-auto"
        loading={clearing}
        onClick={clear}
      >
        <Trans>Clear</Trans>
      </Button>
    </SettingsRow>
  );
}

export function P2pCard() {
  const streams = currentHost().streams;
  const [enabled, setEnabled] = useSetting(settings.p2p.enabled);
  const [upload, setUpload] = useSetting(settings.p2p.upload);
  const [cache, setCache] = useSetting(settings.p2p.cache);
  const [incoming, setIncoming] = useSetting(settings.p2p.incoming);
  if (!streams) return null;
  return (
    <SettingsCard name="p2p" title={t`P2P streams`} holds="device">
      <Switch
        side="right"
        label={t`Play torrent versions`}
        help={t`Lists versions that play straight from a torrent's peers. Playing one joins the torrent, so other peers can see this device's address.`}
        value={enabled}
        onValueChange={setEnabled}
      />
      {enabled && (
        <Select
          label={t`Upload while playing`}
          help={t`What other peers may download from this device each second, while a torrent is open.`}
          options={P2P_UPLOADS.map((n) => ({
            value: String(n),
            label: n < 0 ? t`No limit` : n ? formatSpeed(n) : t`Nothing`,
          }))}
          value={String(upload)}
          onValueChange={(v) => setUpload(Number(v))}
        />
      )}
      {enabled && (
        <Select
          label={t`Keep on disk`}
          help={t`How much of what was played stays saved, so going back or watching again needs no download. The oldest goes first.`}
          options={P2P_CACHES.map((n) => ({
            value: String(n),
            label: n ? formatBytes(n) : t`Nothing`,
          }))}
          value={String(cache)}
          onValueChange={(v) => setCache(Number(v))}
        />
      )}
      {enabled && cache > 0 && <CacheRow streams={streams} />}
      {enabled && (
        <Switch
          side="right"
          label={t`Accept incoming connections`}
          help={t`Lets peers connect to this device too, and asks the router to forward a port to it. The system may ask whether to allow it.`}
          value={incoming}
          onValueChange={setIncoming}
        />
      )}
    </SettingsCard>
  );
}
