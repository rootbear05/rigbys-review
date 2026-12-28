// The container of old Office files (.doc, .ppt, .xls, .msg): a tiny file system inside one file. Every walk through
// its tables has an end, so a damaged one cannot send the app in circles.
import { CannotRead } from './types';

export interface OleFile {
  /** full paths, e.g. "Root Entry/WordDocument" */
  names: string[];
  /** a stream by its last name (first match) or full path */
  stream(name: string): Uint8Array | null;
}

const SIGN = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
export const isOle = (b: Uint8Array): boolean => SIGN.every((x, i) => b[i] === x);
const damaged = () => new CannotRead('This file is damaged: its contents could not be opened. Try saving it again.', 'damaged');

const STREAM = 2, ROOT = 5;

export function openOle(b: Uint8Array): OleFile {
  if (!isOle(b) || b.length < 1024) throw damaged();
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const int = (p: number): number => (p >= 0 && p + 4 <= b.length ? view.getInt32(p, true) : -1);
  const shift = view.getUint16(30, true), smallShift = view.getUint16(32, true);
  if ((shift !== 9 && shift !== 12) || smallShift < 4 || smallShift >= shift) throw damaged();
  const size = 1 << shift, slots = size >> 2, small = 1 << smallShift;
  const total = Math.max(0, Math.ceil(b.length / size) - 1);
  const at = (sector: number) => (sector + 1) * size;
  const real = (sector: number) => sector >= 0 && sector < total;

  // the big table says for every sector which one comes after it; first find the sectors it is stored in
  const table: number[] = [];
  for (let i = 0; i < 109; i++) { const s = int(76 + i * 4); if (real(s)) table.push(s); }
  const been = new Set<number>();
  for (let next = int(68); real(next) && !been.has(next); next = int(at(next) + size - 4)) {
    been.add(next);
    for (let i = 0; i < slots - 1; i++) { const s = int(at(next) + i * 4); if (real(s)) table.push(s); }
  }
  const after = (s: number): number => { const part = table[Math.floor(s / slots)]; return part === undefined ? -2 : int(at(part) + (s % slots) * 4); };

  /** the bytes of a chain of sectors, `length` at most */
  const collect = (start: number, length: number): Uint8Array => {
    const chain: number[] = [], most = Math.min(total, Math.ceil(length / size));
    for (let s = start; real(s) && chain.length < most; s = after(s)) chain.push(s);
    const out = new Uint8Array(Math.min(length, chain.length * size));
    chain.forEach((s, i) => { const part = b.subarray(at(s), Math.min(at(s) + size, at(s) + out.length - i * size)); out.set(part, i * size); });
    return out;
  };
  /** for parts that do not say how long they are */
  const collectAll = (start: number): Uint8Array => {
    const seen = new Set<number>();
    for (let s = start; real(s) && !seen.has(s); s = after(s)) seen.add(s);
    return collect(start, seen.size * size);
  };

  const dir = collectAll(int(48)), entries = Math.floor(dir.length / 128);
  if (!entries) throw damaged();
  const d = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
  const kind = (i: number) => dir[i * 128 + 66];
  const nameOf = (i: number): string => {
    const n = Math.min(31, Math.max(0, (d.getUint16(i * 128 + 64, true) >> 1) - 1));
    let s = '';
    for (let k = 0; k < n; k++) { const c = d.getUint16(i * 128 + k * 2, true); if (!c) break; s += String.fromCharCode(c); }
    return s;
  };

  // folders and files hang together as a tree: left and right neighbours, and the first thing inside
  const names: string[] = [], ids: number[] = [], done = new Uint8Array(entries);
  const add = (i: number, path: string) => { done[i] = 1; names.push(path); ids.push(i); };
  const todo: [number, string][] = [];
  add(0, 'Root Entry');
  todo.push([d.getInt32(76, true), 'Root Entry']);
  while (todo.length) {
    const [i, inside] = todo.pop()!;
    if (i < 0 || i >= entries || done[i] || !kind(i)) continue;
    const path = `${inside}/${nameOf(i)}`;
    add(i, path);
    todo.push([d.getInt32(i * 128 + 76, true), path], [d.getInt32(i * 128 + 72, true), inside], [d.getInt32(i * 128 + 68, true), inside]);
  }
  // with a broken tree the files are still in the list
  for (let i = 1; i < entries; i++) if (!done[i] && kind(i) === STREAM) add(i, `Root Entry/${nameOf(i)}`);

  // small files share one stream and have a table of their own
  const limit = Math.max(0, int(56));
  let shared: { bytes: Uint8Array; after: DataView } | null = null;
  const smallParts = () => {
    if (!shared) { const t = collectAll(int(60)); shared = { bytes: collect(d.getInt32(116, true), d.getUint32(120, true)), after: new DataView(t.buffer, t.byteOffset, t.byteLength) }; }
    return shared;
  };
  const content = (i: number): Uint8Array | null => {
    if (kind(i) !== STREAM && kind(i) !== ROOT) return null;
    const start = d.getInt32(i * 128 + 116, true), length = d.getUint32(i * 128 + 120, true);
    if (!i || length >= limit) return collect(start, length);
    const { bytes, after: next } = smallParts();
    const out = new Uint8Array(Math.min(length, bytes.length));
    let n = 0;
    for (let s = start; s >= 0 && s * small < bytes.length && n < out.length; s = (s + 1) * 4 <= next.byteLength ? next.getInt32(s * 4, true) : -2) {
      const part = bytes.subarray(s * small, Math.min((s + 1) * small, s * small + out.length - n));
      out.set(part, n);
      n += part.length;
    }
    return out.subarray(0, n);
  };
  return {
    names,
    stream(name) {
      const want = name.toLowerCase();
      let i = names.findIndex((n) => n.toLowerCase() === want || n.toLowerCase() === `root entry/${want}`);
      if (i < 0) i = names.findIndex((n) => n.toLowerCase().endsWith(`/${want}`));
      return i < 0 ? null : content(ids[i]);
    },
  };
}

export function oleNames(bytes: Uint8Array): string[] {
  try { return openOle(bytes).names; } catch { return []; }
}
