import type { Socket } from 'node:net';
import type { EngineProgram } from './client.js';
import { onEngineMessage } from './program.js';

/** A player's request whose socket goes to the program, and what to hear about it. */
export interface HandOff {
  program: EngineProgram;
  /** The program's path that answers it. */
  path: string;
  /** Headers the response carries. */
  extra?: [string, string][];
  /** Bytes sent so far, and where the latest request started. */
  progress?(bytes: number, start: number): void;
  /** The connection ended, having sent `bytes`. */
  closed(bytes: number): void;
}

interface Handed {
  plan: HandOff;
  bytes: number;
}

const handed = new Map<string, Handed>();
let serial = 0;

onEngineMessage((message) => {
  if (message.type === 'exited') {
    for (const [id, h] of handed) {
      if (h.plan.program === message.program) {
        handed.delete(id);
        h.plan.closed(h.bytes);
      }
    }
    return;
  }
  const id = String(message.id);
  const h = handed.get(id);
  if (!h) return;
  if (message.type === 'progress') {
    h.bytes = Number(message.bytes);
    h.plan.progress?.(h.bytes, Number(message.start));
  } else if (message.type === 'closed') {
    handed.delete(id);
    h.plan.closed(Number(message.bytes));
  }
});

/**
 * Gives the program a player's socket with the request read from it; the
 * program answers that request and closes the connection. Returns the
 * stream's id, or undefined when the socket can't go (encrypted, or the
 * program has no channel), so the caller serves it itself.
 */
export function handOff(
  socket: Socket,
  request: { method: string; headers: [string, string][] },
  plan: HandOff
): string | undefined {
  // Only a plain TCP socket's descriptor carries the connection.
  if ('encrypted' in socket || !plan.program.child.connected) return undefined;
  const id = `${process.pid}-${++serial}`;
  handed.set(id, { plan, bytes: 0 });
  plan.program.handOff(
    socket,
    {
      id,
      path: plan.path,
      method: request.method,
      headers: request.headers,
      extra: plan.extra ?? [],
    },
    (err) => {
      if (err) {
        handed.delete(id);
        plan.closed(0);
      }
      // The descriptor is the program's now; this frees what Node kept of it.
      socket.destroy();
    }
  );
  return id;
}

/** Ends a handed stream, as a session killed from the dashboard is. */
export function stopHanded(program: EngineProgram, id: string): void {
  if (program.child.connected) program.child.send({ type: 'stop', id });
}
