// E-books (.epub, .fb2, .mobi/.azw3) and XPS documents.
import type { Block, Card, ParsedDoc, Unit } from '../types';
import { CannotRead } from '../types';
import { clean, decodeText, letterCount } from '../textKit';
import { parasToUnits, type Para } from '../structure';
import { dropFurniture, linesToParas, markOutline, toLines, type Line, type Piece } from '../layout';
import { DAMAGED, openZip, resolvePath } from '../zip';
import { SHOWN, addPics, type FoundPic } from '../pics';
import { htmlToBlocks, parseHtml } from './html';
import { parseXml } from './office';

const deep = (n: Element | Document, name: string) => Array.from(n.getElementsByTagNameNS('*', name));
const at = (n: Element | undefined | null, name: string): string | null => {
  if (!n) return null;
  for (const a of Array.from(n.attributes)) if (a.localName === name) return a.value;
  return null;
};
const words = (blocks: Block[]) => blocks.reduce((n, b) => n + letterCount(b.t === 'pic' ? '' : 'text' in b ? b.text : b.rows.flat().join(' ')), 0);
/** Front and back matter nobody studies. */
const SKIP_CHAPTER = /^(cover|title ?page|copyright( page)?|contents|table of contents|toc|dedication|acknowledge?ments?|about the authors?|also by|index|half ?title|colophon|imprint)$/i;

export async function readEpub(bytes: Uint8Array): Promise<ParsedDoc> {
  const zip = await openZip(bytes);
  const enc = await zip.text('META-INF/encryption.xml');
  if (enc && /\.(x?html?|xml)["']/i.test(enc) && !/obfuscation|idpf\.org\/2008\/embedding/i.test(enc)) throw new CannotRead('This e-book is copy-protected (DRM), so its text cannot be read here.', 'locked');
  const box = await zip.text('META-INF/container.xml');
  const opf = (box && at(deep(parseXml(box), 'rootfile')[0], 'full-path')) || zip.names.find((n) => /\.opf$/i.test(n));
  if (!opf) throw new CannotRead('This e-book is damaged: its list of chapters is missing.', 'damaged');
  const pkg = parseXml(await zip.text(opf));
  const items = new Map(deep(pkg, 'item').map((i) => [at(i, 'id') ?? '', { href: resolvePath(opf, decodeURIComponent(at(i, 'href') ?? '')), type: at(i, 'media-type') ?? '', props: at(i, 'properties') ?? '' }]));
  const title = clean(deep(pkg, 'title')[0]?.textContent ?? '');

  // chapter names from the table of contents
  const names = new Map<string, string>();
  const ncx = [...items.values()].find((i) => /dtbncx/.test(i.type));
  if (ncx) for (const p of deep(parseXml(await zip.text(ncx.href) || '<x/>'), 'navPoint')) {
    const src = at(deep(p, 'content')[0], 'src') ?? '';
    const path = resolvePath(ncx.href, decodeURIComponent(src.split('#')[0]));
    if (!names.has(path)) names.set(path, clean(deep(p, 'text')[0]?.textContent ?? ''));
  }
  const nav = [...items.values()].find((i) => /\bnav\b/.test(i.props));
  if (nav) for (const a of Array.from(parseHtml(await zip.text(nav.href)).querySelectorAll('nav a'))) {
    const path = resolvePath(nav.href, decodeURIComponent((a.getAttribute('href') ?? '').split('#')[0]));
    if (!names.has(path)) names.set(path, clean(a.textContent ?? ''));
  }

  const units: Unit[] = [];
  const shown: FoundPic[] = [];
  const cards: Card[] = [];
  for (const ref of deep(pkg, 'itemref')) {
    const it = items.get(at(ref, 'idref') ?? '');
    if (!it || !/html|xml/.test(it.type) || at(ref, 'linear') === 'no' || it === nav) continue;
    const html = await zip.text(it.href);
    if (!html) continue;
    const doc = parseHtml(html.replace(/<\?xml[^>]*\?>/, '').replace(/<(title|script|style|a|div|p|span|i|b)\b([^>]*)\/>/gi, '<$1$2></$1>'));
    // leave a mark where each picture stands
    const files: string[] = [];
    for (const im of Array.from(doc.body.querySelectorAll('img, image'))) {
      const src = im.getAttribute('src') ?? im.getAttribute('xlink:href') ?? im.getAttribute('href') ?? '';
      const small = Number(im.getAttribute('width') ?? 999) < 90 || Number(im.getAttribute('height') ?? 999) < 60;
      if (!src || small || /^(data|https?):/i.test(src) || !SHOWN.test(src.split('#')[0])) continue;
      files.push(resolvePath(it.href, decodeURIComponent(src)));
      (im.localName === 'image' ? im.closest('svg') ?? im : im).replaceWith(doc.createTextNode(` §§${files.length - 1}§§ `));
    }
    const r = htmlToBlocks(doc.body);
    const here: { ref: string; after: number }[] = [];
    if (files.length) {
      r.blocks = r.blocks.filter((b, i) => {
        if (!('text' in b)) return true;
        for (const m of b.text.matchAll(/§§(\d+)§§/g)) here.push({ ref: `zip:${files[Number(m[1])]}`, after: i });
        b.text = clean(b.text.replace(/§§\d+§§/g, ' '));
        return !!b.text;
      });
    }
    if (words(r.blocks) < 20) continue;
    const label = names.get(it.href) || (r.blocks.find((b) => b.t === 'h') as { text: string } | undefined)?.text || '';
    if (SKIP_CHAPTER.test(label)) continue;
    const n = units.length + 1;
    if (label && !r.blocks.slice(0, 3).some((b) => b.t === 'h')) r.blocks.unshift({ t: 'h', level: 1, text: label });
    else { const h = r.blocks.slice(0, 3).find((b) => b.t === 'h'); const top = Math.min(...r.blocks.flatMap((b) => (b.t === 'h' ? [b.level] : [])), 6); if (h && h.t === 'h' && h.level === top) h.level = 1; }
    cards.push(...r.cards.map((c) => ({ ...c, unit: n })));
    units.push({ n, label: label || undefined, blocks: r.blocks });
    shown.push(...here.map((h) => ({ ...h, unit: n })));
  }
  if (!units.length) throw new CannotRead('No readable text was found in this e-book. It may be copy-protected or made of pictures.', 'empty');
  return { title: title || null, unitName: 'chapter', units: addPics(units, shown, 8), cards, warnings: [] };
}

export async function readFb2(bytes: Uint8Array): Promise<ParsedDoc> {
  let raw = bytes;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) { const z = await openZip(bytes); const book = await z.bytes(z.names.find((n) => /\.fb2$/i.test(n)) ?? ''); if (!book) throw new CannotRead(DAMAGED, 'damaged'); raw = book; }
  const enc = /encoding=["']([\w-]+)["']/i.exec(decodeText(raw.subarray(0, 200)))?.[1];
  const doc = parseXml(decodeText(raw, enc));
  const units: Unit[] = [];
  const line = (e: Element) => clean(e.textContent ?? '');
  for (const body of deep(doc, 'body')) {
    if (at(body, 'name')) continue; // notes
    const walk = (s: Element, depth: number, into: Block[]) => {
      for (const c of Array.from(s.children)) {
        const n = c.localName;
        if (n === 'title') { const t = clean(Array.from(c.children).map(line).join(' ')) || line(c); if (t) into.push({ t: 'h', level: Math.min(5, depth), text: t }); } else if (n === 'section') {
          if (depth === 1) { const b: Block[] = []; walk(c, 2, b); if (words(b) > 20) { b.forEach((x) => { if (x.t === 'h') x.level = Math.max(1, x.level - 1); }); units.push({ n: units.length + 1, label: (b.find((x) => x.t === 'h') as { text: string } | undefined)?.text, blocks: b }); } } else walk(c, depth + 1, into);
        } else if (n === 'subtitle') into.push({ t: 'h', level: 4, text: line(c) }); else if (n === 'table') { const rows = deep(c, 'tr').map((r) => Array.from(r.children).map(line)); if (rows.length) into.push({ t: 'table', rows }); } else if (n !== 'image' && n !== 'epigraph') { const t = line(c); if (t) into.push({ t: 'p', text: t }); }
      }
    };
    const own: Block[] = [];
    walk(body, 1, own);
    if (words(own) > 40) units.unshift({ n: 0, blocks: own });
  }
  units.forEach((u, i) => { u.n = i + 1; });
  if (!units.length) throw new CannotRead('No readable text was found in this e-book.', 'empty');
  return { title: clean(deep(doc, 'book-title')[0]?.textContent ?? '') || null, unitName: 'chapter', units, warnings: [] };
}

// ---------------- Kindle ----------------
function palmUnpack(d: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  while (i < d.length) {
    const c = d[i++];
    if (c === 0 || (c >= 9 && c <= 0x7f)) out.push(c);
    else if (c <= 8) { for (let k = 0; k < c && i < d.length; k++) out.push(d[i++]); } else if (c >= 0xc0) { out.push(0x20, c ^ 0x80); } else {
      const x = (c << 8) | (d[i++] ?? 0);
      const dist = (x >> 3) & 0x7ff, len = (x & 7) + 3;
      for (let k = 0; k < len; k++) out.push(out[out.length - dist] ?? 0x20);
    }
  }
  return Uint8Array.from(out);
}

export function readMobi(bytes: Uint8Array): ParsedDoc {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = v.getUint16(76);
  const rec = (i: number): Uint8Array => bytes.subarray(v.getUint32(78 + i * 8), i + 1 < count ? v.getUint32(78 + (i + 1) * 8) : bytes.length);
  const h = rec(0);
  const hv = new DataView(h.buffer, h.byteOffset, h.byteLength);
  const packing = hv.getUint16(0), texts = hv.getUint16(8);
  if (hv.getUint16(12) !== 0) throw new CannotRead('This Kindle book is copy-protected (DRM), so its text cannot be read here.', 'locked');
  if (packing !== 1 && packing !== 2) throw new CannotRead('This Kindle book uses a packing that cannot be read here. Convert it to EPUB (Calibre does this for free), then import the EPUB.');
  const mobi = h.length > 20 && String.fromCharCode(...h.subarray(16, 20)) === 'MOBI';
  const size = mobi ? hv.getUint32(20) : 0;
  const utf8 = mobi && hv.getUint32(28) === 65001;
  const flags = mobi && size >= 228 && h.length > 244 ? hv.getUint16(242) : 0;
  const dec = new TextDecoder(utf8 ? 'utf-8' : 'windows-1252');
  const parts: Uint8Array[] = [];
  for (let i = 1; i <= texts && i < count; i++) {
    let d = rec(i);
    // each record may end with extra index data
    let end = d.length;
    for (let f = flags >> 1; f; f >>= 1) { if (!(f & 1)) continue; let n = 0, shift = 0; for (let k = end - 1; k >= 0 && shift < 28; k--) { n |= (d[k] & 0x7f) << shift; shift += 7; if (d[k] & 0x80) break; } end -= n; }
    if (flags & 1) end -= (d[end - 1] & 3) + 1;
    d = d.subarray(0, Math.max(0, end));
    parts.push(packing === 2 ? palmUnpack(d) : d);
  }
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  const html = dec.decode(all);
  let title = '';
  if (mobi && h.length > 92) { const from = hv.getUint32(84), len = hv.getUint32(88); if (from + len <= h.length && len < 400) title = clean(dec.decode(h.subarray(from, from + len))); }
  const units: Unit[] = [];
  for (const piece of html.split(/<mbp:pagebreak[^>]*>|(?=<html[\s>])/i)) {
    if (!piece.trim()) continue;
    const { blocks } = htmlToBlocks(parseHtml(piece.replace(/<\/?mbp:[^>]*>/gi, '')).body);
    if (words(blocks) < 20) continue;
    const label = (blocks.slice(0, 4).find((b) => b.t === 'h') as { text: string } | undefined)?.text;
    if (label && SKIP_CHAPTER.test(label)) continue;
    units.push({ n: units.length + 1, label, blocks });
  }
  if (!units.length) throw new CannotRead('No readable text was found in this Kindle book.', 'empty');
  return { title: title || null, unitName: units.length > 1 ? 'chapter' : 'section', units, warnings: [] };
}

// ---------------- XPS ----------------
type Matrix = [number, number, number, number, number, number];
const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5],
];
const matrix = (s: string | null): Matrix => { const v = (s ?? '').split(/[,\s]+/).map(Number); return v.length === 6 && v.every(Number.isFinite) ? (v as Matrix) : [1, 0, 0, 1, 0, 0]; };

export async function readXps(bytes: Uint8Array): Promise<ParsedDoc> {
  const zip = await openZip(bytes);
  const order: string[] = [];
  for (const f of zip.names.filter((n) => /\.fdoc$/i.test(n))) for (const p of deep(parseXml(await zip.text(f)), 'PageContent')) order.push(resolvePath(f, at(p, 'Source') ?? ''));
  const pages = order.length ? order : zip.names.filter((n) => /\.fpage$/i.test(n)).sort((a, b) => Number(a.match(/(\d+)\.fpage/i)?.[1] ?? 0) - Number(b.match(/(\d+)\.fpage/i)?.[1] ?? 0));
  const raw: { page: number; width: number; height: number; pieces: (Piece & { font: string })[] }[] = [];
  const letters = new Map<string, number>();
  for (const [i, path] of pages.entries()) {
    const root = parseXml(await zip.text(path) || '<x/>').documentElement;
    const height = Number(at(root, 'Height') ?? 1056), width = Number(at(root, 'Width') ?? 816);
    const pieces: (Piece & { font: string })[] = [];
    const walk = (e: Element, m: Matrix) => {
      for (const c of Array.from(e.children)) {
        const own = at(c, 'RenderTransform') ?? at(deep(c, 'MatrixTransform').find((x) => x.parentElement?.parentElement === c), 'Matrix');
        const now = own ? times(matrix(own), m) : m;
        if (c.localName === 'Glyphs') {
          const str = (at(c, 'UnicodeString') ?? '').replace(/^\{\}/, '');
          if (!str) continue;
          const x = Number(at(c, 'OriginX') ?? 0), y = Number(at(c, 'OriginY') ?? 0);
          const size = Number(at(c, 'FontRenderingEmSize') ?? 12) * Math.hypot(now[2], now[3]);
          // each glyph may give its own width, in hundredths of the font size
          const adv = (at(c, 'Indices') ?? '').split(';').map((g) => Number(g.split(',')[1])).filter((n) => Number.isFinite(n) && n > 0);
          const w = (adv.length > str.length * 0.6 ? adv.reduce((a, b) => a + b, 0) / 100 : str.length * 0.5) * size;
          pieces.push({ str, x: x * now[0] + y * now[2] + now[4], y: height - (x * now[1] + y * now[3] + now[5]), w, size, bold: /bold/i.test(at(c, 'StyleSimulations') ?? ''), font: at(c, 'FontUri') ?? '' });
        } else walk(c, now);
      }
    };
    walk(root, [1, 0, 0, 1, 0, 0]);
    // widths are often only a guess, but real spaces are always written: close the small gaps in between
    pieces.forEach((q, k) => { const next = pieces[k + 1]; if (next && Math.abs(next.y - q.y) < q.size * 0.6 && next.x > q.x && Math.abs(next.x - (q.x + q.w)) < q.size * 1.1) q.w = next.x - q.x; });
    for (const q of pieces) letters.set(q.font, (letters.get(q.font) ?? 0) + letterCount(q.str));
    raw.push({ page: i + 1, width, height, pieces });
  }
  // fonts have no names here: whatever is not in the usual font is emphasised
  const usual = [...letters].sort((a, b) => b[1] - a[1])[0]?.[0];
  const out: { page: number; lines: Line[]; width: number; height: number }[] = raw.map((p) => ({ page: p.page, width: p.width, height: p.height, lines: toLines({ ...p, pieces: p.pieces.map((q) => ({ ...q, bold: q.bold || (q.font !== usual && letterCount(q.str) > 1) })) }) }));
  dropFurniture(out);
  const paras: Para[] = linesToParas(out.flatMap((p) => p.lines));
  markOutline(paras);
  const units = [...parasToUnits(paras).entries()].sort((a, b) => a[0] - b[0]).map(([n, blocks]) => ({ n, blocks }));
  if (!units.length) throw new CannotRead('No readable text was found in this XPS document.', 'empty');
  return { title: null, unitName: 'page', units, warnings: [] };
}
