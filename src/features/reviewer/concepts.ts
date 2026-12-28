// The words a file is about: what its index lists, what it prints in bold and what it explains. They tell which sentences
// matter, which word of a sentence is worth asking for, and what can stand beside it as a wrong choice.
import type { ParsedDoc } from '@/features/importer/types';
import { hasSign } from '@/utils/cuts';
import { isName, keyOf, lowFirst, sentencesOf, singular, STOP, bare, wordsOf, type Lexicon } from './language';
import { isTerm } from './facts';
import { finder, names as named, plain } from './likeness';

export interface Concept {
  /** as it stands in the middle of a sentence */
  name: string;
  /** printed bold or explained somewhere */
  strong: boolean;
  /** how many sentences name it */
  count: number;
  /** page where it is named first */
  u: number;
}

const GENERAL = /^(?:zero|one|unity|infinity|energy|time|state|states|order|system|systems|units?|constants?|functions?|numbers?|problems?|notation|conventions?|examples?|solutions?|theory|methods?|properties|values?|table|law|laws|rules?|series|space|test|size|name|history|people|cost|power|light|water|life|work|value|form|part|use|case|group|class|level|type|kind|point|line|area|body)$/i;

/** "the “good” linear combinations": bold or not, an everyday adjective alone is nothing to ask for */
const PLAIN_WORD = /^(?:good|bad|better|best|worse|worst|new|old|big|small|large|great|high|low|long|short|same|different|special|simple|easy|hard|right|wrong|nice|real|main|full|empty|exact|clear|sure|possible|important|wide|narrow|deep|shallow|similar|moral|comment|complete|incomplete)$/i;

/** "Schrödinger equation" › "time-independent" → "time-independent Schrödinger equation", when that is what the text says */
function readings(term: string, of?: string): string[] {
  if (!of) return [term];
  const a = of.trim(), b = term.trim();
  const low = (x: string) => (/^\p{Lu}\p{Ll}/u.test(x) ? x[0].toLowerCase() + x.slice(1) : x);
  return [`${a} ${low(b)}`, `${b} ${low(a)}`, `${b} ${a}`, `${a} ${b}`, `${b} of ${low(a)}`, `${a} of ${low(b)}`];
}

/** the end of a bracket or of a line that was printed bold with the term */
export function tidyKey(k: string): string {
  let t = k.split(/\s*[—–]\s*|[—–]/)[0].trim();
  if (t.split(')').length > t.split('(').length) t = t.replace(/\)+$/, '');
  return t.replace(/^[^\p{L}\p{N}(]+|[^\p{L}\p{N})’']+$/gu, '').replace(/['’]s?$/u, (m) => (m.length === 1 ? '' : m)).replace(/^(?:the|an?|its|our|famous|so-called)\s+/i, '');
}

/** A textbook tells its subject in long paragraphs and names its terms in bold or in an index. There "X is Y" is mostly talk, while in
    notes, slides and modules nearly every such sentence explains something. */
export function isBook(doc: ParsedDoc, concepts: Concept[]): boolean {
  if (concepts.length < (doc.part ? 10 : 30)) return false;
  if ((doc.terms?.length ?? 0) >= 60) return true;
  let all = 0, long = 0;
  for (const u of doc.units) for (const b of u.blocks) {
    if (b.t !== 'p' && b.t !== 'li') continue;
    const n = wordsOf(b.text).length;
    all += n;
    if (b.t === 'p' && n >= 60) long += n;
  }
  return all >= 3000 && long >= all * 0.2;
}

export function conceptsOf(doc: ParsedDoc, lex: Lexicon): Concept[] {
  const names: { name: string; group: number; strong: boolean }[] = [];
  const seen = new Set<string>();
  const put = (raw: string, group: number, strong: boolean) => {
    const name = tidyKey(raw);
    if (name.length < 3 || name.length > 48 || hasSign(name) || !isTerm(name) || wordsOf(name).length > 5 || GENERAL.test(name) || PLAIN_WORD.test(name) || STOP.has(bare(name)) || (strong && !isName(name) && !/(?:ing|ed|s)\b/i.test(name))) return;
    const key = `${plain(name)}|${group}`;
    if (seen.has(key)) return;
    seen.add(key);
    names.push({ name, group, strong });
  };
  let group = 0;
  for (const u of doc.units) for (const b of u.blocks) if ((b.t === 'p' || b.t === 'li') && b.keys && !b.task) for (const k of b.keys) put(k, ++group, true);
  for (const t of doc.terms ?? []) { group++; for (const r of readings(t.term, t.of)) put(r, group, false); }
  if (!names.length) return [];

  // how often the file really uses each of them
  const at = finder(names.map((n) => n.name));
  const uses = names.map(() => ({ n: 0, u: 0 }));
  for (const u of doc.units) for (const b of u.blocks) {
    if (b.t !== 'p' && b.t !== 'li') continue;
    for (const s of sentencesOf(b.text)) { const small = s.toLowerCase(); for (const i of at(s)) if (named(names[i].name, s, small)) { if (!uses[i].n) uses[i].u = u.n; uses[i].n++; } }
  }
  // of several readings of one entry the one that is used most
  const best = new Map<number, number>();
  names.forEach((n, i) => { const b = best.get(n.group); if (uses[i].n && (b === undefined || uses[i].n > uses[b].n)) best.set(n.group, i); });
  const out = new Map<string, Concept>();
  for (const i of best.values()) {
    const { name, strong } = names[i], k = plain(name);
    const old = out.get(k);
    if (old) { old.strong ||= strong; continue; }
    // a single everyday word is no term, however often the index names it
    const w = wordsOf(name);
    if (!strong && w.length === 1 && ((lex.count.get(bare(name)) ?? 0) > 90 || name.length < 5)) continue;
    out.set(k, { name: lowFirst(name, lex), strong, count: uses[i].n, u: uses[i].u });
  }
  return [...out.values()].filter((c) => keyOf(singular(c.name)));
}
