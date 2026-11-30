import React from 'react';
import { toast } from 'sonner';
import { BiCloudUpload, BiLinkAlt, BiPlus } from 'react-icons/bi';
import { Card } from '@aiostreams/ui/card';
import { Button } from '@aiostreams/ui/button';
import { TextInput } from '@aiostreams/ui/text-input';
import { Tooltip } from '@aiostreams/ui/tooltip';
import { SimpleDropzone } from '@aiostreams/ui/simple-dropzone';
import { SettingsPageHeader } from '../../settings/_components/settings-card';
import { useAddNzbUrl, useAddTorrents, useUploadNzb } from './queries';

const ACCEPT = {
  'application/x-nzb': ['.nzb'],
  'application/xml': ['.nzb'],
  'text/xml': ['.nzb'],
  // iOS Files reports an opaque type for .nzb files; match the extension so
  // picking one there does not show it as unselectable.
  'application/octet-stream': ['.nzb'],
  'application/x-bittorrent': ['.torrent'],
} as const;

type LinkKind = 'usenet' | 'torrent';

/**
 * Magnets, bare info hashes and links to `.torrent` files are torrents; any
 * other link is taken for an NZB, which the person can switch.
 */
function detectKind(link: string): LinkKind {
  const text = link.trim();
  if (/^magnet:/i.test(text) || /^([0-9a-f]{40}|[0-9a-f]{64})$/i.test(text)) {
    return 'torrent';
  }
  try {
    if (/\.torrent$/i.test(new URL(text).pathname)) return 'torrent';
  } catch {
    // Not a URL; left as an NZB link for the server to refuse.
  }
  return 'usenet';
}

const isTorrentFile = (file: File) => /\.torrent$/i.test(file.name);

function reportTorrents(result: {
  added?: number;
  failed: number;
  error?: string;
}) {
  if (!result.added) toast.error(result.error ?? 'Could not add the torrent');
  else if (result.failed) {
    toast.warning(
      `${result.added} added, ${result.failed} failed: ${result.error ?? ''}`
    );
  } else {
    toast.success(
      result.added === 1 ? 'Torrent added' : `${result.added} torrents added`
    );
  }
}

/**
 * Adds to the library: dropped `.nzb` and `.torrent` files, or a pasted link.
 * What was added shows up in the list below as it imports.
 */
export function AddCard() {
  const [link, setLink] = React.useState('');
  // Set when the person overrides what the link was detected as.
  const [forced, setForced] = React.useState<LinkKind | null>(null);
  const [progress, setProgress] = React.useState<{
    done: number;
    total: number;
  } | null>(null);
  const addNzb = useAddNzbUrl();
  const uploadNzb = useUploadNzb();
  const addTorrents = useAddTorrents();

  const kind = forced ?? detectKind(link);

  const onFiles = async (files: File[]) => {
    const torrents = files.filter(isTorrentFile);
    const nzbs = files.filter((f) => !isTorrentFile(f));
    setProgress({ done: 0, total: files.length });
    let done = 0;
    const step = (n: number) => {
      done += n;
      setProgress({ done, total: files.length });
    };
    await Promise.all([
      torrents.length
        ? addTorrents
            .mutateAsync({ files: torrents })
            .then(reportTorrents)
            .catch((e: Error) => toast.error(e.message || 'Upload failed'))
            .finally(() => step(torrents.length))
        : undefined,
      ...nzbs.map((file) =>
        uploadNzb
          .mutateAsync(file)
          .then((entry) =>
            entry.status === 'failed'
              ? toast.error(
                  `${file.name}: ${entry.failReason ?? 'import failed'}`
                )
              : toast.success(`${file.name} queued`)
          )
          .catch((e: Error) =>
            toast.error(`${file.name}: ${e.message || 'upload failed'}`)
          )
          .finally(() => step(1))
      ),
    ]);
    setProgress(null);
  };

  const submit = () => {
    const text = link.trim();
    if (!text) return;
    const done = () => {
      setLink('');
      setForced(null);
    };
    if (kind === 'torrent') {
      addTorrents
        .mutateAsync({ links: [text] })
        .then((result) => {
          reportTorrents(result);
          if (result.added) done();
        })
        .catch((e: Error) =>
          toast.error(e.message || 'Could not add the torrent')
        );
      return;
    }
    addNzb
      .mutateAsync(text)
      .then((entry) => {
        if (entry.status === 'failed') {
          toast.error(entry.failReason ?? 'Import failed');
          return;
        }
        toast.success('NZB queued');
        done();
      })
      .catch((e: Error) => toast.error(e.message || 'Could not add the NZB'));
  };

  return (
    <Card className="p-4 space-y-3">
      <SettingsPageHeader
        title="Add to library"
        description="NZB and .torrent files, or a link to an NZB, a magnet or a .torrent"
        icon={BiCloudUpload}
        size="md"
      />
      <SimpleDropzone
        accept={ACCEPT}
        multiple
        className="min-h-[120px] w-full"
        dropzoneText="Drop .nzb or .torrent files here, or click to choose"
        onValueChange={(files) => {
          if (files.length) void onFiles(files);
        }}
        onDropRejected={(rejections) => {
          const names = rejections.map((r) => r.file.name);
          toast.error(
            names.length === 1
              ? `"${names[0]}" isn't a .nzb or .torrent file`
              : `${names.length} files skipped: only .nzb and .torrent files can be added`
          );
        }}
      />
      {progress && (
        <p className="text-xs text-[--muted]">
          Adding {progress.done}/{progress.total}…
        </p>
      )}
      <div className="flex items-stretch">
        <TextInput
          leftIcon={<BiLinkAlt />}
          placeholder="…or paste a link: NZB, magnet or .torrent"
          value={link}
          onValueChange={setLink}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          className="flex-1 rounded-r-none"
        />
        {link.trim() && (
          <Tooltip
            trigger={
              <Button
                intent="gray-outline"
                className="rounded-none shrink-0 border-l-0"
                onClick={() =>
                  setForced(kind === 'usenet' ? 'torrent' : 'usenet')
                }
              >
                {kind === 'usenet' ? 'NZB' : 'Torrent'}
              </Button>
            }
          >
            Added as {kind === 'usenet' ? 'an NZB' : 'a torrent'}. Click to add
            it as {kind === 'usenet' ? 'a torrent' : 'an NZB'}.
          </Tooltip>
        )}
        <Button
          intent="primary"
          leftIcon={<BiPlus />}
          loading={addNzb.isPending || addTorrents.isPending}
          disabled={!link.trim()}
          onClick={submit}
          className="rounded-l-none shrink-0"
        >
          Add
        </Button>
      </div>
    </Card>
  );
}
