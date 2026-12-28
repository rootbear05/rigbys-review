// Rigby's lesson coaching: finds the key terms and the most important lines in a part of a lesson and writes study
// tips for it. The highlights only point at sentences that are already there; the tips are about how to study them.
import type { LessonItem, LessonSection } from '@/types';
import { NO_SPACES } from '@/features/reference_library/search';
import { escapeRegExp } from '@/utils';
import { clipText, dropCuts, shownLength, unsureCut } from '@/utils/cuts';

const word = (list: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])`, 'iu');
/** words that usually mark a sentence worth remembering, in English and Filipino */
const CUES = word('important|importantly|must|always|never|note that|notice|remember|key|essential|therefore|thus|hence|in general|in other words|the rule|called|known as|defined as|is defined|refers to|means that|is said to be|is the|are the|states that|only if|if and only if|cannot|can not|do not|does not|'
  + 'mahalaga|mahalagang|dapat|tandaan|palaging|hindi maaaring|samakatuwid|ibig sabihin|tinatawag na|tinatawag|tumutukoy sa|ay ang');
const DEFINE = word('is called|are called|is known as|are known as|is defined as|are defined as|refers to|is said to be|means|tinatawag na|tumutukoy sa|nangangahulugang|ibig sabihin');

const clean = (t: string) => t.replace(/\s*\(.*?\)\s*/g, ' ').replace(/[:.]+$/, '').trim();

/** Words worth marking across the whole lesson: the titles of its definitions and the topic's keywords. */
export function lessonKeyTerms(sections: LessonSection[], keywords: string[] = []): string[] {
  const out = new Map<string, string>();
  const add = (t: string) => { if (!out.has(t.toLowerCase())) out.set(t.toLowerCase(), t); };
  for (const s of sections) for (const it of s.items) {
    if (it.kind === 'definition' && it.title) {
      const t = clean(it.title);
      if ((t.length >= 3 || (t.length >= 2 && NO_SPACES.test(t))) && t.length <= 40 && t.split(/\s+/).length <= 5) add(t);
    }
  }
  for (const k of keywords) { const t = clean(k); if (t.length >= 4 && t.length <= 30) add(t); }
  // longest first, so "chain rule" wins over "rule"
  return [...out.values()].sort((a, b) => b.length - a.length).slice(0, 40);
}

/** finds the terms as whole words ("cell" and "cells", not "cellar"); the one group holds what was found */
export function termsRegExp(terms: string[]): RegExp | null {
  const spaced = terms.filter((t) => !NO_SPACES.test(t)).map(escapeRegExp);
  const joined = terms.filter((t) => NO_SPACES.test(t)).map(escapeRegExp);
  const parts = [...(spaced.length ? [`(?<![\\p{L}\\p{N}])(?:${spaced.join('|')})(?:es|s)?(?![\\p{L}\\p{N}])`] : []), ...joined];
  return parts.length ? new RegExp(`(${parts.join('|')})`, 'giu') : null;
}

/** Split text into sentences, keeping the exact characters so they can be matched back when rendering. */
export function sentences(text: string): string[] {
  // zero-width split points, so joining the pieces gives back the exact text ("3.14" stays whole)
  // Single line breaks don't end a sentence: text from PDFs often wraps mid-sentence.
  return text ? text.split(/(?<=[.!?]["”’')\]]?\s+|[。！？]|\n\s*\n)/).filter((s) => s.length > 0) : [];
}

/** one point of a list: how deep it stands, and the text without the tabs in front */
export const pointOf = (step: string): { depth: number; text: string } => { const depth = /^\t*/.exec(step)![0].length; return { depth, text: step.slice(depth) }; };

function itemTexts(it: LessonItem): string[] {
  switch (it.kind) {
    case 'definition': case 'text': case 'example': return [it.text];
    case 'list': return (it.steps ?? []).map((s) => pointOf(s).text);
    case 'steps': case 'summary': return it.tag === 'open' ? [] : it.steps ?? [];
    default: return [];
  }
}

export interface KeyPoint { text: string; score: number }

/** a real sentence, not a title page, header or copyright line */
function readable(s: string): boolean {
  if (/[@©]/.test(s)) return false;
  const letters = s.match(/\p{L}/gu)?.length ?? 0;
  if (NO_SPACES.test(s)) return letters >= 12;
  if (s.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length < 5) return false;
  const upper = s.match(/\p{Lu}/gu)?.length ?? 0;
  return letters > 0 && upper / letters < 0.5;
}

/** The most important sentences in a section, best first (at most `max`). */
export function keyPoints(section: LessonSection, terms: string[], max = 3): KeyPoint[] {
  const all = scoredSentences(section, terms);
  let out = all.filter((p) => p.score >= 3);
  // nothing stands out strongly: take the best of the rest, then the opening idea of the section
  if (!out.length) out = all.filter((p) => p.score >= 2).sort((a, b) => b.score - a.score).slice(0, 2);
  if (!out.length && section.id !== 'example' && all[0]) out = [{ ...all[0], score: 1 }];
  return out.sort((a, b) => b.score - a.score).slice(0, max);
}

function scoredSentences(section: LessonSection, terms: string[]): KeyPoint[] {
  const found = termsRegExp(terms);
  const termRe = found && new RegExp(found.source, 'iu');
  const seen = new Set<string>();
  const out: KeyPoint[] = [];
  section.items.forEach((it, idx) => {
    for (const block of itemTexts(it)) for (const raw of sentences(block)) {
      const s = raw.trim();
      const long = shownLength(s);
      if (long < (NO_SPACES.test(s) ? 12 : 25) || long > 220 || seen.has(s) || !readable(dropCuts(s))) continue;
      seen.add(s);
      let score = 0;
      if (CUES.test(s)) score += 2;
      if (DEFINE.test(s)) score += 2;
      if (termRe?.test(s)) score += 2;
      if (it.kind === 'definition') score += 2;
      if (it.kind === 'summary') score += 1;
      if (/=|≈|→/.test(dropCuts(s))) score += 1;
      // a sentence that is half symbols is hard to say out loud
      if (unsureCut(s) && shownLength(dropCuts(s)) < long * 0.75) score -= 1.5;
      if (idx === 0) score += 0.5; // a section usually opens with its main idea
      if (long > 200) score -= 1;
      out.push({ text: s, score });
    }
  });
  return out;
}

/** Study tips for a section, written from what kinds of content it holds. */
export function sectionTips(section: LessonSection, terms: string[]): string[] {
  const kinds = new Set(section.items.map((i) => i.kind));
  const defs = section.items.filter((i) => i.kind === 'definition' && i.title);
  const tips: string[] = [];
  if (defs.length) {
    const t = clean(defs[Math.floor(Math.random() * defs.length)].title!);
    tips.push(`Cover the definition of "${t}" with your paw (or hand, I guess) and say it in your own words. Then peek and compare.`);
    if (defs.length >= 3) tips.push(`${defs.length} terms here! Don't swallow them all at once. Learn two, test yourself, then the next two. Like eating treats one at a time. Which I never do.`);
  }
  if (section.items.some((i) => i.tag === 'open' && !i.more)) tips.push('No answer key for these questions yet. When you get one, add that file too and I\'ll match the answers for you.');
  if (section.items.some((i) => i.more || (i.kind === 'example' && i.steps?.length))) tips.push('Something here is folded up. Say your answer out loud first, THEN open it. No sneaky peeking. I invented sneaky peeking.');
  if (kinds.has('formula')) {
    tips.push('Formula alert! Write it out three times, then cover it and write it from memory. If your paw remembers, your brain does too.');
    tips.push('Before memorising a formula, say what each letter stands for. A formula you understand is way harder to forget.');
  }
  if (kinds.has('table')) tips.push('Tables are for comparing. Cover one column and fill it in from the others. Then switch columns.');
  if (kinds.has('steps')) tips.push('The order of these steps matters. Number them on paper and try the next one without looking. Mrrp!');
  if (kinds.has('list')) tips.push('Count the points in the list, close your eyes and name them. The one you forgot? That\'s the one that will be on the test.');
  if (kinds.has('example')) tips.push('Cover the solution and try each step yourself first. Peeking is allowed only AFTER you try. I\'ll be watching. 👀');
  if (kinds.has('figure')) tips.push('Click the picture to see it big. Pictures stick in memory better than words. Trust me, I remember every picture of a fish.');
  if (section.items.some((i) => i.kind === 'note' && /watch out/i.test(i.title ?? ''))) tips.push('See the "Watch out" box? That\'s a classic trap. Read it twice, so you don\'t fall in. I fell in a box once. Different kind of trap.');
  if (kinds.has('summary')) tips.push('Recap time! Read each line, then close your eyes and list them. Missed one? That\'s the one to review.');
  if (section.items.some((i) => i.citation)) tips.push('The page tags open the real page of your file. Reading what stands around it gives you the whole picture.');
  if (section.id === 'passages') tips.push('These come straight from your files. Read slowly and look for the highlighted lines. Those are the juicy bits.');
  if (terms.length) tips.push('The marked words are key terms for this topic. If you can explain each one, you\'re in great shape.');
  tips.push('Try teaching this section out loud to an imaginary student. Or a real cat. We\'re excellent listeners.');
  tips.push('Feeling foggy? Take a stretch break, then come back and read this part once more, slowly. Second reads are sneaky good.');
  return tips;
}

/** What Rigby says when he points at a key point. */
export function pointLine(p: KeyPoint, i: number, total: number): string {
  const intro = total === 1 ? 'The big idea here:'
    : i === 0 ? 'First big idea:' : i === total - 1 ? 'And the last one:' : 'Next one:';
  return `${intro} "${clipText(p.text, 190)}"`;
}
