import {
  packDeflated,
  packInfo,
  rememberUnpacked,
  unseenInfos,
} from '../db/repositories/media-info-codec.js';
import { nextTurn, turnSpent } from '../utils/turns.js';
import { offload } from './index.js';
import { join, unjoin } from './jobs.js';

/** Fewer than this are handled faster than they can be handed over. */
const MIN_RECORDS = 8;

/** Unpacks stored records in the worker, so `unpackInfo` finds them ready. */
export async function warmInfos(
  values: (string | Uint8Array)[]
): Promise<void> {
  const unseen = unseenInfos(values);
  if (unseen.size < MIN_RECORDS) return;
  const texts = await offload('inflateRecords', join([...unseen.values()]));
  if (!texts) return;
  let at = 0;
  for (const key of unseen.keys()) rememberUnpacked(key, texts[at++]);
}

export async function packInfos(texts: string[]): Promise<Buffer[]> {
  const deflated =
    texts.length >= MIN_RECORDS
      ? await offload('deflateRecords', texts)
      : undefined;
  if (deflated) return unjoin(deflated).map(packDeflated);
  const packed: Buffer[] = [];
  for (const text of texts) {
    if (turnSpent()) await nextTurn();
    packed.push(packInfo(text));
  }
  return packed;
}
