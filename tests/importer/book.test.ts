// A small textbook, set in type and read like a scan: running heads, contents pages, exercises and the index at the end
// say what the chapters are, where they begin and which words matter.
import { beforeAll, describe, expect, it } from 'vitest';
import { alike, roman } from '@/features/importer/book';
import { finishScan } from '@/features/importer/readers/scan';
import { joinPages, type PageIn } from '@/features/importer/readers/pdf';
import type { ParsedDoc } from '@/features/importer/types';
import { buildReviewer } from '@/features/reviewer/build';
import { browserParts } from './helpers';
import { page, see, stats, talk } from './print';
import { readScanPage, ScanStats } from '@/features/importer/readers/scan';

beforeAll(browserParts);

interface Section { title: string; at: number; term: string; means: string }
const CHAPTERS: { title: string; sections: Section[] }[] = [
  { title: 'The Wave Function', sections: [
    { title: 'Probability', at: 1, term: 'probability density', means: 'the square of the wave function at one place' },
    { title: 'Normalization', at: 5, term: 'normalized state', means: 'a state for which the total probability is one' },
    { title: 'Momentum', at: 9, term: 'expectation value', means: 'the average of many measurements on particles in the same state' }] },
  { title: 'Stationary States', sections: [
    { title: 'The Square Well', at: 13, term: 'ground state', means: 'the state with the lowest energy that is possible' },
    { title: 'The Free Particle', at: 17, term: 'wave packet', means: 'a sum of many waves that travels like a particle' },
    { title: 'Tunneling', at: 21, term: 'transmission coefficient', means: 'the part of a beam that comes through a barrier' }] },
  { title: 'Formalism', sections: [
    { title: 'Observables', at: 25, term: 'hermitian operator', means: 'an operator that stands for something that can be measured' },
    { title: 'Operators', at: 29, term: 'commutator', means: 'the difference between two operators in one order and in the other' },
    { title: 'Uncertainty', at: 33, term: 'incompatible observables', means: 'two quantities that have no common states' }] },
];
const OFFSET = 3, LAST = 38, TOTAL = OFFSET + LAST;
// (every page says something else: lines that come back on many pages are taken for running heads)
const WHO = ['particle', 'electron', 'proton', 'neutron', 'atom', 'photon', 'nucleus'], HOW = ['quickly', 'slowly', 'freely', 'rarely', 'often'], WHERE = ['in a box', 'near a wall', 'on a ring', 'behind a barrier', 'inside a crystal', 'far from the others'];
const body = (n: number) => Array.from({ length: 6 }, (_, i) => `The ${WHO[(n * 3 + i * 2) % 7]} moves ${HOW[(n + i * 3) % 5]} ${WHERE[(n * 5 + i) % 6]} when the ${WHO[(n + i * 4 + 1) % 7]} is ${WHERE[(n + i * 2) % 6]}.`);
const heads = { chapter: (n: number) => `Chap. ${n} ${CHAPTERS[n - 1].title}`, section: (n: number, s: number) => `Sec. ${n}.${s}: ${CHAPTERS[n - 1].sections[s - 1].title}` };

function pages() {
  const out = [page(1, [['SMALL QUANTUM BOOK', { size: 80, x: 380 }]], 700)];
  const list = CHAPTERS.flatMap((c, i) => [`CHAPTER ${i + 1} ${c.title.toUpperCase()}, ${c.sections[0].at}`, ...c.sections.map((s, k) => `${i + 1}.${k + 1} ${s.title}, ${s.at}`)]);
  out.push(page(2, [['CONTENTS', { size: 60 }], '', ...list.map((t): [string, object] => [t, { x: /^CH/.test(t) ? 280 : 360 }]), 'INDEX, 37']));
  out.push(page(3, [['PREFACE', { size: 60 }], '', 'This book was written for students in their second year.', 'I thank everybody who helped me with it and found my mistakes.']));
  for (let n = 1; n <= 36; n++) {
    const c = CHAPTERS.findIndex((x, i) => n >= x.sections[0].at && (!CHAPTERS[i + 1] || n < CHAPTERS[i + 1].sections[0].at)), k = CHAPTERS[c].sections.findLastIndex((x) => n >= x.at), s = CHAPTERS[c].sections[k];
    const lines: (string | [string, object])[] = [];
    const opens = n === CHAPTERS[c].sections[0].at;
    // a chapter begins without a running head
    if (!opens) lines.push([n % 2 ? `${heads.section(c + 1, k + 1)}` : `${n} ${heads.chapter(c + 1)}`, { y: 200, ...(n % 2 ? { end: String(n) } : {}) }]);
    if (opens) lines.push([`CHAPTER ${c + 1}`, { size: 44 }], '', [CHAPTERS[c].title.toUpperCase(), { size: 70 }], '');
    if (n === s.at) lines.push([`${c + 1}.${k + 1} *${s.title.toUpperCase().replace(/ /g, '* *')}*`, {}], '', `The *${s.term.replace(/ /g, '* *')}* is ${s.means}.`);
    lines.push(...body(n));
    if (n % 6 === 0) lines.push('', `*Problem* *${c + 1}.${(n / 6 - 1) % 2 + 1}* Suppose the particle is in the state number ${n}.`, 'What is the probability of finding it in the left half?', '');
    out.push(page(n + OFFSET, lines));
  }
  const words = CHAPTERS.flatMap((c) => c.sections).flatMap((s) => [`${s.term[0].toUpperCase()}${s.term.slice(1)}, ${s.at}, ${s.at + 2}`, `${s.title}, ${s.at}`]).sort();
  for (const [i, half] of [words.slice(0, 9), words.slice(9)].entries()) out.push(page(37 + i + OFFSET, [...(i ? [['38 Index', { y: 200 }] as [string, object]] : [['INDEX', { size: 60 }] as [string, object], '']), ...half]));
  return out;
}

async function book(last = TOTAL): Promise<ParsedDoc> {
  const known = new ScanStats(), all = pages().slice(0, last);
  [...all, ...talk(900)].forEach((p) => known.add(p));
  const now = all.map((p): PageIn => { const r = readScanPage(p, known); return { page: p.page, lines: r.lines, notes: r.notes, width: p.pw, height: p.ph, scan: true }; });
  finishScan(now);
  return { title: null, unitName: 'page', warnings: [], ...(await joinPages(now, { marks: [], last, total: TOTAL, visual: new Set() })) };
}
const texts = (d: ParsedDoc) => d.units.flatMap((u) => u.blocks.flatMap((b) => ('text' in b ? [see(b.text)] : [])));
const titles = (d: ParsedDoc) => d.units.flatMap((u) => u.blocks.flatMap((b) => (b.t === 'h' ? [`${'·'.repeat(b.level - 1)}${b.text} (${u.n})`] : [])));

describe('a scanned textbook', () => {
  let doc: ParsedDoc;
  beforeAll(async () => { doc = await book(); });

  it('its chapters and sections come from the contents pages, and stand on the right page', () => {
    expect(titles(doc)).toEqual(CHAPTERS.flatMap((c, i) => [`Chapter ${i + 1} ${c.title} (${c.sections[0].at + OFFSET})`, ...c.sections.map((s, k) => `·${i + 1}.${k + 1} ${s.title} (${s.at + OFFSET})`)]));
    expect(doc.sure).toBe(true);
  });
  it('running heads, page numbers, contents, preface and index are no text', () => {
    const all = texts(doc).join('\n');
    expect(all).not.toMatch(/Chap\.|Sec\.|I thank everybody|CONTENTS|SMALL QUANTUM|INDEX/);
    for (const n of [2, 17, 36]) expect(all).toContain(body(n)[2]);
    expect(doc.units[0].n).toBe(1 + OFFSET);
  });
  it('the index gives its words with their pages in the file', () => {
    expect(doc.terms).toContainEqual({ term: 'Expectation value', pages: [9 + OFFSET, 11 + OFFSET] });
    expect(doc.terms!.map((t) => t.term).sort()).toEqual(CHAPTERS.flatMap((c) => c.sections).flatMap((s) => [`${s.term[0].toUpperCase()}${s.term.slice(1)}`, s.title]).sort());
  });
  it('exercises are marked with their numbers', () => {
    const tasks = doc.units.flatMap((u) => u.blocks.flatMap((b) => ('task' in b && b.task ? [b.task] : [])));
    expect([...new Set(tasks)]).toEqual(['1.1', '1.2', '2.1', '2.2', '3.1', '3.2']);
  });

  it('becomes a reviewer with one topic for every chapter, and asks about what the book explains', () => {
    const b = buildReviewer(doc, 'Small quantum book.pdf', 'Physics');
    const topics = b.topics.flatMap((t) => [t, ...t.subs]), prompts = JSON.stringify(topics.map((t) => t.questions));
    for (const c of CHAPTERS) expect(topics.map((t) => t.name).join(' | ')).toContain(c.title);
    const asked = CHAPTERS.flatMap((c) => c.sections).filter((s) => prompts.toLowerCase().includes(s.term));
    expect(asked).toHaveLength(9);
    // an exercise is a task for the student, nothing in it is a fact
    expect(prompts).not.toMatch(/Suppose the particle/);
    expect(JSON.stringify(topics.map((t) => t.sections))).toContain('"tag":"task"');
  });

  it('while it is still being read, a section that is cut off waits for its end', async () => {
    const half = await book(20);
    expect(half.part).toEqual({ book: true });
    expect(titles(half).at(-1)).toBe('·2.1 The Square Well (16)');
    expect(half.units.at(-1)!.n).toBe(19);
  });
});

describe('small tools', () => {
  it('two titles are alike although one was read badly', () => {
    expect(alike('THE FREE PARTICLE', 'The Free Partide')).toBeGreaterThan(0.8);
    expect(alike('The Free Particle', 'The Hydrogen Atom')).toBeLessThan(0.5);
    expect(alike('', '12')).toBe(0);
  });
  it('roman page numbers', () => {
    expect(['i', 'iv', 'ix', 'xiv', 'XL', 'mix', 'vill', 'll', ''].map(roman)).toEqual([1, 4, 9, 14, 40, null, null, null, null]);
  });
  it('the test book is one that the reader takes for a book', () => { expect(stats()).toBeInstanceOf(ScanStats); });
});
