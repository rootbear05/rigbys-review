// Reads the album cover embedded in a local music file: ID3v2 (MP3), FLAC picture blocks and MP4/M4A "covr".
// Only the file's own bytes are read; nothing is looked up online.

export interface Cover { mime: string; data: Uint8Array }

const MAX_SCAN = 24 * 1024 * 1024;

function ascii(b: Uint8Array, at: number, len: number) {
  let s = '';
  for (let i = 0; i < len && at + i < b.length; i++) s += String.fromCharCode(b[at + i]);
  return s;
}
const u32 = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const syncsafe = (b: Uint8Array, i: number) => ((b[i] & 0x7f) << 21) | ((b[i + 1] & 0x7f) << 14) | ((b[i + 2] & 0x7f) << 7) | (b[i + 3] & 0x7f);

function sniffMime(d: Uint8Array, fallback = 'image/jpeg') {
  if (d[0] === 0x89 && d[1] === 0x50) return 'image/png';
  if (d[0] === 0xff && d[1] === 0xd8) return 'image/jpeg';
  if (ascii(d, 0, 4) === 'RIFF') return 'image/webp';
  if (ascii(d, 0, 3) === 'GIF') return 'image/gif';
  return fallback;
}

/** Skip a text string in the given ID3 encoding (0/3 end with one 0 byte, 1/2 with two). */
function skipText(b: Uint8Array, i: number, end: number, enc: number) {
  if (enc === 1 || enc === 2) {
    while (i + 1 < end && !(b[i] === 0 && b[i + 1] === 0)) i += 2;
    return i + 2;
  }
  while (i < end && b[i] !== 0) i++;
  return i + 1;
}

function id3(b: Uint8Array): Cover | null {
  if (ascii(b, 0, 3) !== 'ID3') return null;
  const ver = b[3];
  const flags = b[5];
  const size = syncsafe(b, 6);
  let i = 10;
  const end = Math.min(b.length, 10 + size);
  if (flags & 0x40 && ver >= 3) i += ver === 4 ? syncsafe(b, i) : u32(b, i) + 4; // extended header
  const idLen = ver === 2 ? 3 : 4;
  const head = ver === 2 ? 6 : 10;
  while (i + head < end) {
    const id = ascii(b, i, idLen);
    if (!/^[A-Z0-9]+$/.test(id)) break;
    const fsize = ver === 2 ? (b[i + 3] << 16) | (b[i + 4] << 8) | b[i + 5] : ver === 4 ? syncsafe(b, i + 4) : u32(b, i + 4);
    const start = i + head, fend = Math.min(end, start + fsize);
    if (fsize <= 0) break;
    if (id === 'APIC' || id === 'PIC') {
      const enc = b[start];
      let j = start + 1, mime = '';
      if (id === 'PIC') { const fmt = ascii(b, j, 3).toLowerCase(); mime = fmt === 'png' ? 'image/png' : 'image/jpeg'; j += 3; }
      else { const m0 = j; while (j < fend && b[j] !== 0) j++; mime = ascii(b, m0, j - m0); j++; }
      j++; // picture type
      j = skipText(b, j, fend, enc);
      if (j < fend) { const data = b.slice(j, fend); return { mime: sniffMime(data, mime || 'image/jpeg'), data }; }
    }
    i = fend;
  }
  return null;
}

function flac(b: Uint8Array): Cover | null {
  if (ascii(b, 0, 4) !== 'fLaC') return null;
  let i = 4;
  while (i + 4 <= b.length) {
    const last = b[i] & 0x80, type = b[i] & 0x7f;
    const len = (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3];
    const s = i + 4;
    if (type === 6 && s + 32 < b.length) {
      let j = s + 4;
      const mlen = u32(b, j); j += 4; const mime = ascii(b, j, mlen); j += mlen;
      const dlen = u32(b, j); j += 4 + dlen + 16;
      const plen = u32(b, j); j += 4;
      if (j + plen <= b.length) { const data = b.slice(j, j + plen); return { mime: sniffMime(data, mime), data }; }
    }
    if (last) break;
    i = s + len;
  }
  return null;
}

function mp4(b: Uint8Array): Cover | null {
  if (ascii(b, 4, 4) !== 'ftyp') return null;
  // walk moov > udta > meta > ilst > covr > data
  const find = (from: number, to: number, path: string[]): Cover | null => {
    let i = from;
    while (i + 8 <= to) {
      let size = u32(b, i);
      const type = ascii(b, i + 4, 4);
      let head = 8;
      if (size === 1) { size = u32(b, i + 12); head = 16; }
      if (size === 0) size = to - i;
      if (size < head) return null;
      const end = Math.min(to, i + size);
      if (type === path[0]) {
        if (path.length === 1) {

          const ds = i + head + 8; // after the header: 4 bytes type flags + 4 bytes locale
          if (ds < end) { const data = b.slice(ds, end); return { mime: sniffMime(data), data }; }
          return null;
        }
        const inner = type === 'meta' ? i + head + 4 : i + head;
        const r = find(inner, end, path.slice(1));
        if (r) return r;
      }
      i = end;
    }
    return null;
  };
  return find(0, b.length, ['moov', 'udta', 'meta', 'ilst', 'covr', 'data']);
}

export function extractCover(bytes: Uint8Array): Cover | null {
  const b = bytes.length > MAX_SCAN ? bytes.subarray(0, MAX_SCAN) : bytes;
  try { return id3(b) ?? flac(b) ?? mp4(b); } catch { return null; }
}
