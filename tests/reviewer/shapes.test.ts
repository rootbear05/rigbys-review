// Files come in every shape. Whatever stands in a file must reach its lessons, its search and its questions:
// twelve facts, each with a term of its own, in many small files that are laid out differently.
import { describe, expect, it } from 'vitest';
import { buildReviewer, type Built } from '@/features/reviewer/build';
import type { Block, ParsedDoc, Unit } from '@/features/importer/types';

const FACTS: [string, string][] = [
  ['nucleus', 'the part of the cell that holds the DNA'], ['ribosome', 'the place in the cell where proteins are built'], ['cell membrane', 'the thin skin that lets food in and waste out'],
  ['mitochondrion', 'the part of the cell that turns sugar into energy'], ['cytoplasm', 'the jelly that fills the space inside a cell'], ['vacuole', 'a bag in the cell that stores water and salts'],
  ['lysosome', 'the small bag that breaks down what the cell no longer needs'], ['chromosome', 'a long thread of DNA with many genes on it'], ['plasma', 'the yellow liquid in which the blood cells swim'],
  ['hemoglobin', 'the red protein that carries oxygen through the body'], ['platelet', 'a small piece of a cell that closes wounds'], ['artery', 'a vessel that takes blood away from the heart'],
];
const all = FACTS.map((_, i) => i);
const say = (i: number) => `The ${FACTS[i][0]} is ${FACTS[i][1]}.`;
const p = (i: number): Block => ({ t: 'p', text: say(i) });
const li = (i: number): Block => ({ t: 'li', depth: 0, text: say(i) });
const item = (text: string): Block => ({ t: 'li', depth: 0, text });
const h = (text: string, level = 1): Block => ({ t: 'h', level, text });
const u = (n: number, ...blocks: Block[]): Unit => ({ n, blocks });
const long = (i: number): Block => ({ t: 'p', text: `${say(i)} It was first seen under a microscope many years ago, when better glass was made. Since then it has been studied in many plants and animals. Without it no living thing could stay alive for long, because its work is needed every second.` });
const slides = { deck: true, unitName: 'slide' } as const;

/** name → the file, and the names its topics should have */
const SHAPES: Record<string, [Partial<ParsedDoc> & { units: Unit[] }, string[]?]> = {
  'one page with one heading': [{ units: [u(1, h('The Cell'), ...all.map(p))] }, ['The Cell']],
  'no heading at all': [{ units: [u(1, ...all.map(p))] }, ['cells']],
  'no heading, a page for every sentence': [{ units: all.map((i) => u(i + 1, p(i))) }, ['cells']],
  'a cover, then text without headings': [{ units: [u(1, h('The Cell')), ...all.map((i) => u(i + 2, p(i)))] }, ['The Cell']],
  'a cover with names, then text': [{ units: [u(1, h('Republic of the Philippines'), h('Module 1'), h('The Cell'), { t: 'p', text: 'Juan dela Cruz' }), ...all.map((i) => u(i + 2, p(i)))] }, ['Module 1 – The Cell']],
  'a cover, then long text': [{ units: [u(1, h('The Cell')), ...all.map((i) => u(i + 2, long(i)))] }],
  'a first page that already says something': [{ units: [u(1, h('The Cell'), p(0)), ...all.slice(1).map((i) => u(i + 1, p(i)))] }, ['The Cell']],
  'a cover, contents, text': [{ units: [u(1, h('The Cell')), u(2, h('Contents'), item('The Cell ..... 3'), item('The Blood ..... 9')), ...all.map((i) => u(i + 3, ...(i === 0 ? [h('The Cell')] : i === 8 ? [h('The Blood')] : []), p(i)))] }],
  '"Contents" as the last heading': [{ units: [u(1, h('The Cell')), u(2, h('Contents'), item('Parts of the cell'), item('The blood')), ...all.map((i) => u(i + 3, p(i)))] }, ['The Cell']],
  '"References" over everything': [{ units: [u(1, h('References'), ...all.map(p))] }, ['cells']],
  '"Learning Objectives" over everything': [{ units: [u(1, h('Learning Objectives'), item('Describe the parts of the cell'), item('To explain what every part does.'), ...all.map(p))] }, ['cells']],
  'a "Thank you" slide in front': [{ ...slides, units: [u(1, h('Thank you')), ...all.map((i) => u(i + 2, h(`Part ${i + 1}`), li(i)))] }],
  'slides without titles': [{ ...slides, units: [u(1, h('The Cell')), ...all.map((i) => u(i + 2, li(i)))] }, ['The Cell']],
  'slides that all have the same title': [{ ...slides, units: all.map((i) => u(i + 1, h('The Cell'), li(i))) }, ['The Cell']],
  'a first slide with title and text': [{ ...slides, units: [u(1, h('The Cell'), li(0), li(1)), ...all.slice(2).map((i) => u(i, h(`The ${FACTS[i][0]}`), li(i)))] }],
  'a heading for every sentence': [{ units: [u(1, ...all.flatMap((i) => [h(`Part ${i + 1}`), p(i)]))] }],
  'groups with a number': [{ units: [u(1, ...all.flatMap((i) => (i % 4 ? [p(i)] : [h(`Group ${i / 4 + 1}`, 2), p(i)])))] }, ['cells', 'Group 1', 'Group 2', 'Group 3']],
  'chapters without names': [{ units: all.map((i) => u(i + 1, ...(i % 4 ? [] : [h(`Chapter ${i / 4 + 1}`)]), p(i))) }, ['cells', 'Chapter 1', 'Chapter 2', 'Chapter 3']],
  'one activity': [{ units: [u(1, h('Activity 1'), ...all.map(p))] }, ['cells']],
  'only a summary': [{ units: [u(1, h('Summary'), ...all.map(p))] }, ['cells']],
  '"Example" over everything': [{ units: [u(1, h('Example'), ...all.map(p))] }, ['cells']],
  'only an introduction': [{ units: [u(1, h('Introduction'), ...all.map(p))] }, ['cells']],
  'a table': [{ units: [u(1, h('The Cell'), { t: 'table', rows: [['Part', 'Meaning'], ...FACTS] })] }, ['The Cell']],
  'a table without a first line': [{ units: [u(1, { t: 'table', rows: FACTS })] }, ['cells']],
  'a Word file in sections': [{ unitName: 'section', units: [u(1, h('The Cell')), ...all.map((i) => u(i + 2, p(i)))] }, ['The Cell']],
  'an e-book in chapters': [{ unitName: 'chapter', units: [u(1, h('The Cell')), ...all.map((i) => u(i + 2, p(i)))] }, ['The Cell']],
  'the first pages of a scanned book': [{ sure: true, part: { book: true }, units: [u(1, h('Chapter 1 The Cell'), p(0)), ...all.slice(1).map((i) => u(i + 1, p(i)))] }, ['Chapter 1 – The Cell']],
  'a scanned book': [{ sure: true, units: [u(1, h('Chapter 1 The Cell'), p(0)), ...all.slice(1).map((i) => u(i + 1, ...(i === 8 ? [h('Chapter 2 The Blood')] : []), p(i)))] }, ['cells', 'Chapter 1 – The Cell', 'Chapter 2 – The Blood']],
};
const build = (doc: Partial<ParsedDoc> & { units: Unit[] }): Built => buildReviewer({ title: null, unitName: 'page', warnings: [], ...doc }, 'cells.pdf', 'Biology');
const topicsOf = (b: Built) => b.topics.flatMap((t) => [t, ...t.subs]);

describe('nothing that a file says is lost', () => {
  it.each(Object.entries(SHAPES))('%s', (_name, [doc, names]) => {
    const topics = topicsOf(build(doc));
    const missing = (x: unknown) => FACTS.map(([t]) => t).filter((t) => !JSON.stringify(x).toLowerCase().includes(t));
    expect(missing(topics.map((t) => t.sections)), 'lessons').toEqual([]);
    expect(missing(topics.map((t) => t.passages)), 'search').toEqual([]);
    expect(missing(topics.map((t) => [t.questions, t.cards])), 'questions and cards').toEqual([]);
    expect(topics.reduce((n, t) => n + t.questions.length, 0)).toBeGreaterThan(24);
    if (names) expect(topics.map((t) => t.name)).toEqual(names);
  });
});

describe('what is no text to learn stays out', () => {
  const text = (b: Built) => JSON.stringify(topicsOf(b).map((t) => [t.sections, t.questions, t.cards]));
  it('contents, sources and greetings', () => {
    const b = build({ units: [
      u(1, h('The Cell'), { t: 'p', text: 'Prepared by: Juan dela Cruz' }),
      u(2, h('Contents'), item('How cells make energy ..... 3'), item('What the nucleus does ..... 5'), item('Why blood is red ..... 9')),
      u(3, h('The Cell'), ...all.slice(0, 6).map(p)), u(4, h('The Blood'), ...all.slice(6).map(p)),
      u(5, h('References'), { t: 'p', text: 'Alberts, B. (2015). How the cell works. Garland Science.' }, { t: 'p', text: 'Campbell Biology shows how life works. Pearson, New York, 2017.' }, { t: 'p', text: 'Retrieved from https://www.example.org/what-the-cell-does.' }, { t: 'p', text: 'The human body explains how blood flows, 3rd ed. 2, Science Press.' }),
      u(6, h('Thank you for listening!'), { t: 'p', text: 'You can ask your teacher when something is not clear.' }),
    ] });
    for (const word of ['Juan', 'Alberts', 'Pearson', 'example.org', 'Science Press', 'ask your teacher', 'Why blood is red']) expect(text(b), word).not.toContain(word);
  });
  it('goals are goals, not text', () => {
    const b = build({ units: [u(1, h('The Cell'), h('Specific Objectives', 2), item('To explain how a cell makes its energy.'), item('To name the parts that build proteins.'), item('Students know why the blood is red.'), h('Parts', 2), ...all.map(p))] });
    expect(b.topics[0].objectives.join(' ')).toMatch(/explain how a cell makes.*name the parts.*know why the blood/i);
    expect(JSON.stringify(topicsOf(b).map((t) => t.questions))).not.toMatch(/name the parts|why the blood/i);
  });
});
