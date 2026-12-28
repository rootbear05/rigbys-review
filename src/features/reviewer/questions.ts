// Turns the facts of a file into practice questions of every type the app has. Each question says why its answer is
// right and what the wrong choices mean, and points to the page it came from. Nothing is made up: wrong choices are
// other things from the same file, and a false statement is a true one with a single part changed.
import type { Card, FoundQuestion } from '@/features/importer/types';
import type { Difficulty, QuestionData, QuestionType } from '@/types';
import { normalizeText, randInt, rng, shuffle } from '@/utils';
import { slips } from '@/utils/words';
import { articles, bare, flip, hashOf, hasVerb, isInstruction, isOwned, keyOf, lowFirst, noEnd, putName, remember, sentencesOf, shorten, singular, STOP, topWords, upFirst, wordsOf, type Lexicon } from './language';
import { apart, around, choose, content, finder, inside, isMany, mixed, names, NEAR, notJoined, overlap, plain, shapeOf, strongest, termRe, wholeName, type Opt } from './likeness';
import { asksFor, isTerm, noFacts, PLURAL_HEAD, pluralName, type Aspect, type AskFact, type Def, type Facts, type FormulaFact, type ListFact, type Pair, type Shown, type Stmt, type TableFact, type WorkFact } from './facts';
import type { Concept } from './concepts';
import { hasSign } from '@/utils/cuts';
import { formulaProblem, lookalikes, readFormula, type Formula } from './formulas';
import { asks, oneNumber, pair, variants, type Given } from './quiz';

export interface Made {
  /** stays the same when the file is read again, so progress is kept */
  key: string;
  /** questions about the same fact share this, so one quiz does not ask it twice */
  fact: string;
  type: QuestionType;
  difficulty: Difficulty;
  prompt: string;
  data: QuestionData;
  explanation: string;
  solution: string[];
  formula: string;
  u: number | null;
  /** came from a quiz or a card in the file: always kept */
  own?: boolean;
}
export interface SubInput { name: string; facts: Facts; cards: Card[]; given: Given[]; formulas: Formula[]; /** its first and last page */ from?: number; to?: number }
export interface QCtx { title: string; lex: Lexicon; /** the file is written in Filipino */ fil: boolean; /** the file with the answer key, when it is another one */ keyFrom?: string; /** the terms the file is about */ concepts?: Concept[] }

const MAX_PER_SUB = 60;

// ---------- wording ----------
const EN = {
  ident: 'What is being described?', identAbout: (a: string) => `Which one is it? Its ${a}:`,
  mcTerm: 'Which term matches this description?', mcTermAbout: (a: string) => `Which one has ${isMany(a) ? 'these' : 'this'} ${a}?`,
  mcMeaning: (t: string) => `Which of these describes ${t}?`, mcAbout: (a: string, t: string) => `What ${isMany(a) ? 'are' : 'is'} the ${a} of ${t}?`,
  tf: (t: string, m: string) => `${upFirst(t)}: ${m}.`, tfAbout: (a: string, t: string, m: string) => `The ${a} of ${t}: ${m}.`,
  fill: (m: string) => `___: ${m}.`, short: (t: string) => `In your own words, what does ${t} mean?`,
  match: 'Match each term with its description.', matchPair: 'Match the pairs.', matchYear: 'Match each date with what happened.',
  others: 'The other choices:', also: 'Also called', isTrue: 'True.', isFalse: 'False.', describes: (a: string, b: string) => `That describes ${a}, not ${b}.`,
  partOf: (s: string) => `This is said in the part ${s}.`, notWord: (r: string, w: string) => `The file says “${r}”, not “${w}”.`, fileSays: 'The file says:',
  year: 'When did this happen?', yearFill: (b: string) => `Give the date or year: ${b}.`, event: (a: string) => `What is linked to ${a}?`,
  goes: (a: string, s: string) => `${s ? `${s}: what` : 'What'} goes with ${a}?`, stands: (a: string) => `What does ${a} stand for?`,
  about: (a: string) => `What is ${a} about?`, which: (k: string, b: string) => `Which ${k} is about ${b}?`,
  after: (x: string, s: string) => `${s}: what comes right after ${x}?`,
  all: (s: string, i: string) => `${upFirst(s)}: ${i}.`, formula: (n: string) => `Which formula is correct for ${n}?`, sym: (v: string, f: string) => `In ${f}, what does ${v} stand for?`,
  fits: 'Which one does this fit?', given: (r: string, h: string) => `What does the table give for ${r} under ${h}?`,
  of: (h: string, r: string) => (NOT_NOUN.test(h) ? `${r}: ${h}?` : `What ${isMany(h) ? 'are' : 'is'} the ${h} of ${r}?`), whichRow: (h: string, c: string, v: string) => (NOT_NOUN.test(c) ? `Which ${h} fits? ${upFirst(c)}: ${v}` : `Which ${h} has ${isMany(c) ? 'these' : 'this'} ${c}: ${v}?`),
  statement: (l: string, t: string) => `${upFirst(t)}: which of these is said about ${l}?`, model: 'Compare with what the file says:', card: 'From your cards.', keySays: 'The answer key in your file gives:', fromFile: 'From your file:',
  completes: 'Which term completes the sentence?', formulaName: 'What does this formula show?', formulaOf: (t: string) => `Which formula belongs to ${t}?`,
  goesOn: 'Which formula completes the sentence?', leads: 'Which description belongs to this formula?',
};
const FIL: typeof EN = {
  ident: 'Ano ang inilalarawan?', identAbout: (a) => `Tukuyin batay sa ${a}:`,
  mcTerm: 'Alin ang tinutukoy nito?', mcTermAbout: (a) => `Alin ang may ganitong ${a}?`,
  mcMeaning: (t) => `Alin ang naglalarawan sa ${t}?`, mcAbout: (a, t) => `Ano ang ${a} ng ${t}?`,
  tf: (t, m) => `${upFirst(t)}: ${m}.`, tfAbout: (a, t, m) => `Ang ${a} ng ${t}: ${m}.`,
  fill: (m) => `___: ${m}.`, short: (t) => `Sa sariling salita, ano ang ibig sabihin ng ${t}?`,
  match: 'Pagtapatin ang salita at ang kahulugan nito.', matchPair: 'Pagtapatin ang magkaugnay.', matchYear: 'Pagtapatin ang petsa at ang nangyari.',
  others: 'Ang iba pang pagpipilian:', also: 'Tinatawag ding', isTrue: 'Tama.', isFalse: 'Mali.', describes: (a, b) => `Inilalarawan nito ang ${a}, hindi ang ${b}.`,
  partOf: (s) => `Sinasabi ito sa bahaging ${s}.`, notWord: (r, w) => `Ang nasa file ay “${r}”, hindi “${w}”.`, fileSays: 'Ayon sa file:',
  year: 'Kailan ito nangyari?', yearFill: (b) => `Ibigay ang petsa o taon: ${b}.`, event: (a) => `Ano ang kaugnay ng ${a}?`,
  goes: (a, s) => `${s ? `${s}: ano` : 'Ano'} ang kapares ng ${a}?`, stands: (a) => `Ano ang ibig sabihin ng ${a}?`,
  about: (a) => `Tungkol saan ang ${a}?`, which: (k, b) => `Aling ${k} ang tungkol sa ${b}?`,
  after: (x, s) => `${s}: ano ang kasunod ng ${x}?`,
  all: (s, i) => `${upFirst(s)}: ${i}.`, formula: (n) => `Alin ang tamang pormula para sa ${n}?`, sym: (v, f) => `Sa ${f}, ano ang kahulugan ng ${v}?`,
  fits: 'Alin ang tinutukoy nito?', given: (r, h) => `Ano ang nakasaad para sa ${r} sa ilalim ng ${h}?`,
  of: (h, r) => `Ano ang ${h} ng ${r}?`, whichRow: (h, c, v) => `Aling ${h} ang may ganitong ${c}: ${v}?`,
  statement: (l, t) => `${upFirst(t)}: alin ang sinasabi tungkol sa ${l}?`, model: 'Ihambing sa sinasabi ng file:', card: 'Mula sa iyong mga kard.', keySays: 'Ayon sa susi sa pagwawasto:', fromFile: 'Mula sa iyong file:',
  completes: 'Aling salita ang bubuo sa pangungusap?', formulaName: 'Ano ang ipinapakita ng pormulang ito?', formulaOf: (t) => `Aling pormula ang para sa ${t}?`,
  goesOn: 'Aling pormula ang bubuo sa pangungusap?', leads: 'Aling paglalarawan ang para sa pormulang ito?',
};
const NOT_NOUN = /^(?:what|how|when|where|why|who|which|can|does|is|are|has|have|made|used|found|written|discovered|invented|known|ano|paano|kailan|saan|bakit|sino)\b/i;
const quote = (t: string) => `“${t}”`;
const NATION = /^(?:english|spanish|filipino|tagalog|french|german|latin|greek|japanese|chinese|korean|italian|arabic|russian|portuguese|roman|american|european|asian|philippine|bisaya|cebuano|ilocano|ilokano|hiligaynon|mandarin|hebrew|hindi|malay|dutch|god|iupac|si)\b/i;
/** "Function" → "function", but "Spanish" and "DNA shape" stay */
const COMMON = /^(?:common|main|major|typical|general|basic|key|other|special|physical|chemical|first|second|total|average|number|type|kind|name|date|year|place|size|color|shape|cause|effect|reason|result|purpose|function|use|example|definition|meaning|description|location|structure|formula|symbol|unit|value|role|feature|class|side|nursing|data|cell|melting|boiling|electrical|mechanical|thermal|student)$/i;
const labelLow = (s: string, lex: Lexicon) => (/^\p{Lu}\p{Ll}+/u.test(s) && !NATION.test(s) && (COMMON.test(wordsOf(s)[0]) || !lex.proper.has(bare(wordsOf(s)[0]))) ? s[0].toLowerCase() + s.slice(1) : s);

// ---------- likeness ----------
/** words of a solution that say nothing about the subject */
/** headings that do not tell what a sentence is about */
const NO_HELP = /^(?:(?:an?|the|some|more|further) )?(?:examples?|introduction|overview|summary|proofs?|theory|strategy|formalism|discussion|remarks?|notes?|background|general formulation|applications?|problems?|exercises?|methods?|results?|conclusions?|review|lesson|objectives?)$/i;
const FILLER = /^(?:solutions?|answers?|given|based|written|write|writing|form|obvious|going|find|finding|another|could|note|now|let|since|hence|then|need|needed|show|shown|says?|values?|numbers?|similar\w*|result\w*|equals?|true|false|follow\w*|start\w*|continue|trying|means|says|look|seen|take|give|gives|gave|got|have|here|well)$/i;
/** a task about a picture or a table that is not part of the question */
const NEEDS_MORE = /\b(?:complete|fill in|fill out|copy)\s+the\s+(?:\w+\s+)?(?:table|chart|diagram|figure|map|graph)\b|\b(?:figures?|diagram|graph|table|picture|illustration|map|chart|image)\s+(?:above|below|shown|at the|on the (?:left|right|next))\b/i;
/** "the congruence", "the + or - operator" with nothing that tells which one */
const UNNAMED = /\b(?:the|each|these|this|both|given)\s+(?:\S+\s){0,3}?(?:congruences?|expressions?|equations?|operat(?:or|ion)s?|functions?|numbers?|statements?|sentences?|items?|problems?|integrals?|derivatives?|limits?|triangles?|figures?|graphs?|data|tables?|sets?|reactions?|compounds?|molecules?|structures?|systems?|terms?|words?|fractions?|polynomials?|inequalit(?:y|ies)|matri(?:x|ces)|vectors?)\s*(?:is|are|true|or|and|not|using|by|below|if|\W)*(?:\w+\W*){0,3}$/i;
/** the description without its own answer in it */
function hide(meaning: string, d: { term: string; aliases: string[] }): { text: string; hidden: boolean } {
  let text = meaning;
  const small = meaning.toLowerCase();
  for (const n of [d.term, ...d.aliases].filter((x) => x.length > 1).sort((a, b) => b.length - a.length)) if (names(n, meaning, small)) text = text.replace(termRe(n), '____');
  return { text, hidden: text !== meaning };
}
const say = (s: string) => upFirst(noEnd(s));
const typed = (t: string) => wordsOf(t).length <= 5 && t.length <= 46 && !/[=→⇌<>{}|\\]/.test(t) && !hasSign(t);
/** a value short enough to be typed the same way by anyone */
const brief = (t: string) => typed(t) && (wordsOf(t).length <= 3 || t.length <= 26);
const YEARS = /\b(1[0-9]\d\d|20\d\d)\b/g;

// ---------- one file ----------
export function makeQuestions(subs: SubInput[], ctx: QCtx): Made[][] {
  const W = ctx.fil ? FIL : EN;
  const { lex } = ctx;
  const low = (s: string) => lowFirst(s, lex);
  const label = (s: string) => labelLow(s, lex);

  // everything the file can offer as a wrong choice
  const defs = subs.flatMap((s, i) => s.facts.defs.map((d) => ({ d, sub: i })));
  const meaningOfTerm = new Map(defs.map(({ d }) => [plain(d.term), d]));
  const cased = (d: Def) => (d.how !== 'sentence' && /^[a-z]/.test(d.term) ? d.term : say(d.term));
  const termPool: Opt[] = defs.map(({ d, sub }) => ({ text: cased(d), why: d.meaning, sub, sec: d.sec }));
  const extraTerms: Opt[] = subs.flatMap((s, i) => [...s.facts.lists.flatMap((l) => l.items.filter((x) => isTerm(x) && wordsOf(x).length <= 4).map((x) => ({ text: say(x), sub: i, sec: l.sec }))), ...s.facts.pairs.filter((p) => p.kind === 'short' && isTerm(p.a) && !hasVerb(p.a)).map((p) => ({ text: say(p.a), sub: i, sec: p.sec }))]).filter((o) => !meaningOfTerm.has(plain(o.text)));
  /** the other terms of the file, each at home in the part that names it first */
  const concepts = ctx.concepts ?? [];
  const homeOf = (u: number) => { const i = subs.findIndex((s) => u >= (s.from ?? 1) && u <= (s.to ?? 0)); return i < 0 ? 0 : i; };
  const conceptPool: Opt[] = concepts.map((c) => ({ text: c.name, sub: homeOf(c.u), sec: '' })).sort((a, b) => a.sub - b.sub);
  const knownAs = new Map(concepts.map((c) => [plain(c.name), c]));
  const meaningPool: Opt[] = defs.map(({ d, sub }) => ({ text: say(d.meaning), why: d.term, sub, sec: d.sec }));
  const allLists = subs.flatMap((s, i) => s.facts.lists.map((l) => ({ l, sub: i })));
  const placeOf = new Map<Def | ListFact, number>([...defs.map(({ d }, i): [Def, number] => [d, i]), ...allLists.map(({ l }, i): [ListFact, number] => [l, i])]);
  /** where a part of the file begins in a list that follows its order */
  const startOf = (list: { sub: number }[]) => { const at = new Map<number, number>(); list.forEach((x, i) => { if (!at.has(x.sub)) at.set(x.sub, i); }); return (sub: number) => { for (let k = sub; k >= 0; k--) { const i = at.get(k); if (i !== undefined) return i; } return 0; }; };
  const termsFrom = startOf(termPool), extrasFrom = startOf(extraTerms), conceptsFrom = startOf(conceptPool);
  /** wrong choices for a term of a sentence: other terms of the same form that the sentence does not name */
  const standIns = (word: string, s: string, sub: number, seed: number, n = 3): Opt[] => {
    const small = s.toLowerCase(), own = content(word), shape = shapeOf(word);
    const bad = (o: Opt) => inside(o.text, word) || names(o.text, s, small) || overlap(own, content(o.text)) > 0.5;
    const fit = around(conceptPool, conceptsFrom(sub), 160).filter((o) => shapeOf(o.text).many === shape.many && /^\p{Lu}/u.test(o.text) === /^\p{Lu}/u.test(word) && apart(shape, shapeOf(o.text)) < 1.6);
    // "the ____" with "Rayleigh’s formula" among the choices would give the answer away
    const alike = fit.filter((o) => isOwned(o.text) === isOwned(word) && !bad(o));
    return choose({ text: word, sub, sec: '' }, alike.length >= n ? alike : fit, n, seed, bad);
  };
  /** what can stand next to each other: pairs of one kind (short ones: of one part), aspects with one name or of one thing */
  const grouped = <T,>(list: T[], key: (x: T) => string) => { const m = new Map<string, { list: T[]; at: Map<T, number> }>(); for (const x of list) { const k = key(x), g: { list: T[]; at: Map<T, number> } = m.get(k) ?? { list: [], at: new Map() }; g.at.set(x, g.list.length); g.list.push(x); m.set(k, g); } return (x: T): T[] => { const g = m.get(key(x)); return g ? around(g.list, g.at.get(x) ?? 0) : []; }; };
  const pairsLike = grouped(subs.flatMap((s) => s.facts.pairs), (p) => (p.kind === 'short' ? `short|${p.sec}` : p.kind));
  const allAspects = subs.flatMap((s) => s.facts.aspects);
  const sameLabel = grouped(allAspects, (a) => keyOf(a.label)), sameThing = grouped(allAspects, (a) => keyOf(a.thing));

  /** Terms whose descriptions say nearly the same (more than 85% of the shorter one). Two such texts share one of the rarest words, so only those are compared. */
  const twins = new Set<Def>();
  {
    const uses = new Map<string, { d: Def; words: ReadonlySet<string> }[]>();
    const all = defs.map(({ d }) => ({ d, words: content(d.meaning) }));
    for (const x of all) for (const w of x.words) { const l = uses.get(w); if (l) l.push(x); else uses.set(w, [x]); }
    for (const x of all) {
      const rare = [...x.words].sort((a, b) => uses.get(a)!.length - uses.get(b)!.length).slice(0, Math.floor(x.words.size * 0.15) + 1);
      for (const w of rare) { const same = uses.get(w)!; for (const y of around(same, same.length > NEAR ? same.indexOf(x) : 0)) if (y.d !== x.d && y.words.size >= x.words.size && plain(y.d.term) !== plain(x.d.term) && overlap(x.words, y.words) > 0.85) { twins.add(x.d); twins.add(y.d); } }
    }
  }

  /** true and false statements are kept in balance */
  let yes = 0, no = 0;
  const wantFalse = () => no <= yes;
  const tally = (v: boolean) => { if (v) yes++; else no++; };

  const make = (type: QuestionType, fact: string, difficulty: Difficulty, prompt: string, data: QuestionData, explanation: string, u: number | null, more: Partial<Made> = {}): Made =>
    ({ key: hashOf(`${type}|${more.key ?? fact}`).toString(36) + hashOf(`${fact}|${more.key ?? ''}|${type}`).toString(36), fact: hashOf(fact).toString(36), type, difficulty, prompt: prompt.trim(), data, explanation, solution: more.solution ?? [], formula: more.formula ?? '', u, ...(more.own ? { own: true } : {}) });
  const others = (list: Opt[], join = ': ') => { const known = list.filter((o) => o.why); return known.length ? `\n${W.others}\n${known.map((o) => `• ${o.text}${join}${shorten(low(noEnd(o.why!)), 150)}`).join('\n')}` : ''; };
  const defLine = (d: Def) => `${cased(d)}: ${noEnd(d.meaning)}.${d.aliases.length ? ` (${W.also}: ${d.aliases.join(', ')}.)` : ''}`;

  // ---------- terms and meanings ----------
  const fromDef = (d: Def, sub: number, turn: number): Made[] => {
    const out: Made[] = [];
    const fact = `def|${plain(d.term)}|${keyOf(d.meaning).slice(0, 80)}`;
    const seed = hashOf(fact);
    const about = d.about && wordsOf(d.about).length <= 3 && !/\d/.test(d.about) ? label(d.about) : '';
    const { text: safe, hidden } = hide(d.meaning, d);
    const term = cased(d), inText = low(d.term);
    const mine = content(d.meaning), small = d.meaning.toLowerCase();
    const clash = (o: Opt) => inside(o.text, d.term) || d.aliases.some((a) => inside(a, o.text)) || names(o.text, d.meaning, small) || (!!o.why && overlap(mine, content(o.why)) > 0.6);
    const at = placeOf.get(d) ?? 0;
    const long = safe.length > 230 ? shorten(safe, 210) : safe;
    const accept = [...new Set([...d.aliases, singular(d.term), d.term.replace(/\([^)]*\)/g, '').trim()].filter((x) => x && x !== d.term))];
    const usable = !twins.has(d) && wordsOf(safe.replace(/____/g, '')).length >= 2;
    const wrongTerms = choose({ text: term, sub, sec: d.sec }, around(termPool, at), 3, seed, clash);
    if (wrongTerms.length < 3) wrongTerms.push(...choose({ text: term, sub, sec: d.sec }, around(extraTerms, extrasFrom(sub)), 3 - wrongTerms.length, seed, (o) => clash(o) || wrongTerms.some((x) => inside(x.text, o.text))));
    if (wrongTerms.length < 3) wrongTerms.push(...choose({ text: term, sub, sec: d.sec }, around(conceptPool, conceptsFrom(sub), 160).map((o) => ({ ...o, text: say(o.text) })), 3 - wrongTerms.length, seed, (o) => clash(o) || wrongTerms.some((x) => inside(x.text, o.text))));

    if (usable && d.good >= 2 && typed(d.term)) out.push(make('identification', fact, d.good >= 2.5 ? 'medium' : 'hard', `${about ? W.identAbout(about) : W.ident}\n${say(long)}.`, { answer: term, accept }, defLine(d), d.u));
    if (usable && wrongTerms.length >= 2) {
      const m = mixed(term, wrongTerms.map((o) => o.text), seed);
      out.push(make('multiple_choice', fact, 'easy', `${about ? W.mcTermAbout(about) : W.mcTerm}\n${say(long)}.`, m, defLine(d) + others(wrongTerms), d.u, { key: `${fact}|term` }));
    }
    if (!hidden && d.meaning.length <= 170 && wordsOf(d.meaning).length >= 3) {
      const meanings = around(meaningPool, at);
      const same = about ? meanings.filter((o) => { const x = meaningOfTerm.get(plain(o.why!)); return x?.about && label(x.about) === about; }) : meanings;
      const wrong = choose({ text: say(d.meaning), sub, sec: d.sec }, same.length > 3 ? same : meanings, 3, seed + 1, (o) => o.text.length > 190 || inside(o.why!, d.term) || overlap(mine, content(o.text)) > 0.6 || names(d.term, o.text) || names(o.why!, o.text));
      if (wrong.length >= 2) out.push(make('multiple_choice', fact, 'medium', about ? W.mcAbout(about, quote(inText)) : W.mcMeaning(quote(inText)), mixed(say(d.meaning), wrong.map((o) => o.text), seed + 1), `${defLine(d)}\n${W.others}\n${wrong.map((o) => `• ${shorten(o.text, 110)} → ${o.why}`).join('\n')}`, d.u, { key: `${fact}|meaning` }));
    }
    // a statement to judge: the sentence of the file, or the description with the name in front
    const own = d.said && wordsOf(d.said).length <= 34 && names(d.term, d.said) ? d.said : '';
    const article = !!own && [...own.matchAll(termRe(d.term))].some((m) => /\b(?:the|an?)\s+$/i.test(own.slice(0, m.index)));
    // a wrong name has to be believable: from the same part, of the same sort ("ground state", "excited state"), or from a small file
    const sort = (t: string) => wordsOf(plain(t).replace(/ (?:of|in|for|to|with|from|by|on) .*$/, '')).at(-1);
    const near = wrongTerms.filter((o) => o.why && (termPool.length < 24 || o.sub === sub || sort(o.text) === sort(d.term)));
    const swap = near.find((o) => isMany(o.text) === isMany(d.term) && !/,/.test(o.text)) ?? (own ? undefined : near[0]);
    const stated = (t: string) => (own && (!article || plain(t) === plain(d.term)) ? upFirst(noEnd(own.replace(termRe(d.term), (x, at: number) => (at < 4 && /^\p{Lu}/u.test(x) ? upFirst(t) : low(t))))) + '.' : about ? W.tfAbout(about, quote(low(t)), noEnd(d.meaning)) : W.tf(upFirst(t), low(noEnd(d.meaning))));
    const once = !own || (own.match(termRe(d.term)) ?? []).length === 1;
    if (!hidden || own) {
      const lie = !!swap && once && wantFalse();
      tally(!lie);
      out.push(make('true_false', fact, 'easy', lie ? articles(stated(swap!.text)) : own ? upFirst(noEnd(own)) + '.' : stated(d.term), { answer: !lie }, lie ? `${W.isFalse} ${W.describes(quote(inText), quote(low(swap!.text)))}\n• ${defLine(d)}\n• ${swap!.text}: ${noEnd(swap!.why!)}.` : `${W.isTrue} ${defLine(d)}`, d.u));
    }
    if (d.good >= 2 && typed(d.term) && once && (own || !hidden)) {
      const lie = !!swap && (seed & 1) === 1;
      const shown = low(lie ? swap!.text : d.term);
      const prompt = articles(lie ? stated(swap!.text) : own ? upFirst(noEnd(own)) + '.' : stated(d.term));
      const found = prompt.toLowerCase().indexOf(shown.toLowerCase());
      if (found >= 0) out.push(make('modified_true_false', fact, 'medium', prompt, { answer: !lie, underlined: prompt.slice(found, found + shown.length), ...(lie ? { correction: inText, accept: [...accept, d.term] } : {}) } as QuestionData, lie ? `${W.describes(quote(inText), quote(shown))}\n• ${defLine(d)}\n• ${swap!.text}: ${noEnd(swap!.why!)}.` : defLine(d), d.u));
    }
    if (d.good >= 2 && typed(d.term) && usable) {
      const asSaid = own && once ? own.match(termRe(d.term))?.[0] ?? d.term : d.term;
      const prompt = own && once ? upFirst(noEnd(own.replace(termRe(d.term), '___'))) + '.' : W.fill(low(noEnd(safe.length > 200 ? shorten(safe, 190) : safe)).replace(/_{4}/g, '…'));
      out.push(make('fill_blank', fact, 'medium', prompt, { blanks: [[...new Set([asSaid, d.term, ...accept])]] }, defLine(d), d.u));
    }
    if (d.good >= 2.5 && wordsOf(d.meaning).length >= 7) {
      const keywords = topWords(d.meaning, lex, 5).filter((w) => !names(w, d.term));
      if (keywords.length >= 3) out.push(make('short_answer', fact, 'hard', W.short(quote(inText)), { keywords, minKeywords: 2, model: defLine(d) }, `${W.model} ${defLine(d)}`, d.u));
    }
    // every fact starts with another type, so a quiz shows all of them
    const k = turn % Math.max(1, out.length);
    return [...out.slice(k), ...out.slice(0, k)];
  };

  // ---------- "1935 → Commonwealth Constitution", "Article III → Bill of Rights", "gato → cat" ----------
  const fromPair = (p: Pair, turn: number): Made[] => {
    const out: Made[] = [];
    const fact = `pair|${p.kind}|${keyOf(p.a)}|${keyOf(p.b).slice(0, 80)}|${p.kind === 'short' ? keyOf(p.sec) : ''}`;
    const seed = hashOf(fact);
    const kin = pairsLike(p).filter((x) => x !== p).map((x) => ({ p: x }));
    const line = `${p.a} → ${noEnd(p.b)}.`;
    const same = (x: string, y: string) => keyOf(x) === keyOf(y);
    if (p.kind === 'year') {
      const years = kin.filter((x) => !same(x.p.a, p.a));
      const when = [...new Set(p.a.match(YEARS) ?? [])];
      const event = say(p.b).replace(YEARS, (y) => (when.includes(y) ? '____' : y));
      // "In 1935": two things in one year cannot be told apart by the year alone
      const alone = !kin.some((x) => same(x.p.a, p.a));
      const wrongY = shuffle([...new Set(years.map((x) => x.p.a))], rng(seed)).slice(0, 3);
      for (let i = 1; wrongY.length < 3 && when.length === 1 && i < 12; i++) { const y = p.a.replace(when[0], String(Number(when[0]) + [3, -2, 7, -5, 11, -9, 4, -4, 6, -7, 2][i - 1])); if (!wrongY.includes(y) && !same(y, p.a)) wrongY.push(y); }
      if (event.length <= 230) {
        if (wrongY.length >= 2) out.push(make('multiple_choice', fact, 'easy', `${W.year}\n${event}.`, mixed(p.a, wrongY, seed), `${line}${years.length ? `\n${W.others}\n${wrongY.map((y) => { const e = years.find((x) => x.p.a === y); return e ? `• ${y}: ${noEnd(shorten(e.p.b, 110))}` : ''; }).filter(Boolean).join('\n')}` : ''}`, p.u, { key: `${fact}|when` }));
        const y1 = when.length === 1 ? when[0] : p.a;
        out.push(make('identification', fact, 'medium', W.yearFill(noEnd(event)), { answer: y1, accept: [p.a, ...(when.length === 1 ? [] : [when.join('-'), when.join(' to ')])].filter((x) => x && x !== y1) }, line, p.u));
      }
      if (alone) {
        const wrong = shuffle(years, rng(seed + 1)).filter((x) => x.p.b.length < 200).slice(0, 3);
        if (wrong.length >= 2) out.push(make('multiple_choice', fact, 'medium', W.event(p.a), mixed(say(p.b), wrong.map((x) => say(x.p.b)), seed + 1), `${line}\n${W.others}\n${wrong.map((x) => `• ${say(shorten(x.p.b, 110))} → ${x.p.a}`).join('\n')}`, p.u, { key: `${fact}|what` }));
      }
      if (event.length <= 200) { const lie = wantFalse() && wrongY.length > 0; tally(!lie); out.push(make('true_false', fact, 'easy', `${lie ? wrongY[0] : p.a}: ${event}.`, { answer: !lie }, lie ? `${W.isFalse} ${line}` : `${W.isTrue} ${line}`, p.u)); }
    } else if (p.kind === 'letters') {
      out.push(make('identification', fact, 'medium', W.stands(quote(p.a)), { answer: p.b, accept: [] }, line, p.u));
      const wrong = kin.filter((x) => !same(x.p.b, p.b)).map((x) => x.p.b).slice(0, 3);
      if (wrong.length >= 2) out.push(make('multiple_choice', fact, 'easy', W.stands(quote(p.a)), mixed(p.b, wrong, seed), line, p.u));
    } else if (p.kind === 'number') {
      const word = low(wordsOf(p.a)[0]).toLowerCase();
      const near = kin.filter((x) => low(wordsOf(x.p.a)[0]).toLowerCase() === word);
      const wrong = shuffle(near, rng(seed)).slice(0, 3);
      if (wrong.length >= 2) {
        out.push(make('multiple_choice', fact, 'easy', W.about(p.a), mixed(say(p.b), wrong.map((x) => say(x.p.b)), seed), `${line}\n${W.others}\n${wrong.map((x) => `• ${say(shorten(x.p.b, 110))} → ${x.p.a}`).join('\n')}`, p.u, { key: `${fact}|a` }));
        out.push(make('multiple_choice', fact, 'medium', W.which(word, quote(noEnd(p.b))), mixed(p.a, wrong.map((x) => x.p.a), seed + 1), line, p.u, { key: `${fact}|b` }));
      }
      if (brief(p.b)) out.push(make('identification', fact, 'medium', W.about(p.a), { answer: say(p.b), accept: variants(p.b).accept }, line, p.u));
      if (wrong.length) { const lie = wantFalse(); tally(!lie); out.push(make('true_false', fact, 'medium', `${p.a}: ${lie ? noEnd(wrong[0].p.b) : noEnd(p.b)}.`, { answer: !lie }, `${lie ? W.isFalse : W.isTrue} ${line}${lie ? ` ${wrong[0].p.a} → ${noEnd(wrong[0].p.b)}.` : ''}`, p.u)); }
    } else {
      // short facts: only things of the same part or table can stand next to each other
      const near = kin.filter((x) => x.p.sec === p.sec && (!p.heads || x.p.heads?.join() === p.heads.join()));
      const [ha, hb] = p.heads ?? ['', ''];
      const head = p.heads ? '' : p.sec;
      const ask = p.heads ? W.of(label(hb), quote(p.a)) : W.goes(quote(p.a), head);
      const clear = !near.some((x) => same(x.p.a, p.a));
      const wrongB = [...new Map(shuffle(near, rng(seed)).filter((x) => !same(x.p.b, p.b) && !inside(x.p.b, p.b)).map((x) => [keyOf(x.p.b), x])).values()].slice(0, 3);
      const others2 = wrongB.length ? `\n${W.others}\n${wrongB.map((x) => `• ${x.p.b} → ${x.p.a}`).join('\n')}` : '';
      if (clear && wrongB.length >= 2) out.push(make('multiple_choice', fact, 'easy', ask, mixed(say(p.b), wrongB.map((x) => say(x.p.b)), seed), line + others2, p.u, { key: `${fact}|b` }));
      if (clear && brief(p.b) && /\p{L}{2}|\d/u.test(p.b)) out.push(make('identification', fact, 'medium', ask, { answer: say(p.b), accept: variants(p.b).accept }, line, p.u, { key: `${fact}|b` }));
      const back = !near.some((x) => same(x.p.b, p.b));
      if (back && p.heads) {
        const wrongA = near.filter((x) => !same(x.p.a, p.a)).slice(0, 40);
        const w = shuffle(wrongA, rng(seed + 1)).slice(0, 3);
        const askA = W.whichRow(label(ha), label(hb), quote(p.b));
        if (w.length >= 2) out.push(make('multiple_choice', fact, 'medium', askA, mixed(say(p.a), w.map((x) => say(x.p.a)), seed + 1), `${line}\n${W.others}\n${w.map((x) => `• ${x.p.a} → ${x.p.b}`).join('\n')}`, p.u, { key: `${fact}|a` }));
        if (typed(p.a)) out.push(make('identification', fact, 'medium', askA, { answer: p.a, accept: variants(p.a).accept }, line, p.u, { key: `${fact}|a` }));
      }
      if (clear && wrongB.length) { const lie = wantFalse(); tally(!lie); out.push(make('true_false', fact, 'easy', `${head ? `${head}: ` : ''}${p.a} → ${lie ? noEnd(wrongB[0].p.b) : noEnd(p.b)}`, { answer: !lie }, `${lie ? W.isFalse : W.isTrue} ${line}${lie ? ` ${wrongB[0].p.a} → ${noEnd(wrongB[0].p.b)}.` : ''}`, p.u)); }
    }
    const k = turn % Math.max(1, out.length);
    return [...out.slice(k), ...out.slice(0, k)];
  };

  // ---------- "What is the significance of the 1935 Constitution?" ----------
  const NOUN = /^(?:functions?|purposes?|roles?|causes?|effects?|symptoms?|signs|treatments?|prevention|diagnosis|locations?|uses?|usage|importance|significance|advantages?|disadvantages?|benefits?|propert(?:y|ies)|characteristics?|features?|goals?|aims?|origins?|authors?|founder|capital|languages?|religion|scientific name|habitat|diet|unit|si unit|symbol|context|background|historical (?:context|background)|setting|structure|limitations?|legacy|impact|outcomes?|results?|status|demands?|leadership|government(?: structure| form)?|drafting|approval|ratification|inauguration|fate|legitimacy|controversy|replacement|occupation|occurrence|mechanism|behaviou?r|appearance|composition|classification|domain|range|period|amplitude|formula|equation|key (?:features?|provisions?|points?)|main (?:features?|purposes?|goals?)|class|side effects?|indications?|contraindications?|dosage|dose|route|nursing considerations?|adverse effects?|gamit|layunin|sanhi|epekto|bunga|may-akda|kahalagahan|katangian)$/i;
  const fromAspect = (a: Aspect, turn: number): Made[] => {
    const out: Made[] = [];
    const fact = `asp|${keyOf(a.thing)}|${keyOf(a.label)}|${keyOf(a.text).slice(0, 60)}`;
    const seed = hashOf(fact);
    const what = label(a.label);
    const line = `${upFirst(a.thing)} · ${what}: ${noEnd(a.text)}.`;
    if (/^(?:examples?|halimbawa)$/i.test(a.label)) {
      const ks = topWords(a.text, lex, 4);
      return ks.length ? [make('short_answer', fact, 'medium', `Give an example of ${low(a.thing)}.`, { keywords: ks, minKeywords: 1, model: noEnd(a.text) + '.' }, line, a.u)] : [];
    }
    const noun = NOUN.test(a.label);
    const ask = noun ? W.mcAbout(what, low(a.thing)) : W.statement(quote(a.label), a.thing);
    const mine = content(a.text);
    const fits = (x: Aspect) => overlap(mine, content(x.text)) < 0.6 && x.text.length <= 220;
    const kin = sameLabel(a).filter((x) => x !== a && keyOf(x.thing) !== keyOf(a.thing) && fits(x)).map((x) => ({ a: x }));
    const side = sameThing(a).filter((x) => x !== a && keyOf(x.label) !== keyOf(a.label) && fits(x)).map((x) => ({ a: x }));
    const wrong = [...shuffle(kin, rng(seed)), ...shuffle(side, rng(seed + 1))].slice(0, 3);
    const twice = sameThing(a).some((x) => x !== a && keyOf(x.label) === keyOf(a.label));
    const from = wrong.length ? `\n${W.others}\n${wrong.map((x) => `• ${say(shorten(x.a.text, 100))} → ${x.a.thing}, ${label(x.a.label)}`).join('\n')}` : '';
    if (wrong.length >= 2 && a.text.length <= 220) out.push(make('multiple_choice', fact, 'medium', ask, mixed(say(a.text), wrong.map((x) => say(x.a.text)), seed), line + from, a.u));
    // "GI bleeding, tinnitus": two or more things to name
    const parts = a.text.split(/\s*[,;]\s*(?:and\s+|at\s+)?|\s+and\s+/).map((x) => noEnd(x)).filter(Boolean);
    if (!twice && noun && parts.length >= 2 && parts.length <= 8 && !hasVerb(`x ${a.text}`) && parts.every((x) => wordsOf(x).length <= 4 && x.length <= 34)) out.push(make('enumeration', fact, 'medium', ask, { answers: parts.map(say) }, line, a.u));
    else if (!twice && brief(a.text) && !hasVerb(`x ${a.text}`)) out.push(make('identification', fact, 'medium', ask, { answer: say(a.text), accept: variants(a.text).accept }, line, a.u));
    else if (wordsOf(a.text).length >= 5) { const ks = topWords(a.text, lex, 5); if (ks.length >= 3) out.push(make('short_answer', fact, 'hard', noun ? ask : `${upFirst(a.thing)}: ${a.label}?`, { keywords: ks, minKeywords: 2, model: noEnd(a.text) + '.' }, `${W.model} ${line}`, a.u)); }
    // which of the things is it?
    const things = [...new Map(kin.map((x) => [keyOf(x.a.thing), x.a.thing])).values()];
    if (things.length >= 2 && a.text.length <= 230 && !things.some((t) => inside(t, a.thing)) && overlap(content(a.thing), mine) < 0.5) out.push(make('multiple_choice', fact, 'medium', `${noun ? W.mcTermAbout(what) : W.mcTerm}\n${say(a.text)}.`, mixed(upFirst(a.thing), shuffle(things, rng(seed + 2)).slice(0, 3).map(upFirst), seed + 2), line, a.u, { key: `${fact}|thing` }));
    if (kin.length && a.text.length <= 200) { const lie = wantFalse(); tally(!lie); const x = kin[seed % kin.length].a; out.push(make('true_false', fact, 'medium', `${upFirst(a.thing)}, ${what}: ${noEnd(lie ? x.text : a.text)}.`, { answer: !lie }, lie ? `${W.isFalse} ${W.describes(low(x.thing), low(a.thing))}\n• ${line}` : `${W.isTrue} ${line}`, a.u)); }
    const k = turn % Math.max(1, out.length);
    return [...out.slice(k), ...out.slice(0, k)];
  };

  // ---------- lists ----------
  /** "the types of rocks", but "Frankl’s sources of meaning" */
  /** "Kinds of Obligations" → "kinds of obligations", when the file also writes the words small */
  const soft = (t: string) => wordsOf(label(t)).map((w, i) => (i > 0 && /^\p{Lu}\p{Ll}{2,}/u.test(w) && lex.common.has(bare(w)) && !lex.proper.has(bare(w)) ? w[0].toLowerCase() + w.slice(1) : w)).join(' ');
  const theOf = (t: string) => (/^\S+['’]s?\s/.test(t) ? t : `the ${soft(t)}`);
  const listAsk = (l: ListFact, some: number | null): string => {
    const stem = noEnd(l.stem).replace(/\s+(?:are|is|include|includes)$/i, '');
    const bareStem = stem.replace(/^(?:the|ang)\s+/i, '');
    const n = some ? (ctx.fil ? `kahit ${some} ` : `at least ${some} `) : '';
    if (ctx.fil) return /^(?:mga|uri|bahagi|halimbawa)/i.test(bareStem) ? `Ibigay ang ${n}${low(bareStem)}.` : `${upFirst(stem)}: ibigay ang ${n || 'mga '}ito.`;
    if (/^examples?\s+of\b/i.test(bareStem)) return `Give ${some ? `${some} ` : ''}${soft(bareStem)}.`;
    if (PLURAL_HEAD.test(bareStem) && !hasVerb(bareStem.split(/\s+(?:that|which|who)\s/)[0])) return some ? `Name ${n}of ${theOf(bareStem)}.` : `What are ${theOf(bareStem)}?`;
    if (hasVerb(stem) || wordsOf(stem).length > 7) return `${upFirst(stem)}: name ${some ? `${n}of them` : 'them all'}.`;
    if (pluralName(bareStem)) return `Name ${some ? `${n}of ` : ''}${theOf(bareStem)}.`;
    return `${upFirst(stem)}${l.sec && !inside(l.sec, stem) ? ` (${l.sec})` : ''}: name ${some ? `${n}of ` : ''}what the file lists.`;
  };
  /** "Which of these is one of the types of rocks?" */
  const memberAsk = (l: ListFact, not: boolean): string => {
    const stem = noEnd(l.stem).replace(/\s+(?:are|is|include|includes)$/i, '');
    const bareStem = stem.replace(/^(?:the|ang)\s+/i, '');
    if (ctx.fil) return `${upFirst(stem)}: alin ang ${not ? 'HINDI ' : ''}kabilang?`;
    const is = not ? 'is NOT' : 'is';
    const eg = bareStem.match(/^examples?\s+of\s+(.+)$/i);
    if (eg) return `Which of these ${is} an example of ${soft(eg[1])}?`;
    if ((PLURAL_HEAD.test(bareStem) && !hasVerb(bareStem.split(/\s+(?:that|which|who)\s/)[0])) || (pluralName(bareStem) && !hasVerb(bareStem))) return `Which of these ${is} one of ${theOf(bareStem)}?`;
    if (hasVerb(stem) || wordsOf(stem).length > 7) return `${upFirst(stem)}. Which of these ${is} one of them?`;
    return `Which of these ${not ? 'does NOT belong' : 'belongs'} to “${upFirst(stem)}”${l.sec && !inside(l.sec, stem) ? ` (${l.sec})` : ''}?`;
  };
  const fromList = (l: ListFact, sub: number, turn: number): Made[] => {
    const out: Made[] = [];
    const fact = `list|${l.items.map(keyOf).sort().join('|').slice(0, 160)}`;
    const seed = hashOf(fact);
    const items = l.items.map(say);
    const title = l.sec && !inside(l.sec, l.stem) && wordsOf(l.stem).length <= 3 ? `${upFirst(noEnd(l.stem))} (${l.sec})` : upFirst(noEnd(l.stem));
    // whole sentences stand under each other
    const line = items.some((x) => wordsOf(x).length > 5) ? `${title}:\n${items.map((x, i) => `${l.ordered ? `${i + 1}.` : '•'} ${x}`).join('\n')}`
      : W.all(title, items.map((x, i) => (l.ordered ? `${i + 1}. ${x}` : x)).join(l.ordered || items.some((x) => x.includes(',')) ? '; ' : ', '));
    const short = items.every((x) => wordsOf(x).length <= 6 && x.length <= 52);
    if (short) {
      const some = items.length > 7 ? 5 : /^examples?\b/i.test(l.stem) && items.length > 3 ? 3 : null;
      out.push(make('enumeration', fact, items.length > 4 ? 'hard' : 'medium', l.ordered ? `${listAsk(l, null)}${ctx.fil ? ' (Sunod-sunod)' : ' (In order)'}` : listAsk(l, some), { answers: items, ...(l.ordered ? { ordered: true } : {}), ...(some ? { minRequired: some } : {}) }, line, l.u));
    } else { const ks = [...new Set(items.flatMap((x) => topWords(x, lex, 1)))].slice(0, 8); if (ks.length >= 3) out.push(make('short_answer', fact, 'hard', listAsk(l, null), { keywords: ks, minKeywords: Math.ceil(ks.length * 0.6), model: items.join('; ') + '.' }, line, l.u)); }
    // one that does not belong: taken from another list of the file
    const mine = new Set(items.map(plain));
    const foreign = around(allLists, placeOf.get(l) ?? 0, 120).filter((x) => x.l !== l && !x.l.items.some((y) => mine.has(plain(y)))).flatMap((x) => x.l.items.map((y) => ({ text: say(y), why: noEnd(x.l.stem), sub: x.sub, sec: x.l.sec }))).filter((o) => !items.some((y) => inside(y, o.text)));
    // (never something the same page tells about, or that is described with the words of the list)
    const stemWords = topWords(l.stem, lex, 6).map(singular);
    const near = (o: Opt) => o.sec === l.sec || stemWords.some((x) => ` ${keyOf(`${o.text} ${o.why ?? ''}`)} `.includes(` ${x}`));
    // a single word among whole sentences gives itself away
    const shapes = items.map(shapeOf);
    const like = (o: Opt, most: number) => shapes.some((k) => apart(k, shapeOf(o.text)) < most);
    const fit = foreign.filter((o) => like(o, 1.5));
    const pool = fit.length >= 3 ? fit : [...fit, ...around(termPool, termsFrom(sub)).filter((o) => !items.some((y) => inside(y, o.text)) && !inside(o.text, l.stem) && !near(o) && like(o, 1.2)).map((o) => ({ ...o, why: undefined }))];
    if (items.length >= 3) {
      const odd = choose({ text: items[seed % items.length], sub, sec: l.sec }, pool, 1, seed, () => false)[0];
      if (odd) out.push(make('multiple_choice', fact, 'medium', memberAsk(l, true), mixed(odd.text, shuffle(items, rng(seed)).slice(0, 3), seed), `${odd.text}${odd.why ? ` → ${odd.why}` : ''}.\n${line}`, l.u, { key: `${fact}|not` }));
      const one = items[(seed >>> 3) % items.length];
      const wrong = choose({ text: one, sub, sec: l.sec }, pool, 3, seed + 1, () => false);
      if (wrong.length >= 2) out.push(make('multiple_choice', fact, 'easy', memberAsk(l, false), mixed(one, wrong.map((o) => o.text), seed + 1), line, l.u, { key: `${fact}|one` }));
    }
    if (l.ordered && items.length >= 4) {
      const i = seed % (items.length - 1);
      const wrong = shuffle(items.filter((_, k) => k !== i && k !== i + 1), rng(seed + 2)).slice(0, 3);
      out.push(make('multiple_choice', fact, 'medium', W.after(quote(items[i]), title), mixed(items[i + 1], wrong, seed + 2), line, l.u, { key: `${fact}|next` }));
    }
    const k = turn % Math.max(1, out.length);
    return [...out.slice(k), ...out.slice(0, k)];
  };

  // ---------- sentences ----------
  const terms = [...new Set(defs.filter(({ d }) => d.good >= 2 && typed(d.term) && d.term.length > 3).map(({ d }) => d.term))];
  const termsIn = finder(terms), defsIn = finder(defs.map(({ d }) => d.term));
  const numberChange = (s: string, seed: number): { text: string; right: string; wrong: string } | null => {
    const years = [...s.matchAll(YEARS)];
    const r = rng(seed);
    if (years.length === 1) { const y = years[0]; const wrong = String(Number(y[0]) + (r() < 0.5 ? -1 : 1) * randInt(r, 3, 15)); return { text: s.slice(0, y.index) + wrong + s.slice(y.index + 4), right: y[0], wrong }; }
    const words = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'twelve'];
    const w = [...s.matchAll(/\b(?:two|three|four|five|six|seven|eight|nine|ten|twelve)\b/gi)];
    if (w.length === 1 && !years.length) { const at = words.indexOf(w[0][0].toLowerCase()); let k = at + (r() < 0.5 ? -1 : 1) * randInt(r, 1, 3); if (k < 0 || k === at) k = at + 2; k = Math.min(words.length - 1, k); if (k === at) return null; const wrong = /^[A-Z]/.test(w[0][0]) ? upFirst(words[k]) : words[k]; return { text: s.slice(0, w[0].index) + wrong + s.slice(w[0].index! + w[0][0].length), right: w[0][0], wrong }; }
    return null;
  };
  const fromStmt = (x: Stmt, sub: number, turn: number): Made[] => {
    const out: Made[] = [];
    const s = x.text;
    const fact = `say|${keyOf(s).slice(0, 120)}`;
    const seed = hashOf(fact);
    // the word worth remembering: one the file prints bold, a year, a defined term or a name
    const inIt = (t: string) => { if (!names(t, s)) return false; const hits = s.match(termRe(t)) ?? []; return hits.length === 1 && notJoined(s, s.search(termRe(t)), hits[0].length); };
    const year = [...s.matchAll(YEARS)];
    const bold = x.keys.find((k) => typed(k) && wordsOf(k).length <= 4 && inIt(k) && !STOP.has(bare(k)));
    const worth = (t: string) => { const c = knownAs.get(plain(t)); return (c?.strong ? 2 : 0) + Math.min(2, wordsOf(t).length) - Math.log2(1 + (c?.count ?? 1)) / 4; };
    const told = (x.terms ?? []).filter((t) => typed(t) && inIt(t) && wholeName(t, s)).sort((a, b) => worth(b) - worth(a))[0];
    const others3 = (w: string | undefined) => (w ? standIns(low(s.match(termRe(w))![0]), s, sub, seed + 5) : []);
    const asked = bold && isTerm(bold) ? bold : told, instead = others3(asked);
    /** the sentence with another term of the file in this place */
    const swapped = (): { text: string; right: string; wrong: string } | null => {
      if (!asked || !instead.length) return null;
      const right = s.match(termRe(asked))![0], at = s.search(termRe(asked)), other = at < 3 && /^\p{Lu}/u.test(right) ? upFirst(instead[0].text) : instead[0].text;
      return { text: putName(s, at, right.length, other), right, wrong: other };
    };
    const wrong = flip(s) ?? numberChange(s, seed) ?? swapped();
    const lie = !!wrong && wantFalse();
    const about = defsIn(s).map((i) => defs[i]).filter(({ d }) => d.good >= 2 && d.term.length > 3 && (lex.count.get(bare(wordsOf(d.term)[0])) ?? 0) <= 14 && termRe(d.term).test(s) && overlap(content(d.meaning), content(s)) < 0.7).sort((a, b) => b.d.term.length - a.d.term.length)[0]?.d;
    const more = about ? `\n• ${defLine(about)}` : '';
    tally(!lie);
    out.push(make('true_false', fact, 'easy', lie ? wrong!.text : s, { answer: !lie }, lie ? `${W.isFalse} ${W.notWord(wrong!.right, wrong!.wrong)}\n${s}${more}` : `${W.isTrue}${x.sec ? ` ${W.partOf(quote(x.sec))}` : ''}${more}`, x.u));
    if (wrong) { const no2 = (seed & 1) === 1; out.push(make('modified_true_false', fact, 'medium', no2 ? wrong.text : s, { answer: !no2, underlined: no2 ? wrong.wrong : wrong.right, ...(no2 ? { correction: wrong.right } : {}) }, no2 ? `${W.notWord(wrong.right, wrong.wrong)}\n${s}${more}` : `${x.sec ? W.partOf(quote(x.sec)) : W.fileSays + ' ' + s}${more}`, x.u)); }
    const term = termsIn(s).map((i) => terms[i]).filter((t) => t.length > 4 && inIt(t)).sort((a, b) => b.length - a.length)[0];
    const name = [...s.matchAll(/(?<=[\p{L},] )\p{Lu}[\p{L}'’-]{2,}(?: (?:(?:de|del|of|ng|y|dela|the) )?\p{Lu}[\p{L}'’-]+){1,3}/gu)].map((m) => m[0]).find((n) => inIt(n) && wordsOf(n).length <= 4);
    const word = bold ?? (year.length === 1 ? year[0][0] : undefined) ?? told ?? term ?? name;
    if (word && !(wordsOf(s).length - wordsOf(word).length < 4)) out.push(make('fill_blank', fact, 'medium', s.replace(termRe(word), '___'), { blanks: [[...new Set([s.match(termRe(word))![0], word, singular(word)])]] }, s, x.u));
    if (asked && instead.length >= 2 && wordsOf(s).length - wordsOf(asked).length >= 4) {
      const right = s.match(termRe(asked))![0];
      const first = s.search(termRe(asked)) < 3;
      const open = s.replace(termRe(asked), '____').replace(/\b([Aa])n? ____/, '$1(n) ____');
      out.push(make('multiple_choice', fact, 'easy', `${W.completes}\n${open}`, mixed(first ? low(right) : right, instead.map((o) => o.text), seed + 5), `${s}${more}`, x.u, { key: `${fact}|term` }));
    }
    const k = turn % Math.max(1, out.length);
    return [...out.slice(k), ...out.slice(0, k)];
  };

  // ---------- tables ----------
  const FEATURE = /^(?:features?|propert(?:y|ies)|characteristics?|aspects?|basis(?: (?:of|for) (?:comparison|difference))?|criteri(?:a|on)|points?(?: of (?:comparison|difference))?|attributes?|parameters?|factors?|comparison|dimensions?|traits?|differences?|variables?|elements? of comparison|category|area|katangian|batayan)$/i;
  const ATTRIBUTE = /^(?:definitions?|meanings?|descriptions?|examples?|functions?|symbols?|units?|formulas?|dates?|years?|names?|types?|values?|uses?|purposes?|locations?|effects?|causes?|roles?|remarks?|notes?|structure|details?|number|#|author|capital|amount|price|cost|total|score|status|kahulugan|halimbawa|gamit)\b/i;
  const fromTable = (t: TableFact, turn: number): Made[][] => {
    const rows = t.rows;
    const cells = rows.flatMap((r) => r.slice(1)).filter(Boolean);
    const figures = cells.filter((c) => /^[-−+]?[\d.,\s%$₱]+$/.test(c)).length;
    if (rows.length > 14 && figures > cells.length * 0.75) return []; // measurements, not facts
    if (new Set(rows.map((r) => keyOf(r[0]))).size < rows.length * 0.9) return [];
    const title = t.title || ctx.title;
    const res: Made[][] = [];
    const things = t.head.slice(1);
    if (things.length >= 2 && things.length <= 6 && (!t.head[0] || FEATURE.test(t.head[0])) && things.every((h) => h && !ATTRIBUTE.test(h))) {
      rows.forEach((r, i) => {
        const group: Made[] = [];
        for (let c = 1; c < t.head.length; c++) {
          const v = r[c]?.trim(), h = t.head[c];
          if (!v || v.length > 170 || /^[-–—]$/.test(v)) continue;
          const fact = `cmp|${keyOf(title)}|${keyOf(r[0])}|${keyOf(h)}`;
          const seed = hashOf(fact);
          const row = r.slice(1).map((x, k) => ({ v: x?.trim() ?? '', h: things[k] })).filter((x) => x.v);
          const line = `${r[0]} → ${row.map((x) => `${x.h}: ${noEnd(x.v)}`).join('; ')}.`;
          const other = row.filter((x) => keyOf(x.v) !== keyOf(v));
          if (row.filter((x) => keyOf(x.v) === keyOf(v)).length === 1 && !inside(h, v)) group.push(make('multiple_choice', fact, 'medium', `${W.fits}\n${r[0]}: ${noEnd(v)}`, mixed(h, things.filter((x) => x !== h), seed), line, t.u, { key: `${fact}|who` }));
          if (other.length) { const lie = wantFalse(); tally(!lie); const x = other[seed % other.length]; group.push(make('true_false', fact, 'easy', `${h} · ${r[0]}: ${noEnd(lie ? x.v : v)}.`, { answer: !lie }, `${lie ? W.isFalse : W.isTrue} ${line}`, t.u)); }
          if (brief(v)) group.push(make('identification', fact, 'medium', W.given(quote(r[0]), quote(h)), { answer: say(v), accept: variants(v).accept }, line, t.u));
          if (other.length >= 2) group.push(make('multiple_choice', fact, 'easy', W.given(quote(r[0]), quote(h)), mixed(say(v), shuffle(other, rng(seed)).slice(0, 3).map((x) => say(x.v)), seed + 1), line, t.u, { key: `${fact}|what` }));
        }
        if (group.length) { const k = (turn + i) % group.length; res.push([...group.slice(k), ...group.slice(0, k)].slice(0, 5)); }
      });
      return res;
    }
    const columns = t.head.map((_, c) => {
      const values = new Map<string, string>(), count = new Map<string, number>();
      for (const x of rows) { const y = x[c]?.trim() ?? '', k = keyOf(x[c] ?? ''); count.set(k, (count.get(k) ?? 0) + 1); if (y && y.length <= 170) values.set(k, y); }
      return { values, count };
    });
    const most = 200, step = Math.max(1, rows.length / most);
    for (let n = 0; n < Math.min(rows.length, most); n++) {
      const i = Math.floor(n * step), r = rows[i];
      const group: Made[] = [];
      for (let c = 1; c < t.head.length; c++) {
        const v = r[c]?.trim(), h = t.head[c]?.trim();
        if (!v || !h || v.length > 150 || /^[-–—✓✔x✗]$/i.test(v)) continue;
        const col = [...columns[c].values].filter(([k]) => k !== keyOf(v)).map(([, x]) => x);
        const fact = `cell|${keyOf(title)}|${keyOf(r[0])}|${keyOf(h)}`;
        const seed = hashOf(fact);
        const line = `${r[0]} · ${h}: ${noEnd(v)}.`;
        const ask = `${title && !inside(title, r[0]) ? `${title}\n` : ''}${W.of(label(h), quote(r[0]))}`;
        const wrong = shuffle(col, rng(seed)).filter((x) => overlap(content(x), content(v)) < 0.75 || /\d/.test(x)).slice(0, 3);
        const back = wrong.map((w) => { const row = rows.find((x) => x[c]?.trim() === w); return row ? `• ${shorten(w, 90)} → ${row[0]}` : ''; }).filter(Boolean).join('\n');
        if (wrong.length >= 2) group.push(make('multiple_choice', fact, 'easy', ask, mixed(say(v), wrong.map(say), seed), `${line}${back ? `\n${W.others}\n${back}` : ''}`, t.u));
        if (brief(v)) group.push(make('identification', fact, 'medium', ask, { answer: say(v), accept: variants(v).accept }, line, t.u));
        const unique = columns[c].count.get(keyOf(v)) === 1;
        const hs = rows.filter((x) => x !== r).map((x) => x[0]);
        if (unique && hs.length >= 2 && !inside(v, r[0]) && r[0].length <= 70) { const w = shuffle(hs, rng(seed + 1)).slice(0, 3); group.push(make('multiple_choice', fact, 'medium', `${title && !inside(title, r[0]) ? `${title}\n` : ''}${W.whichRow(t.head[0] ? label(t.head[0]) : ctx.fil ? 'isa' : 'one', label(h), quote(noEnd(v)))}`, mixed(say(r[0]), w.map(say), seed + 1), line, t.u, { key: `${fact}|row` })); }
      }
      if (group.length) { const k = (turn + i) % group.length; res.push([...group.slice(k), ...group.slice(0, k)].slice(0, rows.length > 30 ? 1 : 4)); }
    }
    return res;
  };

  // ---------- formulas ----------
  const fromFormula = (raw: FormulaFact, f: Formula | null, sub: number): Made[] => {
    const out: Made[] = [];
    const fact = `formula|${keyOf(raw.name)}|${raw.text.replace(/\s+/g, '')}`;
    const seed = hashOf(fact);
    const name = raw.name || f?.name || '';
    if (f) {
      const [left] = f.text.split('=');
      const wrong = lookalikes(f, seed).slice(0, 3);
      const legend = f.vars.filter((v) => v.name).map((v) => `${v.id} = ${v.name}${v.unit ? ` (${v.unit})` : ''}`).join(', ');
      const right = f.text.slice(left.length + 1).trim();
      const line = `${name && !inside(name, left) ? `${name}: ` : ''}${f.text}${legend ? `\n${legend}` : ''}`;
      if (name && wrong.length >= 2) out.push(make('multiple_choice', fact, 'medium', W.formula(quote(low(name))), mixed(`${left.trim()} = ${right}`, wrong.map((w) => `${left.trim()} = ${w}`), seed), line, raw.u, { formula: f.text }));
      const named = f.vars.filter((v) => v.name && v.id.length <= 5 && keyOf(v.name) !== keyOf(v.id));
      if (named.length) {
        const v = named[seed % named.length];
        const wrongN = [...new Set(subs.flatMap((s) => s.formulas).flatMap((x) => x.vars).filter((x) => x.name && !inside(x.name, v.name!)).map((x) => say(x.name!)))];
        if (wrongN.length >= 2) out.push(make('multiple_choice', fact, 'easy', W.sym(quote(v.id), f.text), mixed(say(v.name!), shuffle(wrongN, rng(seed)).slice(0, 3), seed + 3), line, raw.u, { key: `${fact}|${v.id}`, formula: f.text }));
      }
      (['easy', 'medium'] as const).forEach((diff, i) => { const p = formulaProblem(f, seed + i * 97, diff); if (p) out.push(make('problem_solving', fact, diff, p.prompt, problemData(p), p.explanation, raw.u, { key: `${fact}|${diff}`, formula: p.formula, solution: p.solver.steps.map((s) => `${s.title}: ${s.math ?? s.detail}`) })); });
      return out;
    }
    // rules that are not for putting numbers in ("d/dx sin u = cos u du/dx") and reactions
    const arrow = /→|⇌/.exec(raw.text)?.[0] ?? '=';
    const at = raw.text.indexOf(arrow);
    if (at < 2 || raw.text.length > 120 || (raw.text.match(/=|→|⇌/g) ?? []).length !== 1 || /[≈≤≥]/.test(raw.text)) return out;
    const left = raw.text.slice(0, at).trim(), right = raw.text.slice(at + arrow.length).trim();
    if (left.length < 2 || right.length < 1 || /^[\d.\s+−×·/^()⁰¹²³⁴⁵⁶⁷⁸⁹-]+$/.test(right) && arrow === '=') return out;
    const general = arrow !== '=' || /\bd\/d|\bdy\b|\blim|\b(?:sin|cos|tan|log|ln|e\^)/.test(raw.text) || !!raw.name;
    if (!general) return out;
    const near = subs[sub].facts.formulas.filter((x) => x !== raw && x.text.includes(arrow) && x.sec === raw.sec);
    const wide = subs.flatMap((s) => s.facts.formulas).filter((x) => x !== raw && x.text.includes(arrow));
    const rights = (arrow === '=' ? near : wide).map((x) => x.text.slice(x.text.indexOf(arrow) + 1).trim()).filter((x) => x && x.replace(/\s/g, '') !== right.replace(/\s/g, '') && x.length <= 80 && !(/^[\d.\s]+$/.test(x)));
    const w = shuffle([...new Set(rights)], rng(seed)).slice(0, 3);
    if (w.length >= 3) out.push(make('multiple_choice', fact, 'medium', `${raw.name && !inside(raw.name, left) ? `${raw.name}\n` : ''}${ctx.fil ? 'Kumpletuhin' : 'Complete it'}: ${left} ${arrow} ?`, mixed(right, w, seed), `${raw.name ? `${raw.name}: ` : ''}${raw.text}`, raw.u, { formula: raw.text }));
    return out;
  };

  // ---------- formulas of a scanned book, shown as they are printed ----------
  const shownAll = subs.flatMap((s, i) => s.facts.shown.map((x) => ({ x, sub: i })));
  const shownNames: Opt[] = [...new Map(shownAll.filter(({ x }) => x.name).map(({ x, sub }) => [plain(x.name), { text: x.name, sub, sec: x.sec }])).values()];
  const lettersOf = remember((t: string): ReadonlySet<string> => { const p = t.replace(/[^\p{L}\p{N}=]/gu, ''); return new Set(p.length < 5 ? [] : Array.from({ length: p.length - 1 }, (_, i) => p.slice(i, i + 2))); }, 20000);
  /** two readings of formulas that are nearly the same: perhaps one formula printed twice */
  const alike = (a: Shown, b: Shown) => { const p = lettersOf(a.read), q = lettersOf(b.read); return p.size && q.size ? overlap(p, q) > 0.55 : Math.abs(a.width - b.width) < Math.max(a.width, b.width) * 0.06; };
  /** three formulas of about the same width that are surely not this one: they stand in other parts of the file */
  const otherFormulas = (x: Shown, sub: number, seed: number): Shown[] => {
    const r = rng(seed);
    const near = shownAll.filter((o) => o.x.sec !== x.sec && Math.abs(o.sub - sub) <= 12 && (!x.name || plain(o.x.name) !== plain(x.name)) && o.x.width < x.width * 1.7 && o.x.width > x.width / 1.7);
    const three: Shown[] = [];
    for (const { o } of near.map((o) => ({ o: o.x, w: Math.abs(o.sub - sub) * 0.15 + r() })).sort((a, b) => a.w - b.w)) { if (three.length === 3) break; if (![x, ...three].some((p) => alike(o, p))) three.push(o); }
    return three;
  };
  /** "The expectation value of x is" + a formula: which formula completes it, which words belong to it, true or false */
  const fromLead = (x: Shown, sub: number, turn: number): Made[] => {
    const out: Made[] = [];
    const fact = `lead|${keyOf(x.lead).slice(0, 120)}|${x.u}`;
    const seed = hashOf(fact);
    // a short sentence needs the name of its part: "The energy is …" of what?
    const lead = wordsOf(x.lead).length < 9 && x.sec && !NO_HELP.test(x.sec) && !inside(x.sec, x.lead) ? `${x.sec}: ${low(x.lead)}` : x.lead;
    const line = `${upFirst(lead)} ${x.sign}${x.where ? `\n${upFirst(x.where)}.` : ''}`;
    const three = otherFormulas(x, sub, seed);
    if (three.length === 3) {
      out.push(make('multiple_choice', fact, 'medium', `${W.goesOn}\n${upFirst(lead)} …`, mixed(x.sign, three.map((o) => o.sign), seed), line, x.u, { key: `${fact}|formula` }));
      const lie = wantFalse();
      tally(!lie);
      out.push(make('true_false', fact, 'medium', `${upFirst(lead)} ${lie ? three[0].sign : x.sign}`, { answer: !lie }, `${lie ? W.isFalse : W.isTrue} ${line}`, x.u));
    }
    const own = content(x.lead);
    const say3 = shuffle(shownAll.filter((o) => o.x.lead && o.x.sec !== x.sec && Math.abs(o.sub - sub) <= 12 && o.x.lead.length < 130 && overlap(content(o.x.lead), own) < 0.5 && !alike(o.x, x)), rng(seed + 2)).slice(0, 3);
    if (x.lead.length < 130 && say3.length === 3) out.push(make('multiple_choice', fact, 'hard', `${W.leads}\n${x.sign}`, mixed(`${upFirst(x.lead)} …`, say3.map((o) => `${upFirst(o.x.lead)} …`), seed + 2), line, x.u, { key: `${fact}|words` }));
    const k = turn % Math.max(1, out.length);
    return [...out.slice(k), ...out.slice(0, k)];
  };
  const fromShown = (x: Shown, sub: number, turn: number): Made[] => {
    const out: Made[] = [];
    const fact = `shown|${plain(x.name)}|${x.u}`;
    const seed = hashOf(fact);
    const line = `${upFirst(x.name)}: ${x.sign}${x.where ? `\n${upFirst(x.where)}.` : ''}${x.said ? `\n${upFirst(noEnd(x.said))}.` : ''}`;
    const wrong = choose({ text: x.name, sub, sec: x.sec }, shownNames, 3, seed, (o) => inside(o.text, x.name) || overlap(content(o.text), content(x.name)) > 0.5);
    if (wrong.length < 3) wrong.push(...standIns(x.name, x.said, sub, seed, 3 - wrong.length).filter((o) => !wrong.some((y) => inside(y.text, o.text))));
    if (wrong.length >= 2) out.push(make('multiple_choice', fact, 'medium', `${W.formulaName}\n${x.sign}`, mixed(x.name, wrong.map((o) => o.text), seed), line, x.u, { key: `${fact}|name` }));
    // the other formulas come from other parts: the ones next to it are often the same formula in another form
    const three = otherFormulas(x, sub, seed + 1);
    if (three.length === 3) out.push(make('multiple_choice', fact, 'medium', W.formulaOf(quote(x.name)), mixed(x.sign, three.map((o) => o.sign), seed + 1), line, x.u, { key: `${fact}|formula` }));
    const k = turn % Math.max(1, out.length);
    return [...out.slice(k), ...out.slice(0, k)];
  };

  // ---------- questions the file itself asks ----------
  const fromAsk = (x: AskFact): Made[] => {
    const fact = `ask|${keyOf(x.q)}`;
    const model = x.a.map(noEnd).join('; ') + '.';
    const ks = topWords(x.a.join(' '), lex, 6);
    if (x.a.length === 1 && typed(x.a[0]) && !/^give an example/i.test(x.q)) return [make('identification', fact, 'medium', x.q, { answer: say(x.a[0]), accept: variants(x.a[0]).accept }, model, x.u)];
    if (ks.length < 2) return [];
    return [make('short_answer', fact, 'hard', x.q, { keywords: ks, minKeywords: /^give an example/i.test(x.q) ? 1 : Math.min(3, Math.ceil(ks.length / 2)), model }, `${W.model} ${model}`, x.u)];
  };
  const fromWork = (w: WorkFact): Made[] => {
    const text = w.problem.replace(/^(?:problem|example)\s*(?:\d+\s*)?[:.–-]\s*/i, '').trim();
    const steps = w.steps.map((s) => s.trim()).filter(Boolean);
    if (!steps.length || text.length > 520 || steps.join(' ').length < 12 || !steps.some((x) => /\d|=|→/.test(x) || wordsOf(x).length > 6)) return [];
    // "…, then;" stops in the middle, and "Tell whether the congruence is true." says nothing without the congruence
    if (/[;,:]$|\bthen\W*$/i.test(text) || NEEDS_MORE.test(text) || (!/[\d=≡<>≤≥]/.test(text) && /\?|\./.test(text) && UNNAMED.test(text))) return [];
    const last = steps.at(-1)!.replace(/^(?:therefore|thus|hence|so|final answer|answer|conclusion)\s*[,:]?\s*/i, '').replace(/^(?:the |our )?(?:final )?(?:solution|answer|result|value|solution set)s?\s+(?:is|are|will be)\s*:?\s+/i, '');
    const fact = `work|${keyOf(text).slice(0, 120)}`;
    const own = { solution: steps };
    // "Given: FCC, M = 63.55 g/mol, a = 361.5 pm" with "ρ = 8.94 g/cm³" at the end
    if (/^given\b/i.test(text)) {
      const end = last.match(/^([^=≈\s]{1,12})\s*[=≈]\s*[^=≈]+$/);
      const n = end && oneNumber(last);
      const name = w.title.replace(/^(?:worked |solved |sample )?(?:example|problem)\s*\d*\s*[:.–-]?\s*/i, '');
      return n && end ? [make('problem_solving', fact, 'hard', `${name ? `${upFirst(name)}\n` : ''}${text}\n${ctx.fil ? 'Hanapin ang' : 'Find'} ${end[1]}.`, { answerKind: 'number', answer: n.answer, unit: n.unit, tolerance: Math.max(n.tol, 0.005) }, `${W.fileSays} ${last}.`, w.u, own)] : [];
    }
    if (wordsOf(text).length < 4 || !text.split('\n').some(asksFor)) return [];
    // the last line must be the answer to this question, not just another line of the working
    const sure = /^(?:therefore|thus|hence|so|final answer|answer)\b/i.test(steps.at(-1)!) || (/\d/.test(last) ? [...content(last)].some((x) => x.length > 2 && content(text).has(x) && !/\d/.test(x)) || asks(text, last.split(/\s*[=≈]/)[0]) : !hasVerb(last) && wordsOf(last).length <= 6);
    const g = sure && !/→|⇌|≡/.test(last) && !/^(?:draw|sketch|graph|construct|illustrate|plot|iguhit)\b/i.test(text) ? pair({ n: 1, text, lead: '', u: w.u }, last, steps.slice(0, -1)) : null;
    if (g && (g.type === 'problem_solving' || g.type === 'identification')) return [{ ...fromGiven({ ...g, type: 'problem_solving', steps }, fact, w.title), own: undefined }];
    const from = `${W.fromFile} ${w.title}.`;
    // "Hence, in mod 7 arithmetic, the multiplicative of 2 is 4."
    const closing = noEnd(sentencesOf(last).at(-1) ?? last).replace(/^(?:therefore|thus|hence|so)\s*[,:]?\s*/i, '');
    const end = closing.match(/^(.*\S)\s+(?:is|are|equals|was|were|ay)\s+(?:equal to\s+|about\s+)?([-−]?[\d.,]+(?:\s*[^\s\d,;]{1,12}){0,2})$/iu);
    const n = end && oneNumber(end[2]);
    // two questions in one example: the number answers the one that uses the same words
    const parts = (text.match(/[^?]+\?/g) ?? []).map((x) => x.trim());
    const about = end ? content(end[1]) : new Set<string>();
    const hits = parts.map((x) => [...content(x)].filter((y) => y.length > 3 && about.has(y)).length);
    const best = parts.length > 1 ? hits.indexOf(Math.max(...hits)) : -1;
    const ask1 = parts.length < 2 ? text : hits.filter((x) => x === hits[best]).length === 1 && wordsOf(parts[best]).length >= 5 && !/\b(?:it|this|that|they)\b(?! is it)/i.test(best ? parts[best] : '') ? parts[best] : '';
    // "If we divide 12 by 12, the remainder is 0" is an answer when the question has the same numbers
    const cond = closing.match(/^(?:if|when|since|because)\b([^,]*)/i);
    const fits = !cond || (/\d/.test(cond[1]) && (cond[1].match(/\d+(?:\.\d+)?/g) ?? []).every((x) => ask1.includes(x)));
    if (end && n && ask1 && fits && [...about].some((x) => x.length > 3 && content(ask1).has(x))) return [make('problem_solving', fact, 'medium', ask1, { answerKind: 'number', answer: n.answer, unit: n.unit, tolerance: n.tol }, `${W.fileSays} ${last}.`, w.u, own)];
    // "Determine whether … is a valid number": yes or no
    const verdict = text.match(/\b(?:determine|tell|check|verify|state|decide|find out|say|tukuyin)\s+(?:whether|if|kung)\s+(.+)$/i) ?? text.match(/(?:^|[.;]\s+)((?:is|are|does|do|can)\s+[^?.]+)\?$/i);
    if (verdict && (text.match(/\?/g) ?? []).length <= 1) {
      const close = noEnd(last.split(/,\s+|\bthen\s+/).at(-1)!);
      const shared = [...content(verdict[1])].filter((x) => content(close).has(x));
      if (shared.length && wordsOf(close).length <= 16 && !/\b(?:if|when|or|either|both|whether)\b/i.test(close)) {
        const no = /\b(?:not|isn['’]t|aren['’]t|cannot|can['’]t|never|no longer|false|invalid|neither|hindi)\b/i.test(close) !== /\bnot\b/i.test(verdict[1]);
        const c = ctx.fil ? ['Oo', 'Hindi'] : ['Yes', 'No'];
        return [make('multiple_choice', fact, 'medium', text, { choices: c, answer: no ? 1 : 0 }, `${W.fileSays} ${last}.`, w.u, own)];
      }
    }
    const asked = new Set([...keyOf(text).split(' '), ...content(text)]);
    const ks = topWords(steps.join(' '), lex, 12).filter((x) => !asked.has(x) && !asked.has(singular(x)) && !FILLER.test(x)).slice(0, 5);
    if (!ks.length) {
      // nothing but working: the last line is what has to come out
      const v = !/→|⇌/.test(last) && last.length <= 60 && /[=≡]/.test(last) && wordsOf(last).length <= 8 ? variants(last) : null;
      return v ? [make('problem_solving', fact, 'hard', text, { answerKind: 'text', answer: [...new Set([v.answer, ...v.accept, last.split(/\s*[=≡]\s*/).slice(1).join(' = ')])].filter(Boolean).join('|') }, from, w.u, own)] : [];
    }
    return [make('short_answer', fact, 'hard', text, { keywords: ks, minKeywords: Math.min(3, Math.max(1, Math.ceil(ks.length / 2))), model: steps.join('\n') }, from, w.u, own)];
  };

  const fromGiven = (g: Given, id = '', from = ''): Made => {
    const fact = id || `quiz|${keyOf(g.prompt).slice(0, 160)}|${g.choices?.map(keyOf).join('|').slice(0, 80) ?? ''}`;
    const steps = g.steps?.filter(Boolean) ?? [];
    const told = Array.isArray(g.answer) ? g.answer.join('; ') : g.type === 'multiple_choice' ? g.choices?.[Number(g.answer)] ?? '' : typeof g.answer === 'boolean' ? '' : String(g.answer);
    const why = g.explanation ? `${upFirst(noEnd(g.explanation))}.` : told && !from ? `${ctx.keyFrom ? W.keySays.replace(/in your file|sa susi sa pagwawasto/, (m) => (m.startsWith('in') ? `in ${ctx.keyFrom}` : `sa ${ctx.keyFrom}`)) : W.keySays} ${noEnd(told)}.` : '';
    const own = { solution: steps, own: true };
    const intro = from ? `${W.fromFile} ${from}.` : '';
    const text = (a: unknown) => (Array.isArray(a) ? a.join('; ') : String(a));
    switch (g.type) {
      case 'multiple_choice': return make('multiple_choice', fact, 'medium', g.prompt, { choices: g.choices!, answer: Number(g.answer) }, why, g.u, own);
      case 'true_false': return make('true_false', fact, 'easy', g.prompt, { answer: !!g.answer }, why, g.u, own);
      case 'fill_blank': return make('fill_blank', fact, 'medium', g.prompt, { blanks: g.blanks ?? (Array.isArray(g.answer) ? g.answer : [String(g.answer)]).map((x) => { const v = variants(x); return [v.answer, ...v.accept]; }) }, why || intro, g.u, own);
      case 'enumeration': return make('enumeration', fact, 'medium', g.prompt, { answers: Array.isArray(g.answer) ? g.answer : String(g.answer).split(/\s*[;,]\s*/), ...(g.need ? { minRequired: g.need } : {}) }, why, g.u, own);
      case 'modified_true_false': return make('modified_true_false', fact, 'medium', g.prompt, { answer: !!g.answer, underlined: g.under ?? '', ...(g.answer ? {} : { correction: g.correction, ...(g.accept?.length ? { accept: g.accept } : {}) }) }, g.answer ? (g.explanation ? why : '') : `${W.keySays} ${noEnd(g.correction ?? '')}.${g.explanation ? `\n${why}` : ''}`, g.u, own);
      case 'matching': {
        const list = g.pairs ?? [];
        const order = shuffle(list.map((_, k) => k), rng(hashOf(fact)));
        return make('matching', `${fact}|${list.map((x) => keyOf(x[0])).join('|').slice(0, 160)}`, 'medium', g.prompt, { left: list.map((x) => x[0]), right: order.map((k) => list[k][1]), pairs: list.map((_, k) => order.indexOf(k)) }, list.map((x) => `• ${x[0]}: ${noEnd(x[1])}`).join('\n'), g.u, own);
      }
      case 'problem_solving': return make('problem_solving', fact, 'medium', g.prompt, g.number ? { answerKind: 'number', answer: g.number.answer, unit: g.number.unit, tolerance: g.number.tol } : { answerKind: 'text', answer: [text(g.answer), ...(g.accept ?? [])].join('|') }, why || intro, g.u, own);
      case 'short_answer': { const model = text(g.answer); const ks = topWords(model, lex, 6).filter((w) => !keyOf(g.prompt).split(' ').includes(w)); return make('short_answer', fact, 'hard', g.prompt, { keywords: ks.length ? ks : topWords(model, lex, 6), minKeywords: Math.min(3, Math.max(1, Math.ceil(ks.length / 2))), model }, why, g.u, own); }
      default: { const v = g.accept?.length ? { answer: text(g.answer), accept: g.accept } : variants(text(g.answer)); return make('identification', fact, 'medium', g.prompt, { answer: say(v.answer), accept: v.accept }, why, g.u, own); }
    }
  };

  // ---------- cards ----------
  const fromCards = (cards: Card[], sub: number): Made[][] => {
    const plainCards = cards.filter((c) => !c.blanks?.length);
    const backs: Opt[] = plainCards.map((c) => ({ text: say(c.back), why: c.front, sub, sec: c.tag ?? '' }));
    const fronts: Opt[] = plainCards.map((c) => ({ text: say(c.front), why: c.back, sub, sec: c.tag ?? '' }));
    const placeOfCard = new Map(plainCards.map((c, i) => [c, i]));
    const sameBack = new Map<string, number>();
    for (const o of backs) sameBack.set(keyOf(o.text), (sameBack.get(keyOf(o.text)) ?? 0) + 1);
    return cards.map((c, i) => {
      const out: Made[] = [];
      const fact = `card|${keyOf(c.front).slice(0, 120)}|${keyOf(c.back).slice(0, 60)}`;
      const seed = hashOf(fact);
      const own = { own: true };
      if (c.blanks?.length) return [make('fill_blank', fact, 'medium', c.front, { blanks: c.blanks.map((b) => [b, ...variants(b).accept]) }, c.back || c.front.replace(/___/g, () => c.blanks![0]), c.unit ?? null, own)];
      const line = `${noEnd(c.front)} → ${noEnd(c.back)}.`;
      const question = /\?\s*$/.test(c.front) || isInstruction(c.front);
      const ask = question ? c.front : c.front.length > c.back.length * 1.6 && wordsOf(c.front).length > 4 ? `${W.ident}\n${say(c.front)}.` : W.goes(quote(noEnd(c.front)), '');
      const wrong = choose({ text: say(c.back), sub, sec: c.tag ?? '' }, around(backs, placeOfCard.get(c) ?? 0), 3, seed, (o) => o.text.length > 200 || inside(o.text, c.back) || keyOf(o.why!) === keyOf(c.front));
      if (wrong.length >= 2 && c.back.length <= 200) out.push(make('multiple_choice', fact, 'easy', ask, mixed(say(c.back), wrong.map((o) => o.text), seed), `${line}\n${W.others}\n${wrong.map((o) => `• ${shorten(o.text, 90)} → ${shorten(o.why!, 90)}`).join('\n')}`, c.unit ?? null, { ...own, key: `${fact}|mc` }));
      if (typed(c.back)) out.push(make('identification', fact, 'medium', ask, { answer: say(c.back), accept: variants(c.back).accept }, line, c.unit ?? null, own));
      else { const ks = topWords(c.back, lex, 5); if (ks.length) out.push(make('short_answer', fact, 'hard', question ? c.front : W.short(quote(noEnd(c.front))), { keywords: ks, minKeywords: Math.min(2, ks.length), model: c.back }, line, c.unit ?? null, own)); }
      if (!question && typed(c.front) && (sameBack.get(keyOf(c.back)) ?? 0) < 2) {
        const w = choose({ text: say(c.front), sub, sec: c.tag ?? '' }, around(fronts, placeOfCard.get(c) ?? 0), 3, seed + 1, (o) => inside(o.text, c.front) || keyOf(o.why!) === keyOf(c.back));
        if (w.length >= 2) out.push(make('multiple_choice', fact, 'medium', wordsOf(c.back).length > 4 ? `${W.mcTerm}\n${say(c.back)}.` : W.goes(quote(noEnd(c.back)), ''), mixed(say(c.front), w.map((o) => o.text), seed + 1), line, c.unit ?? null, { ...own, key: `${fact}|back` }));
      }
      const k = i % Math.max(1, out.length);
      return [...out.slice(k), ...out.slice(0, k)];
    });
  };

  // ---------- matching ----------
  const matching = (s: SubInput): Made[] => {
    const out: Made[] = [];
    const set = (list: { a: string; b: string; u: number | null; why?: string }[], prompt: string, id: string) => {
      // pairs whose right sides could be mixed up do not belong in one set
      const clean: typeof list = [];
      // five sets of five are enough
      for (const x of list) if (clean.length < 40 && !clean.some((y) => plain(y.a) === plain(x.a) || keyOf(y.b) === keyOf(x.b) || overlap(content(y.b), content(x.b)) > 0.7)) clean.push(x);
      for (let i = 0; i + 4 <= clean.length || (i === 0 && clean.length === 3); i += 5) {
        const part = clean.length - i < 8 && clean.length - i > 5 ? clean.slice(i, i + Math.ceil((clean.length - i) / 2)) : clean.slice(i, i + 5);
        if (part.length < 3) break;
        const fact = `match|${id}|${part.map((x) => plain(x.a)).join('|').slice(0, 140)}`;
        const seed = hashOf(fact);
        const order = shuffle(part.map((_, k) => k), rng(seed));
        out.push(make('matching', fact, part.length > 4 ? 'medium' : 'easy', prompt, { left: part.map((x) => say(x.a)), right: order.map((k) => say(shorten(part[k].b, 120))), pairs: part.map((_, k) => order.indexOf(k)) }, part.map((x) => `• ${say(x.a)}: ${noEnd(x.b)}`).join('\n'), part[0].u));
        if (out.length >= 5) return;
        if (part.length !== 5) i += part.length - 5;
      }
    };
    const ds = s.facts.defs.filter((d) => d.good >= 1.8 && d.meaning.length <= 190).map((d) => ({ a: d.term, b: hide(d.meaning, d).text, u: d.u, about: d.about ?? '' }));
    const about = new Map<string, typeof ds>();
    ds.forEach((d) => { const l = about.get(d.about); if (l) l.push(d); else about.set(d.about, [d]); });
    about.forEach((l, k) => set(l, k && !ctx.fil ? `Match each one with its ${label(k)}.` : W.match, `def${k}`));
    const secs = new Map<string, Pair[]>();
    s.facts.pairs.forEach((p) => { const k = `${p.kind}|${p.kind === 'short' ? p.sec : ''}`; const l = secs.get(k); if (l) l.push(p); else secs.set(k, [p]); });
    secs.forEach((l, k) => set(l.filter((p) => p.b.length <= 160).map((p) => ({ a: p.a, b: p.kind === 'year' ? p.b.replace(YEARS, (y) => (p.a.includes(y) ? '____' : y)) : p.b, u: p.u })), k.startsWith('year') ? W.matchYear : l[0].heads && !ctx.fil ? `Match each ${label(l[0].heads[0])} with its ${label(l[0].heads[1])}.` : `${W.matchPair}${l[0].kind === 'short' && l[0].sec ? ` (${l[0].sec})` : ''}`, k));
    const plainCards = s.cards.filter((c) => !c.blanks?.length && c.back.length <= 140 && c.front.length <= 120).map((c) => ({ a: c.front, b: c.back, u: c.unit ?? null }));
    if (plainCards.length >= 3) set(plainCards, W.matchPair, 'cards');
    return out.slice(0, 8);
  };

  // names in this file that a typing mistake could turn into one another ("glycogen" / "glucagon") must be spelled right
  const spelled = [...new Set([...termPool, ...extraTerms].map((o) => normalizeText(o.text)).filter((x) => x.length > 4))];
  const byLength = new Map<number, string[]>();
  for (const x of spelled) { const l = byLength.get(x.length); if (l) l.push(x); else byLength.set(x.length, [x]); }
  const close = new Map<string, boolean>();
  const twin = (a: string): boolean => {
    const x = normalizeText(a);
    let r = close.get(x);
    if (r === undefined) { const most = x.length <= 8 ? 1 : 2; r = x.length > 4 && Array.from({ length: 2 * most + 1 }, (_, k) => byLength.get(x.length - most + k) ?? []).some((l) => l.some((y) => y !== x && slips(x, y) <= most && singular(y) !== singular(x))); close.set(x, r); }
    return r;
  };
  const strict = (q: Made): Made => {
    const d = q.data as { answer?: unknown; correction?: string; blanks?: string[][] };
    const risky = q.type === 'identification' ? twin(String(d.answer)) : q.type === 'modified_true_false' ? !!d.correction && twin(d.correction) : q.type === 'fill_blank' ? !!d.blanks?.some((b) => twin(b[0])) : false;
    return risky ? { ...q, data: { ...q.data, exact: true } as QuestionData } : q;
  };

  // ---------- picking ----------
  return subs.map((s, i) => {
    const groups: { q: Made[]; w: number }[] = [];
    const add = (q: Made[], w: number) => { if (q.length) groups.push({ q, w }); };
    // which kind of question comes first depends on the fact alone, so a file that grew keeps its questions
    const turn = (x: string) => hashOf(keyOf(x)) % 5040;
    const f = s.facts;
    strongest(f.defs, (d) => d.good).forEach((d) => add(fromDef(d, i, turn(d.term)), d.good + (d.how === 'card' ? 1 : 0)));
    strongest(f.aspects).forEach((a) => add(fromAspect(a, turn(`${a.thing} ${a.label}`)), 2.4));
    strongest(f.pairs, (p) => (p.kind === 'short' ? 0 : 1)).forEach((p) => add(fromPair(p, turn(`${p.a} ${p.b}`)), p.kind === 'short' ? 2.1 : 2.6));
    strongest(f.lists).forEach((l) => add(fromList(l, i, turn(l.stem)), 2.7));
    f.tables.forEach((t) => fromTable(t, turn(`${t.title} ${t.head.join(' ')}`)).forEach((q) => add(q, 2)));
    f.formulas.forEach((x) => { const y = s.formulas.find((z) => z.text === x.text) ?? readFormula(x.name, x.text, x.near); add(fromFormula(x, y && (y.name ? y : { ...y, name: x.name }), i), y ? 3 : 1.4); });
    [...new Map(f.shown.filter((x) => x.name).map((x) => [plain(x.name), x])).values()].forEach((x) => add(fromShown(x, i, turn(x.name)), 2.7));
    [...new Map(f.shown.filter((x) => x.lead && !x.name && !x.weak).map((x) => [keyOf(x.lead), x])).values()].forEach((x) => add(fromLead(x, i, turn(x.lead)), 1.9));
    f.works.forEach((w) => add(fromWork(w), 2.8));
    f.asks.forEach((a) => add(fromAsk(a), 2.3));
    const told = new Set(f.defs.flatMap((d) => (d.said ? [keyOf(d.said)] : [])));
    // plain sentences fill up what the clearer facts leave open
    [...f.stmts].filter((x) => !x.weak).sort((a, b) => b.score - a.score).slice(0, Math.max(10, 28 - groups.length)).filter((x) => !told.has(keyOf(x.text))).forEach((x) => add(fromStmt(x, i, turn(x.text)), Math.min(2, x.score * 0.75)));
    // a part with hardly anything to ask: then also what is less telling
    if (groups.length < 9) f.stmts.filter((x) => x.weak).sort((a, b) => b.score - a.score).slice(0, 9 - groups.length).forEach((x) => add(fromStmt(x, i, turn(x.text)), 0.4));
    if (groups.length < 9) [...new Map(f.shown.filter((x) => x.weak && !x.name).map((x) => [keyOf(x.lead), x])).values()].slice(0, 9 - groups.length).forEach((x) => add(fromLead(x, i, turn(x.lead)), 0.5));

    const seen = new Set<string>();
    const out: Made[] = [];
    const keep = (q: Made) => { if (seen.has(q.key) || !sound(q)) return false; seen.add(q.key); out.push(q); return true; };
    s.given.forEach((g) => keep(fromGiven(g)));
    fromCards(s.cards, i).forEach((g) => g.slice(0, 3).forEach(keep));
    const base = out.length;
    matching(s).forEach(keep);
    // the best question of every fact first, then a second one of another type, and so on
    const room = Math.max(MAX_PER_SUB - base, 24, Math.min(200, Math.max(0, ...f.tables.map((t) => t.rows.length))));
    const most = groups.length < 8 ? 6 : groups.length < 16 ? 4 : 3;
    groups.sort((a, b) => b.w - a.w);
    // a quiz of nothing but true-or-false teaches little: they are at most a third, as long as the facts allow something else
    const later: Made[] = [];
    let judged = 0;
    const tf = (q: Made) => q.type === 'true_false' || q.type === 'modified_true_false';
    for (let round = 0; round < most; round++) for (const g of groups) {
      if (out.length - base >= room) break;
      const q = g.q[round];
      if (!q) continue;
      if (tf(q) && judged >= 3 && judged >= (out.length - base + 1) * 0.36) { later.push(q); continue; }
      if (keep(q) && tf(q)) judged++;
    }
    for (const q of later) { if (out.length - base >= Math.min(room, 24) || judged > (out.length - base) * 0.5) break; if (keep(q)) judged++; }
    return out.map(strict);
  });
}

const problemData = (p: NonNullable<ReturnType<typeof formulaProblem>>): QuestionData => ({ answerKind: 'number', answer: String(p.answer), tolerance: 0.006, unit: p.unit || undefined, steps: p.steps });

/** last check: nothing empty, no answer standing in its own question, no choice twice */
function sound(q: Made): boolean {
  if (q.prompt.length < 4 || q.prompt.length > 900) return false;
  const d = q.data as unknown as Record<string, unknown>;
  const text = ` ${keyOf(q.prompt)} `;
  if (q.type === 'multiple_choice') {
    const c = d.choices as string[];
    return c.length >= 2 && new Set(c.map((x) => x.trim().toLowerCase())).size === c.length && c.every((x) => x.trim()) && (d.answer as number) >= 0 && (d.answer as number) < c.length && (q.own || !(keyOf(c[d.answer as number]).length > 3 && text.includes(` ${keyOf(c[d.answer as number])} `)));
  }
  if (q.type === 'identification') { const a = keyOf(String(d.answer)); return !!String(d.answer).trim() && (q.own || !(a.length > 2 && text.includes(` ${a} `))); }
  if (q.type === 'fill_blank') return (q.prompt.match(/___/g) ?? []).length >= (d.blanks as string[][]).length && (d.blanks as string[][]).every((b) => b[0]?.trim());
  if (q.type === 'enumeration') return (d.answers as string[]).filter((x) => x.trim()).length >= 2;
  if (q.type === 'matching') return new Set(d.right as string[]).size === (d.right as string[]).length;
  if (q.type === 'short_answer') return (d.keywords as string[]).length > 0;
  return true;
}

/** questions that came ready-made with their answers (a quiz spreadsheet, an exported bank, a card deck) */
/** questions of a quiz that got their answers from another file */
export function fromAnswers(list: Given[], ctx: QCtx): Made[] {
  const w: SubInput = { name: '', facts: noFacts(), cards: [], given: list, formulas: [] };
  return makeQuestions([w], ctx)[0];
}

export function givenFrom(list: FoundQuestion[]): Given[] {
  return list.flatMap((q, i): Given[] => {
    if (q.answer === undefined || q.answer === '' || (Array.isArray(q.answer) && !q.answer.length)) return [];
    let answer = q.answer;
    if (q.type === 'multiple_choice') { if (!q.choices || q.choices.length < 2) return []; if (typeof answer === 'string') { const k = q.choices.findIndex((c) => keyOf(c) === keyOf(String(answer))); if (k < 0) return []; answer = k; } }
    return [{ type: q.type, prompt: q.prompt, choices: q.choices, answer, accept: q.accept, explanation: q.explanation, u: q.unit ?? 1, n: i + 1 }];
  });
}
