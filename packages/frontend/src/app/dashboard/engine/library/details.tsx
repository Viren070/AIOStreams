import React from 'react';
import { toast } from 'sonner';
import { BiCopy, BiHide, BiShow } from 'react-icons/bi';
import { Modal } from '@aiostreams/ui/modal';
import { IconButton } from '@aiostreams/ui/button';
import { Tooltip } from '@aiostreams/ui/tooltip';
import { cn } from '@aiostreams/ui/core/styling';
import { copyToClipboard } from '@aiostreams/ui/utils/clipboard';
import {
  formatBytes,
  formatDateTime,
  formatLatency,
  formatPercent,
  formatSpeed,
} from '@aiostreams/ui/core/format';
import {
  useTorrentDetails,
  type EngineLibraryItem,
  type TorrentLibraryItem,
  type UsenetLibraryItem,
} from './queries';
import { ORIGIN_LABEL, STATE_LABEL, plural, swarmState } from './item-state';

function copy(text: string, label: string) {
  void copyToClipboard(text, {
    onSuccess: () => toast.success(`${label} copied`),
    onError: () => toast.error('Copy failed'),
  });
}

function CopyButton({ text, label }: { text: string; label: string }) {
  return (
    <IconButton
      size="xs"
      intent="gray-subtle"
      icon={<BiCopy />}
      aria-label={`Copy ${label}`}
      className="shrink-0 ml-auto"
      onClick={() => copy(text, label)}
    />
  );
}

/** One label and value; nothing when there is no value. */
function Row({
  label,
  value,
  copyText,
  children,
}: {
  label: string;
  value?: React.ReactNode;
  copyText?: string;
  children?: React.ReactNode;
}) {
  if (value == null && !children) return null;
  return (
    <div className="flex items-start gap-3 py-1.5 border-b border-white/[0.04] last:border-0">
      <span className="w-28 shrink-0 text-xs font-medium text-[--muted] pt-0.5">
        {label}
      </span>
      <div className="min-w-0 flex-1 text-sm flex items-center gap-2">
        {children ?? <span className="break-all">{value}</span>}
        {copyText && <CopyButton text={copyText} label={label} />}
      </div>
    </div>
  );
}

/** Masked until shown, and copyable. */
function SecretRow({ label, secret }: { label: string; secret: string }) {
  const [shown, setShown] = React.useState(false);
  return (
    <Row label={label}>
      <span className="font-mono break-all">
        {shown ? secret : '•'.repeat(Math.min(secret.length, 12))}
      </span>
      <IconButton
        size="xs"
        intent="gray-subtle"
        icon={shown ? <BiHide /> : <BiShow />}
        aria-label={shown ? `Hide ${label}` : `Show ${label}`}
        className="shrink-0 ml-auto"
        onClick={() => setShown((s) => !s)}
      />
      <IconButton
        size="xs"
        intent="gray-subtle"
        icon={<BiCopy />}
        aria-label={`Copy ${label}`}
        className="shrink-0"
        onClick={() => copy(secret, label)}
      />
    </Row>
  );
}

/** Only the host shows; the whole URL is on hover and copied whole. */
function UrlRow({ label, url }: { label: string; url: string }) {
  let host = url;
  try {
    host = new URL(url).hostname;
  } catch {
    // Not a URL: shown as it is.
  }
  return (
    <Row label={label}>
      <Tooltip
        trigger={
          <span className="font-mono break-all cursor-default">{host}</span>
        }
        className="max-w-md break-all"
      >
        {url}
      </Tooltip>
      <CopyButton text={url} label={label} />
    </Row>
  );
}

const KEY_HINT: Record<string, string> = {
  wd1: 'Portable release fingerprint from indexer metadata (size, poster, date)',
  nh1: 'Exact NZB content hash',
  btih: 'Torrent info hash',
};

function ReleaseKeysRow({ keys }: { keys: string[] }) {
  if (keys.length === 0) return null;
  return (
    <Row label={keys.length === 1 ? 'Release key' : 'Release keys'}>
      <div className="min-w-0 flex-1 flex flex-col gap-1">
        {keys.map((key) => (
          <div key={key} className="flex items-center gap-2">
            <Tooltip
              side="left"
              trigger={
                <span className="font-mono text-xs break-all cursor-default">
                  {key}
                </span>
              }
            >
              {KEY_HINT[key.split(':')[0]] ?? 'Blocklist key'}
            </Tooltip>
            <CopyButton text={key} label="Release key" />
          </div>
        ))}
      </div>
    </Row>
  );
}

const REPAIR_LABEL: Record<string, string> = {
  pending: 'Queued',
  blocklisted: 'Marked failed in the download client',
  searched: 'Marked failed, replacement searched',
  done: 'Done',
  failed: 'Gave up',
};

/**
 * How replacing it through the app that grabbed it has gone; `lastError` is
 * why a repair stopped, which shows nowhere else.
 */
function RepairRow({ item }: { item: EngineLibraryItem }) {
  if (!item.arrLink) return null;
  const repair = item.arrLink.repair;
  return (
    <Row
      label="Replacement"
      value={
        <div className="min-w-0">
          <span>{repair ? REPAIR_LABEL[repair.state] : 'Not needed'}</span>
          {repair?.attempts ? (
            <span className="text-[--muted]">
              {' '}
              · {repair.attempts} attempt{repair.attempts === 1 ? '' : 's'}
            </span>
          ) : null}
          {repair?.lastError && (
            <p className="text-xs text-red-400 break-words">
              {repair.lastError}
            </p>
          )}
        </div>
      }
    />
  );
}

function RebuildsRow({
  rebuilds,
}: {
  rebuilds: UsenetLibraryItem['usenet']['rebuilds'];
}) {
  const many = rebuilds.length > 1;
  const total = rebuilds.reduce((sum, r) => sum + (r.articles ?? 0), 0);
  return (
    <Row label="PAR2 rebuilds">
      <div className="min-w-0 flex-1 space-y-0.5">
        {many && <p>{plural(total, 'article', 'articles')} rebuilt in all</p>}
        {[...rebuilds].reverse().map((r) => (
          <p
            key={r.endedAt}
            className={cn(
              many && 'text-xs',
              r.error ? 'text-red-400 break-words' : many && 'text-[--muted]'
            )}
          >
            {r.error
              ? `Failed: ${r.error}`
              : `${plural(r.articles ?? 0, 'article', 'articles')} rebuilt${r.tookMs != null ? ` in ${formatLatency(r.tookMs)}` : ''}`}
            {' · '}
            {formatDateTime(r.endedAt)}
          </p>
        ))}
      </div>
    </Row>
  );
}

function UsenetRows({ item }: { item: UsenetLibraryItem }) {
  const e = item.usenet;
  return (
    <>
      {e.postedAt && (
        <Row label="Posted" value={formatDateTime(e.postedAt * 1000)} />
      )}
      {e.importMs != null && (
        <Row label="Import time" value={formatLatency(e.importMs)} />
      )}
      {e.rebuilds.length > 0 && <RebuildsRow rebuilds={e.rebuilds} />}
      {e.password && <SecretRow label="Password" secret={e.password} />}
      {e.indexer && <Row label="Indexer" value={e.indexer} />}
      {e.nzbUrl && !e.nzbUrl.startsWith('local-nzb://') && (
        <UrlRow label="NZB URL" url={e.nzbUrl} />
      )}
    </>
  );
}

function TorrentRows({ item }: { item: TorrentLibraryItem }) {
  // Live, unlike the list's copy.
  const { data } = useTorrentDetails(item.id);
  const swarm = data?.swarm ?? item.torrent.swarm;
  const kept = swarm?.kept;
  return (
    <>
      <Row
        label="Playback"
        value={
          item.torrent.private
            ? 'Private: downloaded whole and seeded'
            : item.torrent.kept
              ? 'Downloaded whole and seeded'
              : 'Streamed from the swarm'
        }
      />
      {kept && (
        <Row
          label="Downloaded"
          value={
            kept.completed
              ? 'Complete'
              : formatPercent(kept.pieces ? kept.written / kept.pieces : 0)
          }
        />
      )}
      <Row label="Swarm" value={swarmState(swarm)} />
      {swarm && (
        <>
          <Row
            label="Peers"
            value={`${swarm.connected} connected, ${swarm.seeds} seeds`}
          />
          <Row
            label="Rates"
            value={`${formatSpeed(swarm.downRate)} down, ${formatSpeed(swarm.upRate)} up`}
          />
          <Row
            label="This run"
            value={`${formatBytes(swarm.downloaded)} received, ${formatBytes(swarm.uploaded)} sent`}
          />
          {kept && (
            <Row
              label="All time"
              value={`${formatBytes(kept.downloaded)} received, ${formatBytes(kept.uploaded)} sent`}
            />
          )}
        </>
      )}
      <Row label="Magnet" copyText={item.torrent.magnet}>
        <span className="font-mono text-xs truncate">
          {item.torrent.magnet}
        </span>
      </Row>
    </>
  );
}

export function ItemDetails({
  item,
  onClose,
}: {
  item: EngineLibraryItem | null;
  onClose: () => void;
}) {
  return (
    <Modal
      open={!!item}
      onOpenChange={(open) => !open && onClose()}
      title={item?.kind === 'torrent' ? 'Torrent details' : 'NZB details'}
      contentClass="max-w-xl"
    >
      {item && (
        <div className="mt-1">
          <Row label="Name" value={item.name} copyText={item.name} />
          <Row label="State" value={STATE_LABEL[item.state]} />
          {item.failReason && <Row label="Error" value={item.failReason} />}
          <Row label="Size" value={item.size ? formatBytes(item.size) : '—'} />
          <Row
            label="Files"
            value={`${item.files} file${item.files === 1 ? '' : 's'}`}
          />
          <Row label="Origin" value={ORIGIN_LABEL[item.origin]} />
          {item.category && <Row label="Category" value={item.category} />}
          {item.owner && <Row label="Added by" value={item.owner} />}
          <Row label="Added" value={formatDateTime(item.addedAt)} />
          <Row label="Last used" value={formatDateTime(item.lastUsedAt)} />
          {item.kind === 'usenet' ? (
            <UsenetRows item={item} />
          ) : (
            <TorrentRows item={item} />
          )}
          <Row
            label="Hash"
            value={
              <span className="font-mono text-xs break-all">{item.id}</span>
            }
            copyText={item.id}
          />
          <RepairRow item={item} />
          <ReleaseKeysRow keys={item.releaseKeys} />
        </div>
      )}
    </Modal>
  );
}
