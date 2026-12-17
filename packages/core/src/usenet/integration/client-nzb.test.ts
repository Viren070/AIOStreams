import { beforeEach, describe, expect, it, vi } from 'vitest';

const lib = vi.hoisted(() => ({
  exportUsenetLibraryNzb: vi.fn(async (): Promise<any> => undefined),
  fetchNzb: vi.fn(async () => Buffer.from('<nzb/>')),
  identifyNzb: vi.fn(async () => ({ hash: 'content' })),
  resolveFileList: vi.fn(async (): Promise<any> => ({ nzbHash: 'content' })),
  toDebridFiles: vi.fn((f) => f),
}));
const repo = vi.hoisted(() => ({
  getResolved: vi.fn(async (): Promise<any> => undefined),
  touch: vi.fn(async () => {}),
}));
const blocklist = vi.hoisted(() => ({
  isLocallyBlocked: vi.fn(async () => false),
}));
const usenet = vi.hoisted(() => ({
  enabled: true,
  serveClientNzbs: true,
  damagePolicy: 'lenient',
}));
vi.mock('./library.js', () => lib);
vi.mock('./grab-metrics.js', () => ({ indexerLabelFor: () => 'x' }));
vi.mock('./damage-policy.js', () => ({ shouldSkipDegraded: () => false }));
vi.mock('../engine/index.js', () => ({
  usenetEngineConfig: () => ({ providers: [{}] }),
}));
vi.mock('../../db/index.js', () => ({
  UsenetLibraryRepository: repo,
  ReleaseBlocklistRepository: blocklist,
}));
vi.mock('../../debrid/base.js', () => ({
  DebridError: class extends Error {},
}));
vi.mock('../../debrid/utils.js', () => ({ hashNzbUrl: () => 'urlhash' }));
vi.mock('../../config/index.js', () => ({
  config: { bootstrap: { baseUrl: 'https://aio.example' }, usenet },
}));
vi.mock('../../utils/index.js', () => ({
  encryptString: (d: string) => ({
    success: true,
    data: Buffer.from(d).toString('base64url'),
  }),
  decryptString: (d: string) => ({
    success: true,
    data: Buffer.from(d, 'base64url').toString(),
  }),
}));

import {
  clientNzbUrl,
  decodeClientNzbToken,
  loadClientNzb,
} from './client-nzb.js';

const src = 'https://indexer.example/get?id=1&apikey=k';

describe('client nzb', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usenet.serveClientNzbs = true;
  });
  it('leaves the URL alone when off', () => {
    usenet.serveClientNzbs = false;
    expect(clientNzbUrl(src)).toBe(src);
  });
  it('round-trips the token', () => {
    const url = clientNzbUrl(src, { name: 'n' });
    const token = url.split('/nzb/')[1].split('/')[0];
    expect(decodeClientNzbToken(token)).toEqual({ url: src, name: 'n' });
  });
  it('grabs once, checks it and keeps the file', async () => {
    await Promise.all([
      loadClientNzb({ url: src }),
      loadClientNzb({ url: src }),
    ]);
    expect(lib.fetchNzb).toHaveBeenCalledTimes(1);
    expect(lib.resolveFileList).toHaveBeenCalledTimes(1);
    expect(lib.identifyNzb).toHaveBeenCalledWith(expect.any(Buffer), 'x', true);
  });
  it('serves the kept copy without asking the indexer', async () => {
    repo.getResolved.mockResolvedValueOnce({
      contentHash: 'content',
      entry: { status: 'available', files: [{}] },
    });
    lib.exportUsenetLibraryNzb.mockResolvedValueOnce({ xml: Buffer.from('k') });
    expect((await loadClientNzb({ url: src })).toString()).toBe('k');
    expect(lib.fetchNzb).not.toHaveBeenCalled();
  });
  it('refuses a release that failed before', async () => {
    repo.getResolved.mockResolvedValueOnce({
      contentHash: 'content',
      entry: { status: 'failed', files: [] },
    });
    await expect(loadClientNzb({ url: src })).rejects.toThrow('failed');
    expect(lib.fetchNzb).not.toHaveBeenCalled();
  });
  it('does not serve a release the check rejects', async () => {
    lib.resolveFileList.mockRejectedValueOnce(new Error('missing articles'));
    await expect(loadClientNzb({ url: src })).rejects.toThrow('missing');
  });
});
