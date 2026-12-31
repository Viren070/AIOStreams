import { beforeEach, describe, expect, it, vi } from 'vitest';
import express, { type Request, type Response } from 'express';
import { once } from 'node:events';
import { resolveDashboardNewznabUrl } from './resolve-newznab.js';

const mocks = vi.hoisted(() => ({
  mayResolveNewznabUrl: vi.fn(),
  resolveNewznabUrl: vi.fn(),
  getUser: vi.fn(),
  list: vi.fn(),
  openSecret: vi.fn(),
  decryptString: vi.fn(),
  resolveConfigCredentials: vi.fn(),
  addUsenetNzb: vi.fn(),
}));
vi.mock('@aiostreams/core', () => ({
  mayResolveNewznabUrl: mocks.mayResolveNewznabUrl,
  resolveNewznabUrl: mocks.resolveNewznabUrl,
  UserRepository: { getUser: mocks.getUser },
  ConfigProfileRepository: { list: mocks.list, openSecret: mocks.openSecret },
  decryptString: mocks.decryptString,
  addUsenetNzb: mocks.addUsenetNzb,
  createLogger: () => ({ info: vi.fn() }),
  config: { usenet: { maxNzbSize: 1024 * 1024 } },
}));
vi.mock('./basic-auth.js', () => ({
  resolveConfigCredentials: mocks.resolveConfigCredentials,
}));

const req = { user: { username: 'admin-one' } } as Request;
const res = {} as Response;
const url = 'https://indexer.example/api?t=get&id=release';
const activePreset = {
  type: 'newznab',
  enabled: true,
  options: { api: { url: 'https://indexer.example/api', apiKey: 'example' } },
};

describe('dashboard Newznab credentials', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.mayResolveNewznabUrl.mockReturnValue(true);
    mocks.resolveNewznabUrl.mockResolvedValue('resolved');
  });

  it('does not open any configurations for an ordinary or authenticated URL', async () => {
    mocks.mayResolveNewznabUrl.mockReturnValue(false);
    expect(await resolveDashboardNewznabUrl(url, req, res)).toBeUndefined();
    expect(mocks.resolveConfigCredentials).not.toHaveBeenCalled();
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it('prefers the explicitly unlocked configuration over saved profiles', async () => {
    mocks.resolveConfigCredentials.mockResolvedValue({
      uuid: 'active',
      password: 'password',
    });
    mocks.getUser.mockResolvedValue({ presets: [activePreset] });
    expect(await resolveDashboardNewznabUrl(url, req, res)).toBe('resolved');
    expect(mocks.getUser).toHaveBeenCalledWith('active', 'password');
    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.resolveNewznabUrl).toHaveBeenCalledWith(url, [activePreset]);
  });

  it('uses only profiles belonging to the authenticated dashboard user', async () => {
    mocks.resolveConfigCredentials.mockResolvedValue(null);
    mocks.list.mockResolvedValue([
      { id: 'one', needsRelink: false },
      { id: 'broken', needsRelink: true },
      { id: 'stale', needsRelink: false },
    ]);
    mocks.openSecret.mockImplementation(async (_owner, id) => ({
      uuid: id,
      encryptedPassword: 'encrypted',
    }));
    mocks.decryptString.mockReturnValue({ success: true, data: 'password' });
    mocks.getUser.mockImplementation(async (uuid) => {
      if (uuid === 'stale') throw new Error('bad password');
      return { presets: [activePreset] };
    });
    expect(await resolveDashboardNewznabUrl(url, req, res)).toBe('resolved');
    expect(mocks.list).toHaveBeenCalledWith('admin-one');
    expect(mocks.openSecret.mock.calls).toEqual([
      ['admin-one', 'one'],
      ['admin-one', 'stale'],
    ]);
    expect(mocks.resolveNewznabUrl).toHaveBeenCalledWith(url, [activePreset]);
  });

  it('does not open saved profiles without an authenticated dashboard user', async () => {
    mocks.resolveConfigCredentials.mockResolvedValue(null);
    await resolveDashboardNewznabUrl(url, {} as Request, res);
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it('falls back to the original URL when an unlocked configuration is unavailable', async () => {
    mocks.resolveConfigCredentials.mockResolvedValue({
      uuid: 'active',
      password: 'password',
    });
    mocks.getUser.mockRejectedValue(new Error('unavailable'));
    expect(await resolveDashboardNewznabUrl(url, req, res)).toBeUndefined();
    expect(mocks.resolveNewznabUrl).not.toHaveBeenCalled();
  });

  it('passes the original URL and a server-only resolver through the manual library import endpoint', async () => {
    mocks.resolveConfigCredentials.mockResolvedValue({
      uuid: 'active',
      password: 'password',
    });
    mocks.getUser.mockResolvedValue({ presets: [activePreset] });
    const authenticated = `${url}&apikey=example`;
    mocks.resolveNewznabUrl.mockResolvedValue(authenticated);
    mocks.addUsenetNzb.mockImplementation(async (options) => {
      expect(options.url).toBe(url);
      expect(options.owner).toBe('admin-one');
      expect(await options.resolveUrl(options.url)).toBe(authenticated);
      return {
        nzbHash: 'test-hash',
        status: 'queued',
        nzbUrl: 'local-nzb://test-hash',
      };
    });
    const { default: router } =
      await import('../routes/api/dashboard/usenet.js');
    const app = express();
    app.use(express.json(), (request, _response, next) => {
      request.user = req.user;
      next();
    });
    app.use('/api/v1/dashboard/usenet', router);
    const server = app.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string')
        throw new Error('test server unavailable');
      const response = await fetch(
        `http://127.0.0.1:${address.port}/api/v1/dashboard/usenet/library`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
        }
      );
      expect(response.status).toBe(200);
      const result = await response.text();
      expect(JSON.parse(result).data.nzbUrl).toBe('local-nzb://test-hash');
      expect(result).not.toContain('apikey=');
      expect(mocks.addUsenetNzb).toHaveBeenCalledOnce();
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      );
    }
  });
});
