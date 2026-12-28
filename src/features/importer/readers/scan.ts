// Turns the raw reading of scanned pages into the lines an ordinary PDF gives, so that everything after it works the same way:
// paragraphs over several pages, headings, key terms, chapters. What is not readable text (formulas, figures, smudged words)
// becomes a cut-out of the page, so nothing garbled is ever shown and no question is made from it.
// Pure calculations on plain data: no browser needed.
import type { Cell, Line } from '../layout';
import type { Glyph, Scan, ScanWord } from './ocr';
import { HOLE, cutMark, hasCut, pieceRef } from '@/utils/cuts';

/** A page as it was read, with its number and its size in points. */
export interface PageScan extends Scan { page: number; pw: number; ph: number; /** it was turned by so many degrees to be read: places on it are not places on the page of the file */ turned?: number }
export interface ScanPage { page: number; width: number; height: number; lines: Line[]; /** footnotes, without their number */ notes: Line[]; /** formulas and figures that were cut out */ pics: number; /** share of the ink that was understood as text */ clear: number }

// ---------- words ----------
const SHORT = new Set('a i an as at be by do go he if in is it me my no of on or so to up us we am oh ok vs ad ii iv vi ix xi sa ng na ay si ni pa ba ko mo ka di po ho ito mr dr ms st'.split(' '));
/** the engine is never sure about these, although it reads them right */
const JOINED = /^(?:i|you|we|they|it|he|she|that|there|here|what|let|who|where|how)['’](?:s|ll|re|ve|d|m)$|^\p{L}{2,}n['’]t$/iu;
const FUNCTION = /^(?:sin|cos|tan|cot|sec|csc|ln|log|exp|sinh|cosh|tanh|lim|max|min|det|arcsin|arccos|arctan|tr)$/i;
const UNIT = /^(?:[kMG]?eV|[kMGc]?Hz|[mcknμ]?m|[km]?g|m?L|mol|s|ms|ns|K|J|N|W|T|Pa|kPa|atm|°C|rad)$/;
/** "Equation 2.4", "Chapter 3", "page 12": the number after it is a number */
const BEFORE_NUMBER = /^(?:equations?|eqs?|eqn|chapters?|chap|sections?|secs?|problems?|figures?|figs?|tables?|pages?|pp?|parts?|cases?|steps?|examples?|footnotes?|numbers?|nos?|items?|questions?|exercises?|lessons?|modules?|units?|volumes?|vol|article|law|theorem|rule|grade|type|and|or|to)$/i;
/** words that may stand next to "=": everything else there is part of the formula */
const PLAIN = new Set('the and for with that when where then so is are if or but to at as of in on by from which this than have has find let gives give we get be must can take means since unless because while until say namely thus hence yields becomes'.split(' '));
/** letters with marks the engine does not know */
const NAMES: [RegExp, string][] = [[/\bSchr[a-zé]{0,2}dinger/g, 'Schrödinger'], [/\bSCHR[A-ZÉ]{0,2}DINGER/g, 'SCHRÖDINGER'], [/\bM[6o]bius\b/g, 'Möbius'], [/\bPoincar[eé]\b/g, 'Poincaré'], [/\bAngstr[o6]m/g, 'Ångström']];

const median = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
/** "Problem 2.4", "Figure 3.1" in bold are names, not key terms */
const NOT_KEY = /^(?:problems?|exercises?|examples?|figures?|tables?|theorems?|proofs?|solutions?|answers?|questions?|hint|notes?|remarks?|step|case|part)$/i;
const letters = (s: string) => s.match(/\p{L}/gu)?.length ?? 0;
const bareWord = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** one part of a word ("time" and "independent" in "time-independent") that has the shape of a real word */
function shaped(p: string): boolean {
  if (p.length === 1) return /[aAI]/.test(p);
  if (p.length === 2) return SHORT.has(p.toLowerCase()) && !/^[a-z][A-Z]$/.test(p);
  if (!/^\p{L}+$/u.test(p)) return false;
  if (/^\p{Lu}+$/u.test(p)) return /[AEIOUY]/i.test(p) || p.length <= 5;
  if (/\p{Ll}\p{Lu}/u.test(p) && !/^(?:Mc|Mac|De|Di|La|Le|O)\p{Lu}\p{Ll}+$/u.test(p)) return false;
  return /[aeiouyáéíóúàèìòùâêîôûäëïöüåø]/i.test(p) || /^(?:nth|mth|Mrs|cwm|hmm|pfft|tsk|shh|psst|Ltd|Dr|Mr)$/i.test(p);
}

/** What the whole file has in common: its words, the usual thickness of its letters, whether it is full of formulas. */
export class ScanStats {
  private vocab = new Map<string, number>();
  private pens: number[] = [];
  private sizes = new Map<number, number>();
  private signs = 0;
  private words = 0;
  private lefts: number[] = [];
  private rights: number[] = [];

  add(s: PageScan) {
    const k = s.ph / s.h;
    for (const r of s.rows) {
      const sizes = r.words.flatMap(sizesOf);
      const size = median(sizes);
      if (!size) continue;
      let n = 0;
      for (const w of r.words) {
        this.words++;
        const core = coreOf(w.text)[1];
        if (/[=<>|¢¥£{}~]|^[+—−-]$/.test(core) && !/https?:/.test(core)) this.signs++;
        if (w.conf < 85 || core.length < 3 || !core.split(/[-–—/]/).every((p) => shaped(p.replace(/['’](?:s|t)$/, '')))) continue;
        n += core.length;
        for (const p of core.split(/[-–—/]/)) if (p.length > 2) { const b = bareWord(p); this.vocab.set(b, (this.vocab.get(b) ?? 0) + (w.conf >= 94 ? 2 : 1)); }
        if (core.length >= 4 && this.pens.length < 60_000) this.pens.push(w.pen / size);
      }
      if (n) { const q = Math.round(size * k * 4) / 4; this.sizes.set(q, (this.sizes.get(q) ?? 0) + n); }
      if (n > 40) { this.lefts.push(r.words[0].x * k); this.rights.push(r.words.at(-1)!.x2 * k); }
    }
  }
  knows(word: string) { return (this.vocab.get(bareWord(word)) ?? 0) >= 3; }
  /** how often it was read without any doubt */
  often(word: string) { return this.vocab.get(bareWord(word)) ?? 0; }
  /** the known words that only differ from this one in their last letter */
  endings(stem: string): string[] {
    if (!this.stems) { this.stems = new Map(); for (const [w, n] of this.vocab) if (n >= 5 && w.length > 3) { const s = w.slice(0, -1), l = this.stems.get(s); if (l) l.push(w); else this.stems.set(s, [w]); } }
    return this.stems.get(stem) ?? [];
  }
  private stems?: Map<string, string[]>;
  /** usual thickness of the letters, as a part of their size */
  get pen() { return this.penNow ??= median(this.pens) || 0.095; }
  private penNow?: number;
  /** size of the running text in points: the middle of the biggest heap */
  get body(): number {
    let best = 12, most = -1;
    for (const s of this.sizes.keys()) { let n = 0; for (const [t, c] of this.sizes) if (Math.abs(t - s) <= s * 0.045) n += c * (1 - Math.abs(t - s) / s); if (n > most) { most = n; best = s; } }
    return best;
  }
  get maths() { return this.words > 80 && this.signs / this.words > 0.025; }
  /** the usual left and right edge of the text */
  get edges(): [number, number] | null { return this.lefts.length > 3 ? [median(this.lefts), median(this.rights)] : null; }
}

/** quotes and brackets before it, the word, and the punctuation after it */
function coreOf(t: string): [string, string, string] {
  const m = /^([("“‘'[{«]*)(.*?)([.,;:!?)\]}"”’'»…]*)$/s.exec(t)!;
  return m[2] ? [m[1], m[2], m[3]] : ['', t, ''];
}

/** the font size each letter speaks for */
function sizesOf(w: ScanWord): number[] {
  const out: number[] = [];
  for (const [ch, , , y0, , y1] of w.glyphs) {
    const h = y1 - y0;
    if (/[acemnorsuvwxz]/.test(ch)) out.push(h / 0.45); else if (/[bdfhklA-Z0-9]/.test(ch)) out.push(h / 0.67); else if (/[gpqy]/.test(ch)) out.push(h / 0.665);
  }
  return out;
}

// ---------- slips of the engine ----------
/** short words that lose the space beside them: "Itis", "sothat", "withenergy" */
const GLUED = new Set('a i it is in of the to that this and we as for on be by at an or if so no are was not but with from you they has have can will all'.split(' '));
/** what was read → what is printed there, if that makes a word of the book */
const MIXED: [string, string][] = [['r', 't'], ['z', 't'], ['j', 'i'], ['b', 'h'], [']', 'l'], ['|', 'l'], ['1', 'l'], ['!', 'l']];
/** the last letter of a row, where the sheet bends into the spine and only half of the letter is left */
const TORN: Record<string, string> = { r: 'n', c: 'd', t: 'h', é: 'd', n: 'y' };

/** A word that is not a word, with its most likely reading. Only slips that the engine itself was unsure of are touched, and only
    when the result is a word that stands in the same book many times: "excitec" → "excited", "Itis" → "It is", "rotal" → "total". */
export function mend(row: ScanWord[], i: number, book: ScanStats, above?: ScanWord): ScanWord[] {
  const w = row[i], last = i === row.length - 1;
  const { glyphs, text } = w;
  // (the second half of a word that was divided at the end of the row above is no word)
  if ((!i && above && /\p{L}[-‐]$/u.test(above.text)) || glyphs.length < 3 || glyphs.map((g) => g[0]).join('') !== text) return [w];
  const [front, core] = coreOf(text);
  const from = front.length, n = core.length;
  const same = (word: string) => (/^\p{Lu}+$/u.test(core) && n > 1 ? word.toUpperCase() : /^\p{Lu}/u.test(core) ? word[0].toUpperCase() + word.slice(1) : word);
  const spelled = (word: string): ScanWord[] => {
    const letters = same(word), g = glyphs.map((q, i) => (i >= from && i < from + letters.length ? ([letters[i - from], q[1], q[2], q[3], q[4], q[5]] as Glyph) : q));
    return [{ ...w, text: g.map((q) => q[0]).join(''), glyphs: g, conf: Math.max(w.conf, 88) }];
  };
  const plain = /^\p{L}+$/u.test(core), often = book.often(core);
  if (plain && n > 2 && often < 20) {
    // two words with a small space between them: one gap between the letters is much wider than all the others
    const size = median(sizesOf(w));
    let at = 0, wide = 0, next = 1;
    for (let i = 1; i < n; i++) { const gap = glyphs[from + i][2] - glyphs[from + i - 1][4]; if (gap > wide) { next = Math.max(next, wide); wide = gap; at = i; } else next = Math.max(next, gap); }
    const a = core.slice(0, at).toLowerCase(), b = core.slice(at).toLowerCase();
    const ok = (p: string) => (p.length < 2 ? wide > size * (/a/.test(p) ? 0.15 : 0.2) && wide > next * 2 : GLUED.has(p) || book.often(p) >= Math.max(3, often * 3));
    // (a word that stands there several times needs the clearer proof)
    if (size && at && wide >= size * (often < 3 ? 0.11 : 0.18) && wide >= next * (often < 3 ? 1.5 : 2.2) && (GLUED.has(a) || GLUED.has(b)) && ok(a) && ok(b) && (n > 3 || wide > size * 0.2)) {
      const cut = from + at, piece = (g: Glyph[], x: number, x2: number): ScanWord => ({ ...w, text: g.map((q) => q[0]).join(''), glyphs: g, x, x2 });
      return [piece(glyphs.slice(0, cut), w.x, glyphs[cut - 1][4]), piece(glyphs.slice(cut), glyphs[cut][2], w.x2)];
    }
  }
  if (w.conf >= 95 || n < 3) return [w];
  if (plain && often < 3) {
    const low = core.toLowerCase();
    if (w.conf < 93) for (const [bad, right] of MIXED) for (let i = low.indexOf(bad); i >= 0; i = low.indexOf(bad, i + 1)) { const word = low.slice(0, i) + right + low.slice(i + 1); if (n > 3 && book.often(word) >= 9) return spelled(word); }
    if (last && w.conf < 93 && TORN[low.at(-1)!]) { const word = low.slice(0, -1) + TORN[low.at(-1)!]; if (n > 3 && book.often(word) >= 9) return spelled(word); }
  }
  // "mode]", "identica.", "simpl:": the last letter became a sign
  const rest = text.slice(from), odd = /^(\p{L}{3,})([\].:~+«|!1-])([.,;:)]*)$/u.exec(rest);
  if (odd && book.often(odd[1]) < (odd[2] === ']' ? 6 : 3) && (odd[2] === ']' ? !row.slice(0, i + 1).some((q) => q.text.includes('[')) : last && (w.conf < (odd[2] === '-' ? 60 : 92) || (odd[1].length === 3 && odd[2] === ':')))) {
    const found = book.endings(odd[1].toLowerCase()).filter((t) => odd[2] !== ']' || t.endsWith('l')).sort((p, q) => book.often(q) - book.often(p));
    if (found.length && (found.length === 1 || book.often(found[0]) > book.often(found[1]) * 8)) return spelled(found[0]);
    // "simpl:" can be "simple" or "simply": show it as it is printed
    if (found.length || (last && /[:~+«|!]/.test(odd[2]))) return [{ ...w, conf: Math.min(w.conf, 10) }];
  }
  // "the:" at the end of a row was "they", "then" or "them"
  if (last && /^(?:the|an|and)[:~«|!]$/i.test(rest)) return [{ ...w, conf: Math.min(w.conf, 10) }];
  return [w];
}

type Kind = 'word' | 'num' | 'sign';
export interface Tok { text: string; conf: number; x: number; y: number; x2: number; y2: number; pen: number; glyphs: Glyph[]; glue: boolean; kind: Kind; /** the reading is certain although it is a sign */ sure: boolean }
interface Row {
  toks: Tok[]; size: number; x: number; x2: number; slope: number; y0: number; x0: number;
  /** height of its base line in the middle of the page (a page is never perfectly straight) */
  y: number; order: number; block: number; para: number;
  good: number; goodLetters: number; signChars: number; bold: boolean; prose: boolean;
  /** where the numbers of footnotes stood that were taken out */
  marks: [number, number][];
}
const baseAt = (r: Row, x: number) => r.y0 + (x - r.x0) * r.slope;

/** "well—some" are two words */
function split(w: ScanWord, book: ScanStats): Tok[] {
  const whole = (text: string, glyphs: Glyph[], glue: boolean): Tok => ({
    text, conf: w.conf, pen: w.pen, glyphs, glue, kind: 'sign', sure: false,
    x: glyphs[0]?.[2] ?? w.x, x2: glyphs.at(-1)?.[4] ?? w.x2, y: Math.min(w.y2, ...glyphs.map((g) => g[3])), y2: Math.max(w.y, ...glyphs.map((g) => g[5])),
  });
  const same = w.glyphs.map((g) => g[0]).join('') === w.text;
  if (same) {
    const at = w.glyphs.findIndex((g, i) => /[—–]/.test(g[0]) && i > 1 && i < w.glyphs.length - 2 && letters(w.text.slice(0, i)) >= 2 && letters(w.text.slice(i + 1)) >= 2);
    if (at > 0) {
      const text = w.glyphs.map((g) => g[0]);
      return [whole(text.slice(0, at + 1).join(''), w.glyphs.slice(0, at + 1), false), ...split({ ...w, text: text.slice(at + 1).join(''), glyphs: w.glyphs.slice(at + 1), x: w.glyphs[at + 1][2] }, book).map((t, i) => (i ? t : { ...t, glue: true }))];
    }
    // "E₂—corresponding", "coupling—L": a word of the book on one side of the dash, a symbol on the other
    for (let i = 1; book.maths && i < w.glyphs.length - 1; i++) {
      if (!/[—–]/.test(w.glyphs[i][0])) continue;
      const a = w.text.slice(0, i), b = w.text.slice(i + 1);
      const right = /^(\p{L}{4,})[.,;:)]*$/u.exec(b), left = /^["“(]*(\p{L}{4,})[)”"]*$/u.exec(a);
      if (right && !FUNCTION.test(right[1]) && book.knows(right[1])) return [whole(a, w.glyphs.slice(0, i), false), { ...whole(`—${b}`, w.glyphs.slice(i), true), conf: Math.max(w.conf, 60) }];
      if (left && book.knows(left[1])) return [{ ...whole(`${a}—`, w.glyphs.slice(0, i + 1), false), conf: Math.max(w.conf, 60) }, whole(b, w.glyphs.slice(i + 1), true)];
    }
  }
  return [{ ...whole(w.text, w.glyphs, false), x: w.x, x2: w.x2, y: w.y, y2: w.y2 }];
}

/** The small raised number of a footnote behind a word is no part of it. */
function dropNoteMark(t: Tok, base: number, size: number, first: boolean, gone: [number, number][]) {
  // "¹⁴Note that …": the number in front of the footnote itself
  if (first) {
    let i = 0;
    while (i < 3 && i < t.glyphs.length && t.glyphs[i][5] < base - size * 0.17 && t.glyphs[i][5] - t.glyphs[i][3] > size * 0.25 && t.glyphs[i][5] - t.glyphs[i][3] < size * 0.62 && !/["“‘'(]/.test(t.glyphs[i][0])) i++;
    const rest = t.glyphs.slice(i).map((g) => g[0]).join('');
    if (i && (!rest || letters(rest) >= 1)) { gone.push([t.glyphs[0][2], t.glyphs[i - 1][4]]); t.text = rest; t.glyphs = t.glyphs.slice(i); if (rest) t.x = t.glyphs[0][2]; else return; }
  }
  const upTo = (from: number) => {
    let n = from;
    while (n > 0) {
      const [ch, , , y0, , y1] = t.glyphs[n - 1];
      const h = y1 - y0;
      if (y1 < base - size * 0.2 && h > size * 0.27 && h < size * 0.6 && !/[a-zA-Z]/.test(ch)) n--; else break;
    }
    return n;
  };
  let n = upTo(t.glyphs.length);
  // "formula*:", "states¹³,": the mark stands in front of the punctuation
  if (n === t.glyphs.length && n > 4 && /[.,;:!?]/.test(t.glyphs[n - 1][0])) {
    const m = upTo(n - 1), word = t.glyphs.slice(0, m).map((g) => g[0]).join('');
    if (m < n - 1 && m > n - 4 && /\p{L}{3}$/u.test(word)) {
      gone.push([t.glyphs[m][2], t.glyphs[n - 2][4]]);
      t.glyphs = [...t.glyphs.slice(0, m), t.glyphs[n - 1]]; t.text = t.glyphs.map((g) => g[0]).join('');
      return;
    }
  }
  const less = t.glyphs.length - n;
  if (!less || less > 3) return;
  const place: [number, number] = [t.glyphs[n][2], t.glyphs.at(-1)![4]];
  if (!n) { gone.push(place); t.text = ''; return; }
  const text = t.glyphs.slice(0, n).map((g) => g[0]).join('');
  if (letters(text) < 2 || /[=<>|]/.test(text)) return;
  gone.push(place);
  t.text = text; t.glyphs = t.glyphs.slice(0, n); t.x2 = t.glyphs[n - 1][4];
}

function kindOf(t: Tok, row: Tok[], book: ScanStats, /** first word of the next row, when this is the last one */ below = '', next = ''): Kind {
  const prev = row.at(-1);
  const [, whole, behind] = coreOf(t.text);
  const maths = book.maths;
  // "—which", "eigenvalue)—"
  const bare = whole.replace(/^[—–](?=\p{L}{4})/u, '').replace(/(\p{L}{3})[)\]”"’',.]+[—–-]$/u, '$1');
  const core = FUNCTION.test(bare) ? whole : bare;
  // "Newton's": the engine stumbles over the apostrophe
  if (/^\p{Lu}\p{Ll}{3,}['’]s$/u.test(core) && shaped(core.slice(0, -2))) return 'word';
  // "cos α", "sin ω"
  if (maths && /^(?:sin|cos|tan)[abwx]$/i.test(core)) return 'sign';
  if (JOINED.test(core) || /Schrödinger|SCHRÖDINGER|Möbius|Poincaré|Ångström/.test(core)) return 'word';
  // bullets and list numbers: "(a)", "1.", "•"
  if (!prev && /^(?:[•●○■□▪*·-]|\(?\d{1,3}[.)]|\([a-zA-Z]\)|[b-hB-H][.)])$/.test(t.text) && t.conf >= (/^\([a-h]\)$/.test(t.text) ? 8 : 45)) return 'num';
  // "the width a.", "the constant A, …": the article is never followed by a comma or a full stop
  if (maths && /^[aA]$/.test(core) && behind) return 'sign';
  if (maths && /^[aA]$/.test(core) && NO_ARTICLE.test(next)) return 'sign';
  // "… as we increase λ from 0 to 1": a capital A in the middle of a sentence is a symbol, and not always an A
  if (maths && core === 'A' && prev && /^\W?\p{Ll}/u.test(prev.text) && !/[.!?:]["”’)]*$/.test(prev.text)) return 'sign';
  // "ex-" at the end of a row, "cludes" on the next
  if (below && t.conf >= 50 && /^\p{L}+(?:-\p{L}+)*[-‐]$/u.test(core) && /^\p{Ll}/u.test(below)) return 'word';
  const parts = core.replace(/['’](?:s|S)$/, '').split(/[-–—/]/).filter(Boolean);
  if (/^[\p{L}]/u.test(core) && /^[\p{L}\-–—/'’.]+$/u.test(core) && parts.length) {
    if (FUNCTION.test(core) && maths && t.conf < 80) return 'sign';
    if (/^(?:i\.e|e\.g|etc|cf|et|Ph\.D|a\.m|p\.m|U\.S)$/i.test(core) || (core === 'al' && prev?.text === 'et')) return 'word';
    // "n-tuple", "x-axis", "k-space"
    const list = parts.length > 1 && parts[0].length === 1 ? parts.slice(1) : parts;
    if (list.every((p) => shaped(p) || book.knows(p))) {
      if (core.length === 1) return t.conf >= 60 ? 'word' : 'sign';
      const known = list.every((p) => p.length <= 2 || book.knows(p));
      if (known ? t.conf >= 12 || core.length > 5 || (core.length > 3 && book.often(core) >= 20) : t.conf >= (core.length > 5 ? 55 : 66)) return 'word';
    }
    if (UNIT.test(core) && prev?.kind === 'num') return 'word';
    if (/^(?:de|la|le|du|el|da|van|von)$/i.test(core) && t.conf >= 75) return 'word';
    // one letter: "vitamin C", "Plan B" outside of maths
    if (!maths && core.length <= 2 && t.conf >= 70) return 'word';
    if (!maths && t.conf >= 70) return 'word';
    return 'sign';
  }
  // "2nd", "1980s", "spin-1/2"
  if (/^\d{1,4}(?:st|nd|rd|th|s)$/.test(core) && t.conf > 55) return 'word';
  if (/^\p{L}{3,}-\d+(?:\/\d+)?$/u.test(core) && book.knows(core.split('-')[0]) && t.conf > 55) return 'word';
  if (/^(?:https?:|www\.)|^\S+@\S+\.\w+$/.test(core)) return 'word';
  if ((maths ? /^\d[\d,.:]*%?$/ : /^[$€₱£]?\d[\d,.:]*%?$/).test(core) || /^\d{1,4}(?:[-–,]\d{1,4})+$/.test(core)) {
    // ("pages 3 and 4", but "the states ψ₁ and ψ₂" is read as "¥ and 1")
    const before = prev ? coreOf(prev.text)[1] : '';
    const after = BEFORE_NUMBER.test(before) && (!maths || !/^(?:and|or|to)$/i.test(before) || row.at(-2)?.kind === 'num');
    if (t.conf >= 60 && (after || core.length > 1 || !maths)) return 'num';
    if (t.conf >= 45 && after && /\d\.\d/.test(core)) return 'num';
    return 'sign';
  }
  if (!maths && t.conf >= 65 && /[\p{L}\p{N}]/u.test(core)) return 'word';
  return 'sign';
}

/** never stands behind an article */
const NO_ARTICLE = /^(?:is|are|was|were|has|have|had|and|or|of|in|on|at|by|to|for|from|with|as|can|cannot|must|will|would|does|do|gives?|satisf(?:y|ies)|commutes?|be|goes|we|you|it|the|then|where|when|which)[,.;]?$/;
const OPERATOR = /^[=+\-—−–<>≤≥±×·/*^~≈≡→|_«»]+$/;
const STARS = /^[*x«»×¥%s#+]{1,6}(?=Problems?$|Exercises?$)/;

function rowsOf(s: PageScan, book: ScanStats): Row[] {
  const wide = s.rows.filter((r) => r.base[2] - r.base[0] > s.w * 0.3).map((r) => (r.base[3] - r.base[1]) / (r.base[2] - r.base[0])).filter((v) => Math.abs(v) < 0.08);
  const tilt = median(wide);
  const body = (book.body * s.h) / s.ph;
  const out: Row[] = [];
  s.rows.forEach((r, order) => {
    const all = median(r.words.flatMap(sizesOf)) || body;
    const long = r.base[2] - r.base[0] > s.w * 0.12;
    const slope = long && Math.abs((r.base[3] - r.base[1]) / (r.base[2] - r.base[0]) - tilt) < 0.02 ? (r.base[3] - r.base[1]) / (r.base[2] - r.base[0]) : tilt;
    // the base line of short rows is often guessed badly: use the feet of the letters
    const feet = median(r.words.flatMap((w) => w.glyphs.filter((g) => /[a-ehiklmnorstuvwxzA-PR-Z0-9]/.test(g[0])).map((g) => g[5] - (((g[2] + g[4]) / 2) * slope))));
    const y0 = feet || (r.base[1] + r.base[3]) / 2 - ((r.base[0] + r.base[2]) / 2) * slope;
    const row: Row = { toks: [], size: all, x: 0, x2: 0, slope, x0: 0, y0, y: y0 + slope * (s.w / 2), order, block: r.block, para: r.para, good: 0, goodLetters: 0, signChars: 0, bold: false, prose: false, marks: [] };
    const toks = r.words.flatMap((_, i) => mend(r.words, i, book, s.rows[order - 1]?.words.at(-1))).flatMap((w) => split({ ...w, text: NAMES.reduce((t, [re, name]) => t.replace(re, name), w.text) }, book));
    // "(a)", "(b)" and "(c)" in front of a part of an exercise are read as "(@)", "®" and "©"
    const lead = toks[0], sign = /^\(?([©®@])\)?$/.exec(lead?.text ?? '');
    if (sign && lead.y2 - lead.y > all * 0.75) { lead.text = `(${{ '@': 'a', '®': 'b', '©': 'c' }[sign[1]]})`; lead.conf = 90; lead.glyphs = []; }
    for (const t of toks) {
      const marks = row.marks.length;
      if (all < body * 1.3) dropNoteMark(t, baseAt(row, (t.x + t.x2) / 2), all, !row.toks.length, row.marks);
      if (!t.text) continue;
      // the engine was unsure about the small number, not about the word
      if (row.marks.length > marks && t.conf < 60 && book.knows(coreOf(t.text)[1])) t.conf = 60;
      t.text = t.text.replace(STARS, '').replace(/(?<=\p{L}{2})™$/u, '”');
      // "the main diagonal —upper left"
      if (/^[—–]\p{L}{4}/u.test(t.text) && row.toks.at(-1)?.kind === 'word') t.glue = true;
      t.kind = kindOf(t, row.toks, book, t === toks.at(-1) ? s.rows[order + 1]?.words[0]?.text : '', toks[toks.indexOf(t) + 1]?.text);
      row.toks.push(t);
    }
    if (!row.toks.length) return;
    // "I" is often read as a bar
    row.toks.forEach((t, i) => { const a = row.toks[i - 1], b = row.toks[i + 1]; if (/^[|l]$/.test(t.text) && t.kind === 'sign' && b?.kind === 'word' && /^\p{Ll}/u.test(b.text) && (!a || a.kind === 'word' || /[.,;:)”"]$/.test(a.text))) { t.text = 'I'; t.kind = 'word'; } });
    settle(row, book);
    out.push(row);
  });
  // "26" and "Chap. 2 The Wave Function" on the same height are one line
  const columns = sideBySide(out);
  if (!columns) {
    out.sort((a, b) => a.y - b.y || a.x - b.x);
    for (let i = 1; i < out.length; i++) {
      const a = out[i - 1], b = out[i];
      if (Math.abs(a.y - b.y) > Math.min(a.size, b.size) * 0.3) continue;
      const [l, r] = a.x < b.x ? [a, b] : [b, a];
      if (r.x < l.x2 - 4) continue;
      l.toks.push(...r.toks); l.marks.push(...r.marks);
      settle(l, book);
      out.splice(i - 1, 2, l);
      i--;
    }
  }
  return out;
}

/** Several rows next to each other: the page has columns, and the reading order of the engine is kept. */
function sideBySide(rows: Row[]): boolean {
  let n = 0, all = 0;
  const good = rows.filter((r) => r.good >= 2);
  for (const a of good) { all++; if (good.some((b) => b !== a && b.block !== a.block && Math.abs(a.y - b.y) < a.size * 0.5 && (b.x > a.x2 + a.size * 0.5 || a.x > b.x2 + a.size * 0.5))) n++; }
  return n >= 8 && n > all * 0.45;
}

/** counts, size and weight of a row, after its words are known */
function settle(r: Row, book: ScanStats) {
  // a letter or number next to "=" belongs to the formula
  r.toks.forEach((t, i) => {
    if (t.kind === 'sign') return;
    const [, core] = coreOf(t.text);
    const near = (o?: Tok) => !!o && o.kind === 'sign' && (OPERATOR.test(coreOf(o.text)[1]) && o.text.length < 3 || /^[=<>]/.test(o.text));
    const odd = book.maths && t.kind === 'word' && core.length < 9 && !PLAIN.has(core.toLowerCase()) && (t.conf < 70 || !book.knows(core));
    if ((core.length === 1 || t.kind === 'num' || FUNCTION.test(core) || odd) && ((near(r.toks[i - 1]) && !/[.,;:]$/.test(r.toks[i - 1].text)) || (near(r.toks[i + 1]) && !/[.,;:)]$/.test(t.text)))) { t.kind = 'sign'; t.sure = t.conf >= 88; }
  });
  const words = r.toks.filter((t) => t.kind === 'word');
  r.good = words.length;
  r.goodLetters = words.reduce((n, t) => n + letters(t.text), 0) + r.toks.filter((t) => t.kind === 'num').reduce((n, t) => n + t.text.length * 0.7, 0);
  r.signChars = r.toks.filter((t) => t.kind === 'sign').reduce((n, t) => n + t.text.length, 0);
  r.x = Math.min(...r.toks.map((t) => t.x)); r.x2 = Math.max(...r.toks.map((t) => t.x2));
  const from = words.length ? words : r.toks;
  const sizes = from.flatMap((t) => sizesOf({ text: t.text, conf: t.conf, x: t.x, y: t.y, x2: t.x2, y2: t.y2, pen: t.pen, glyphs: t.glyphs }));
  if (sizes.length) r.size = median(sizes);
  let bold = 0, total = 0;
  for (const t of words) { const n = letters(t.text); if (n < 3) continue; total += n; if (t.pen / r.size > book.pen * 1.27) bold += n; }
  r.bold = total >= 3 && bold >= total * 0.8;
}

// ---------- the parts of a page that are not text ----------
interface Zone { x: number; y: number; x2: number; y2: number }
interface Art extends Zone { rows: Row[]; ink: number }

/** The page as squares of ink that no line of text explains. */
function leftOver(s: PageScan, rows: Row[], left: number, right: number): { map: Uint8Array; cols: number; lines: { y: number; x: number; x2: number }[]; all: number } {
  const c = s.cell, cols = Math.ceil(s.w / c), n = s.ink.length;
  const map = new Uint8Array(cols * n);
  s.ink.forEach((line, r) => { for (let k = 0; k < cols; k++) map[r * cols + k] = line.charCodeAt(k) - 48 || 0; });
  // borders of the scan: long straight lines from top to bottom, and everything outside of the text block
  for (let k = 0; k < cols; k++) { let run = 0, most = 0; for (let r = 0; r < n; r++) { run = map[r * cols + k] ? run + 1 : 0; most = Math.max(most, run); } if (most > n * 0.4) for (let r = 0; r < n; r++) for (const q of [k - 1, k, k + 1]) if (q >= 0 && q < cols) map[r * cols + q] = 0; }
  const l0 = Math.floor(left / c), r0 = Math.ceil(right / c);
  for (let r = 0; r < n; r++) for (let k = 0; k < cols; k++) if (k < l0 || k > r0) map[r * cols + k] = 0;
  let all = 0;
  for (const v of map) all += v;
  for (const row of rows) for (const t of row.toks) {
    const b = baseAt(row, (t.x + t.x2) / 2);
    const y0 = Math.floor(Math.min(t.y, b - row.size * 0.82) / c), y1 = Math.floor(Math.max(t.y2, b + row.size * 0.3) / c);
    for (let r = Math.max(0, y0); r <= Math.min(n - 1, y1); r++) for (let k = Math.max(0, Math.floor((t.x - 6) / c)); k <= Math.min(cols - 1, Math.floor((t.x2 + 8) / c)); k++) map[r * cols + k] = 0;
  }
  // rules drawn across the page
  const lines: { y: number; x: number; x2: number }[] = [];
  for (let r = 0; r < n; r++) {
    for (let k = 0; k < cols; k++) {
      if (!map[r * cols + k]) continue;
      let e = k, gap = 0;
      while (e + 1 < cols && (map[r * cols + e + 1] || gap < 1)) { gap = map[r * cols + e + 1] ? 0 : gap + 1; e++; }
      e -= gap;
      if ((e - k) * c > s.w * 0.12) {
        // thin: the rows above and below are mostly empty
        const ink = (q: number) => { let m = 0; if (q >= 0 && q < n) for (let i = k; i <= e; i++) if (map[q * cols + i]) m++; return m / (e - k + 1); };
        const up = ink(r - 1), down = ink(r + 1);
        if ((up < 0.25 && down < 0.25) || (up < 0.25 && ink(r + 2) < 0.25) || (down < 0.25 && ink(r - 2) < 0.25)) {
          lines.push({ y: r * c + c / 2, x: k * c, x2: (e + 1) * c });
          for (let i = k; i <= e; i++) map[r * cols + i] = 0;
        }
      }
      k = e;
    }
  }
  return { map, cols, lines, all };
}

/** Bands of left-over ink, from top to bottom. */
function bandsOf(map: Uint8Array, cols: number, cell: number, gap: number, from: number, to: number): (Zone & { ink: number })[] {
  const n = map.length / cols;
  const out: (Zone & { ink: number })[] = [];
  let cur: (Zone & { ink: number; last: number }) | null = null;
  for (let r = Math.max(0, Math.floor(from / cell)); r < Math.min(n, Math.ceil(to / cell)); r++) {
    let a = -1, b = -1, ink = 0;
    for (let k = 0; k < cols; k++) if (map[r * cols + k]) { if (a < 0) a = k; b = k; ink++; }
    if (a < 0) continue;
    if (cur && (r - cur.last - 1) * cell < gap) { cur.last = r; cur.y2 = (r + 1) * cell; cur.x = Math.min(cur.x, a * cell); cur.x2 = Math.max(cur.x2, (b + 1) * cell); cur.ink += ink; } else { if (cur) out.push(cur); cur = { x: a * cell, x2: (b + 1) * cell, y: r * cell, y2: (r + 1) * cell, ink, last: r }; }
  }
  if (cur) out.push(cur);
  return out;
}

const CAPTION = /^[^\p{L}\p{N}(]{0,3}\s*(figure|fig|table|plate|diagram|illustration|exhibit|chart|map|graph|photo)\.?\s*(\d+(?:[.-]\d+)*[a-z]?)(?:\s*[:.–—-]\s+(?=["“(]?[\p{Lu}\d])|\s+(?=\p{Lu})|\s*$)/iu;
const LABEL = /[[({|]?\s*(\d{1,2})\s?[.,:]\s?(\d{1,3})([a-z]?)\s*[\])}|]$/;
const rowText = (r: Row) => r.toks.map((t) => t.text).join(' ');

/** One page: its lines of text in reading order, with the formulas and figures between them. */
export function readScanPage(s: PageScan, book: ScanStats): ScanPage {
  const k = s.ph / s.h;
  const pt = (v: number) => v * k;
  const deci = (v: number) => v * k * 10;
  const body = book.body / k;
  let rows = rowsOf(s, book);

  // the block of text on this page
  const full = rows.filter((r) => r.good >= 4 && r.x2 - r.x > s.w * 0.45);
  const usual = book.edges;
  const L = full.length >= 3 ? median(full.map((r) => r.x)) : usual ? usual[0] / k : Math.min(s.w * 0.12, ...rows.filter((r) => r.good).map((r) => r.x));
  const R = full.length >= 3 ? median(full.map((r) => r.x2)) : usual ? usual[1] / k : Math.max(s.w * 0.88, ...rows.filter((r) => r.good).map((r) => r.x2));
  const width = Math.max(s.w * 0.3, R - L);

  for (const r of rows) {
    const share = r.goodLetters / Math.max(1, r.goodLetters + r.signChars);
    const atLeft = r.x < L + body * 2.6;
    const label = book.maths && r.toks.length > 1 && r.x2 > R - body * 1.2 && /\]$/.test(rowText(r)) && LABEL.test(rowText(r)) && r.x > L + body * 3;
    // "a  x  a  x" are the letters at the axes of a drawing
    const axes = r.toks.length > 1 && r.toks.every((t) => t.text.replace(/[^\p{L}\p{N}]/gu, '').length <= 1);
    r.prose = !label && !axes && ((r.good >= 2 && share >= 0.45) || (r.good >= 1 && share >= 0.4 && atLeft) || (r.good >= 1 && share >= 0.75 && letters(rowText(r)) >= 4) || (!book.maths && r.good >= 1 && share >= 0.5) || (r.toks.length === 1 && r.toks[0].kind === 'num'));
  }
  // the last line of a paragraph can be a formula alone ("… and check that" / "T + R = 1."), and a line of text mostly formulas
  if (book.maths && !sideBySide(rows)) rows.forEach((r, i) => {
    if (r.prose || !r.toks.length || Math.abs(r.x - L) > body * 0.6) return;
    if (Math.max(...r.toks.map((t) => t.y2)) - Math.min(...r.toks.map((t) => t.y)) > body * 1.45) return;
    const p = rows[i - 1], step = p ? r.y - p.y : 0;
    const goesOn = !!p?.prose && p.x < L + body * 2.6 && p.x2 > R - body * 2.2 && step > body * 0.8 && step < body * 1.5;
    if (goesOn || (r.good >= 2 && r.goodLetters >= 5)) r.prose = true;
  });
  // a sheet that did not lie flat is a little larger or smaller than the others: its own usual size counts as the usual size
  const wide = rows.filter((r) => r.prose && r.goodLetters >= 24 && Math.abs(r.size / body - 1) < 0.2).map((r) => r.size / body);
  const zoom = wide.length >= 5 ? Math.max(0.9, Math.min(1.12, median(wide))) : 1;
  // captions: the drawing above (or the table below) belongs to them
  /** "(a) Absorption      (b) Stimulated emission": names under the parts of a drawing */
  const spaces = (r: Row) => r.toks.filter((t, i) => i > 0 && t.x - r.toks[i - 1].x2 > r.size * 2.2).length;
  const wordy = (r: Row) => r.toks.filter((t) => letters(t.text) >= 3).length >= Math.max(1, r.toks.length * 0.25);
  const isBody = (r: Row) => r.prose && r.x < L + body * 2.6 && (r.x2 - r.x > width * 0.55 || r.good >= 4) && wordy(r) && spaces(r) < 2;
  const arts: (Art & { caption?: string; kind: 'figure' | 'equation' })[] = [];
  const cap = new Map<Row, Row[]>();
  const beside: Row[] = [];
  rows.forEach((r, i) => {
    if (!r.prose || !CAPTION.test(rowText(r)) || r.good < 1) return;
    const m = CAPTION.exec(rowText(r))!;
    // "Figure 2.2 shows …" in the middle of a paragraph is not a caption
    const above = rows[i - 1];
    const free = !above || r.y - above.y > body * 1.55 || !isBody(above);
    if (!free || (!/[:.–—-]\s*$/.test(m[0]) && /^\s*(?:shows?|is|are|illustrates?|gives?|lists?|we|you|and|depicts?|plots?|has|was)\b/i.test(rowText(r).slice(m[0].length)))) return;
    const own = [r];
    for (let j = i + 1; j < rows.length && own.length < 9; j++) { const q = rows[j], p = own.at(-1)!; if (!q.prose || q.y - p.y > Math.max(p.size, q.size) * 1.3 || Math.abs(q.size - r.size) > r.size * 0.12) break; own.push(q); }
    // one line of a caption that was read as two pieces
    for (const q of own) for (const z of rows) if (z !== q && !own.includes(z) && Math.abs(z.y - q.y) < q.size * 0.4 && z.x > q.x2 && z.x - q.x2 < q.size * 1.6 && Math.abs(z.size - q.size) < q.size * 0.2) { q.toks = [...q.toks, ...z.toks]; q.x2 = z.x2; q.good += z.good; z.toks = []; }
    const from = r.toks.find((t) => /^\W*(?:figure|fig|table|plate|diagram|illustration|exhibit|chart|map|graph|photo)\b/i.test(t.text))?.x ?? r.x;
    if (from > L + width * 0.2) for (const q of own) {
      const marks = q.toks.filter((t) => t.x2 < from - body * 0.4);
      if (!marks.length || marks.length === q.toks.length) continue;
      beside.push({ ...q, toks: marks, x: marks[0].x, x2: marks.at(-1)!.x2, prose: false, good: 0, goodLetters: 0 });
      q.toks = q.toks.filter((t) => !marks.includes(t));
      q.x = q.toks[0].x;
    }
    cap.set(r, own);
  });
  if (beside.length || rows.some((r) => !r.toks.length)) rows = [...rows.filter((r) => r.toks.length), ...beside].sort((a, b) => a.y - b.y);
  const captionRows = new Set([...cap.values()].flat());
  // "Sec. 2.2: The Infinite Square Well   25" above a figure is not a part of it
  const head = rows.find((r) => r.toks.length > 0), headText = head ? rowText(head) : '';
  const headEnd = head && head.y < s.h * 0.1 && letters(headText) >= 4 && /\s\W?\d{1,4}\W*$|^\W*\d{1,4}\s|^\W*(?:sec|chap|§)/i.test(headText) ? head.y + body * 0.6 : s.h * 0.055;

  const gone = new Set<Row>();
  for (let pass = 0; pass < 4; pass++) {
    arts.length = 0;
    const text = rows.filter((r) => r.prose && !gone.has(r));
    const { map, cols } = leftOver(s, text, Math.max(0, L - body * 3.2), Math.min(s.w, R + body * 1.2));
    let changed = false;
    const taken: [number, number][] = [];
    // figures first
    for (const [first, own] of cap) {
      const table = /^\W*table/i.test(rowText(first));
      const others = text.filter((r) => !own.includes(r));
      const before = others.filter((r) => r.y < first.y && isBody(r)).at(-1), after = others.find((r) => r.y > own.at(-1)!.y && isBody(r));
      const low = after ? after.y - body * 0.85 : s.h * 0.955;
      const zone = table ? [own.at(-1)!.y + body * 0.35, low]
        // (the drawing goes on beside its caption, but only as far as the caption does)
        : [before ? before.y + body * 0.35 : headEnd, first.x > L + width * 0.2 ? Math.max(first.y - body * 0.8, Math.min(low, own.at(-1)!.y + body * 2)) : first.y - body * 0.8];
      if (zone[1] - zone[0] < body * 1.5) continue;
      const inside = rows.filter((r) => !own.includes(r) && !captionRows.has(r) && r.y - r.size * 0.5 > zone[0] && r.y < zone[1] + body * 0.3);
      // a table of words stays text
      if (table && inside.filter((r) => r.prose).length > inside.length * 0.7) continue;
      const parts = bandsOf(map, cols, s.cell, 1e9, zone[0], zone[1]);
      const box = parts[0];
      const ys = [...inside.map((r) => r.y - r.size * 0.8), ...(box ? [box.y] : [])];
      if (!ys.length || (box?.ink ?? 0) + inside.length * 10 < 30) continue;
      inside.filter((r) => r.prose).forEach((r) => { if (!gone.has(r)) { gone.add(r); changed = true; } });
      // running heads are above every figure
      const x = Math.min(box?.x ?? 1e9, ...inside.map((r) => r.x)), x2 = Math.max(box?.x2 ?? 0, ...inside.map((r) => r.x2));
      arts.push({ kind: 'figure', caption: '', rows: inside, ink: box?.ink ?? 0, x, x2, y: Math.min(...ys), y2: Math.max(box?.y2 ?? 0, ...inside.map((r) => r.y + r.size * 0.3)) });
      // a caption that could only be read in part is shown as it is printed
      const end = own.at(-1)!, a = arts.at(-1)!;
      let missed = 0;
      for (let y = Math.floor((first.y - first.size * 0.7) / s.cell); y <= Math.floor((end.y + end.size * 0.2) / s.cell); y++) for (let q = Math.floor(first.x / s.cell); q < Math.min(cols, Math.ceil(R / s.cell)); q++) if (map[y * cols + q]) missed++;
      a.caption = own.map(rowText).join(' ');
      if (!table && missed > own.length * 25) { a.caption = CAPTION.exec(rowText(first))![0].replace(/^\W+|[\s:.–—-]+$/g, ''); a.x = Math.min(a.x, L); a.x2 = Math.max(a.x2, R); a.y2 = end.y + body * 0.5; }
      taken.push([zone[0], zone[1]]);
    }
    // everything else that is left over: formulas on lines of their own
    for (const b of bandsOf(map, cols, s.cell, body * 0.5, s.h * 0.02, s.h * 0.985)) {
      if (taken.some(([a, z]) => b.y2 > a && b.y < z)) continue;
      const inside = rows.filter((r) => (!r.prose || gone.has(r)) && r.y - r.size * 0.3 > b.y - body * 0.35 && r.y - r.size * 0.3 < b.y2 + body * 0.35);
      const tall = b.y2 - b.y;
      if (!inside.length && (tall < body * 0.7 || b.ink < 14)) continue; // specks, and the roof of a root in a line of text
      if (inside.length && b.ink < 5) continue;
      if (b.x2 - b.x < body && (b.x > R - body * 0.3 || b.x2 < L - body * 0.3)) continue; // the edge of the scanned sheet
      if (b.x2 - b.x < body * 1.6 && tall < body * 1.6 && !inside.some((r) => r.toks.some((t) => t.conf > 60))) continue;
      // the end of a tall bracket next to a line of text belongs to that line
      if (!inside.length && text.some((r) => r.y - r.size * 0.9 < b.y && r.y + r.size * 0.45 > b.y2 && r.x < b.x2 && r.x2 > b.x)) continue;
      // words beside a brace: "with energy E", "probability of finding the particle"
      for (const r of text) if (!captionRows.has(r) && r.x > L + body * 3.4 && r.y - r.size * 0.35 > b.y && r.y - r.size * 0.2 < b.y2 && r.x2 - r.x < width * 0.75) { gone.add(r); changed = true; }
      const sign = inside.some((r) => /[=<>~≈]/.test(rowText(r))) || inside.some((r) => LABEL.test(rowText(r)));
      arts.push({ ...b, rows: inside, kind: tall > body * 6 && !sign ? 'figure' : 'equation' });
    }
    if (!changed) break;
  }

  // ---------- lines ----------
  const text = rows.filter((r) => r.prose && !gone.has(r));
  const { lines: rules, all } = leftOver(s, text, Math.max(0, L - body * 3.2), Math.min(s.w, R + body * 1.2));
  // footnotes: small letters at the end of the page, often under a short rule
  const rule = rules.filter((q) => q.y > s.h * 0.35 && q.x < L + body * 1.5 && q.x2 - q.x < width * 0.6).at(-1);
  let notesFrom = Infinity;
  const smaller = (r: Row) => r.size < body * zoom * 0.93;
  if (rule) { const under = text.filter((r) => r.y - r.size * 0.5 > rule.y); if (under.length && under.filter(smaller).length >= under.length * 0.7) notesFrom = rule.y; }
  if (notesFrom === Infinity) {
    let i = text.length;
    while (i > 0 && text[i - 1].size < body * zoom * 0.89 && text[i - 1].y > s.h * 0.4) i--;
    const first = text[i];
    if (first && i > 0 && !captionRows.has(first) && first.y - text[i - 1].y > body * 1.2 && /^\W?\d|^[*†‡§]/.test(rowText(first))) notesFrom = first.y - first.size;
  }

  const items: { y: number; order: number; row?: Row; art?: (typeof arts)[number] }[] = [...text.map((row) => ({ y: row.y, order: row.order, row }))];
  const columns = sideBySide(rows);
  for (const art of arts) {
    if (columns) { const next = text.find((r) => r.y > art.y2 && r.x < art.x2 && r.x2 > art.x); items.push({ y: art.y2, order: next ? next.order - 0.5 : 1e9, art }); } else items.push({ y: (art.y + art.y2) / 2, order: 0, art });
  }
  items.sort((a, b) => (columns ? a.order - b.order : a.y - b.y));

  const lines: Line[] = [], notes: Line[] = [];
  let pics = 0;
  for (const it of items) {
    if (it.art) {
      const a = it.art;
      if (a.y > notesFrom) continue; // a formula in a footnote
      const px = 5;
      const label = a.kind === 'equation' ? labelOf(a, R, body) : null;
      const at = a.kind === 'equation' ? numberAt(s, a, R, body) : null;
      const box = (x: number, x2: number) => pieceRef(s.page, deci(x - px), deci(a.y - px), deci(x2 - x + px * 2), deci(a.y2 - a.y + px * 2), book.body * 10);
      const x2 = at !== null || label ? Math.max(a.x + body, rightEdge(s, a, Math.min(at === null ? Infinity : at - s.cell, label ? label.x - body * 0.6 : Infinity))) : a.x2;
      const caption = a.caption ? tidyText(a.caption) : '';
      lines.push({
        text: '', x: pt(a.x), x2: pt(x2), y: s.ph - pt(a.y2), size: book.body, bold: false, keys: [], page: s.page, cells: [],
        pic: { ref: box(a.x, x2), wide: box(a.x, a.x2), ...(a.kind === 'figure' ? { alt: caption } : { eq: label?.n ?? (at === null ? '' : '?'), say: a.rows.map((r) => rowText(r)).join(' ').replace(LABEL, '').trim().slice(0, 100) }) },
      });
      pics++;
      continue;
    }
    const row = it.row!;
    if (captionRows.has(row) && arts.some((a) => a.kind === 'figure' && a.caption)) continue; // shown under its figure
    if (book.maths && row.good >= 2) findLost(row, s, columns ? undefined : [L - row.size * 0.2, R + row.size * 0.3]);
    const line = lineOf(row, s, book, zoom);
    if (!line) continue;
    if (row.y > notesFrom) notes.push({ ...line, text: line.text.replace(/^\W{0,2}\d{1,2}\s?(?=\p{Lu})/u, '') }); else lines.push(line);
  }
  // a rule from edge to edge closes what stands above it (an exercise)
  for (const q of rules) {
    if (q.x2 - q.x < width * 0.85 || q.x > L + body * 3) continue;
    const y = s.ph - pt(q.y);
    const above = lines.filter((l) => l.y > y).at(-1);
    // (a line far below the text is the edge of the sheet)
    if (above && above.y - y < book.body * 3.2) above.rule = true;
  }
  const shown = arts.reduce((n, a) => n + a.ink, 0);
  return { page: s.page, width: s.pw, height: s.ph, lines, notes, pics, clear: all ? 1 - Math.min(1, (shown * 5) / all) : 0 };
}

const tidyText = (t: string) => t.replace(/^\W{1,3}\s*(?=\p{L})/u, '').replace(/\s+/g, ' ').trim();

/** the number at the right end of a formula: "[2.16]" */
function labelOf(a: Art, R: number, body: number): { n: string; x: number } | null {
  for (const r of a.rows) {
    const last = r.toks.at(-1), prev = r.toks.at(-2);
    if (!last || last.x2 < R - body * 2) continue;
    const alone = !prev || last.x - prev.x2 > body * 0.9;
    const m = LABEL.exec(last.text);
    if (m && alone) return { n: `${Number(m[1])}.${Number(m[2])}${m[3]}`, x: last.x };
    // "[2. 16]" in two parts
    if (prev && prev.x > R - body * 4) { const two = LABEL.exec(prev.text + last.text); const pp = r.toks.at(-3); if (two && (!pp || prev.x - pp.x2 > body * 0.9)) return { n: `${Number(two[1])}.${Number(two[2])}${two[3]}`, x: prev.x }; }
    if (alone && /[\d\])[(]/.test(last.text) && last.x > R - body * 4) return { n: '?', x: last.x };
  }
  return null;
}
/** The number of a formula stands alone at the right edge of the text, however it was read: where its ink begins. */
function numberAt(s: PageScan, a: Art, R: number, body: number): number | null {
  if (a.x2 < R - body * 1.2) return null;
  const c = s.cell, top = Math.max(0, Math.floor(a.y / c)), low = Math.min(s.ink.length - 1, Math.floor(a.y2 / c));
  const has = (k: number) => { for (let r = top; r <= low; r++) if (s.ink[r].charCodeAt(k) > 48) return true; return false; };
  let k = Math.floor((R + body * 0.4) / c);
  while (k > 0 && !has(k)) k--;
  const end = k;
  if ((end + 1) * c < R - body * 1.2) return null;
  let start = end, gap = 0;
  for (; k >= 0 && gap * c < body * 1.1; k--) { if (has(k)) { start = k; gap = 0; } else gap++; if ((end - start) * c > body * 4.6) return null; }
  if (k < 0 || (end - start) * c < body * 1.2) return null;
  let up = Infinity, down = -1;
  for (let r = top; r <= low; r++) for (let i = start; i <= end; i++) if (s.ink[r].charCodeAt(i) > 48) { up = Math.min(up, r); down = Math.max(down, r); }
  if ((down + 1 - up) * c > body * 1.5) return null;
  const over = a.rows.flatMap((r) => r.toks).filter((t) => t.x2 > start * c && t.x < (end + 1) * c);
  return !over.length || over.some((t) => /[[\]]|\d[.,]?\d/.test(t.text)) ? start * c : null;
}
/** where the ink ends left of a place */
function rightEdge(s: PageScan, a: Zone, limit: number): number {
  const c = s.cell;
  let most = 0;
  for (let r = Math.floor(a.y / c); r <= Math.min(s.ink.length - 1, Math.floor(a.y2 / c)); r++) for (let k = Math.floor(limit / c); k >= 0; k--) if (s.ink[r].charCodeAt(k) > 48) { most = Math.max(most, (k + 1) * c); break; }
  return most || limit;
}

/** "… on a string of length a. ψ₁, which carries …": the sentence ends between two signs */
function fullStop(t: Tok, r: Row): boolean {
  const g = t.glyphs.at(-1);
  return !!g && g[0] === '.' && t.glyphs.length > 1 && /[\p{L}\p{N})\]]/u.test(t.glyphs.at(-2)![0]) && (g[5] - g[3]) / r.size < 0.22 && Math.abs(g[5] - baseAt(r, g[2])) / r.size < 0.12;
}

/** roughly how wide a letter is, as a part of the letter size */
const usualWidth = (ch: string) => (/[.,;:'’!|]/.test(ch) ? 0.09 : /[ijlftrsI1()[\]-]/.test(ch) ? 0.18 : /[mwMWOQGNHDUKAV—–]/.test(ch) ? 0.6 : /\p{Lu}/u.test(ch) ? 0.5 : 0.38);
const usualLength = (t: string) => [...t].reduce((n, ch) => n + (/[iljtfr.,;:'’()!|]/.test(ch) ? 0.3 : /[mwMW—–]/.test(ch) ? 0.78 : /\p{Lu}/u.test(ch) ? 0.68 : 0.48), 0);

/** A symbol the engine could make nothing of leaves a hole in the sentence ("But what if is zero?"), although the map of the page
    shows its ink. It gets its own place in the row, so that the reader sees it as it is printed. */
export function findLost(r: { toks: Tok[]; size: number; x: number; x2: number; slope: number; y0: number; x0: number; marks: [number, number][] }, s: PageScan, /** edges of the text, when the ends of the row are worth a look */ edges?: [number, number]): number {
  const c = s.cell, size = r.size;
  const full = (t: Tok) => (t.x2 - t.x) / usualLength(t.text);
  const usual = median(r.toks.filter((t) => t.kind === 'word' && letters(t.text) >= 4).map(full)) || median(r.toks.filter((t) => t.kind === 'word' && letters(t.text) >= 2).map(full));
  if (!usual) return 0;
  // the box of a word that ends in the middle of a letter: the ink beside it is the rest of that word
  const torn = (t: Tok | undefined, end: boolean) => {
    if (!t || t.kind === 'sign') return false;
    const g = end ? t.glyphs.at(-1) : t.glyphs[0];
    return (!!g && g[4] - g[2] < usualWidth(g[0]) * size * 0.5) || (letters(t.text) > 2 && full(t) < usual * 0.8);
  };
  /** the ink between two places, at the height of the letters; from one side only as far as the first real gap */
  const look = (x0: number, x1: number, from: 'left' | 'right' | null) => {
    const base = r.y0 + ((x0 + x1) / 2 - r.x0) * r.slope;
    const top = Math.max(0, Math.floor((base - size * 0.75) / c)), low = Math.min(s.ink.length - 1, Math.floor((base + size * 0.12) / c));
    const at = (q: number, i: number) => (s.ink[q]?.charCodeAt(i) ?? 48) > 48;
    const cols: number[] = [];
    for (let i = Math.ceil(x0 / c); (i + 1) * c <= x1; i++) {
      if (r.marks.some(([a, b]) => (i + 1) * c > a - 2 && i * c < b + 2)) continue;
      for (let q = top; q <= low; q++) if (at(q, i)) { cols.push(i); break; }
    }
    if (!cols.length) return null;
    let own = cols;
    if (from) {
      const way = from === 'left' ? cols : [...cols].reverse();
      const end = way.findIndex((v, k) => k > 0 && (Math.abs(v - way[k - 1]) - 1) * c > size * 0.45);
      own = end < 0 ? way : way.slice(0, end);
    }
    const a = Math.min(...own), b = Math.max(...own);
    let n = 0, up = Infinity, down = -1;
    for (let q = top; q <= low; q++) for (let i = a; i <= b; i++) if (at(q, i)) { n++; up = Math.min(up, q); down = Math.max(down, q); }
    const more = (q: number) => { for (let i = a; i <= b; i++) if (at(q, i)) return true; return false; };
    const tall = (down + 1 - up) * c;
    // what hangs below the line or stands above it belongs to the symbol
    while (up === top && up > 0 && (up - 1) * c > base - size * 1.05 && more(up - 1)) up--;
    while (down === low && (down + 2) * c < base + size * 0.42 && more(down + 1)) down++;
    return { n, x: a * c, x2: (b + 1) * c, y: up * c, y2: (down + 1) * c, tall };
  };
  const out: Tok[] = [];
  let found = 0;
  for (let i = 0; i <= r.toks.length; i++) {
    const a = r.toks[i - 1], b = r.toks[i];
    if ((a && b) || edges) {
      const x0 = a ? a.x2 : edges![0], x1 = b ? b.x : edges![1];
      const m = x1 - x0 > size * 0.5 && !torn(a, true) && !torn(b, false) ? look(x0 + 3, x1 - 3, a && b ? null : a ? 'left' : 'right') : null;
      if (m) {
        const w = (m.x2 - m.x) / size, h = m.tall / size, l = a ? (m.x - x0) / size : 9, e = b ? (x1 - m.x2) / size : 9;
        // beside a symbol even a little ink is a part of it; between two words it must be a letter with a space on both sides
        const beside = (a?.kind === 'sign' && l < 0.5) || (b?.kind === 'sign' && e < 0.5);
        if (Math.min(l, e) < 0.5 && (a && b ? w <= 2 : w <= 1.5) && (beside && a && b ? m.n >= 4 && h >= 0.4 : m.n >= 8 && w >= 0.4 && h >= 0.55 && l >= 0.1 && e >= 0.1)) {
          out.push({ text: '', conf: 0, x: m.x, y: m.y, x2: m.x2, y2: m.y2, pen: 0, glyphs: [], glue: false, kind: 'sign', sure: false });
          found++;
        }
      }
    }
    if (b) out.push(b);
  }
  if (found) { r.toks = out; r.x = Math.min(r.x, ...out.map((t) => t.x)); r.x2 = Math.max(r.x2, ...out.map((t) => t.x2)); }
  return found;
}

/** One row of words: ordinary text, with a cut-out for each formula in it. */
function lineOf(r: Row, s: PageScan, book: ScanStats, zoom: number): Line | null {
  const k = s.ph / s.h;
  const deci = (v: number) => v * k * 10;
  let size = (r.size * k) / zoom;
  // letters are measured a little differently in every line: the usual size is one size
  const many = r.toks.reduce((n, t) => n + letters(t.text), 0);
  // a few letters measure badly: "But" on a line of its own is no heading
  // (neither is "particle." at the end of a paragraph)
  const rest = many < 12 && !r.bold && /^\p{Ll}/u.test(r.toks[0].text);
  if (Math.abs(size - book.body) < book.body * (r.bold ? 0.05 : rest ? 0.6 : many < 12 ? 0.3 : many < 24 ? 0.13 : 0.075)) size = book.body; else size = Math.round(size * 2) / 2;
  const segs: Cell[] = [];
  const cells: Cell[] = [];
  const keys: string[] = [];
  let bolds: string[] = [];
  const endKey = () => { let t = bolds.join(' ').replace(/[—–].*$/, '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu, ''); if (t.split(')').length > t.split('(').length) t = t.replace(/[^\p{L}\p{N}]+$/u, ''); if (letters(t) >= 4 && t.length < 60 && !NOT_KEY.test(t)) keys.push(t); bolds = []; };
  /** "differential (scattering) cross-section" is one term */
  const fat = (t?: Tok) => t?.kind === 'word' && letters(t.text) >= 3 && t.pen / r.size > book.pen * 1.27;
  let text = '', end = 0;
  const put = (str: string, x: number, x2: number, glue: boolean) => {
    const wide = text && x - end > r.size * 1.7;
    if (wide) { text += `\t${str}`; cells.push({ x: x * k, x2: x2 * k, text: str }); } else {
      const joint = text && !glue ? ' ' : '';
      text += joint + str;
      if (cells.length) { const c = cells[cells.length - 1]; c.text += joint + str; c.x2 = x2 * k; } else cells.push({ x: x * k, x2: x2 * k, text: str });
    }
    segs.push({ x: x * k, x2: x2 * k, text: (text === str || wide || glue ? '' : ' ') + str });
    end = x2;
  };
  for (let i = 0; i < r.toks.length; i++) {
    const t = r.toks[i];
    if (t.kind !== 'sign') {
      const n = letters(t.text);
      if (t.kind === 'word' && !r.bold && n >= 3 && t.pen / r.size > book.pen * 1.27) { bolds.push(t.text); if (/[.,;:!?]$/.test(t.text) || (/\)$/.test(t.text) && !fat(r.toks[i + 1]))) endKey(); } else if (!(t.kind === 'word' && n < 3 && bolds.length && t.pen / r.size > book.pen * 1.27)) endKey(); else bolds.push(t.text);
      put(t.text, t.x, t.x2, t.glue);
      continue;
    }
    endKey();
    // a dash between words
    if (/^[—–-]+$/.test(t.text) && r.toks[i - 1]?.kind === 'word' && r.toks[i + 1]?.kind === 'word') { put('–', t.x, t.x2, false); continue; }
    let j = i;
    while (r.toks[j + 1]?.kind === 'sign' && r.toks[j + 1].x - r.toks[j].x2 < r.size * 1.3 && !fullStop(r.toks[j], r)) j++;
    const run = r.toks.slice(i, j + 1);
    i = j;
    const made = cutOf(run, r, s, book);
    // pieces of noise between words
    if (!made) continue;
    if (made.before) { put(made.before + made.mark + made.after, made.x, made.x2, t.glue); if (!made.mark && r.toks[j + 1]) r.toks[j + 1].glue = true; continue; }
    put(made.mark + made.after, made.x, made.x2, t.glue);
  }
  endKey();
  // "or )": the bracket is a piece of the formula below
  const plain = text.replace(/ {2,}/g, ' ').trim().replace(/\s+[)\]}|]$/, (m, at: number, t: string) => (/[([{|]/.test(t.slice(0, at)) ? m : ''));
  if (!plain) return null;
  const mid = (r.x + r.x2) / 2;
  void deci; void mid;
  return {
    text: plain, x: r.x * k, x2: r.x2 * k, y: s.ph - baseAt(r, s.w / 2) * k, size, bold: r.bold, keys: r.bold ? [] : keys,
    cells: cells.length > 1 && cells.every((c) => /[\p{L}\p{N}\uFFF9]/u.test(c.text)) ? cells.map((c) => ({ ...c, text: c.text.trim() })) : [{ x: r.x * k, x2: r.x2 * k, text: plain.replace(/\t/g, ' ') }], segs, page: s.page, scan: true,
  };
}

/** what a wrongly read sign most likely is, for places that can only show letters */
const likely = (t: string) => t.replace(/^([-—–−+]?)[/|]$/, (_, m: string) => `${m}l`).replace(/¢/g, 't').replace(/¥|\{(?=\()/g, 'ψ').replace(/£/g, 'E').replace(/—|–/g, '−').replace(/[«»®©]/g, '').replace(/\|\?|\?(?=[\s)\]]|$)/g, '²');

/** Several signs in a row as one cut-out; brackets and punctuation around them stay text. */
function cutOf(run: Tok[], r: Row, s: PageScan, book: ScanStats): { mark: string; before: string; after: string; x: number; x2: number } | null {
  let glyphs = run.flatMap((t) => (t.glyphs.length ? t.glyphs : [[t.text, 0, t.x, t.y, t.x2, t.y2] as Glyph]));
  const all = () => glyphs.map((g) => g[0]).join('');
  let before = '', after = '';
  const count = (re: RegExp) => (all().match(re) ?? []).length;
  // the bar of "|α⟩" opens it like a bracket
  const opened = () => count(/[([]/g) + (count(/\|/g) % 2);
  // only signs with the size and place of real punctuation: "ψ₁" is read as "v;" and "n²" as "n?"
  const alone = new Set(run.filter((t) => /^;[.,;:]?$/.test(t.text)).flatMap((t) => t.glyphs)); // "j" is read as ";"
  const stop = (g: Glyph) => {
    const b = baseAt(r, g[2]), h = (g[5] - g[3]) / r.size, foot = (g[5] - b) / r.size, head = (b - g[3]) / r.size;
    return g[0] === '.' ? h < 0.22 && Math.abs(foot) < 0.12 : g[0] === ',' ? h < 0.31 && foot > -0.02 && head < 0.22 : g[0] === ';' ? h > 0.4 && head > 0.36 && (head < 0.56 || !alone.has(g)) && foot > 0.03 : g[0] === ':' ? Math.abs(foot) < 0.1 && head > 0.3 && head < 0.56 : /[!?]/.test(g[0]) && Math.abs(foot) < 0.1 && h > 0.5;
  };
  // in a book full of formulas even "«" is a letter the engine does not know (α), and a slash as tall as a letter is an "l"
  // a lone "[" that stands on the line like a letter is an "l"; a real bracket reaches below it
  const letter = (g: Glyph) => { const foot = (g[5] - baseAt(r, g[2])) / r.size, tall = (g[5] - g[3]) / r.size; return /[[(]/.test(g[0]) && (foot < 0.08 || foot > 0.25 || tall > 1); };
  const strange = book.maths && (/[«»]|^\([.,;]/.test(all()) || (glyphs.length === 1 && letter(glyphs[0])) || glyphs.some((g) => (g[5] - g[3]) / r.size > 0.5 && !/[()[\]]/.test(g[0]) && !stop(g)));
  if (!strange && !/[\p{L}\p{N}=<>+≤≥¢¥£€§@#%&{}*]/u.test(all()) && glyphs.length < 3) {
    // a lone bracket, dot or comma belongs to the words beside it, and the rest is a speck
    const t = all(), at = { x: glyphs[0][2], x2: glyphs.at(-1)![4] };
    return /^[.,;:!?)\]]{1,2}$/.test(t) ? { mark: '', before: '', after: t, ...at } : /^[([]$/.test(t) && run.at(-1) !== r.toks.at(-1) ? { mark: '', before: t, after: '', ...at } : null;
  }
  while (glyphs.length > 1 && stop(glyphs.at(-1)!)) after = glyphs.pop()![0] + after;
  while (glyphs.length > 1 && /[)\]]/.test(glyphs.at(-1)![0]) && opened() < count(/[)\]]/g)) { after = glyphs.pop()![0] + after; while (glyphs.length > 1 && stop(glyphs.at(-1)!)) after = glyphs.pop()![0] + after; }
  while (glyphs.length > 1 && /[([]/.test(glyphs[0][0]) && count(/[([]/g) > count(/[)\]]/g)) before += glyphs.shift()![0];
  while (glyphs.length > 1 && /["“”]/.test(glyphs[0][0])) before += glyphs.shift()![0];
  if (!glyphs.length) return null;
  const x = Math.min(...glyphs.map((g) => g[2])), x2 = Math.max(...glyphs.map((g) => g[4]));
  const mid = baseAt(r, (x + x2) / 2);
  const y = Math.min(mid - r.size * 0.78, ...glyphs.map((g) => g[3])), y2 = Math.max(mid + r.size * 0.24, ...glyphs.map((g) => g[5]));
  const top = Math.max(y, mid - r.size * 1.5), low = Math.min(y2, mid + r.size * 0.9);
  const deci = (v: number) => (v * s.ph * 10) / s.h;
  const sure = run.length === 1 && run[0].conf >= 88 && /^[a-zA-Z0-9][.,;:]?$/.test(run[0].text);
  return {
    before, after, x, x2,
    mark: cutMark({ page: s.page, x: deci(x - 2), y: deci(top - 1), w: deci(x2 - x + 4), h: deci(low - top + 2), base: deci(mid - top + 1), size: deci(r.size), guess: likely(all()) || '…', sure }),
  };
}

/** Joins what belongs together over the end of a line or page: key terms in bold, numbers of formulas that could not be read. */
export function finishScan(pages: { lines: Line[] }[]): void {
  const lines = pages.flatMap((p) => p.lines);
  // a sentence that runs into a formula is not complete, and neither is what follows it
  lines.forEach((l, i) => {
    if (l.pic) return;
    const figure = (x?: Line) => !!x?.pic && x.pic.eq === undefined && !!x.pic.alt;
    let a = i - 1, b = i + 1;
    while (b < i + 4 && figure(lines[b])) b++;
    while (a > i - 4 && figure(lines[a])) a--;
    const next = lines[b], before = lines[a];
    if (next?.pic && next.page - l.page <= 1 && next.pic.eq === undefined && !next.pic.alt && !/[.!?:]["”’)]*$/.test(l.text)) next.pic = { ref: next.pic.ref, eq: '', say: '' };
    if (next?.pic?.eq !== undefined && !/[.!?]["”’)]*$/.test(l.text) && !l.bold) l.text += HOLE;
    if (before?.pic?.eq !== undefined && /^\p{Ll}/u.test(l.text)) l.text = HOLE + l.text;
  });
  for (let i = 1; i < lines.length; i++) {
    const a = lines[i - 1], b = lines[i];
    const x = a.keys.at(-1), y = b.keys[0];
    if (!x || !y || a.pic || b.pic) continue;
    const bare = (t: string) => t.replace(/[^\p{L}\p{N}]+$/gu, '');
    if (bare(a.text).endsWith(bare(x)) && !/[.,;:!?)]["”]?$/.test(a.text) && b.text.startsWith(y)) { a.keys[a.keys.length - 1] = /-$/.test(a.text) ? x.replace(/-$/, '') + y : `${x} ${y}`; b.keys.shift(); }
  }
  // "[2.21]", "223]", "[2.23]": the one in the middle must be 2.22
  const eqs = lines.filter((l) => l.pic?.eq);
  const read = (l?: Line) => { const m = l && /^(\d+)\.(\d+)$/.exec(l.pic!.eq!); return m ? [Number(m[1]), Number(m[2])] : null; };
  const near = (a: number[] | null, b: number[] | null, by: number) => !!a && !!b && a[0] === b[0] && b[1] - a[1] === by;
  const good = eqs.map((l, i) => { const b = read(l); return !!b && (near(read(eqs[i - 1]), b, 1) || near(b, read(eqs[i + 1]), 1) || near(read(eqs[i - 2]), b, 2) || near(b, read(eqs[i + 2]), 2)); });
  for (let i = 0; i < eqs.length; i++) {
    if (good[i]) continue;
    let a = i - 1, c = i + 1;
    while (a >= 0 && !good[a]) a--;
    while (c < eqs.length && !good[c]) c++;
    const x = a >= 0 ? read(eqs[a]) : null, y = c < eqs.length ? read(eqs[c]) : null;
    // the last ones before "[4.4]" are 4.3, 4.2 and 4.1, and what is before them belongs to the chapter before
    const own = x && y && x[0] !== y[0] ? y[1] - (c - i) : 0;
    if (own > 0) { eqs[i].pic!.eq = `${y![0]}.${own}`; continue; }
    if (near(x, y, c - a) || (x && !y && i - a === 1) || (x && y && x[0] !== y[0] && i - a === 1 && c - i > 1)) { eqs[i].pic!.eq = `${x![0]}.${x![1] + i - a}`; good[i] = near(x, y, c - a); continue; }
    if (!x && y && y[1] - (c - i) > 0) { eqs[i].pic!.eq = `${y[0]}.${y[1] - (c - i)}`; continue; }
    // the number cannot be known: show it as it is printed
    if (!read(eqs[i])) { eqs[i].pic!.eq = ''; eqs[i].pic!.ref = eqs[i].pic!.wide ?? eqs[i].pic!.ref; }
  }
}

/** How much of the text had to be cut out. */
export const cutShare = (lines: Line[]) => { const t = lines.filter((l) => !l.pic); return t.length ? t.filter((l) => hasCut(l.text)).length / t.length : 0; };
