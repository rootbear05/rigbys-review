// Cut-outs: small pieces of a scanned page that stand in the middle of a text. Text recognition reads sentences well but not
// formulas, so a formula is kept as "this part of page 40" and shown exactly as it is printed. Such a mark also carries what
// the recognition made of it, for places that can only show letters.

export interface Cut {
  /** the file it comes from, once that is stored */
  doc?: number;
  page: number;
  /** place on the page, in tenths of a point from the top left corner */
  x: number; y: number; w: number; h: number;
  /** from the top of the cut-out down to the line the letters stand on */
  base: number;
  /** size of the letters around it */
  size: number;
  /** what the recognition read */
  guess: string;
  /** the reading is surely right (a single clear letter or number) */
  sure?: boolean;
}

// the Unicode signs for "a note between the lines": no ordinary file uses them
const OPEN = '\uFFF9', MID = '\uFFFA', END = '\uFFFB';
const MARK = /\uFFF9([\d.:!]*)\uFFFA([^\uFFFB]*)\uFFFB/g;

export function cutMark(c: Cut): string {
  const guess = c.guess.replace(/[\uFFF9-\uFFFB\s]+/g, '');
  return `${OPEN}${c.doc ? `${c.doc}:` : ''}${[c.page, c.x, c.y, c.w, c.h, c.base, c.size].map((n) => Math.max(0, Math.round(n))).join('.')}${c.sure ? '!' : ''}${MID}${guess}${END}`;
}
/** Marks the place where a sentence goes on in a formula on the next line. Nothing is shown there. */
export const HOLE = `${OPEN}${MID}${END}`;

export const hasCut = (s: string) => s.includes(OPEN);

/** Text with its cut-outs as they were read, for titles, search and reading aloud. */
export const plainCuts = (s: string): string => (hasCut(s) ? s.replace(MARK, (_, _at, guess: string) => guess).replace(/[\uFFF9-\uFFFB]/g, '') : s);

/** Text without its cut-outs, for counting and comparing words. */
export const dropCuts = (s: string): string => (hasCut(s) ? s.replace(MARK, ' ').replace(/ {2,}/g, ' ') : s);

/** Letters that were surely read right become ordinary text; the others stay cut-outs. */
export const settleCuts = (s: string): string => (hasCut(s) ? s.replace(MARK, (m, at: string, guess: string) => (at.endsWith('!') ? guess : m)) : s);

/** The cut-outs of a text belong to this stored file: from now on they can be shown anywhere in the app. */
export const linkCuts = (s: string, doc: number): string => (hasCut(s) ? s.replace(MARK, (_, at: string, guess: string) => (at ? `${OPEN}${doc}:${at.replace(/^\d+:/, '')}${MID}${guess}${END}` : '')) : s);

/** What a voice or a typed answer can use: surely read letters stay, the others become a short pause. */
export const spokenCuts = (s: string): string => (hasCut(s) ? s.replace(MARK, (_, at: string, guess: string) => (at.endsWith('!') || /^(?:[A-Za-z]|\d{1,3})$/.test(guess) ? guess : at ? ' … ' : '')).replace(/ {2,}/g, ' ').replace(/ … ?([.,;:!?])/g, ' …$1').trim() : s);
/** a symbol in the text could not be read for certain */
export const unsureCut = (s: string): boolean => hasCut(s) && splitCuts(s).some((p) => typeof p !== 'string' && !p.sure);

/** How long a text looks: a cut-out counts as the letters that would fit in its place. */
export const shownLength = (s: string): number => (hasCut(s) ? splitCuts(s).reduce((n, p) => n + (typeof p === 'string' ? p.length : Math.max(1, Math.round((p.w / p.size) * 2 * Math.max(1, p.h / p.size / 1.6)))), 0) : s.length);

/** Something done to a text with every cut-out as one single sign, so that no address is cut in half. */
export function withCuts(s: string, f: (packed: string) => string): string {
  if (!hasCut(s)) return f(s);
  const bag = new CutBag();
  return bag.unpack(f(bag.pack(s)));
}
/** The beginning of a text, ending at a word. */
export const clipText = (s: string, n: number): string => withCuts(s.replace(/\s+/g, ' ').trim(), (t) => (t.length > n ? `${t.slice(0, n - 1).replace(/[\uD800-\uDBFF]$/, '').replace(/\s+\S*$/, '').replace(/[\s,;:–—-]+$/, '')}…` : t));

/** For an input box: cut-outs become "⟦1⟧", "⟦2⟧" … and turn back when the text is saved. */
export class CutBox {
  private marks: string[] = [];
  fold(s: string): string {
    return hasCut(s) ? s.replace(MARK, (m, at: string) => { if (!at) return ''; let i = this.marks.indexOf(m); if (i < 0) i = this.marks.push(m) - 1; return `⟦${i + 1}⟧`; }) : s;
  }
  unfold(s: string): string { return this.marks.length ? s.replace(/⟦(\d+)⟧/g, (m, n: string) => this.marks[Number(n) - 1] ?? m) : s; }
  get size() { return this.marks.length; }
  /** all of them, in order */
  get list(): string[] { return this.marks; }
}

/** A text in pieces: plain strings and cut-outs. */
export function splitCuts(s: string): (string | Cut)[] {
  if (!hasCut(s)) return s ? [s] : [];
  const out: (string | Cut)[] = [];
  let from = 0;
  for (const m of s.matchAll(MARK)) {
    if (m.index > from) out.push(s.slice(from, m.index));
    from = m.index + m[0].length;
    const colon = m[1].indexOf(':'), doc = colon > 0 ? Number(m[1].slice(0, colon)) : 0;
    const [page, x, y, w, h, base, size] = m[1].slice(colon + 1).replace('!', '').split('.').map(Number);
    if (page && w && h && size) out.push({ ...(doc ? { doc } : {}), page, x, y, w, h, base, size, guess: m[2], ...(m[1].endsWith('!') ? { sure: true } : {}) });
  }
  if (from < s.length) out.push(s.slice(from));
  return out;
}

/** For a title or name, which can only be letters: what was read for certain stays, what was not is left out with what hangs on it. */
export function titleCuts(t: string): string {
  if (!hasCut(t)) return t;
  const parts = splitCuts(t);
  const bad = parts.findIndex((p) => typeof p !== 'string' && !p.sure && !/^(?:\d{1,3}(?:\/\d{1,3})?|[A-Za-z])$/.test(p.guess));
  if (bad < 0) return plainCuts(t).replace(/\s+/g, ' ').trim();
  const before = parts.slice(0, bad).map((p) => (typeof p === 'string' ? p : p.guess)).join('').replace(/[\s:,(–—-]+$/, '').replace(/(?:\s+(?:of|the|a|an|and|or|for|in|on|with|to|from|by|at|involving))+$/i, '').trim();
  return before.length >= 4 ? before : plainCuts(t).replace(/\s+/g, ' ').trim();
}

/** Address of a larger piece of a page (a formula on its own line, a figure): "page:40@604,1094,3000,420,152". */
export const pieceRef = (page: number, x: number, y: number, w: number, h: number, size: number) => `page:${page}@${[x, y, w, h, size].map((n) => Math.max(0, Math.round(n))).join(',')}`;
export function readRef(ref: string): { page: number; x: number; y: number; w: number; h: number; size: number } | null {
  const m = /^page:(\d+)@(\d+),(\d+),(\d+),(\d+),(\d+)$/.exec(ref);
  return m ? { page: Number(m[1]), x: Number(m[2]), y: Number(m[3]), w: Number(m[4]), h: Number(m[5]), size: Number(m[6]) } : null;
}

// ---------- while a reviewer is made ----------
// There every cut-out is one single sign from the private planes of Unicode: a formula then counts as one word, and no rule
// for sentences trips over the numbers in its address. The signs become cut-outs again before anything is stored.
const FIRST = 0xf0000, NEXT = 0x100000, ROOM = 0xfffe;
const SIGNS = /[\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/gu;
const SIGN = /[\u{F0001}-\u{FFFFD}\u{100000}-\u{10FFFD}]/u;
/** the place where a sentence goes on in a formula of its own */
export const GAP = '\u{F0000}';
export const hasSign = (s: string) => SIGN.test(s);
export const signsIn = (s: string) => (s.match(SIGNS) ?? []).length;
export const dropSigns = (s: string) => (signsIn(s) ? s.replace(SIGNS, ' ').replace(/ {2,}/g, ' ').trim() : s);

export class CutBag {
  private marks: string[] = [''];
  private known = new Map<string, string>();
  /** one cut-out as a sign */
  sign(mark: string): string {
    let c = this.known.get(mark);
    if (c === undefined) {
      const n = this.marks.length;
      if (n >= ROOM * 2) return plainCuts(mark);
      this.marks.push(mark);
      c = String.fromCodePoint(n < ROOM ? FIRST + n : NEXT + n - ROOM);
      this.known.set(mark, c);
    }
    return c;
  }
  pack(s: string): string { return hasCut(s) ? s.replace(MARK, (m, at: string) => (at ? this.sign(m) : GAP)) : s; }
  unpack(s: string): string {
    const t = s.replace(SIGNS, (c) => { const p = c.codePointAt(0)!; return this.marks[p >= NEXT ? p - NEXT + ROOM : p - FIRST] ?? ''; });
    // a printed formula often ends with its own full stop or comma
    return t === s ? s : t.replace(/([.,;])\uFFFB\.(?!\.)/g, '$1\uFFFB');
  }
  /** the same for every text inside a list or object */
  packAll<T>(x: T): T { return each(x, (s) => this.pack(s)); }
  unpackAll<T>(x: T): T { return this.marks.length > 1 ? each(x, (s) => this.unpack(s)) : each(x, (s) => (s.includes(GAP) ? s.replaceAll(GAP, '') : s)); }
}
/** Changes all texts in some data. Parts without a change stay the same objects. */
export function each<T>(x: T, f: (s: string) => string): T {
  if (typeof x === 'string') return f(x) as T;
  if (Array.isArray(x)) { let same = true; const out = x.map((v) => { const w = each(v, f); if (w !== v) same = false; return w; }); return same ? x : (out as T); }
  if (x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype) {
    let out: Record<string, unknown> | null = null;
    for (const [k, v] of Object.entries(x)) { const w = each(v, f); if (w !== v) (out ??= { ...x } as Record<string, unknown>)[k] = w; }
    return (out ?? x) as T;
  }
  return x;
}
