import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHttpRangeReader } from './http-range.js';

type Call = { url: string; headers: Record<string, string>; ip?: string };

function fakeRequest(responses: (() => Response)[], calls: Call[] = []) {
  return {
    calls,
    request: async (
      url: string,
      options: { headers: Record<string, string>; forwardIp?: string }
    ) => {
      calls.push({ url, headers: options.headers, ip: options.forwardIp });
      return responses[Math.min(calls.length, responses.length) - 1]!();
    },
  };
}

const ok = (bytes: number[]) => () =>
  new Response(new Uint8Array(bytes), { status: 206 });
const status = (code: number) => () => new Response('x', { status: code });

describe('http range reader', () => {
  it('sendsRangeHeader', async () => {
    const { request, calls } = fakeRequest([ok([1, 2, 3])]);
    const reader = createHttpRangeReader('https://rd.test/file.mkv', {
      request,
      clientIp: '1.2.3.4',
    });
    const bytes = await reader.read(100, 3);
    assert.deepEqual([...bytes], [1, 2, 3]);
    assert.equal(calls[0]!.headers.Range, 'bytes=100-102');
    assert.equal(calls[0]!.ip, '1.2.3.4');
  });

  it('retriesThenSucceeds', async () => {
    const { request, calls } = fakeRequest([status(503), status(502), ok([9])]);
    const reader = createHttpRangeReader('https://rd.test/file.mkv', {
      request,
      backoffMs: 0,
    });
    assert.deepEqual([...(await reader.read(0, 1))], [9]);
    assert.equal(calls.length, 3);
  });

  it('rejectsOn404AfterRetries', async () => {
    const { request, calls } = fakeRequest([status(404)]);
    const reader = createHttpRangeReader('https://rd.test/file.mkv', {
      request,
      backoffMs: 0,
    });
    await assert.rejects(
      () => reader.read(0, 1),
      (e: Error) => {
        assert.match(e.message, /404/);
        assert.ok(!e.message.includes('rd.test'));
        return true;
      }
    );
    assert.equal(calls.length, 4);
  });

  it('slicesWhenServerIgnoresRange', async () => {
    const { request } = fakeRequest([
      () => new Response(new Uint8Array([0, 1, 2, 3, 4]), { status: 200 }),
    ]);
    const reader = createHttpRangeReader('https://rd.test/file.mkv', {
      request,
    });
    assert.deepEqual([...(await reader.read(2, 2))], [2, 3]);
  });

  it('stopsReadingAfterEnoughBytesWhenServerIgnoresRange', async () => {
    let cancelled = false;
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(4).fill(pulled));
      },
      cancel() {
        cancelled = true;
      },
    });
    const { request } = fakeRequest([
      () => new Response(body, { status: 200 }),
    ]);
    const reader = createHttpRangeReader('https://rd.test/file.mkv', {
      request,
    });
    assert.deepEqual([...(await reader.read(5, 2))], [2, 2]);
    assert.equal(cancelled, true);
    assert.ok(pulled < 5);
  });

  it('rejectsDeepReadWhenServerIgnoresRange', async () => {
    let pulled = 0;
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(1024));
      },
      cancel() {
        cancelled = true;
      },
    });
    const { request, calls } = fakeRequest([
      () => new Response(body, { status: 200 }),
    ]);
    const reader = createHttpRangeReader('https://rd.test/file.mkv', {
      request,
      backoffMs: 0,
    });
    await assert.rejects(() => reader.read(10 * 1024 * 1024, 16), /Range/);
    assert.equal(calls.length, 1);
    assert.equal(cancelled, true);
    assert.ok(pulled < 5);
  });

  it('returnsWindowWithinCapWhenServerIgnoresRange', async () => {
    const data = Uint8Array.from({ length: 200_000 }, (_, i) => i % 251);
    const { request } = fakeRequest([
      () => new Response(data, { status: 200 }),
    ]);
    const reader = createHttpRangeReader('https://rd.test/file.mkv', {
      request,
    });
    assert.deepEqual(
      [...(await reader.read(150_000, 10))],
      [...data.subarray(150_000, 150_010)]
    );
  });

  it('discardsTheBodyOfAFailedResponse', async () => {
    let cancelled = 0;
    const failing = () =>
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            controller.enqueue(new Uint8Array(1024));
          },
          cancel() {
            cancelled++;
          },
        }),
        { status: 503 }
      );
    const { request, calls } = fakeRequest([failing, ok([7])]);
    const reader = createHttpRangeReader('https://rd.test/file.mkv', {
      request,
      backoffMs: 0,
    });
    assert.deepEqual([...(await reader.read(0, 1))], [7]);
    assert.equal(calls.length, 2);
    assert.equal(cancelled, 1);
  });
});
