import { touchScreen } from '@/lib/device';
import { settings } from '@/lib/settings';
import type {
  EngineSource,
  EngineStream,
  EngineStreams,
  FileChoice,
  StreamStats,
} from '@/lib/streams';
import { appBridge, ask } from './bridge';

let opened = 0;

function open(
  source: EngineSource,
  opts: {
    bitrate?: number;
    choose?: (files: FileChoice[]) => Promise<string>;
  }
): EngineStream {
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
      case 'stream-files':
        if (m.id !== id) return;
        if (!opts.choose) {
          settle.reject(new Error('the release holds more than one file'));
          return;
        }
        opts.choose(m.files).then(
          (selector) => {
            if (!closed) shell.send({ type: 'stream-choose', id, selector });
          },
          (e: Error) => settle.reject(e)
        );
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
  shell.send({
    type: 'stream-open',
    id,
    ...source,
    bitrate: opts.bitrate ?? null,
  });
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
  get torrent() {
    return !!appBridge()?.torrents;
  },
  get usenet() {
    return !!appBridge()?.usenet;
  },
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
    return ask({ type: 'engine-cache', clear }, 'engine-cache', {
      timeoutMs: 15_000,
    });
  },
  probe(url, headers) {
    const request = String(++requests);
    return ask(
      { type: 'engine-probe', request, url, headers: headers ?? {} },
      'engine-probed',
      {
        // Longer than the host gives an addon to resolve the link.
        timeoutMs: 100_000,
        matches: (m) => m.request === request,
      }
    );
  },
};

export const desktopStreams = Object.defineProperties(
  {
    networks: () =>
      ask({ type: 'engine-networks' }, 'engine-networks', {
        timeoutMs: 15_000,
      }).then((m) => m.networks),
  },
  Object.getOwnPropertyDescriptors(shellStreams)
) as EngineStreams;

export function ifEngine(streams: EngineStreams): EngineStreams | undefined {
  const bridge = appBridge();
  return bridge?.torrents || bridge?.usenet ? streams : undefined;
}

/** What the app's engines take from this device's settings. */
export function engineSettings() {
  const tv = !!appBridge()?.tv;
  const upload = settings.p2p.upload.read();
  const vpn = settings.engine.vpn.read();
  const wireguard = settings.engine.wireguard.read().trim();
  const network = settings.engine.network.read();
  return {
    upload: upload < 0 ? null : upload,
    cache: tv ? 0 : settings.engine.cache.read(),
    incoming: settings.p2p.incoming.read() && !touchScreen(),
    clientVersion: appBridge()?.version ?? null,
    torrent: settings.p2p.enabled.read(),
    usenet: settings.usenet.enabled.read(),
    vpn:
      vpn === 'wireguard' && wireguard
        ? { kind: 'wireguard', config: wireguard }
        : vpn === 'network' && network
          ? { kind: 'network', name: network }
          : null,
  };
}
