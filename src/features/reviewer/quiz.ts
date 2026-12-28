// Finds the quizzes that are already inside a file (numbered questions, choices, answer keys) and pairs every question
// with its answer. A key may stand right under the question, at the end of the file, or in another file.
import { askFrom, inlineEntries, isDirection, keyLine, noBlank, partOf, type Ask, type ExamPart } from '@/features/importer/exam';
import type { FoundQuestion } from '@/features/importer/types';
import { parseNumber } from '@/features/practice/evaluate';
import { bare, hashOf, isInstruction, keyOf, noEnd, sentencesOf, STOP, wordsOf } from './language';
import { MEANS } from './formulas';
import { headKind, isTask, mainText, type Piece, type Sec } from './outline';

/** a value to work out; tol: how far off an answer may be (from the digits the key gives) */
export interface Num { answer: string; unit?: string; tol: number }
export interface Given {
  type: FoundQuestion['type'] | 'matching' | 'modified_true_false';
  prompt: string;
  choices?: string[];
  answer: number | boolean | string | string[];
  accept?: string[];
  /** fill in the blanks: accepted answers for every ___ */
  blanks?: string[][];
  /** a number to work out */
  number?: Num;
  /** matching: what belongs together */
  pairs?: [string, string][];
  /** modified true or false: the words that are judged, and what they should be */
  under?: string;
  correction?: string;
  /** enumeration: how many are asked for, when the key gives more */
  need?: number;
  explanation?: string;
  steps?: string[];
  u: number;
  n: number;
  /** the question as it stands in the file */
  asked?: string;
  /** where it stands in the file (not saved) */
  at?: Piece;
}
export interface OpenQ {
  n: number;
  /** "8–10. Give the three …": one question for several numbers */
  to?: number;
  text: string;
  choices?: string[];
  /** the directions above it */
  lead: string;
  ask?: Ask;
  /** the underlined words of a "modified true or false" */
  under?: string;
  u: number;
  at?: Piece;
}
/** numbered questions that have no answers in this file */
export interface OpenSet { title: string; items: OpenQ[] }
export interface KeyEntry { n: number; to?: number; text: string; work: string[] }
/** numbered answers that belong to questions somewhere else */
export interface KeySet { title: string; entries: KeyEntry[] }
export interface QuizFound { given: Given[]; open: OpenSet[]; keys: KeySet[]; used: Set<Piece> }

interface Choice { text: string; right: boolean }
interface Item {
  n: number; to?: number; text: string;
  /** lines under the question */
  more: string[];
  choices: Choice[];
  /** points under the question without letters: choices, or the answer itself */
  points: Choice[];
  answer?: string;
  /** lines under the answer */
  work: string[];
  why: string;
  lead: string; ask?: Ask; bank?: string[]; under?: string;
  u: number; pieces: Piece[];
  /** the lines are study material as well, not only a quiz */
  keep?: boolean;
}
interface Run { title: string; path: string[]; kinds: string[]; stem: string; key: boolean; items: Item[]; about: Piece[] }

const STEPS = /\b(?:steps?|procedures?|strateg(?:y|ies)|process|methods?|how to|graphing|guidelines?|workflow|algorithm|instructions for|rules?|hakbang|paraan)\b/i;
const ANSWER_LINE = /^(?:(?:the )?(?:correct |right )?answers?(?: is)?|ans|key|(?:tamang )?sagot)\s*[:.=–-]\s*(.+)$/is;
const WHY_LINE = /^(?:explanations?|rationale|reason(?:ing)?|why|because|paliwanag|dahilan)\s*[:.–-]\s*(\S.*)$/is;
const WORK_LINE = /^(?:solutions?|working|computations?|solusyon)\s*[:.–-]\s*(.*)$/is;
const DIRECTIONS = /^(?:directions?|instructions?|panuto|general instructions?)\b|\b(?:identify|write|choose|encircle|circle|select|match|fill in|answer|determine|give)\b.{0,80}\b(?:term|word|answer|letter|blanks?|statement|following|question|item)\b/i;
/** directions that always start something new, also in the middle of a quiz */
const NEW_DIRECTIONS = /^(?:(?:general |specific )?(?:directions?|instructions?)|panuto)\b|^for (?:items?|numbers?|nos?\.?|questions?) \d|^(?:items?|numbers?|nos?\.?) \d+\s?[-–]\s?\d+\s*[:.]/i;
export const QUIZ_NAME = /\b(?:quiz(?:zes)?|exams?|examinations?|(?:long|unit|chapter|summative|formative|periodical|diagnostic|pre|post|mock|practice)[- ]tests?|tests?|worksheets?|exercises?|assignments?|homework|seat ?works?|activity sheet|problem set|reviewer questions|question(?:naire| bank)s?|pagsusulit|pagsubok)\b/i;
const KEY_NAME = /\b(?:answers?|answer keys?|key to corrections?|solutions?|solved|susi)\b/i;
/** the title of an answer key */
const KEY_TITLE = /(?<!\bto )(?<!\band )(?<!\byour )(?<!\bthe )\banswers?\b(?! the| all| each| these| in | on )|^answers?\b|\bkeys? to corrections?\b|\b(?:practice|exercise|quiz|activity) solutions?\b|\bsolutions? (?:to|for)\b|\bsusi sa\b|\bmga (?:tamang )?sagot\b/i;

const MARK = /^\(?(\d{1,3})(?:\s?[-–]\s?(\d{1,3}))?\)?[.):]*$/;
interface Numbered { n: number; to?: number; text: string }
const numbered = (a: string, b: string | undefined, text: string): Numbered => ({ n: Number(a), ...(b && Number(b) > Number(a) && Number(b) - Number(a) <= 30 ? { to: Number(b) } : {}), text });
const numberOf = (p: Piece): Numbered | null => {
  if (p.b.t === 'li' && p.b.mark) { const m = p.b.mark.match(MARK); return m ? numbered(m[1], m[2], p.b.text) : null; }
  if (p.b.t === 'p') { const m = noBlank(p.b.text).match(/^\(?(\d{1,3})(?:\s?[-–]\s?(\d{1,3}))?[.)]\s+(\S.*)$/s); return m ? numbered(m[1], m[2], m[3]) : null; }
  return null;
};
/** the letter in front of a choice; a matching list may go past "h" */
const letterOf = (p: Piece, far = false): { k: string; text: string } | null => {
  const l = far ? '[a-zA-Z]' : '[a-hA-H]';
  if (p.b.t === 'li' && p.b.mark) { const m = p.b.mark.match(new RegExp(`^\\(?(${l})\\)?[.):]?$`)); return m ? { k: m[1].toLowerCase(), text: p.b.text } : null; }
  if (p.b.t === 'p' || p.b.t === 'li') { const m = p.b.text.match(new RegExp(`^\\(?(${l})[.)]\\s+(\\S.*)$`, 's')); return m ? { k: m[1].toLowerCase(), text: m[2] } : null; }
  return null;
};
/** "… a. red b. blue c. green d. gold" on one line */
function inlineChoices(text: string): { stem: string; choices: string[] } | null {
  const spots: number[] = [];
  const marks: number[] = [];
  let from = 0;
  for (const k of 'abcdefgh') {
    const m = new RegExp(`(?:^|\\s)\\(?(?:${k}|${k.toUpperCase()})[.)]\\s*(?=\\S)`).exec(text.slice(from));
    if (!m) break;
    spots.push(from + m.index);
    from += m.index + m[0].length;
    marks.push(from);
  }
  if (spots.length < 3) return null;
  const choices = spots.map((_, i) => noEnd(text.slice(marks[i], spots[i + 1] ?? text.length).trim()));
  return choices.every((c) => c && c.length < 160) ? { stem: text.slice(0, spots[0]).trim(), choices } : null;
}
const RIGHT = /\s*(?:[✓✔☑]|\*{1,2}|\((?:correct|answer|ans|tama)\)|←.*)\s*$|^\s*(?:[✓✔☑]|\*{1,2})\s*/i;
const choiceOf = (c: string, sure = false): Choice => ({ text: noEnd(c.replace(RIGHT, '')), right: sure || RIGHT.test(c) });
const POINTS = /\s*[([]\s*(?:\d+(?:\.\d+)?|one|two|three|five|ten)\s*[- ]?(?:pts?|points?|marks?|puntos)\.?(?:\s*(?:each|bawat isa))?\s*[)\]]\s*/gi;
/** the text of a question without the line to write on in front and the points behind */
const cleanQ = (t: string) => t.replace(POINTS, ' ').replace(/^_{2,}\s*(?=[\p{Lu}\d“"(])/u, '').replace(/\s+([.?!])/g, '$1').trim();

const partTitle = (p: ExamPart) => [p.name, p.type].filter(Boolean).join(': ');
const letterPair = (a: string, b?: string) => !!b && b.charCodeAt(0) - a.charCodeAt(0) === 1;

/** numbered and lettered cells of a table: matching lists, keys and choices in columns */
function cellsOf(rows: string[][]) {
  const nums: Numbered[] = [], letters: { k: string; text: string }[] = [];
  let other = 0;
  for (const r of rows) for (let c = 0; c < r.length; c++) {
    const t = noBlank(r[c].trim()), next = r[c + 1]?.trim() ?? '';
    if (!t) continue;
    let m = t.match(/^\(?(\d{1,3})(?:\s?[-–]\s?(\d{1,3}))?\s?[.)](?:\s+|(?=\D))(\S.*)$/s);
    if (m) { nums.push(numbered(m[1], m[2], m[3])); continue; }
    m = t.match(/^\(?(\d{1,3})(?:\s?[-–]\s?(\d{1,3}))?[.)]?$/);
    if (m && next && !/^\(?\d{1,3}[.)]?$/.test(next)) { nums.push(numbered(m[1], m[2], next)); c++; continue; }
    m = t.match(/^\(?([a-zA-Z])[.)]\s*(\S.*)$/s);
    if (m) { letters.push({ k: m[1].toLowerCase(), text: m[2] }); continue; }
    m = t.match(/^\(?([a-zA-Z])[.)]?$/);
    if (m && next.length > 1) { letters.push({ k: m[1].toLowerCase(), text: next }); c++; continue; }
    other++;
  }
  nums.sort((a, b) => a.n - b.n);
  letters.sort((a, b) => a.k.charCodeAt(0) - b.k.charCodeAt(0));
  const inOrder = letters.length > 1 && letters.every((x, i) => x.k.charCodeAt(0) - 97 === i);
  return { nums, letters: inOrder ? letters.map((x) => x.text) : [], other };
}

function readRuns(root: Sec, keyFile: boolean): Run[] {
  const runs: Run[] = [];
  let run: Run | null = null;
  let item: Item | null = null; // the question that is still being read
  let keyed = false; // inside an answer key
  // questions without numbers, each with a line "ANSWER: B" under its choices
  const plainKeys = (s: Sec): number => s.pieces.filter((p) => p.b.t === 'p' && /^answers?\s*[:.]\s*\(?[a-h][.)]?$/i.test(p.b.text.trim())).length + s.kids.reduce((n, k) => n + plainKeys(k), 0);
  const aiken = plainKeys(root) > 0;
  const endOf = (r: Run | null) => { const l = r?.items.at(-1); return l ? l.to ?? l.n : 0; };

  const walk = (s: Sec, path: string[], kinds: string[], above: { ask?: Ask; lead: string; bank: string[] }) => {
    const full = [s.label, s.title].filter(Boolean).join('. ');
    const head = full && !s.auto ? partOf(full) : null;
    const title = head ? partTitle(head) : [s.label, s.title].filter(Boolean).join(' – ');
    const here = s.title || s.label ? [...path, title] : path;
    if (full && !s.auto) { if (keyLine(full) || KEY_TITLE.test(full)) keyed = true; else if (!head && !path.some((t) => KEY_TITLE.test(t))) keyed = false; }
    const kin = [...kinds, s.kind];
    let { ask, lead, bank } = above;
    if (head) { ask = head.ask; lead = head.lead; bank = []; }
    let sub: string[] = []; // parts and keys that are named by a line of the text
    let stem = '', fresh = !!head;
    let about: Piece[] = [];
    let loose: Piece | null = null; // a question without a number, waiting for its choices
    let wait = false; // "Answer:" with the answer on the next line

    const at = () => [...here, ...sub];
    const add = (x: Numbered, p: Piece | null, u: number): Item => {
      const now = at();
      if (!run || run.key !== keyed || x.n <= endOf(run) || x.n > endOf(run) + 3) {
        run = { title: now.at(-1) ?? '', path: now, kinds: kin, stem, key: keyed, items: [], about: [] };
        runs.push(run);
        stem = '';
      } else if (run.path.join('|') !== now.join('|') && (sub.length || head)) {
        // numbers that go on in the next part of an exam: the name of the whole exam fits both
        let k = 0;
        while (k < now.length && run.path[k] === now[k]) k++;
        run.path = now.slice(0, k);
      }
      const it: Item = { ...x, text: keyed ? x.text.trim() : cleanQ(x.text.trim()), more: [], choices: [], points: [], work: [], why: '', lead, ask, u, pieces: p ? [p] : [], ...(p && 'under' in p.b && p.b.under?.length === 1 ? { under: p.b.under[0] } : {}) };
      run.items.push(it);
      run.about.push(...about); about = [];
      fresh = false; loose = null; wait = false;
      item = it;
      return it;
    };
    const answered = (it: Item, text: string) => {
      const m = text.match(/^(.*?\S)\s+(?:(solutions?|working)|(?:explanations?|rationale|reason|paliwanag))\s*[:.]\s*(\S.*)$/is);
      it.answer = (m ? m[1] : text).trim();
      if (m) { if (m[2]) it.work.push(m[3].trim()); else it.why = m[3].trim(); }
    };

    // the numbers go on where the part before stopped
    const first = s.pieces.map(numberOf).find(Boolean);
    const last: Run | null = run;
    const goesOn: boolean = !!last && !!first && first.n === endOf(last) + 1 && last.key === keyed && (!!head || kin.at(-1) === last.kinds.at(-1));
    if (goesOn && !head && !lead) { const l = (last as unknown as Run).items.at(-1)!; ask = l.ask; lead = l.lead; bank = l.bank ?? bank; }
    if (!goesOn) run = null;
    item = null;
    head?.entries.forEach((e) => add(e, null, s.u));

    for (let i = 0; i < s.pieces.length; i++) {
      const p = s.pieces[i];
      const b = p.b;
      if (b.t === 'pic') continue;
      const cur = item as Item | null;

      if (b.t === 'table') {
        const t = cellsOf(b.rows);
        const top = b.rows[0]?.map((c) => c.trim()) ?? [];
        if (keyed) { if (t.nums.length > 1) { t.nums.forEach((x) => add(x, p, p.u)); item = null; } continue; }
        const matching = t.nums.length > 1 && t.letters.length > 1 && (ask === 'match' || top.filter((c) => /\b(?:column|hanay)\b/i.test(c)).length > 1 || (t.nums.length > 2 && t.letters.length >= t.nums.length));
        if (matching) { ask = 'match'; bank = t.letters.map((x) => noEnd(x)); run = null; t.nums.forEach((x) => { add(x, p, p.u).bank = bank; }); item = null; continue; }
        // the choices of the question above, in two columns
        if (cur && !cur.choices.length && t.letters.length > 1 && !t.nums.length && !t.other) { cur.choices = t.letters.map((x) => choiceOf(x)); cur.pieces.push(p); continue; }
        const rows = b.rows.map((r) => r.map((c) => c.trim()));
        const nums = rows.map((r) => r[0].match(MARK));
        // rows of numbers are data, not questions
        const worded = rows.filter((r) => /\p{L}{2}/u.test(r.slice(1).join(' '))).length >= rows.length * 0.6;
        if (worded && rows.length >= 2 && nums.filter(Boolean).length >= rows.length - 1 && rows.every((r) => r.slice(1).some(Boolean))) {
          run = null;
          rows.forEach((r, k) => { if (nums[k]) add(numbered(nums[k]![1], nums[k]![2], r.slice(1).filter(Boolean).join(' – ')), p, p.u); });
          run = null; item = null;
        } else cur?.pieces.push(p);
        continue;
      }

      const raw = b.text.trim();
      const line = b.t === 'li' && b.mark ? `${b.mark} ${raw}` : raw;
      const num = numberOf(p);
      const letter = letterOf(p, ask === 'match');
      const nextLetter = s.pieces[i + 1] ? letterOf(s.pieces[i + 1], ask === 'match')?.k : undefined;

      // "Answer key", "Answers: 1. B  2. C"
      const key = num ? null : keyLine(line);
      if (key) {
        keyed = true; run = null; item = null; ask = undefined; lead = ''; bank = []; stem = ''; sub = ['Answer key']; about = [p];
        key.entries.forEach((e) => add(e, p, p.u));
        item = null;
        continue;
      }
      // "Test II. Identification. Write …"
      const part = num ? null : partOf(line);
      const isChoice = !!letter && ((!!cur && cur.choices.length > 0 && letter.k.charCodeAt(0) - 97 === cur.choices.length) || (letter.k === 'a' && letterPair('a', nextLetter)));
      if (part && !(part.letter && isChoice)) {
        if (part.entries.length && !keyed && part.entries.every((e) => wordsOf(e.text).length <= 6)) { keyed = true; sub = ['Answer key']; }
        ask = part.ask; lead = part.lead; bank = []; stem = ''; item = null; fresh = true;
        sub = [...(keyed && sub[0] === 'Answer key' ? sub.slice(0, 1) : []), partTitle(part)].filter(Boolean);
        if (part.entries.length) run = null;
        about.push(p);
        part.entries.forEach((e) => add(e, p, p.u));
        if (part.entries.length) item = null;
        continue;
      }
      if (!num && NEW_DIRECTIONS.test(raw)) {
        ask = (fresh ? ask : undefined) ?? askFrom(raw);
        lead = fresh && lead ? `${lead} ${raw}` : raw;
        item = null; fresh = true; about.push(p);
        continue;
      }
      // numbered answers on one line
      const es = keyed || keyFile || !cur ? inlineEntries(line) : [];
      if (es.length > 1 && (keyed || keyFile || es.length > 2) && (keyed || es.every((e) => wordsOf(e.text).length <= 6))) { es.forEach((e) => add(e, p, p.u)); item = null; continue; }

      if (cur && !num && !keyed) {
        if (wait) { answered(cur, raw); cur.pieces.push(p); wait = false; continue; }
        if (/^(?:the )?(?:correct |right )?(?:answers?|ans|sagot)\s*[:.]?$/i.test(raw)) { wait = true; cur.pieces.push(p); continue; }
        const a = raw.match(ANSWER_LINE), w = a ? null : raw.match(WHY_LINE), sol = a || w ? null : raw.match(WORK_LINE);
        if (a) { answered(cur, a[1]); cur.pieces.push(p); continue; }
        if (w) { cur.why = [cur.why, w[1].trim()].filter(Boolean).join(' '); cur.pieces.push(p); continue; }
        if (sol && (cur.answer !== undefined || sol[1])) { if (sol[1]) cur.work.push(sol[1].trim()); cur.pieces.push(p); continue; }
      }

      if (letter && !keyed) {
        const k = letter.k.charCodeAt(0) - 97;
        if (ask === 'match' && k === bank.length) { bank.push(noEnd(letter.text)); (cur?.pieces ?? about).push(p); continue; }
        if (cur && k === cur.choices.length) {
          const more = inlineChoices(`${letter.k}. ${letter.text}`);
          const right = ('hot' in b && !!b.hot) || (b.t === 'li' && b.keys?.length === 1 && keyOf(b.keys[0].replace(/^\(?[a-hA-H][.)]\s*/, '')) === keyOf(letter.text));
          if (more && !cur.choices.length) cur.choices.push(...more.choices.map((c) => choiceOf(c)));
          else cur.choices.push(choiceOf(letter.text, right));
          cur.pieces.push(p);
          continue;
        }
        // a question without a number: "Which of these …?" over "A. …", "B. …"
        if (loose && k === 0 && (letterPair('a', nextLetter) || inlineChoices(`a. ${letter.text}`))) {
          const q: Piece = loose;
          const more = inlineChoices(`a. ${letter.text}`);
          const it = add({ n: endOf(run) + 1, text: (q.b as { text: string }).text }, q, q.u);
          it.choices.push(...(more ? more.choices.map((c) => choiceOf(c)) : [choiceOf(letter.text, 'hot' in b && !!b.hot)]));
          it.pieces.push(p);
          continue;
        }
      }

      if (num) {
        // a new quiz can start right after a key
        const asked = /\?\s*$|_{3,}/.test(num.text) || (nextLetter === 'a' && letterPair('a', s.pieces[i + 2] ? letterOf(s.pieces[i + 2])?.k : undefined));
        if (keyed && asked && !here.some((t) => KEY_TITLE.test(t))) { keyed = false; sub = []; run = null; ask = undefined; lead = ''; }
        if (keyed) { add(num, p, p.u); continue; }
        // "Answer: B" at the end of the same line
        const tail = num.text.match(/^(.*?\S)\s*[([]?\s*\b(?:answers?\s*[:=]|ans\s*[:.=]|sagot\s*[:=])\s*(.+?)[)\]]?\s*$/is);
        const body = tail ? tail[1] : num.text;
        const inl = inlineChoices(body);
        const side = ask === 'match' && !inl ? body.match(/^(.*\S)\s+\(?([a-zA-Z])[.)]\s+(\S.*)$/s) : null;
        const beside = side && side[2].toLowerCase().charCodeAt(0) - 97 === bank.length ? side : null;
        const it = add({ ...num, text: inl ? inl.stem : beside ? beside[1] : body }, p, p.u);
        if (beside) bank.push(noEnd(beside[3]));
        if (ask === 'match') it.bank = bank;
        if (inl) it.choices = inl.choices.map((c) => choiceOf(c));
        if (tail) answered(it, tail[2]);
        continue;
      }
      if (cur && !keyed && !cur.choices.length && /(?:^|\s)[aA][.)]\s*\S/.test(raw)) {
        const inl = inlineChoices(raw);
        if (inl && !inl.stem) { cur.choices = inl.choices.map((c) => choiceOf(c)); cur.pieces.push(p); continue; }
      }
      if (cur && keyed) { cur.work.push(raw); cur.pieces.push(p); continue; }
      if (b.t === 'p' && nextLetter === 'a' && (/\?\s*$|_{2,}/.test(raw) || aiken)) { item = null; loose = p; continue; }
      if (cur) {
        const said = cur.answer !== undefined;
        if (b.t === 'li' && !b.mark && !cur.choices.length && !said && cur.points.length < 12) { cur.points.push(choiceOf(raw, !!b.hot)); cur.pieces.push(p); continue; }
        // text that goes on after the choices no longer belongs to the question
        if (said ? cur.work.length < 8 && wordsOf(cur.work.join(' ')).length < 90 : !cur.choices.length && !cur.points.length && cur.more.length < 5 && wordsOf(cur.more.join(' ')).length < 70) { (said ? cur.work : cur.more).push(raw); cur.pieces.push(p); continue; }
        item = null;
      }
      if (DIRECTIONS.test(raw)) { lead = raw; ask = isDirection(raw) ? askFrom(raw) : undefined; fresh = true; about.push(p); } else if (/:$/.test(raw)) stem = raw;
    }

    const kids = s.kids.map((k) => k.title.match(/^(\d{1,2})[.):]?\s+(\S.*)$/));
    if (kids.filter(Boolean).length >= 2 && kids[0]?.[1] === '1') {
      run = null;
      s.kids.forEach((k, i) => {
        const m = kids[i];
        if (!m) return;
        const texts = k.pieces.filter((p) => p.b.t !== 'pic' && p.b.t !== 'table').map((p) => (p.b as { text: string }).text);
        const it = add({ n: Number(m[1]), text: texts[0] ?? m[2] }, null, k.u);
        it.more = texts.slice(1);
        it.pieces = k.pieces;
      });
      run = null;
    }
    item = null;
    s.kids.forEach((k) => walk(k, at(), kin, { ask, lead, bank }));
  };
  walk(root, [], [], { lead: '', bank: [] });

  // points without letters under a question
  for (const r of runs) for (const it of r.items) {
    if (!it.points.length) continue;
    const pts = it.points;
    const short = pts.every((c) => wordsOf(c.text).length <= 14);
    const lists = /^(?:what (?:are|were) the|name|give|list|enumerate|state|cite|anu-?ano|ibigay|isa-isahin)\b(?!.*\bfollowing\b)/i.test(it.text);
    if (short && pts.length > 1 && pts.length < 7 && (pts.filter((c) => c.right).length === 1 || (!lists && /[?:]\s*$|_{2,}/.test(it.text) && pts.length > 2))) it.choices = pts;
    else if (lists && short && pts.length > 1) { it.answer = pts.map((c) => c.text).join('; '); it.keep = true; }
    else it.more.push(...pts.map((c) => c.text));
    it.points = [];
  }
  return runs;
}

// ---------- what a key entry says ----------
/** "Amphoteric (amphiprotic) species" → the term with and without the part in brackets, and the part itself */
export function variants(answer: string): { answer: string; accept: string[] } {
  const a = noEnd(answer.trim());
  // a gloss stands apart: "species (amphiprotic)", not the bracket of a formula "C(CH₃)₂"
  const m = a.match(/^(.*?\S)\s+\(([^()]+)\)\s*(.*)$/);
  const accept: string[] = [];
  let main = a;
  if (m && /^mod\b/i.test(m[2])) { if (/[=≡]/.test(m[1])) accept.push(a.replace(/^[^=≡]*[=≡]\s*/, ''), a.includes('≡') ? a.replace('≡', '=') : a.replace('=', '≡')); } else if (m && m[1] && !/[=→]/.test(m[2]) && /\p{L}{2}/u.test(m[2])) {
    main = `${m[1]} ${m[3]}`.trim();
    accept.push(a, `${m[2]} ${m[3]}`.trim(), m[2].trim(), m[1].trim());
  } else if (m && m[1]) accept.push(m[1].trim(), `${m[1]} ${m[3]}`.trim());
  for (const part of main.split(/\s+(?:or|o)\s+|\s*\/\s*/)) if (part !== main && part.length > 2) accept.push(part.trim());
  const no = main.replace(/^(?:the|a|an|ang|mga|si|ni)\s+/i, '');
  if (no !== main) accept.push(no);
  return { answer: main, accept: [...new Set(accept.filter((x) => x && keyOf(x) !== keyOf(main)))] };
}

const NUM = /[−–-]?\d[\d,]*(?:\.\d+)?(?:\s*[×x*]\s*10(?:\^\(?[−–-]?\d+\)?|[⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+))?(?:\s*%)?/;
const UNIT = /^\s*((?:[a-zA-Zµμ°Ω%$₱]+(?:[⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)?(?:[·/⋅*]\s?[a-zA-Zµ°]+(?:[⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)?)*)|%)/;
const tolOf = (raw: string, v: number) => { const d = (raw.match(/\.(\d+)/)?.[1] ?? '').length; const e = raw.match(/×\s*10([⁻⁺]?)([⁰¹²³⁴⁵⁶⁷⁸⁹]+)|e([+-]?\d+)/); const p = e ? (e[3] ? Number(e[3]) : (e[1] === '⁻' ? -1 : 1) * Number([...e[2]].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)).join(''))) : 0; return v ? Math.min(0.03, Math.max(0.002, (0.6 * 10 ** (p - d)) / Math.abs(v))) : 0.002; };
const toNumber = (s: string) => parseNumber(s.replace(/\s*%$/, ''));

/** "pH ≈ 2.35", "40.0 mL NaOH", "[OH⁻] = 5.0 × 10⁻³ M": one value to work out */
export function oneNumber(text: string): Num | null {
  let t = text.replace(/^(?:about|approximately|around|≈|~|=)\s*/i, '');
  // "₱2,000", "PHP 150.50"
  const money = t.match(/^(₱|\$|€|£|¥|php|usd)\s?(?=\d)/i);
  if (money) { t = `${t.slice(money[0].length)}`; if (!/^[\d,.]+$/.test(t)) return null; const v = toNumber(t); return v === null ? null : { answer: String(v), unit: /php/i.test(money[1]) ? '₱' : /usd/i.test(money[1]) ? '$' : money[1], tol: tolOf(t, v) }; }
  const m = t.match(new RegExp(`^(?:[^=≈]{0,40}[=≈]\\s*)?(${NUM.source})(.*)$`));
  if (!m) return null;
  const rest = m[2].trim();
  const v = toNumber(m[1]);
  if (v === null || /^[-–]?\p{L}{3}/u.test(m[2]) || /^[-–,]\s?[\p{L}\d]/u.test(m[2])) return null; // "2-methylpentane" is a name
  // the same result in another unit: "0.0240 Gy = 24.0 mGy"
  const same = rest.match(new RegExp(`^(\\p{L}\\S*)\\s*[=≈]\\s*(${NUM.source})\\s*(\\p{L}\\S*)$`, 'u'));
  if (same) { const v2 = toNumber(same[2]); return v2 === null ? null : { answer: `${v}|${v2}`, unit: same[1], tol: tolOf(m[1], v) }; }
  if (/\d/.test(rest.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹₀-₉]/g, '')) || /[=≈→;]/.test(rest) || wordsOf(rest).length > 4) return null;
  const u = /^o['’]clock\b/i.test(rest) ? ['', "o'clock"] : rest.match(UNIT);
  return { answer: String(v), ...(u && u[1].length <= 14 ? { unit: u[1] } : {}), tol: tolOf(m[1], v) };
}

// ---------- results inside a worked solution ----------
interface Result { lhs: string; value: number; raw: string; unit?: string; also?: { value: number; unit: string } }
/** every "name = … = value unit" in a solution, in order */
function results(lines: string[]): Result[] {
  const out: Result[] = [];
  const tail = new RegExp(`^(${NUM.source})\\s*([\\p{L}°%][\\p{L}°%/·⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹\\d]*)?(?:\\s+\\p{L}+){0,2}[.\\s]*$`, 'u');
  for (const line of lines) for (const st of line.split(/;\s*|,\s+(?=[^\s,]{1,14}\s*[=≈])|\.\s+(?=\S{1,14}\s*[=≈])|\s{2,}/)) {
    const parts = st.split(/\s*[=≈]\s*/).map((x) => x.trim()).filter(Boolean);
    if (parts.length < 2) continue;
    const last = parts.at(-1)!.match(tail);
    const value = last ? toNumber(last[1]) : null;
    if (!last || value === null) continue;
    const before = parts.length > 2 ? parts.at(-2)!.match(tail) : null;
    const v2 = before?.[2] && last[2] && before[2] !== last[2] ? toNumber(before[1]) : null;
    out.push({ lhs: parts[0].split(/\s+/).at(-1)!, value, raw: last[1], ...(last[2] ? { unit: last[2] } : {}), ...(v2 !== null ? { also: { value: v2, unit: before![2] } } : {}) });
  }
  return out;
}
export const asks = (text: string, lhs: string) => {
  const name = lhs.replace(/[()]/g, '');
  if (name.length > 1 && text.includes(name)) return !new RegExp(`(?:if|for|given|with|when|and a|has a|of)\\s+(?:the |a )?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(?:=|of|is)`, 'i').test(text);
  const key = Object.keys(MEANS).find((k) => k === name || name.startsWith(`${k}(`) || name.startsWith(`${k}_`));
  return !!key && MEANS[key].test((text.match(/\b(?:find|calculate|compute|determine|what|how|solve|estimate|evaluate)\b.*$/is) ?? [text])[0]);
};
/** the values a question asks for, taken from its worked solution */
function solved(text: string, lines: string[]): { number?: Num; blanks?: { text: string; blanks: string[][] } } | null {
  const all = results(lines);
  if (!all.length) return null;
  const want = new Map<string, Result>();
  for (const r of all) if (asks(text, r.lhs)) want.set(r.lhs, r);
  const num = (r: Result) => ({ answer: r.also ? `${r.value}|${r.also.value}` : String(r.value), ...(r.unit ? { unit: r.unit } : {}), tol: tolOf(r.raw, r.value) });
  if (want.size === 1) return { number: num([...want.values()][0]) };
  if (want.size > 1 && want.size <= 4) return { blanks: { text: [...want].map(([k, r]) => `${k} = ___${r.unit ? ` ${r.unit}` : ''}`).join(';  '), blanks: [...want.values()].map((r) => [r.raw, String(r.value)]) } };
  // one thing is asked: the last line of the solution says it
  const tasks = text.match(/\b(?:find|calculate|compute|determine|what is|how (?:much|many|long|far|fast)|solve|evaluate)\b/gi) ?? [];
  return tasks.length === 1 && !/\band\b(?!.*\b(?:of|with|from|between)\b)|\b(?:both|each|\(a\)|\(b\))/i.test(text.slice(text.toLowerCase().indexOf(tasks[0].toLowerCase()))) ? { number: num(all.at(-1)!) } : null;
}

/** "(a) a ≈ 316 pm (b) r ≈ 137 pm": blanks for the numbers */
function manyNumbers(text: string): { text: string; blanks: string[][] } | null {
  const blanks: string[][] = [];
  const re = new RegExp(`(?<![\\p{L}\\p{N}₀-₉⁰-⁹(.,/^-])(${NUM.source})(?![\\p{L}\\p{N}₀-₉/^-]*[₀-₉])`, 'gu');
  const out = text.replace(re, (m) => { const v = toNumber(m); if (v === null || blanks.length >= 4) return m; blanks.push([m.trim(), String(v)]); return '___'; });
  const arrow = out.match(/→\s*([\p{L}][\p{L}\s-]{1,30})$/u);
  if (arrow && blanks.length && blanks.length < 4) { blanks.push([arrow[1].trim()]); return { text: out.replace(/→\s*[\p{L}][\p{L}\s-]{1,30}$/u, '→ ___'), blanks }; }
  return blanks.length > 1 || (blanks.length === 1 && arrow) ? { text: out, blanks } : null;
}

const TF = /^(?:(true|t|tama|wasto|correct|yes)|(false|f|mali|(?:di|hindi)[ -]wasto|incorrect|wrong|no))\b[\s.,:;(–—/-]*(.*?)[)\s]*$/is;

/** the answer and the reason written behind it */
function splitWhy(a: string): { a: string; why: string } {
  const m = a.match(/^(.{1,90}?)\s+[·•|]\s+(.+)$/s) ?? a.match(/^(.{1,60}?)\s+(?:because|since|dahil)\s+(.+)$/is) ?? a.match(/^(.{1,60}?)\s+[–—]\s+(.{12,})$/s) ?? a.match(/^([^.;:]{1,60})[.;]\s+(?=[\p{Lu}\p{Ll}])(.{12,})$/su);
  return m && wordsOf(m[1]).length <= 9 ? { a: m[1].trim(), why: m[2].trim() } : { a, why: '' };
}

/** directions that only say how to answer on paper are no help on a screen */
const HOW = new RegExp('\\b(?:letters?|titik)\\b|\\b(?:blanks?|spaces?|patlang|puwang)\\b|\\b(?:sheets?|papers?|notebooks?|papel|kuwaderno)\\b|\\b(?:your|the) (?:correct |best |right |final )?answers?\\b|\\b(?:sagot|sagutan|sagutin)\\b|'
  + '\\b(?:best|correct|right) (?:answer|choice|option|term|word)s?\\b|\\b(?:true|false|tama|mali)\\b|\\b(?:column|hanay) [ab]\\b|\\berasures?\\b|\\bcarefully\\b|\\bshow (?:your|all|the) (?:complete )?(?:solution|work)s?\\b|'
  + '\\bpoints?\\b|\\b(?:being |is |are )?(?:described|defined|referred to|asked)\\b|\\b(?:inilalarawan|tinutukoy|hinihingi)\\b|^(?:answer|solve|do|read)(?: (?:the following|each|all)(?: (?:questions?|items?|problems?|exercises?|numbers?))?)?$', 'i');
const LEAD = /^(?:(?:part|test) \w+[.:\s–—-]+)?(?:(?:identification|enumeration|true or false|multiple choice|matching(?: type)?)\s*[-–—:.]\s*)?(?:(?:(?:general |specific )?(?:directions?|instructions?)|panuto)\s*[:.]\s*)?/i;
function usefulLead(lead: string): string {
  const t = lead.replace(POINTS, ' ').replace(LEAD, '');
  return noEnd(sentencesOf(t).filter((s) => !HOW.test(noEnd(s))).join(' '));
}
/** "Match the country in column A with its capital in column B. Write the letter only." → "Match the country with its capital" */
function matchLead(lead: string): string {
  // "… in column B. Write …": the B is not an initial
  const s = lead.replace(POINTS, ' ').replace(LEAD, '').replace(/\b((?:column|hanay) [ab])\.\s+/gi, '$1.\n').split('\n').flatMap(sentencesOf).find((x) => /\b(?:match|pair|connect|pagtapatin|itapat|itambal|pagtambalin)\b/i.test(x)) ?? '';
  const t = noEnd(s.replace(/,?\s*(?:(?:found|given|listed|written|na nasa)\s+)?(?:in|on|from|under|of|sa|nasa)\s+(?:the\s+)?(?:(?:first|second|left|right)\s+)?(?:columns?|hanay)(?:\s+[ab]\b)?/gi, '').replace(/\s+/g, ' ').trim());
  const n = wordsOf(t).length;
  return n < 5 || n > 24 || /\b(?:columns?|hanay|letters?|titik|those|ones)\b/i.test(t) || !/\b(?:with|to|and|sa|at)\b/i.test(t) ? '' : t;
}
const NO_ANSWER = /^(?:(?:the )?answers? (?:may|might|will|can|could)? ?var(?:y|ies).*|varies|n\/?a|none|see (?:above|below|page|rubrics?).*|depends\b.*|open[- ]ended.*|students?['’]?s? (?:own )?answers?.*|rubrics?.*|[_\s-]+|\?+)$/i;
const isFil = (t: string) => (t.match(/\b(?:ang|mga|ng|sa|ay|si|ni|na|kung)\b/gi) ?? []).length >= 2;
const COUNT: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, dalawa: 2, dalawang: 2, tatlo: 3, tatlong: 3, apat: 4, lima: 5, limang: 5, anim: 6, pito: 7, pitong: 7, walo: 8, walong: 8, siyam: 9, sampu: 10, sampung: 10 };
/** "Give three …", "8–10. …": how many things a question asks for */
const wanted = (q: OpenQ) => (q.to ? q.to - q.n + 1 : COUNT[(q.text.match(/\b(?:give|name|list|enumerate|state|cite|write|identify|what are|magbigay|ibigay|ano-?ano)\b(?:\s+(?:at least|any|the|ng|ang))*\s+(\p{L}+|\d+)\b/iu)?.[1] ?? '').toLowerCase()] ?? 0);
const listOf = (a: string) => a.split(/\s*[;•\n]\s*|,\s+(?=[\p{L}\d(“"])/u).flatMap((x, i, all) => (i === all.length - 1 && all.length > 1 ? x.split(/^(?:and|at|&)\s+/i).filter(Boolean) : [x]))
  .map((x) => noEnd(x.replace(/^(?:and|at)\s+/i, '').replace(/^\(?(?:\d+|[a-z])[.)]\s*/i, ''))).filter(Boolean);

/** One question with its answer, in the form the practice screen needs. Null when the answer cannot be used. */
export function pair(q: OpenQ, answer: string, work: string[], reason = ''): Given | null {
  const lone = cleanQ(q.text.replace(/[ \t]+/g, ' ')).trim();
  const lead = usefulLead(q.lead);
  const text = lead.length > 8 && !isTask(lone) && lone.length < 60 ? `${lead}:\n${lone}` : lone;
  const { a, why } = q.choices || q.ask === 'truefalse' || q.ask === 'list' || q.to ? { a: answer.trim(), why: '' } : splitWhy(answer.trim());
  if (!a || lone.length < 2 || NO_ANSWER.test(a)) return null;
  const said = [why, reason].filter(Boolean).join(' ');
  const extra = { ...(said ? { explanation: said } : {}), steps: work.length ? work : undefined, u: q.u, n: q.n, asked: q.text, at: q.at };
  if (q.choices && q.choices.length > 1) {
    const far = q.ask === 'match';
    const several = a.match(/^\(?[a-hA-H]\)?(?:\s*(?:,|&|and|at)\s*\(?[a-hA-H]\)?)+$/i)?.[0].match(/\b[a-hA-H]\b/g)?.map((x) => q.choices![x.toLowerCase().charCodeAt(0) - 97]).filter(Boolean) ?? [];
    if (several.length > 1) return { ...extra, type: 'enumeration', prompt: `${text}\n${q.choices.map((c, i) => `${String.fromCharCode(97 + i)}) ${c}`).join('\n')}`, answer: several };
    const letter = a.match(far ? /^\(?([a-zA-Z])\)?(?:[.):]|$|\s*[-–]\s|\s+(?=\S))/ : /^\(?([a-hA-H])\)?(?:[.):]|$|\s*[-–]\s|\s+(?=\S))/);
    let i = letter ? letter[1].toLowerCase().charCodeAt(0) - 97 : -1;
    const spelled = q.choices.findIndex((c) => keyOf(c) === keyOf(a) || (keyOf(a).length > 3 && keyOf(a).endsWith(keyOf(c)) && keyOf(c).length > 2));
    if (!letter || i >= q.choices.length || (a.length > 3 && spelled >= 0)) i = spelled;
    if (i < 0 || i >= q.choices.length) return null;
    if (far) {
      // the whole column is too much to choose from: the partner and four others
      const others = q.choices.map((c, k) => ({ c, k })).filter((x) => x.k !== i).sort((x, y) => hashOf(x.c + lone) - hashOf(y.c + lone)).slice(0, 4);
      const shown = [...others, { c: q.choices[i], k: i }].sort((x, y) => x.k - y.k).map((x) => x.c);
      const said = noEnd(lone);
      return { ...extra, type: 'multiple_choice', prompt: isTask(lone) ? lone : `${matchLead(q.lead) ? `${matchLead(q.lead)}.\n` : ''}${isFil(`${q.lead} ${lone}`) || /\bhanay\b/i.test(q.lead) ? `Ano ang kapares ng “${said}”?` : `What goes with “${said}”?`}`, choices: shown, answer: shown.indexOf(q.choices[i]) };
    }
    const say = a.replace(/^\(?[a-hA-H]\)?[.):]?\s*/, '');
    return { ...extra, type: 'multiple_choice', prompt: text, choices: q.choices, answer: i, ...(!said && say && keyOf(say) !== keyOf(q.choices[i]) && wordsOf(say).length > 3 ? { explanation: say } : {}) };
  }
  if (q.ask === 'choice' && /^\(?[a-hA-H]\)?[.)]?$/.test(a)) return null; // the choices were not found: a letter alone says nothing
  const tf = a.match(TF);
  const judged = q.ask === 'truefalse' && !/_{2,}/.test(lone);
  if (judged || (tf && /^(?:true|false|tama|mali|t|f)\b/i.test(a) && !/^(?:can|does|do|is|are|will|would|should|why|how|explain)\b/i.test(lone))) {
    // "Manila" under "Modified true or false": the statement is false, and this is what it should say
    const change = noEnd((tf ? (tf[2] ? tf[3] : '') : a).replace(/^(?:it )?should be\s+/i, '').replace(/^["“'(]+|["”')]+$/g, ''));
    if (!tf && (wordsOf(a).length > 8 || !/[\p{L}\d]/u.test(a))) return null;
    const prompt = lone.replace(/^(?:true or false|t\/f|t or f|tama o mali)\s*[:.?]\s*/i, '').replace(/\s*\(?(?:true or false|true\/false|t\/f|tama o mali)\)?\??\s*$/i, '');
    const right = !!tf?.[1];
    const small = !!change && wordsOf(change).length <= 6;
    if (q.under && prompt.includes(q.under) && (right || small)) return { ...extra, type: 'modified_true_false', prompt, answer: right, under: q.under, ...(right ? {} : { correction: variants(change).answer, accept: variants(change).accept }) };
    const more = tf?.[1] ? tf[3] : small && q.ask === 'truefalse' ? (isFil(prompt) ? `Dapat ay “${change}”` : `It should say “${change}”`) : change;
    return { ...extra, type: 'true_false', prompt, answer: right, ...(more || said ? { explanation: [more && noEnd(more), said].filter(Boolean).join('. ') } : {}) };
  }
  const blanks = (text.match(/_{2,}|\.{5,}|…{2,}/g) ?? []).length;
  if (blanks) {
    const parts = blanks === 1 ? [a] : a.split(/\s*[;,]\s*|\s+(?:and|at)\s+/).filter(Boolean);
    if (parts.length === blanks) return { ...extra, type: 'fill_blank', prompt: text.replace(/_{2,}|\.{5,}|…{2,}/g, '___'), answer: parts, blanks: parts.map((x) => { const v = variants(x); return [v.answer, ...v.accept]; }) };
  }
  if (q.ask === 'list' || q.to) {
    const items = listOf(a), need = wanted(q);
    if (items.length > 1 && items.length <= 20) return { ...extra, type: 'enumeration', prompt: text, answer: items, ...(need > 1 && need < items.length ? { need } : {}) };
  }
  const n = oneNumber(a);
  if (n && (isInstruction(lone) || q.ask === 'solve' || /\?|\b(?:calculate|compute|find|determine|what|how (?:many|much|long|far|fast)|solve|evaluate)\b/i.test(text))) return { ...extra, type: 'problem_solving', prompt: text, answer: a, number: n };
  // the key shows the working: take the result it leads to
  const value = new RegExp(`^\\s*${NUM.source}(?:\\s+[^\\s\\d]\\S*){0,8}\\s*$|^\\s*${NUM.source}\\S{0,12}\\s*$`);
  const working = a.split(/;\s*|\s*\([a-d]\)\s*/).filter(Boolean).some((st) => { const p = st.split(/[=≈]/); return p.length > 2 || (p.length === 2 && !value.test(p[1])); });
  if (working && (q.ask === 'solve' || /\b(?:calculate|compute|find|determine|what|how|solve|evaluate|estimate)\b/i.test(text))) {
    const got = solved(text, [a, ...work]);
    const steps = [a, ...work];
    if (got?.number) return { ...extra, steps, type: 'problem_solving', prompt: text, answer: a, number: got.number };
    if (got?.blanks) return { ...extra, steps, type: 'fill_blank', prompt: `${text}\nFill in: ${got.blanks.text}`, answer: got.blanks.blanks.map((b) => b[0]), blanks: got.blanks.blanks };
    return { ...extra, steps, type: 'short_answer', prompt: text, answer: [a, ...work].join('\n') };
  }
  const many = manyNumbers(a);
  if (many && wordsOf(a).length <= 16) return { ...extra, type: 'fill_blank', prompt: `${text}\nFill in: ${many.text}`, answer: many.blanks.map((b) => b[0]), blanks: many.blanks };
  const items = listOf(a);
  if (items.length >= 2 && items.length <= 12 && items.every((x) => wordsOf(x).length <= 6) && /\b(?:enumerate|list|give|name|what are|which|cite|identify|state|two|three|four|five|six|\d+|ibigay|magbigay|ano-?ano|dalawang?|tatlong?|apat|limang?)\b/i.test(text)) { const need = wanted(q); return { ...extra, type: 'enumeration', prompt: text, answer: items, ...(need > 1 && need < items.length ? { need } : {}) }; }
  const short = wordsOf(a).length <= 8 && a.length <= 70;
  if (short && q.ask !== 'essay') {
    // "Daughter nuclide: magnesium-24": the label only repeats the question
    const label = a.match(/^([\p{L}\s]{3,40}):\s+(\S.*)$/u);
    const say = label && wordsOf(label[1]).some((w) => keyOf(text).includes(keyOf(w))) ? label[2] : a;
    const v = variants(say);
    const reaction = /[→⇌=]/.test(v.answer);
    return { ...extra, type: work.length || reaction || isInstruction(lone) ? 'problem_solving' : 'identification', prompt: text, answer: v.answer, accept: v.accept };
  }
  return { ...extra, type: 'short_answer', prompt: text, answer: a };
}

const openOf = (it: Item): OpenQ => ({
  n: it.n, ...(it.to ? { to: it.to } : {}), text: [it.text, ...(it.choices.length ? [] : it.more.filter((m) => m.length < 300))].join('\n'),
  ...(it.bank && it.bank.length > 1 ? { choices: it.bank } : it.choices.length > 1 ? { choices: it.choices.map((c) => c.text) } : {}),
  lead: it.lead, ...(it.ask ? { ask: it.ask } : {}), ...(it.under ? { under: it.under } : {}), u: it.u, at: it.pieces[0],
});

const PLAIN = /\b(?:quiz|exam|test|activity|exercises?|worksheet|practice|questions?|answers?|answer keys?|keys?|solutions?|problems?|part|set|to|for|of|the|and|no|key to corrections?|self|learning|assessment|assignment|seatwork|[ivx]+|\d+)\b/gi;
const LABEL = /\b(quiz|exam|test|activity|exercise|worksheet|module|lesson|chapter|unit|practice|set|assignment)\s*(?:#|no\.?)?\s*(\d+(?:\.\d+)?|[ivx]+)\b/i;
const PART = /\bPart ([IVX]+|[A-H]|\d+)(?=$|[:\s])(?!.*\bPart (?:[IVX]+|[A-H]|\d+)(?:$|[:\s]))/s;
const wordSet = (t: string) => new Set(wordsOf(t).map(bare).filter((w) => w.length > 3 && !STOP.has(w)));
const shared = (x: Set<string>, y: Set<string>) => [...x].filter((w) => y.has(w)).length;
const numbersOf = (list: { n: number; to?: number }[]) => new Set(list.flatMap((x) => Array.from({ length: (x.to ?? x.n) - x.n + 1 }, (_, i) => x.n + i)));

/** How well a set of answers fits a set of questions. The same numbers alone prove nothing: names or contents must agree too.
 *  near: what speaks for the key because of where it stands (0 for a key in another file) */
export function fit(title: string, items: OpenQ[], key: KeySet, near = 0): number {
  const nq = numbersOf(items), nk = numbersOf(key.entries);
  const both = [...nq].filter((n) => nk.has(n)).length;
  const p = title.match(PART)?.[1], q0 = key.title.match(PART)?.[1];
  if (!both || (both < 2 && !(near && p && p === q0)) || both < Math.max(nq.size, nk.size) * 0.6) return 0;
  let proof = near;
  const a = title.match(LABEL), b = key.title.match(LABEL);
  if (a && b) { if (a[1].toLowerCase() === b[1].toLowerCase()) { if (a[2].toLowerCase() !== b[2].toLowerCase()) return 0; proof += 3; } }
  // the names without "Practice" and "Answer key": "Identification" and "Identification"
  const bareName = (t: string) => wordSet((t.split(' › ').at(-1) ?? '').replace(PLAIN, ' ').replace(/[^\p{L}\s]/gu, ' '));
  const x = bareName(title), y = bareName(key.title);
  const alike = x.size && y.size ? shared(x, y) / Math.max(x.size, y.size) : 0;
  if (p && q0) { if (p !== q0) { if (alike < 0.9) return 0; } else proof += near ? 1.2 : 0.3; }
  proof += 2 * alike;
  proof += Math.min(1, shared(wordSet(key.title.replace(PLAIN, ' ')), wordSet(items.map((q) => q.text).join(' '))) * 0.35);
  // letters under questions with choices and "True" under statements only show the same kind of quiz
  let kind = 0;
  // numbers and words of the question come back in its solution
  for (const q of items) {
    const e = key.entries.find((k) => k.n <= (q.to ?? q.n) && (k.to ?? k.n) >= q.n);
    if (!e) continue;
    const work = `${e.text} ${e.work.join(' ')}`;
    const nums = [...new Set(q.text.match(/\d+(?:\.\d+)?/g) ?? [])].filter((z) => z.length > 1);
    proof += (nums.length ? nums.filter((z) => work.includes(z)).length / nums.length : 0) * 0.7 + Math.min(0.5, shared(wordSet(q.text), wordSet(work)) * 0.25);
    const letter = /^\(?[a-zA-Z]\)?(?:[.):]|$|\s*[-–])/.test(e.text), tf = TF.test(e.text) && !/^(?:yes|no)\b/i.test(e.text);
    if (q.choices) { if (letter) kind += 0.5; else if (q.choices.some((c) => keyOf(c) === keyOf(e.text))) proof += 0.5; else proof -= 0.4; }
    else if (q.ask === 'truefalse') { if (tf) kind += 0.5; else if (wordsOf(e.text).length > 6) proof -= 0.4; }
    else if (tf && q.ask && q.ask !== 'essay') proof -= 0.4;
    else if (/^\(?[a-hA-H]\)?[.)]?$/.test(e.text)) proof -= 0.6;
    if (/[?_]|\b(?:explain|discuss|describe|compare|construct|make|illustrate)\b/i.test(e.text)) proof -= 0.6; // the "answer" is a question itself
  }
  return proof + (near ? kind : Math.min(0.5, kind));
}

/** Answers for questions that had none, from any set of keys (also keys of other files). */
export function useKeys(open: OpenSet[], keys: KeySet[], near: (o: number, k: number) => number = () => 0): { given: { set: OpenSet; q: Given; key: KeySet }[]; left: OpenSet[] } {
  const pairs = open.flatMap((o, i) => keys.map((k, j) => ({ o, k, s: fit(o.title, o.items, k, near(i, j)) }))).filter((p) => p.s >= 0.9).sort((a, b) => b.s - a.s);
  const given: { set: OpenSet; q: Given; key: KeySet }[] = [];
  const doneO = new Set<OpenSet>(), doneK = new Set<KeySet>();
  const left: OpenSet[] = [];
  const take = (o: OpenSet, k: KeySet) => {
    doneO.add(o); doneK.add(k);
    const rest: OpenQ[] = [];
    for (const q of o.items) {
      const es = k.entries.filter((x) => x.n <= (q.to ?? q.n) && (x.to ?? x.n) >= q.n);
      const e = es[0];
      let g: Given | null = null;
      if (e && q.to && es.length > 1) g = pair(q, es.map((x) => x.text).join('; '), []); // "8–10" with the answers 8, 9 and 10
      else if (e?.to && !q.to) { const x = listOf(e.text)[q.n - e.n]; g = x ? pair(q, x, []) : null; }
      else if (e) g = pair(q, e.text, e.work);
      if (g) given.push({ set: o, q: g, key: k }); else rest.push(q);
    }
    if (rest.length) left.push({ ...o, items: rest });
    given.push(...matchSets(given.filter((g) => g.set === o && g.key === k).map((g) => g.q), o.items).map((q) => ({ set: o, q, key: k })));
  };
  for (const { o, k } of pairs) if (!doneO.has(o) && !doneK.has(k)) take(o, k);
  left.push(...open.filter((o) => !doneO.has(o)));
  return { given, left };
}

/** a matching type as it was meant: the whole columns next to each other */
function matchSets(given: Given[], items: OpenQ[]): Given[] {
  const mine = items.filter((q) => q.ask === 'match').flatMap((q): { q: OpenQ; g: Given }[] => { const g = given.find((x) => x.n === q.n && x.asked === q.text && x.type === 'multiple_choice'); return g ? [{ q, g }] : []; });
  const out: Given[] = [];
  const size = mine.length > 6 ? Math.ceil(mine.length / Math.ceil(mine.length / 6)) : mine.length;
  for (let i = 0; mine.length > 2 && i < mine.length; i += size) {
    const part = mine.slice(i, i + size);
    if (part.length < 3) break;
    const pairs = part.map(({ q, g }): [string, string] => [noEnd(cleanQ(q.text)), g.choices![Number(g.answer)]]);
    if (new Set(pairs.map((x) => keyOf(x[1]))).size < pairs.length) continue;
    out.push({ type: 'matching', prompt: matchLead(part[0].q.lead) ? `${matchLead(part[0].q.lead)}.` : isFil(`${part[0].q.lead} ${pairs.map((x) => x[0]).join(' ')}`) || /\bhanay\b/i.test(part[0].q.lead) ? 'Pagtapatin ang magkapares.' : usefulLead(part[0].q.lead) || 'Match each item with its partner.', answer: '', pairs, u: part[0].q.u, n: part[0].q.n, at: part[0].q.at });
  }
  return out;
}

export function readQuizzes(root: Sec, fileName: string): QuizFound {
  const name = fileName.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ');
  const keyFile = KEY_NAME.test(name), quizFile = QUIZ_NAME.test(name) && !keyFile;
  const given: Given[] = [], open: (OpenSet & { run: number })[] = [], keys: (KeySet & { run: number; pieces: Piece[] })[] = [];
  const used = new Set<Piece>();
  const runs = readRuns(mainText(root), keyFile);
  const titleFor = (r: Run) => r.path.filter((t) => PART.test(t) || headKind(t) !== 'generic').slice(-3).join(' › ') || name;
  const useAll = (r: Run) => { r.about.forEach((p) => used.add(p)); r.items.forEach((i) => { if (!i.keep) i.pieces.forEach((p) => used.add(p)); }); };
  runs.forEach((r, at) => {
    const title = titleFor(r);
    const isKey = r.key || r.path.some((t) => KEY_TITLE.test(t)) || (keyFile && !r.items.some((i) => i.choices.length > 1 || i.answer !== undefined));
    // one question alone counts only in a part of an exam ("Part VI: Essay")
    if (r.items.length < 2 && !(isKey ? PART.test(title) : r.items[0].ask && r.items[0].n === 1 && (r.about.some((p) => 'text' in p.b && !!partOf(p.b.text)) || PART.test(title)))) return;
    if (isKey) {
      keys.push({ title, entries: r.items.map((i) => ({ n: i.n, ...(i.to ? { to: i.to } : {}), text: i.answer ?? i.text, work: [...i.more, ...i.work] })), run: at, pieces: keyFile ? [] : [...r.about, ...r.items.flatMap((i) => i.pieces)] });
      return;
    }
    if (r.kinds.includes('answers')) return; // a worked solution in steps
    const strong = r.items.filter((i) => /\?\s*$|_{3,}/.test(i.text) || i.choices.length > 1 || i.answer !== undefined).length;
    const tasks = r.items.filter((i) => isTask(i.text)).length;
    const how = STEPS.test(r.stem) || STEPS.test(r.title);
    const declared = !how && r.items.filter((i) => i.ask).length >= r.items.length * 0.5;
    const quiz = strong >= r.items.length * 0.5 || declared || (!how && (quizFile || (r.kinds.includes('exercise') && (tasks > 0 || r.items.some((i) => i.lead) || !/\bactivit/i.test(r.title))) || (r.items.some((i) => DIRECTIONS.test(i.lead)) && tasks > 0)));
    if (!quiz) return;
    const rest: OpenQ[] = [];
    const mine: Given[] = [];
    for (const i of r.items) {
      const right = i.choices.findIndex((c) => c.right);
      const q = openOf(i);
      const g = i.answer !== undefined ? pair(q, i.answer, i.work.slice(0, 8), i.why) : right >= 0 && i.choices.filter((c) => c.right).length === 1 ? pair(q, i.choices[right].text, [], i.why) : null;
      if (g) mine.push(g); else rest.push(q);
    }
    given.push(...mine, ...matchSets(mine, r.items.map(openOf)));
    useAll(r);
    if (rest.length) open.push({ title, items: rest, run: at });
  });
  // the same quiz continued under another heading ("Part II", numbers 6–10)
  const end = (l: { n: number; to?: number }[]) => l.at(-1)!.to ?? l.at(-1)!.n;
  for (let i = 1; i < open.length; i++) {
    const a = open[i - 1], b = open[i];
    if (b.items[0].n === end(a.items) + 1 && b.items[0].n > 1) { a.items.push(...b.items); open.splice(i--, 1); }
  }
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (b.entries[0].n === end(a.entries) + 1 && b.entries[0].n > 1) { a.entries.push(...b.entries); a.pieces.push(...b.pieces); keys.splice(i--, 1); }
  }
  if (quizFile) for (const o of open) if (!o.title.toLowerCase().includes(name.toLowerCase())) o.title = `${name} › ${o.title}`;
  // a key in the same file: the next one after the quiz, or the one at the same place in a list of keys
  const got = useKeys(open, keys, (i, j) => (keys[j].run < open[i].run ? 0.3 : open.length === keys.length && i === j ? 1 : keys.findIndex((k) => k.run > open[i].run) === j ? 0.8 : 0.4));
  given.push(...got.given.map((g) => g.q));
  const usedKeys = new Set(got.given.map((g) => g.key));
  for (const k of keys) if (usedKeys.has(k) || k.entries.every((e) => wordsOf(e.text).length <= 1 && !e.work.length)) k.pieces.forEach((p) => used.add(p));
  return { given, open: got.left.map(({ title, items }) => ({ title, items })), keys: keys.filter((k) => !usedKeys.has(k)).map(({ title, entries }) => ({ title, entries })), used };
}
