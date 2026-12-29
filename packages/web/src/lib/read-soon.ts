type Read = () => (() => void) | undefined;

const reads: Read[] = [];

/**
 * Runs `read` in the next frame with every other, and only then what each gives
 * back, as a read after a write lays the page out again.
 */
export function readSoon(read: Read): void {
  if (!reads.length)
    requestAnimationFrame(() => {
      const writes = reads.splice(0).map((one) => one());
      for (const write of writes) write?.();
    });
  reads.push(read);
}
