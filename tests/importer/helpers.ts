import { JSDOM } from 'jsdom';
import type { Block, ParsedDoc } from '@/features/importer/types';

/** The readers use the browser's own HTML and XML parsers. */
export function browserParts() {
  const w = new JSDOM('').window as unknown as { DOMParser: typeof DOMParser; XMLSerializer: typeof XMLSerializer };
  globalThis.DOMParser = w.DOMParser;
  globalThis.XMLSerializer = w.XMLSerializer;
}

export const bytes = (s: string) => new TextEncoder().encode(s);

/** The whole document as short lines, easy to compare: "#1 Title", "- item", "| a | b", "text". */
export function lines(d: ParsedDoc | undefined): string[] {
  const one = (b: Block): string[] => (b.t === 'h' ? [`#${b.level} ${b.text}`] : b.t === 'li' ? [`${'  '.repeat(b.depth)}-${b.mark ? ` ${b.mark}` : ''} ${b.text}`] : b.t === 'pic' ? [`[${b.ref}]`] : b.t === 'table' ? b.rows.map((r) => `| ${r.join(' | ')}`) : [b.text]);
  return (d?.units ?? []).flatMap((u) => u.blocks.flatMap(one));
}

export async function zipOf(files: Record<string, string | Uint8Array>): Promise<Uint8Array> {
  const JSZip = (await import('jszip')).default;
  const z = new JSZip();
  for (const [k, v] of Object.entries(files)) z.file(k, v);
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

/** A minimal tar archive. */
export function tarOf(files: Record<string, string>): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const [name, text] of Object.entries(files)) {
    const data = bytes(text);
    const h = new Uint8Array(512);
    h.set(bytes(name), 0);
    h.set(bytes('0000644\0'), 100);
    h.set(bytes(`${data.length.toString(8).padStart(11, '0')}\0`), 124);
    h.set(bytes('        '), 148);
    h[156] = 48;
    h.set(bytes('ustar\0' + '00'), 257);
    h.set(bytes(`${h.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0')}\0 `), 148);
    parts.push(h, data, new Uint8Array((512 - (data.length % 512)) % 512));
  }
  parts.push(new Uint8Array(1024));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** A small Kindle file: header record + text records, not compressed. */
export function mobiOf(title: string, html: string): Uint8Array {
  const text = bytes(html);
  const t = bytes(title);
  const rec0 = new Uint8Array(16 + 232 + t.length);
  const v = new DataView(rec0.buffer);
  v.setUint16(0, 1); v.setUint32(4, text.length); v.setUint16(8, 1); v.setUint16(10, 4096);
  rec0.set(bytes('MOBI'), 16); v.setUint32(20, 232); v.setUint32(24, 2); v.setUint32(28, 65001);
  v.setUint32(84, 248); v.setUint32(88, t.length); rec0.set(t, 248);
  const head = new Uint8Array(78 + 2 * 8 + 2);
  const hv = new DataView(head.buffer);
  head.set(bytes('Sample'), 0); head.set(bytes('BOOKMOBI'), 60); hv.setUint16(76, 2);
  hv.setUint32(78, head.length); hv.setUint32(86, head.length + rec0.length);
  const out = new Uint8Array(head.length + rec0.length + text.length);
  out.set(head, 0); out.set(rec0, head.length); out.set(text, head.length + rec0.length);
  return out;
}

/** A small PDF: every page is a list of lines. A page given as null is listed in the file but missing. */
export function pdfOf(pages: (string[] | null)[]): Uint8Array {
  const objects: string[] = [], at = (i: number) => 4 + i * 2;
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${at(i)} 0 R`).join(' ')}] >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  pages.forEach((p, i) => {
    if (!p) return;
    const text = `BT /F1 12 Tf 72 760 Td ${p.map((l) => `(${l.replace(/([()\\])/g, '\\$1')}) Tj 0 -22 Td`).join(' ')} ET`;
    objects[at(i)] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${at(i) + 1} 0 R >>`;
    objects[at(i) + 1] = `<< /Length ${text.length} >>\nstream\n${text}\nendstream`;
  });
  let out = '%PDF-1.4\n';
  const places: number[] = [];
  objects.forEach((o, i) => { places[i] = out.length; out += `${i} 0 obj\n${o}\nendobj\n`; });
  const table = out.length, size = 4 + pages.length * 2;
  out += `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let i = 1; i < size; i++) out += places[i] === undefined ? '0000000000 00000 f \n' : `${String(places[i]).padStart(10, '0')} 00000 n \n`;
  return bytes(`${out}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF`);
}

/** Damages the packed contents of one file inside a ZIP. */
export function breakPart(zip: Uint8Array, name: string): Uint8Array {
  const out = zip.slice(), want = bytes(name);
  for (let i = 0; i + 30 < out.length; i++) {
    if (out[i] !== 0x50 || out[i + 1] !== 0x4b || out[i + 2] !== 3 || out[i + 3] !== 4) continue;
    const length = out[i + 26] | (out[i + 27] << 8), extra = out[i + 28] | (out[i + 29] << 8);
    if (length !== want.length || !want.every((x, k) => out[i + 30 + k] === x)) continue;
    const from = i + 30 + length + extra;
    for (let k = 0; k < 24; k++) out[from + k] ^= 0xa5;
    return out;
  }
  throw new Error(`${name} is not in this ZIP`);
}
