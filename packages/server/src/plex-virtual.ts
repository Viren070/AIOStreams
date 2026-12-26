import { rangeBounds, verifiedRange } from './plex-range.js';
import { basename, join, posix, sep } from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import {
  registerShareProvider,
  SHARE_EPOCH,
  type ShareCollection,
  type ShareFile,
  type ShareNode,
} from '@aiostreams/core';
import {
  episodePath,
  moviePath,
  resolvePlexSource,
  type PlexMediaItem,
  type jellyfinClient,
} from '../../../scripts/export-plex-movie.mjs';

const trees = new Map<string, Map<string, ShareNode>>();
// Bumped whenever an owner's tree is cleared, so a build that started before
// the clear cannot publish over it.
const generations = new Map<string, number>();

registerShareProvider({
  name: 'plex',
  scope: 'user',
  async resolve(segments, context) {
    return trees.get(context.owner)?.get(['/plex', ...segments].join('/'));
  },
});

export function hasPlexTree(owner: string) {
  return trees.has(owner);
}

export function clearPlexTree(owner: string) {
  generations.set(owner, (generations.get(owner) ?? 0) + 1);
  trees.delete(owner);
}

function collection(path: string, children: ShareNode[]): ShareCollection {
  return {
    kind: 'collection',
    path,
    name: posix.basename(path),
    modified: SHARE_EPOCH,
    children: async () => children,
  };
}

type Source = Awaited<ReturnType<typeof resolvePlexSource>>;

function request(
  source: Source,
  range: string,
  signal: AbortSignal,
  validator?: string
) {
  const headers = new Headers(source.headers);
  headers.set('Range', range);
  headers.set('Accept-Encoding', 'identity');
  if (validator) headers.set('If-Match', validator);
  return fetch(source.url, {
    headers,
    signal,
    redirect: Object.keys(source.headers).length ? 'error' : 'follow',
  });
}

export function createPlexTree(owner: string) {
  const generation = generations.get(owner) ?? 0;
  const nodes = new Map<string, ShareNode>();
  const directories = new Map<string, ShareNode[]>();

  function directory(path: string): ShareNode[] {
    let children = directories.get(path);
    if (!children) {
      children = [];
      directories.set(path, children);
      const node = collection(path, children);
      nodes.set(path, node);
      if (path !== '/plex') directory(posix.dirname(path)).push(node);
    }
    return children;
  }

  directory('/plex/movies');
  directory('/plex/shows');

  async function add(
    client: ReturnType<typeof jellyfinClient>,
    item: PlexMediaItem,
    plexDirectory: string,
    { series }: { series?: PlexMediaItem }
  ) {
    let source = await resolvePlexSource(client, item);
    const relative = `${series ? episodePath(item, series) : moviePath(item)}.${source.extension}`;
    const path = [
      '/plex',
      series ? 'shows' : 'movies',
      ...relative.split(sep),
    ].join('/');
    const existing = nodes.get(path);
    if (existing) throw new Error('Two Plex items have the same virtual path.');

    const probe = await request(
      source,
      'bytes=0-0',
      AbortSignal.timeout(20_000)
    );
    const validator = probe.headers.get('etag');
    const etag =
      validator && !validator.startsWith('W/') ? validator : undefined;
    let size: number;
    try {
      size = verifiedRange(probe, 0, 1);
    } finally {
      await probe.body?.cancel();
    }

    let renewal: Promise<Source> | undefined;
    function renewSource(expired: Source): Promise<Source> {
      if (source !== expired) return Promise.resolve(source);
      renewal ??= (async () => {
        const candidate = await resolvePlexSource(client, item);
        const previousUrl = new URL(expired.url);
        const newUrl = new URL(candidate.url);
        // Only renew signed parameters of the same object, never switch releases.
        if (
          candidate.extension !== expired.extension ||
          previousUrl.origin !== newUrl.origin ||
          previousUrl.pathname !== newUrl.pathname
        )
          throw new Error('The Plex file source changed.');
        const response = await request(
          candidate,
          'bytes=0-0',
          AbortSignal.timeout(20_000),
          etag
        );
        try {
          verifiedRange(response, 0, 1, size);
          if (response.headers.get('etag') !== etag)
            throw new Error('The Plex file source changed.');
          source = candidate;
          return candidate;
        } finally {
          await response.body?.cancel();
        }
      })().finally(() => {
        renewal = undefined;
      });
      return renewal;
    }

    // Rebuilding the tree must not make every file look changed to Plex and to
    // the mount's caches, so the timestamp does not come from the build.
    const modified = SHARE_EPOCH;
    const filename = basename(relative);
    const contentType =
      source.extension === 'mkv'
        ? 'video/x-matroska'
        : source.extension === 'mov'
          ? 'video/quicktime'
          : 'video/mp4';
    const file: ShareFile = {
      kind: 'file',
      path,
      name: filename,
      modified,
      size,
      etag: etag ?? `"${size}-${modified.getTime()}"`,
      contentType,
      body: {
        type: 'stream',
        async open(range, signal) {
          const { start, end } = rangeBounds(range, size);
          const bytes = `bytes=${start}-${end - 1}`;
          const selected = source;
          let response = await request(selected, bytes, signal, etag);
          if (etag && [401, 403, 410].includes(response.status)) {
            await response.body?.cancel();
            response = await request(
              await renewSource(selected),
              bytes,
              signal,
              etag
            );
          }
          try {
            verifiedRange(response, start, end, size);
            if (etag && response.headers.get('etag') !== etag)
              throw new Error('The Plex file source changed.');
          } catch (error) {
            await response.body?.cancel();
            throw error;
          }
          return {
            stream: Readable.fromWeb(
              response.body as ReadableStream<Uint8Array>
            ),
            size,
            start,
            end,
            filename,
            etag: file.etag,
            lastModified: modified,
          };
        },
      },
    };
    directory(posix.dirname(path)).push(file);
    nodes.set(path, file);
    return { path: join(plexDirectory, relative), created: false };
  }

  return {
    add,
    publish: (catalogFailed: boolean) => {
      if (catalogFailed || (generations.get(owner) ?? 0) !== generation)
        return false;
      trees.set(owner, nodes);
      return true;
    },
  };
}
