import { t } from '@lingui/core/macro';
import { memoryReader } from '@/lib/byte-reader';
import { fileStore } from '@/lib/file-store';
import type { Host } from '@/lib/hosts';
import { settings } from '@/lib/settings';
import { fontFullName } from './font-names';

/** The one font file a device keeps for subtitles. */
interface FontFile {
  name: string;
  data: ArrayBuffer;
}

type AppFonts = Host['subtitleFont'];

export const FONT_FILE_TYPES = ['.ttf', '.otf'];
const MAX_BYTES = 20 * 1024 * 1024;
const FAMILY = 'subtitle-font-file';

const files = fileStore<FontFile>('aiostreams-web-subtitle-font', 'fonts');
let face: Promise<FontFace | null> | null = null;

/** Loads the font file into the page the first time it is asked for. */
export function loadFontFile(): Promise<FontFace | null> {
  face ??= files
    .all()
    .then(async ([file]) => {
      if (!file) return null;
      const next = await loaded(file.data);
      document.fonts.add(next);
      return next;
    })
    .catch(() => null);
  return face;
}

export function fontFileFamily(): string {
  void loadFontFile();
  return `"${FAMILY}", sans-serif`;
}

const loaded = (data: ArrayBuffer) => new FontFace(FAMILY, data).load();

async function show(next: FontFace | null) {
  const shown = await face;
  if (shown) document.fonts.delete(shown);
  if (next) document.fonts.add(next);
  face = Promise.resolve(next);
}

/** In place of the last, for the app's player too; subtitles then draw in it. */
export async function addFontFile(picked: File, app: AppFonts): Promise<void> {
  const type = picked.name.slice(picked.name.lastIndexOf('.')).toLowerCase();
  if (!FONT_FILE_TYPES.includes(type))
    throw new Error(t`Only .ttf and .otf fonts can be added`);
  if (picked.size > MAX_BYTES) throw new Error(t`That file is too big`);
  const data = await picked.arrayBuffer();
  const bytes = new Uint8Array(data);
  const name = await fontFullName(memoryReader(bytes), {
    at: 0,
    size: bytes.length,
  });
  const next = name ? await loaded(data).catch(() => null) : null;
  if (!name || !next) throw new Error(t`That file is not a font`);
  await app?.({ name, data });
  await files.change((store) => {
    store.clear();
    store.put({ name, data } satisfies FontFile);
  });
  await show(next);
  settings.subtitle.fontFile.write(name);
  settings.subtitle.font.write('file');
}

export async function removeFontFile(app: AppFonts): Promise<void> {
  await app?.(null);
  await files.change((store) => store.clear());
  await show(null);
  settings.subtitle.fontFile.write('');
}
