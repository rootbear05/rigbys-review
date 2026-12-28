// From plain notes to a whole reviewer: topics, lessons, questions, flashcards and formulas.
import { beforeAll, describe, expect, it } from 'vitest';
import { buildReviewer } from '@/features/reviewer/build';
import { formulaProblem, solveFormula } from '@/features/reviewer/formulas';
import { evaluateAnswer as evaluate } from '@/features/practice/evaluate';
import type { Question } from '@/types';
import { browserParts } from '../importer/helpers';
import { allQuestions, allTopics, reviewer } from './helpers';

beforeAll(browserParts);

describe('notes become topics', () => {
  it('headings are the topics, and every topic has a lesson', async () => {
    const b = await reviewer('Cell Biology Notes.md');
    expect(b.topics.length).toBeGreaterThan(0);
    for (const t of allTopics(b)) {
      expect(t.name.length).toBeGreaterThan(2);
      expect(t.sections.length, t.name).toBeGreaterThan(0);
      expect(t.sections.every((s) => s.items.length > 0), t.name).toBe(true);
    }
    expect(new Set(allTopics(b).map((t) => t.key)).size).toBe(allTopics(b).length);
  });

  it('"Solutions" is a topic in chemistry, not a list of answers', async () => {
    const b = await reviewer('Chem unit.md', '# Solutions\nA solution is a homogeneous mixture of two or more substances.\nThe solvent is the substance present in the larger amount.\nThe solute is the substance that dissolves.\n\n## Molarity\nMolarity is the number of moles of solute per liter of solution.\nM = n / V\n\n# Colligative Properties\nColligative properties depend on the number of solute particles.\nBoiling point elevation is the rise of the boiling point when a solute is added.\n');
    const text = JSON.stringify(b.topics);
    expect(text).toContain('homogeneous mixture');
    expect(b.topics.flatMap((t) => t.cards).map((c) => c.front.toLowerCase())).toEqual(expect.arrayContaining(['solvent', 'solute', 'molarity']));
    expect(b.topics.flatMap((t) => t.formulas).map((f) => f.text)).toContain('M = n / V');
  });

  it('the same file always gives the same reviewer', async () => {
    expect(JSON.stringify(await reviewer('Cell Biology Notes.md'))).toBe(JSON.stringify(await reviewer('Cell Biology Notes.md')));
  });

  it('a file without readable text gives no topics instead of an error', () => {
    const b = buildReviewer({ title: null, unitName: 'page', units: [{ n: 1, blocks: [] }], warnings: [] }, 'empty.pdf');
    expect(b.topics.flatMap((t) => t.questions)).toEqual([]);
  });
});

describe('questions can be answered', () => {
  it.each(['Cell Biology Notes.md', 'Financial ratios.txt', 'Spanish vocab.csv', 'World History Quiz.txt', 'General Biology Midterm.txt', 'Pagsusulit sa Filipino.txt'])('%s', async (file) => {
    const all = allQuestions(await reviewer(file));
    expect(all.length).toBeGreaterThan(5);
    expect(new Set(all.map((q) => q.key)).size).toBe(all.length);
    for (const m of all) {
      const q = { ...m, id: 1 } as unknown as Question;
      const d = m.data as Record<string, any>;
      const at = `${m.type}: ${m.prompt}`;
      expect(m.prompt.trim().length, at).toBeGreaterThan(3);
      expect(`${m.prompt} ${JSON.stringify(m.data)}`, at).not.toMatch(/undefined|NaN|\[object/);
      if (m.type === 'multiple_choice') {
        expect(new Set(d.choices).size, at).toBe(d.choices.length);
        expect(d.answer, at).toBeGreaterThanOrEqual(0);
        expect(d.answer, at).toBeLessThan(d.choices.length);
        expect(evaluate(q, { kind: 'choice', index: d.answer }).correct, at).toBe(true);
        expect(evaluate(q, { kind: 'choice', index: (d.answer + 1) % d.choices.length }).correct, at).toBe(false);
      }
      if (m.type === 'identification') {
        expect(evaluate(q, { kind: 'text', value: d.answer }).correct, at).toBe(true);
        expect(evaluate(q, { kind: 'text', value: 'something else' }).correct, at).toBe(false);
      }
      if (m.type === 'matching') expect([...d.pairs].sort((a: number, b: number) => a - b), at).toEqual(d.left.map((_: string, i: number) => i));
      // the answer does not stand in the question
      if (m.type === 'identification' && !m.own) expect(m.prompt.toLowerCase().includes(` ${String(d.answer).toLowerCase()} `), at).toBe(false);
    }
  });

  it('term lists give flashcards', async () => {
    const b = await reviewer('Spanish vocab.csv');
    expect(allTopics(b).flatMap((t) => t.cards).length).toBeGreaterThan(5);
  });
});

describe('formulas from a file', () => {
  it('become problems with the right answer', async () => {
    const f = allTopics(await reviewer('Financial ratios.txt')).flatMap((t) => t.formulas);
    expect(f.length).toBeGreaterThan(1);
    for (const x of f) for (const seed of [1, 2, 3]) {
      const p = formulaProblem(x, seed, 'medium');
      if (!p) continue;
      expect(Number.isFinite(p.answer), x.text).toBe(true);
      expect(p.steps.length, x.text).toBeGreaterThan(0);
      expect(p.solver.steps.length, x.text).toBeGreaterThan(1);
    }
  });

  it('can be solved for any letter', async () => {
    const [f] = allTopics(await reviewer('Force.md', '# Force\nForce is the product of mass and acceleration.\nF = m × a\nwhere F is the force in newtons, m is the mass in kilograms and a is the acceleration in m/s².\n')).flatMap((t) => t.formulas);
    expect(f.text.replace(/\s/g, '')).toBe('F=m×a');
    const id = (n: string) => f.vars.find((v) => v.id === n)!.id;
    expect(solveFormula(f, id('a'), { F: 20, m: 4 })?.value).toBeCloseTo(5);
    expect(solveFormula(f, id('F'), { a: 3, m: 4 })?.value).toBeCloseTo(12);
  });
});
