// ZIP containers (Word, PowerPoint, e-books, Anki decks and plain ZIP folders).
import { CannotRead } from './types';
import { decodeText } from './textKit';

export interface ZipFile {
  names: string[];
  has(path: string): boolean;
  /** text of an entry, '' when it is missing or damaged */
  text(path: string): Promise<string>;
  /** null when it is missing or damaged */
  bytes(path: string): Promise<Uint8Array | null>;
  /** the entries that were asked for but could not be unpacked */
  broken: Set<string>;
}

export const DAMAGED = 'This file is damaged: it could not be unpacked. Try downloading or saving it again.';
const lost = new WeakMap<Uint8Array, Set<string>>();
/** Was a part of this file missing when it was read? One bad picture must not cost the whole text, but the student should know. */
export const partsLost = (b: Uint8Array): boolean => !!lost.get(b)?.size;

/** Unpacked size limit, so a hostile "zip bomb" cannot fill the memory. */
const MAX_UNPACKED = 1024 * 1024 * 1024;

const u16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u32 = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

function directory(b: Uint8Array): { name: string; size: number; encrypted: boolean }[] | null {
  // the directory is at the end of the file; its position is in a small record before the comment
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_600); i--) {
    if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 5 && b[i + 3] === 6) { end = i; break; }
  }
  if (end < 0) return null;
  let p = u32(b, end + 16);
  const out: { name: string; size: number; encrypted: boolean }[] = [];
  const count = u16(b, end + 10);
  for (let k = 0; (k < count || count === 0xffff) && p + 46 <= b.length; k++) {
    if (u32(b, p) !== 0x02014b50) break;
    const nameLen = u16(b, p + 28);
    out.push({ name: decodeText(b.subarray(p + 46, p + 46 + nameLen)), size: u32(b, p + 24), encrypted: (u16(b, p + 8) & 1) === 1 });
    p += 46 + nameLen + u16(b, p + 30) + u16(b, p + 32);
  }
  return out.length ? out : null;
}

export async function zipNames(b: Uint8Array): Promise<string[] | null> {
  return directory(b)?.map((e) => e.name) ?? null;
}

export function zipIsLocked(b: Uint8Array): boolean {
  return directory(b)?.some((e) => e.encrypted) ?? false;
}

export async function openZip(b: Uint8Array): Promise<ZipFile> {
  const entries = directory(b);
  if (entries) {
    if (entries.some((e) => e.encrypted)) throw new CannotRead('This ZIP folder is locked with a password. Unzip it first, then import the files inside.', 'locked');
    if (entries.reduce((n, e) => n + (e.size === 0xffffffff ? 0 : e.size), 0) > MAX_UNPACKED) throw new CannotRead('This folder is too big to open here (over 1 GB unpacked). Import the files you need one by one.');
  }
  const JSZip = (await import('jszip')).default;
  let zip: Awaited<ReturnType<typeof JSZip.loadAsync>>;
  try { zip = await JSZip.loadAsync(b); } catch { throw new CannotRead(DAMAGED, 'damaged'); }
  const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
  // some programs write paths with backslashes or a different case
  const lookup = new Map(names.map((n) => [n.replace(/\\/g, '/').replace(/^\//, '').toLowerCase(), n]));
  const find = (p: string) => zip.files[p] ?? zip.files[lookup.get(p.replace(/^\//, '').toLowerCase()) ?? ''];
  const broken = new Set<string>();
  lost.set(b, broken);
  const bytes = async (p: string) => {
    const f = find(p);
    if (!f) return null;
    try { return await f.async('uint8array'); } catch { broken.add(f.name); return null; }
  };
  return {
    names, broken,
    has: (p) => !!find(p),
    bytes,
    text: async (p) => { const x = await bytes(p); return x ? decodeText(x) : ''; },
  };
}

/** The same ZIP with everything unpacked, without its broken parts, for libraries that bring their own unpacking (and may never come back from a damaged file). */
export async function plainZip(b: Uint8Array, without: RegExp): Promise<Uint8Array> {
  const zip = await openZip(b);
  const JSZip = (await import('jszip')).default;
  const out = new JSZip();
  for (const n of zip.names) {
    if (without.test(n)) continue;
    const part = await zip.bytes(n);
    if (part) out.file(n, part);
  }
  return out.generateAsync({ type: 'uint8array', compression: 'STORE' });
}

/** "ppt/slides/slide1.xml" + "../media/a.png" → "ppt/media/a.png" */
export function resolvePath(from: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = from.split('/').slice(0, -1);
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

/** A Word or PowerPoint document saved as one ".xml" file holds the same parts as the ZIP version. */
export async function fromFlatPackage(xml: string): Promise<Uint8Array | null> {
  if (!xml.slice(0, 3000).includes('schemas.microsoft.com/office/2006/xmlPackage')) return null;
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  let n = 0;
  for (const part of Array.from(doc.getElementsByTagNameNS('*', 'part'))) {
    const name = (part.getAttribute('pkg:name') ?? '').replace(/^\//, '');
    const data = part.firstElementChild;
    if (!name || !data) continue;
    if (data.localName === 'xmlData' && data.firstElementChild) { zip.file(name, new XMLSerializer().serializeToString(data.firstElementChild)); n++; } else if (data.localName === 'binaryData') zip.file(name, (data.textContent ?? '').replace(/\s+/g, ''), { base64: true });
  }
  return n ? zip.generateAsync({ type: 'uint8array' }) : null;
}
