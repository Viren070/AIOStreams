import { Request, Response, NextFunction } from 'express';
import { config as appConfig, createLogger } from '@aiostreams/core';
import proxyaddr from 'proxy-addr';
import { isIP } from 'net';

const logger = createLogger('server');

// Helper function to validate if a string is a valid IP address
function isValidIp(ip: string | undefined): boolean {
  if (!ip) return false;
  // isIP returns 4 for IPv4, 6 for IPv6, and 0 for invalid
  return isIP(ip) !== 0;
}

function createIpMatcher(
  getList: () => readonly string[],
  label: string
): (addr: string | undefined) => boolean {
  let compiledFor: readonly string[] | undefined;
  let compiled: (addr: string, i: number) => boolean = () => false;

  return (addr: string | undefined): boolean => {
    if (!addr || !isValidIp(addr)) return false;
    const list = getList();
    if (list !== compiledFor) {
      const valid = list.filter((entry) => {
        try {
          proxyaddr.compile([entry]);
          return true;
        } catch {
          logger.warn({ entry }, `ignoring unparseable ${label} entry`);
          return false;
        }
      });
      compiled = valid.length > 0 ? proxyaddr.compile(valid) : () => false;
      compiledFor = list;
    }
    return compiled(addr, 0);
  };
}

/**
 * Whether a socket peer is one of `trustedIps`.
 */
export const isTrustedIp = createIpMatcher(
  () => appConfig.api.trustedIps,
  'trusted IP'
);

/**
 * Whether a resolved request IP is listed in `rateLimits.exemptIps`.
 */
export const isRateLimitExemptIp = createIpMatcher(
  () => appConfig.rateLimits.exemptIps,
  'rate-limit exempt IP'
);

const isPrivateIp = (ip?: string) => {
  if (!ip) {
    return false;
  }
  return /^(10\.|(::ffff:)?127\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.|::1)/.test(
    ip
  );
};

export const ipMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const getIpFromHeaders = (req: Request) => {
    return (
      req.get('X-AIOStreams-User-IP') ||
      req.get('X-Client-IP') ||
      req.get('X-Forwarded-For')?.split(',')[0].trim() ||
      req.get('X-Real-IP') ||
      req.get('CF-Connecting-IP') ||
      req.get('True-Client-IP') ||
      req.get('X-Forwarded')?.split(',')[0].trim() ||
      req.get('Forwarded-For')?.split(',')[0].trim() ||
      req.ip
    );
  };

  const userIp = getIpFromHeaders(req);
  const requestIp = req.ip;
  req.userIp = isPrivateIp(userIp) || !isValidIp(userIp) ? undefined : userIp;
  req.requestIp = isValidIp(requestIp) ? requestIp : undefined;
  next();
};
