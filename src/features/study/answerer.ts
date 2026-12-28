// "Answer My Question": finds the answer in the student's own files, offline. Every part is a term, a line, a table row,
// a formula or a quiz question of a file and says which page it stands on; nothing is made up, and nothing leaves the
// computer. An answer has to cover what was asked: half a match is no answer.
import type { CardRow, Citation, LessonSection, Question, Topic } from '@/types';
import { NO_SPACES, searchSubject as searchText, tokenize, wordCounts, type SearchHit } from '@/features/reference_library/search';
import { hasVerb, isInstruction, isVerb, noEnd, sentencesOf, shorten, upFirst, wordsOf } from '@/features/reviewer/language';
import { headKind } from '@/features/reviewer/outline';
import { quizItems } from '@/features/reviewer/passages';
import { expectedText } from '@/features/practice/evaluate';
import { all } from '@/database/db';
import { listCards as storedCards } from '@/database/repos/cards';
import { chunksForSubject as storedChunks, getDocument } from '@/database/repos/documents';
import { mapQuestion } from '@/database/repos/questions';
import { getSubject, getTopic, listAllTopics, listTopics } from '@/database/repos/subjects';
import { anyProblem, problemMakers } from '@/features/solvers/problems';
import { parseJson } from '@/utils';
import { metaOf } from '@/utils/cite';
import { CutBag, dropSigns, each, hasCut, hasSign } from '@/utils/cuts';

// Symbols that are shown as they are printed count as one letter while an answer is put together.
let bag = new CutBag();
const packed = <T extends { text: string }>(c: T): T => (hasCut(c.text) ? { ...c, text: bag.pack(c.text) } : c);
const searchSubject = (subjectId: number | null, query: string, limit: number): SearchHit[] => searchText(subjectId, query, limit).map((h) => ({ ...h, chunk: packed(h.chunk) }));
const chunksForSubject = (subjectId: number | null) => storedChunks(subjectId).map(packed);
const listCards = (f: { subjectId?: number }): CardRow[] => storedCards(f).map((c) => (hasCut(c.front) || hasCut(c.back) ? { ...c, front: bag.pack(c.front), back: bag.pack(c.back) } : c));
/** a formula, written in letters or as it is printed */
const mathIn = (s: string): boolean => /[=≈]/.test(s) || (hasSign(s) && s.split('\n').some((l) => hasSign(l) && !/[\p{L}\p{N}]/u.test(dropSigns(l))));

export type AnswerMode = 'quick' | 'guided' | 'source' | 'simple' | 'example';
export const ANSWER_MODES: { id: AnswerMode; label: string; help: string }[] = [
  { id: 'quick', label: 'Quick', help: 'A short, direct answer from your files.' },
  { id: 'guided', label: 'Guided', help: 'Builds the idea up step by step.' },
  { id: 'source', label: 'Passages', help: 'The exact passages, with the file and page.' },
  { id: 'simple', label: 'Explain simply', help: 'The shortest definitions and statements found.' },
  { id: 'example', label: 'Example', help: 'Examples from your files, and a problem with new numbers when there is a method for it.' },
];

export interface AnswerPart {
  text: string;
  title?: string;
  citation?: Citation;
  supplementary?: boolean;
  steps?: string[];
  /** rows of a table; the first one names the columns */
  table?: string[][];
}
export interface Answer {
  mode: AnswerMode;
  parts: AnswerPart[];
  /** the topics it comes from, best first. Without parts: topics with that name */
  topics: Topic[];
  /** nothing in the chosen subject, but in another one */
  elsewhere?: string;
  /** the files only mention it: they do not explain it */
  mention?: boolean;
  /** nothing was found for the question itself: this one is answered (a misspelled word) */
  instead?: string;
}

// ---------- what is asked ----------
/** words that only say what kind of answer is wanted */
const ASKING = new Set(tokenize('meaning means define defined definition explain explanation describe description discuss difference differences different between among differ compare comparison contrast versus vs distinguish happen happens happened occur occurs take takes give gives list enumerate tell say show find get go goes compute calculate formula example examples called known many much some any each every '
  + 'kahulugan ibig sabihin ipaliwanag ilarawan pagkakaiba kaibahan ihambing nangyayari nangyari halimbawa pormula ilan ibigay magbigay tawag tinatawag'));
/** words that often do the same, but can also be what it is about */
const SOFT = new Set([...ASKING, ...tokenize('similarity place state name write make makes work works solve equation symbol sample kind kinds type types number function role purpose job important importance reason all person thing things word term idea main start begin end part parts '
  + 'pagkakatulad tungkulin gamit silbi uri isa salita dahilan')]);
/** other words for the same thing: a student seldom asks in the words of the file */
const ALIKE = ['up increase increased rise rises rising higher grow', 'down decrease decreased fall falls falling lower drop', 'cause causes caused reason lead leads', 'effect result', 'advantage benefit strength', 'disadvantage drawback weakness', 'part component element consist composed', 'develop developed discover discovered propose proposed invent invented create created found founded', 'begin start started began declared', 'end finish ended', 'big large size', 'write written wrote author draft drafted', 'location located found place', 'function role purpose job use', 'kind type class form category', 'step stage phase process', 'require required requirement requisite needed need qualification', 'loop for while', 'rule formula']
  .map((l) => new Set(tokenize(l)));
const alike = (w: string): string[] => ALIKE.flatMap((s) => (s.has(w) ? [...s].filter((x) => x !== w) : []));
/** small words of other languages in front of a term: "el perro" */
const ARTICLES = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'le', 'les', 'une', 'der', 'die', 'das', 'il', 'lo', 'gli', 'os']);

interface Want { compare: boolean; who: boolean; when: boolean; where: boolean; why: boolean; many: boolean; how: boolean; role: boolean; formula: boolean; example: boolean; list: boolean; what: boolean }
function wantOf(q: string): Want {
  const t = q.toLowerCase().replace(/\s+/g, ' ').trim();
  const has = (re: RegExp) => re.test(t);
  return {
    compare: has(/\b(?:differences?|differs?|compare[ds]?|comparison|contrast|versus|vs|distinguish|pagkakaiba|kaibahan|ihambing)\b/),
    who: has(/^(?:who|whom|whose|sino|kanino)\b|\bby whom\b/),
    when: has(/\b(?:when (?:was|were|did|is|are)|(?:what|which) (?:year|date|century)|kailan|anong (?:taon|petsa))\b/),
    where: has(/\b(?:where|saan|nasaan|locations?|located)\b/),
    why: has(/\b(?:why|bakit|reasons?|dahilan)\b/),
    many: has(/\bhow (?:many|much|long|far|old|big|tall|fast)\b|\b(?:ilan|gaano|magkano)\b/),
    how: has(/\b(?:how|paano|steps?|hakbang)\b/),
    role: has(/\bwhat (?:do|does|did)\b.*\b(?:do|for)\b|\bfunctions? of\b|\broles?\b|\bpurpose\b|\bused? (?:for|of)\b|\bfor\s*\?*$|\b(?:tungkulin|gamit|silbi)\b/),
    formula: has(/\b(?:formulas?|formulae|equations?|compute|calculate|solve|pormula)\b/),
    example: has(/\b(?:examples?|halimbawa)\b/),
    list: has(/^(?:what are|which are|give|list|name|enumerate|state|identify|ano-?ano|magbigay|ibigay)\b|\b(?:types|kinds|parts|steps|branches|stages|phases|classes|elements|uri|bahagi) (?:of|ng)\b/),
    what: has(/^(?:what(?:['’]s| is| are| was| were)|define|definition|meaning|ano ang|ano)\b|\bmean(?:s|ing)?\s*\??$/) || wordsOf(t).length <= 3,
  };
}

interface Asked { w: string; weight: number; alt: string[]; soft: boolean }
interface Ask { /** a short name with capitals: "Na", "WHO" */ sign: string; words: Asked[]; /** weight of the words that matter */ total: number; /** what is left without "What is the …" */ core: string; want: Want }

function read(question: string, subjectId: number | null, strict = false): Ask {
  const { n, df } = wordCounts(subjectId);
  const list = [...new Set(tokenize(question))];
  // "What does perro mean?" asks for a meaning, "What is the mean?" for the mean
  const meaning = /\b(?:do|does|did)\b.*\bmean\b/i.test(question);
  const isSoft = (w: string) => (strict ? ASKING : SOFT).has(w) || (w === 'mean' && meaning);
  const only = list.every(isSoft);
  const words = list.map((w): Asked => { const soft = !only && isSoft(w); return { w, soft, alt: alike(w), weight: Math.max(0.5, Math.log(1 + n / ((df.get(w) ?? 0) + 0.5))) * (soft ? 0.25 : 1) }; });
  const core = question.trim().replace(/[?.!\s]+$/, '').replace(/^(?:what(?:['’]s| is| are| was| were| does| do)?|who(?: is| was)?|define|explain|describe|ano(?: ang| ba ang)?|sino(?: si| ang)?)\s+/i, '').replace(/^(?:the )?(?:meaning|definition|symbol|formula) (?:of|for)\s+/i, '').replace(/^(?:an?|the)\s+/i, '').replace(/\s+(?:mean|stand for|do)$/i, '').trim().toLowerCase();
  const sign = question.replace(/[?.!\s]+$/, '').match(/(?:^|\s)(\p{Lu}[\p{L}\d]{0,4})$/u)?.[1] ?? '';
  return { sign, words, total: words.reduce((s, x) => s + (x.soft ? 0 : x.weight), 0), core, want: wantOf(question) };
}

const found = (t: Set<string>, x: Asked): number => (t.has(x.w) ? 1 : x.alt.some((a) => t.has(a)) ? 0.7 : 0);
/** how much of the question a text covers: 1 = every word. Words that stand only above it (heading) count less. */
function covers(ask: Ask, own: Set<string>, above: Set<string>[] = []): number {
  if (!ask.total) return 0;
  let hard = 0, soft = 0, all_ = 0;
  for (const x of ask.words) {
    const f = x.weight * Math.max(found(own, x), ...above.map((t, i) => found(t, x) * (i === 0 ? 0.8 : 0.65)));
    if (x.soft) { soft += f; all_ += x.weight; } else hard += f;
  }
  // words like "happens" and "function" only add a little when they are there
  return (hard / ask.total) * (all_ ? 0.94 + 0.06 * (soft / all_) : 1);
}
/** most of the words that matter are there. One common word of three answers nothing. */
function enough(ask: Ask, own: Set<string>, above: Set<string>[] = []): boolean {
  const hard = ask.words.filter((x) => !x.soft);
  return hard.filter((x) => found(own, x) || above.some((t) => found(t, x))).length >= Math.max(1, Math.ceil(hard.length * 0.6));
}
/** do words that stand together in the question stand together in the text too? "common ion", not "common … ion" */
function together(ask: Ask, text: string, heading: Set<string> = new Set()): boolean {
  const hard = ask.words.filter((x) => !x.soft);
  if (hard.length < 2) return true;
  const t = tokenize(text);
  const at = (x: Asked) => t.flatMap((w, i) => (w === x.w || x.alt.includes(w) ? [i] : []));
  return hard.slice(1).some((b, i) => {
    const a = hard[i];
    const [x, y] = [at(a), at(b)];
    // one of them in the heading above, the other one here
    if (!x.length !== !y.length) return found(heading, x.length ? b : a) > 0;
    return x.some((p) => y.some((q) => Math.abs(p - q) <= 5));
  });
}
/** the longest piece of what was asked that stands word for word in a text: "zero-point radiation" has two of the three words of "zero-point energy" */
function beside(ask: Ask, text: string): number {
  const hard = ask.words.filter((x) => !x.soft).map((x) => x.w);
  if (hard.length < 2) return 1;
  const t = tokenize(text);
  let best = 0;
  for (let i = 0; i < t.length; i++) for (let k = 0; k < hard.length; k++) { let n = 0; while (k + n < hard.length && t[i + n] === hard[k + n]) n++; best = Math.max(best, n); }
  return best / hard.length;
}
/** "zero-point energy", "photoelectric effect": a name, whose words belong side by side */
const isName = (ask: Ask) => !!ask.want.what && !!ask.core && !/[,;:]|\b(?:of|on|in|at|and|or|for|to|from|between|with|by|ng|sa|at)\b/i.test(ask.core) && ask.core.split(/[\s-]+/).length <= 4;
/** which share of a name was asked for: "cell" is half of "Cell theory" */
function exact(ask: Ask, name: string): number {
  const t = [...new Set(tokenize(name.replace(/\([^)]*\)/g, ' ')))].filter((w) => !ARTICLES.has(w));
  return t.length ? t.filter((w) => ask.words.some((x) => x.w === w)).length / t.length : 0;
}

// ---------- what could be the answer ----------
interface Row { name: string; cells: { h: string; v: string }[] }
interface Cand extends AnswerPart {
  kind: 'term' | 'line' | 'group' | 'row' | 'asked' | 'formula';
  score: number; topicId: number | null; order: number;
  /** it is about the thing that was asked for, it does not only mention it */
  tells: boolean;
  row?: Row;
}
type Base = Pick<Cand, 'citation' | 'topicId' | 'order'>;
/** which files: one subject, or all of them (without the one that has no answer) */
interface Scope { subjectId: number | null; not?: number; /** every word counts */ strict?: boolean }

const setOf = (...texts: (string | null | undefined)[]) => new Set(tokenize(texts.filter(Boolean).join(' ')));
const citeOf = (h: SearchHit): Citation => ({ documentId: h.chunk.document_id, documentName: h.chunk.document_name, page: h.chunk.page, section: h.chunk.section, unit: metaOf({ meta: h.chunk.document_meta }).unit });
const cite = (id: number | null, page: number | null): Citation | undefined => { const d = id ? getDocument(id) : undefined; return d ? { documentId: d.id, documentName: d.name, page, unit: metaOf(d).unit } : undefined; };

const NAMES = /\p{Lu}\p{L}+(?:\s+(?:de|del|dela|van|von|al|bin|ibn)\b)?[\s.]+\p{Lu}\p{L}+|\bby \p{Lu}/u;
const DATE = /\b(?:1\d{3}|20\d\d)\b|\b(?:january|february|march|april|may|june|july|august|september|october|november|december|enero|pebrero|marso|abril|mayo|hunyo|hulyo|agosto|setyembre|oktubre|nobyembre|disyembre)\b|\bcentur(?:y|ies)\b|\b\d+\s*(?:bc|bce|ad|ce)\b/i;
const PLACE = /^(?:locations?|found|places?|site|where|saan|lokasyon|lugar)\s*:|\b(?:takes? place|occurs?|happens?|found|located|matatagpuan|nasa)\b/i;
const BECAUSE = /\b(?:because|since|so that|due to|as a result|therefore|in order to|reasons?|causes?|leads? to|dahil|sapagkat|upang|kaya)\b/i;
const COUNT = /\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen|hundred|thousand|million|isa|dalawa|tatlo|apat|lima|anim|pito|walo|siyam|sampu)(?:ng)?\b/i;
/** "three branches", "4 main types" */
const PLURAL = /\b(?:two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\s+(?:\p{L}+\s+){0,2}\p{L}{3,}s\b/iu;
const ROLE = /^(?:functions?|roles?|uses?|used for|purposes?|indications?|jobs?|actions?|tungkulin|gamit|silbi)\s*[:–—-]/i;
const SHOWS = /(?<!\p{L})(?:examples?|e\.g\.|for instance|such as|illustrat\w*|halimbawa|gaya ng|tulad ng)(?!\p{L})/iu;
const SERIES = /\p{L}+, (?:\p{L}+ ){0,3}\p{L}+,? (?:and|or|at) /u;
/** what a sentence that starts like this is about cannot be told from its first words */
const LINKS = /^(?:since|if|when|whenever|because|although|though|while|after|before|once|unless|thus|hence|therefore|then|now|so|and|but|or|for|in|on|at|by|with|without|to|as|from|here|there|let|we|you|our|your|unlike|like|both|one|another|kung|kapag|dahil|sa|noong)\b/i;
const PRONOUN = /^(?:it|they|this|these|those|he|she|its|their|his|her|such|ito|iyon|siya|sila|nito|niya)\b/i;

/** a point for the kind of answer that was asked for */
function suits(want: Want, text: string): number {
  let s = 0;
  if (want.who) s += NAMES.test(text) ? 0.12 : -0.05;
  if (want.when) s += DATE.test(text) ? 0.15 : -0.12;
  if (want.where) s += PLACE.test(text) ? 0.15 : 0;
  if (want.why) s += BECAUSE.test(text) ? 0.12 : 0;
  if (want.many) s += COUNT.test(text) ? 0.12 : -0.05;
  if (want.role) s += ROLE.test(text) ? 0.3 : /\b(?:used (?:to|for|in)|function|role|purpose|ginagamit)\b/i.test(text) ? 0.1 : 0;
  if (want.formula) s += mathIn(text) ? 0.2 : 0;
  if (want.example) s += SHOWS.test(text) ? 0.2 : 0;
  if (want.list) s += SERIES.test(text) || PLURAL.test(text) ? 0.1 : 0;
  return s;
}
/** what a sentence is about: "Osmosis" is the diffusion …, "Current ratio" = …, … is called a "check digit" */
function subjectsOf(s: string): string[] {
  const out: string[] = [];
  const label = s.match(/^([^:=≈]{2,80}?)\s*(?:[:=≈]|\s[–—-]\s)\s*\S/);
  const verb = s.match(/^(.{2,110}?)\s(?:is|are|was|were|refers? to|means?|states? that|ay|has|have|had|consists? of|happens?|occurs?|becomes?|removes?|makes?|gives?|says?|tells?|shows?|protects?|establish(?:es)?|provides?)\s/i);
  const first = label?.[1] ?? verb?.[1];
  if (first && !LINKS.test(first) && wordsOf(first).length <= 9) out.push(first);
  const named = s.match(/\b(?:is|are|was|were)\s+(?:called|known as|termed|referred to as|named)\s+(?:an?\s+|the\s+)?([^.,;:]{2,60})/i) ?? s.match(/\b(?:tinatawag(?: itong| na)?)\s+([^.,;:]{2,60})/i) ?? s.match(/^[^.:]{8,140}?\s(?:is|are|ay)\s+(?:the|an?|ang)?\s*(?!same\b|true\b|only\b|result\b)([^.,;:()]{2,40}?)\s*(?:\([^)]*\))?\.(?:\s|$)/i);
  if (named) out.push(named[1]);
  return out;
}

/** the lines of a passage with what stands above them */
interface Group { head: string; lead: string; lines: string[] }
function groupsOf(text: string): Group[] {
  const out: Group[] = [{ head: '', lead: '', lines: [] }];
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const cur = out.at(-1)!;
    if (/[:：]$/.test(line) && wordsOf(line).length <= 30) {
      if (hasVerb(line) || /^(?:the|there|ang|may)\b/i.test(line)) out.push({ head: cur.head, lead: line, lines: [] });
      else out.push({ head: line.replace(/\s*[:：]$/, ''), lead: '', lines: [] });
      continue;
    }
    // "where F is the force" belongs to the formula above it
    if (/^(?:where|kung saan)\b/i.test(line) && cur.lines.length) cur.lines[cur.lines.length - 1] += `\n${line}`;
    else cur.lines.push(line);
  }
  return out.filter((g) => g.lines.length || g.lead);
}
function rowOf(line: string): Row | null {
  const m = line.match(/^(.{1,120}?) — (.+)$/);
  if (!m || !/ · |^[^:]{1,60}: \S/.test(m[2])) return null;
  return { name: m[1], cells: m[2].split(' · ').map((c) => { const i = c.indexOf(': '); return i > 0 ? { h: c.slice(0, i), v: c.slice(i + 2) } : { h: '', v: c }; }) };
}
const headsOf = (r: Row) => r.cells.map((c) => c.h).join('|');
const tableOf = (rows: Row[]): string[][] => [['', ...rows[0].cells.map((c) => c.h)], ...rows.map((r) => [r.name, ...r.cells.map((c) => c.v)])];

/** the sentences of a line. "It makes ATP." needs the sentence before it. */
function statements(line: string): string[] {
  if (line.includes('\n')) return [line];
  const list = sentencesOf(line);
  const out: string[] = [];
  list.forEach((s, i) => {
    const joined = i > 0 && PRONOUN.test(s) && list[i - 1].length + s.length < 420;
    if (joined && out.at(-1) === list[i - 1] && /^(?:it|they|this|these|ito)\s+(?:is|are|means?|refers?|ay)\b/i.test(s)) out.pop();
    out.push(joined ? `${list[i - 1]} ${s}` : s);
  });
  return out;
}
const numbers = (s: string) => (s.match(/\d+(?:[.,]\d+)*/g) ?? []).length;
const says = (s: string) => s.length <= 480 && !isInstruction(s) && (NO_SPACES.test(s) ? s.length >= 6 : wordsOf(s).length >= 4 || /\S\s*[=≈:]\s*\S/.test(s));

/** a line that is only a formula, shown as it is printed */
const printedLine = (l?: string) => !!l && hasSign(l) && !/[\p{L}\p{N}]/u.test(dropSigns(l));
/** "… is usually written in the form": the formula that follows belongs to the sentence, and so does "where a is …" */
function withFormula(s: string, lines: string[], k: number): string {
  if (/[.!?]["”’)\]]*$/.test(s) || !printedLine(lines[k + 1])) return s;
  const after = lines[k + 2] ?? '';
  return [s, lines[k + 1], ...(/^(?:where|with|in which|kung saan)\b/i.test(after) && after.length < 260 ? [after] : [])].join('\n');
}

function fromPassages(ask: Ask, hits: SearchHit[]): Cand[] {
  const out: Cand[] = [];
  const name = isName(ask);
  const names = new Map<number, string>();
  const topicOf = (id: number | null) => { if (id === null) return ''; if (!names.has(id)) names.set(id, getTopic(id)?.name ?? ''); return names.get(id)!; };
  for (const h of hits) {
    const base: Base = { citation: citeOf(h), topicId: h.chunk.topic_id, order: h.chunk.document_id * 1e5 + h.chunk.ord };
    const section = h.chunk.section ?? '';
    const asked = quizItems(h.chunk.text);
    if (asked) {
      for (const it of asked) out.push(...fromAsked(ask, { question: it.question, answer: it.tf ? '' : it.answer, truth: it.tf ? /^(?:True|Tama)/.test(it.answer) : undefined, more: it.more }, base));
      continue;
    }
    // the numbers of a worked problem explain nothing
    const work = /^(?:example|exercise|answers)$/.test(headKind(section)) && !ask.want.example;
    for (const g of groupsOf(h.chunk.text)) {
      const title = g.head || section;
      const heading = setOf(title);
      const above = [setOf(g.lead, title), setOf(topicOf(h.chunk.topic_id))];
      const rows: Row[] = [];
      for (const [k, line] of g.lines.entries()) {
        const row = rowOf(line);
        if (row) { rows.push(row); const c = fromRow(ask, row, line, above); if (c) out.push({ ...c, ...base, score: c.score * (work ? 0.8 : 1) }); continue; }
        const parts = statements(line);
        for (const s of parts) {
          if (!says(s)) continue;
          const own = setOf(s);
          if (!enough(ask, own, [above[0]])) continue;
          const cover = covers(ask, own, above), inside = covers(ask, own);
          // "CHAIN RULE OF DIFFERENTIATION" is only a name: it shows where it is, it says nothing about it
          if ([...own].filter((w) => !ask.words.some((x) => x.w === w)).length < 2 && !/[=≈]/.test(s)) continue;
          const label = /^[^:]{2,40}:\s/.test(s);
          const about = subjectsOf(s).map((x) => covers(ask, setOf(x)) * Math.min(1, exact(ask, x) + 0.15));
          const fits = Math.max(0, ...about);
          const near = together(ask, s, heading);
          const run = beside(ask, s);
          const formula = /[=≈][^\n]*\n(?:where|kung saan)\b/i.test(s);
          const tells = near && (fits >= 0.6 || formula || (inside < cover && (label || covers(ask, heading) >= 0.8)) || (ask.want.role && ROLE.test(s)));
          // the words of a name far apart are other words: "the two end points; the last integral is zero"
          if (name && !tells && run < 0.5) continue;
          const loose = !label && !/[=≈]/.test(s) && !hasVerb(`x ${s}`) ? 0.15 : 0;
          const score = cover * (inside >= 0.5 ? 0.9 : 0.8) * (near ? 1 : 0.72) + (fits >= 0.6 ? 0.13 * fits : formula ? 0.1 : ask.want.what && inside >= 0.5 ? (label ? -0.16 : -0.1) : 0) + suits(ask.want, s) - loose - (ask.want.what && LINKS.test(s) ? 0.06 : 0) - Math.min(0.12, Math.max(0, wordsOf(s).length - 40) / 200) - (/\?$/.test(s) ? 0.4 : 0) + (run - 0.5) * 0.08;
          const worth = work && (label || numbers(s) > 1) ? 0.72 : 1;
          // a line that never names its subject needs the heading above it
          out.push({ kind: 'line', text: s === parts.at(-1) ? withFormula(s, g.lines, k) : s, ...(inside < cover - 0.05 || label || g.head ? { title: noEnd(title) } : {}), score: score * worth, tells, ...base });
        }
      }
      // the whole part: when its heading, or the line that opens it, is what was asked for
      const lead = g.lead ? setOf(g.lead) : null;
      // "The Three Branches" with the word "government" in its points
      const under = (ask.want.list || ask.want.how) && ask.words.some((x) => !x.soft && found(heading, x) === 1) ? setOf(...g.lines) : null;
      const byHead = Math.max(covers(ask, heading), lead ? covers(ask, lead, [heading]) : 0, under ? covers(ask, heading, [under]) * 0.95 : 0);
      if (byHead < 0.5 || !(enough(ask, heading) || (lead && enough(ask, lead, [heading])) || (under && enough(ask, heading, [under])))) continue;
      const list = g.lines.filter((l) => !rowOf(l) && (!isInstruction(l) || (ask.want.how && !work && g.lines.length > 2)));
      const near = Math.max(exact(ask, title), lead ? 0.7 : 0);
      const same = rows.length > 1 && rows.every((r) => headsOf(r) === headsOf(rows[0])) && !g.head;
      if (!list.length && !same) continue;
      const text = whole(g.lead, list);
      if (!same && (text.match(/\p{L}{3,}/gu) ?? []).length < 3 && !(/[=≈]/.test(text) && new Set(text.match(/\p{L}/gu)).size > 1)) continue;
      const many = list.length > 1 || same;
      const score = byHead * (0.62 + 0.28 * near) + (ask.want.list && many ? 0.14 : 0) + (ask.want.how && many ? 0.06 : 0) + (ask.want.formula && /[=≈]/.test(text) ? 0.2 : 0) - (ask.want.role || ask.want.who || ask.want.when ? 0.1 : 0);
      out.push({ kind: 'group', ...(title ? { title: noEnd(title) } : {}), text, ...(same ? { table: tableOf(rows.slice(0, 12)) } : {}), score: score * (work && numbers(text) > 3 ? 0.8 : 1), tells: near >= 0.5, ...base });
    }
  }
  return out;
}
/** the first lines of a part, as much as can be read at a glance */
function whole(lead: string, list: string[]): string {
  const out: string[] = lead ? [lead] : [];
  let n = lead.length;
  const points = list.length > 1 && list.every((l) => wordsOf(l).length <= 30) && !list.some(printedLine);
  for (const l of points ? list.map((x) => (list.length > 2 || lead ? `• ${x}` : x)) : list.flatMap((l) => sentencesOf(l))) {
    if (out.length && (n + l.length > (points ? 900 : 420) || out.length >= (points ? 13 : 5))) { if (points) out.push('…'); break; }
    out.push(l);
    n += l.length;
  }
  // a formula stands on a line of its own, like in the book
  return out.reduce((t, l, i) => t + (!i ? '' : points || lead || printedLine(l) || printedLine(out[i - 1]) ? '\n' : ' ') + l, '');
}
/** the cell that was asked for, or the whole row */
function fromRow(ask: Ask, row: Row, line: string, above: Set<string>[]): Omit<Cand, keyof Base> | null {
  const own = setOf(line);
  if (!enough(ask, own, above)) return null;
  const cover = covers(ask, own, above);
  const name = setOf(row.name);
  const fits = covers(ask, name) * exact(ask, row.name);
  const cells = row.cells.map((c) => { const t = setOf(c.h); return { c, n: ask.words.reduce((s, x) => s + found(t, x) * x.weight, 0) }; }).sort((a, b) => b.n - a.n);
  const named = ask.words.some((x) => found(name, x));
  const one = cells.length > 1 && cells[0].n > cells[1].n && named;
  const score = cover * 0.9 + (one ? 0.1 : fits >= 0.3 ? 0.15 * fits : ask.want.what ? -0.1 : 0) + suits(ask.want, line) * 0.5;
  return { kind: 'row', ...(one ? { title: `${row.name} — ${cells[0].c.h}`, text: cells[0].c.v } : { title: row.name, text: row.cells.map((c) => (c.h ? `${c.h}: ${c.v}` : c.v)).join('\n') }), score: score * (together(ask, line, above[0]) ? 1 : 0.85), tells: named, row };
}

interface QA { question: string; answer: string; /** a statement that is judged: is it true? */ truth?: boolean; more: string[] }
function fromAsked(ask: Ask, x: QA, base: Base): Cand[] {
  const q = setOf(x.question);
  // what stands under the answer: pairs of a matching set, or why it is right
  const facts = [...(x.truth ? [x.question] : []), ...x.more].filter((s) => says(s) && !/\d.*[=≈].*\d/.test(s)).flatMap((s): Cand[] => { const own = setOf(s); return covers(ask, own) >= 0.3 && enough(ask, own, [q]) ? [{ kind: 'line', text: s, score: covers(ask, own, [q]) * 0.88 + suits(ask.want, s), tells: true, ...base }] : []; });
  const all_ = setOf(x.question, x.answer);
  if (!x.answer || !enough(ask, all_)) return facts;
  const mine = [...q].filter((w) => !SOFT.has(w));
  const near = mine.length ? mine.filter((w) => ask.words.some((a) => a.w === w || a.alt.includes(w))).length / mine.length : 0;
  return [{ kind: 'asked', title: shorten(x.question.replace(/\s*\n\s*/g, ' '), 200), text: [x.answer, ...x.more.filter((l) => l.length < 400).slice(0, 5)].join('\n'), score: covers(ask, all_) * (0.6 + 0.4 * near), tells: near >= 0.6, ...base }, ...facts];
}

function fromCards(ask: Ask, at: Scope): Cand[] {
  const plain = (s: string) => noEnd(s).trim().toLowerCase();
  return listCards(at.subjectId ? { subjectId: at.subjectId } : {}).flatMap((c: CardRow): Cand[] => {
    // formulas that can be calculated with come from the topics, with what their letters mean
    if ((c.kind === 'formula' && !hasSign(c.back)) || c.subject_id === at.not) return [];
    const base = (): Base => ({ topicId: c.topic_id, order: (c.document_id ?? 0) * 1e5 + (c.page ?? 0), citation: cite(c.document_id, c.page) });
    // a sentence with a gap is only that sentence again
    if (/_{3,}/.test(c.front)) {
      const text = c.front.replace(/_{3,}/, () => c.back), own = setOf(text);
      return ask.total && enough(ask, own) && says(text) && (!isName(ask) || beside(ask, text) >= 0.5) ? [{ kind: 'line', text, score: covers(ask, own) * 0.74, tells: false, ...base() }] : [];
    }
    const printed = c.kind === 'formula';
    const part = { kind: printed ? 'formula' as const : 'term' as const, title: c.front, text: c.back, tells: true };
    // "What is Na?", "What is WHO?": short names that the word search leaves out
    if (ask.core && (plain(c.front) === ask.core || (ask.core.length <= 6 && (plain(c.back) === ask.core || c.front.toLowerCase().includes(`(${ask.core})`))))) return [{ ...part, score: 1.2, ...base() }];
    if (!ask.total) return [];
    const front = setOf(c.front), back = setOf(c.back), both = new Set([...front, ...back]);
    if (!enough(ask, both)) return [];
    if (/\?\s*$/.test(c.front)) return fromAsked(ask, { question: c.front, answer: c.back, more: [] }, base());
    const f = covers(ask, front), all_ = covers(ask, front, [back]);
    const ex = exact(ask, c.front);
    // by its name, or the other way round: "Which organelle makes proteins?" → Ribosomes
    const score = Math.max(enough(ask, front) ? f * (0.66 + 0.34 * ex) + (ask.want.what && ex > 0.99 ? 0.12 : 0) : 0, all_ * (0.66 + 0.12 * ex) * (together(ask, `${c.front} ${c.back}`) ? 1 : 0.8)) + suits(ask.want, `${c.front} ${c.back}`) * 0.6 + (printed ? (ask.want.formula ? 0.25 : ask.want.what && ex > 0.7 ? 0.08 : -0.12) : 0);
    return score < 0.4 ? [] : [{ ...part, score, ...base() }];
  });
}

/** "What is Na?": the row of a table with exactly that in one of its cells */
function bySign(sign: string, at: Scope): Cand[] {
  return chunksForSubject(at.subjectId).filter((c) => c.subject_id !== at.not && c.text.includes(sign)).flatMap((c) => c.text.split('\n').flatMap((line): Cand[] => {
    const row = rowOf(line);
    if (!row || !(row.name === sign || row.cells.some((x) => x.v === sign))) return [];
    return [{ kind: 'row', title: row.name, text: row.cells.map((x) => (x.h ? `${x.h}: ${x.v}` : x.v)).join('\n'), score: 1.1, tells: true, row, topicId: c.topic_id, order: c.document_id * 1e5 + c.ord, citation: citeOf({ chunk: c, score: 1 }) }];
  }));
}

/** quiz questions answered by a key in another file, and the student's own questions */
function fromQuestions(ask: Ask, at: Scope): Cand[] {
  if (!ask.total) return [];
  const rows = all(`SELECT * FROM questions WHERE hidden = 0 AND (gen_key LIKE 'k:%' OR origin = 'user') ${at.subjectId ? 'AND subject_id = ?' : ''}`, at.subjectId ? [at.subjectId] : []).map((r) => { const q = mapQuestion(r); return { ...q, ...each({ prompt: q.prompt, data: q.data, solution: q.solution, explanation: q.explanation }, (s) => bag.pack(s)) } as Question; });
  return rows.flatMap((q: Question): Cand[] => {
    if (q.subject_id === at.not || !enough(ask, setOf(q.prompt, JSON.stringify(q.data)))) return [];
    const tf = q.type === 'true_false' || q.type === 'modified_true_false';
    const why = [...q.solution, ...(q.explanation && q.type !== 'matching' ? [q.explanation] : [])].flatMap((x) => x.split('\n')).filter((x) => x.trim() && !/^(?:The answer key|Ang sabi)/.test(x));
    return fromAsked(ask, { question: q.prompt, answer: tf ? '' : expectedText(q), truth: tf ? !!(q.data as { answer: boolean }).answer : undefined, more: why }, { topicId: q.topic_id, order: (q.source_document_id ?? 0) * 1e5 + 9e4, citation: cite(q.source_document_id, q.source_page) });
  });
}

function fromFormulas(ask: Ask, at: Scope): Cand[] {
  if (!ask.total) return [];
  return topicsIn(at).flatMap((t) => (t.extras.formulas ?? []).flatMap((f): Cand[] => {
    const side = f.vars.find((v) => f.text.trim().startsWith(v.id))?.name ?? '';
    const own = setOf(f.name, side, ...(f.words ? f.vars : []).map((v) => v.name ?? v.id));
    const above = [setOf(t.name)];
    if (!enough(ask, own, above) || !ask.words.some((x) => found(own, x))) return [];
    const where = f.vars.filter((v) => v.name && v.name !== v.id).map((v) => `${v.id}: ${v.name}${v.unit ? ` (${v.unit})` : ''}`);
    return [{ kind: 'formula', title: upFirst(f.name || side || t.name), text: [f.text, ...where].join('\n'), score: covers(ask, own, above) * (0.68 + 0.2 * exact(ask, f.name || side)) + (ask.want.formula ? 0.25 : 0), tells: true, topicId: t.id, order: (t.source_document_id ?? 0) * 1e5, citation: cite(t.source_document_id, null) }];
  }));
}
const topicsIn = (at: Scope): Topic[] => (at.subjectId ? listTopics(at.subjectId) : listAllTopics()).filter((t) => t.subject_id !== at.not);

function candidates(ask: Ask, question: string, at: Scope): { list: Cand[]; hits: SearchHit[] } {
  const hits = searchSubject(at.subjectId, question, 40).filter((h) => h.chunk.subject_id !== at.not);
  const list = [...fromCards(ask, at), ...(ask.sign && !ask.total ? bySign(ask.sign, at) : []), ...fromPassages(ask, hits), ...fromQuestions(ask, at), ...fromFormulas(ask, at)].filter((c) => c.score >= ENOUGH).sort((a, b) => b.score - a.score || a.order - b.order);
  return { list, hits };
}

// ---------- the answer ----------
/** questions that a single line can answer, whatever it is about */
const DIRECT = ['who', 'when', 'where', 'why', 'many', 'role', 'formula', 'example'] as const;
/** below this the question is not answered */
const ENOUGH = 0.56;

const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const same = (a: string, b: string) => {
  const [p, q] = [flat(a), flat(b)];
  if (!p || !q) return p === q;
  if (p.includes(q) || q.includes(p)) return true;
  const [x, y] = [tokenize(a), tokenize(b)];
  const [few, many] = x.length < y.length ? [x, new Set(y)] : [y, new Set(x)];
  return few.length > 4 && few.filter((w) => many.has(w)).length >= few.length * 0.85;
};

/** the things that are compared: "alpha and beta decay" → alpha decay, beta decay */
function sidesOf(question: string): string[] {
  const t = question.replace(/[?.!]+\s*$/, '').trim();
  const m = t.match(/\bbetween\s+(.+)$/i) ?? t.match(/\b(?:compare|contrast|distinguish|ihambing)(?:\s+(?:and|or)\s+(?:compare|contrast))?\s+(.+)$/i) ?? t.match(/\b(?:pagkakaiba|kaibahan) ng\s+(.+)$/i) ?? t.match(/^how (?:do|does|is|are)\s+(.+?)(?:\s+differ(?:ent)?\b.*)?$/i) ?? t.match(/^(?:differences? of\s+)?(.+)$/i);
  const list = (m?.[1] ?? '').replace(/\bdifferent from\b|\bdiffers? from\b/gi, ' and ').split(/\s*,\s*(?:and\s+|or\s+)?|\s+(?:and|or|vs\.?|versus|with|from|to|at)\s+(?:the\s+|an?\s+|ng\s+|ang\s+)?/i).map((x) => x.replace(/^(?:the|an?|ang|ng)\s+/i, '').trim()).filter((x) => tokenize(x).length);
  if (list.length < 2 || list.length > 4) return [];
  // the word they share stands only once
  const last = wordsOf(list.at(-1)!);
  const noun = last.length > 1 && !list.slice(0, -1).some((x) => tokenize(x).includes(tokenize(last.at(-1)!)[0])) && wordsOf(list[0]).length < last.length ? last.at(-1)! : '';
  return list.map((x, i) => (noun && i < list.length - 1 ? `${x} ${noun}` : x));
}
/** a table that sets the things side by side: in its columns or in its rows */
function comparing(sides: string[], list: Cand[]): Cand | null {
  const sets = sides.map((s) => new Set(tokenize(s)));
  const own = sets.map((s, i) => [...s].filter((w) => !sets.some((o, k) => k !== i && o.has(w))));
  const which = (text: string) => { const t = setOf(text); const hit = own.flatMap((o, i) => (o.length && o.some((w) => t.has(w)) ? [i] : [])); return hit.length === 1 ? hit[0] : -1; };
  const tables = new Map<string, Cand[]>();
  for (const c of list) if (c.row && c.row.cells.length > 1) { const k = `${c.citation?.documentId}|${c.citation?.page}|${headsOf(c.row)}`; tables.set(k, [...(tables.get(k) ?? []), c]); }
  for (const rows of tables.values()) {
    const at = (r: Cand[]): Cand => ({ ...r[0], title: undefined, text: '', table: tableOf(r.sort((a, b) => a.order - b.order).map((x) => x.row!)) });
    if (new Set(rows[0].row!.cells.map((c) => which(c.h)).filter((x) => x >= 0)).size > 1) return at(rows.slice(0, 12));
    const mine = rows.filter((r) => which(r.row!.name) >= 0);
    if (new Set(mine.map((r) => which(r.row!.name))).size > 1) return at(mine.slice(0, 8));
  }
  return null;
}
/** all rows of the tables that name one of the things, also those that alone would not answer the question */
function rowsFor(question: string, at: Scope): Cand[] {
  const out: Cand[] = [];
  for (const h of searchSubject(at.subjectId, question, 40)) {
    if (h.chunk.subject_id === at.not || quizItems(h.chunk.text)) continue;
    for (const line of h.chunk.text.split('\n')) { const row = rowOf(line); if (row) out.push({ kind: 'row', text: '', score: 1, tells: true, row, citation: citeOf(h), topicId: h.chunk.topic_id, order: h.chunk.document_id * 1e5 + h.chunk.ord + out.length / 1e4 }); }
  }
  return out;
}

export function answerQuestion(question: string, mode: AnswerMode, subjectId: number | null): Answer {
  bag = new CutBag();
  const a = findAnswer(question, mode, subjectId);
  return { ...a, parts: bag.unpackAll(a.parts) };
}
function findAnswer(question: string, mode: AnswerMode, subjectId: number | null): Answer {
  const here = answerIn(question, mode, { subjectId });
  if (here.parts.length) return here;
  if (subjectId) {
    const other = answerIn(question, mode, { subjectId: null, not: subjectId, strict: true });
    const from = other.topics[0] && getSubject(other.topics[0].subject_id);
    if (other.parts.length && from && !other.mention) return { ...other, elsewhere: from.name };
  }
  const tip = instead(question, subjectId);
  if (tip) { const other = findAnswer(tip, mode, subjectId); if (other.parts.length) return { ...other, instead: tip }; }
  return { ...here, topics: placesFor(read(question, subjectId), { subjectId }) };
}

function answerIn(question: string, mode: AnswerMode, at: Scope): Answer {
  const ask = read(question, at.subjectId, at.strict);
  const { list, hits } = candidates(ask, question, at);
  const parts: Cand[] = [];
  const put = (c: Cand) => { if (!parts.some((x) => (x.kind === 'term' && c.kind === 'term' && x.title && c.title ? flat(x.title) === flat(c.title) : c.table ? !!x.table : same(x.text, c.text)))) parts.push(c); };
  const extra: AnswerPart[] = [];
  const top = list[0]?.score ?? 0;
  switch (mode) {
    case 'quick':
    case 'guided': {
      const sides = ask.want.compare ? sidesOf(question) : [];
      if (sides.length) {
        // each of them on its own, a table that sets them side by side, and a sentence about both
        const own = sides.flatMap((s) => candidates(read(`What is ${s}?`, at.subjectId), s, at).list.filter((c) => c.tells && c.kind !== 'formula').slice(0, 1));
        const table = comparing(sides, rowsFor(question, at));
        if (!table || own.filter((c) => c.kind !== 'row').length === sides.length) own.forEach(put);
        if (table) put(table);
        const both = list.find((c) => c.kind === 'line' && sides.every((s) => { const t = setOf(c.text); return tokenize(s).some((w) => t.has(w) && !sides.some((o) => o !== s && tokenize(o).includes(w))); }));
        if (both) put(both);
        if (parts.length) break;
      }
      for (const c of list) {
        if (parts.length >= (mode === 'quick' ? 2 : 6) || c.score < top * (mode === 'quick' ? 0.82 : 0.65)) break;
        // one clear answer is enough; a very short one may get a full sentence next to it
        const first = parts[0];
        if (mode === 'quick' && first && ((first.tells && !c.tells) || ((first.kind === 'term' || first.kind === 'row' || first.kind === 'group') && (first.text.length > 70 || c.kind !== 'line' || !hasVerb(c.text) || /^[^:]{2,60}:/.test(c.text))) || (ask.want.formula && !mathIn(c.text)))) continue;
        put(c);
      }
      // in the order of the file, so one thing leads to the next; what it is comes first
      if (mode === 'guided') parts.sort((a, b) => Number(b.kind === 'term') - Number(a.kind === 'term') || a.order - b.order);
      break;
    }
    case 'source':
      extra.push(...hits.filter((h) => enough(ask, setOf(h.chunk.text, h.chunk.section))).slice(0, 5).map((h) => ({ ...(h.chunk.section ? { title: h.chunk.section } : {}), text: h.chunk.text.trim(), citation: citeOf(h) })));
      break;
    case 'simple':
      for (const c of list.filter((x) => x.score >= top * 0.8 && x.text.length <= 260 && !x.table && (x.tells || !list[0].tells)).sort((a, b) => a.text.length / a.score ** 3 - b.text.length / b.score ** 3)) { if (parts.length >= 2) break; put(c); }
      if (!parts.length && list[0]) put({ ...list[0], text: shorten(list[0].text, 260) });
      break;
    case 'example': {
      for (const c of list.filter((x) => (x.kind === 'line' || x.kind === 'row' || x.kind === 'group') && SHOWS.test(`${x.title ?? ''} ${x.text}`))) { if (parts.length >= 3) break; put(c); }
      extra.push(...hits.filter((h) => !quizItems(h.chunk.text) && /\b(?:examples?|solution|halimbawa|solusyon)\b/i.test(`${h.chunk.section ?? ''} ${h.chunk.text}`) && enough(ask, setOf(h.chunk.text, h.chunk.section)) && !parts.some((p) => h.chunk.text.includes(p.text))).slice(0, 2).map((h) => ({ ...(h.chunk.section ? { title: h.chunk.section } : {}), text: h.chunk.text.trim(), citation: citeOf(h) })));
      const q = list.length || extra.length ? newProblem(ask, at, hits) : null;
      if (q) extra.push(q);
      break;
    }
  }
  const ids = [...new Set([...parts.map((p) => p.topicId), ...(extra.length ? hits.slice(0, 3).map((h) => h.chunk.topic_id) : [])].filter((x) => x !== null))];
  const shown = [...parts.map(({ text, title, citation, table }): AnswerPart => ({ text, ...(title ? { title } : {}), ...(citation ? { citation } : {}), ...(table ? { table } : {}) })), ...extra];
  return { mode, parts: shown, topics: ids.flatMap((id) => getTopic(id) ?? []).slice(0, 2), ...(ask.want.what && !DIRECT.some((k) => ask.want[k]) && parts.length && !extra.length && !parts.some((p) => p.tells) ? { mention: true } : {}) };
}

// ---------- nothing found ----------
/** topics and parts of lessons with that name: slides often have the explanation in a picture */
function placesFor(ask: Ask, at: Scope): Topic[] {
  if (!ask.total) return [];
  const fits = (name: string) => enough(ask, setOf(name)) && exact(ask, name) >= 0.5;
  const list = topicsIn(at);
  const byName = list.filter((t) => fits(t.name));
  if (byName.length) return byName.slice(0, 3);
  const rows = all<{ topic_id: number; sections: string }>(`SELECT l.topic_id, l.sections FROM lessons l JOIN topics t ON t.id = l.topic_id ${at.subjectId ? 'WHERE t.subject_id = ?' : ''}`, at.subjectId ? [at.subjectId] : []);
  return rows.filter((r) => parseJson<LessonSection[]>(r.sections, []).some((s) => fits(s.title) || s.items.some((it) => (it.title && fits(it.title)) || (it.text.length < 60 && fits(it.text))))).flatMap((r) => list.find((t) => t.id === r.topic_id) ?? []).slice(0, 3);
}

/** how many letters have to change, up to `most` */
function apart(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let before: number[] = [], prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], before[j - 2] + 1);
    }
    if (Math.min(...cur) > most) return most + 1;
    before = prev; prev = cur;
  }
  return prev[b.length];
}
/** the same question with a word of the files instead of one that is in none of them: "mitocondria" → "mitochondria" */
function instead(question: string, subjectId: number | null): string | null {
  const every = wordCounts(null).df;
  const { df } = subjectId ? wordCounts(subjectId) : { df: every };
  let out = question, changed = false;
  for (const w of new Set(tokenize(question))) {
    if (w.length < 5 || /\d/.test(w) || NO_SPACES.test(w) || SOFT.has(w) || every.get(w) || isVerb(w)) continue;
    const most = w.length < 8 ? 1 : 2;
    let best: { x: string; d: number; n: number } | null = null;
    for (const from of [df, every]) {
      for (const [x, n] of from) { const d = x[0] === w[0] && x.length > 3 && !isVerb(x) ? apart(w, x, most) : 99; if (d <= most && (!best || d < best.d || (d === best.d && n > best.n))) best = { x, d, n }; }
      if (best) break;
    }
    if (!best) continue;
    // the word as it is written in the file
    const hit = searchSubject(subjectId && df.has(best.x) ? subjectId : null, best.x, 1)[0];
    const real = hit?.chunk.text.match(/[\p{L}\p{M}]+/gu)?.find((x) => tokenize(x)[0] === best!.x) ?? best.x;
    const old = question.match(/[\p{L}\p{M}]+/gu)?.find((x) => tokenize(x)[0] === w);
    if (old) { out = out.replace(old, () => real.toLowerCase()); changed = true; }
  }
  return changed ? out : null;
}

/** a problem with new numbers for the topic that is asked about */
function newProblem(ask: Ask, at: Scope, hits: SearchHit[]): AnswerPart | null {
  const from = new Set(hits.slice(0, 3).map((h) => h.chunk.topic_id));
  const best = topicsIn(at).map((t) => { const own = setOf(t.name, ...t.keywords); return { t, n: ask.words.filter((x) => !x.soft && own.has(x.w)).length + (from.has(t.id) ? 1.5 : 0) }; })
    .filter((x) => x.n > 0 && (x.t.generator || x.t.extras.formulas?.length)).sort((a, b) => b.n - a.n)[0];
  const q = best && anyProblem(problemMakers([best.t]), 'medium');
  return q ? { title: `Try this one (${best.t.name})`, text: q.prompt, steps: q.solution, supplementary: true } : null;
}

/** things to ask about, taken from the files */
export function askable(subjectId: number | null, n = 5): string[] {
  const list = listCards(subjectId ? { subjectId } : {}).filter((c) => c.kind === 'term' && c.front.length <= 34 && !/[?:]/.test(c.front));
  const out: string[] = [];
  for (let i = 0; i < 60 && out.length < Math.min(n, list.length); i++) { const t = list[Math.floor(Math.random() * list.length)].front; if (!out.includes(t)) out.push(t); }
  return out;
}
