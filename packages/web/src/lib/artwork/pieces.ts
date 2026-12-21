export function atOnce<T>(work: Generator<void, T>): T {
  let piece = work.next();
  while (!piece.done) piece = work.next();
  return piece.value;
}

export async function inPieces<T>(work: Generator<void, T>): Promise<T> {
  let piece = work.next();
  while (!piece.done) {
    await new Promise((resume) => setTimeout(resume));
    piece = work.next();
  }
  return piece.value;
}
