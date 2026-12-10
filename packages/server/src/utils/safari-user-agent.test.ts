import { describe, expect, it } from 'vitest';
import { isRemuxBrowser } from './safari-user-agent.js';

describe('remux browser detection', () => {
  it.each([
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
  ])('accepts Safari: %s', (agent) => {
    expect(isRemuxBrowser(agent)).toBe(true);
  });

  it.each([
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/130.0 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 FxiOS/130.0 Mobile/15E148 Safari/605.1.15',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 EdgiOS/130.0 Mobile/15E148 Safari/605.1.15',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
  ])('accepts other WebKit browsers on iPhone: %s', (agent) => {
    expect(isRemuxBrowser(agent)).toBe(true);
  });

  it.each([
    'Mozilla/5.0 (Macintosh) Chrome/130.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh) Edg/130.0 Version/18.0 Safari/604.1',
    'Mozilla/5.0 (Macintosh) OPR/130.0 Version/18.0 Safari/604.1',
    'Mozilla/5.0 (Android) Version/18.0 Safari/604.1',
    'Infuse/8.0 AppleTV/18.0',
    'Stremio/5.0',
    'Mozilla/5.0 (AppleTV) Version/18.0 Safari/604.1',
    'Infuse/8.0 (iPhone)',
    '',
  ])('bypasses non-Safari clients: %s', (agent) => {
    expect(isRemuxBrowser(agent)).toBe(false);
  });
});
