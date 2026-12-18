import { readAll, type ByteReader } from '@/lib/byte-reader';

interface FontName {
  id: number;
  platform: number;
  language: number;
  name: string;
}

const WINDOWS = 3;
const US_ENGLISH = 0x409;

async function nameRecords(
  reader: ByteReader,
  font: { at: number; size: number }
): Promise<FontName[]> {
  const top = await readAll(reader, font.at, Math.min(font.size, 4096));
  const at = async (offset: number, length: number) =>
    offset + length <= top.length
      ? top.subarray(offset, offset + length)
      : readAll(reader, font.at + offset, Math.min(length, font.size - offset));
  const view = (bytes: Uint8Array) =>
    new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (top.length < 12) return [];
  const first = view(top);
  const faces =
    first.getUint32(0) === 0x74746366
      ? Array.from({ length: Math.min(first.getUint32(8), 16) }, (_, i) =>
          first.getUint32(12 + i * 4)
        )
      : [0];
  const records: FontName[] = [];
  for (const face of faces) {
    const counts = await at(face, 12);
    if (counts.length < 12) continue;
    const tables = view(counts).getUint16(4);
    const directory = view(await at(face + 12, tables * 16));
    for (let i = 0; i < tables && (i + 1) * 16 <= directory.byteLength; i++) {
      if (directory.getUint32(i * 16) !== 0x6e616d65) continue;
      const offset = directory.getUint32(i * 16 + 8);
      const length = Math.min(directory.getUint32(i * 16 + 12), 256 * 1024);
      const table = await at(offset, length);
      const data = view(table);
      if (table.length < 6) break;
      const count = data.getUint16(2);
      const strings = data.getUint16(4);
      for (let r = 0; r < count && 6 + (r + 1) * 12 <= table.length; r++) {
        const row = 6 + r * 12;
        const platform = data.getUint16(row);
        const language = data.getUint16(row + 4);
        const id = data.getUint16(row + 6);
        if (![1, 4, 6, 16].includes(id)) continue;
        const size = data.getUint16(row + 8);
        const from = strings + data.getUint16(row + 10);
        const bytes = table.subarray(from, from + size);
        let name = '';
        if (platform === 0 || platform === WINDOWS) {
          for (let c = 0; c + 1 < bytes.length; c += 2)
            name += String.fromCharCode((bytes[c] << 8) | bytes[c + 1]);
        } else if (platform === 1) {
          name = String.fromCharCode(...bytes);
        }
        name = name.trim();
        if (name) records.push({ id, platform, language, name });
      }
      break;
    }
  }
  return records;
}

/** Family, full and PostScript names from the name table, lower case. */
export async function fontNames(
  reader: ByteReader,
  font: { at: number; size: number }
): Promise<string[]> {
  const records = await nameRecords(reader, font);
  return Array.from(new Set(records.map((r) => r.name.toLowerCase())));
}

/** Windows' full name, the one libass reads, else a family name; in English where it has one. */
export async function fontFullName(
  reader: ByteReader,
  font: { at: number; size: number }
): Promise<string | undefined> {
  const records = await nameRecords(reader, font);
  const windows = records.filter((r) => r.platform === WINDOWS);
  const named = (id: number) =>
    windows.find((r) => r.id === id && r.language === US_ENGLISH) ??
    windows.find((r) => r.id === id);
  return (named(4) ?? named(1) ?? records.find((r) => r.id === 1))?.name;
}
