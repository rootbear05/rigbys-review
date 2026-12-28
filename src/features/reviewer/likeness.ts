// Compares names and texts: which wrong choice looks like the right one, whether two terms are one and the same,
// and where in a sentence a term stands.
import { rng, shuffle } from '@/utils';
import { bare, isVerb, keyOf, remember, singular, STOP, wordsOf } from './language';

/** more than one of them: "stars", "acids and bases" */
export const isMany = (t: string) => / and |^mga /i.test(t) || /(?:[^suo]s|ies)$/i.test(wordsOf(t.replace(/\s+(?:of|in|for|to)\b.*$/i, '')).at(-1) ?? '') || /^(?:mga)\b/i.test(t);

export const content = remember((s: string): ReadonlySet<string> => new Set(wordsOf(s).map(bare).filter((w) => w.length > 2 && !STOP.has(w)).map(singular)), 8000);
export function overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  let n = 0;
  const [few, many] = a.size <= b.size ? [a, b] : [b, a];
  for (const x of few) if (many.has(x)) n++;
  return n / Math.max(1, Math.min(a.size, b.size));
}
export const plain = remember((t: string) => keyOf(t.replace(/\([^)]*\)/g, ' ')).replace(/^(?:the|a|an|ang|mga) /, '').split(' ').map(singular).join(' '));
/** one name sits inside the other: "acid" and "weak acid" */
export const inside = (a: string, b: string) => { const x = ` ${plain(a)} `, y = ` ${plain(b)} `; return x.includes(y) || y.includes(x); };
/** "orthogonal", "degenerate", "separable": words that tell how something is, and cannot stand where a thing is asked for */
const QUALITY = /^(?:forbidden|allowed|hidden|excited|real|linear|finite|infinite|discrete|distinct|complete|closed|reduced|coherent|adiabatic|elastic|inelastic|ionic|covalent|unitary|stationary|commuting|hermitian)$|.(?:gonal|gonali[sz]able|onormal|(?<!t)ional|ical|able|ible|ous|(?<!perspect|derivat|narrat|initiat|object|alternat|addit)ive|less|(?<!hand|spoon|mouth)ful|i[sz]ed|generate|genous|metric|istic|cyclic|phobic|philic|thermic|morphic|crine)$/i;
export interface Shape { n: number; many: boolean; caps: boolean; acro: boolean; num: boolean; len: number; how: boolean }
export const shapeOf = remember((t: string): Shape => { const w = wordsOf(t); return { n: w.length, many: isMany(t), caps: w.length > 1 && w.filter((x) => /^\p{Lu}/u.test(x)).length > w.length * 0.6, acro: /^[A-Z][A-Z0-9-]{1,6}$/.test(t), num: /\d/.test(t), len: t.length, how: w.length === 1 && QUALITY.test(t) }; });
export const apart = (a: Shape, b: Shape) => Math.min(3, Math.abs(a.n - b.n)) * 0.45 + (a.many !== b.many ? 0.9 : 0) + (a.caps !== b.caps ? 0.3 : 0) + (a.acro !== b.acro ? 1.2 : 0) + (a.num !== b.num ? 1.1 : 0) + (a.how !== b.how ? 1.3 : 0) + Math.min(2.5, Math.abs(Math.log((a.len + 6) / (b.len + 6)))) * 1.3;

export interface Opt { text: string; why?: string; sub: number; sec: string }
/** In a very long file the wrong choices come from the parts around, not from all of it: near ones fit better, and comparing everything with everything takes minutes. */
export const NEAR = 400;
export const around = <T,>(list: T[], at: number, most = NEAR): T[] => {
  if (list.length <= most) return list;
  const from = Math.max(0, Math.min(list.length - most, at - (most >> 1)));
  return list.slice(from, from + most);
};
/** The best of a very long list, spread over all of it, in the old order. A topic only has room for some dozens of questions. */
export const strongest = <T,>(list: T[], worth: (x: T) => number = () => 0, most = 240): T[] => (list.length <= most ? list
  : list.map((x, i) => ({ x, i, w: worth(x), r: (i * 0.618034) % 1 })).sort((a, b) => b.w - a.w || a.r - b.r).slice(0, most).sort((a, b) => a.i - b.i).map((o) => o.x));
/** Finds which of many names could stand in a sentence, by their first word (the exact check comes afterwards). */
export function finder(names: string[]): (text: string) => number[] {
  const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  // the endings that `termRe` accepts after a name, up to two of them
  const cut = (w: string) => [w, ...(w.endsWith('es') ? [w.slice(0, -1), w.slice(0, -2)] : w.endsWith('s') ? [w.slice(0, -1)] : [])];
  const by = new Map<string, number[]>(), always: number[] = [];
  names.forEach((n, i) => {
    const first = new Set([words(n)[0], words(singular(n))[0]]);
    if (first.has(undefined as never)) { always.push(i); return; }
    for (const k of first) { const l = by.get(k); if (l) l.push(i); else by.set(k, [i]); }
  });
  return (text) => {
    const hits = new Set<number>(always);
    for (const w of new Set(words(text).flatMap(cut).flatMap(cut))) for (const i of by.get(w) ?? []) hits.add(i);
    return [...hits].sort((a, b) => a - b);
  };
}
/** wrong choices that look like the right one: near it in the file, of the same length and form, never a second right answer */
export function choose(right: Opt, pool: Opt[], n: number, seed: number, bad: (o: Opt) => boolean): Opt[] {
  const r = rng(seed);
  const own = shapeOf(right.text);
  const ranked = pool.filter((o) => plain(o.text) !== plain(right.text) && !bad(o))
    .map((o) => ({ o, s: (o.sec === right.sec ? 1.1 : 0) + (o.sub === right.sub ? 0.9 : 0) - apart(own, shapeOf(o.text)) + r() * 0.9 }))
    .sort((a, b) => b.s - a.s);
  const out: Opt[] = [];
  for (const { o } of ranked) { if (out.length >= n) break; if (!out.some((x) => plain(x.text) === plain(o.text))) out.push(o); }
  return out;
}
export function mixed(right: string, wrong: string[], seed: number): { choices: string[]; answer: number } {
  const all = shuffle([right, ...wrong], rng(seed ^ 0x5bd1e995));
  return { choices: all, answer: all.indexOf(right) };
}

/** The word stands for itself in the sentence, not as a piece of a longer name ("the magnetic ____", "the ____ operator"). */
export function wholeName(t: string, s: string): boolean {
  const at = s.search(termRe(t));
  if (at < 0) return false;
  const hit = s.match(termRe(t))![0];
  if (!notJoined(s, at, hit.length)) return false;
  const left = s.slice(0, at).trimEnd(), right = s.slice(at + hit.length).trimStart();
  const prev = bare(wordsOf(left).at(-1) ?? ''), next = bare(wordsOf(right)[0] ?? '');
  const open = !left || /[,;:("“—–]$/.test(left) || !/\p{L}/u.test(prev) || STOP.has(prev) || FUNCTION.test(prev) || isVerb(prev) && !/(?:ed|ing|en)$/.test(prev) || /ly$/.test(prev);
  // "the set of all ____ functions": the next word is a thing, although it could also be a verb
  const thing = THINGS.test(next) && !/^\p{L}+\s+(?:as|like|to|when|if)\b/u.test(right);
  const close = !right || /^[,.;:)"”—–?!]/.test(right) || !/^[\p{L}]/u.test(next) || STOP.has(next) || FUNCTION.test(next) || (isVerb(next) && !thing) || /ly$/.test(next);
  return open && close;
}
/** "spin" in "the spin-up component" is only a piece of a word */
export const notJoined = (s: string, at: number, length: number) => !/[-‐]$/.test(s.slice(0, at)) && !/^[-‐][\p{L}\p{N}]/u.test(s.slice(at + length))
  // "A function can map one set to another": there it is a verb, not the thing
  && !(!/\s/.test(s.slice(at, at + length).trim()) && /\b(?:can|could|will|would|shall|should|may|might|must|cannot|can['’]t)\s+$/i.test(s.slice(0, at)));
const THINGS = /^(?:functions?|states?|forms?|measures?|processes|studies|study|results?|tests?|forces?|fields?|works?|values?|points?|orders?|ranges?|rates?|sets?|structures?|levels?|controls?|designs?|changes?|reports?|causes?|effects?|limits?|shifts?|signals?|waves?|marks?|parts?|terms?|numbers?|factors?|operators?|equations?|matri(?:x|ces)|vectors?|spaces?)$/;
const FUNCTION = /^(?:the|an?|of|in|on|at|by|to|for|from|with|and|or|nor|but|as|than|that|this|these|those|its|their|his|her|our|your|my|any|every|each|all|no|some|both|either|neither|is|are|was|were|be|been|has|have|had|can|could|will|would|shall|should|may|might|must|does|do|did|not|only|also|just|so-called|called|into|onto|through|between|under|over|if|when|where|which|who|whose|because|since|while|then|there|here|ang|ng|mga|sa|ay|na|si|ni)$/;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const termPattern = remember((t: string) => { const w = singular(t); const body = w !== t ? `${esc(w)}(?:e?s)?|${esc(t)}` : esc(t); return new RegExp(`(?<![\\p{L}\\p{N}])(?:${body})(?:['’]s|s|es)?(?![\\p{L}\\p{N}])`, 'giu'); }, 6000);
export const termRe = (t: string) => { const r = termPattern(t); r.lastIndex = 0; return r; };
const formsOf = remember((t: string) => [...new Set([t, singular(t)].map((x) => x.toLowerCase()))]);
const LETTER = /[\p{L}\p{N}]/u, ENDING = /^(?:e?s)?(?:['’]s|s|es)?(?![\p{L}\p{N}])/u;
/** Is the term named in the text? The same answer as from `termRe`, but without building a pattern for every term, which takes far longer than using it. */
export const names = (t: string, text: string, small = text.toLowerCase()) => formsOf(t).some((x) => {
  for (let i = small.indexOf(x); i >= 0; i = small.indexOf(x, i + 1)) if (!(i && LETTER.test(small[i - 1])) && ENDING.test(small.slice(i + x.length, i + x.length + 6))) return true;
  return false;
});
