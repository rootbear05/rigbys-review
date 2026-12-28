// The text of a file in passages of a few sentences: for the search, the text view of a page and "Answer My Question".
// A heading stands on a line of its own ("Mitochondria:"), a table row names its columns, and a quiz question stands
// with its answer, so the wrong statement of a true-or-false test is never taken for a fact.
import type { Card } from '@/features/importer/types';
import { hashOf, keyOf, noEnd, sentencesOf, upFirst, wordsOf } from './language';
import { nameOf, taskOf, type Piece, type Sec } from './outline';
import type { Def } from './facts';
import type { Given, OpenQ } from './quiz';

export interface Passage { u: number; section: string; text: string }

const NUMERIC = /^[\s\d.,:%₱$€+−–×/()-]+$/;
/** does the first row of a table name the columns? */
export function hasHead(rows: string[][]): boolean {
  const cols = Math.max(...rows.map((r) => r.length));
  const first = rows[0] ?? [];
  return rows.length > 2 && first.filter(Boolean).length >= Math.max(2, cols - 1) && first.every((c) => wordsOf(c).length <= 8 && !NUMERIC.test(c || 'x'))
    && (cols > 2 || rows.slice(1).some((r) => NUMERIC.test(r[1])) || first.every((c) => wordsOf(c).length <= 4));
}

/** a table in lines that make sense one by one: "Size — Prokaryotic cell: 1–10 µm · Eukaryotic cell: 10–100 µm" */
export function tableLines(rows: string[][]): string[] {
  const body = rows.map((r) => r.map((c) => c.replace(/\s+/g, ' ').trim())).filter((r) => r.some(Boolean));
  if (!body.length) return [];
  const cols = Math.max(...body.map((r) => r.length));
  const plain = (r: string[]) => (cols === 2 && r[0] && r[1] && wordsOf(r[0]).length <= 8 ? `${r[0].replace(/\s*:$/, '')}: ${r[1]}` : r.filter(Boolean).join(' | '));
  if (cols < 2 || cols > 8 || body.length > 400 || !hasHead(body)) return body.map(plain);
  const head = body[0];
  return body.slice(1).map((r) => {
    const rest = r.slice(1).flatMap((c, i) => (c ? [`${head[i + 1] ? `${head[i + 1]}: ` : ''}${c}`] : []));
    return r[0] && rest.length ? `${r[0]} — ${rest.join(' · ')}` : r.filter(Boolean).join(' | ');
  });
}

/** the text of a part, without the quizzes in it */
export function passagesOf(secs: Sec[], used: Set<Piece>): Passage[] {
  const out: Passage[] = [];
  /** the heading that was written last inside the passage */
  let under = '', exercise = false;
  const walk = (s: Sec, up: string) => {
    const own = s.auto ? up : nameOf(s) || up;
    let title = own, task: string | undefined;
    let buf = '', u = s.u;
    const flush = () => {
      const text = buf.trim();
      buf = '';
      if (text.length < 2) return;
      const last = out.at(-1);
      if (last && last.u === u && last.text.length + text.length < 420 && !task && !exercise) {
        last.text += `\n${title && title !== under ? `${/[?:!]$/.test(title) ? title : `${title}:`}\n` : ''}${text}`;
        under = title;
        return;
      }
      out.push({ u, section: title, text });
      under = title;
      exercise = !!task;
    };
    for (const p of s.pieces) {
      if (used.has(p) || (p.b.t === 'pic' && !p.b.sign)) continue;
      // an exercise is not something the book says: it stands under its own name
      if (taskOf(p) !== task) {
        flush();
        task = taskOf(p);
        title = task ? `Problem ${task}` : own;
      }
      const table = p.b.t === 'table' ? tableLines(p.b.rows) : null;
      const whole = table ? table.join('\n') : 'text' in p.b ? p.b.text.trim() : p.b.t === 'pic' ? p.b.sign ?? '' : '';
      if (!whole) continue;
      const bits = whole.length <= 1000 ? [whole] : table ?? (p.b.t === 'p' || p.b.t === 'li' ? sentencesOf(whole) : whole.split('\n'));
      for (const bit of bits.flatMap((b) => (b.length <= 1400 ? [b] : b.match(/.{1,1200}(?:\s|$)|.{1,1200}/gs) ?? [b]))) {
        if (buf && (p.u !== u || buf.length + bit.length > 900)) flush();
        if (!buf) u = p.u;
        buf += `${buf ? (bits.length > 1 && !table && p.b.t !== 'code' ? ' ' : '\n') : ''}${bit}`;
      }
      if (bits.length > 1) flush();
    }
    flush();
    s.kids.forEach((k) => walk(k, own));
  };
  secs.forEach((s) => walk(s, ''));
  return out;
}

// ---------- quizzes ----------
const EN = { q: 'Question', c: 'Choices', a: 'Answer', tf: '(True or false)', yes: 'True', no: 'False' };
const FIL: typeof EN = { q: 'Tanong', c: 'Pagpipilian', a: 'Sagot', tf: '(Tama o mali)', yes: 'Tama', no: 'Mali' };
export const QUIZ_START = /^(?:Question|Tanong)(?: \d+(?:[–-]\d+)?)?:\s/;
const CHOICES = /^(?:Choices|Pagpipilian):\s/;
const ANSWER = /^(?:Answer|Sagot):(?:\s|$)/;
const TF = /\s*\((?:True or false|Tama o mali)\)$/;

const letters = (list: string[]) => list.map((c, i) => `${String.fromCharCode(65 + (i % 26))}. ${c}`).join(' · ');
function lines(L: typeof EN, n: string, question: string, choices: string[] | undefined, answer: string, more: string[]): string {
  return [`${L.q}${n ? ` ${n}` : ''}: ${question.trim()}`, ...(choices?.length ? [`${L.c}: ${letters(choices)}`] : []), ...(answer || more.length ? [`${L.a}:${answer ? ` ${answer.trim()}` : ''}`, ...more] : [])].join('\n');
}
const listed = (a: Given['answer']) => (Array.isArray(a) ? a.join('; ') : String(a));

function givenText(g: Given, L: typeof EN): string {
  const why = [...(g.steps ?? []), ...(g.explanation ? [g.explanation] : [])].filter((x) => x.trim());
  const say = (answer: string, more = why, q = g.prompt) => lines(L, '', q, g.type === 'multiple_choice' ? g.choices : undefined, answer, more);
  switch (g.type) {
    case 'multiple_choice': return say(g.choices?.[Number(g.answer)] ?? '');
    case 'true_false': return say(g.answer ? L.yes : L.no, why, `${g.prompt} ${L.tf}`);
    // the statement as it should be: that one is true
    case 'modified_true_false': return say(g.answer ? L.yes : `${L.no} → ${g.correction ?? ''}`, [...(!g.answer && g.under && g.correction && g.prompt.includes(g.under) ? [g.prompt.replace(g.under, () => g.correction!)] : []), ...why], `${g.prompt} ${L.tf}`);
    case 'matching': return say('', (g.pairs ?? []).map(([a, b]) => `${a}: ${b}`));
    case 'fill_blank': return say(g.blanks ? g.blanks.map((b) => b[0]).join('; ') : listed(g.answer));
    default: return say(g.number ? `${g.number.answer}${g.number.unit ? ` ${g.number.unit}` : ''}` : listed(g.answer));
  }
}
const pack = (list: { u: number; text: string }[], section: string): Passage[] => {
  const out: Passage[] = [];
  for (const x of list) {
    const last = out.at(-1);
    if (last && last.u === x.u && last.text.length + x.text.length < 900) last.text += `\n${x.text}`; else out.push({ u: x.u, section, text: x.text });
  }
  return out;
};
/** questions of the file with their answers. One that belongs to a matching set is already in the set. */
export function givenPassages(given: Given[], fil: boolean, section = ''): Passage[] {
  const seen = new Set<number>();
  const paired = new Set(given.flatMap((g) => (g.type === 'matching' ? (g.pairs ?? []).map((p) => keyOf(p[0])) : [])));
  return pack(given.filter((g) => !(g.type === 'multiple_choice' && g.asked && paired.has(keyOf(g.asked)))).flatMap((g) => { const text = givenText(g, fil ? FIL : EN); const k = hashOf(text); return seen.has(k) ? [] : (seen.add(k), [{ u: g.u, text }]); }), section);
}
/** questions without an answer: they can still be found with the search */
export function openPassages(items: Omit<OpenQ, 'at'>[], fil: boolean, section: string): Passage[] {
  const L = fil ? FIL : EN;
  return pack(items.map((q) => ({ u: q.u, text: lines(L, `${q.n}${q.to ? `–${q.to}` : ''}`, q.text, q.ask === 'match' ? undefined : q.choices, '', []) })), section);
}
/** the cards of a deck */
export function deckPassages(defs: Def[], cards: Card[], section: string, fil: boolean): Passage[] {
  const L = fil ? FIL : EN;
  const terms = [...defs.map((d) => ({ u: d.u, text: `${upFirst(d.term)}: ${noEnd(d.meaning)}.` })), ...cards.filter((c) => !c.blanks?.length && !/\?\s*$/.test(c.front)).map((c) => ({ u: c.unit ?? 1, text: `${noEnd(c.front)}: ${c.back}` }))];
  const asked = cards.filter((c) => c.blanks?.length || /\?\s*$/.test(c.front)).map((c) => ({ u: c.unit ?? 1, text: lines(L, '', c.front, undefined, c.blanks?.length ? c.blanks.join('; ') : c.back, []) }));
  return [...pack(terms, section), ...pack(asked, section)];
}

// ---------- reading a passage again ----------
export interface AskedItem { question: string; /** a statement that is judged */ tf: boolean; answer: string; more: string[] }
/** the questions in a passage made by givenPassages/openPassages; null for ordinary text */
export function quizItems(text: string): AskedItem[] | null {
  if (!QUIZ_START.test(text)) return null;
  const out: AskedItem[] = [];
  let at: 'q' | 'c' | 'a' = 'q';
  for (const line of text.split('\n')) {
    const cur = out.at(-1);
    if (QUIZ_START.test(line)) { out.push({ question: line.replace(QUIZ_START, ''), tf: false, answer: '', more: [] }); at = 'q'; continue; }
    if (!cur) continue;
    if (CHOICES.test(line)) { at = 'c'; continue; }
    if (at !== 'a' && ANSWER.test(line)) { cur.answer = line.replace(ANSWER, '').trim(); at = 'a'; continue; }
    if (at === 'q') cur.question += `\n${line}`; else if (at === 'a') cur.more.push(line);
  }
  return out.map((x) => ({ ...x, tf: TF.test(x.question), question: x.question.replace(TF, '') }));
}
