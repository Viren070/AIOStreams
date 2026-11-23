import { settings } from '@/lib/settings';
import type {
  EngineStream,
  EngineStreams,
  StreamStats,
  TorrentRef,
} from '@/lib/streams';
import { appBridge, ask } from './bridge';

let opened = 0;

function open(torrent: TorrentRef, bitrate?: number): EngineStream {
  const shell = appBridge()!;
  const id = String(++opened);
  const statsListeners = new Set<(stats: StreamStats) => void>();
  const corruptListeners = new Set<() => void>();
  let settle: { resolve(url: string): void; reject(e: Error): void };
  const ready = new Promise<string>((resolve, reject) => {
    settle = { resolve, reject };
  });
  ready.catch(() => undefined);
  let closed = false;
  const stop = shell.subscribe((m) => {
    switch (m.type) {
      case 'stream-ready':
        if (m.id === id) settle.resolve(m.url);
        return;
      case 'stream-failed':
        if (m.id === id) settle.reject(new Error(m.reason));
        return;
      case 'stream-problem':
        if (m.id === id) settle.reject(new Error(m.problem));
        return;
      case 'stream-corrupt':
        if (m.id === id) corruptListeners.forEach((listen) => listen());
        return;
      case 'stream-stats':
        if (m.id === id) statsListeners.forEach((listen) => listen(m.stats));
        return;
    }
  });
  shell.send({ type: 'stream-open', id, torrent, bitrate: bitrate ?? null });
  return {
    ready,
    stats(listen) {
      statsListeners.add(listen);
      if (statsListeners.size === 1)
        shell.send({ type: 'stream-stats', id, on: true });
      return () => {
        statsListeners.delete(listen);
        if (!statsListeners.size && !closed)
          shell.send({ type: 'stream-stats', id, on: false });
      };
    },
    onCorrupt(listen) {
      corruptListeners.add(listen);
      return () => corruptListeners.delete(listen);
    },
    close() {
      if (closed) return;
      closed = true;
      stop();
      settle.reject(new Error('closed'));
      shell.send({ type: 'stream-close', id });
    },
  };
}

let requests = 0;

export const shellStreams: EngineStreams = {
  open,
  scrape(torrents) {
    const request = String(++requests);
    return ask(
      { type: 'torrent-scrape', request, torrents },
      'torrent-scraped',
      {
        timeoutMs: 15_000,
        matches: (m) => m.request === request,
      }
    ).then((m) => m.torrents);
  },
  cache(clear) {
    return ask({ type: 'torrent-cache', clear }, 'torrent-cache', {
      timeoutMs: 15_000,
    });
  },
};

/** What the app's engine takes from this device's settings. */
export function torrentSettings() {
  const upload = settings.p2p.upload.read();
  return {
    upload: upload < 0 ? null : upload,
    cache: settings.p2p.cache.read(),
    incoming: settings.p2p.incoming.read(),
  };
}
