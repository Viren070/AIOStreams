import type { ByteRangeRequest } from '@aiostreams/core';

export function rangeBounds(range: ByteRangeRequest | undefined, size: number) {
  const start =
    range?.suffixLength !== undefined
      ? Math.max(0, size - range.suffixLength)
      : (range?.start ?? 0);
  const end =
    range?.suffixLength !== undefined
      ? size
      : Math.min(size, range?.endExclusive ?? size);
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end <= start
  ) {
    throw new Error('Unsatisfiable Plex file range.');
  }
  return { start, end };
}

export function verifiedRange(
  response: Response,
  start: number,
  end: number,
  size?: number
) {
  const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(
    response.headers.get('content-range') ?? ''
  );
  const total = Number(match?.[3]);
  const length = response.headers.get('content-length');
  if (
    response.status !== 206 ||
    !response.body ||
    Number(match?.[1]) !== start ||
    Number(match?.[2]) !== end - 1 ||
    !Number.isSafeInteger(total) ||
    total < end ||
    (size !== undefined && total !== size) ||
    (length !== null && Number(length) !== end - start) ||
    ![null, 'identity'].includes(response.headers.get('content-encoding'))
  )
    throw new Error('The source did not return the requested Plex file range.');
  return total;
}
