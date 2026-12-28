// How the built-in problems read. In a file of its own so that it runs beside the solver tests.
import { describe, it, expect } from 'vitest';
import { GENERATORS, generateQuestion } from '@/features/solvers/generators';
import type { ProblemData } from '@/types';

describe('built-in problems', () => {
  it('explains every answer in clean sentences with the numbers in them', () => {
    for (const id of Object.keys(GENERATORS)) for (const diff of ['easy', 'medium', 'hard'] as const) for (let seed = 1; seed <= 8; seed++) {
      const q = generateQuestion(id, { subjectId: 1, topicId: 1, difficulty: diff, seed: seed * 7 + 3 })!, d = q.data as ProblemData;
      const texts = [q.prompt, q.explanation, q.common_mistakes, ...(q.solution ?? []), ...d.steps!.flatMap((s) => [s.prompt, s.explanation]), ...d.hints!.map((h) => h.text)];
      for (const t of texts) {
        expect(t, `${id} ${diff} ${seed}`).not.toMatch(/undefined|\bNaN\b|Infinity|\bnull\b|\[object|- -|\+ -|(?<![\d.\w])1·[a-z(]|sqrt\(|(?<!10)\^\(|\d\.\d{9,}|\blesson|\bmodule/i);
        if (t) expect(t.trim(), `${id} ${diff} ${seed}`).toBe(t);
      }
      expect(q.explanation.length, `${id} ${diff} ${seed}: ${q.explanation}`).toBeGreaterThan(20);
    }
  }, 60000);
});
