import type { RangeRead } from '..';
import { ask } from './bridge';

let requests = 0;

function bytesOf(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export const readRange: RangeRead = (url, headers, start, length) => {
  const request = String(++requests);
  return ask(
    { type: 'read-range', request, url, headers, start, length },
    'range-read',
    { timeoutMs: 20_000, matches: (m) => m.request === request }
  )
    .then(({ size, data }) =>
      size && data !== null ? { bytes: bytesOf(data), size } : null
    )
    .catch(() => null);
};
