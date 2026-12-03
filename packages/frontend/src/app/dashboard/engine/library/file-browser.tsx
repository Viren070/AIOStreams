import type { ReactElement } from 'react';
import { toast } from 'sonner';
import { BiPlay, BiDownload, BiFolder, BiFile, BiLink } from 'react-icons/bi';
import { Modal } from '@aiostreams/ui/modal';
import { IconButton } from '@aiostreams/ui/button';
import { Tooltip } from '@aiostreams/ui/tooltip';
import { cn } from '@aiostreams/ui/core/styling';
import { copyToClipboard } from '@aiostreams/ui/utils/clipboard';
import { formatBytes } from '@aiostreams/ui/core/format';
import {
  useFileUrl,
  useNzbFiles,
  useTorrentDetails,
  type EngineLibraryItem,
} from './queries';

/** A file as the browser lists it, whichever kind of release it is in. */
interface BrowsedFile {
  /** What its stream URL names it by: a usenet path or index, a torrent index. */
  selector: string;
  /** Folders and name, split on `/`. */
  path: string;
  /** Shown instead of the path's last part, when the release renames it. */
  name?: string;
  size: number;
  category?: string;
  /** False for a file that can't be read on its own, such as a PAR2 volume. */
  streamable: boolean;
}

function leaf(file: BrowsedFile): string {
  return file.name ?? file.path.slice(file.path.lastIndexOf('/') + 1);
}

function folderOf(file: BrowsedFile): string {
  const slash = file.path.lastIndexOf('/');
  return slash === -1 ? '' : file.path.slice(0, slash);
}

function sortFiles(files: BrowsedFile[]): BrowsedFile[] {
  const rank = (f: BrowsedFile) =>
    f.category === 'video' || f.category === 'audio' ? 0 : 1;
  return [...files].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.category ?? '').localeCompare(b.category ?? '') ||
      leaf(a).localeCompare(leaf(b))
  );
}

function FileRow({
  item,
  file,
}: {
  item: EngineLibraryItem;
  file: BrowsedFile;
}) {
  const fileUrl = useFileUrl();
  const mint = (download: boolean) =>
    fileUrl.mutateAsync({ item, file: file.selector, download });
  const open = (download: boolean) =>
    mint(download)
      .then((res) => window.open(res.url, '_blank'))
      .catch((e: Error) => toast.error(e.message || 'No playable source'));
  // The URL is short-lived and relative: made whole for an immediate paste.
  const copyLink = () =>
    mint(true)
      .then((res) =>
        copyToClipboard(window.location.origin + res.url, {
          onSuccess: () => toast.success('Download link copied'),
          onError: () => toast.error('Failed to copy link'),
        })
      )
      .catch((e: Error) => toast.error(e.message || 'No downloadable source'));

  const disabled = !file.streamable;
  const action = (
    label: string,
    icon: ReactElement,
    onClick: () => void,
    intent: 'primary-subtle' | 'gray-subtle' = 'gray-subtle'
  ) => (
    <Tooltip
      trigger={
        <IconButton
          size="sm"
          intent={intent}
          icon={icon}
          aria-label={label}
          disabled={disabled}
          className={cn(disabled && 'opacity-40')}
          onClick={onClick}
        />
      }
    >
      {disabled ? 'Not readable on its own' : label}
    </Tooltip>
  );

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-md border border-white/[0.06] px-2.5 py-1.5">
      <div className="flex w-full min-w-0 items-start gap-2 sm:w-auto sm:flex-1">
        <BiFile className="text-[--muted] shrink-0 mt-0.5" />
        <span className="min-w-0 text-sm break-all">{leaf(file)}</span>
      </div>
      {file.category && (
        <span className="text-xs text-[--muted] shrink-0">{file.category}</span>
      )}
      <span className="text-xs tabular-nums text-[--muted] shrink-0 sm:w-20 sm:text-right">
        {formatBytes(file.size)}
      </span>
      <div className="flex items-center gap-1 shrink-0 ml-auto sm:ml-0">
        {action('Preview', <BiPlay />, () => open(false), 'primary-subtle')}
        {action('Download', <BiDownload />, () => open(true))}
        {action('Copy download link', <BiLink />, copyLink)}
      </div>
    </div>
  );
}

function FileTree({
  item,
  files,
  loading,
  failed,
}: {
  item: EngineLibraryItem;
  files: BrowsedFile[];
  loading: boolean;
  failed: boolean;
}) {
  if (loading) return <p className="text-sm text-[--muted]">Loading…</p>;
  if (failed)
    return <p className="text-sm text-red-400">Failed to load files.</p>;
  if (files.length === 0)
    return <p className="text-sm text-[--muted]">No files.</p>;
  const groups = new Map<string, BrowsedFile[]>();
  for (const file of files) {
    const folder = folderOf(file);
    groups.set(folder, [...(groups.get(folder) ?? []), file]);
  }
  return (
    <>
      {[...groups.keys()].sort().map((folder) => (
        <div key={folder || '/'}>
          {folder && (
            <div className="flex items-start gap-1.5 text-xs text-[--muted] mb-1">
              <BiFolder className="shrink-0 mt-0.5" />
              <span className="min-w-0 break-all">{folder}</span>
            </div>
          )}
          <div className="space-y-1">
            {sortFiles(groups.get(folder)!).map((file) => (
              <FileRow key={file.selector} item={item} file={file} />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

function NzbFiles({ item }: { item: EngineLibraryItem }) {
  const query = useNzbFiles(item.id);
  const files: BrowsedFile[] = (query.data?.files ?? []).map((f) => ({
    // Archive members open by their inner path, the rest by NZB index.
    selector: f.path ?? (f.index != null ? String(f.index) : (f.name ?? '')),
    path: f.path ?? f.name ?? '',
    name: f.name,
    size: f.size,
    category: f.category,
    streamable: f.streamable !== false,
  }));
  return (
    <FileTree
      item={item}
      files={files}
      loading={query.isLoading}
      failed={query.isError}
    />
  );
}

function TorrentFiles({ item }: { item: EngineLibraryItem }) {
  const query = useTorrentDetails(item.id);
  const files: BrowsedFile[] = (query.data?.files ?? []).map((f) => ({
    selector: String(f.index),
    path: f.path,
    size: f.size,
    streamable: true,
  }));
  return (
    <FileTree
      item={item}
      files={files}
      loading={query.isLoading}
      failed={query.isError}
    />
  );
}

/** Browses an item's files: an NZB's, archive contents included, or a torrent's. */
export function FileBrowser({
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
      title={item?.name ?? 'Files'}
      description={
        item?.kind === 'usenet'
          ? 'Files in this NZB, including stored archive contents.'
          : 'Files in this torrent, streamed from its swarm.'
      }
      contentClass="max-w-4xl"
      headerClass="pr-8"
    >
      <div className="max-h-[72vh] overflow-y-auto space-y-4">
        {item?.kind === 'usenet' && <NzbFiles item={item} />}
        {item?.kind === 'torrent' && <TorrentFiles item={item} />}
      </div>
    </Modal>
  );
}
