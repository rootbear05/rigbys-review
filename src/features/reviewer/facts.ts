// Finds what can be learned from a part of a file: terms and their meanings, lists, tables, dates, formulas,
// worked examples and plain statements. Only things the file really says are kept, each with its page.
import { bare, endMark, hasVerb, isCompound, isInstruction, isSentence, isVerb, keyOf, noEnd, sentencesOf, shorten, shortened, shortenedEnd, singular, standsAlone, upFirst, weakness, withoutLead, withoutRefs, wordsOf, type Lexicon } from './language';
import { headKind, isTask, mainText, nameOf, type Piece, type Sec } from './outline';
import { finder, names as named, plain } from './likeness';
import type { Concept } from './concepts';
import { GAP, hasSign, signsIn } from '@/utils/cuts';

export interface Def {
  term: string;
  meaning: string;
  aliases: string[];
  how: 'label' | 'sentence' | 'heading' | 'table' | 'card';
  /** 3 = clearly a definition, 1 = a description that fits the term */
  good: number;
  u: number;
  sec: string;
  /** the sentence as the file says it */
  said?: string;
  /** what the table column calls it ("Function") */
  about?: string;
}
/** two things that belong together: "1935 → Commonwealth Constitution", "Tagalog → Kaluluwa", "Article III → Bill of Rights" */
export interface Pair { a: string; b: string; u: number; sec: string; kind: 'year' | 'short' | 'number' | 'letters'; /** what the table calls its two columns ("Spanish", "English") */ heads?: [string, string] }
/** what a file says about one side of a thing: "Malolos Constitution" · "Context" · "adopted by the Malolos Congress…" */
export interface Aspect { thing: string; label: string; text: string; u: number; sec: string }
export interface ListFact { stem: string; items: string[]; ordered: boolean; u: number; sec: string }
export interface Stmt { text: string; keys: string[]; score: number; u: number; sec: string; /** the terms of the file it names, the most telling one first */ terms?: string[]; /** only when its part has little else to ask */ weak?: boolean }
/** a formula on a line of its own in a scanned book. name: what the text around calls it, or '' */
export interface Shown {
  sign: string; name: string; said: string; read: string; width: number; u: number; sec: string;
  /** the sentence that runs into it ("The expectation value of x is"), or '' */
  lead: string;
  /** what its letters mean ("where m is the mass of the particle"), or '' */
  where: string;
  /** the lead says less than it should: only used when its part has little else to ask */
  weak?: boolean;
}
export interface TableFact { title: string; head: string[]; rows: string[][]; u: number; sec: string }
export interface FormulaFact { name: string; text: string; u: number; sec: string; near: string }
export interface WorkFact { title: string; problem: string; steps: string[]; u: number; sec: string }
export interface AskFact { q: string; a: string[]; u: number; sec: string }
export interface Facts { defs: Def[]; pairs: Pair[]; aspects: Aspect[]; lists: ListFact[]; stmts: Stmt[]; tables: TableFact[]; formulas: FormulaFact[]; works: WorkFact[]; asks: AskFact[]; shown: Shown[] }

export const noFacts = (): Facts => ({ defs: [], pairs: [], aspects: [], lists: [], stmts: [], tables: [], formulas: [], works: [], asks: [], shown: [] });

// ---------- what can be a term ----------
const any = (s: string) => `(?:${s.trim().replace(/\s*\n\s*/g, '|')})`;
const NOT_TERM = new RegExp(`^${any(`
given|find|required|asked|solutions?|answers?|ans|notes?|nb|n\\.b|examples?|e\\.g|i\\.e|ex|steps?|figures?|figs?|tables?|hints?|tips?|remember|reminders?|important|caution|warning
sources?|references?|see|see also|directions?|instructions?|questions?|q|a|problems?|objectives?|(?:intended |student )?learning (?:outcomes?|objectives?|goals?|competenc(?:y|ies))|summary|conclusions?|introduction|overview|discussion
theorems?|lemma|corollary|proof|remarks?|cases?(?: [a-z])?|parts?|items?|dates?|time|names?|sections?|topics?|subjects?|course|pages?|chapters?|units?|modules?(?: (?:one|two|three|four|five|six|seven|eight|nine|ten))?|lessons?|weeks?|total|sum
for example|for instance|in short|in summary|in other words|that is|thus|therefore|also|first(?:ly)?|second(?:ly)?|third(?:ly)?|finally|lastly|next|then|key|left|right|above|below|the following|following
types?|kinds?|includes?|including|key (?:points?|ideas?|terms?|concepts?|takeaways?)|main (?:points?|ideas?)|others?|others include|description|details?|more|as|by|from|to|with
activit(?:y|ies)|exercises?|quiz(?:zes)?|slides?|and|or|but|if|when|where|while|because|so|let|now|yes|no|true|false|halimbawa|tandaan|paalala|sagot|panuto|tanong|una|ikalawa|ikatlo|e|x|y|try this|observe|recall|warm[- ]?up
time allotment|materials?|prepared by|email|phone|address|website|link|http|https|teacher|instructor|student|score|grade|level|prerequisites?|computer note|illustrations?|phrase|explanation
`)}(?:\\s*\\d+(?:\\.\\d+)*)?$`, 'i');
const BAD_FIRST = /^(?:this|that|these|those|it|its|they|their|he|his|she|her|we|our|you|your|i|my|there|here|one|some|many|most|much|all|both|each|every|either|neither|another|other|others|such|no|not|any|if|when|whenever|while|where|because|since|although|though|unless|until|as|in|on|at|by|for|with|without|from|to|of|about|into|through|during|before|after|between|among|under|over|and|or|but|so|then|thus|also|only|just|even|how|why|who|whom|which|what|whose|for example|according|based|due|given|let|note|don['’]t|do|never|always|avoid|be|being|having|therefore|hence|however|decrease|increase|ito|iyon|iyan|siya|sila|kung|kapag|dahil|sa|para|mula|ngunit|at|kaya)\b/i;
/** too general to ask for: "The difference is …" */
const VAGUE = new RegExp(`^${any('(?:(?:main|key|basic|real|other|new|good|first|last|next|previous|same|only|best|final|whole|common|simple|actual|important|general|possible|typical|specific|above|following)\\s+)*')}${any(`
differences?|opposite|results?|reasons?|purposes?|goals?|aims?|ideas?|points?|problems?|questions?|answers?|things?|ways?|examples?|formulas?|numbers?|values?|amounts?|digits?|tables?|figures?|pictures?|diagrams?|graphs?|charts?|texts?|words?|sentences?
people|persons?|man|men|woman|women|students?|teachers?|authors?|articles?|books?|modules?|lessons?|chapters?|sections?|topics?|slides?|pages?|cases?|facts?|rest|parts?|sides?|kinds?|types?|outcomes?|contexts?|steps?|process|method|approach|list|items?|tasks?
activity|exercise|test|exam|class|course|subject|answer key|definition|meaning|importance|application|applications|considerations?|selection|details?|effects?|uses|opposite of .*|example of .*|examples of .*|decrease of .*|increase of .*|group of (?:students|people)
`)}$`, 'i');
/** labels that describe the heading they stand under instead of being a term of their own */
const ASPECT = new RegExp(`^(?:(?:key|main|legal|formal|historical|political|primary|general|social|common|basic|physical|chemical)\\s+)?${any(`
functions?|purposes?|roles?|causes?|effects?|symptoms?|signs|treatments?|prevention|diagnosis|locations?|uses?|usage|importance|significance|meaning|definition|advantages?|disadvantages?|benefits?|properties|property|characteristics?|features?
goals?|aims?|origins?|author|authors?|founder|founded|capital|languages?|religion|scientific name|habitat|diet|unit|si unit|symbol|kahulugan|gamit|layunin|sanhi|epekto|bunga|may-akda|kahalagahan|katangian
context|background|setting|structure|limitations?|legacy|impact|outcomes?|results?|status|demands?|leadership|government(?: (?:structure|model|form))?|drafting|approval(?: & promulgation)?|ratification|inauguration|fate|legitimacy|controversy|replacement|convening|reality|formal design|next step|setting|occupation|occurrence|mechanism|behaviou?r|(?:first|last|smallest|largest|simplest) (?:member|one)|appearance|composition|classification|domain|range|period|amplitude|formula|equation|example|examples
`)}$`, 'i');
/** labels of a kind that ask for a list: "Examples: …" says nothing without its heading */
const LIST_LABEL = /^(?:the |some |mga )?(?:(?:other|common|main|major|key|important|typical|basic|smallest|core|social|specific|general) )*(?:examples?|types?|kinds?|parts?|uses?|functions?|causes?|effects?|symptoms?|signs|advantages?|disadvantages?|benefits?|characteristics?|features?|properties|components?|elements?|members?|principles?|areas?|topics?|points?|ideas?|goals?|reasons?|factors?|sources?|methods?|steps?|stages?|includes?|others?|products?|halimbawa|uri|bahagi|katangian|sanhi|bunga|epekto|gamit|dahilan)$/i;

export function isTerm(t: string): boolean {
  const s = t.trim();
  const w = wordsOf(s);
  if (!w.length || w.length > 8 || s.length < 2 || s.length > 64) return false;
  if (hasSign(s) || NOT_TERM.test(s) || BAD_FIRST.test(s) || /^P[1-9]$/.test(s) || /[?!=→⇌<>≤≥;|]|,\s|\.\s|https?:|@/.test(s)) return false;
  if (!/\p{L}/u.test(s) || /^\d+(?:\.\d+)?%?$/.test(s) || (/^\p{L}$/u.test(s) && !/[A-Z]/.test(s))) return false;
  if (/^(?:19|20)\d\d\b/.test(s) && w.length > 5) return false;
  if (/(?:refers?|pertains?|denotes?|represents?) to\b/i.test(s) || /^(?:the\s+)?(?:formulas?|figures?|tables?|graphs?|equations?|pictures?)\s+(?:below|above|here|in|on|at|to|from|\d)/i.test(s) || /^[Σ√∫∑]/.test(s)) return false;
  if ((isInstruction(s) && !isCompound(s)) || /\b(?:is|are|was|were|has|have|had|can|will|would|should|must|may|does|do|did|cannot|ay)\b/i.test(s)) return false;
  if (/^(?:to|be)\s/i.test(s) || /\b(?:of|the|a|an|and|or|to|in|for|with|by|from|on|at|that|which|ng|sa|ang)$/i.test(s)) return false;
  // "illustration above", "first one to six digits"
  if (/\b(?:above|below)$/i.test(s) || /^(?:first|last|next) (?:one|two|three|few|\d+)\b/i.test(s)) return false;
  if (/^\p{Ll}+s$/u.test(w[0]) && w.length > 1 && isVerb(w[0]) && /^(?:as|of|to|the|a|an|in|on|for|with|by|from|how|that)$/i.test(w[1])) return false;
  if ((s.match(/\(/g) ?? []).length !== (s.match(/\)/g) ?? []).length) return false;
  return !w.some((x, i) => i > 0 && /^(?:it|they|he|she|we|you|this|that|these|those|them)$/i.test(x));
}
function tidyTerm(t: string): string {
  let s = t.replace(/^[\s›»>•·*▪◦–—−-]+(?=\s|\p{L})\s*/u, (m, _i, all: string) => (/^-\p{L}/u.test(all) ? m : '')).replace(/^(?:\d{1,2}|[a-zA-Z])[.)]\s+/, '').trim();
  s = s.replace(/^[“"'‘]+(.*?)[”"'’]+$/, '$1');
  if ((s.match(/[“”"]/g) ?? []).length % 2) s = s.replace(/[“”"]/g, '');
  s = s.replace(/^(?:the|a|an|ang|ang mga|si)\s+(?=\S)/i, '').replace(/\s+(?:simply|literally|basically|actually|essentially|generally|usually|often|also|sometimes|commonly|really|typically|just|then|thus|therefore|itself|themselves|originally|merely|only)$/i, '');
  return noEnd(s.trim());
}

/** "International Standard Book Number (ISBN)": two names for one thing. "sin(x)" and "C(CH₃)" stay whole. */
export function names(raw: string): { term: string; aliases: string[] } {
  const m = raw.match(/^(.+?)(\s*)\(([^()]{1,40})\)\s*$/);
  if (!m || (!m[2] && m[3].length < 4) || /^(?:s|es|ies|aq|g|l|x|y|n|t|n\.?|v\.?|adj\.?|noun|verb|adjective|singular|plural)$/i.test(m[3]) || /\d{4}/.test(m[3])) return { term: tidyTerm(raw), aliases: [] };
  const inner = m[3].replace(/^(?:also (?:known as|called)|aka|a\.k\.a\.?|or|i\.e\.?,?|called|from|in)\s+/i, '').trim();
  const outer = tidyTerm(m[1]);
  const other = inner.split(/\s*(?:,|\bor\b|\/)\s*/).filter((x) => x.length > 0 && wordsOf(x).length <= 5 && /\p{L}/u.test(x));
  return { term: outer, aliases: other.filter((x) => keyOf(x) !== keyOf(outer)) };
}

// ---------- what can be a meaning ----------
const STRONG = /^(?:an?|the|any|one of|one|those|anything|something|someone|anyone|people|persons?|when|where|what|how|isang|ang|mga|yaong)\b/i;
const FITS = /^(?:used|responsible|found|located|made|composed|characteri[sz]ed|based|known|produced|caused|measured|formed|derived|written|created|founded|established|defined|described|built|designed|intended|ginagamit|matatagpuan|binubuo|nabubuo)\b/i;
const WEAK_START = /^(?:important|very|not|also|often|always|never|usually|sometimes|generally|still|now|already|just|only|more|most|less|least|so|too|quite|rather|able|as|in|on|at|by|because|due|true|false|possible|impossible|necessary|needed|required|allowed|expected|similar|different|same|there|here|shown|given|being|been|going|better|worse|good|bad|equal|likely|said|called|termed|then|that|this|these|it|to|of|about|around|among|both(?! an?\b)|closely|beneficial|useful|part|parts|easy|hard|difficult|present|available|all|some|what we called)\b/i;
const NO_START = /^(?:can|could|may|might|will|would|shall|should|must|or|and|than|be|is|are|was|were|has|have|had|do|does|did)\b/i;

const CUT = /(?:\b(?:following|as follows|able to|such as|called|namely|need|and|or|of|on|the|an?|to|in|for|with|by|from|at|is|are|was|were|be|that|which|than|as)|[:,(])$/i;
/** "It refers to the …", "is regarded as the …" → "the …" */
const aboutIt = (m: string) => { const s = m.replace(/^(?:(?:it|they|this|these|he|she|ito)\s+)?(?:(?:is|are|was|were|can be|may be)\s+(?:also |often |usually |generally )?(?:regarded|known|defined|described|considered|seen|viewed) as|refers? to|(?:is|are|was|were|ay)(?=\s+(?:an?|the|one|any)\b))\s+/i, ''); return wordsOf(s).length > 2 ? s : m; };
const EMPTY = /\b(?:square|curly|round|angular|the) brackets\b|\bin parentheses\b|\b(?:this|these|those|it|them|above|below)$|^(?:the )?(?:others?|rest|former|latter|same)\b|\b(?:equations?|problems?|figures?|sections?) \d+\.\d/i;
/** "It is an interesting and useful result …" under a heading praises it, but does not tell what it is */
const PRAISE = /^(?:an?|the) (?:interesting|useful|famous|so-called|celebrated|fundamental result|easy|nice|beautiful|remarkable|reasonable|classic problem|important|good|bad|great|crucial|real|whole|only|obvious|inspiration|number we|linear differential|differential equation)\b|^(?:precisely|exactly|certainly|identical|convenient|alternately|characterized by the|simply mistaken|defined in|in order of|an? \p{Lu})\b/iu;
/** "bosons; protons and electrons are fermions": the second half is another statement */
const firstHalf = (m: string) => { const at = m.search(/;\s/); const s = at > 2 && isSentence(m.slice(at + 1).trim().replace(/^(?:and|but|so)\s+/i, '')) ? m.slice(0, at) : m; const aside = s.search(/\s*[—–]\s*(?:and|but|so) /); return aside > 2 ? s.slice(0, aside) : s; };
export function meaningOf(m: string): string | null {
  let s = aboutIt(withoutRefs(firstHalf(m)).replace(/^[–—:-]\s*/, '').replace(/^(?:that(?!\s+which)|when we say)\s+/i, '').trim()).replace(/^(?:just|simply|basically|actually|really|merely|nothing but|essentially)\s+(?=(?:an?|the|any|one|when|how|ang|isang)\s)/i, '');
  const first = sentencesOf(s)[0] ?? s;
  s = first.length >= 12 || s === first ? first : s;
  if (EMPTY.test(s) || /^\(.*\)[.;]?$/.test(s) || (NO_START.test(s) && !/^(?:is|are|was|were) (?:made up|composed|concerned)\b/i.test(s))) return null;
  if (s.length > 260) s = shorten(s, 230);
  s = noEnd(s);
  const w = wordsOf(s);
  // "The set X is called the domain": "the set X" explains nothing
  if (w.length < 2 || !/\p{L}{2}/u.test(s) || CUT.test(s) || /^(?:the|an?) \p{Ll}+ \p{Lu}$/iu.test(s)) return null;
  if ((s.match(/\(/g) ?? []).length !== (s.match(/\)/g) ?? []).length) return null;
  return s;
}
/** "isotopes of carbon", "functions possessing similar characteristics", but not "useful in processing data" */
function pluralThing(m: string): boolean {
  const w = wordsOf(m);
  const stop = w.findIndex((x, i) => i > 0 && (/^(?:of|that|which|who|whose|in|for|to|with|by|on|from|where|when|used|made|created|formed|found|such|possessing|containing|having|consisting|based|called)$/i.test(x) || /,$/.test(w[i - 1])));
  const head = bare(w[(stop < 0 ? w.length : stop) - 1] ?? '');
  return (/[^su]s$/.test(head) && !/(?:ous|ics)$/.test(head)) || /^(?:people|children|men|women|data|bacteria|phenomena|criteria|species|series)$/.test(head);
}

const SYMBOL_WORD = /^(?:sin|cos|tan|cot|sec|csc|log|exp|lim|mod|max|min|sinh|cosh|tanh|coth|sech|csch|arcsin|arccos|arctan|det|var|avg|and|for|mol|gcd|lcm)$/i;
export function isFormula(t: string): boolean {
  if (!/[=≈≡→⇌∝≤≥]/.test(t) || hasSign(t) || t.length > 160 || /={3,}/.test(t) || /^\s*[=≈≡→⇌∝]|[=≈≡→⇌∝+×·÷]\s*$/.test(t)) return false;
  const words = (t.match(/\p{L}{3,}/gu) ?? []).filter((w) => !SYMBOL_WORD.test(w) && /\p{Ll}/u.test(w.slice(1)));
  if (words.length <= 1) return true;
  // "Density = mass ÷ volume" is a formula in words
  return /^[^=]{2,60}=[^=]{3,110}$/.test(t) && /[+×÷/*·^]|\s[−–x-]\s/.test(t.split('=')[1]) && words.length <= 14 && !/\b(?:is|are|was|were|has|have|had|will|can|could|should|would|may|might|must|does|do|did|that|which)\b/i.test(t.split('=')[1]);
}

/** two formulas that ended up on one line: "NaOH → Na⁺ + OH⁻ Ca(OH)₂ → Ca²⁺ + 2OH⁻" */
export function apart2(t: string): string[] {
  const w = t.split(/\s+/).filter(Boolean);
  const rel = (x: string) => /^[=→⇌≈]$/.test(x), op = (x: string) => /^[+−–×·÷/*^,;:-]$/.test(x) || rel(x);
  const at = w.flatMap((x, i) => (rel(x) ? [i] : []));
  if (at.length < 2) return [t];
  const cuts: number[] = [];
  for (let k = 1; k < at.length; k++) {
    let i = at[k] - 1;
    while (i > at[k - 1] + 1 && op(w[i - 1]) && !op(w[i])) i -= 2;
    if (i > at[k - 1] + 1 && !op(w[i]) && !op(w[i - 1]) && !/^\p{L}{4,}$/u.test(w[i - 1])) cuts.push(i);
  }
  return cuts.length ? [0, ...cuts].map((c, k) => w.slice(c, cuts[k] ?? w.length).join(' ').replace(/[\s,;]+(?:so|then|thus|hence|therefore|or|and|with|kaya|at)$/i, '')) : [t];
}

/** "Establishes the right to vote.": what the heading does, without saying its name */
const noSubject = (t: string) => { const w = wordsOf(t); return w.length >= 4 && /^\p{L}+[^su']s$/u.test(w[0]) && isVerb(w[0]) && !isVerb(w[1]) && !/^(?:in|of|on|are|were|have|can|may|must|and|from|at|for)$/i.test(w[1]); };

/** "Order of the group is the number of …" does not tell what "Cayley tables" are */
const aboutOther = (text: string, title: string) => { const own = text.match(/^(?:the |an? )?(\p{L}+)(?: (?:of|in|for) .{2,40}?)? (?:is|are) /iu); return !!own && !/^(?:it|this|these|that|they|there|he|she|one)$/i.test(own[1]) && !keyOf(title).includes(keyOf(singular(own[1]))); };

/** split at commas that are not inside brackets */
function commaParts(t: string, mark: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < t.length; i++) {
    if ('([{'.includes(t[i])) depth++;
    else if (')]}'.includes(t[i])) depth = Math.max(0, depth - 1);
    else if (t[i] === mark && !depth && !(mark === ',' && /\d/.test(t[i - 1] ?? '') && /^\d{3}\b/.test(t.slice(i + 1)))) { out.push(t.slice(from, i)); from = i + 1; }
  }
  out.push(t.slice(from));
  return out.map((x) => x.trim()).filter(Boolean);
}
const LINK = /^(?:and|or|at|o|&)\s+/i;
/** "acids, bases and salts" → three short names; null when it is an ordinary sentence */
export function itemsOf(text: string): string[] | null {
  const t = noEnd(withoutRefs(text)).replace(/,?\s+(?:etc|and so on|and others|at iba pa)$/i, '');
  const semi = commaParts(t, ';').length > 2;
  let raw = commaParts(t, semi ? ';' : ',');
  if (raw.length < 2) return null;
  const last = raw[raw.length - 1];
  if (!semi && !LINK.test(last)) { const two = last.split(/\s+(?:and|or|at|o|&)\s+/); if (two.length === 2) raw = [...raw.slice(0, -1), ...two]; }
  raw = raw.map((x) => noEnd(x.replace(LINK, '').replace(/^(?:namely|the|an?|ang|mga)\s+/i, '').replace(/^\(?\d+[).]\s*/, '')).trim()).filter(Boolean);
  if (raw.length < 3 || raw.length > 12) return null;
  const len = raw.map((x) => wordsOf(x).length);
  if (raw.some((x, i) => len[i] > 6 || x.length > 48 || /^(?:which|who|that|where|when|because|but|such|so|if|as|including|especially|with|in|on|at|by|to|from|for|is|are|was|were|has|have)\b/i.test(x))) return null;
  const s3 = (x: string) => { const f = wordsOf(x)[0]; return /^\p{Ll}+(?:s|ed)$/u.test(f) && isVerb(f) && wordsOf(x).length > 1; };
  if (raw.some(s3) || s3(`${wordsOf(raw[0])[0]} x`)) return null;
  if (raw.some((x) => /^\p{Ll}+ing\s+(?:the|an?|its|their|his|her|to|for|with|that|in|on)\b/u.test(x)) && !raw.every((x) => /^\p{L}+ing\b/u.test(x))) return null;
  if (wordsOf(raw.at(-1)!).length >= 4 && hasVerb(raw.at(-1)!) && !isVerb(wordsOf(raw.at(-1)!)[0])) return null;
  if (len[0] >= 4 && Math.max(...len.slice(1)) <= 2 && !/\bof\b/i.test(raw[0])) return null;
  if (raw.filter((x) => hasVerb(x)).length > 1) return null;
  return raw;
}

// ---------- sentences that define something ----------
interface Found { term: string; aliases: string[]; meaning: string; good: number }
const T = '([\\p{L}\\p{N}“"\'‘(][^,;:.?!]{0,70}?)';
const OF = '(?:is|are|was|were)';
const EN: [RegExp, number][] = [
  [new RegExp(`^${T}\\s+(?:${OF}|can be|may be|could be) (?:best |also |often |usually |generally |commonly |simply )?(?:defined|described) as\\s+(.+)$`, 'iu'), 3],
  [new RegExp(`^${T}\\s+(?:refers? to|means?|denotes?|signif(?:y|ies)|stands? for|pertains? to|${OF} the (?:term|word|name) (?:used )?(?:for|to describe|given to))\\s+(.+)$`, 'iu'), 3],
  [new RegExp(`^${T}\\s+((?:consists? of|${OF} made up of|${OF} composed of|deals? with|${OF} concerned with|occurs? when|happens? when|describes?|represents?|measures?|states? that,?)\\s+.+)$`, 'iu'), 2],
  [new RegExp(`^${T}\\s+${OF}\\s+(.+)$`, 'iu'), 1],
];
const TL: [RegExp, number][] = [
  [/^((?:ang (?:mga )?|si |sina )?.{2,60}?)\s+ay\s+(?:tumutukoy sa|nangangahulugang?|ang tawag sa)\s+(.+)$/iu, 3],
  [/^tumutukoy ang (?:mga )?(.{2,50}?) sa\s+(.+)$/iu, 3],
  [/^tinatawag na (.{2,50}?) ang\s+(.+)$/iu, 3],
  [/^(.{2,50}?) ang tawag sa\s+(.+)$/iu, 3],
  [/^((?:ang (?:mga )?|si |sina ).{2,60}?)\s+ay\s+(.+)$/iu, 1],
];
const CALLED = new RegExp(`^(.{8,220}?),?\\s+(?:${OF}|(?:is|are) also|has been|have been)\\s+(?:called|known as|termed|referred to as|named)\\s+(?:the |a |an )?(.{2,60}?)$`, 'iu');
const MIDDLE = /\s(?:which|that|who|whom|whose|where|when|indicating|containing|consisting|derived|having|being|using|used|such as|if|than|or more)\s/i;

/** The term a sentence defines, if it does. `hint`: a label that stands in front of the sentence. */
export function defines(sentence: string, hint = ''): Found | null {
  const s = noEnd(withoutRefs(sentence.trim()));
  const w = wordsOf(s);
  if (w.length < 4 || w.length > 48 || /\?$/.test(sentence.trim())) return null;
  const back = s.match(CALLED);
  if (back) {
    const n = names(back[2]);
    const known = !!hint && keyOf(singular(n.term)) === keyOf(singular(hint));
    if (!isTerm(n.term) || wordsOf(n.term).length > 6) return null;
    const when = back[1].match(/^(?:when|if)\s+(.+?),\s+(?:it|this|that|the (?:process|result|change|event)|this (?:process|change))$/i);
    if (when) return { ...n, meaning: `what happens when ${when[1]}`, good: 2.5 };
    if ((!known && BAD_FIRST.test(back[1])) || wordsOf(back[1]).length < 3 || /\b(?:this|these|such|that point|here)\b/i.test(back[1])) return null;
    if (wordsOf(back[1]).length < 4 && !known) return null;
    return { ...n, meaning: noEnd(back[1]), good: 3 };
  }
  for (const [re, base] of [...EN, ...TL]) {
    const m = s.match(re);
    if (!m) continue;
    const inner = m[1].match(/^.+?\s(?:called|known as|named|termed)\s+(.+)$/i);
    const raw = inner ? inner[1] : m[1];
    if (MIDDLE.test(` ${raw} `) || BAD_FIRST.test(m[1].replace(/^["“'‘(]+/, ''))) return null;
    const n = names(raw);
    if (!isTerm(n.term) || (VAGUE.test(n.term) && !/^an?\s/i.test(raw))) return null;
    const meaning = meaningOf(m[2]);
    if (!meaning) return null;
    // "Jocano refers to the soul as …" tells what a person says, not what a word means
    if (/\brefers? to\b/i.test(s) && /^(?:the |an? )?(?:\S+\s){1,8}as\s(?:an?|the|his|her|their|its|“|")/i.test(m[2])) return null;
    let good = base;
    if (base === 1) {
      if (STRONG.test(meaning) && wordsOf(meaning).length >= 3) good = 3;
      else if (WEAK_START.test(meaning) || /^\d/.test(meaning)) return null;
      else if (FITS.test(meaning) && wordsOf(meaning).length >= 4) good = 2;
      else if (/^\p{L}+(?:ing|ed|en)\b/u.test(meaning) && !/^(?:living|building|hearing|feeling|meaning|learning|written|oxygen|hydrogen|nitrogen|children)/i.test(meaning)) return null;
      else if (/^(?:ang|mga|si|sina)\s/i.test(m[0]) && wordsOf(meaning).length >= 3) good = 2;
      else if (pluralThing(meaning)) good = 2;
      else return null;
    }
    return { ...n, meaning, good: inner ? Math.min(good, 2.5) : good };
  }
  return null;
}

/** "Term: meaning", "Term – meaning", "Term - meaning" */
export function labelled(text: string): { label: string; rest: string; sep: string } | null {
  const m = text.match(/^(.{2,90}?)(\s*:\s+|\s+[–—]\s+|\s+-\s+|\s*[–—]\s+(?=\p{Lu}))(\S.*)$/su);
  if (!m || /\bhttps?$/i.test(m[1]) || /^[\s\d.()–—+=−-]*$/.test(m[1])) return null;
  if ([['(', ')'], ['[', ']'], ['{', '}']].some(([a, b]) => m[1].split(a).length !== m[1].split(b).length) || (m[2].trim() !== ':' && /[=≈≡]/.test(m[1]))) return null;
  return { label: m[1].trim(), rest: m[3].trim(), sep: m[2].trim() };
}
/** "Nominal scale. It concerns categorical data." */
function runIn(text: string): { label: string; rest: string; sep: string } | null {
  const m = text.match(/^(\p{Lu}[^.:;,?!]{2,55}?)\.\s+(\p{Lu}.{20,})$/su);
  if (!m || wordsOf(m[1]).length > 6 || hasVerb(m[1]) || !isTerm(m[1]) || /\b(?:mr|mrs|ms|dr|st|vs|no|fig|prof|jr|sr)$/i.test(m[1]) || /^\p{Lu}$/u.test(m[1])) return null;
  return { label: m[1].trim(), rest: m[2].trim(), sep: '.' };
}

const YEAR = /^(?:(?:c\.|ca\.|circa|early|mid|late|end of|beginning of)\s*(?:the )?)?(?:(?:(?:january|february|march|april|may|june|july|august|september|october|november|december|enero|pebrero|marso|abril|mayo|hunyo|hulyo|agosto|setyembre|oktubre|nobyembre|disyembre|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.?\s+(?:\d{1,2}(?:\s*[–-]\s*\d{1,2})?,?\s+)?)?(?:1\d{3}|20\d\d)(?:\s*(?:[–—-]|to)\s*(?:(?:1\d|20)?\d\d|present))?s?|\d{1,2}(?:st|nd|rd|th)\s+century)(?:\s*(?:BC|AD|BCE|CE))?$/i;

/** "1935: Commonwealth Constitution" → "the 1935 Commonwealth Constitution" */
export function thingOf(title: string): string {
  const t = noEnd(title.replace(/^(?:\d{1,2}|[A-Z])[.)]\s+/, ''));
  const y = t.match(/^((?:1\d|20)\d\d(?:\s*[–-]\s*\d{2,4})?)\s*[:–—-]\s*(.+)$/);
  return y ? `the ${y[1]} ${y[2]}` : t;
}

// ---------- labels used again and again ----------
/** Labels that several parts of a file share ("Context", "Domain") describe those parts and are not terms themselves. */
export function sharedLabels(root: Sec): Set<string> {
  const per = new Map<string, Set<string>>();
  const walk = (s: Sec, up: string) => {
    const title = s.title ? nameOf(s) : up;
    if (s.kind === 'normal' || s.kind === 'generic') {
      const set = per.get(title) ?? new Set<string>();
      for (const p of s.pieces) if (p.b.t === 'p' || p.b.t === 'li') { const l = labelled(p.b.text); if (l && wordsOf(l.label).length <= 4) set.add(keyOf(l.label)); }
      per.set(title, set);
    }
    s.kids.forEach((k) => walk(k, title));
  };
  walk(root, '');
  const sets = [...per.values()].filter((x) => x.size);
  const count = new Map<string, number>();
  sets.forEach((x) => x.forEach((l) => count.set(l, (count.get(l) ?? 0) + 1)));
  const out = new Set([...count].filter(([, n]) => n >= 3).map(([l]) => l));
  sets.forEach((a, i) => sets.slice(i + 1).forEach((b) => { const both = [...a].filter((x) => b.has(x)); if (both.length >= 2) both.forEach((x) => out.add(x)); }));
  return out;
}

const pieceText = (p: Piece) => (p.b.t === 'table' || p.b.t === 'pic' ? '' : p.b.text.trim());
export const PLURAL_HEAD = /^(?:the |mga |(?:two|three|four|five|six|seven|eight|nine|ten|\d+) )?(?:(?:main|major|basic|general|common|different|key|important|essential|primary|various|specific|other|core|fundamental) )*(?:types|kinds|parts|steps|stages|functions|causes|effects|examples|characteristics|properties|elements|components|principles|advantages|disadvantages|forms|levels|branches|phases|features|uses|purposes|reasons|benefits|roles|factors|layers|classifications|categories|rules|laws|rights|duties|powers|members|sources|methods|ways|theories|models|domains|dimensions|goals|objectives|symptoms|signs|risks|tools|techniques|strategies|skills|values|virtues|requirements|qualifications|criteria|divisions|groups|classes|organs|systems|planets|states|areas|fields|aspects|modes|styles|schools|periods|eras|events|uri|bahagi|hakbang|sanhi|epekto|katangian|gamit|tungkulin|halimbawa|yugto|elemento|dahilan|layunin|paraan)\b/i;
export const pluralName = (t: string) => PLURAL_HEAD.test(t) || /^(?:ang )?mga\s\S/i.test(t) || (/^[^:]{4,60}$/.test(t) && /(?:[^suo]s|ies)$/.test(wordsOf(t.replace(/\s+(?:of|in|for|to|by|used|and|from|with)\b.*$/i, '')).at(-1) ?? '') && !hasVerb(t) && !/\?$/.test(t));
const HEAD_CELL = /^(?:terms?|words?|vocabulary|names?|concepts?|definitions?|meanings?|descriptions?|explanations?|phrases?|expressions?|translations?|english|filipino|tagalog|spanish|examples?|formulas?|symbols?|units?|si units?|types?|features?|functions?|dates?|years?|events?|persons?|people|quantit(?:y|ies)|category|class|kind|parts?|roles?|causes?|effects?|advantages?|disadvantages?|#|no\.?|items?|letter|root|prefix|suffix|abbreviations?|acronyms?|property|values?|characters?|characteristics?|country|capital|author|title|period|stage|step|phase|organs?|structure|location|purposes?|uses?|remarks?|equivalent|question|answer|salita|kahulugan|halimbawa|gamit|length unit|.{0,20}\bequivalent\b.{0,30})$/i;

/** says what to work out: "…, find the parent mass after 24.0 days." */
export const asksFor = (t: string): boolean => { const end = sentencesOf(t).at(-1) ?? ''; return isTask(t) || isTask(end) || /(?:^|[,;:]\s+|\b(?:and|then|to)\s+)(?:find|calculate|compute|determine|solve|evaluate|estimate|identify|name|write|show that|prove that)\b/i.test(end); };
const LANGUAGE = /^(?:english|filipino|tagalog|spanish|french|german|latin|greek|japanese|chinese|korean|italian|arabic|russian|bisaya|cebuano|ilocano|ilokano|hiligaynon|mandarin)$/i;

/** "Z score: Mean + Z score" explains nothing */
const goesRound = (term: string, text: string): boolean => {
  const words = (t: string) => wordsOf(t).map((w) => keyOf(singular(w))).filter(Boolean);
  const own = words(term), said = words(text);
  return own.length > 1 && said.length <= 5 && own.every((w) => said.includes(w));
};

// ---------- a whole part ----------
/** "Solution:", "Answer: 11 + 18 = 5 …": what follows are the steps of one problem, not things to learn */
const SOLVING = /^(?:(?:the )?(?:answers?|solutions?|proof)|solusyon|sagot)\s*(?:[:.](?:\s|$)|$)(?!(?:an?|the|any|is|are|ang)\s+\p{L}+[^\d=]*$)/iu;
const SAMPLE = /^(?:(?:worked |sample |solved )?(?:examples?|problems?)|illustration|halimbawa)\s*(?:\d+\s*)?[:.–—-]\s*(.+)$/is;
const AFTER_WORK = /^(?:(?:worked |sample )?examples?|problems?|exercises?|directions?|panuto|definitions?|theorem|propert(?:y|ies)|note|remarks?|tandaan|halimbawa)\b/i;
const IN_WORK = /[=≡≈<>∈]|^(?:P\d|\(?(?:step|case)?\s*(?:\d{1,2}|[ivx]+)[.):])\s|^(?:hence|thus|so|therefore|since|now|then|if|by|to|we|our|it|this|these|the (?:answers?|solutions?|results?|values?|remainder|numbers?)|add|subtract|multiply|divide|substitut\w+|using|from|let|because|note that|similar\w*|based on|dahil|kaya|samakatuwid)\b|\b(?:solutions?|answers?|remainder)\b/i;

const OPEN_END = new RegExp(`:\\s*${GAP}$`);
/** A sentence that runs into a formula on a line of its own is not complete: only the sentences around it are used. */
function readable(s: Sec, /** a textbook, where every sentence has its full stop */ book: boolean): Sec {
  const kids = s.kids.map((k) => readable(k, book));
  // "… there are two linearly independent" | a table | "Airy functions, Ai(z) and Bi(z)."
  const torn = (p: Piece) => book && p.b.t === 'p' && !/[.!?:;\u{F0000}-\u{10FFFD}]["”’)\]]*$/u.test(p.b.text) && wordsOf(p.b.text).length > 5;
  const cut = (p: Piece) => p.b.t !== 'pic' && p.b.t !== 'table' && (p.b.text.includes(GAP) || torn(p));
  if (!s.pieces.some(cut)) return kids.some((k, i) => k !== s.kids[i]) ? { ...s, kids } : s;
  const pieces = s.pieces.flatMap((p): Piece[] => {
    if (!cut(p) || p.b.t === 'pic' || p.b.t === 'table') return [p];
    const runs: string[] = [];
    let open = false;
    // "The transpose is the same set of elements, with rows and columns interchanged:" is a whole sentence
    for (const t of sentencesOf(torn(p) ? `${p.b.text} ${GAP}` : p.b.text.replace(OPEN_END, '.'))) {
      if (t.includes(GAP)) { open = false; continue; }
      if (open) runs[runs.length - 1] += ` ${t}`; else runs.push(t);
      // "… near point A." must not be taken for the initial of a name
      open = !/\b\p{Lu}\.$/u.test(t);
    }
    const b = p.b;
    return runs.map((text) => ({ ...p, b: { ...b, text, ...('keys' in b && b.keys ? { keys: b.keys.filter((k) => text.includes(k)) } : {}) } }));
  });
  return { ...s, pieces, kids };
}

// ---------- terms the file knows ----------
const ADVERB = '(?:(?:also|sometimes|usually|often|generally|commonly|simply|then|therefore|thus|properly|universally|customarily|collectively|now|variously)\\s+)*';
const ARTICLE = '(?:(?:the|an?|its|their|his)\\s+)?(?:(?:famous|so-called|celebrated|well-known)\\s+)?["“]?';
/** "The square root of the variance is called the standard deviation of j" */
const IS_CALLED = new RegExp(`^(.+?),?\\s+(?:is|are|was|were|has been|have been)\\s+${ADVERB}(?:called|known as|known to \\S+ as|termed|referred to as)\\s+${ARTICLE}(.+)$`, 'iu');
/** "… every particle has a certain amount of angular momentum, which we call the spin" */
const WHICH_CALLED = new RegExp(`^(.+?),?\\s+(?:which|that)\\s+(?:(?:we|physicists|chemists|biologists|mathematicians|people)\\s+(?:(?:will|shall|may)\\s+)?call|(?:is|are)\\s+${ADVERB}(?:called|known as))\\s+${ARTICLE}(.+)$`, 'iu');
/** "We call this the ground state", "Quantum chemists call it the LCAO technique" */
const WE_CALL = new RegExp(`^(?:we|people|scientists|physicists|chemists|biologists|mathematicians|economists|(?:\\p{L}+\\s)?(?:chemists|theorists))\\s+(?:(?:will|shall|may|usually|often|sometimes)\\s+)*call\\s+(this|it|these|them|that|(?:this|these|such)\\s+\\S+(?:\\s\\S+)?|(?:the|an?)\\s.+?)\\s+${ARTICLE}(.+)$`, 'iu');
/** "A matrix is unitary if its inverse is equal to its Hermitian conjugate" */
const IS_IF = /^((?:an?|two|the|these) [^,;:]{3,45}?)\s+(?:is|are)\s+(?:said to be\s+|called\s+)?(.{4,40}?),?\s+(?:if|when|provided)\s+(.+)$/iu;
const POINTER = /^(?:this|that|these|those|it|they|such|both|the (?:latter|former|result))(?:\s+(?:\p{L}+\s+){0,2}\p{L}+)?$/iu;

export interface Known {
  /** the longest term that stands at the beginning (or end) of a text */
  first(text: string): string | null;
  last(text: string): string | null;
  /** all terms in a text, the longest first; a term inside a longer one is left out */
  within(text: string): string[];
  strong(term: string): boolean;
  size: number;
  /** the file is a textbook: only its own terms count */
  book: boolean;
}
const TALK = /^(?:obvious|usual|following|above|resulting|corresponding|appropriate|desired|relevant|previous|new|other|first|second|third|last|next|right|left|whole|entire|only|same|such|part|source|paradigm|proof|example|please|suppose|now|more|smaller|real)\b/i;
/** Quick answers to "which of the terms of this file stands here?" */
export function knownTerms(list: Concept[], book = false): Known {
  const all = list.map((c) => c.name), at = finder(all);
  const strong = new Set(list.filter((c) => c.strong).map((c) => plain(c.name)));
  const hits = (text: string) => { const small = text.toLowerCase(); return at(text).map((i) => all[i]).filter((t) => named(t, text, small)); };
  const longest = (l: string[]) => l.sort((a, b) => b.length - a.length)[0] ?? null;
  const bareOf = (t: string) => keyOf(t).split(' ').map(singular).join(' ');
  return {
    first: (text) => { const k = `${bareOf(text.slice(0, 90))} `; return longest(hits(text.slice(0, 90)).filter((t) => k.startsWith(`${bareOf(t)} `))); },
    last: (text) => { const end = text.slice(-90), k = ` ${bareOf(end)}`; return longest(hits(end).filter((t) => k.endsWith(` ${bareOf(t)}`))); },
    within: (text) => hits(text).sort((a, b) => b.length - a.length).filter((t, i, l) => !l.slice(0, i).some((x) => ` ${plain(x)} `.includes(` ${plain(t)} `))),
    strong: (t) => strong.has(plain(t)),
    size: all.length,
    book,
  };
}

const NOTHING = knownTerms([]);

/** "is called a check digit": the whole name, although only "check" is printed bold */
function wholeTerm(term: string | null, text: string): string | null {
  if (!term) return null;
  const w = wordsOf(text), n = wordsOf(term).length;
  if (w.length <= n || /[^\p{L}\p{N}]$/u.test(w[n - 1]) || singular(keyOf(w.slice(0, n).join(' '))) !== singular(keyOf(term))) return term;
  let k = n;
  while (k < w.length && /^\p{Ll}[\p{L}-]{2,}[,;.:)”"]?$/u.test(w[k]) && !AFTER_NAME.test(bare(w[k]))) { k++; if (/[^\p{L}]$/u.test(w[k - 1])) break; }
  const whole = noEnd(w.slice(0, k).join(' ')).replace(/[”")]+$/, '');
  return k > n && k <= n + 2 && isTerm(whole) ? whole : term;
}
const AFTER_NAME = /^(?:of|in|on|at|to|for|from|with|by|and|or|but|as|is|are|was|were|when|where|if|which|that|who|because|since|after|before|between|under|over|per|the|an?|its|this|these|here|now|then|there|simply|only|also|instead|rather|even|not|while|whenever|unless|until|than|so|thus|hence|respectively|today|although|though|using|having|being)$|ly$/i;

/** The term a sentence gives a name to, when the file knows that term. `before`: the sentence it may point back to. */
export function naming(sentence: string, before: string, known: Known, lex: Lexicon): Found | null {
  const s = noEnd(withoutLead(withoutRefs(sentence.trim())));
  if (wordsOf(s).length > 48 || /\?$/.test(sentence.trim()) || !/\b(?:call(?:ed)?|known|termed|referred|if|when|provided)\b/i.test(s)) return null;
  const found = (term: string, meaning: string, good: number): Found | null => {
    const m = noEnd(meaning.replace(/^(?:and|but|so|then|that|now),?\s+/i, '').trim());
    if (!isTerm(term) || EMPTY.test(m) || wordsOf(m).length < 3 || signsIn(m) > 4 || m.length > 240 || named(term, m) || CUT.test(m) || /^(?:the|an?) \p{Ll}+ \p{Lu}$/iu.test(m)) return null;
    return { term, aliases: [], meaning: m, good };
  };
  /** the sentence before, when it can be understood alone */
  const back = (term: string): Found | null => (before && standsAlone(endMark(withoutLead(withoutRefs(before))), lex) > 0.5 ? found(term, withoutLead(withoutRefs(before)), 2.4) : null);
  for (const re of [WHICH_CALLED, IS_CALLED]) {
    const m = s.match(re);
    if (!m) continue;
    const term = wholeTerm(known.first(m[2]), m[2]);
    if (!term) continue;
    const left = m[1].trim();
    if (POINTER.test(left)) return back(term);
    // "If the particle …, the resulting state is called …"
    const own = /^(?:if|when|since|because|for|in|as|by|at)\b/i.test(left) && left.includes(',') ? left.slice(left.lastIndexOf(',') + 1).trim() : left;
    if (wordsOf(own).length < 3 || BAD_FIRST.test(own) || /^(?:equations?|problems?|figures?|sections?)\s/i.test(own) || /^(?:the )?(?:others?|rest|former|latter)\b/i.test(own) || /\b(?:this|these|such|here|above|below)\b/i.test(own)) return null;
    return found(term, own, 3);
  }
  const we = s.match(WE_CALL);
  if (we) { const term = wholeTerm(known.first(we[2]), we[2]); if (term) return POINTER.test(we[1]) ? back(term) : found(term, we[1], 2.6); }
  const cond = s.match(IS_IF);
  if (cond) {
    const term = known.first(cond[2]);
    if (term && wordsOf(cond[2]).length <= wordsOf(term).length + 1 && wordsOf(cond[3]).length >= 3 && !BAD_FIRST.test(cond[1])) return found(term, `what we call ${cond[1].replace(/^\p{Lu}/u, (c) => c.toLowerCase())} if ${cond[3]}`, 2.6);
  }
  return null;
}

// ---------- formulas with a name ----------
const NO_NAME = /^(?:formulas?|averages?|velocity|frequency|matrix|matrices|operators?|probabilit(?:y|ies)|quantum|allowed|normalized|orthogonal|inverse|null|components?|elements?|linear|real|imaginary|states?|energ(?:y|ies)|wave functions?|initial|expression|mass|charge|position|length)$/i;
/** the words in front of a name that make it the name of the formula: "is given by the", "solving the", "we get the" */
const GIVES = /(?:^|\b(?:called|known as|termed|by|is|are|reads?|the following|consider|define|introduce|solve|solves|solving|satisf(?:y|ies|ying)|obeys?|use|uses|using|derive|gets?|gives?|obtain|yields?|becomes?|namely|and|or|quantities|as)[,:]?\s+)(?:(?:the|an?|its|our|his|their|\S+['’]s)\s+)?(?:(?:famous|so-called|celebrated|well-known|usual|ordinary|corresponding|following|normalized|\(?time-dependent\)?|\(?time-independent\)?|free particle|general|homogeneous)\s+){0,2}["“]?$/iu;
const TAKES_FORM = /^\s*(?:\([^()]*\)\s*)?(?:(?:of|in|for|to|between|at|from)\s[^,;:]{1,60}?\s+)?(?:\([^()]*\)\s*)?(?:takes?|has|have|is|are|reads?|becomes?|assumes?)\s+(?:(?:evidently|usually|then|now|therefore|thus|just|simply|often)\s+)*(?:the form|an expression|given|defined|written|the|an?\b(?! (?:example|function of))|$|:)/iu;
const FORMULA_NOUN = /\b(?:equations?|formulas?|relations?|laws?|functions?|radius|constants?|coefficients?|conditions?|theorems?|principles?|series|transforms?|polynomials?|operators?|matrix|matrices|spectrum|factors?|distributions?|integrals?|energy|energies|commutators?|determinants?|norm|product|rules?|inequality|current|amplitude|length|frequency|ratio|deltas?|Hamiltonian|Laplacian|expansion|approximation|corrections?|tensor|moment|velocity|momentum|density|probability|average|mean|variance|deviation|normalization|orthogonality|orthonormality|completeness|identity|sum|difference|limit|decomposition|packet|potential|state|states|oscillator|well|comb)$/i;
/** leads over to a formula without telling what it is: "the case l = 0 is easy", "the integral can now be evaluated explicitly" */
const BRIDGE = /^(?:the )?(?:trouble|problem|point|catch|question) is,\s|^(?:if|when|since|for) it\b|\b(?:translates? in the|remaining (?:question|problem|step) is|(?:is|are) (?:(?:very|quite|more|most|much|not|really|pretty|rather|fairly) )?(?:easy|easier|trivial|tricky|hard|harder|difficult|interesting|messy|ugly|straightforward)|can (?:(?:now|then|also|easily) )?be (?:evaluated|calculated|computed|checked|verified|done)(?: (?:explicitly|easily|directly|exactly))?$|has been measured|have been measured|(?:just|have) argued)\b/i;
/** "…, the expectation value of x is" + a formula: worth asking for when the words alone tell which formula it must be */
function leadOf(last: string, known: Known, loose = false): string {
  let t = withoutLead(withoutRefs(last)).replace(/^(if|when), on the other hand,/i, '$1').replace(/[\s:,]+$/, '').replace(/\s+(?:evidently|then|now|therefore|thus|just|simply|clearly|apparently|again|namely|that is|in fact)$/i, '').replace(/[\s,]+$/, '');
  t = shortenedEnd(t, 28);
  const w = wordsOf(t), signs = signsIn(t);
  if (w.length < 5 || w.length > 28 || signs > 3 || signs * 2.5 > w.length || (!loose && !known.within(t).length)) return '';
  if (!loose && /\b(?:we|you|I|let['’]s|let us)\s+(?:get|have|find|obtain|conclude|arrive|are|need|recover|see|can|may|might|must|could|write|use|take|want|know|require|multiply|divide|integrate|substitute|insert|plug|put|define|call)\b/i.test(t) && !/\b(?:define|call)\b/i.test(t)) return '';
  if (BRIDGE.test(t.replace(/\s*\([^()]*\)/g, ''))) return '';
  if (/^(?:the )?(?:left|right|first|second|third|last|next|other|same|answer|result|solution|general solution|remaining|above|corresponding|resulting)\b/i.test(t) || /\b(?:this|these|such|above|below|here|last|former|latter|as before|previous|earlier)\b/i.test(t) || /\b(?:the|an?|of|to|in|for|with|from|and|or|on|at|as|that|which|if|when|so|but|where)$/i.test(t)) return '';
  return weakness(`${t} zero.`) ? '' : t;
}
/** What the text around a displayed formula calls it: "… by the Rodrigues formula:" before it or "is the so-called Bohr radius" behind it. */
export function shownFormulas(secs: Sec[], known: Known): Shown[] {
  const out: Shown[] = [];
  const walk = (s: Sec, up: string) => {
    const title = s.auto ? up : s.title ? nameOf(s) : up;
    s.pieces.forEach((p, i) => {
      const b = p.b;
      if (b.t !== 'pic' || !b.sign || b.task) return;
      const textOf = (q?: Piece) => (q && (q.b.t === 'p' || q.b.t === 'li') && !('note' in q.b && q.b.note) && !q.b.task ? q.b.text : '');
      const before = textOf(s.pieces[i - 1]), after = textOf(s.pieces[i + 1]);
      const last = noEnd((sentencesOf(before).at(-1) ?? '').replaceAll(GAP, ' ').trim());
      let name = '', said = '';
      if (last && before.includes(GAP) || /:$/.test(last)) {
        // the term at the very end, perhaps with its letter: "… the wave function Ψ(x, t):"
        const end = last.replace(/[\s:,]+$/, '').replace(/\s*\([^()]*\)$/, '').replace(/\s*[\u{F0001}-\u{10FFFD}][\s,]*$/u, '');
        const at = known.last(end);
        // "The transpose of a matrix is the same set of elements, but …:"
        const head = /^(?:the|an?)\s/i.test(last) && /\s(?:is|are)\s/.test(last) ? known.first(last.replace(/^(?:the|an?)\s+/i, '')) : null;
        const lead = at ? end.slice(0, end.toLowerCase().lastIndexOf(wordsOf(at)[0].toLowerCase().slice(0, 4))) : '';
        if (at && FORMULA_NOUN.test(at) && !NO_NAME.test(at) && GIVES.test(lead.split(/[;.]\s/).at(-1)!)) name = at;
        else if (head && !NO_NAME.test(head) && !/\b(?:solutions?|examples?|same as|given in)\b/i.test(last) && TAKES_FORM.test(last.replace(/^(?:the|an?)\s+/i, '').slice(head.length))) name = head;
        if (name) said = last;
      }
      if (!name && after) {
        const next = noEnd(sentencesOf(after)[0] ?? '');
        const m = new RegExp(`^(?:${GAP}\\s*(?:which\\s+)?|this\\s+)(?:is|are)\\s+${ADVERB}(?:called\\s+|known as\\s+)?(?:(?:the|an?|\\S+['’]s)\\s+)?(?:(?:famous|so-called|celebrated|well-known)\\s+)?["“]?(.+)$`, 'iu').exec(next);
        const t = m && known.first(m[1]);
        if (t && FORMULA_NOUN.test(t) && !NO_NAME.test(t)) { name = t; said = next.replaceAll(GAP, '').trim(); }
      }
      const runsIn = b.eq !== undefined && new RegExp(`(?:${GAP}|:)\\s*$`).test(before);
      let lead = runsIn ? leadOf(last, known) : '';
      // "This is the fundamental result of second-order perturbation theory." behind the formula
      const told = !lead && b.eq !== undefined ? new RegExp(`^(?:${GAP}\\s*which|this)\\s+is\\s+((?:the|an?)\\s[^,;:—(]{12,110}?)(?:[,;:—(].*)?$`, 'iu').exec(noEnd(sentencesOf(after)[0] ?? ''))?.[1].trim() : '';
      if (told && wordsOf(told).length >= 4 && known.within(told).length && !PRAISE.test(told.replace(/^the fundamental result/i, 'the result')) && !/\b(?:this|these|we|you|I|here|same|example of|case of|reason|way|question|point)\b/i.test(told)) lead = `${upFirst(told)} is`;
      const weak = !lead && runsIn ? leadOf(last, known, true) : '';
      const legend = noEnd((sentencesOf(after)[0] ?? '').replaceAll(GAP, '').trim());
      const where = /^where(?:in)?\b/i.test(legend) && signsIn(legend) <= 6 && legend.length <= 260 ? legend.replace(/^\p{Lu}/u, (c) => c.toLowerCase()) : '';
      out.push({ lead: lead || weak, ...(weak ? { weak: true } : {}), where, sign: b.sign, name, said: signsIn(said) > 4 ? '' : said, read: b.say ?? '', width: Number(/@\d+,\d+,(\d+)/.exec(b.ref)?.[1] ?? 0), u: p.u, sec: title });
    });
    s.kids.forEach((k) => walk(k, title));
  };
  secs.forEach((x) => walk(x, ''));
  return out;
}

export function readFacts(all: Sec[], lex: Lexicon, used: Set<Piece>, shared: Set<string> = new Set(), known: Known = NOTHING): Facts {
  const main = all.map(mainText), secs = main.map((s) => readable(s, known.book));
  const f = noFacts();
  f.shown = shownFormulas(main, known);
  const defs = new Map<string, Def>();
  const addDef = (d: Def) => {
    const k = keyOf(singular(d.term));
    if (!k || keyOf(d.meaning) === k || (d.how !== 'table' && VAGUE.test(d.term) && d.good < 3)) return;
    if (d.how !== 'card' && goesRound(d.term, d.meaning)) return;
    // "Net ionic: H⁺ + OH⁻ → H₂O" is a named formula
    if (d.how !== 'card' && /[=→⇌]/.test(d.meaning) && isFormula(d.meaning) && !/\p{L}{5,}/u.test(d.meaning)) { formula(d.term, d.meaning, d.u, d.sec, ''); return; }
    if (/^(?:we|you|our|your|i|let|now|there|if you)\b/i.test(d.meaning) && d.how !== 'sentence' && d.how !== 'card') { statements([d.meaning], d.u, d.sec); return; }
    if (/^(?:if|when|in|as|this|these|that|although|because|for)\b/i.test(d.meaning) && d.how !== 'sentence') d.good = Math.min(d.good, 1.5);
    last = { term: d.term, at };
    const old = defs.get(k);
    const value = (x: Def) => x.good * 2 + Math.min(2, wordsOf(x.meaning).length / 6) - (wordsOf(x.meaning).length > 32 ? 1 : 0);
    if (old) { old.aliases = [...new Set([...old.aliases, ...d.aliases])]; if (value(old) >= value(d) || old.sec !== d.sec) return; }
    defs.set(k, d);
  };
  const isAspect = (label: string) => ASPECT.test(label) || shared.has(keyOf(label));

  const inBook = known.book;
  /** the first lines under a heading: "It is the process of …" there speaks about the heading */
  let atTop = true;
  /** the term explained in the line before: "Examples: …" belongs to it */
  let last: { term: string; at: number } | null = null;
  let left: { text: string; u: number; at: number } | null = null;
  let at = 0;
  const owner = new Map<Piece, string>();
  const line = (raw: string, u: number, sec: string, title: string, keys: string[] | undefined, fromList: boolean, allAspects: boolean, glossary: boolean, host = ''): void => {
    let text = raw.trim();
    if (!text || isTask(text)) return;
    const goesOn = text.match(/^=\s*(\S.*)$/s);
    if (goesOn && left && left.u === u && at - left.at <= 4) text = `${left.text} = ${goesOn[1]}`;
    else if (goesOn) return;
    else if (/^[^=]{1,40}\S\s*=[^=]/.test(text) && /\p{L}/u.test(text.split('=')[0]) && !/\p{L}{4,}\s+\p{L}{3,}/u.test(text.split('=')[0])) left = { text: text.split('=')[0].trim(), u, at };
    if (/=/.test(text) && sentencesOf(text).length === 1 && inline(text, u, sec, title)) return;
    if (isFormula(text) && !/[.]\s+\p{Lu}/u.test(text)) { formula('', text, u, sec, title); return; }
    const def = text.match(/^(?:definition|kahulugan|meaning)(?:\s+\d+(?:\.\d+)*)?\s*[:.–—]\s*(.+)$/is);
    if (def) {
      text = def[1];
      const d = defines(sentencesOf(text)[0] ?? text);
      if (d) { addDef({ ...d, how: 'sentence', good: 3, u, sec, said: sentencesOf(text)[0] }); statements(sentencesOf(text).slice(1), u, sec, keys); return; }
      if (isTerm(names(title).term) && meaningOf(text) && !aboutOther(text, title)) { addDef({ ...names(title), meaning: meaningOf(text)!, how: 'heading', good: 3, u, sec }); return; }
    }
    const lab = labelled(text) ?? (fromList ? null : runIn(text));
    // in a book only its own terms count: "Bell suggested a generalization of the EPR experiment: Instead of …"
    const label0 = lab ? lab.label.replace(/^\(?(?:\d{1,2}|[a-zA-Z])[.)]\s+/, '') : '';
    if (lab && !(inBook && (hasVerb(`x ${label0}`) && !known.first(label0) || TALK.test(label0) || !known.first(label0) && !known.last(label0) && wordsOf(label0).length > 4)) && !(/^[–—-]$/.test(lab.sep) && /^\S+(?:\s\S+){0,3}\s+[–—-]\s+\S/.test(lab.rest))) {
      const num = lab.label.match(/^((?:article|art\.?|section|sec\.?|rule|canon|republic act|r\.a\.|ra|batas pambansa|presidential decree|p\.d\.|artikulo|seksyon)\s*(?:no\.?\s*)?\d+[A-Za-z]?(?:\.\d+)*)$/i);
      if (num && wordsOf(lab.rest).length >= 4) {
        const first = noEnd(sentencesOf(lab.rest)[0] ?? lab.rest);
        if (wordsOf(first).length <= 30 && !hasVerb(num[1])) f.pairs.push({ a: num[1], b: first, u, sec, kind: 'number' });
        sentences(lab.rest, u, sec, title, keys);
        return;
      }
      const label = noEnd(lab.label.replace(/^\(?(?:\d{1,2}|[a-zA-Z])[.)]\s+/, '').replace(/^[›»>•·*▪◦–—−-]+\s+/, ''));
      const n = names(label);
      if (YEAR.test(label)) {
        const ev = noEnd(sentencesOf(lab.rest)[0] ?? lab.rest);
        if (wordsOf(ev).length >= 2) f.pairs.push({ a: label, b: ev.length > 170 ? shorten(ev, 150) : ev, u, sec, kind: 'year' });
        statements(sentencesOf(lab.rest).slice(1), u, sec, keys);
        return;
      }
      if (/^(?:formula|equation|pormula)$/i.test(label) && title && isFormula(lab.rest)) { formula(title, lab.rest, u, sec, title); return; }
      const thing = title && headKind(title) === 'normal' && !/\?$/.test(title) && wordsOf(title).length <= 10;
      const listed = itemsOf(lab.rest);
      const before = last && at - last.at === 1 && /^(?:examples?|halimbawa|parts?|types?|kinds?|uses?|functions?|characteristics|features|properties)$/i.test(label) ? last.term : '';
      if (listed && LIST_LABEL.test(label) && (thing || before)) { f.lists.push({ stem: `${label.replace(/^(?:the|some)\s+/i, '').replace(/^example$/i, 'examples')} of ${before || thingOf(title)}`, items: listed, ordered: false, u, sec }); return; }
      if (!glossary && thing && (allAspects || isAspect(label)) && keyOf(label) !== keyOf(title)) {
        const a = noEnd(withoutRefs(lab.rest));
        if (/^(?:definition|meaning|kahulugan)$/i.test(label)) { const m = meaningOf(lab.rest); if (m) addDef({ ...names(title), meaning: m, how: 'heading', good: 3, u, sec }); return; }
        const inner = ASPECT.test(title) && host && host !== title;
        if (wordsOf(a).length >= 2 && !CUT.test(a) && !isTask(a)) { f.aspects.push({ thing: before || thingOf(inner ? host : title), label: inner && !ASPECT.test(label) ? `${title} of ${label}` : label, text: a.length > 260 ? shorten(noEnd(sentencesOf(a)[0]), 230) : a, u, sec }); statements(sentencesOf(lab.rest).slice(1), u, sec, keys); }
        return;
      }
      if (/[=→⇌]/.test(lab.rest) && isTerm(n.term) && lab.rest.length < 90 && isFormula(lab.rest)) { formula(n.term, lab.rest, u, sec, title); return; }
      if (listed && (isTerm(n.term) || pluralName(label))) { f.lists.push({ stem: label, items: listed, ordered: false, u, sec }); return; }
      if (isTerm(n.term)) {
        const first = sentencesOf(lab.rest)[0] ?? '';
        const again = defines(first, n.term);
        const same = !!again && keyOf(singular(again.term)) === keyOf(singular(n.term));
        const m = same ? again!.meaning : meaningOf(lab.rest);
        if (m) {
          const words = wordsOf(m).length;
          if (!same && words <= 4 && !hasVerb(`x ${m}`)) { if (!/^\(.*\)$/.test(label)) f.pairs.push({ a: n.term, b: m, u, sec, kind: 'short' }); return; }
          const it = m.match(/^(?:it|they|this|these|he|she|ito)\s+(?:is|are|was|were|ay|refers? to)\s+(.+)$/i) ?? m.match(/^(?:it|they|this|these|he|she)\s+(.+)$/i) ?? m.match(/^(?:refers? to|is|are|was|were|ay)\s+(.+)$/i);
          addDef({ ...n, meaning: it && wordsOf(it[1]).length > 2 ? it[1] : m, how: same ? 'sentence' : 'label', good: same || glossary ? 3 : hasVerb(m) || words >= 5 ? 2.5 : 2, u, sec, ...(same ? { said: first } : {}) });
          statements(sentencesOf(lab.rest).slice(1), u, sec, [n.term]);
          return;
        }
      }
    }
    sentences(text, u, sec, title, keys);
  };

  /** "F = m × a, where F is the force", "The density is given by D = m / V." */
  const inline = (s: string, u: number, sec: string, title: string): boolean => {
    const told = s.match(/^([^=]{1,45}?=[^=]+?)\s*,?\s+(?:where|wherein|in which|kung saan)\b/i);
    if (told && isFormula(told[1])) { formula('', told[1], u, sec, title); return true; }
    const by = s.match(/^(.*?)\s*\b(?:(?:is|are|can be) (?:given|computed|calculated|expressed|written|found|obtained|described|represented|defined|determined)(?: mathematically)? (?:by|as|using|with|through|from)|(?:the )?(?:formula|equation)(?: (?:is|for [^=:]{3,40}? is))?|states that|has the (?:formula|equation))\s*(?:the )?(?:formula|equation|expression)?\s*:?\s+([^\s=][^=]{0,24}?\s*=\s*[^=]+?)(?:\s*,?\s+(?:where|wherein|in which|kung saan|with)\b.*|[.;,]?)$/i);
    if (!by || !isFormula(by[2]) || !/\p{L}/u.test(by[2].split('=')[1])) return false;
    const n = names(by[1].replace(/^(?:in (?:mathematical )?symbols?|mathematically),?\s*/i, '').trim());
    // "The accounting equation is …": the word belongs to the name
    const noun = s.slice(by[1].length).match(/^\s*(formula|equation)\b/i)?.[1].toLowerCase();
    formula(isTerm(n.term) ? (noun ? `${n.term} ${noun}` : n.term) : '', by[2], u, sec, title);
    return true;
  };

  const sentences = (text: string, u: number, sec: string, title: string, keys?: string[]) => {
    const list = sentencesOf(text);
    list.forEach((s, i) => {
      if (/=/.test(s) && inline(s, u, sec, title)) return;
      // "There are three types of rocks: igneous, sedimentary and metamorphic."
      const many = s.match(/^(?:there are|the following are|these are)\s+(.{4,70}?)(?:\s*[:–—]\s*|,\s*namely:?\s*)(.+)$/i) ?? s.match(/^(?:the\s+)?((?:(?:two|three|four|five|six|seven|eight|nine|ten|\d+|main|basic|major)\s+)+.{3,60}?)\s+(?:are|were|include|namely)\s*:?\s+(.+)$/i);
      const got = many && itemsOf(many[2]);
      // "Factors that shift demand include income, tastes and prices." / "Obligations arise from: law, contracts, …"
      const inc = !got && (s.match(/^(?:the\s+)?(.{4,70}?)\s+(?:include|includes)\s*:?\s+(.+)$/i) ?? s.match(/^the\s+((?:\S+\s+){0,3}\S+s (?:of|in|for) .{3,50}?)\s+are\s*:?\s+(.+)$/i) ?? s.match(/^(?:the\s+)?([^:]{6,80}?)\s*:\s+(.+)$/));
      const has = inc && !BAD_FIRST.test(inc[1]) && !/\b(?:example|for instance)\b/i.test(inc[1]) ? itemsOf(inc[2]) : null;
      if (inc && has) { f.lists.push({ stem: noEnd(inc[1]), items: has, ordered: false, u, sec }); statements([s], u, sec, keys); return; }
      if (many && got && !hasVerb(many[1])) { f.lists.push({ stem: many[1], items: got, ordered: false, u, sec }); statements([s], u, sec, keys); return; }
      const kindOf = s.match(/^(?:the |an? )?(.{3,50}?) (?:is|are) (?:an?|one|the|some|common|good) (?:common |good |classic |simple |well-known )?examples? of (.{3,60})$/i);
      if (kindOf && isTerm(names(kindOf[1]).term) && !BAD_FIRST.test(kindOf[2])) { f.asks.push({ q: `Give an example of ${noEnd(kindOf[2])}.`, a: [names(kindOf[1]).term], u, sec }); statements([s], u, sec, keys); return; }
      const eg = s.match(/^(?:an?|one|the) (?:common |good |classic |simple |well-known )?example of (.{3,60}?) (?:is|are|would be)\s+(?:the )?(.{3,120})$/i);
      if (eg && !BAD_FIRST.test(eg[1])) { f.asks.push({ q: `Give an example of ${eg[1]}.`, a: [noEnd(withoutRefs(eg[2]))], u, sec }); statements([s], u, sec, keys); return; }
      if (known.size) {
        const parts = s.split(/;\s+(?!and\b.{0,40}$)/);
        let before = list[i - 1] ?? '', hits = 0;
        for (const part of parts) {
          let n = naming(part, before, known, lex);
          // a book is full of talk: "The first term is …" explains nothing, only its own terms are explained
          if (!n && inBook) { const d = defines(withoutLead(part)); if (d && !PRAISE.test(d.meaning) && !EMPTY.test(d.meaning) && !/^an example of (?:precisely |exactly |just )?(?:this|that|such|these)\b/i.test(d.meaning) && (known.first(d.term) || known.last(d.term)) && !TALK.test(d.term) && !(parts.length > 1 && BAD_FIRST.test(d.meaning))) n = d; }
          if (n) { hits++; const own = named(n.term, part) && !/^(?:this|that|these|it|they|we|such)\b/i.test(part); addDef({ ...n, how: 'sentence', u, sec, ...(own ? { said: withoutLead(withoutRefs(part)) } : {}) }); }
          before = part;
        }
        if (hits) { statements([s], u, sec, keys); return; }
      }
      const d = inBook ? null : defines(s);
      if (d) { const own = named(d.term, s) && !/^(?:this|that|these|it|they|we|such)\b/i.test(s); addDef({ ...d, how: 'sentence', u, sec, ...(own ? { said: withoutLead(withoutRefs(s)) } : {}) }); statements([s], u, sec, [d.term, ...(keys ?? [])]); return; }
      // right under a heading: "It is the process of …" speaks about the heading
      const it = i === 0 && atTop && s.match(/^(?:it|this|these|they|he|she|ito)\s+(?:(?:is|are|was|were|ay)|(?:refers? to|means?|consists? of|describes?|deals? with))\s+(.+)$/i);
      const top = names(title);
      if (it && isTerm(top.term) && headKind(title) === 'normal' && !defs.has(keyOf(singular(top.term)))) { const m = meaningOf(it[1]); if (m && !WEAK_START.test(m) && !PRAISE.test(m)) { addDef({ ...top, meaning: m, how: 'heading', good: 2.5, u, sec }); return; } }
      statements([s], u, sec, keys);
    });
  };

  const statements = (list: string[], u: number, sec: string, keys: string[] = []) => {
    for (let raw of list) {
      if (!raw) continue;
      // "Always passes through (0, 1)." speaks about the heading
      const adv = raw.match(/^(?:always|never|usually|often|generally|typically)\s+(\p{L}+)/iu);
      if (adv && isVerb(adv[1])) { if (!sec || !isTerm(names(sec).term)) continue; raw = `${noEnd(sec)}: ${raw.replace(/^\p{Lu}/u, (c) => c.toLowerCase())}`; }
      const whole = endMark(withoutLead(withoutRefs(raw).replace(/^[−–—•-]\s+/, '').replace(/^\(?(?:\d{1,2}|[a-z])[.)]\s+/i, '')));
      const s = shortened(whole);
      const signs = signsIn(s);
      if (signs > 4 || signs * 2.5 > wordsOf(s).length) continue; // mostly formulas
      const alone = standsAlone(s, lex);
      let score = alone - (s === whole ? 0 : 0.3);
      if (alone <= 0) continue;
      // in a book, sentences about its terms matter and the talk between them does not
      const terms = known.size ? known.within(s) : [];
      if (inBook) score += terms.some((t) => known.strong(t)) ? 0.7 : terms.length ? 0.3 : /\d{4}/.test(s) ? 0 : -1.1;
      const weak = score <= 0;
      if (!weak || (known.size && score > -1.3)) f.stmts.push({ ...(weak ? { weak } : {}), text: upFirst(s), keys: keys.map((k) => noEnd(k).replace(/\s*[–—-]+$/, '')).filter((k) => k.length > 2 && s.toLowerCase().includes(k.toLowerCase())), score, u, sec, ...(terms.length ? { terms } : {}) });
    }
  };

  const formula = (name: string, text: string, u: number, sec: string, title: string): void => {
    // "[H₃O⁺] = 10^(−pH) and [OH⁻] = 10^(−pOH)" are two
    const two = text.split(/\s*(?:,|;|\band\b|\bat\b|,\s*and)\s+(?=\S{1,12}(?:\s*\([^)]*\))?\s*=)/);
    if (two.length > 1 && two.every((x) => /=/.test(x) && x.length > 4)) { two.forEach((x) => formula(name, x, u, sec, title)); return; }
    const joined = apart2(text.trim());
    if (joined.length > 1) {
      // the lines of a proof use the same letters again and again: they are steps, not formulas to learn
      const ids = joined.filter((x) => x.includes('=')).map((x) => new Set(x.match(/\p{L}[₀-₉ₐ-ₜ′]*/gu) ?? []));
      const steps = ids.some((a, i) => ids.some((b, k) => k > i && [...a].filter((x) => b.has(x)).length >= 3));
      if (!steps) joined.forEach((x) => formula(name, x, u, sec, title));
      return;
    }
    if (/^(?:so|thus|hence|therefore|kaya)\b/i.test(text.trim())) return; // a result, not a rule
    let t = noEnd(text.trim()).replace(/^(?:for|if|when|let)\s+(?=[\p{L}ℓ][₀-₉ₐ-ₜ′]*(?:\([^)]*\))?\s*=)/iu, '').replace(/\s*,?\s*(?:where|kung saan|in which)\b.*$/is, '');
    let n = name;
    // "The accounting equation is Assets = Liabilities + Equity"
    const told = !n && t.match(/^(?:the )?([^=]{3,50}?) (?:is|are)\s*:?\s+([^=]{1,40}=.+)$/i);
    if (told && isTerm(told[1])) { n = told[1]; t = told[2]; }
    const lab = !n && labelled(t);
    if (lab && isTerm(lab.label) && /[=→⇌≈]/.test(lab.rest)) { n = lab.label; t = lab.rest; }
    // "Current ratio = Current assets / Current liabilities" brings its own name
    const side = t.split('=')[0].trim();
    if (!n && /=/.test(t) && /^\p{L}[\p{L}'’-]*(?:\s[\p{L}'’-]+){0,4}$/u.test(side) && /\p{L}{4}/u.test(side) && !keyOf(title).includes(keyOf(side))) n = side;
    if (!n && title && headKind(title) === 'normal' && !/\?$/.test(title) && wordsOf(title).length <= 8) n = title;
    if (/^[^\s=]{1,6}\s*=\s*\p{L}[\p{L}\s'’-]{3,}(?:\s\([^()]*\))?$/u.test(t) && !/[+×*/·]/.test(t.replace(/\([^()]*\)/g, ''))) return;
    // cut in the middle: "3 + 4 = 7(mod" and "5) = 2"
    if (/^[=≈≡→⇌∝]|[=≈≡→⇌∝+×·÷]$/.test(t) || ([['(', ')'], ['[', ']']].some(([a, b]) => t.split(a).length !== t.split(b).length) && !/[[(][^[\]()]*[\])]/.test(t))) return;
    if (t.length >= 3 && !f.formulas.some((x) => x.text === t)) f.formulas.push({ name: n, text: t, u, sec, near: '' });
  };

  const table = (rows: string[][], u: number, sec: string, title: string) => {
    let body = rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
    if (body.length < 2) return;
    const keep = body[0].map((_, i) => body.some((r) => r[i]));
    body = body.map((r) => r.filter((_, i) => keep[i] !== false));
    const cols = Math.max(...body.map((r) => r.length));
    if (cols < 2 || body.flat().filter(Boolean).length < cols * body.length * 0.55) return;
    // columns that were read as one ("yes yes", "1 0") say nothing
    if (body.filter((r) => r.some((c) => /^(?:(?:yes|no|oo|hindi|\d+|[✓✗✔✘x])\s+)+(?:yes|no|oo|hindi|\d+|[✓✗✔✘x])$/i.test(c))).length >= 2) return;
    if (cols === 2) {
      const named = body[0].some((c) => HEAD_CELL.test(c) && !LANGUAGE.test(c)) || body[0].every((c) => HEAD_CELL.test(c) || LANGUAGE.test(c));
      const headed = named && body[0].every((c) => c && wordsOf(c).length <= 5) && body.length > 2;
      const about = headed ? body[0][1] : undefined;
      const rest = headed ? body.slice(1) : body;
      if (rest.filter((r) => isTask(r[1] ?? '') && wordsOf(r[1]).length > 3).length > rest.length / 2) return;
      const short = rest.filter((r) => wordsOf(r[1] ?? '').length <= 4 && !hasVerb(`x ${r[1]}`)).length > rest.length / 2;
      for (const r of rest) {
        const [a, b] = [r[0] ?? '', (r[1] ?? '').replace(/^:\s*/, '')];
        if (!a || !b) continue;
        const n = names(a);
        if (YEAR.test(a)) { f.pairs.push({ a, b: noEnd(b), u, sec, kind: 'year' }); continue; }
        if (isFormula(b) && /\p{L}/u.test(b.split('=')[1] ?? '')) { formula(isTerm(n.term) ? n.term : '', b, u, sec, title); continue; }
        const m = meaningOf(b);
        if (short || !m || wordsOf(m).length < 3) { if (b.length < 90 && a.length < 70 && !/^\(.*\)$/.test(a) && !/={3,}/.test(b)) f.pairs.push({ a: tidyTerm(a) || a, b: noEnd(b), u, sec, kind: 'short', ...(headed && body[0][0] && body[0][1] ? { heads: [body[0][0], body[0][1]] as [string, string] } : {}) }); continue; }
        if (!isTerm(n.term)) { if (wordsOf(a).length <= 12 && !BAD_FIRST.test(a) && !NOT_TERM.test(a)) addDef({ term: noEnd(a), aliases: [], meaning: m, how: 'table', good: 1.8, u, sec, ...(about ? { about } : {}) }); else if (hasVerb(b)) statements(sentencesOf(b), u, sec); continue; }
        addDef({ ...n, meaning: m, how: 'table', good: 2.5, u, sec, ...(about && !/^(?:definitions?|meanings?|descriptions?|explanations?|kahulugan)/i.test(about) ? { about } : {}) });
      }
      return;
    }
    const first = body[0];
    const headed = first.filter(Boolean).length >= cols - 1 && first.every((c) => wordsOf(c).length <= 6) && body.length >= 3 && !first.slice(1).every((c) => /^[\d.,%−-]+$/.test(c));
    if (!headed) return;
    const good = body.slice(1).filter((r) => r[0] && r.filter(Boolean).length >= 2);
    if (!/\p{L}{3}/u.test(first[0]) && good.filter((r) => /\p{L}{2}/u.test(r[0])).length < good.length / 2) return;
    if (good.length >= 2) f.tables.push({ title, head: first, rows: good, u, sec });
  };

  const list = (stem: string, items: Piece[], sec: string, title: string): boolean => {
    const texts = items.map(pieceText).filter((t) => t && !isTask(t));
    if (texts.length < 3 || texts.length > 14) return false;
    const heads = texts.map((t) => { const l = labelled(t); const n = l && names(l.label); return n && (isTerm(n.term) || YEAR.test(l!.label)) ? (l!.sep === ':' && LINK_LABEL.test(n.term) ? t : /\d{4}/.test(l!.label) ? l!.label : n.term) : t; }).map((t) => noEnd(withoutRefs(t)));
    const said = /\b(?:two|three|four|five|six|seven|eight|nine|ten)\b/i.test(stem);
    if (heads.some((h) => wordsOf(h).length > (said ? 14 : 9) || h.length > (said ? 110 : 80)) || (!said && heads.filter((h) => hasVerb(h) && wordsOf(h).length > 5).length > heads.length * 0.4)) return false;
    if (heads.some((h) => /[=→⇌]/.test(h)) || new Set(heads.map(keyOf)).size < heads.length) return false;
    const ordered = /\b(?:steps?|stages?|phases?|order|sequence|procedure|process|hakbang|yugto)\b/i.test(`${stem} ${title}`);
    const name = stem.replace(/\s*(?:are|is|include|includes|as follows|the following|following)$/i, '').trim();
    const want = name.match(/\b(two|three|four|five|six|seven|eight|nine|ten)\b/i);
    if (want && ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'].indexOf(want[1].toLowerCase()) + 2 !== heads.length) return false;
    const full = LIST_LABEL.test(name) && title ? `${name} of ${thingOf(title)}` : name || title;
    f.lists.push({ stem: full, items: heads, ordered, u: items[0].u, sec });
    return true;
  };
  const LINK_LABEL = /^(?:step \d+|\d+)$/i;

  const walk = (s: Sec, up: string) => {
    const title = s.auto ? up : s.title ? nameOf(s) : up;
    // "Key points" says little: the part it belongs to does
    const sec = up && s.kind !== 'normal' ? up : title;
    if (s.kind === 'exercise' || s.kind === 'answers') { s.kids.forEach((k) => walk(k, title)); return; }
    const pieces = s.pieces.filter((p) => !used.has(p) && p.b.t !== 'pic');
    const plainTitle = s.label ? s.title : title;

    // "Article III – Bill of Rights"
    if (s.label && s.title && /^(?:article|section|rule|law|amendment|canon|principle|commandment|theorem|postulate|artikulo|seksyon|batas)\b/i.test(s.label)) f.pairs.push({ a: s.label, b: s.title, u: s.u, sec: up || title, kind: 'number' });
    // "1935: Commonwealth Constitution" as a title
    const ty = s.title ? labelled(s.title) : null;
    if (ty && YEAR.test(ty.label) && wordsOf(ty.rest).length >= 2) f.pairs.push({ a: ty.label, b: noEnd(ty.rest), u: s.u, sec: up || title, kind: 'year' });
    // "Universal Product Code (UPC)": what the letters stand for
    const ac = s.title ? names(s.title.replace(/^(?:[A-Z]|\d+)[.)]\s+/, '')) : null;
    if (ac && ac.aliases[0] && /^[A-Z][A-Za-z]{1,7}$/.test(ac.aliases[0]) && ac.aliases[0].replace(/[^A-Z]/g, '').length >= 2 && wordsOf(ac.term).length >= 2) f.pairs.push({ a: ac.aliases[0], b: ac.term, u: s.u, sec: up || title, kind: 'letters' });

    if (s.kind === 'example') { example(s, up || title); return; }

    const ask = s.title.match(/^(?:what|who) (?:is|are|was|were) (?:meant by |the meaning of |an? |the )?(.+?)\s*\?$/i) ?? s.title.match(/^ano (?:ang|ba ang)\s+(.+?)\s*\?$/i);
    const texts = pieces.filter((p) => p.b.t === 'p' || p.b.t === 'li').map((p) => ({ t: pieceText(p), u: p.u }));
    const labels = texts.map((x) => labelled(x.t)).filter((l) => l && wordsOf(l.label).length <= 6);
    const marked = labels.filter((l) => isAspect(l!.label)).length;
    const allAspects = marked >= 2 && marked >= labels.length * 0.4;
    let skip = 0;
    if (ask && isTerm(names(ask[1]).term) && texts.length) {
      const first = sentencesOf(texts[0].t)[0] ?? texts[0].t;
      const d = defines(first);
      const about = d && keyOf(d.term).includes(keyOf(singular(names(ask[1]).term))) ? d.meaning : meaningOf(first.replace(/^(?:it|this|these|they|ito)\s+(?:is|are|was|were|ay)\s+/i, ''));
      if (about && wordsOf(about).length >= 4) addDef({ ...names(ask[1]), term: upFirst(names(ask[1]).term), meaning: about, how: 'heading', good: 3, u: texts[0].u, sec });
    } else if (/\?$/.test(s.title) && texts.length) {
      const a = texts.map((x) => x.t).filter((t) => !isTask(t));
      if (a.length && a.join(' ').length > 15) f.asks.push({ q: noEnd(s.title).replace(/\?*$/, '?').replace(/^(?:\d+[.)]|[A-Z][.)])\s+/, ''), a: a.slice(0, 7), u: s.u, sec: up || title });
    } else if (s.title && isTerm(names(plainTitle).term) && texts.length && headKind(s.title) === 'normal' && !s.auto) {
      const n = names(plainTitle);
      const one = texts[0].t;
      // "MATERIAL SELF" followed by "is the sum total of all that …"
      const goes = one.match(/^(?:is|are|was|were|ay)\s+(.{12,})$/is) ?? one.match(/^((?:refers? to|includes?|means?|consists? of|deals? with|speaks? of|involves?|leads?|serves?|helps?|embraces?)\s.{12,})$/is) ?? (noSubject(one) && !labelled(one) ? [one, one] : null);
      if (goes) {
        const m = meaningOf(goes[1].replace(/^refers? to\s+/i, ''));
        if (m) {
          addDef({ ...n, meaning: m, how: 'heading', good: 2.5, u: texts[0].u, sec });
          skip = 1;
          for (const x of texts.slice(1)) if (((/^(?:also\s+)?(?:is|are|was|were|has|have|can|may|must|will|should|ay)\s/.test(x.t)) || noSubject(x.t.replace(/^also\s+/i, ''))) && !labelled(x.t)) statements([sentencesOf(`${plainTitle} ${x.t.replace(/^also\s+/i, '').replace(/^\p{Lu}/u, (c) => c.toLowerCase())}`)[0]], x.u, sec, [n.term]);
        }
      } else if (texts.length === 1 && pieces.length === 1 && !s.kids.length && !isFormula(one)) {
        // a short title over one or two sentences: the text tells what the title is
        const ss = sentencesOf(one);
        const has = keyOf(ss[0] ?? '').includes(keyOf(singular(n.term)));
        const len = wordsOf(ss[0] ?? '').length;
        // "Order of the group is just the number of …" under "Cayley tables" is about something else
        const other = aboutOther(ss[0] ?? '', plainTitle);
        if (!defines(ss[0] ?? '') && !has && !other && ss.length <= 3 && len >= 5 && len <= 34 && !BAD_FIRST.test(ss[0]) && !labelled(one) && !isInstruction(ss[0]) && !VAGUE.test(n.term) && !EMPTY.test(ss[0]) && !(inBook && PRAISE.test(ss[0])) && !PLURAL_HEAD.test(plainTitle) && !/^mga\s/i.test(plainTitle) && wordsOf(n.term).length <= 5) addDef({ ...n, meaning: noEnd(withoutRefs(ss[0])), how: 'heading', good: 1.8, u: texts[0].u, sec: up || title });
      }
    }

    last = null;
    // "Examples: …" under the last of several cards on a slide speaks about the slide
    const foot = s.kids.length >= 2 ? s.kids.at(-1)! : null;
    if (foot && s.title && foot.u === s.kids[0].u && foot.pieces.length >= 2) { const p = foot.pieces.at(-1)!; const l = p.b.t === 'p' || p.b.t === 'li' ? labelled(p.b.text) : null; if (l && /^examples?$/i.test(l.label)) owner.set(p, title); }
    // go through the pieces; a line that ends with ":" opens a list
    let solving = false;
    let run: Line[] = [];
    const close = () => { if (run.length > 1) work(run, 'Example', sec); run = []; };
    for (let i = 0, seen = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (p.b.t === 'table') { table(p.b.rows, p.u, sec, title); continue; }
      if (p.b.t === 'math') { if (!solving) formula('', p.b.text, p.u, sec, title); else if (run.length) run.push({ t: p.b.text, u: p.u }); continue; }
      if (p.b.t === 'code' || p.b.t === 'pic') continue;
      const text = pieceText(p);
      atTop = seen < (inBook ? 1 : 4);
      if (seen++ < skip) continue;
      const sample = text.match(SAMPLE);
      if (sample && asksFor(sample[1]) && wordsOf(sample[1]).length >= 3) { close(); solving = true; run = [{ t: sample[1], u: p.u }]; at++; continue; }
      if (SOLVING.test(text)) solving = true;
      else if (solving && (AFTER_WORK.test(text) || (isTask(text) && wordsOf(text).length > 4) || (wordsOf(text).length >= 12 && !IN_WORK.test(text)))) { solving = false; close(); }
      if (solving) { if (run.length) run.push({ t: text, u: p.u }); at++; continue; }
      if (/:$/.test(text) && wordsOf(text).length <= 26) {
        const items: Piece[] = [];
        let j = i + 1;
        const depth = p.b.t === 'li' ? p.b.depth : -1;
        while (j < pieces.length) { const q = pieces[j]; if (q.b.t === 'li' && q.b.depth > depth) { items.push(q); j++; } else if (q.b.t === 'p' && !items.some((x) => x.b.t === 'li') && wordsOf(q.b.text).length <= 9 && !/:$/.test(q.b.text)) { items.push(q); j++; } else break; }
        const top = Math.min(...items.map((y) => (y.b.t === 'li' ? y.b.depth : 0)));
        list(noEnd(text), items.filter((x) => x.b.t !== 'li' || x.b.depth === top), sec, title);
      }
      at++;
      line(text, p.u, sec, owner.get(p) ?? title, 'keys' in p.b ? p.b.keys : undefined, p.b.t === 'li', allAspects, s.kind === 'glossary', up);
    }

    close();
    const near = texts.map((x) => x.t).join('\n').slice(0, 1800);
    for (const x of f.formulas) if (!x.near && x.sec === sec) x.near = near;

    // the whole part is a list of short items, or its smaller titles are the items
    const items = pieces.filter((p) => p.b.t === 'li' || p.b.t === 'p');
    const whole = s.title && items.length === pieces.length && items.length >= 3 && pluralName(plainTitle) && !allAspects && !texts.some((x) => /:$/.test(x.t)) && list('', items, sec, plainTitle);
    // "Phases of mitosis": 1. Prophase 2. Metaphase … followed by an explanation
    if (!whole && s.title && pluralName(plainTitle) && !allAspects) {
      const from = pieces.findIndex((p) => p.b.t === 'li');
      let to = from;
      while (to < pieces.length && pieces[to]?.b.t === 'li') to++;
      if (from >= 0 && from <= 1 && to - from >= 3 && !/:$/.test(pieceText(pieces[from - 1] ?? pieces[from]))) { const run = pieces.slice(from, to); const top = Math.min(...run.map((p) => (p.b.t === 'li' ? p.b.depth : 0))); list('', run.filter((p) => p.b.t === 'li' && p.b.depth === top), sec, plainTitle); }
    }
    const subs = s.kids.filter((k) => k.kind === 'normal' && k.title && !k.auto).map((k) => nameOf(k));
    if (s.title && subs.length >= 3 && subs.length <= 9 && subs.length >= s.kids.length - 1 && PLURAL_HEAD.test(plainTitle) && subs.every((x) => wordsOf(x).length <= 7 && !/\?$/.test(x))) f.lists.push({ stem: plainTitle, items: subs, ordered: /\b(?:steps|stages|phases)\b/i.test(plainTitle), u: s.u, sec: title });
    s.kids.forEach((k) => walk(k, title));
  };

  type Line = { t: string; u: number };
  const example = (s: Sec, up: string) => {
    const all: Line[] = [];
    const inner: Sec[] = [];
    const take = (x: Sec) => {
      for (const p of x.pieces) { if (used.has(p) || p.b.t === 'pic') continue; if (p.b.t === 'table') p.b.rows.forEach((r) => all.push({ t: r.filter(Boolean).join(': '), u: p.u })); else all.push({ t: p.b.text.trim(), u: p.u }); }
      x.kids.forEach((k) => { if (k.kind === 'example') { inner.push(k); return; } if (k.title && k.kind === 'normal') all.push({ t: `${nameOf(k)}:`, u: k.u }); take(k); });
    };
    take(s);
    if (all.length && !/^(?:directions?|instructions?|panuto)\b/i.test(all[0].t)) {
      // the same task again is a second example under the same title
      const first = all.findIndex((x) => asksFor(x.t));
      const again = first < 0 ? [] : all.flatMap((x, i) => (i > first && keyOf(x.t) === keyOf(all[first].t) ? [i - first] : []));
      const cuts = [0, ...again, all.length];
      for (let i = 0; i + 1 < cuts.length; i++) work(all.slice(cuts[i], cuts[i + 1]), nameOf(s), up);
    }
    inner.forEach((k) => example(k, up));
  };
  const work = (all: Line[], title: string, up: string) => {
    if (!all.length) return;
    // the problem goes on until the working starts
    let cut = all.slice(0, 4).findIndex((x) => asksFor(x.t)) + 1;
    if (cut > 0) {
      const data = (t: string) => t.length <= 90 && !/\p{Ll}{4,}/u.test(t.replace(/\b(?:grams?|moles?|atoms?|meters?|seconds?)\b/g, ''));
      while (cut < all.length && (/^given\b/i.test(all[cut].t) || ((/:$/.test(all[cut - 1].t) || (cut === 1 && /\b(?:structure|following|below|molecule|data|scores?|numbers|equation|expression|function|reaction)\b/i.test(all[0].t))) && data(all[cut].t)))) cut++;
    } else {
      cut = all.findIndex((x, i) => i > 0 && (/^(?:solution|given|step\s*1|answer|sol)\b/i.test(x.t) || isFormula(x.t) || /:$/.test(x.t)));
      if (cut < 0) cut = 1;
      if (/^given\b/i.test(all[0].t)) cut = Math.max(1, all.findIndex((x, i) => i > 0 && /[=≈→]/.test(x.t) && !/^(?:given|find|required|asked)\b/i.test(x.t)));
    }
    const problem = all.slice(0, cut).map((x) => x.t).join('\n');
    const steps = all.slice(cut).map((x) => x.t.replace(/^solution\s*:?\s*$/i, '')).filter(Boolean);
    if (wordsOf(problem).length < 3 && !steps.length) return;
    f.works.push({ title, problem, steps, u: all[0].u, sec: up });
  };

  secs.forEach((s) => walk(s, ''));
  f.defs = [...defs.values()];
  // labels in one part should be treated alike: "Weak acid + weak base: depends on relative strengths" next to short values
  const shortOf = new Map<string, number>();
  f.pairs.forEach((p) => { if (p.kind === 'short') shortOf.set(p.sec, (shortOf.get(p.sec) ?? 0) + 1); });
  f.defs = f.defs.filter((d) => { if (d.how !== 'label' || d.good >= 3 || wordsOf(d.meaning).length > 6 || (shortOf.get(d.sec) ?? 0) < 2) return true; f.pairs.push({ a: d.term, b: d.meaning, u: d.u, sec: d.sec, kind: 'short' }); return false; });
  dedupe(f);
  return f;
}

function dedupe(f: Facts) {
  const once = <X,>(list: X[], key: (x: X) => string) => { const seen = new Set<string>(); return list.filter((x) => { const k = key(x); if (!k || seen.has(k)) return false; seen.add(k); return true; }); };
  const word = (x: string) => /\p{L}{2}/u.test(x.replace(/\b\d+(?:st|nd|rd|th)\b/g, ''));
  f.pairs = once(f.pairs.filter((p) => (word(p.a) || word(p.b)) && keyOf(p.a) !== keyOf(p.b) && !(p.kind === 'short' && goesRound(p.a, p.b)) && !(p.kind === 'short' && !word(p.b) && /^\W*$/.test(p.b))), (p) => (p.kind === 'year' ? `${keyOf(p.a)}|${keyOf(p.b)}` : `${keyOf(p.a)}|${p.sec}`));
  f.stmts = once(f.stmts, (s) => keyOf(s.text));
  f.lists = once(f.lists, (l) => l.items.map(keyOf).sort().join('|'));
  f.asks = once(f.asks, (a) => keyOf(a.q));
  f.aspects = once(f.aspects, (a) => `${keyOf(a.thing)}|${keyOf(a.label)}|${keyOf(a.text)}`);
}
