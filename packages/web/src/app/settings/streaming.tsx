import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { Button } from '@aiostreams/ui/button';
import { Modal } from '@aiostreams/ui/modal';
import { Select } from '@aiostreams/ui/select';
import { Switch } from '@/components/switch';
import { TextInput } from '@aiostreams/ui/text-input';
import { Textarea } from '@aiostreams/ui/textarea';
import { formatBytes, formatSpeed } from '@aiostreams/ui/core/format';
import { touchScreen } from '@/lib/device';
import { currentHost } from '@/lib/hosts';
import {
  settings,
  useSetting,
  NZB_USER_AGENT,
  ENGINE_CACHES,
  P2P_UPLOADS,
  VPN_KINDS,
  type VpnKind,
} from '@/lib/settings';
import type { EngineStreams, Network } from '@/lib/streams';
import { SettingsCard, SettingsRow } from './_components/settings-card';
import { SettingsAdvanced } from './_components/advanced';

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

/** Turning it on asks first, as it shows this device's address to strangers. */
function TorrentSwitch() {
  const [enabled, setEnabled] = useSetting(settings.p2p.enabled);
  const [asking, setAsking] = React.useState(false);
  return (
    <>
      <Switch
        side="right"
        label={t`Play torrent versions`}
        help={t`Lists versions that play straight from a torrent's peers.`}
        value={enabled}
        onValueChange={(on) => (on ? setAsking(true) : setEnabled(false))}
      />
      <Modal
        data-ui="dialog"
        data-name="p2p"
        open={asking}
        onOpenChange={(next) => !next && setAsking(false)}
        title={t`Play torrent versions?`}
      >
        <div className="space-y-4">
          <p className="text-sm text-[--muted]">
            <Trans>
              Playing a torrent version joins the torrent. Everyone else in it,
              including anyone watching it, can see this device's address, and
              the device uploads to them while it plays. Whether that's allowed
              depends on where you live. A VPN, under Advanced, keeps your
              address out of it.
            </Trans>
          </p>
          <div className="flex gap-3">
            <Button
              intent="gray-outline"
              className="flex-1 rounded-full"
              onClick={() => setAsking(false)}
            >
              <Trans>Cancel</Trans>
            </Button>
            <Button
              intent="white"
              className="flex-1 rounded-full"
              onClick={() => {
                setEnabled(true);
                setAsking(false);
              }}
            >
              <Trans>Turn on</Trans>
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

function UserAgentInput() {
  const [userAgent, setUserAgent] = useSetting(settings.usenet.userAgent);
  return (
    <TextInput
      label={t`NZB user agent`}
      help={t`Sent when this device downloads a release's NZB. Some indexers only answer download programs they know.`}
      value={userAgent}
      onValueChange={setUserAgent}
      onBlur={() => !userAgent.trim() && setUserAgent(NZB_USER_AGENT)}
      spellCheck={false}
    />
  );
}

/* eslint-disable lingui/no-unlocalized-strings -- wg-quick's own names */
const WIREGUARD_KEYS = [
  'PrivateKey',
  'Address',
  'DNS',
  'ListenPort',
  'Table',
  'PreUp',
  'PostUp',
  'PreDown',
  'PostDown',
  'SaveConfig',
  'FwMark',
  'PublicKey',
  'PresharedKey',
  'AllowedIPs',
  'Endpoint',
  'PersistentKeepalive',
].join('|');
/* eslint-enable lingui/no-unlocalized-strings */
const WIREGUARD_LINE = new RegExp(
  `\\s*(\\[(?:Interface|Peer)\\]|(?:${WIREGUARD_KEYS})\\s*=)`,
  'gi'
);

/** Puts back the lines a one-line keyboard drops. */
function wireguardLines(text: string): string {
  if (text.includes('\n')) return text;
  return (
    text
      .replace(WIREGUARD_LINE, '\n$1')
      // MTU can turn up inside a key; keys hold no spaces.
      .replace(/\s*(MTU\s+=)/gi, '\n$1')
      .replace(
        /(\]|\s)\s*(MTU=)/gi,
        (_, before: string, key: string) => `${before.trim()}\n${key}`
      )
      .trim()
  );
}

function WireguardModal({
  open,
  onClose,
  onSave,
}: {
  open: boolean;
  onClose(): void;
  onSave(config: string): void;
}) {
  const [text, setText] = React.useState('');
  const file = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (open) setText('');
  }, [open]);
  const imports = !currentHost().noFilePicker;
  const complete = /\[Interface\]/i.test(text) && /\[Peer\]/i.test(text);
  return (
    <Modal
      data-ui="dialog"
      data-name="wireguard"
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={t`WireGuard file`}
      description={
        imports
          ? t`Paste the .conf file your VPN service gives out, or import it. It stays on this device.`
          : t`Paste the text of the .conf file your VPN service gives out. It stays on this device.`
      }
    >
      <div className="space-y-4">
        <Textarea
          label={t`File`}
          value={text}
          onValueChange={(next) => setText(wireguardLines(next))}
          rows={8}
          spellCheck={false}
          className="font-mono text-sm"
        />
        <input
          ref={file}
          type="file"
          accept=".conf,text/plain"
          hidden
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            if (chosen)
              void chosen.text().then((read) => setText(wireguardLines(read)));
            e.target.value = '';
          }}
        />
        <div className="flex flex-wrap gap-3">
          {imports && (
            <Button
              intent="gray-outline"
              className="flex-1 rounded-full"
              onClick={() => file.current?.click()}
            >
              <Trans>Import a file</Trans>
            </Button>
          )}
          <Button
            intent="white"
            className="flex-1 rounded-full"
            disabled={!complete}
            onClick={() => {
              onSave(text.trim());
              onClose();
            }}
          >
            <Trans>Save</Trans>
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function WireguardRow() {
  const [config, setConfig] = useSetting(settings.engine.wireguard);
  const [editing, setEditing] = React.useState(false);
  const saved = !!config.trim();
  return (
    <SettingsRow
      label={t`WireGuard file`}
      help={
        saved
          ? t`Saved. Traffic leaves through the tunnel it describes.`
          : t`None yet, so traffic waits until one is added.`
      }
    >
      <div className="flex gap-2">
        {saved && (
          <Button
            intent="gray-outline"
            className="flex-1 rounded-full sm:flex-none"
            onClick={() => setConfig('')}
          >
            <Trans>Remove</Trans>
          </Button>
        )}
        <Button
          intent="gray-outline"
          className="flex-1 rounded-full sm:flex-none"
          onClick={() => setEditing(true)}
        >
          {saved ? <Trans>Replace</Trans> : <Trans>Add</Trans>}
        </Button>
      </div>
      <WireguardModal
        open={editing}
        onClose={() => setEditing(false)}
        onSave={setConfig}
      />
    </SettingsRow>
  );
}

function NetworkSelect({ find }: { find: () => Promise<Network[]> }) {
  const [network, setNetwork] = useSetting(settings.engine.network);
  const [networks, setNetworks] = React.useState<Network[] | null>(null);
  React.useEffect(() => {
    let live = true;
    find()
      .catch((): Network[] => [])
      .then((found) => live && setNetworks(found));
    return () => {
      live = false;
    };
  }, [find]);
  const options = (networks ?? []).map((n) => ({
    value: n.name,
    label: `${n.name} (${n.addresses.join(', ')})`,
  }));
  if (network && !options.some((o) => o.value === network))
    options.push({ value: network, label: t`${network} (not connected)` });
  return (
    <Select
      label={t`Network`}
      help={t`Traffic only leaves through this network adapter, such as a VPN app's. While it isn't connected, nothing leaves.`}
      options={options}
      value={network}
      onValueChange={setNetwork}
      placeholder={networks ? t`Choose a network` : t`Loading…`}
    />
  );
}

export function StreamingCard() {
  const host = currentHost();
  const streams = host.streams;
  const [p2p] = useSetting(settings.p2p.enabled);
  const [usenet, setUsenet] = useSetting(settings.usenet.enabled);
  const [upload, setUpload] = useSetting(settings.p2p.upload);
  const [cache, setCache] = useSetting(settings.engine.cache);
  const [incoming, setIncoming] = useSetting(settings.p2p.incoming);
  const [vpn, setVpn] = useSetting(settings.engine.vpn);
  if (!streams || (!streams.torrent && !streams.usenet)) return null;
  const tv = !!host.tv;
  const torrents = streams.torrent && p2p;
  const usenets = streams.usenet && usenet;
  const vpnLabels = {
    off: t`Off`,
    wireguard: t`WireGuard file`,
    network: t`One network only`,
  };
  return (
    <SettingsCard
      name="streaming"
      title={t`Streaming on this device`}
      holds="device"
    >
      {streams.torrent && <TorrentSwitch />}
      {streams.usenet && (
        <Switch
          side="right"
          label={t`Play usenet versions`}
          help={t`Lists versions this device downloads from usenet itself, from the servers your setup names. Its connections count toward each server's limit.`}
          value={usenet}
          onValueChange={setUsenet}
        />
      )}
      {(torrents || usenets) && !tv && (
        <Select
          label={t`Keep on disk`}
          help={t`How much of what was played stays saved, so going back or watching again needs no download. The oldest goes first.`}
          options={ENGINE_CACHES.map((n) => ({
            value: String(n),
            label: n ? formatBytes(n) : t`Nothing`,
          }))}
          value={String(cache)}
          onValueChange={(v) => setCache(Number(v))}
        />
      )}
      {(torrents || usenets) && !tv && cache > 0 && (
        <CacheRow streams={streams} />
      )}
      {torrents && (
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
      {(torrents || usenets) && (
        <SettingsAdvanced>
          {torrents && !touchScreen() && (
            <Switch
              side="right"
              label={t`Accept incoming connections`}
              help={t`Lets peers connect to this device too, and asks the router to forward a port to it. The system may ask whether to allow it.`}
              value={incoming}
              onValueChange={setIncoming}
            />
          )}
          {usenets && <UserAgentInput />}
          <Select
            label={t`VPN`}
            help={t`Sends this device's torrent and usenet traffic through a VPN. While the VPN isn't up, that traffic stops rather than leaving another way. Versions that play from a link go straight to the player and don't use it.`}
            options={VPN_KINDS.filter(
              (k) => k !== 'network' || streams.networks
            ).map((k) => ({ value: k, label: vpnLabels[k] }))}
            value={vpn}
            onValueChange={(v) => setVpn(v as VpnKind)}
          />
          {vpn === 'wireguard' && <WireguardRow />}
          {vpn === 'network' && streams.networks && (
            <NetworkSelect find={streams.networks} />
          )}
        </SettingsAdvanced>
      )}
    </SettingsCard>
  );
}
