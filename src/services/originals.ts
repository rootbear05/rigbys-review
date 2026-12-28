// The files the student added are kept as they are, on this device only: a reviewer can then show the page a question
// comes from, be read again after an update, and open the file in its own program.
// Desktop: <app data>\materials\imports. Browser and phone: IndexedDB. Files found in the student's own folder are not
// copied; they are read from where they are.
import type { DocumentRow } from '@/types';
import { metaOf } from '@/utils/cite';
import { desktop, isTauri } from './platform';

const DIR = 'materials\\imports';
const safe = (name: string) => name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim().slice(-90) || 'file';
/** the bytes of the file looked at last: opening several pages of one file reads it once */
let last: { ref: string; bytes: Uint8Array } | null = null;

const refOf = (doc: Pick<DocumentRow, 'path' | 'meta'>): string | null => metaOf(doc).original ?? (/^(?:import:|bundled\/)/.test(doc.path) ? null : doc.path);

/** Returns where the copy is, to be stored with the document. */
export async function keepOriginal(hash: string, name: string, bytes: Uint8Array): Promise<string> {
  if (isTauri()) {
    const ref = `${DIR}\\${hash.slice(0, 12)}-${safe(name)}`;
    await desktop.writeFile(`${await desktop.appDataDir()}\\${ref}`, bytes);
    return `app:${ref}`;
  }
  const { set } = await import('idb-keyval');
  await set(`studyverse-original:${hash}`, bytes);
  return `idb:${hash}`;
}

async function pathOf(ref: string): Promise<string | null> {
  if (!isTauri() || ref.startsWith('idb:')) return null;
  return ref.startsWith('app:') ? `${await desktop.appDataDir()}\\${ref.slice(4)}` : ref;
}

export async function loadOriginal(doc: Pick<DocumentRow, 'path' | 'meta'>): Promise<Uint8Array | null> {
  const ref = refOf(doc);
  if (!ref) return null;
  if (last?.ref === ref) return last.bytes;
  try {
    let bytes: Uint8Array | null = null;
    if (ref.startsWith('idb:')) { const { get } = await import('idb-keyval'); bytes = (await get<Uint8Array>(`studyverse-original:${ref.slice(4)}`)) ?? null; } else {
      const path = await pathOf(ref);
      bytes = path && (await desktop.pathExists(path)) ? await desktop.readFile(path) : null;
    }
    if (bytes) last = { ref, bytes };
    return bytes;
  } catch { return null; }
}

/** the real place of the file on this computer, if it has one */
export async function originalPath(doc: Pick<DocumentRow, 'path' | 'meta'>): Promise<string | null> {
  const ref = refOf(doc);
  const path = ref ? await pathOf(ref) : null;
  return path && (await desktop.pathExists(path)) ? path : null;
}

/** Removes the app's own copy. A file in the student's folder is never touched. */
export async function dropOriginal(ref: string | undefined): Promise<void> {
  if (!ref) return;
  if (last?.ref === ref) last = null;
  try {
    if (ref.startsWith('idb:')) { const { del } = await import('idb-keyval'); await del(`studyverse-original:${ref.slice(4)}`); } else if (ref.startsWith('app:')) { const p = await pathOf(ref); if (p) await desktop.removeOwnFile(p); }
  } catch (e) { console.warn('the copy of the file could not be removed', e); }
}

/** pdf.js and others take the buffer they are given: hand out a copy */
export const copyOf = (b: Uint8Array) => b.slice();
