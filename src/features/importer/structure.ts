// Turns styled paragraphs (from Word, slides, rich text or PDF lines) into headings, lists and paragraphs.
// Many study files have no real heading styles, only bigger or bold lines, so those are worked out here.
import type { Block, ParsedDoc } from './types';
import { inlineEntries, keyLine, noBlank, partOf, starred } from './exam';
import { BULLET, NUMBERED, clean, letterCount, pieces, stripBullet, wordCount } from './textKit';
import { hasCut, titleCuts } from '@/utils/cuts';

export interface Para {
  text: string;
  keys?: string[];
  /** font size (any unit, compared inside one file) */
  size?: number;
  /** the whole line is bold */
  bold?: boolean;
  /** the whole line is coloured, highlighted or underlined */
  hot?: boolean;
  /** underlined words */
  under?: string[];
  /** heading level given by the file itself */
  level?: number;
  list?: { depth: number; num?: boolean; mark?: string };
  /** a table or another finished block that goes here */
  block?: Block;
  /** a footnote */
  note?: boolean;
  /** certainly no heading: the contents pages of the book name all of them */
  body?: boolean;
  /** the exercise of a textbook it is a part of ("2.4") */
  task?: string;
  /** a rule across the page stands under it */
  closed?: boolean;
  /** page or slide number */
  unit?: number;
}

/** "CHAPTER 1", "Lesson 3: Derivatives", "Module 11", "Article IV", "Part II" */
export const NAMED_HEAD = /^(chapter|unit|lesson|module|week|day|part|section|article|topic|lecture|kabanata|aralin|yunit|modyul|artikulo|seksyon|appendix|annex)\s+([\divxlc]+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i;
/** "1.2 Kinds of cells", "III. Results", "A. Definition" */
export const OUTLINE_HEAD = /^(\d{1,2}(\.\d{1,2}){1,3}\.?|[IVX]{1,5}\.|[A-Z]\.)\s+\S/;

/** The font size most of the text is written in. */
export function bodySize(paras: Pick<Para, 'text' | 'size' | 'block'>[]): number {
  const by = new Map<number, number>();
  for (const p of paras) {
    const n = p.text.length || (p.block?.t === 'table' ? p.block.rows.flat().join(' ').length : 0);
    if (p.size && n) by.set(Math.round(p.size * 2) / 2, (by.get(Math.round(p.size * 2) / 2) ?? 0) + n);
  }
  let best = 0, n = -1;
  for (const [s, c] of by) if (c > n) { best = s; n = c; }
  return best;
}

/** Could this line be a title at all? Sentences, equations, list items and numbers cannot. */
export function titleLike(text: string): boolean {
  const t = text.trim();
  if (t.length < 3 || t.length > 110 || wordCount(t) > 14 || letterCount(t) < 3) return false;
  if (/[.;,]$/.test(t) && !/\b(etc|vs|Jr|Sr|Inc)\.$/.test(t) && !NAMED_HEAD.test(t)) return false;
  if (/[=<>≤≥→⇌⇄]/.test(t) || /https?:|www\.|@/.test(t)) return false;
  // chemical formulas and names of compounds: "CH₃–CH₂–CH₃", "2-methylbutane"
  if ((/[₀-₉⁰-⁹]/.test(t) && !/\p{Ll}{4}/u.test(t)) || /^\d+[-,]\S*$/.test(t)) return false;
  if (/^[\p{Ll}]/u.test(t) && !/^[a-z]{1,2}[A-Z]/.test(t)) return false;
  // a multiple-choice option or a question is not a heading
  if (/^[a-eA-E]\)/.test(t) || /^\(?[a-e]\.\s/.test(t) || /_{3,}/.test(t)) return false;
  // "Part I. 1-b 2-a 3-b" is a line of an answer key
  if (inlineEntries(t).length || partOf(t)?.entries.length) return false;
  return letterCount(t) >= t.replace(/\s/g, '').length * 0.5;
}

interface Head { i: number; key: string; rank: number }

export const parasToBlocks = (paras: Para[]): Block[] => blocksOf(paras).map((x) => x.block);

/** the blocks, each with the number of the paragraph it was made from */
function blocksOf(paras: Para[]): { block: Block; i: number }[] {
  const kept = paras.map((p, i) => ({ p, i })).filter(({ p }) => p.block || p.text.trim());
  const list = kept.map((x) => x.p);
  const body = bodySize(list);
  const heads: Head[] = [];
  const formula = (p?: Para) => p?.block?.t === 'pic' && p.block.eq !== undefined;
  const explicit = list.some((p) => p.level !== undefined);

  list.forEach((p, i) => {
    if (p.block || p.note || p.body || p.task) return;
    // whole paragraphs are sometimes written in a heading style by mistake
    const wordy = wordCount(p.text) > 22 || (wordCount(p.text) > 14 && /[.;,]$/.test(p.text));
    if (p.level !== undefined && !wordy) { if (letterCount(p.text) >= 2 || NAMED_HEAD.test(p.text)) heads.push({ i, key: `L${p.level}`, rank: p.level }); return; }
    if (p.list && !(p.bold && !p.list.mark && explicit === false && NAMED_HEAD.test(p.text))) return;
    if (!titleLike(p.text) || BULLET.test(p.text)) return;
    // "Conclusion:" and "Then" in front of a formula, and the exercises of a textbook ("Problem 2.12")
    if ((formula(list[i + 1]) && (wordCount(p.text) < 3 || !p.bold)) || /^(?:problem|exercise)\s+\d+\.\d+[.:]?$/i.test(p.text.trim())) return;
    // "1. Find the slope", "2. Draw the line" one after the other are steps, not titles
    const step = (x?: Para) => !!x && !x.block && /^\(?\d{1,2}[.)]\s/.test(x.text);
    if (step(p) && (step(list[i - 1]) || step(list[i + 1]))) return;
    const big = body > 0 && (p.size ?? 0) >= body * 1.14;
    const next = list[i + 1];
    const prev = list[i - 1];
    if (big) { heads.push({ i, key: `S${Math.round((p.size ?? 0) * 2) / 2}`, rank: 10 - Math.min(5, (p.size ?? 0) / body) }); return; }
    if (keyLine(p.text)?.entries.length === 0) { heads.push({ i, key: 'N', rank: 9 }); return; }
    // a bold line on its own, followed by normal text or a list
    if (p.bold && next && !next.block && (!next.bold || next.list) && !/:\s*\S/.test(p.text.replace(NAMED_HEAD, ''))) { heads.push({ i, key: 'B', rank: 20 }); return; }
    if (p.bold && next?.block) { heads.push({ i, key: 'B', rank: 20 }); return; }
    if (NAMED_HEAD.test(p.text) && wordCount(p.text) <= 12 && (!prev || prev.block || /[.!?:]$/.test(prev.text) || prev.level !== undefined || wordCount(prev.text) <= 12)) { heads.push({ i, key: 'N', rank: 9 }); return; }
    const caps = p.text === p.text.toUpperCase() && letterCount(p.text) >= 5 && wordCount(p.text) >= 1;
    if (caps && next && !next.block && next.text !== next.text.toUpperCase()) heads.push({ i, key: 'C', rank: 19 });
  });

  // "9. 40.0 mL" between list items 8 and 10 is a list item as well, even when it is bold
  const numberOf = (p: Para) => { const m = !p.block && /^\(?(\d{1,3})[.)]\s/.exec(p.text); return m ? Number(m[1]) : null; };
  const nums = list.map((p, i) => ({ i, n: numberOf(p) })).filter((x): x is { i: number; n: number } => x.n !== null);
  const headAt = new Map(heads.map((h) => [h.i, h]));
  for (let moved = true; moved;) {
    moved = false;
    for (let k = 0; k < nums.length; k++) {
      const h = headAt.get(nums[k].i);
      if (!h || h.key.startsWith('L')) continue;
      const beside = [nums[k - 1], nums[k + 1]].some((o, side) => o && Math.abs(o.i - nums[k].i) <= 8 && o.n === nums[k].n + (side ? 1 : -1) && !headAt.has(o.i));
      if (beside) { headAt.delete(h.i); moved = true; }
    }
  }

  // the distinct heading styles become levels 1, 2, 3… from the most to the least important
  const ranks = [...new Set([...headAt.values()].map((h) => h.rank))].sort((a, b) => a - b);
  const levelOf = new Map([...headAt.values()].map((h) => [h.i, Math.min(6, ranks.indexOf(h.rank) + 1)]));

  const all: { block: Block; i: number }[] = [];
  list.forEach((p, i) => {
    const out = { push: (block: Block) => all.push({ block, i: kept[i].i }) };
    if (p.block) { out.push(p.task && (p.block.t === 'pic' || p.block.t === 'table') ? { ...p.block, task: p.task } : p.block); return; }
    const line = clean(levelOf.has(i) && hasCut(p.text) ? titleCuts(p.text) : p.text);
    // the right choice of a quiz may start with a star
    const text = noBlank(p.list?.mark && /^\(?[a-hA-H][.)]/.test(p.list.mark) ? line.replace(/^(?:\*{1,2}|[✓✔☑])\s*(\S.*)$/s, '$1 ✓') : starred(line));
    if (!text) return;
    const keys = p.keys?.filter((k) => k.length < text.length - 1 || k.length < 40);
    const extra = { ...(keys?.length ? { keys } : {}), ...(p.under?.length ? { under: p.under } : {}), ...(p.hot || p.bold ? { hot: true } : {}), ...(p.task ? { task: p.task } : {}) };
    if (p.note) { out.push({ t: 'p', text, note: true }); return; }
    const level = levelOf.get(i);
    if (level) { out.push({ t: 'h', level, text: (stripBullet(text) || text).replace(/\s*:$/, '') }); return; }
    if (p.list) { out.push({ t: 'li', text: stripBullet(text), depth: p.list.depth, num: p.list.num, ...(p.list.mark ? { mark: p.list.mark } : {}), ...extra }); return; }
    if (BULLET.test(text) && text.length > 2) { out.push({ t: 'li', text: stripBullet(text), depth: 0, ...extra }); return; }
    const m = NUMBERED.exec(text);
    if (m && text.length > m[0].length) { out.push({ t: 'li', text: text.slice(m[0].length), depth: 0, num: true, mark: m[0].trim(), ...extra }); return; }
    out.push({ t: 'p', text, ...extra });
  });
  return all;
}

/** Same, but keeps the page each paragraph is on. Heading levels are worked out over the whole file. */
export function parasToUnits(paras: Para[]): Map<number, Block[]> {
  // run once over everything (so sizes are compared across pages), then deal the blocks out again
  const units = new Map<number, Block[]>();
  blocksOf(paras).forEach(({ block, i }) => {
    const u = paras[i].unit ?? 1;
    if (!units.has(u)) units.set(u, []);
    units.get(u)!.push(block);
  });
  return units;
}

/** Paragraphs that go on for pages are cut into readable ones, the same way for every kind of file. */
export function cutLong(doc: ParsedDoc): ParsedDoc {
  if (!doc.units.some((u) => u.blocks.some(goesOn))) return doc;
  return {
    ...doc,
    units: doc.units.map((u) => {
      if (!u.blocks.some(goesOn)) return u;
      const { blocks, at } = cutBlocks(u.blocks);
      return { ...u, blocks, ...(u.pics ? { pics: u.pics.map((x) => ({ ...x, after: at[x.after] ?? blocks.length })) } : {}) };
    }),
  };
}
const goesOn = (b: Block) => (b.t === 'h' ? b.text.length > 300 : (b.t === 'p' || b.t === 'li' || b.t === 'math') && b.text.length > 2500);
/** the blocks with readable paragraphs, and where each old block starts among them */
export function cutBlocks(list: Block[]): { blocks: Block[]; at: number[] } {
  const blocks: Block[] = [], at: number[] = [];
  for (const b of list) {
    at.push(blocks.length);
    if (!goesOn(b) || b.t === 'table' || b.t === 'code' || b.t === 'pic') { blocks.push(b); continue; }
    pieces(b.text).forEach((text, i) => blocks.push(i || b.t !== 'li' ? { t: 'p', text } : { ...b, text }));
  }
  return { blocks, at };
}

/** Number formats of automatic lists: 1 → "1.", "a.", "iv." */
export function listMark(n: number, fmt: string): string {
  const letter = (k: number) => { let s = ''; while (k > 0) { k--; s = String.fromCharCode(97 + (k % 26)) + s; k = Math.floor(k / 26); } return s; };
  const roman = (k: number) => {
    const t: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
    let s = '';
    for (const [v, r] of t) while (k >= v) { s += r; k -= v; }
    return s;
  };
  if (/^(lowerLetter|alphaLc)/i.test(fmt)) return `${letter(n)}.`;
  if (/^(upperLetter|alphaUc)/i.test(fmt)) return `${letter(n).toUpperCase()}.`;
  if (/^(lowerRoman|romanLc)/i.test(fmt)) return `${roman(n)}.`;
  if (/^(upperRoman|romanUc)/i.test(fmt)) return `${roman(n).toUpperCase()}.`;
  return `${n}.`;
}
