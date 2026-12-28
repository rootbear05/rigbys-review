// Rebuilds lines, paragraphs, lists, tables and headings from text that is only a set of positioned
// pieces (PDF and XPS pages, recognised photos). Works in points, with y growing upwards like in a PDF.
import { noBlank, startsExamLine } from './exam';
import { titleCuts } from '@/utils/cuts';
import { BULLET, NUMBERED, clean, joinWrapped, letterCount, stripBullet, toSub, toSuper, wordCount } from './textKit';
import { NAMED_HEAD, OUTLINE_HEAD, bodySize, titleLike, type Para } from './structure';

export interface Piece { str: string; x: number; y: number; w: number; size: number; bold: boolean }
export interface Cell { x: number; x2: number; text: string }
export interface Line {
  text: string; x: number; x2: number; y: number; size: number; bold: boolean; keys: string[]; page: number;
  /** parts separated by a wide gap (table cells, columns) */
  cells: Cell[];
  /** every piece with its position, to split a line again at a column border */
  segs?: Cell[];
  /** a rule across the page stands under it */
  rule?: boolean;
  /** measured on a picture of the page: sizes are only about right */
  scan?: boolean;
  /** not text but a piece of the page: a formula on its own line (eq: its number, or '') or a figure (alt: its caption) */
  pic?: { ref: string; alt?: string; eq?: string; say?: string; /** the same piece with the number at its right */ wide?: string };
}
export interface PageText { page: number; width: number; height: number; pieces: Piece[] }
export interface PageLines { page: number; lines: Line[]; width: number; height: number }

/** Pieces of one page → lines, with powers and subscripts recognised by their size and height. */
export function toLines(p: PageText): Line[] {
  const lines: Line[] = [];
  let parts: Piece[] = [];
  const seen = new Set<string>();
  const finish = () => {
    if (!parts.length) return;
    // the main size and baseline of the line come from most of its letters
    const by = new Map<string, { n: number; size: number; y: number }>();
    for (const q of parts) { const k = `${Math.round(q.size * 2)}|${Math.round(q.y)}`; const e = by.get(k) ?? { n: 0, size: q.size, y: q.y }; e.n += q.str.trim().length * q.size; by.set(k, e); }
    const main = [...by.values()].sort((a, b) => b.n - a.n)[0];
    let text = '', end = parts[0].x, bold = 0, chars = 0;
    const keys: string[] = [];
    const cells: Cell[] = [{ x: parts[0].x, x2: parts[0].x, text: '' }];
    const segs: Cell[] = [];
    for (const q of parts) {
      let s = q.str;
      const small = q.size < main.size * 0.86;
      const lift = q.y - main.y;
      if (small && lift > main.size * 0.12) s = toSuper(s); else if (small && lift < -main.size * 0.06) s = toSub(s);
      const gap = q.x - end;
      const wide = gap > main.size * 1.6 && text.trim() !== '';
      let joint = '';
      if (wide) { cells.push({ x: q.x, x2: q.x, text: '' }); text += '\t'; } else if (gap > main.size * 0.16 && text && !/\s$/.test(text) && !/^\s/.test(s)) joint = ' ';
      const letters = letterCount(s);
      chars += letters; if (q.bold) bold += letters;
      if (q.bold && letters) {
        const last = keys[keys.length - 1];
        keys.push(last && clean(text).endsWith(clean(last)) ? `${keys.pop()!}${/\s$/.test(text) || joint ? ' ' : ''}${s}` : s);
      }
      text += joint + s;
      const cell = cells[cells.length - 1];
      cell.text += joint + s; cell.x2 = q.x + q.w;
      segs.push({ x: q.x, x2: q.x + q.w, text: joint + s });
      end = Math.max(end, q.x + q.w);
    }
    const plain = clean(text);
    if (plain) {
      const whole = chars > 0 && bold >= chars * 0.95;
      const tidy = cells.map((c) => ({ ...c, text: clean(c.text) })).filter((c) => c.text);
      lines.push({
        text: tidy.length > 1 ? tidy.map((c) => c.text).join('\t') : plain, x: parts[0].x, x2: end, y: main.y, size: main.size, bold: whole,
        keys: whole ? [] : keys.map((k) => clean(k).replace(/^[•\-–\s]+|[:;,.\s]+$/g, '')).filter((k) => k.length > 2 && k.length < 60 && letterCount(k) > 2),
        cells: tidy, segs, page: p.page,
      });
    }
    parts = [];
  };
  let blank = false;
  for (const q of p.pieces) {
    // blank pieces can be as wide as the page (tabs, justified text): only remember that there was a space
    if (!q.str.trim()) { if (q.str) blank = true; continue; }
    // shadows and outlines draw the same word twice in the same place
    const key = `${q.str}|${Math.round(q.x / 2)}|${Math.round(q.y / 2)}`;
    if (q.str.trim().length > 1) { if (seen.has(key)) continue; seen.add(key); }
    const last = parts[parts.length - 1];
    if (last) {
      const near = parts.slice(-6);
      const big = Math.max(q.size, ...near.map((x) => x.size));
      const ref = parts.reduce((a, b) => (b.size > a.size ? b : a), parts[0]);
      const dy = Math.abs(q.y - ref.y);
      const end = Math.max(...parts.slice(-3).map((x) => x.x + x.w));
      const other = q.size < ref.size * 0.86 || ref.size < q.size * 0.86;
      if (!(dy < big * (other ? 0.62 : 0.3) && q.x > end - big * 1.2 && q.x >= last.x - big * 0.5)) finish();
    }
    parts.push(blank && parts.length && !/^\s/.test(q.str) ? { ...q, str: ` ${q.str}` } : q);
    blank = false;
  }
  finish();
  return lines;
}

const numbersOut = (s: string) => s.replace(/\d+/g, '#').toLowerCase();
const isPageNumber = (s: string) => /^(page\s*)?[-–|\s]*\d{1,4}[-–|\s]*(of\s*\d+|\/\s*\d+)?\s*(\|?\s*page)?$/i.test(s) || /^\d+\s*\|\s*p\s*a\s*g\s*e$/i.test(s);

/** Drops page numbers and the headers and footers that repeat on most pages. */
export function dropFurniture(pages: { lines: Line[]; height: number }[]): void {
  const n = pages.length;
  const count = new Map<string, number>();
  // (a formula or figure has no text of its own, so all of them would look the same)
  const said = (p: { lines: Line[] }) => p.lines.filter((l) => !l.pic);
  for (const p of pages) for (const k of new Set(said(p).map((l) => `${numbersOut(l.text)}|${Math.round(l.y / 12)}`))) count.set(k, (count.get(k) ?? 0) + 1);
  const loose = new Map<string, number>();
  for (const p of pages) for (const k of new Set(said(p).map((l) => numbersOut(l.text)))) loose.set(k, (loose.get(k) ?? 0) + 1);
  for (const p of pages) {
    const top = Math.max(...p.lines.map((l) => l.size), 0);
    p.lines = p.lines.filter((l) => {
      if (l.pic) return true;
      const edge = l.y > p.height * 0.9 || l.y < p.height * 0.1;
      if (isPageNumber(l.text) && (edge || l.size < 12) && l.size < top * 1.01) return false;
      const same = count.get(`${numbersOut(l.text)}|${Math.round(l.y / 12)}`) ?? 0;
      const any = loose.get(numbersOut(l.text)) ?? 0;
      // the biggest line of a page is its title, even when many pages share it
      if (l.size >= top * 0.99 && l.size > 15) return true;
      if (n >= 3 && edge && same >= Math.max(3, n * 0.4)) return false;
      if (n >= 4 && any >= Math.max(4, n * 0.6) && l.text.length < 90) return false;
      return true;
    });
  }
}

/**
 * Slides often carry the name of their part in the same small spot ("Foundations", then "Hydrocarbons").
 * Takes those lines out and returns the part each page belongs to.
 */
export function pullSections(pages: PageLines[]): Map<number, string> {
  const spots = new Map<string, { page: number; line: Line }[]>();
  for (const p of pages) {
    const top = Math.max(...p.lines.map((l) => l.size), 0);
    for (const l of p.lines) {
      if (l.size > top * 0.72 || l.cells.length > 1 || wordCount(l.text) > 9 || letterCount(l.text) < 4 || /[.!?;:=]$/.test(l.text)) continue;
      const k = `${Math.round(l.y / 3)}|${Math.round(l.size)}`;
      if (!spots.has(k)) spots.set(k, []);
      spots.get(k)!.push({ page: p.page, line: l });
    }
  }
  let best: { page: number; line: Line }[] = [];
  for (const found of spots.values()) {
    const texts = found.map((x) => x.line.text.toLowerCase());
    const kinds = new Set(texts).size;
    const runs = texts.filter((t, i) => t !== texts[i - 1]).length;
    const again = texts.filter((t, i) => texts.indexOf(t) !== i).length;
    if (new Set(found.map((x) => x.page)).size < found.length || found.length < Math.max(5, pages.length * 0.5) || kinds < 2 || runs > kinds * 1.5 + 1 || again < found.length * 0.5) continue;
    if (found.length > best.length) best = found;
  }
  const out = new Map<number, string>();
  for (const { page, line } of best) { out.set(page, line.text); const p = pages.find((x) => x.page === page)!; p.lines = p.lines.filter((l) => l !== line); }
  return out;
}

/** Pages made like slides: wide, with few words. */
export function isDeck(pages: PageLines[]): boolean {
  if (!pages.length) return false;
  const wordy = pages.reduce((n, p) => n + p.lines.reduce((m, l) => m + wordCount(l.text), 0), 0) / pages.length;
  return pages.filter((p) => p.width > p.height * 1.15).length > pages.length * 0.6 && wordy < 220;
}

// ---------------- tables ----------------
interface Frag extends Cell { y: number; size: number; col: number }

/** Cuts a line at the column borders; null when a word runs across one (then it is normal text). */
function cut(l: Line, borders: number[]): Frag[] | null {
  const segs = l.segs ?? l.cells;
  const out: Frag[] = [];
  for (const s of segs) {
    let col = 0;
    while (col < borders.length && s.x >= borders[col]) col++;
    if (col < borders.length && s.x2 > borders[col] + l.size * 1.2) return null;
    const last = out[out.length - 1];
    if (last && last.col === col) { last.text += s.text; last.x2 = s.x2; } else out.push({ x: s.x, x2: s.x2, text: s.text, y: l.y, size: l.size, col });
  }
  return out.map((f) => ({ ...f, text: clean(f.text) })).filter((f) => f.text);
}

function tryTable(lines: Line[], i: number, borders: number[]): { rows: string[][]; next: number; full: number } | null {
  const head = lines[i];
  const frags: Frag[] = [];
  let k = i, low = head.y;
  for (; k < lines.length; k++) {
    const l = lines[k];
    if (l.page !== head.page || l.y > head.y + head.size * 0.7 || low - l.y > Math.max(l.size, head.size) * 4.6) break;
    if (l.size > head.size * 1.5) break;
    const f = cut(l, borders);
    if (!f || !f.length) break;
    if (f.length === 1 && f[0].col === 0 && (BULLET.test(l.text) || (l.text.length > 70 && low - l.y > l.size * 1.9))) break;
    frags.push(...f);
    low = Math.min(low, l.y);
  }
  const cols = borders.length + 1;
  const sorted = [...frags].sort((a, b) => b.y - a.y || a.x - b.x);
  const levels: Frag[][] = [];
  for (const f of sorted) { const last = levels[levels.length - 1]; if (last && last[0].y - f.y <= f.size * 0.38) last.push(f); else levels.push([f]); }
  // when some lines are clearly closer together, those are the wrapped lines inside a cell
  const gaps = levels.slice(1).map((l, q) => (levels[q][levels[q].length - 1].y - l[0].y) / l[0].size);
  const least = Math.min(...gaps), most = Math.max(...gaps);
  const split = gaps.length > 1 && least < 1.5 && most > least * 1.35 ? (least + most) / 2 : 0;
  const rows: Frag[][] = [];
  levels.forEach((level, q) => {
    const gap = q ? gaps[q - 1] : Infinity;
    const own = new Set(level.map((f) => f.col));
    const fresh = !q || (split ? gap > split : gap > 1.62 || (own.has(0) && own.size >= 2 && gap > 0.85));
    if (fresh) rows.push([...level]); else rows[rows.length - 1].push(...level);
  });
  const grid = rows.map((r) => Array.from({ length: cols }, (_, c) => r.filter((f) => f.col === c).reduce((t, f) => joinWrapped(t, f.text), '')));
  const full = grid.filter((r) => r.filter(Boolean).length >= 2).length;
  if (grid.length < 2 || (grid.length < 3 && cols < 3)) return null;
  if (full < grid.length * 0.7) return null;
  // choices of a quiz typed in columns are not a table
  if (grid.flat().filter((c) => /^\(?[a-eA-E][.)]\s/.test(c)).length > grid.length * 0.5) return null;
  if (grid.flat().filter((c) => NUMBERED.test(c)).length > grid.length * 0.9) return null;
  return { rows: grid, next: k, full };
}

/** A line with several cells may be the first row of a table. */
function tableAt(lines: Line[], i: number): { rows: string[][]; next: number } | null {
  const c = lines[i].cells;
  if (c.length < 2 || c.length > 14) return null;
  const s = lines[i].size;
  // cells may line up with the start of their title, or sit centred under it
  const left = tryTable(lines, i, c.slice(1).map((x) => x.x - s * 1.1));
  const middle = tryTable(lines, i, c.slice(1).map((x, k) => (c[k].x2 + x.x) / 2));
  const best = !left ? middle : !middle ? left : middle.full > left.full ? middle : left;
  if (!best) {
    // column titles centred over cells that start at the left: let the next line set the columns
    const below = lines[i + 1];
    if (!below || below.page !== lines[i].page || below.cells.length !== c.length || lines[i].y - below.y > s * 3.6 || c.some((x) => x.text.length > 40 || /[.;:]$/.test(x.text))) return null;
    const t = tableAt(lines, i + 1);
    return t && t.rows[0].length === c.length ? { rows: [c.map((x) => x.text), ...t.rows], next: t.next } : null;
  }
  // two columns of running text: the rows are only wrapped lines
  const longish = best.rows.filter((r) => r.length === 2 && r.every((x) => x.length > 28)).length;
  if (best.rows.length > 5 && longish > best.rows.length * 0.6) return null;
  // a paragraph with one wide gap in every line: the text runs on from cell to cell and from row to row
  const two = best.rows.filter((r) => r.length === 2 && r.every((x) => x.length > 20));
  const goesOn = (t: string) => /^[(“"]?[\p{Ll}\uFFF9]/u.test(t);
  if (two.length >= 2 && two.length > best.rows.length * 0.6 && two.filter((r) => goesOn(r[1])).length >= two.length * 0.8 && two.slice(1).filter((r) => goesOn(r[0])).length >= (two.length - 1) * 0.8) return null;
  // bullets inside cells and columns that only hold dashes say nothing
  const rows = best.rows.map((r) => r.map((c) => stripBullet(c) || (/^[-–—:=]$/.test(c) ? c : '')));
  const keep = rows[0].map((_, c) => rows.some((r) => r[c] && !/^[-–—:=]$/.test(r[c])));
  if (keep.filter(Boolean).length < 2) return null;
  return { rows: rows.map((r) => r.filter((_, c) => keep[c])), next: best.next };
}

// ---------------- paragraphs ----------------
const ends = (s: string) => /[.!?:;]["”’)\]]?$/.test(s) && !/\b(e\.g|i\.e|vs|etc|Dr|Mr|Mrs|Ms|St|No|Fig|Eq|al|Jr|Sr|Engr|Prof)\.$/i.test(s);
const before = (m: string) => (m === 'ii' ? 'i' : m === 'iii' ? 'ii' : m === 'iv' ? 'iii' : /\d/.test(m) ? String(Number(m) - 1) : String.fromCharCode(m.charCodeAt(0) - 1));
const caps = (s: string) => letterCount(s) >= 6 && s === s.toUpperCase();
/** "Problem 2.4", "Example 3", "Theorem 1.2" at the start of a line, with something after it */
const NAMED_START = /^(?:problem|exercise|example|question|theorem|definition|lemma|corollary|proposition|activity|case)\s+\d+(?:[.-]\d+)*\b[.:]?(?:\s+[\p{Lu}(“"\uFFF9]|$)/iu;

/** Lines of the whole file → paragraphs, list items and tables with their font size, ready for heading detection. */
export function linesToParas(lines: Line[], deck = false): Para[] {
  const body = bodySize(lines.map((l) => ({ text: l.text, size: l.size })));
  const paras: (Para & { last: Line; first: Line; at: number })[] = [];
  const edge = (l: Line) => (l.cells.length > 1 ? l.cells[0].x2 : l.x2);

  // the usual distance between two lines of one paragraph, learnt from lines that surely continue
  const sure: number[] = [];
  for (let k = 1; k < lines.length; k++) {
    const a = lines[k - 1], b = lines[k];
    const g = (a.y - b.y) / a.size;
    if (a.page === b.page && g > 0.8 && g < 2.2 && Math.abs(a.size - b.size) < 0.6 && /^\p{Ll}/u.test(b.text) && !ends(a.text)) sure.push(g);
  }
  sure.sort((a, b) => a - b);
  const wrapGap = sure.length >= 4 ? sure[Math.floor(sure.length / 2)] : 1.25;

  // the right edge of the text block each line belongs to
  const right = new Array<number>(lines.length).fill(0);
  for (let a = 0; a < lines.length;) {
    let b = a, max = edge(lines[a]);
    while (b + 1 < lines.length && !lines[a].pic && !lines[b + 1].pic && lines[b + 1].page === lines[a].page && Math.abs(lines[b + 1].size - lines[a].size) < 1 && lines[b].y - lines[b + 1].y > 0 && lines[b].y - lines[b + 1].y < lines[a].size * 2.6 && Math.abs(lines[b + 1].x - lines[a].x) < lines[a].size * 5) { b++; max = Math.max(max, edge(lines[b])); }
    for (let k = a; k <= b; k++) right[k] = max;
    a = b + 1;
  }

  // the left edge of the text on each page
  const left = new Map<number, number>();
  for (const l of lines) if (!l.pic && l.cells.length === 1 && l.text.length > 40) left.set(l.page, Math.min(left.get(l.page) ?? Infinity, l.x));
  // a figure in the middle of a paragraph waits until the paragraph is over
  const waiting: typeof paras = [];
  const put = (...list: typeof paras) => { paras.push(...waiting.splice(0), ...list); };

  for (let i = 0; i < lines.length; i++) {
    const art = lines[i].pic;
    if (art) {
      const p = { text: '', block: { t: 'pic' as const, ref: art.ref, ...(art.alt !== undefined ? { alt: art.alt } : {}), ...(art.eq !== undefined ? { eq: art.eq, say: art.say ?? '' } : {}) }, size: lines[i].size, unit: lines[i].page, first: lines[i], last: lines[i], at: i };
      const prev = paras[paras.length - 1];
      if (art.eq === undefined && prev && !prev.block && !ends(prev.text) && prev.text.length > 50) waiting.push(p); else if (art.eq !== undefined && waiting.length) paras.push(p); else put(p);
      continue;
    }
    const t = tableAt(lines, i);
    // steps typed as a table: "1 | Set n = 6", "2 | Calculate …"
    if (t && t.rows[0].length === 2) {
      let steps = 0;
      while (steps < t.rows.length && t.rows[steps][0].replace(/[.)]$/, '') === String(steps + 1) && letterCount(t.rows[steps][1]) > 2) steps++;
      if (steps > 1 && steps >= t.rows.length - 2) {
        const l0 = lines[i];
        t.rows.forEach((r, k) => put({ text: k < steps ? `${k + 1}. ${r[1]}` : r.join(' '), keys: [], size: l0.size, bold: false, unit: l0.page, first: l0, last: lines[t.next - 1], at: t.next - 1 }));
        i = t.next - 1; continue;
      }
    }
    if (t) { put({ text: '', block: { t: 'table', rows: t.rows }, size: lines[t.next - 1].size, unit: lines[i].page, first: lines[i], last: lines[t.next - 1], at: t.next - 1 }); i = t.next - 1; continue; }
    const l = lines[i];
    const prev = paras[paras.length - 1];
    const lead = l.cells[0].text;
    // "conduct.      NaCl crystal": the end of a paragraph next to a picture caption
    if (l.cells.length > 1 && prev && !prev.block && !ends(prev.text) && /^\p{Ll}/u.test(lead) && prev.last.page === l.page && prev.last.y - l.y < l.size * 1.95 && prev.last.y > l.y) {
      prev.text = joinWrapped(prev.text, lead); prev.last = l; prev.at = i;
      for (const c of l.cells.slice(1)) put({ text: c.text, size: l.size, bold: l.bold, unit: l.page, first: l, last: l, at: i });
      continue;
    }
    const pair = l.cells.length === 2 && lead.length < 40 && !/[.:)\]–—-]$/.test(lead) && !NUMBERED.test(l.text) && !BULLET.test(l.text) && /^[\p{L}“"(]/u.test(l.cells[1].text) && letterCount(lead) > 1;
    const text = noBlank(l.text.replace(/\t/g, pair ? ' – ' : ' '));
    // two columns of exercises: "a) 8 + 3    d) 8 + 9"
    if (l.cells.length > 1 && l.cells.every((c) => NUMBERED.test(c.text))) {
      for (const c of l.cells) put({ text: c.text, keys: [], size: l.size, bold: l.bold, unit: l.page, first: l, last: { ...l, x: c.x, x2: c.x2, cells: [c] }, at: i });
      continue;
    }
    // "calculate (a) the edge length and / (b) the radius": the sentence only goes on
    const inner = /^\(([b-h]|[2-9]|ii|iii|iv)\)\s/.exec(text);
    const goesOn = !!inner && !!prev && !prev.block && !ends(prev.text) && prev.last.page === l.page && prev.text.indexOf(`(${before(inner[1])})`) > 0;
    // "Problem 2.4 Show that …" begins a new paragraph, "… as in / Problem 2.4 …" does not
    const named = NAMED_START.test(text) && (!prev || !!prev.block || ends(prev.text) || prev.last.page !== l.page || (prev.last.y - l.y) / l.size > wrapGap * 1.3);
    // how this line stands to the one before it
    const p = prev && !prev.block ? prev.last : l;
    const g = (p.y - l.y) / Math.max(p.size, l.size);
    const near = p.page === l.page && g > -0.1 && g < 1.95;
    const snug = near && g <= wrapGap * 1.16 + 0.03;
    const word = (text.split(' ')[0].length / Math.max(1, text.length)) * (edge(l) - l.x);
    const wasFull = !!prev && edge(p) + word + p.size * 0.3 > right[prev.at] - p.size * 0.2;
    const lower = /^[\p{Ll}(,;]/u.test(text) || /^[₀-₉⁰-⁹]/.test(text);
    const open = !!prev && !ends(prev.text);
    const off = Math.abs(p.size - l.size);
    // "… is given by the / Lorentz force law:", "… solutions to the time-independent / Schrödinger equation: For …"
    const hangs = open && prev.text.length > 40 && HANGS.test(prev.text);
    const sameSize = off < Math.max(0.6, p.size * 0.06) || (!!l.scan && open && off < p.size * 0.25 && (lower || (snug && (hangs || (wasFull && letterCount(text) > 24)))));
    // "… and I find it to be at the point / C. Question: Where was it": a letter or number that begins a line by chance
    const tag = /^\(?([A-Za-z]|\d{1,3})[.)]\s/.exec(text)?.[1];
    const chance = !!tag && !!prev && !prev.block && open && snug && wasFull && sameSize && p.bold === l.bold && prev.text.length > 50 && !/^[1ai]$/i.test(tag) && l.x < (left.get(l.page) ?? 0) + l.size * 0.6
      && !paras.slice(-12).some((x) => new RegExp(`(?:^|\\s)\\(?${before(tag)}[.)]`).test(x.text));
    const starts = !goesOn && !chance && (named || BULLET.test(text) || NUMBERED.test(text) || /^\d{1,3}[.)]$/.test(text) || startsExamLine(text));
    if (prev && !prev.block && !starts) {
      const style = sameSize && p.bold === l.bold;
      const alone = /^\d{1,3}[.)]$/.test(prev.text); // "2." on its own: its text comes next
      const heading = caps(text) && !caps(prev.text);
      const label = !(hangs && snug) && /^\p{Lu}[\p{L} &/-]{2,34}:\s/u.test(text); // "Significance: …" starts a new point
      const newPoint = (deck && !open && !lower) || label || heading;
      const mixed = sameSize && p.bold !== l.bold && lower && open && prev.text.length > 45;
      const title = style && near && p.size > body * 1.14 && prev.text.length + text.length < 130 && !/[.!?:]$/.test(prev.text) && !NAMED_HEAD.test(text) && caps(text) === caps(prev.text);
      if (alone && p.page === l.page && g < 1.95 && g > -0.5) { prev.text = `${prev.text} ${text}`; prev.last = l; prev.at = i; prev.bold = l.bold; prev.size = l.size; prev.keys = l.keys; continue; }
      if ((goesOn && near) || (style && near && lower && open) || (style && snug && (wasFull || hangs) && !newPoint) || mixed || title) {
        prev.text = joinWrapped(prev.text, text);
        prev.keys = [...(prev.keys ?? []), ...l.keys];
        prev.last = l; prev.at = i;
        continue;
      }
      // a paragraph can continue on the next page, also with a name or a formula: its first line is not indented there
      const flush = wasFull && !label && !heading && l.x < (left.get(l.page) ?? 0) + l.size * 0.6;
      if (p.page !== l.page && !deck && style && (lower || flush) && open && prev.text.length > 50) { prev.text = joinWrapped(prev.text, text); prev.keys = [...(prev.keys ?? []), ...l.keys]; prev.last = l; prev.at = i; continue; }
    }
    const depth = starts && prev?.list ? Math.max(0, Math.min(3, Math.round((l.x - (prev.first.x - prev.list.depth * 14)) / 18))) : 0;
    put({ text, keys: l.keys, size: l.size, bold: l.bold, list: BULLET.test(text) ? { depth } : undefined, unit: l.page, first: l, last: l, at: i });
  }
  put();
  return byLetter(numbered(axisOut(paras.map(({ first: _f, last, at: _a, ...p }) => (last.rule ? { ...p, closed: true } : p)).filter((p) => p.block || stripBullet(p.text)))));
}

/** nobody ends a line for good with one of these */
const HANGS = /(?:^|\s)(?:the|an?|of|to|in|on|by|for|from|with|at|and|or|is|are|was|were|as|that|than|into|its|their|our|your|this|these|those|through|between|when|if|we|it|called)$|\p{L}-(?:in)?(?:dependent|dimensional)$/iu;

/** The numbers along a graph ("0", "30", "60 %") are not worth reading. */
function axisOut(paras: Para[]): Para[] {
  const bare = (p?: Para) => !!p && !p.block && letterCount(p.text) === 0 && p.text.length < 24 && !/[=]/.test(p.text);
  return paras.filter((p, i) => !(bare(p) && (bare(paras[i - 1]) || bare(paras[i + 1]))));
}

/** Exercises read across two columns come as a, d, b, e, c, f: put them in order. */
function byLetter(paras: Para[]): Para[] {
  const mark = (p?: Para) => (p && !p.block ? /^\(?([a-z]|\d{1,2})[.)]\s/.exec(p.text)?.[1] ?? null : null);
  const val = (m: string) => (/\d/.test(m) ? Number(m) : m.charCodeAt(0) - 96);
  for (let i = 0; i < paras.length; i++) {
    if (!['a', '1'].includes(mark(paras[i]) ?? '')) continue;
    const digits = mark(paras[i]) === '1';
    let k = i;
    while (k + 1 < paras.length && paras[k + 1].unit === paras[i].unit && mark(paras[k + 1]) && /\d/.test(mark(paras[k + 1])!) === digits) k++;
    const run = paras.slice(i, k + 1), order = run.map((p) => val(mark(p)!));
    const mixed = order.some((n, q) => q > 0 && n < order[q - 1]);
    if (run.length > 3 && mixed && new Set(order).size === order.length && Math.max(...order) === order.length) paras.splice(i, run.length, ...[...run].sort((a, b) => val(mark(a)!) - val(mark(b)!)));
    i = k;
  }
  return paras;
}

/** "1 Balance the equation", "2 Convert the volume": numbers drawn in circles have no full stop. */
function numbered(paras: Para[]): Para[] {
  const lead = (p?: Para) => { const m = p && !p.block && p.level === undefined ? /^(\d{1,2}|[A-H])\s+(\S.*)$/.exec(p.text) : null; return m && /^[\p{L}(]/u.test(m[2]) ? { mark: m[1], rest: m[2] } : null; };
  const after = (m: string) => (/\d/.test(m) ? String(Number(m) + 1) : String.fromCharCode(m.charCodeAt(0) + 1));
  for (let i = 0; i < paras.length; i++) {
    const a = lead(paras[i]);
    if (!a || !(a.mark === '1' || a.mark === 'A')) continue;
    const run = [i];
    let want = after(a.mark);
    for (let k = i + 1; k < paras.length && k <= run[run.length - 1] + 2 && paras[k].unit === paras[i].unit; k++) { const b = lead(paras[k]); if (b && b.mark === want) { run.push(k); want = after(want); } }
    if (run.length < 2) continue;
    for (const k of run) { const x = lead(paras[k])!; paras[k].text = `${x.mark}. ${x.rest}`; }
    i = run[run.length - 1];
  }
  return paras;
}

/** The big line on each slide is its title; a small repeated line above it names the section. */
export function markSlideTitles(pages: PageLines[], paras: Para[], sections = new Map<number, string>()) {
  const body = bodySize(paras);
  const labels = new Map<number, Para>();
  for (const p of pages) {
    const mine = paras.filter((x) => x.unit === p.page && !x.block);
    if (!mine.length) continue;
    const top = Math.max(...mine.map((x) => x.size ?? 0));
    const k = mine.slice(0, 5).findIndex((x) => (x.size ?? 0) >= top * 0.94 && ((x.size ?? 0) > body * 1.02 || x.bold) && (titleLike(x.text) || (wordCount(x.text) <= 14 && letterCount(x.text) > 2 && !BULLET.test(x.text) && !/[=⇌→]/.test(x.text))));
    if (k < 0) continue;
    const t = mine[k];
    if (t.level === undefined) { t.level = 2; t.list = undefined; }
    // "G.2 NUCLEAR STABILITY" in small letters over the title
    const above = mine.slice(0, k).find((x) => (x.size ?? 0) < (t.size ?? 0) * 0.8 && wordCount(x.text) <= 10 && letterCount(x.text) > 3 && x.level === undefined);
    if (above) labels.set(p.page, above);
  }
  if (sections.size) {
    let now = '';
    for (const p of pages) {
      const name = sections.get(p.page);
      if (!name || name.toLowerCase() === now) continue;
      now = name.toLowerCase();
      const at = paras.findIndex((x) => (x.unit ?? 0) >= p.page);
      paras.splice(at < 0 ? paras.length : at, 0, { text: name, level: 1, unit: p.page });
    }
    return;
  }
  const key = (x?: Para) => (x ? x.text.toLowerCase().replace(/\s+/g, ' ') : '');
  const distinct = new Set([...labels.values()].map(key));
  const repeated = [...distinct].filter((d) => [...labels.values()].filter((x) => key(x) === d).length >= 2);
  const parted = labels.size >= pages.length * 0.5 && distinct.size >= 2 && repeated.length >= 1;
  let last = '';
  for (const [, x] of [...labels].sort((a, b) => a[0] - b[0])) {
    if (parted) { if (key(x) === last) x.text = ''; else { last = key(x); x.level = 1; } } else if (wordCount(x.text) <= 4) x.text = ''; // a lone tag such as "INTRODUCTION"
  }
}

/** Numbered section titles ("2.1 Kinds of bonds") are headings even when they look like the text around them. */
export function markOutline(paras: Para[]) {
  for (const p of paras) {
    if (p.block || p.level !== undefined) continue;
    const m = /^(\d{1,2}(?:\.\d{1,2}){1,3})\.?\s+(\p{Lu}.*)$/u.exec(titleCuts(p.text));
    if (m && OUTLINE_HEAD.test(p.text) && titleLike(m[2]) && wordCount(m[2]) <= 10 && (p.bold || !/\d$/.test(m[2]))) p.level = Math.min(5, m[1].split('.').length + 1);
  }
}
