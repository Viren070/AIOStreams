import type { PageMessage } from '@/bridge';
import type { DownloadsHost } from '@/lib/downloads/types';
import { appBridge } from './bridge';

function send(message: PageMessage) {
  appBridge()?.send(message);
}

/** The apps' download queue, which keeps going while the page reloads. */
export const shellDownloads: DownloadsHost = {
  add: (jobs) => send({ type: 'download-add', jobs }),
  control: (id, action) => send({ type: 'download-control', id, action }),
  remove: (id, files) => send({ type: 'download-remove', id, files }),
  list: () => send({ type: 'download-list' }),
  headers: true,
  torrents: true,
  usenet: true,
  configure: ({ concurrent, wifiOnly }) =>
    send({ type: 'download-config', concurrent, wifiOnly }),
  subscribe: (listener) =>
    appBridge()?.subscribe((m) => {
      if (m.type === 'download-state')
        listener({ type: 'state', folder: m.folder, jobs: m.jobs });
      else if (m.type === 'download-progress')
        listener({
          type: 'progress',
          id: m.id,
          bytes: m.bytes,
          total: m.total,
          speed: m.speed,
        });
    }) ?? (() => {}),
};
