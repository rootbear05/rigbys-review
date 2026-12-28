// From a file that has been read (pages with headings, paragraphs, lists, tables) to a study outline:
// main topic → subtopics → sections. Covers, contents pages, reference lists and "Thank you" slides are left out,
// learning outcomes are collected, and long or tiny parts are balanced so every subtopic is worth a lesson.
import type { Block, ParsedDoc } from '@/features/importer/types';
import { keyLine, LABEL_LINE, partOf } from '@/features/importer/exam';
import { calmCaps, titleFromName } from '@/features/importer/textKit';
import { dropCuts } from '@/utils/cuts';
import { bare, hasVerb, isInstruction, isVerb, keyOf, makeLexicon, noEnd, sentencesOf, singular, STOP, wordsOf, type Lexicon } from './language';

export interface Piece { b: Exclude<Block, { t: 'h' }>; u: number; ocr?: boolean }
export type HeadKind = 'normal' | 'generic' | 'example' | 'exercise' | 'answers' | 'summary' | 'glossary' | 'objectives' | 'contents' | 'refs' | 'thanks';

export interface Sec {
  title: string;
  /** "Article III", "Chapter 2": kept in front of the title */
  label: string;
  rank: number;
  /** heading size as the reader saw it (1 = biggest) */
  level: number;
  kind: HeadKind;
  u: number;
  pieces: Piece[];
  kids: Sec[];
  /** the title was made up from the words of the text */
  auto?: boolean;
}

export interface SubPlan { name: string; secs: Sec[]; from: number; to: number }
export interface MainPlan { name: string; about: string; objectives: string[]; subs: SubPlan[] }
export interface DocPlan { title: string; mains: MainPlan[]; lex: Lexicon; root: Sec }

// ---------- what a heading is for ----------
const OBJECTIVES = /^(?:(?:intended|specific|general|main|lesson|course|unit|module|expected|student|learning|most essential)\s+){0,3}(?:objectives?|outcomes?|competenc(?:y|ies)|targets?|goals?)(?:\s*\(.*\))?$|^what you(?:['’]ll| will) learn$|^(?:mga )?layunin(?: ng aralin)?$/i;
const CONTENTS = /^(?:table of contents?|contents?|outline|agenda|topics?(?: covered| outline| for today| to cover)?|(?:lesson|course|module|chapter|unit) (?:outline|contents?|lessons|topics)|flow of (?:the )?(?:discussion|presentation)|(?:mga )?nilalaman|talaan ng (?:mga )?nilalaman|mga paksa)$/i;
const REFS = /^(?:(?:list of )?references?(?: (?:and|for|list|cited|used)\b.*)?|.{3,40}\breferences|bibliography|works cited|(?:image |photo |picture )?(?:sources?|credits?)|citations?|(?:for )?further readings?|suggested readings?|acknowledge?ments?|about the authors?|copyright.*|index|(?:mga )?sanggunian|pasasalamat)$/i;
const THANKS = /^(?:thank(?:s| you)\b.*|the end|end of (?:the )?(?:lesson|module|presentation|lecture|discussion|slides?|document).*|(?:any )?questions?|q ?& ?a|(?:maraming )?salamat\b.*|good luck\b.*|see you\b.*|congratulations.*|goodbye.*)$/i;
const EXERCISE = /^(?:(?:part|test) \w+[:.\s–—-]+)?(?:identification|enumeration|modified true or false|problem solving)\b(?=$|[\s:.,;(–—·-])|\b(?:exercises?|class practice|your turn|try to (?:answer|solve)|now you try|learning activit(?:y|ies)|practice(?: problems?| questions?| set| test)?|self[- ]*(?:learning activity|check|assessment|test|evaluation)|seat ?works?|activit(?:y|ies)|home ?works?|assignments?|quiz(?:zes)?|assessments?|(?:review|guide|discussion|reflection) questions?|check ?point|check your (?:understanding|progress|knowledge)|test yourself|try (?:this|it|these)|worksheets?|drills?|problem set|let['’]s (?:try|practice)|(?:further|additional|supplementary|chapter|end[- ]of[- ]chapter|review|more) (?:problems|exercises|questions)|(?:post|pre)[- ]?test|pagsasanay|gawain|pagtataya|takdang[- ]aralin|pagsusulit|multiple choice|true or false|matching type|fill in the blanks?|essay)\b/i;
const ANSWERS = /^(?:(?:practice|exercise|quiz|activity|suggested|correct|sample) )?(?:answers?(?: keys?)?|solutions?|key to corrections?)(?:\s*(?:[·:–—-]|to\b|for\b|of\b|part\b).*)?$|^susi sa pagwawasto$|^mga sagot$/i;
const EXAMPLE = /^(?:(?:worked|solved|sample|more|another|additional|illustrative|other|extra) )?(?:examples?|sample problems?|problems?|illustrations?|halimbawa)\b|\b(?:worked|solved) (?:examples?|problems?)\b|\bcase stud(?:y|ies)\b|\bexamples?$/i;
const SUMMARY = /^(?:(?:chapter |lesson |module |unit |topic |quick |final )?summary|key (?:points?|takeaways?|ideas?|concepts?)|takeaways?|(?:in )?conclusions?|recap|wrap[- ]?up|(?:points|things) to remember|remember|generali[sz]ations?|buod|paglalahat|kongklusyon|konklusyon|tandaan)$/i;
const GLOSSARY = /^(?:glossary(?: of terms)?|(?:key|important) (?:terms?|words?|vocabulary)(?: and definitions?)?|vocabulary(?: words?| list)?|definitions?(?: of (?:key |important )?terms?)?|terms? to remember|terminolog(?:y|ies)|talasalitaan)$/i;
const GENERIC = /^(?:introduction|overview|background(?: information)?|discussions?|lessons?(?: proper)?|core ideas?|contents?|motivation|abstraction|analysis|applications?|notes?|lecture(?: notes)?|preface|foreword|prologue|epilogue|panimula|pagtalakay|talakayan|introduksyon|others?|additional (?:information|notes)|continued|cont|module|unit|chapter|topic|part|general|warm[- ]?up|review|preliminary|rationale|slide \d+|page \d+|sheet ?\d+)$/i;
const NUM_WORD = '(?:[ivxlc]+|\\d+(?:[.-]\\d+)*|[a-z]|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)';
const STRUCT_WORD = '(?:chapter|unit|module|lesson|part|section|article|topic|week|day|lecture|session|quarter|kabanata|aralin|yunit|modyul|bahagi|artikulo|seksyon|title|book|canto)';
const STRUCT = new RegExp(`^(${STRUCT_WORD}(?:\\.?\\s+(?:no\\.?\\s*|#\\s*)?${NUM_WORD}|\\s*#?\\s*\\d+(?:\\.\\d+)*))(?=$|[\\s:.,–—-])[\\s:.,–—-]*`, 'i');
const COUNTER = /^((?:\d+(?:\.\d+)+|\d{1,2}|[IVX]{1,5}|[A-Z](?:\.\d+)*)[.):]?|\([a-zA-Z0-9]{1,3}\))\s+(?=\S)/;

const plain = (t: string) => noEnd(t.replace(STRUCT, '').replace(/^\s*(?:\d+(?:\.\d+)*|[IVX]{1,5}|[A-Z])[.)]\s+/, '')).replace(/[!?#]+$/, '').trim();

export function headKind(title: string): HeadKind {
  const t = plain(title) || noEnd(title);
  if (OBJECTIVES.test(t)) return 'objectives';
  if (CONTENTS.test(t)) return 'contents';
  if (REFS.test(t)) return 'refs';
  if (THANKS.test(t)) return 'thanks';
  if (ANSWERS.test(t)) return 'answers';
  const part = partOf(title);
  if (part?.ask && part.ask !== 'solve' && (part.type || wordsOf(title).length > 4)) return 'exercise';
  if (SUMMARY.test(t)) return 'summary';
  if (GLOSSARY.test(t)) return 'glossary';
  if (EXAMPLE.test(t) && wordsOf(t).length <= 9) return 'example';
  if (EXERCISE.test(t) && (wordsOf(t).length <= 8 || /^(?:(?:part|test) \w+[:.\s–—-]+)?(?:identification|enumeration|multiple choice|(?:modified )?true or false|matching type|problem solving|practice|quiz)\b/i.test(t))) return 'exercise';
  if (GENERIC.test(t)) return 'generic';
  return 'normal';
}

/** a task for the student, not a fact: "Find the pH of …", "What is …?", "1. ______ is the …" */
export const isTask = (s: string) => /\?\s*$|_{3,}/.test(s) || isInstruction(s.replace(/^\W*(?:\d+|[a-z])[.)]\s*/i, '')) || /^(?:directions?|instructions?|panuto)\b/i.test(s);

// ---------- lines that are not study material ----------
const JUNK = /^(?:\W*(?:time allotment|time allotted|allotted time|duration)\s*:.*|page \d+(?: of \d+)?|\d+|slide \d+|name\s*:?[\s_]*|(?:name|date|score|section|course|grade|year|teacher|instructor|professor|student no\.?|block)\s*:?\s*_{2,}.*|(?:prepared|presented|submitted|compiled|reported|written|discussed|edited|made|created) (?:by|to)\b.*|instructor\s*:.*|professor\s*:.*|https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+|all rights reserved.*|copyright\b.*|©.*|(?:image|photo|picture|source|credit)s?\s*:\s*\S.*|retrieved (?:from|on)\b.*|click to (?:add|edit)\b.*|confidential|draft)$/i;
/** an entry of a reference list: "Smith, J. (2019). Title. Publisher." */
const CITATION = /^\p{Lu}[\p{L}'’-]+,\s+\p{Lu}\.(?:\s*\p{Lu}\.)*.*\(\s*(?:n\.d\.|(?:19|20)\d\d[^)]*)\)/u;

const textOf = (p: Piece): string => (p.b.t === 'table' ? p.b.rows.map((r) => r.join(' ')).join(' ') : p.b.t === 'pic' ? '' : dropCuts(p.b.text));
export const taskOf = (p: Piece): string | undefined => ('task' in p.b ? p.b.task : undefined);
/** an exercise of a textbook or a footnote: shown in the lesson, but no facts are taken from it */
export const isAside = (p: Piece): boolean => !!taskOf(p) || (p.b.t === 'p' && !!p.b.note);
/** a part without its exercises and footnotes (the same object when it has none) */
export function mainText(s: Sec): Sec {
  const kids = s.kids.map(mainText), some = s.pieces.some(isAside);
  return some || kids.some((k, i) => k !== s.kids[i]) ? { ...s, pieces: some ? s.pieces.filter((p) => !isAside(p)) : s.pieces, kids } : s;
}
export const pieceWords = (p: Piece) => (p.b.t === 'pic' ? 12 : p.b.t === 'code' ? Math.min(60, wordsOf(p.b.text).length) : wordsOf(textOf(p)).length);
export const ownWords = (s: Sec) => s.pieces.reduce((n, p) => n + pieceWords(p), 0);
const allText = (s: Sec): string => [...s.pieces.map(textOf), ...s.kids.map((k) => `${k.title} ${allText(k)}`)].join(' ');
export const sizeOf = (s: Sec): number => ownWords(s) + s.kids.reduce((n, k) => n + sizeOf(k), 0);
const lastUnit = (s: Sec): number => Math.max(s.u, ...s.pieces.map((p) => p.u), ...s.kids.map(lastUnit));

/** "Alkanes (cont.)" and "Alkanes 2" belong to "Alkanes" */
const sameTitleKey = (t: string) => keyOf(plain(t).replace(/\s*[([]?\s*(?:cont(?:inued|['’]?d|\.)?|part \w+|\d+\/\d+|\d+ of \d+)\s*[)\]]?\s*$/i, '').replace(/\s+(?:\d|i{1,3}|iv|v)$/i, ''));

// ---------- headings in order ----------
interface Head { text: string; level: number; u: number; at: number }
type Item = { h: Head } | { p: Piece };

/** "The formula below is the method for …" printed in bold is a sentence, not a title */
function reads(t: string): boolean {
  const w = wordsOf(t);
  if (/\?$/.test(t)) return false;
  if (w.length >= 5 && /[.…]$/.test(t) && hasVerb(t)) return true;
  if (w.length >= 8 && /\b(?:is|are|was|were|has|have|can|will|be|the|of|and|by|with|to|a|an|for)[…:]?$/i.test(t)) return true;
  if (w.length >= 9 && /\b(?:is|are|was|were|has|have|can|will|does|do)\b/i.test(t)) return true;
  const m = t.match(STRUCT);
  return !!m && /^\p{Ll}/u.test(t.slice(m[0].length)) && hasVerb(`x ${t.slice(m[0].length)}`);
}

/** "Types of forces" and "Kinds of chemical changes" are titles, although "forces" and "changes" look like verbs */
const acts = (t: string) => hasVerb(t.replace(/\b(of|the|an?|in|on|by|for|from|with|between|among|into|to)\s+\S+/gi, '$1 x').replace(/(\b(?:of|in|on|for|from|with|between|to)\b.*)\s\S+$/i, '$1 x'));
const lead = (b: Block | undefined) => (b && (b.t === 'p' || b.t === 'li') ? b.text : '');
/** a short line on its own that opens a part, in files that do not mark their headings */
function opens(blocks: Block[], i: number): boolean {
  const b = blocks[i];
  if (b.t !== 'p') return false;
  const t = b.text.trim();
  const w = wordsOf(t);
  if (w.length > 7 || t.length < 4 || t.length > 60 || !/^\p{Lu}/u.test(t) || /[.,;=→]$/.test(t) || /[=→⇌]/.test(t)) return false;
  // "Answer: Paris" and "II. True or False" are lines of a quiz
  if (LABEL_LINE.test(t) || keyLine(t)?.entries.length || partOf(t)) return false;
  // "Thus", "Notice that" in front of a formula
  if ([blocks[i + 1], blocks[i - 1]].some((x) => x?.t === 'pic' && x.eq !== undefined)) return false;
  const kind = headKind(t);
  if (kind !== 'normal' && kind !== 'thanks') return true;
  if (/:$/.test(t) || acts(t) || !/^[\p{L}\p{M}\s'’&,()/-]+$/u.test(t) || !/\p{L}{4}/u.test(t) || /^the number of\b/i.test(t)) return false;
  const nx = blocks[i + 1];
  const next = lead(nx);
  // "Aspirin" above "Class: NSAID", "Liquidity ratios" above "Current ratio = …"
  const LINE = /^[^.]{1,45}?(?::\s|\s=\s)\S/;
  if (nx?.t === 'p' && w.length <= 6 && LINE.test(next) && (i === 0 || blocks[i - 1].t !== 'p' || LINE.test(lead(blocks[i - 1])) || wordsOf(lead(blocks[i - 1])).length > 8)) return true;
  const after = !!nx && ((nx.t === 'p' && wordsOf(next).length >= 9) || ((nx.t === 'table' || nx.t === 'li') && w.length >= 2 && w.length <= 6));
  const before = lead(blocks[i - 1]);
  return after && !/[,:]$/.test(before) && (i === 0 || wordsOf(before).length > 8 || blocks[i - 1].t !== 'p');
}

/** "Unit lessons: Lesson 5.1 The Data, Lesson 5.2 Measures of …" on the first pages: names for later headings */
function lessonList(doc: ParsedDoc): Map<string, string> {
  const names = new Map<string, string>();
  const re = new RegExp(`(${STRUCT_WORD}\\s+\\d+(?:\\.\\d+)*)[\\s:.,–—-]+(.+?)(?=\\s+${STRUCT_WORD}\\s+\\d|$)`, 'gi');
  for (const u of doc.units.slice(0, 4)) {
    const found: [string, string][] = [];
    for (const b of u.blocks) {
      if (b.t === 'table' || b.t === 'code' || b.t === 'math' || b.t === 'pic') continue;
      if (!STRUCT.test(b.text) || wordsOf(b.text).length > 60) continue;
      for (const m of b.text.matchAll(re)) if (wordsOf(m[2]).length <= 12) found.push([keyOf(m[2]).replace(/^the /, ''), m[1]]);
    }
    if (found.length >= 3) for (const [k, v] of found) if (k && !names.has(k)) names.set(k, v);
  }
  return names;
}

const RULER = /[=~*#^]{5,}|-{6,}|\.{8,}/;
const RULERS = /[=~*#^]{5,}|-{6,}|\.{8,}/g;
function flow(doc: ParsedDoc, names: Map<string, string>): Item[] {
  const items: Item[] = [];
  let at = 0;
  const listed = new Set<string>();
  for (const u of doc.units) {
    const pics = [...(u.pics ?? [])].sort((a, b) => a.after - b.after);
    const putPics = (upTo: number) => { while (pics.length && pics[0].after <= upTo) { const x = pics.shift()!; items.push({ p: { b: { t: 'pic', ref: x.ref, alt: x.alt }, u: u.n } }); } };
    const named = u.label && !/^(?:(?:sheet|slide|page|section|part|chapter)\s*\d*|[\d:.,\s–-]+)$/i.test(u.label.trim());
    if (named && !(u.blocks[0]?.t === 'h' && keyOf(u.blocks[0].text) === keyOf(u.label!))) items.push({ h: { text: u.label!, level: 0, u: u.n, at: at++ } });
    u.blocks.forEach((raw, i) => {
      putPics(i);
      if (raw.t === 'pic' || (raw.t === 'p' && raw.note)) { items.push({ p: { b: raw, u: u.n, ...(u.ocr ? { ocr: true } : {}) } }); return; }
      let b: Exclude<Block, { t: 'pic' }> = raw;
      // rules drawn with characters ("======") are not text
      if (b.t !== 'table' && b.t !== 'code' && RULER.test(b.text)) { const text = b.text.replace(RULERS, ' ').replace(/\s+/g, ' ').trim(); if (!/[\p{L}\p{N}]/u.test(text)) return; b = { ...b, text }; }
      // the entries of a lesson list are not the lessons themselves
      if (names.size && b.t !== 'table' && b.t !== 'code' && b.t !== 'math' && u.n <= (doc.units[3]?.n ?? 4)) {
        const m = b.text.match(STRUCT);
        const k = m ? keyOf(b.text.slice(m[0].length)).replace(/^the /, '') : '';
        if (m && !listed.has(k) && [...names.keys()].some((x) => k.startsWith(x) && x.length > 3)) { listed.add(k); return; }
      }
      if (b.t === 'h' && JUNK.test(b.text.trim())) return;
      if (b.t === 'h' && reads(b.text.trim())) b = { t: 'p', text: b.text, keys: [] };
      if (b.t === 'h') {
        let text = b.text.trim();
        const k = keyOf(text).replace(/^the /, '');
        const name = STRUCT.test(text) ? undefined : [...names.keys()].find((x) => k === x || (x.includes(' ') && ` ${k} `.includes(` ${x} `) && k.length < x.length + 14));
        if (name) { text = `${names.get(name)} ${text}`; names.delete(name); }
        items.push({ h: { text, level: b.level, u: u.n, at: at++ } });
        return;
      }
      if (!doc.deck && !doc.sure && opens(u.blocks, i)) { items.push({ h: { text: noEnd((b as { text: string }).text.trim()), level: 6.6, u: u.n, at: at++ } }); return; }
      // "a. 1066" is a choice, a lone "1066" is a page number
      if (b.t !== 'table' && b.t !== 'code' && ((JUNK.test(b.text.trim()) && !(b.t === 'li' && b.mark && /^\d+$/.test(b.text.trim()))) || CITATION.test(b.text.trim()))) return;
      items.push({ p: { b, u: u.n, ...(u.ocr ? { ocr: true } : {}) } });
    });
    putPics(Infinity);
  }
  return items;
}

/** Headings that repeat on many pages are a running part name (above the title) or a footer (below it). */
function dropRepeats(items: Item[]): Item[] {
  const spots = new Map<string, { first: number; later: number; units: Set<number> }>();
  let unit = -1, seen = 0;
  for (const it of items) {
    if (!('h' in it)) { if (it.p.b.t !== 'pic') seen = Math.max(seen, 1); continue; }
    if (it.h.u !== unit) { unit = it.h.u; seen = 0; }
    const k = keyOf(it.h.text);
    const e = spots.get(k) ?? { first: 0, later: 0, units: new Set<number>() };
    if (seen === 0) e.first++; else e.later++;
    e.units.add(it.h.u);
    spots.set(k, e);
    seen++;
  }
  let running = '';
  return items.filter((it, i) => {
    if (!('h' in it)) return true;
    const k = keyOf(it.h.text);
    const e = spots.get(k)!;
    if (e.units.size < 3) return true;
    if (e.later > e.first) { // below the title: a footer, unless something is written under it
      const nx = items[i + 1];
      return !!nx && 'p' in nx && nx.p.u === it.h.u && nx.p.b.t !== 'pic';
    }
    const nx = items[i + 1];
    if (nx && 'h' in nx && nx.h.u === it.h.u) { // above the title: the name of the part
      if (running === k) return false;
      running = k;
      it.h.level = Math.min(it.h.level, nx.h.level) - 0.6;
    }
    return true;
  });
}

const RANKS: [RegExp, number][] = [
  [/^(?:book|quarter|unit|module|part|title|yunit|modyul|bahagi)/i, -3], [/^(?:chapter|week|kabanata)/i, -2], [/^(?:lesson|topic|lecture|session|day|aralin)/i, -1.5], [/^(?:article|artikulo)/i, -1.2], [/^(?:section|seksyon)/i, -1],
];

function tree(items: Item[], deck: boolean, sure = false): Sec {
  const root: Sec = { title: '', label: '', rank: -99, level: 0, kind: 'normal', u: items.length ? ('h' in items[0] ? items[0].h.u : items[0].p.u) : 1, pieces: [], kids: [] };
  // 1. headings with their labels: "Lesson" / "Chapter 3" standing above the real title
  interface Node { h: Head; label: string; title: string; kind: HeadKind; rank: number; body: Piece[] }
  const nodes: Node[] = [];
  const lead: Piece[] = [];
  for (const it of items) {
    if ('p' in it) { (nodes.at(-1)?.body ?? lead).push(it.p); continue; }
    const m = it.h.text.match(STRUCT);
    const label = m && !/\s[a-z]$/.test(m[1]) ? m[1] : '';
    nodes.push({ h: it.h, label, title: label ? it.h.text.slice(m![0].length).trim() : it.h.text, kind: 'normal', rank: it.h.level, body: [] });
  }
  const merged: Node[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i], nx = nodes[i + 1];
    const bareLabel = (n.label && !n.title) || /^(?:lesson|module|unit|chapter|topic|part|aralin|modyul|yunit|kabanata)$/i.test(n.title.trim());
    if (bareLabel && !n.body.length && nx && nx.h.u - n.h.u <= 1 && !nx.label && headKind(nx.title) === 'normal') {
      nx.label = n.label || ' ';
      nx.rank = Math.min(nx.rank, n.rank);
      continue;
    }
    merged.push(n);
  }
  // 2. what each heading is for, and how high it stands
  const count = (f: (n: Node) => boolean) => merged.filter(f).length;
  for (const n of merged) {
    n.kind = headKind(n.title || n.label);
    if (n.label.trim()) {
      const kind = n.label.trim().split(/[\s.]/)[0].toLowerCase();
      const r = RANKS.find(([re]) => re.test(kind))?.[1] ?? -1;
      n.rank = count((x) => x.label.trim().toLowerCase().startsWith(kind)) > 1 ? r : Math.min(n.rank, r);
    } else if (n.label) n.rank = -1.5;
  }
  // "Afterword" stands beside "Chapter 11" when the contents pages say so
  if (sure) for (const n of merged) {
    if (n.label.trim() || n.kind !== 'normal') continue;
    const beside = merged.filter((x) => x.label.trim() && x.h.level === n.h.level);
    if (beside.length >= 2 && beside.every((x) => x.rank === beside[0].rank)) n.rank = beside[0].rank;
  }
  // "1. Local history", "2. Oral history" between plain titles of the same size: the numbered ones are the parts
  for (const lv of new Set(merged.map((n) => n.rank))) {
    const same = merged.filter((n) => n.rank === lv && n.kind === 'normal');
    const num = same.filter((n) => /^\d{1,2}[.)]\s/.test(n.title) || /^[IVX]{1,4}[.)]\s/.test(n.title));
    if (num.length >= 2 && num.length <= same.length * 0.6 && /^(?:1|I)[.)]/.test(num[0].title)) num.forEach((n) => { n.rank -= 0.5; });
  }
  // a title with nothing under it, followed by a title of the same size, opens a part
  const empties = merged.filter((n, i) => !n.body.length && n.kind === 'normal' && merged[i + 1] && merged[i + 1].rank <= n.rank && merged[i + 1].kind === 'normal' && merged[i + 1].h.u - n.h.u <= 1);
  if (empties.length >= 2 || (empties.length === 1 && !deck)) for (const n of empties) { const nx = merged[merged.indexOf(n) + 1]; n.rank = Math.min(n.rank, nx.rank) - 0.4; }
  // helpers ("Example", "Discussion", "Practice") stay inside the part they follow
  merged.forEach((n, i) => {
    if (n.kind === 'normal' || n.kind === 'glossary' || n.label.trim()) return;
    const nx = merged[i + 1];
    if (nx && nx.h.u === n.h.u && nx.h.level > n.h.level && n.kind !== 'generic') return;
    const before = merged[i - 1];
    if (deck && before && before.h.u < n.h.u) {
      const slide = merged.slice(0, i).reverse().find((x) => x.kind === 'normal' && merged[merged.indexOf(x) - 1]?.h.u !== x.h.u);
      if (slide && slide.rank < 7) { n.rank = slide.rank + 0.3; return; }
    }
    n.rank = Math.max(n.rank, 7);
  });

  // 3. build the tree
  root.pieces.push(...lead);
  const stack: Sec[] = [root];
  for (const n of merged) {
    while (stack.length > 1 && stack.at(-1)!.rank >= n.rank) stack.pop();
    const up = stack.at(-1)!;
    const prev = up.kids.at(-1);
    const sec: Sec = { title: n.title || n.label.trim(), label: n.title ? n.label.trim() : '', rank: n.rank, level: n.h.level, kind: n.kind, u: n.h.u, pieces: n.body, kids: [] };
    // ("Group 1" and "Group 2" of a text are two parts, "Alkanes 1" and "Alkanes 2" on slides are one)
    const counted = !deck && /\d$/.test(plain(prev?.title ?? '')) && /\d$/.test(plain(sec.title)) && plain(prev!.title) !== plain(sec.title);
    if (prev && !counted && prev.kind === sec.kind && sameTitleKey(prev.title) && sameTitleKey(prev.title) === sameTitleKey(sec.title) && prev.label === sec.label) {
      // the same title again: one section over several slides
      if (prev.kids.length && sec.pieces.length) prev.kids.push({ ...sec, title: '', kids: [] }); else prev.pieces.push(...sec.pieces);
      stack.push(prev);
      continue;
    }
    up.kids.push(sec);
    stack.push(sec);
  }
  return root;
}

// ---------- cleaning the tree ----------
function takeObjectives(s: Sec): string[] {
  const out: string[] = [];
  const add = (t: string) => { const x = noEnd(t).trim(); if (x.length > 8 && x.length < 260 && !/\b(?:should|will|must) (?:be able to|have)\b[:\s]*$|^(?:at|by) the end\b|^after (?:this|studying|completing)\b.*\bto$/i.test(x)) out.push(x); };
  const walk = (x: Sec) => {
    for (const p of x.pieces) if (p.b.t === 'p' || p.b.t === 'li') {
      const inline = p.b.text.match(/^(?:at|by|after)\b[^:]*:\s*(.+)$/i);
      add(inline ? inline[1] : x.title && x !== s ? `${x.title}: ${p.b.text}` : p.b.text);
    }
    x.kids.forEach(walk);
  };
  walk(s);
  return out;
}

/** "To clarify the meaning of …" in a list of goals ("To measure it, we need …" is a sentence) */
const isAim = (t: string) => /^\W*to\s/i.test(t) && !/,\s+(?:it|we|one|the|an?|this|these|that|there|they|he|she|let|you)\b/i.test(t);
/** A sentence that tells something about the subject: no goal, no source, no entry of a contents list, no greeting. */
const tells = (p: Piece, loose = false): boolean => {
  if (p.b.t !== 'p' && p.b.t !== 'li') return false;
  const t = textOf(p).trim(), w = wordsOf(t);
  return w.length > 5 && hasVerb(t) && !isTask(t) && !isAim(t) && !isVerb(bare(w[0])) && (loose || /[.!]["”’)]*$/.test(t)) && !JUNK.test(t) && !CITATION.test(t)
    && !/https?:|\bwww\.|\bisbn\b|\bdoi\b|\bretrieved\b|\(\s*(?:19|20)\d\d[a-z]?\s*\)|\b(?:19|20)\d\d\W*$|\b(?:pp?|vols?|eds?)\.\s*\d|\b(?:press|publish(?:ers?|ing)|journal)\b|\.{4,}|\b(?:you|your|me|my|students?|learners?|pupils?|able to)\b/i.test(t);
};
const telling = (s: Sec): number => s.pieces.filter((p) => tells(p)).length + s.kids.reduce((n, k) => n + telling(k), 0);

/** Text under "Contents", "Objectives", "References" or "Thank you" that does not belong there: the heading it had was not recognised, or there was none. */
function spill(k: Sec, deck: boolean): Sec[] {
  const good = (p: Piece) => tells(p, deck && p.u !== k.u);
  const from = k.pieces.findIndex(good);
  const rest = from < 0 ? [] : k.pieces.slice(from).filter((p) => k.kind !== 'objectives' || !isAim(textOf(p)));
  const n = rest.filter(good).length;
  const long = rest.some((p) => p.b.t === 'p' && good(p) && wordsOf(textOf(p)).length >= 25);
  const own = (n >= 2 || long) && n >= rest.filter((p) => p.b.t === 'p' || p.b.t === 'li').length * 0.5;
  return [...(own ? [{ ...k, title: '', label: '', kind: 'normal' as const, u: rest[0].u, pieces: rest, kids: [] }] : []), ...k.kids.filter((x) => telling(x) >= 2)];
}

function prune(s: Sec, goals: string[], deck: boolean, whole = sizeOf(s)) {
  s.kids = s.kids.flatMap((k) => {
    if (k.kind === 'objectives' || k.kind === 'refs' || k.kind === 'thanks' || k.kind === 'contents') {
      const text = spill(k, deck), kept = new Set(text.flatMap((x) => x.pieces));
      if (k.kind === 'objectives') goals.push(...takeObjectives({ ...k, pieces: k.pieces.filter((p) => !kept.has(p)), kids: k.kids.filter((x) => !text.includes(x)) }));
      if (k.kind === 'contents' && !text.length && sizeOf(k) > 220) return [k];
      text.forEach((x) => prune(x, goals, deck, whole));
      return text;
    }
    prune(k, goals, deck, whole);
    return [k];
  });
  // "Activity" is a quantity in physics and "Practice" may be a plain title: look at what is written there
  if (s.kind === 'exercise') {
    const lines = [...s.pieces, ...s.kids.flatMap((k) => k.pieces)].filter((p) => p.b.t === 'p' || p.b.t === 'li').map(textOf);
    if (lines.length && !lines.some(isTask) && !/\b(?:exercises?|quiz|homework|assignments?|seat ?works?|pagsasanay|gawain|tests?|learning activity|problems?|questions?)\b/i.test(s.title)) s.kind = 'normal';
  }
  // a whole chapter written after the word "Example" is not one example
  if ((s.kind === 'example' || s.kind === 'answers') && (sizeOf(s) > 600 || (sizeOf(s) > whole * 0.6 && s.pieces.filter((p) => tells(p) && !/\d/.test(textOf(p))).length >= Math.max(3, s.pieces.length / 2)))) s.kind = 'normal';
  // "Solutions" is also a topic in chemistry
  if (s.kind === 'answers' && /^solutions?\b/i.test(s.title) && /\b(?:solvents?|solutes?|dissolv\w+|homogeneous|molarity|molality|solubility)\b/i.test(allText(s))) s.kind = 'normal';
  // objectives written as a paragraph
  const keep: Piece[] = [];
  for (let i = 0; i < s.pieces.length; i++) {
    const p = s.pieces[i];
    if (p.b.t === 'p' && /^(?:at|by) the end of (?:the|this)\b.*\b(?:able to|should|will)\b|^after (?:studying|completing|this)\b.*\bable to\b/i.test(p.b.text)) {
      let j = i + 1;
      const got: string[] = [];
      while (j < s.pieces.length && (s.pieces[j].b.t === 'li' || (s.pieces[j].b.t === 'p' && isInstruction(textOf(s.pieces[j]))))) got.push(textOf(s.pieces[j++]));
      if (got.length) { goals.push(...got.map(noEnd)); i = j - 1; continue; }
    }
    keep.push(p);
  }
  // slides that build up line by line repeat what the one before said
  const said = new Set<string>();
  // ("and hence" stands in front of many formulas)
  const formula = (p?: Piece) => p?.b.t === 'pic' && p.b.eq !== undefined;
  s.pieces = keep.filter((p, i) => { const k = p.b.t === 'pic' ? '' : keyOf(textOf(p)); if (k.length < 8 || isAside(p) || formula(keep[i + 1]) || formula(keep[i - 1])) return true; if (said.has(k)) return false; said.add(k); return true; });
  s.kids = s.kids.filter((k) => k.pieces.length || k.kids.length);
}

/** "Chapter 1" with a "Chapter 2" further on is the first chapter, not the name of the file */
function hasNext(h: Sec, root: Sec): boolean {
  const word = (s: Sec) => s.label.match(/^\p{L}+/u)?.[0].toLowerCase() ?? '';
  const look = (s: Sec): boolean => s.kids.some((k) => (!!k.label && word(k) === word(h) && keyOf(k.label) !== keyOf(h.label)) || look(k));
  return !!word(h) && look(root);
}

/** the first slide or page when it only holds the title, names and a course code */
function takeCover(root: Sec, doc: ParsedDoc): { title: string | null; about: string | null; seen: boolean } {
  const first = doc.units[0]?.n;
  if (first === undefined || doc.units.length < 3 || !(doc.deck || doc.unitName === 'page' || doc.unitName === 'slide')) return { title: null, about: null, seen: false };
  const heads: Sec[] = [];
  const walk = (s: Sec) => { for (const k of s.kids) if (k.u === first) { heads.push(k); walk(k); } };
  walk(root);
  const on = [...root.pieces.filter((p) => p.u === first), ...heads.flatMap((h) => h.pieces.filter((p) => p.u === first))];
  const words = on.reduce((n, p) => n + (p.b.t === 'pic' ? 0 : pieceWords(p)), 0);
  const facts = on.filter((p) => (p.b.t === 'p' || p.b.t === 'li') && hasVerb(textOf(p)) && !/\?$/.test(textOf(p)) && wordsOf(textOf(p)).length > 6).length;
  if (words > 45 || facts > 1 || on.some((p) => p.b.t === 'table')) return { title: null, about: null, seen: false };
  const good = heads.filter((h) => h.kind === 'normal' && !hasNext(h, root) && wordsOf(h.title).length <= 14 && !/\b(?:engr|prof|instructor|university|college|school|department|institute|republic|ched|deped)\b/i.test(h.title) && plain(h.title).length > 2).sort((a, b) => a.level - b.level);
  // a sentence that already tells something is text, not part of the cover
  const said = (p: Piece) => tells(p, /\b(?:is|are|was|were|has|have|can)\b/i.test(textOf(p)));
  const about = on.filter((p) => !said(p)).map(textOf).find((t) => wordsOf(t).length > 5 && !JUNK.test(t)) ?? null;
  // keep the part if later slides sit inside it, or if the text of the later pages has no headings of its own, but drop what the cover itself says
  const stays = (p: Piece) => p.u !== first || said(p);
  root.pieces = root.pieces.filter(stays);
  const clear = (s: Sec) => { s.kids = s.kids.filter((k) => { if (k.u === first) { k.pieces = k.pieces.filter(stays); clear(k); return k.kids.length > 0 || k.pieces.length > 0; } return true; }); };
  clear(root);
  // a cover heading that swallowed the whole file is the title, not a part
  while (root.kids.length === 1 && root.kids[0].u === first && (root.kids[0].kids.length || root.kids[0].pieces.length)) { const k = root.kids[0]; root.pieces.push(...k.pieces); root.kids = k.kids; }
  return { title: good[0] ? nameOf(good[0]) : null, about, seen: true };
}

// ---------- names ----------
export function nameOf(s: Pick<Sec, 'title' | 'label'>): string {
  const t = calmCaps(noEnd(s.title.replace(/[\s·•|–—-]+$/, '').replace(COUNTER, (m, c: string) => (/^[A-Z]$/.test(c) ? m : ''))).replace(/\s*\(?\s*cont(?:inued|['’]d|\.)?\s*\)?$/i, '').trim());
  const label = s.label ? calmCaps(s.label) : '';
  const full = label && t ? `${label} – ${t}` : t || label;
  return full.length > 90 ? `${full.slice(0, 88).replace(/\s+\S*$/, '')}…` : full;
}

const NAME_NOISE = /^(?:module|lesson|chapter|unit|week|day|lecture|lec|topic|part|hand|handouts?|reviewer|review|notes?|quiz|exams?|midterms?|finals?|prelims?|ppt|pptx|pdf|docx?|slides?|presentation|files?|document|copy|new|final|draft|version|ver|v|no|number|scan|scanned|img|image|photo|picture|screenshot|untitled|the|and|of|for|in|on|a|an|to|with|updated|edited|latest|complete|lesson\d+|module\d+|[a-z]{0,6}\d+[a-z]?|[ivx]+|sir|maam|prof|dr)$/i;
const BAD_TITLE = /^(?:powerpoint presentation|microsoft (?:word|powerpoint|excel)\b.*|untitled.*|document\d*|presentation\d*|slide ?\d*|\(anonymous\)|book ?\d*|sheet ?\d*|title|new .* document|noname|temp.*|print.*|pdf.*|.*\.(?:docx?|pptx?|pdf|indd|odt|rtf|txt|html?|xlsx?))$/i;

const meaningful = (s: string, subject: string) => {
  const subj = new Set(subject.toLowerCase().split(/[^\p{L}\p{N}]+/u));
  return s.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !NAME_NOISE.test(w) && !subj.has(w.toLowerCase()));
};

/** The name of the reviewer: the file name when it says something, otherwise the title inside the file. */
export function pickTitle(fileName: string, inside: (string | null | undefined)[], subject = ''): string {
  const file = titleFromName(fileName);
  const words = meaningful(file, subject);
  const label = file.match(/\b(module|lesson|chapter|unit|week|quiz|part|lecture|handout|activity)\s*(?:#|no\.?)?\s*(\d+(?:\.\d+)?|[ivx]+)\b/i);
  const good = inside.map((t) => (t ? calmCaps(t.trim()) : '')).filter((t) => t.length > 2 && t.length <= 110 && !BAD_TITLE.test(t) && meaningful(t, '').length > 0);
  const best = good[0];
  if (best) {
    const low = best.toLowerCase();
    const same = words.length > 0 && words.every((w) => low.includes(w.toLowerCase().slice(0, Math.max(3, w.length - 2))));
    if (words.length < 2 || same) return label && !/\d/.test(best.slice(0, 14)) ? `${label[1][0].toUpperCase()}${label[1].slice(1).toLowerCase()} ${label[2]} – ${best.replace(STRUCT, '')}` : best;
  }
  return file || best || 'Untitled';
}

// ---------- balancing ----------
const vec = (texts: string[]) => {
  const m = new Map<string, number>();
  for (const t of texts) for (const w of wordsOf(t)) { const b = bare(w); if (b.length > 3 && !STOP.has(b)) m.set(b, (m.get(b) ?? 0) + 1); }
  return m;
};
const cosine = (a: Map<string, number>, b: Map<string, number>) => {
  let dot = 0, x = 0, y = 0;
  for (const [k, v] of a) { x += v * v; dot += v * (b.get(k) ?? 0); }
  for (const v of b.values()) y += v * v;
  return x && y ? dot / Math.sqrt(x * y) : 0;
};
const textsOf = (s: Sec): string[] => [s.title, s.title, s.title, ...s.pieces.map(textOf), ...s.kids.flatMap(textsOf)];

/** Cut a row of parts into k neighbouring groups: similar in size, and split where the subject changes. */
function segment<T>(row: T[], k: number, size: (t: T) => number, texts: (t: T) => string[]): T[][] {
  const n = row.length;
  if (k <= 1 || n <= k) return k <= 1 ? [row] : row.map((r) => [r]);
  const sizes = row.map(size);
  const total = sizes.reduce((a, b) => a + b, 0) || 1;
  const ideal = total / k;
  const vs = row.map((r) => vec(texts(r)));
  const join = (from: number, to: number) => { const m = new Map<string, number>(); for (let i = Math.max(0, from); i < Math.min(n, to); i++) for (const [w, c] of vs[i]) m.set(w, (m.get(w) ?? 0) + c); return m; };
  const glue = Array.from({ length: n }, (_, i) => (i === 0 ? 0 : cosine(join(i - 2, i), join(i, i + 2)) * 0.6 + cosine(vs[i - 1], vs[i]) * 0.4)); // glue[i]: likeness across the cut before i
  /** the best k groups of the rows from `lo` to `hi` */
  const best = (lo: number, hi: number, k: number): T[][] => {
    const n = hi - lo;
    if (k <= 1 || n <= k) return k <= 1 ? [row.slice(lo, hi)] : row.slice(lo, hi).map((r) => [r]);
    const pre = [0];
    for (let i = 0; i < n; i++) pre.push(pre[i] + sizes[lo + i]);
    let last = new Float64Array(n + 1).fill(Infinity);
    last[0] = 0;
    const back: Int32Array[] = [new Int32Array(0)];
    for (let g = 1; g <= k; g++) {
      const cost = new Float64Array(n + 1).fill(Infinity), from = new Int32Array(n + 1);
      for (let end = g; end <= n; end++) for (let start = end - 1; start >= g - 1; start--) {
        const off = (pre[end] - pre[start]) / ideal - 1;
        // from here on every group would be much too long
        if (off > 0 && off * off * 0.55 > cost[end]) break;
        const c = last[start] + off * off * 0.55 + (start ? glue[lo + start] : 0);
        if (c <= cost[end] && c < Infinity) { cost[end] = c; from[end] = start; }
      }
      back.push(from);
      last = cost;
    }
    const out: T[][] = [];
    for (let g = k, end = n; g > 0; g--) { const start = back[g][end]; out.unshift(row.slice(lo + start, lo + end)); end = start; }
    return out;
  };
  if (n <= 500 || k <= 40) return best(0, n, k);
  // a whole book: first into stretches of a few hundred parts, each cut where the subject changes
  const out: T[][] = [];
  for (let lo = 0; lo < n;) {
    let hi = Math.min(n, lo + 300);
    if (n - hi < 100) hi = n; else for (let i = hi - 40; i < hi + 40; i++) if (glue[i] < glue[hi]) hi = i;
    let size = 0;
    for (let i = lo; i < hi; i++) size += sizes[i];
    out.push(...best(lo, hi, Math.max(1, Math.min(hi - lo, Math.round(size / ideal)))));
    lo = hi;
  }
  return out;
}

/** a name for a group of neighbouring sections */
function groupName(secs: Sec[]): string {
  const good = secs.filter((s) => s.title && s.kind === 'normal' && !s.auto && !WEAK.test(plain(s.title)) && headKind(s.title) !== 'example');
  const pool = good.length ? good : secs.filter((s) => s.title && !helper(s));
  if (!pool.length) { const x = secs.find((s) => s.title && s.kind === 'exercise') ?? secs.find((s) => s.title && s.kind !== 'generic'); return x ? nameOf(x) : ''; }
  if (pool.length === 1) return nameOf(pool[0]);
  if (!good.length && pool.every((s) => WEAK.test(plain(s.title)))) return '';
  if (pool.length > 2 && pool.every((s) => SERIES.test(plain(s.title)))) return '';
  const titles = pool.map((s) => nameOf(s));
  // the words most titles start with: "Organic compounds: alkanes", "Organic compounds: alkenes"
  const words = titles.map((t) => t.split(/\s+/));
  for (let len = Math.min(6, words[0].length); len >= 1; len--) {
    const raw = words[0].slice(0, len).join(' ');
    const head = raw.replace(/[\s:–—,-]+$/, '');
    if (len === 1 && (head.length < 5 || !new RegExp(`^${head.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[:–—-]`).test(titles[0]))) continue;
    if (!STOP.has(bare(words[0][len - 1])) && titles.filter((t) => `${keyOf(t)} `.startsWith(`${keyOf(head)} `)).length >= Math.max(2, titles.length * 0.7)) return head;
  }
  if (pool.length === 2 && titles.every((t) => t.length <= 36) && titles.join(' · ').length <= 60) return titles.join(' · ');
  // the title whose words come back most in the whole group
  const all = vec(secs.flatMap(textsOf));
  const score = (t: string, i: number) => { const w = wordsOf(t).map(bare).filter((x) => x.length > 3 && !STOP.has(x)); return (w.length ? w.reduce((n, x) => n + Math.min(8, all.get(x) ?? 0), 0) / Math.sqrt(w.length) : 0) * (i === 0 ? 1.35 : 1) * (t.length > 60 ? 0.7 : 1) * (/\?$/.test(t) ? 0.7 : 1); };
  return titles.map((t, i) => ({ t, s: score(t, i) })).sort((a, b) => b.s - a.s)[0].t;
}
/** "Theorem 1. …", "Theorem 2. …": the group is named after the part they are in */
const SERIES = /^(?:theorem|rule|property|law|principle|step|case|method|formula|definition|lemma|axiom)\s+(?:\d+|[ivx]+)\b/i;
const WEAK = /^(?:theorems?|definitions?|propert(?:y|ies)|rules?|formulas?|case|figure|table|proof|methods?|steps?|types?|problem|solution|item|number|continuation)(?:\s+(?:\d+(?:\.\d+)*|[a-z]))?$/i;

/** Long text without headings: cut it into parts of a readable length and name them after what they talk about. */
function autoSections(s: Sec, lex: Lexicon, target: number): Sec[] {
  const total = ownWords(s);
  const k = Math.max(2, Math.round(total / target));
  // never cut between a list and the line that opens it
  const rows: Piece[][] = [];
  s.pieces.forEach((p, i) => {
    const prev = s.pieces[i - 1];
    if (prev && (p.b.t === 'li' || p.b.t === 'pic' || /:$/.test(textOf(prev)))) rows.at(-1)!.push(p); else rows.push([p]);
  });
  const parts = segment(rows, Math.min(k, rows.length), (r) => r.reduce((n, p) => n + pieceWords(p), 0), (r) => r.map(textOf));
  const used = new Set<string>();
  // in how many parts a word is used
  const spread = new Map<string, number>();
  for (const r of parts) for (const w of vec(r.flat().map(textOf)).keys()) spread.set(w, (spread.get(w) ?? 0) + 1);
  return parts.map((r, i) => ({ title: phraseFor(r.flat(), (w) => Math.log(1 + parts.length / Math.max(1, spread.get(w) ?? 0)), i, lex, used, s.title ? nameOf(s) : ''), label: '', rank: s.rank + 1, level: s.level + 1, kind: 'normal' as const, u: r[0][0].u, pieces: r.flat(), kids: [], auto: true }));
}

/** a short name for a part without a heading: its most telling words, or "… (part 2)" when nothing stands out */
function phraseFor(pieces: Piece[], idf: (word: string) => number, at: number, lex: Lexicon, used: Set<string>, title: string): string {
  const score = new Map<string, { n: number; show: string; v: number }>();
  const ok = (b: string) => b.length > 3 && /^\p{L}[\p{L}\p{M}'’-]*$/u.test(b) && !STOP.has(b) && !DULL.has(b) && (lex.proper.has(b) || (!isVerb(b) && !/(?:ly|ing|ed)$/.test(b)));
  const word = (x: string) => { const b = bare(x); return lex.proper.has(b) ? x.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') : b; };
  for (const p of pieces) for (const sent of sentencesOf(textOf(p))) {
    const ws = wordsOf(sent);
    ws.forEach((w, i) => {
      const a = bare(w);
      if (!ok(a)) return;
      const add = (k: string, show: string, v: number) => { const e = score.get(k) ?? { n: 0, show, v }; e.n++; score.set(k, e); };
      add(a, word(w), idf(a));
      const nx = ws[i + 1];
      if (nx && !/[.,;:)]$/.test(w) && ok(bare(nx))) add(`${a} ${bare(nx)}`, `${word(w)} ${word(nx)}`, (idf(a) + idf(bare(nx))) * 0.9);
    });
  }
  const list = [...score].filter(([k, e]) => e.n >= (k.includes(' ') ? 2 : 3) && !k.split(' ').some((w) => used.has(singular(w)))).sort((x, y) => y[1].n * y[1].v - x[1].n * x[1].v);
  const best = list[0];
  if (!best) return title ? `${title} (part ${at + 1})` : `Part ${at + 1}`;
  best[0].split(' ').forEach((w) => used.add(singular(w)));
  const t = best[1].show;
  const name = t.charAt(0).toUpperCase() + t.slice(1);
  return title ? `${title}: ${t}` : name;
}
const DULL = new Set('answer answers item items solution solutions example examples true false following number numbers case cases fact facts result results person people student students question questions figure page reason reasons kind sort lot today year years part parts word words name names information problem problems value values'.split(' '));

/** long unbroken text gets sections of a readable length */
function tidy(s: Sec, lex: Lexicon, deck: boolean) {
  s.kids.forEach((k) => tidy(k, lex, deck));
  if (!s.kids.length && ownWords(s) > (deck ? 700 : 650) && s.pieces.length > 4 && s.kind !== 'exercise' && s.kind !== 'answers') { s.kids = autoSections(s, lex, 330); s.pieces = []; }
}

/** "Chemistry for engineers / Unit 4" above every slide is the name of the course: what is inside moves up */
function dissolve(s: Sec, course: string[]) {
  const says = (t: string) => { const a = keyOf(t).split(' '); return course.some((c) => { const b = keyOf(c).split(' '); let n = 0; while (n < a.length && a[n] === b[n]) n++; return n >= Math.min(3, b.length) && n >= 2; }); };
  s.kids = s.kids.flatMap((k) => {
    dissolve(k, course);
    if (!k.kids.length || k.label || k.kind !== 'normal' || !says(k.title)) return [k];
    return k.pieces.length ? [{ ...k, title: '', kids: [] }, ...k.kids] : k.kids;
  });
}

const LEAST = 28; // words; less than this is not worth a subtopic of its own
const helper = (k: Sec) => k.kind === 'example' || k.kind === 'exercise' || k.kind === 'answers' || k.kind === 'generic' || !k.title;

/** the subtopics of one main topic */
function plan(root: Sec, deck: boolean, wrap = '', sure = false): SubPlan[] {
  type G = { name: string; secs: Sec[]; done?: boolean };
  const total = sizeOf(root);
  const units = new Set<number>();
  let titled = 0;
  const look = (s: Sec) => { if (s.title) titled++; s.pieces.forEach((p) => units.add(p.u)); s.kids.forEach(look); };
  look(root);
  // short notes with clear headings: every heading is a subtopic
  const clear = root.kids.filter((k) => k.title && !k.auto && !helper(k) && sizeOf(k) >= LEAST).length;
  const want = Math.max(!deck && clear >= 2 && clear <= 12 ? Math.min(clear, Math.floor(total / 32)) : 1, Math.min(14, Math.round(deck ? Math.max(units.size / 5.5, total / 190) : Math.max(total / 520, Math.min(6, titled / 5)))));
  const big = Math.max(900, (total / want) * 1.8);
  let groups: G[] = [{ name: '', secs: [root] }];
  for (let guard = 0; guard < 80 && groups.length < 26; guard++) {
    const open = groups.filter((g) => !g.done && g.secs.length === 1 && g.secs[0].kids.length > 0 && !(g.secs[0].kids[0].auto && g.secs[0] !== root && sizeOf(g.secs[0]) < 2600)
      && (groups.length < want || sizeOf(g.secs[0]) > big)).sort((a, b) => sizeOf(b.secs[0]) - sizeOf(a.secs[0]))[0];
    if (!open) break;
    const s = open.secs[0];
    // what is written before the first heading: a part of its own when it says enough
    const kids = [...s.kids];
    if (s.pieces.length) {
      const intro: Sec = { ...s, kids: [], title: s === root ? '' : s.title };
      // a few lines under the title of a chapter open its first section
      if (ownWords(s) >= (sure ? 200 : LEAST)) kids.unshift(intro); else kids[0] = { ...kids[0], pieces: [...s.pieces, ...kids[0].pieces] };
    }
    // examples, exercises and tiny parts stay with the section before them
    const rows: Sec[][] = [];
    for (const k of kids) {
      const tiny = sizeOf(k) < LEAST && !(k.label && sizeOf(k) >= 12);
      if (rows.length && (tiny || helper(k))) rows.at(-1)!.push(k); else rows.push([k]);
    }
    if (rows.length > 1 && rows[0].reduce((n, k) => n + sizeOf(k), 0) < LEAST && !rows[0][0].label) rows.splice(0, 2, [...rows[0], ...rows[1]]);
    if (rows.length < 2) {
      const inner = rows[0].find((k) => k.kids.length > 1);
      if (inner) open.secs = [{ ...inner, title: inner.title || s.title, pieces: [...rows[0].slice(0, rows[0].indexOf(inner)).flatMap((k) => k.pieces), ...inner.pieces], kids: [...inner.kids, ...rows[0].slice(rows[0].indexOf(inner) + 1)] }];
      else open.done = true;
      continue;
    }
    const labelled = rows.filter((r) => r[0].label).length >= Math.max(3, rows.length * 0.6);
    const room = labelled ? 26 : Math.max(2, Math.min(15 - groups.length, Math.round(groups.length === 1 ? want : (sizeOf(s) / total) * want * 1.15)));
    const cut = rows.length > room ? segment(rows, room, (r) => r.reduce((n, k) => n + sizeOf(k) + 20, 0), (r) => r.flatMap(textsOf)).map((x) => x.flat()) : rows;
    const part = s === root ? wrap : s.auto ? '' : nameOf(s);
    const made: G[] = cut.map((secs) => ({ name: groupName(secs), secs }));
    // "Introduction" alone says nothing: the name of the part goes in front
    for (const g of made) {
      const weak = !g.name || WEAK.test(plain(g.name)) || headKind(g.name) !== 'normal';
      if (weak && part && !keyOf(g.name).startsWith(keyOf(part))) g.name = g.name && g.name !== part && !WEAK.test(plain(g.name)) ? `${part}: ${g.name}` : part;
    }
    groups.splice(groups.indexOf(open), 1, ...made);
  }
  // the same name twice is the same subtopic
  const out: SubPlan[] = [];
  for (const g of groups) {
    if (!g.secs.some((s) => sizeOf(s) > 0)) continue;
    let name = g.name || groupName(g.secs);
    if (!name || headKind(name) === 'generic') {
      if (out.length && g.secs.reduce((n, s) => n + sizeOf(s), 0) < 120) { const last = out.at(-1)!; last.secs.push(...g.secs); last.to = Math.max(last.to, ...g.secs.map(lastUnit)); continue; }
      if (!out.length && groups.length > 1) name = 'Introduction';
    }
    const from = Math.min(...g.secs.map((s) => s.u)), to = Math.max(...g.secs.map(lastUnit));
    const same = out.find((x) => keyOf(x.name) === keyOf(name));
    if (same) { same.secs.push(...g.secs); same.from = Math.min(same.from, from); same.to = Math.max(same.to, to); } else out.push({ name, secs: g.secs, from, to });
  }
  return out;
}

/** The whole file as main topics and subtopics. */
export function outline(doc: ParsedDoc, fileName: string, subject = ''): DocPlan {
  const items = dropRepeats(flow(doc, lessonList(doc)));
  const deck = !!doc.deck;
  const root = tree(items, deck, doc.sure);
  const lex = makeLexicon(items.map((it) => ('h' in it ? '' : textOf(it.p))).filter(Boolean));
  const goals: string[] = [];
  // names on the first page, before empty headings are dropped
  const opening = items.flatMap((it) => ('h' in it && it.h.u === doc.units[0]?.n ? [it.h.text] : []));
  const cover = takeCover(root, doc);
  prune(root, goals, deck);
  if (cover.seen) dissolve(root, opening.filter((t) => (t.match(/\s[-–—•|·,]\s|,\s/g) ?? []).length < 2));
  let inside: string | null = cover.title;
  let wrap = '';
  // "Activity 1" over the whole text is no name for it, as long as there is a better one
  let spare: string | null = null;
  const names = (k: Sec) => headKind(`${k.label} ${k.title}`.trim()) === 'normal' || (!!k.label && !k.title);
  // the first pages of a book that is still being read: more chapters will come, so its topics are laid out like the whole book
  const begun = !!doc.part?.book;
  // one heading over everything is the title of the file
  while (!begun && root.kids.length === 1 && !root.pieces.some((p) => pieceWords(p) > 30) && root.kids[0].kids.length) {
    const k = root.kids[0];
    if (k.kind === 'normal') { if (names(k)) { wrap = nameOf(k); inside ??= wrap; } else spare ??= nameOf(k); }
    root.pieces.push(...k.pieces);
    root.kids = k.kids;
  }
  if (!deck && (!inside || STRUCT.test(`${inside} `) && plain(`${inside}`) === '')) {
    const first = root.kids.find((k) => k.kind === 'normal');
    if (first && first.u === doc.units[0]?.n && root.kids[0] === first && (first.label ? !hasNext(first, root) : root.kids.filter((k) => k.rank === first.rank).length === 1)) { if (names(first)) inside = nameOf(first); else spare ??= nameOf(first); }
    // "MODULE FOUR" with "MATHEMATICAL SYSTEM" a little further down
    const m = opening[0]?.match(STRUCT);
    if (m && m[0].length >= opening[0].length) {
      const next = opening.slice(1, 6).find((t) => headKind(t) === 'normal' && !STRUCT.test(t) && !JUNK.test(t));
      inside = calmCaps(m[1]) + (next ? ` – ${calmCaps(next)}` : '');
    }
  }
  tidy(root, lex, deck);
  const title = pickTitle(fileName, [inside, doc.title, meaningful(titleFromName(fileName), subject).length ? null : spare], subject);

  // a book: every chapter is a topic of its own
  const chapters = root.kids.filter((k) => sizeOf(k) >= 250);
  const structural = chapters.filter((k) => /^(?:chapter|unit|module|lesson|part|kabanata|aralin|yunit|modyul)/i.test(k.label)).length;
  const whole = sizeOf(root);
  const book = begun ? chapters.length >= 1 : chapters.length >= 2 && ((structural >= 2 && (whole > 6000 || !!doc.sure)) || (doc.unitName === 'chapter' && whole > 3500) || (whole > 16000 && chapters.length >= 3 && chapters.every((k) => k.kids.length || sizeOf(k) > 700)));
  const about = cover.about ?? '';
  if (!book) return { title, lex, root, mains: [{ name: title, about, objectives: tidyGoals(goals), subs: plan(root, deck, wrap) }] };
  const mains: MainPlan[] = [];
  if (root.pieces.length && ownWords(root) > 80) mains.push({ name: `${title}: introduction`, about, objectives: [], subs: plan({ ...root, kids: [] }, deck) });
  let small: Sec[] = [];
  for (const k of root.kids) {
    if (sizeOf(k) < 250) { small.push(k); continue; }
    mains.push({ name: nameOf(k) || title, about: '', objectives: [], subs: plan({ ...k, kids: [...small, ...k.kids] }, deck, '', doc.sure) });
    small = [];
  }
  if (small.length && mains.length && !begun) mains.at(-1)!.subs.push(...plan({ ...root, pieces: [], kids: small }, deck));
  if (mains[0]) mains[0].objectives = tidyGoals(goals);
  return { title, lex, root, mains };
}

function tidyGoals(goals: string[]): string[] {
  const seen = new Set<string>();
  return goals.map((g) => g.replace(/^\s*(?:\d+|[a-z]|[ivx]+)[.)]\s+/i, '').trim()).filter((g) => { const k = keyOf(g); if (k.length < 8 || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 12);
}
