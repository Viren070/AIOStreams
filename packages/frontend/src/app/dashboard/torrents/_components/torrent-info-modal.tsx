import React from 'react';
import { toast } from 'sonner';
import { BiCopy } from 'react-icons/bi';
import { Modal } from '@aiostreams/ui/modal';
import { IconButton } from '@aiostreams/ui/button';
import { copyToClipboard } from '@aiostreams/ui/utils/clipboard';
import {
  formatBytes,
  formatDateTime,
  formatPercent,
  formatSpeed,
} from '@aiostreams/ui/core/format';
import { useTorrent } from '../queries';

function copy(text: string, label: string) {
  void copyToClipboard(text, {
    onSuccess: () => toast.success(`${label} copied`),
    onError: () => toast.error('Copy failed'),
  });
}

function Row({
  label,
  value,
  onCopy,
}: {
  label: string;
  value: React.ReactNode;
  onCopy?: () => void;
}) {
  return (
    <div className="flex items-start gap-3 py-1.5 border-b border-white/[0.04] last:border-0">
      <span className="w-28 shrink-0 text-xs font-medium text-[--muted] pt-0.5">
        {label}
      </span>
      <div className="min-w-0 flex-1 text-sm flex items-center gap-2">
        <span className="break-all">{value}</span>
        {onCopy && (
          <IconButton
            size="xs"
            intent="gray-subtle"
            icon={<BiCopy />}
            aria-label={`Copy ${label}`}
            className="shrink-0 ml-auto"
            onClick={onCopy}
          />
        )}
      </div>
    </div>
  );
}

export function TorrentInfoModal({
  hash,
  onClose,
}: {
  hash: string | null;
  onClose: () => void;
}) {
  const { data: t } = useTorrent(hash);
  const swarm = t?.swarm;
  const kept = swarm?.kept;
  return (
    <Modal
      open={!!hash}
      onOpenChange={(open) => !open && onClose()}
      title="Torrent details"
      contentClass="max-w-xl"
    >
      {t && (
        <div className="mt-1">
          <Row
            label="Name"
            value={t.name}
            onCopy={() => copy(t.name, 'Name')}
          />
          <Row label="Size" value={formatBytes(t.size)} />
          {t.private && (
            <Row label="Private" value="Downloaded whole and seeded" />
          )}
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
          {swarm ? (
            <>
              <Row
                label="State"
                value={
                  swarm.parked ? 'Idle' : swarm.seeding ? 'Seeding' : 'Active'
                }
              />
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
            </>
          ) : (
            <Row label="State" value="Idle" />
          )}
          {t.owner && <Row label="Added by" value={t.owner} />}
          <Row
            label="Added"
            value={formatDateTime(new Date(t.addedAt).toISOString())}
          />
          <Row
            label="Played"
            value={formatDateTime(new Date(t.lastUsedAt).toISOString())}
          />
          <Row
            label="Hash"
            value={<span className="font-mono text-xs">{t.hash}</span>}
            onCopy={() => copy(t.hash, 'Hash')}
          />
          <div className="mt-4 mb-1 text-xs font-medium text-[--muted]">
            {t.files.length} {t.files.length === 1 ? 'file' : 'files'}
          </div>
          <ul className="max-h-60 overflow-y-auto space-y-1 text-sm">
            {t.files.map((file) => (
              <li key={file.index} className="flex gap-3">
                <span className="min-w-0 flex-1 break-all">{file.path}</span>
                <span className="shrink-0 tabular-nums text-[--muted]">
                  {formatBytes(file.size)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}
