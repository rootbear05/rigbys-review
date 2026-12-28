// A small typesetter for tests: sets lines of text on a page and hands them over the way the text recognition does, every letter
// with its box, how sure the reading was, and the coarse map of the ink.
//   "the state ¥~30 is"  a word the engine was only 30% sure of
//   "*normalized*"       printed bold
//   "states^13"          a small raised number behind the word
//   "what if {} is"      ink that the engine read nothing for
//   "{[|l}"              read as "[", but an "l" is printed there
import type { Glyph, ScanRow, ScanWord } from '@/features/importer/readers/ocr';
import { ScanStats, finishScan, readScanPage, type PageScan } from '@/features/importer/readers/scan';
import type { Line } from '@/features/importer/layout';
import { splitCuts } from '@/utils/cuts';

export const PX = { w: 1555, h: 2200, left: 280, right: 1360, size: 37, step: 45 };
const PT = { w: 595.22, h: 842 }, CELL = 8;

const wide = (c: string) => (/[.,;:'’!|]/.test(c) ? 0.14 : /[ijlftrI1()[\]]/.test(c) ? 0.24 : /[mwMW—–]/.test(c) ? 0.72 : /\p{Lu}|=/u.test(c) ? 0.6 : 0.42);
/** how far a letter reaches above and below the line, as a part of its size */
const reach = (c: string): [number, number] => (c === '.' ? [0.1, 0] : c === ',' ? [0.1, 0.12] : c === ';' ? [0.45, 0.12] : c === ':' ? [0.45, 0] : /['’"“”*]/.test(c) ? [0.7, -0.45] : /[()[\]|]/.test(c) ? [0.72, 0.18]
  : /[—–-]/.test(c) ? [0.27, -0.2] : c === '=' ? [0.35, -0.12] : /[gpqy]/.test(c) ? [0.45, 0.215] : c === 'j' ? [0.62, 0.21] : c === 't' ? [0.56, 0] : c === 'i' ? [0.62, 0] : /[bdfhkl\p{Lu}\d]/u.test(c) ? [0.67, 0] : [0.45, 0]);

interface Set { y: number; x?: number; size?: number; /** the last word stands at the right edge */ end?: string }
export interface Row { row: ScanRow; loose: [number, number, number, number][] }

export function row(text: string, o: Set): Row {
  const size = o.size ?? PX.size, words: ScanWord[] = [], loose: [number, number, number, number][] = [];
  let x = o.x ?? PX.left;
  const word = (raw: string) => {
    if (raw === '{}') { loose.push([x, o.y - size * 0.62, x + size * 0.6, o.y]); x += size * 0.85; return; }
    const other = /^\{(.)\|(.)\}$/su.exec(raw);
    const m = /^(\*?)(.*?)(\*?)([.,;:)]*)(?:~(\d+))?$/su.exec(other ? other[2] : raw)!, bold = !!m[1] && !!m[3];
    const body = bold ? m[2] + m[4] : m[1] + m[2] + m[3] + m[4], conf = m[5] ? Number(m[5]) : 96;
    const glyphs: Glyph[] = [];
    const from = x;
    let up = false;
    for (const c of body) {
      if (c === '^') { up = true; continue; }
      if (up && !/[\d*]/.test(c)) up = false;
      const s = up ? size * 0.6 : size, [a, b] = c === '*' && up ? [0.67, 0] : reach(c), base = up ? o.y - size * 0.3 : o.y, w = wide(c) * s;
      glyphs.push([c, conf, Math.round(x), Math.round(base - a * s), Math.round(x + w), Math.round(base + b * s)]);
      x += w + s * 0.05;
    }
    if (other) glyphs[0][0] = other[1];
    words.push({ text: glyphs.map((g) => g[0]).join(''), conf, x: from, y: Math.min(...glyphs.map((g) => g[3])), x2: glyphs.at(-1)![4], y2: Math.max(...glyphs.map((g) => g[5])), pen: size * (bold ? 0.15 : 0.095), glyphs });
    x += size * 0.27;
  };
  text.split(' ').filter(Boolean).forEach(word);
  if (o.end) { x = PX.right - [...o.end.replace(/~\d+$/, '')].reduce((n, c) => n + (wide(c) + 0.05) * size, 0); word(o.end); }
  return { row: { words, base: [words[0]?.x ?? x, o.y, words.at(-1)?.x2 ?? x, o.y], block: 0, para: 0 }, loose };
}

/** Lines below each other, from the top of the page; "" leaves a line empty. */
export function page(n: number, lines: (string | [string, Partial<Set>])[], top = 300): PageScan {
  const rows: Row[] = [];
  lines.forEach((l, i) => { const [t, o] = typeof l === 'string' ? [l, {}] : l; if (t || o.end) rows.push(row(t, { y: top + i * PX.step, ...o })); });
  const cols = Math.ceil(PX.w / CELL), ink = Array.from({ length: Math.ceil(PX.h / CELL) }, () => new Uint8Array(cols));
  const dark = (x: number, y: number, x2: number, y2: number) => { for (let q = Math.floor(y / CELL); q <= Math.floor((y2 - 1) / CELL); q++) for (let k = Math.floor(x / CELL); k <= Math.floor((x2 - 1) / CELL); k++) if (ink[q]) ink[q][k] = 5; };
  for (const r of rows) { for (const w of r.row.words) for (const g of w.glyphs) dark(g[2], g[3], g[4], g[5]); for (const b of r.loose) dark(...b); }
  return { page: n, w: PX.w, h: PX.h, pw: PT.w, ph: PT.h, cell: CELL, ink: ink.map((r) => String.fromCharCode(...r.map((v) => v + 48))), rows: rows.filter((r) => r.row.words.length).map((r) => r.row) };
}

const TALK = [
  'The wave function of a particle is a solution of the equation and it',
  'tells us what we know about the state of the particle at any time. When',
  'we measure the energy of the particle we find one of the values that the',
  'equation allows. The sum of two solutions is itself a solution, and every',
  'state can be written as a sum of states with a certain energy. This is the',
  'reason why the states with a certain energy are so important for us, where',
  'the potential does not depend on the time and the probability is constant.',
  '¥~30 =~70 Ae~20 +~60 Be~20 and E~50 =~70 hw~30 and T~40 =~60 1~50',
];
/** pages that teach the reader the words of the book, and that it is full of formulas */
export const talk = (from: number, n = 4) => Array.from({ length: n }, (_, i) => page(from + i, [...TALK, ...TALK]));

/** Reads some pages of one book. */
export function read(pages: PageScan[], more: PageScan[] = talk(900)): { page: number; lines: Line[]; notes: Line[] }[] {
  const stats = new ScanStats();
  [...pages, ...more].forEach((p) => stats.add(p));
  const out = pages.map((p) => ({ ...readScanPage(p, stats) }));
  finishScan(out);
  return out;
}
export const stats = (more: PageScan[] = talk(900)) => { const s = new ScanStats(); more.forEach((p) => s.add(p)); return s; };

/** cut-outs as ⟦what was read⟧, the place where a sentence runs into a formula as ⟪⟫ */
export const see = (s: string) => splitCuts(s.replaceAll('\uFFF9\uFFFA\uFFFB', '⟪⟫')).map((p) => (typeof p === 'string' ? p : `⟦${p.guess}⟧`)).join('');
/** the page in short: text lines as text, formulas and figures as "[2.4]" and "[figure]" */
export const lines = (p: { lines: Line[] }) => p.lines.map((l) => (l.pic ? (l.pic.eq !== undefined ? `[${l.pic.eq}]` : '[figure]') : see(l.text)));
