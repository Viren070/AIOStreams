import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express, {
  type Request,
  type Response,
  type NextFunction,
} from 'express';

const mockConfig = vi.hoisted(() => ({
  bootstrap: { redisUri: undefined as string | undefined },
  api: {
    trustedIps: ['loopback', 'linklocal', 'uniquelocal'] as string[],
  },
  rateLimits: {
    store: 'memory' as const,
    disabled: false,
    exemptIps: [] as string[],
    userApi: { window: 5, maxRequests: 5 },
    formatApi: { window: 5, maxRequests: 30 },
  },
}));

class MockAPIError extends Error {
  statusCode: number;
  code: string;
  constructor(code: string, statusCode = 429) {
    super(code);
    this.code = code;
    this.statusCode = statusCode;
  }
}

vi.mock('@aiostreams/core', () => ({
  Env: {},
  config: mockConfig,
  appConfig: mockConfig,
  createLogger: () => ({
    info: () => {},
    warn: () => {},
    error: () => {},
    debug: () => {},
  }),
  constants: {
    ErrorCode: { RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED' },
  },
  APIError: MockAPIError,
  Cache: { getRedisClient: () => undefined },
  REDIS_PREFIX: 'aiostreams:',
}));

const { ipMiddleware, isRateLimitExemptIp, isTrustedIp } =
  await import('./ip.js');
const { userApiRateLimiter, formatApiRateLimiter } =
  await import('./ratelimit.js');

const setExemptIps = (ips: string[]) => {
  mockConfig.rateLimits.exemptIps = ips;
};

describe('isRateLimitExemptIp', () => {
  beforeEach(() => {
    setExemptIps([]);
  });

  it('exempts nothing when the list is empty (default)', () => {
    expect(isRateLimitExemptIp('127.0.0.1')).toBe(false);
    expect(isRateLimitExemptIp('::1')).toBe(false);
    expect(isRateLimitExemptIp('::ffff:172.18.0.1')).toBe(false);
  });

  it('matches IPs, CIDRs, named ranges, and IPv4-mapped IPv6 addresses', () => {
    setExemptIps(['loopback', '172.18.0.0/16', '203.0.113.10']);

    expect(isRateLimitExemptIp('127.0.0.1')).toBe(true);
    expect(isRateLimitExemptIp('::1')).toBe(true);
    expect(isRateLimitExemptIp('::ffff:127.0.0.1')).toBe(true);
    expect(isRateLimitExemptIp('172.18.0.1')).toBe(true);
    expect(isRateLimitExemptIp('::ffff:172.18.0.1')).toBe(true);
    expect(isRateLimitExemptIp('203.0.113.10')).toBe(true);
    expect(isRateLimitExemptIp('::ffff:203.0.113.10')).toBe(true);

    expect(isRateLimitExemptIp('172.19.0.1')).toBe(false);
    expect(isRateLimitExemptIp('203.0.113.11')).toBe(false);
    expect(isRateLimitExemptIp(undefined)).toBe(false);
    expect(isRateLimitExemptIp('not-an-ip')).toBe(false);
  });

  it('ignores unparseable entries without breaking valid ones', () => {
    setExemptIps(['not-a-valid-cidr/99', 'uniquelocal']);

    expect(isRateLimitExemptIp('::ffff:172.18.0.1')).toBe(true);
    expect(isRateLimitExemptIp('192.168.1.20')).toBe(true);
    expect(isRateLimitExemptIp('8.8.8.8')).toBe(false);
  });

  it('picks up live config changes immediately', () => {
    setExemptIps([]);
    expect(isRateLimitExemptIp('127.0.0.1')).toBe(false);

    setExemptIps(['loopback']);
    expect(isRateLimitExemptIp('127.0.0.1')).toBe(true);

    setExemptIps([]);
    expect(isRateLimitExemptIp('127.0.0.1')).toBe(false);
  });
});

describe('rate limit middleware exemptIps integration', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = express();
    app.set('trust proxy', (addr: string) => isTrustedIp(addr));
    app.use(ipMiddleware);
    app.get('/limited', userApiRateLimiter, (_req, res) => {
      res.status(200).json({ ok: true });
    });
    app.use(
      (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
        if (err instanceof MockAPIError) {
          res.status(err.statusCode).json({ code: err.code });
          return;
        }
        res.status(500).json({ error: String(err) });
      }
    );

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    setExemptIps([]);
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  beforeEach(() => {
    setExemptIps([]);
  });

  it('skips rate limiting when exempted and enforces immediately when removed', async () => {
    setExemptIps(['loopback']);
    for (let i = 0; i < 8; i++) {
      const res = await fetch(`${baseUrl}/limited`);
      expect(res.status).toBe(200);
      expect(res.headers.get('ratelimit-limit')).toBeNull();
    }

    setExemptIps([]);
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await fetch(`${baseUrl}/limited`);
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
    expect(statuses[5]).toBe(429);
  });

  it('still rate-limits external clients forwarded by a trusted local proxy', async () => {
    setExemptIps(['loopback', 'uniquelocal']);

    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await fetch(`${baseUrl}/limited`, {
        headers: { 'X-Forwarded-For': '203.0.113.50' },
      });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
    expect(statuses[5]).toBe(429);
  });

  it('cannot be bypassed by spoofing X-AIOStreams-User-IP or X-Client-IP', async () => {
    setExemptIps(['203.0.113.10']);

    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await fetch(`${baseUrl}/limited`, {
        headers: {
          'X-Forwarded-For': '198.51.100.7',
          'X-AIOStreams-User-IP': '203.0.113.10',
          'X-Client-IP': '203.0.113.10',
        },
      });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
    expect(statuses[5]).toBe(429);
  });

  it('also honours exemptIps in tryConsume without consuming bucket tokens', async () => {
    setExemptIps(['192.0.2.5']);
    const exemptReq = {
      requestIp: '192.0.2.5',
      ip: '192.0.2.5',
    } as unknown as Request;

    for (let i = 0; i < 40; i++) {
      expect(await formatApiRateLimiter.tryConsume(exemptReq)).toBe(true);
    }

    const spoofedReq = {
      requestIp: '198.51.100.99',
      ip: '198.51.100.99',
      userIp: '192.0.2.5',
    } as unknown as Request;
    for (let i = 0; i < 30; i++) {
      expect(await formatApiRateLimiter.tryConsume(spoofedReq)).toBe(true);
    }
    expect(await formatApiRateLimiter.tryConsume(spoofedReq)).toBe(false);
  });
});
