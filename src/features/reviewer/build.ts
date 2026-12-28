// One file in, one reviewer out: topics with lessons, questions, formulas and matching solvers. Nothing here touches
// the database or the screen, so the same file always gives the same result.
import type { Block, Card, FoundQuestion, ParsedDoc } from '@/features/importer/types';
import type { LessonSection } from '@/types';
import { bare, FIL_WORDS, hasVerb, keyOf, noEnd, STOP, topWords, upFirst, wordsOf, type Lexicon } from './language';
import { outline, type Piece, type Sec, type SubPlan } from './outline';
import { readQuizzes, type Given, type KeySet, type OpenSet } from './quiz';
import { CutBag, cutMark, readRef } from '@/utils/cuts';
import { conceptsOf, isBook, type Concept } from './concepts';
import { isTerm, knownTerms, names, noFacts, readFacts, sharedLabels, type Facts, type Shown } from './facts';
import { finder, names as named, notJoined, termRe, wholeName } from './likeness';
import { readFormula, type Formula } from './formulas';
import { matchSolvers } from './solverMatch';
import { givenFrom, makeQuestions, type Made, type SubInput } from './questions';
import { introSection, makeLesson, makeOverview } from './lesson';
import { deckPassages, givenPassages, openPassages, passagesOf, type Passage } from './passages';

export interface BuiltCard { key: string; kind: 'term' | 'card' | 'date' | 'formula'; front: string; back: string; u: number }

export interface BuiltTopic {
  /** recognises the topic when the file is read again, also after it was renamed */
  key: string;
  name: string;
  about: string;
  objectives: string[];
  keywords: string[];
  generators: string[];
  formulas: Formula[];
  sections: LessonSection[];
  questions: Made[];
  cards: BuiltCard[];
  passages: Passage[];
  from: number;
  to: number;
  subs: BuiltTopic[];
}
export interface Built {
  title: string;
  unitName: ParsedDoc['unitName'];
  fil: boolean;
  topics: BuiltTopic[];
  /** numbered questions without an answer in this file, with the key of the topic they stand in */
  open: (OpenSet & { topic: string })[];
  /** answer keys that fit no question here */
  keys: KeySet[];
  warnings: string[];
}

function isFilipino(doc: ParsedDoc): boolean {
  let all = 0, fil = 0;
  for (const u of doc.units) for (const b of u.blocks) {
    if (b.t === 'table' || b.t === 'code' || b.t === 'math' || b.t === 'pic') continue;
    for (const w of wordsOf(b.text)) { all++; if (FIL_WORDS.has(bare(w))) fil++; }
    if (all > 6000) break;
  }
  for (const c of doc.cards ?? []) { if (all > 6000) break; for (const w of wordsOf(`${c.front} ${c.back}`)) { all++; if (FIL_WORDS.has(bare(w))) fil++; } }
  return all > 20 && fil / all > 0.14;
}

export interface Work { plan: SubPlan | null; name: string; main: number; facts: Facts; cards: Card[]; given: Given[]; formulas: Formula[]; from: number; to: number }

/** cards and ready-made questions, in sets of a size that can be learned in one go */
function deckSets<T extends { tag?: string; unit?: number }>(list: T[], most = 45): { name: string; items: T[] }[] {
  const by = new Map<string, T[]>();
  for (const c of list) { const k = (c.tag ?? '').split('::').at(-1)!.replace(/_/g, ' ').trim(), same = by.get(k); if (same) same.push(c); else by.set(k, [c]); }
  const good = [...by].filter(([k, v]) => k && v.length >= 4);
  const rest = [...by].filter(([k, v]) => !k || v.length < 4).flatMap(([, v]) => v);
  const sets = by.size > 1 && good.length ? [...good.map(([k, items]) => ({ name: upFirst(k), items })), ...(rest.length ? [{ name: 'More cards', items: rest }] : [])] : [{ name: '', items: list }];
  return sets.flatMap((s) => {
    if (s.items.length <= most * 1.4) return [s];
    const n = Math.ceil(s.items.length / most);
    return Array.from({ length: n }, (_, i) => ({ name: `${s.name ? `${s.name}: ` : ''}Part ${i + 1}`, items: s.items.slice(Math.round((i * s.items.length) / n), Math.round(((i + 1) * s.items.length) / n)) }));
  });
}
/** "osmosis → movement of water across a membrane" is a term with its meaning, whichever side it stands on */
function cardsToDefs(cards: Card[], f: Facts, sec: string): Card[] {
  return cards.filter((c) => {
    if (c.blanks?.length) return true;
    for (const [a, b] of [[c.front, c.back], [c.back, c.front]]) {
      const n = names(noEnd(a));
      if (isTerm(n.term) && wordsOf(n.term).length <= 5 && !hasVerb(`x ${n.term}`) && wordsOf(b).length >= 4 && !/\?\s*$|\n/.test(b.trim()) && b.length <= 260) { f.defs.push({ ...n, meaning: noEnd(b), how: 'card', good: 3, u: c.unit ?? 1, sec }); return false; }
    }
    return true;
  });
}

const holds = (secs: Sec[], p: Piece): boolean => secs.some((s) => s.pieces.includes(p) || holds(s.kids, p));
const titlesIn = (secs: Sec[]): string[] => secs.flatMap((s) => [s.title, ...titlesIn(s.kids)]).filter(Boolean);
const textIn = (secs: Sec[]): string => secs.map((s) => `${s.title} ${s.pieces.map((p) => (p.b.t === 'table' ? p.b.rows.flat().join(' ') : p.b.t === 'pic' ? '' : p.b.text)).join(' ')} ${textIn(s.kids)}`).join(' ');

/** words that lead to this topic: its terms first, then what it talks about most */
function keywordsOf(name: string, w: { facts: Facts; plan: SubPlan | null }, lex: Lexicon, index: ((text: string) => string[]) | null): string[] {
  const terms = w.facts.defs.filter((d) => d.good >= 2).map((d) => d.term);
  const seen = new Set<string>();
  // a book with an index says itself which words matter: "case", "problem" and "function" are not among them
  const words = !w.plan ? [] : index ? index(textIn(w.plan.secs)) : topWords(textIn(w.plan.secs), lex, 10);
  const own = index && w.plan ? [] : wordsOf(name).filter((x) => x.length > 3 && !STOP.has(bare(x))).map(bare);
  return [...own, ...terms, ...words].filter((x) => { const k = keyOf(x); if (!k || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 24);
}

/** The terms of the book that a text names, the most telling first. Null for a file that lists too few of them. */
function termsIn(concepts: Concept[]): ((text: string) => string[]) | null {
  if (concepts.length < 60) return null;
  const near = finder(concepts.map((c) => c.name));
  return (text) => {
    const small = text.toLowerCase();
    return near(text).map((i) => concepts[i]).filter((c) => named(c.name, text, small))
      .map((c) => ({ c, n: small.split(c.name.toLowerCase()).length - 1 }))
      .map(({ c, n }) => ({ c, s: (n / (c.count + 2)) * 3 + Math.min(n, 6) * 0.25 + (c.strong ? 1 : 0) + Math.min(2, wordsOf(c.name).length) * 0.4 }))
      .sort((a, b) => b.s - a.s).slice(0, 14).map(({ c }) => c.name);
  };
}

/** what can be learned with flashcards: terms, dates, formulas and the cards of a deck */
function cardsOf(w: Work): BuiltCard[] {
  const out: BuiltCard[] = [];
  const seen = new Set<string>();
  const put = (kind: BuiltCard['kind'], front: string, back: string, u: number) => {
    const key = `${kind}|${keyOf(front).slice(0, 120)}`;
    if (!front.trim() || !back.trim() || seen.has(key) || front.length > 400 || back.length > 900) return;
    seen.add(key);
    out.push({ key, kind, front: front.trim(), back: back.trim(), u });
  };
  const f = w.facts;
  f.defs.filter((d) => d.good >= 1.8).forEach((d) => put(d.how === 'card' ? 'card' : 'term', upFirst(d.term), `${upFirst(noEnd(d.meaning))}.`, d.u));
  w.cards.forEach((c) => put('card', c.front.replace(/_{3,}/g, () => '____'), c.blanks?.length ? c.blanks.join('; ') : c.back, c.unit ?? 1));
  f.pairs.forEach((p) => { if (p.kind === 'year') put('date', p.a, upFirst(p.b), p.u); else if (p.kind !== 'number') put('term', upFirst(p.a), upFirst(p.b), p.u); });
  // a formula of a scanned book: its name on one side, the formula as it is printed on the other
  const where = (x: Shown) => (x.where ? `\n${upFirst(x.where)}.` : '');
  f.shown.filter((x) => x.name).forEach((x) => put('formula', upFirst(x.name), `${x.sign}${where(x)}${x.said && !/^(?:this|it|that|is|which)\b/i.test(x.said) ? `\n${upFirst(noEnd(x.said))}.` : ''}`, x.u));
  f.shown.filter((x) => x.lead && !x.name && (!x.weak || out.length < 6)).sort((a, b) => Number(!!a.weak) - Number(!!b.weak)).slice(0, 30).forEach((x) => put('formula', `${upFirst(x.lead)} …`, `${x.sign}${where(x)}`, x.u));
  w.formulas.filter((x) => x.name && (x.words || !keyOf(x.text).startsWith(keyOf(x.name)))).forEach((x) => put('formula', `Formula: ${upFirst(x.name)}`, x.text, f.formulas.find((y) => y.text === x.text)?.u ?? w.from));
  // a part that explains few words: its best sentences with the word that matters left out
  if (!w.cards.length && out.length < 8) for (const x of f.stmts.filter((y) => !y.weak).sort((a, b) => b.score - a.score)) {
    if (out.length >= 8) break;
    const term = [...x.keys, ...(x.terms ?? []).filter((t) => wholeName(t, x.text))].find((t) => { const hits = x.text.match(termRe(t)) ?? []; return isTerm(t) && wordsOf(t).length <= 5 && hits.length === 1 && notJoined(x.text, x.text.search(termRe(t)), hits[0].length) && !seen.has(`gap|${keyOf(t)}`); });
    if (!term || wordsOf(x.text).length - wordsOf(term).length < 5) continue;
    seen.add(`gap|${keyOf(term)}`);
    put('card', x.text.replace(termRe(term), '____'), upFirst(term), x.u);
  }
  return w.cards.length ? out.slice(0, 3000) : out.slice(0, 120);
}

/** The file with every cut-out as one sign. A formula on a line of its own gets a sign as well, so that questions can show it. */
function signed(doc: ParsedDoc, bag: CutBag): ParsedDoc {
  const block = (b: Block): Block => {
    if (b.t !== 'pic') return bag.packAll(b);
    const r = b.eq !== undefined ? readRef(b.ref) : null;
    return r ? { ...b, sign: bag.sign(cutMark({ ...r, base: r.h / 2 + r.size * 0.28, guess: (b.say ?? '').slice(0, 80) })) } : b;
  };
  return { ...doc, units: doc.units.map((u) => ({ ...u, blocks: u.blocks.map(block) })), ...(doc.cards ? { cards: bag.packAll(doc.cards) } : {}), ...(doc.questions ? { questions: bag.packAll(doc.questions) } : {}) };
}

export function buildReviewer(doc: ParsedDoc, fileName: string, subject = ''): Built {
  const bag = new CutBag();
  return bag.unpackAll(build(signed(doc, bag), fileName, subject));
}

function build(doc: ParsedDoc, fileName: string, subject: string): Built {
  const plan = outline(doc, fileName, subject);
  const quiz = readQuizzes(plan.root, fileName);
  const shared = sharedLabels(plan.root);
  const fil = isFilipino(doc);
  const works: Work[] = [];
  const concepts = conceptsOf(doc, plan.lex), known = knownTerms(concepts, isBook(doc, concepts)), index = termsIn(concepts);
  plan.mains.forEach((m, main) => m.subs.forEach((s) => {
    const facts = readFacts(s.secs, plan.lex, quiz.used, shared, known);
    facts.tables.forEach((t) => { if (!t.title) t.title = plan.title; });
    works.push({ plan: s, name: s.name, main, facts, cards: [], given: [], formulas: [], from: s.from, to: s.to });
  }));
  for (const g of quiz.given) {
    const home = (g.at && works.find((w) => w.plan && holds(w.plan.secs, g.at!))) || works.find((w) => g.u >= w.from && g.u <= w.to) || works[0];
    home?.given.push(g);
  }

  // decks of cards and tables of questions
  const extra = (list: { name: string; put: (w: Work) => void }[]) => list.forEach((x) => {
    if (list.length === 1 && works.length === 1 && !works[0].plan?.secs.some((s) => s.pieces.length > 3)) { x.put(works[0]); return; }
    const w: Work = { plan: null, name: list.length === 1 && !works.length ? '' : x.name || (works.length ? 'Cards' : ''), main: 0, facts: noFacts(), cards: [], given: [], formulas: [], from: 1, to: 1 };
    x.put(w);
    works.push(w);
  });
  if (doc.cards?.length) extra(deckSets(doc.cards).map((s) => ({ name: s.name, put: (w: Work) => { w.cards.push(...cardsToDefs(s.items, w.facts, s.name)); const us = s.items.map((c) => c.unit ?? 1); w.from = Math.min(...us); w.to = Math.max(...us); } })));
  if (doc.questions?.length) extra(deckSets<FoundQuestion>(doc.questions, 60).map((s) => ({ name: s.name || 'Questions', put: (w: Work) => { w.given.push(...givenFrom(s.items)); const us = s.items.map((c) => c.unit ?? 1); w.from = Math.min(...us); w.to = Math.max(...us); } })));

  for (const w of works) {
    const seen = new Set<string>();
    for (const x of w.facts.formulas) { const y = readFormula(x.name, x.text, x.near); const k = y && y.text.replace(/\s/g, ''); if (y && k && !seen.has(k)) { seen.add(k); w.formulas.push(y.name ? y : { ...y, name: x.name }); } }
  }
  const made = makeQuestions(works.map((w): SubInput => ({ name: w.name, facts: w.facts, cards: w.cards, given: w.given, formulas: w.formulas, from: w.from, to: w.to })), { title: plan.title, lex: plan.lex, fil, concepts });

  const mains = plan.mains.length ? plan.mains : [{ name: plan.title, about: '', objectives: [], subs: [] }];
  const topics: BuiltTopic[] = [];
  const homes = new Map<Work, string>();
  mains.forEach((m, main) => {
    const own = works.flatMap((w, i) => (w.main === main ? [{ w, q: made[i] }] : []));
    if (!own.length) return;
    const one = (name: string, x: { w: Work; q: Made[] }): BuiltTopic => ({
      key: `${keyOf(m.name)}|${keyOf(name)}`, name: name || m.name, about: '', objectives: [], keywords: keywordsOf(name || m.name, x.w, plan.lex, index),
      generators: x.w.plan ? matchSolvers([name || m.name, ...titlesIn(x.w.plan.secs)], textIn(x.w.plan.secs)) : [],
      formulas: x.w.formulas, sections: makeLesson(x.w, { fil, used: quiz.used, open: quiz.open, title: plan.title, unit: doc.unitName }), questions: x.q, cards: cardsOf(x.w), passages: [...(x.w.plan ? passagesOf(x.w.plan.secs, quiz.used) : deckPassages(x.w.facts.defs, x.w.cards, x.w.name, fil)), ...givenPassages(x.w.given, fil)], from: x.w.from, to: x.w.to, subs: [],
    });
    if (own.length === 1 && !own[0].w.name) {
      const t = one('', own[0]);
      homes.set(own[0].w, `${keyOf(m.name)}|`);
      topics.push({ ...t, key: `${keyOf(m.name)}|`, about: m.about, objectives: m.objectives, sections: [...introSection(m.about, m.objectives, [], fil), ...t.sections] });
      return;
    }
    const begin = fil ? 'Panimula' : 'Introduction';
    const subs = own.map((x, i) => one(!x.w.name ? (i ? `${fil ? 'Bahagi' : 'Part'} ${i + 1}` : begin) : i === 0 && keyOf(m.name).startsWith(`${keyOf(x.w.name)} `) && own.length > 1 ? begin : x.w.name, x));
    own.forEach((x, i) => homes.set(x.w, subs[i].key));
    const top: BuiltTopic = { key: `${keyOf(m.name)}|`, name: m.name, about: m.about, objectives: m.objectives, keywords: [...new Set(subs.flatMap((s) => s.keywords.slice(0, 5)))].slice(0, 24), generators: [], formulas: [], sections: [], questions: [], cards: [], passages: [], from: Math.min(...subs.map((s) => s.from)), to: Math.max(...subs.map((s) => s.to)), subs };
    top.sections = makeOverview(top, own.map((x) => x.w), fil);
    topics.push(top);
  });
  // which topic a question without an answer stands in
  const homeOf = (o: OpenSet): string => {
    const at = o.items[0]?.at;
    const u = o.items[0]?.u ?? 1;
    const w = works.find((x) => !!at && !!x.plan && holds(x.plan.secs, at)) ?? works.find((x) => u >= x.from && u <= x.to) ?? works[0];
    return (w && homes.get(w)) ?? '';
  };
  const open = quiz.open.map((o) => ({ title: o.title, topic: homeOf(o), items: o.items.map(({ at: _, ...q }) => q) }));
  const everyTopic = topics.flatMap((t) => [t, ...t.subs]);
  for (const o of open) everyTopic.find((t) => t.key === o.topic)?.passages.push(...openPassages(o.items, fil, o.title));
  return { title: plan.title, unitName: doc.unitName, fil, topics, open, keys: quiz.keys, warnings: doc.warnings };
}
