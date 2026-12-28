// How exams are typed: "_____1.", "8–10.", "Test II. IDENTIFICATION. Write the correct …", "Answers: 1. B  2. C".
// The file readers use this to keep such lines apart, the reviewer to read them as questions and answers.
import { calmCaps } from './textKit';

/** what a part of an exam asks for */
export type Ask = 'choice' | 'truefalse' | 'name' | 'list' | 'match' | 'blank' | 'essay' | 'solve';

const TYPES: [Ask, string][] = [
  ['choice', 'multiple[ -]?choices?(?: questions?| items?| type| test)?|mcqs?|pagpipilian|maramihang pagpili(?:an)?|pagpili ng (?:tamang )?sagot'],
  ['truefalse', '(?:modified |simple )?true(?: or | ?\\/ ?| and |-or-)false(?: questions?| items?| type| test)?|t ?\\/ ?f|(?:binagong )?tama (?:o|at|or) mali|tama ?\\/ ?mali|wasto o (?:di|hindi)[ -]wasto'],
  ['name', 'identification(?: type| test| questions?| items?)?|identipikasyon|pagkilala|pagtukoy|pagkakakilanlan'],
  ['list', 'enumeration(?: type| test| items?)?|enumerasyon|pag-?iisa-?isa|paglilista'],
  ['match', 'matching(?: type| test| items?)?|pagtutugma|pagtatapat(?:-?tapat)?|pagtatambal'],
  ['blank', 'fill[ -]?(?:in|up)[ -]?(?:the[ -]?)?(?:blanks?|gaps?|missing words?)|(?:sentence )?completion(?: type| test)?|cloze(?: test)?|punan ang (?:mga )?(?:patlang|puwang)|pagpupuno ng (?:mga )?patlang'],
  ['essay', 'essays?(?: questions?| type| test| part)?|short[ -]answers?(?: questions?)?|open[ -]ended(?: questions?)?|sanaysay|discussion questions?|reflection questions?'],
  ['solve', 'problem[ -]solving(?: part| test)?|word problems?|computations?|paglutas ng (?:mga )?suliranin'],
];
const TYPE_LINES = TYPES.map(([ask, names]) => ({ ask, re: new RegExp(`^(${names})\\s*(?:\\?\\s*$|$|[.:;,–—-]+\\s*|(?=[([]))`, 'i') }));

/** "Directions: …", "Choose the letter …", "Isulat ang …" */
const DIRECTION = new RegExp('^(?:(?:general |specific )?(?:directions?|instructions?)|panuto)\\b|^(?:please |kindly )?(?:choose|select|encircle|circle|box|underline|shade|blacken|tick|check|write|identify|match|fill|answer|give|supply|'
  + 'determine|solve|compute|calculate|show|enumerate|list|name|read|analy[sz]e|explain|discuss|complete|indicate|tell|state|arrange|label|classify|translate|provide|refer|define|describe|find|'
  + 'piliin|isulat|tukuyin|ibigay|punan|bilugan|itapat|pagtapatin|hanapin|basahin|sagutin|sagutan|ipaliwanag|lutasin|kilalanin|itala|ayusin|buuin|suriin|salungguhitan)\\b', 'i');
export const isDirection = (t: string) => DIRECTION.test(t);

/** the kind of questions that belongs to a set of directions */
export function askFrom(d: string): Ask | undefined {
  if (/\bmatch\b|\bitapat\b|\bpagtapatin\b|\b(?:column|hanay) a\b/i.test(d)) return 'match';
  if (/\btrue\b.{0,90}\bfalse\b|\bfalse\b.{0,90}\btrue\b|\btama\b.{0,90}\bmali\b/i.test(d) || /\bT\b.{0,70}\bF\b/.test(d)) return 'truefalse';
  if (/\bletters?\b.{0,40}\b(?:answers?|choices?|correct|best|options?)\b|\b(?:best|correct|right) (?:answer|choice|option|letter)s?\b.{0,40}\b(?:from|among|choices|letter|below)\b|\bencircle\b|\btitik\b|^(?:directions?:\s*)?(?:choose|select) the (?:best|correct|right) answer/i.test(d)) return 'choice';
  if (/\bfill\b.{0,30}\b(?:blanks?|gaps?|missing)\b|\bpunan\b/i.test(d)) return 'blank';
  if (/\benumerate\b|\blist (?:down )?(?:the|what)\b|\bisa-isahin\b/i.test(d)) return 'list';
  if (/\bidentify\b|\b(?:terms?|words?|persons?|concepts?)\b.{0,20}\b(?:described|defined|referred)\b|\btukuyin\b|\bkilalanin\b/i.test(d)) return 'name';
  if (/\bsolve\b|\bcompute\b|\bcalculate\b|\bshow your (?:complete )?solutions?\b|\blutasin\b/i.test(d)) return 'solve';
  if (/\bexplain\b|\bessay\b|\bdiscuss\b|\bin \d+[-– ]?(?:to )?\d* sentences\b|\bipaliwanag\b/i.test(d)) return 'essay';
  return undefined;
}

// ---------- numbers ----------
/** the line to write an answer on, before the number: "_____1. …" → "1. …" */
export const noBlank = (t: string) => t.replace(/^(?:_{2,}|\[\s*\]|\(\s*\))\s*(?=\(?\d{1,3}(?:\s?[-–—]\s?\d{1,3})?\s?[.)])/, '');

export interface Entry { n: number; to?: number; text: string }
/** "1. B  2. C  3. A", "1-b, 2-a", "1–3. x, y, z  4–5. p, q": numbered answers on one line (none when it is not such a line) */
export function inlineEntries(line: string): Entry[] {
  const text = noBlank(line.trim());
  const marks: { n: number; to?: number; style: string; at: number; end: number }[] = [];
  for (const m of text.matchAll(/(^|[\s,;|•·])\(?(\d{1,3})(?:\s?[-–]\s?(\d{1,3})(?=\s?[.):]))?\s?([.):=]|[-–](?=\s?\p{L}))(?=\s|\p{L}|[("“'√−–-])\)?\s*/gu)) {
    const n = Number(m[2]), to = m[3] ? Number(m[3]) : undefined, style = m[4] === '–' ? '-' : m[4];
    const last = marks.at(-1);
    if (!last ? m.index !== 0 : style !== marks[0].style || n !== (last.to ?? last.n) + 1 || !text.slice(last.end, m.index).trim()) { if (!last) return []; continue; }
    if (to !== undefined && (to <= n || to - n > 30)) continue;
    marks.push({ n, to, style, at: m.index, end: m.index + m[0].length });
  }
  if (marks.length < 2) return [];
  const out = marks.map((k, i) => ({ n: k.n, ...(k.to ? { to: k.to } : {}), text: text.slice(k.end, marks[i + 1]?.at ?? text.length).replace(/[\s,;|•·]+$/, '').trim() }));
  return out.every((e) => e.text) ? out : [];
}

// ---------- parts ----------
export interface ExamPart {
  /** "Part II"; empty when the part only has a type */
  name: string;
  ask?: Ask;
  /** the type as it is typed: "True or False" */
  type: string;
  /** what to do, without the type */
  lead: string;
  /** marked with a letter only ("B. Matching type"): could also be a choice */
  letter: boolean;
  /** the answers of a key that stand on the same line */
  entries: Entry[];
}
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];
const WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const partName = (k: string) => `Part ${/^\d+$/.test(k) ? ROMAN[Number(k)] ?? k : WORDS.includes(k.toLowerCase()) ? ROMAN[WORDS.indexOf(k.toLowerCase())] : k.toUpperCase()}`;
const WORD_MARK = /^(?:test|part|section|set|bahagi|pangkat|pagsusulit|pagsubok)\s*(?:no\.?\s*|#\s*)?([IVX]{1,5}|\d{1,2}|[A-H]|one|two|three|four|five|six|seven|eight)(?![\p{L}\p{N}])\s*[.):–—-]*\s*/iu;
const BARE_MARK = /^(?:([IVX]{1,5})|([A-H]))\s*[.):–—-]+\s*/;

/** "Test II. IDENTIFICATION. Write …", "III. True or False", "Part I. Choose the letter …", "Multiple Choice:" */
export function partOf(line: string): ExamPart | null {
  const t = line.trim();
  if (t.length < 2 || t.length > 420) return null;
  const word = t.match(WORD_MARK), bare = word ? null : t.match(BARE_MARK);
  const name = word ? partName(word[1]) : bare ? partName(bare[1] ?? bare[2]) : '';
  const letter = !!bare?.[2];
  const rest = t.slice((word ?? bare)?.[0].length ?? 0).trim();
  const kind = TYPE_LINES.map((x) => ({ ask: x.ask, m: rest.match(x.re) })).find((x) => x.m);
  if (kind) {
    const lead = rest.slice(kind.m![0].length).trim();
    const entries = inlineEntries(lead);
    // without a number in front, only directions, points or answers may follow: "Identification: the act of …" is a definition
    if (name || !lead || isDirection(lead) || /^[([]/.test(lead) || entries.length) return { name, ask: kind.ask, type: calmCaps(kind.m![1]), lead: entries.length ? '' : lead, letter, entries };
    return null;
  }
  if (!name) return null;
  const entries = inlineEntries(rest);
  if (entries.length && !letter) return { name, type: '', lead: '', letter, entries };
  if (isDirection(rest)) return { name, ask: askFrom(rest), type: '', lead: rest, letter, entries: [] };
  return !rest && !letter ? { name, type: '', lead: '', letter, entries: [] } : null;
}

const KEY = new RegExp('^(?:the )?(?:(?:practice|exercises?|quiz|activity|suggested|correct|sample|test|exam|final|complete|full|official)\\s+){0,2}'
  + '(answers?(?:\\s*keys?)?(?:\\s+and\\s+(?:solutions?|explanations?|rationales?))?|keys?\\s+(?:to|for)\\s+(?:the\\s+)?(?:corrections?|answers?|quiz(?:zes)?|exams?|tests?|exercises?)|key|'
  + 'mga\\s+(?:tamang\\s+|wastong\\s+)?(?:sagot|kasagutan)|(?:tamang\\s+)?sagot|susi\\s+(?:sa|ng)\\s+(?:pagwawasto|mga\\s+sagot))'
  + '(?:\\s+(?:to|for|of|sa|ng|in)\\s+[^.:]{2,60}?)?\\s*(?:$|[:.–—-]+\\s*)', 'i');
/** "Answer key", "Key to correction", "Answers: 1. B  2. C" */
export function keyLine(line: string): { entries: Entry[] } | null {
  const t = line.trim();
  const m = t.length < 2400 ? t.match(KEY) : null;
  if (!m) return null;
  const rest = t.slice(m[0].length).trim();
  const entries = inlineEntries(rest);
  if (entries.length) return { entries };
  // "Answer: Paris" and a lone "Answer:" belong to the question above
  return !rest && !/^(?:answer|sagot|tamang sagot|key)$/i.test(m[1]) ? { entries: [] } : null;
}

/** "Answer: …", "Solution: …", "Directions: …": always a line of its own */
export const LABEL_LINE = /^(?:(?:correct |right )?answers?|ans|solutions?|explanations?|rationale|directions?|instructions?|panuto|(?:tamang )?sagot|paliwanag)\s*[:=]/i;
/** a line that starts something new in an exam and is never the rest of the line before */
export const startsExamLine = (t: string) => LABEL_LINE.test(t) || !!partOf(t) || !!keyLine(t);

// ---------- choices ----------
/** "*b. Egyptians", "✓ B) Egyptians": the mark for the right answer moves to the end, where it is looked for */
export const starred = (t: string) => t.replace(/^(?:\*{1,2}|[✓✔☑])\s*(\(?[a-hA-H][.)]\s*\S.*)$/s, '$1 ✓');
const TIGHT = /^\(?([a-hA-H])[.)](?=[\p{L}\p{N}(])(?!g\.|e\.|k\.a|m\.)/u;
/** "a.Nucleus" between "b.Ribosome" and "c.…": a choice typed without a space. Gives the length of its mark. */
export function tightChoice(t: string, near: (string | undefined)[]): number {
  const m = TIGHT.exec(t);
  if (!m) return 0;
  const k = m[1].charCodeAt(0);
  return near.some((x) => { const o = x && /^\(?([a-hA-H])[.)]\s*\S/.exec(x); return !!o && Math.abs(o[1].charCodeAt(0) - k) === 1; }) ? m[0].length : 0;
}
