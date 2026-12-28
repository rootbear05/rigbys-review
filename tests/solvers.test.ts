import { describe, it, expect } from 'vitest';
import { evaluate, equivalent, parse, simplify } from '@/services/math';
import * as D from '@/features/solvers/diffcal';
import * as C from '@/features/solvers/chem';
import * as M from '@/features/solvers/mmw';
import { asMultipleChoice, GENERATORS, generateQuestion } from '@/features/solvers/generators';
import { evaluateAnswer, parseNumber, checkStep } from '@/features/practice/evaluate';
import type { ProblemData } from '@/types';

describe('locked math', () => {
  it('evaluates normal math', () => {
    expect(evaluate('2^3 + sqrt(16)')).toBe(12);
    expect(evaluate('ln(e)')).toBeCloseTo(1);
  });
  it('blocks dangerous functions inside expressions', () => {
    expect(() => evaluate('import({}, {})')).toThrow();
    expect(() => evaluate('evaluate("1+1")')).toThrow();
    expect(() => evaluate('parse("x")')).toThrow();
    expect(() => evaluate('createUnit("foo")')).toThrow();
  });
  it('still simplifies after locking', () => {
    expect(simplify(parse('x + x')).toString()).toBe('2 * x');
  });
  it('checks equivalence', () => {
    expect(equivalent('2*x + 2', '2(x+1)')).toBe(true);
    expect(equivalent('2*x', 'x^2')).toBe(false);
  });
});

describe('diffcal', () => {
  it('tangent line from lesson 3 example: f = 8x − 3x² at x = 2', () => {
    const r = D.tangentNormal('8x - 3x^2', 2);
    expect(r.ok).toBe(true);
    expect(r.answer).toContain('Slope m = -4');
    expect(r.answer).toContain('y = -4x + 12');
  });
  it('increment method on x² − 5x', () => {
    const r = D.incrementMethod('x^2 - 5x');
    expect(r.steps.at(-1)!.math).toContain('2x − 5');
  });
  it('implicit x³ + y³ − 5xy = 0', () => {
    const r = D.implicit('x^3 + y^3 - 5x*y = 0');
    const ans = r.answer.replace('dy/dx = ', '');
    expect(equivalent(ans.replace(/·/g, '*'), '(5y - 3x^2)/(3y^2 - 5x)', ['x', 'y'])).toBe(true);
  });
  it('chain Case B: y = t³ − 3, t = 2x − 1', () => {
    const r = D.chainCaseB('t^3 - 3', '2x - 1', 't');
    expect(r.ok).toBe(true);
    expect(r.answer).toMatch(/dy\/dx/);
  });
  it('limits', () => {
    expect(D.limit('(x^2 - 4)/(x - 2)', 'x', 2).answer).toContain('= 4');
    expect(D.limit('sin(x)/x', 'x', 0).answer).toContain('= 1');
    expect(D.limit('(3x^2+1)/(6x^2-5)', 'x', 'inf').answer).toContain('1/2');
  });
});

describe('chem (module examples)', () => {
  it('weak acid 0.100 M CH3COOH Ka 1.8e-5 → pH 2.87', () => {
    expect(C.weakEquilibrium('acid', 0.1, 1.8e-5).answer).toContain('pH = 2.87');
  });
  it('dilution 10 mL of 0.100 M HCl to 250 mL → pH 2.40', () => {
    expect(C.dilution({ C1: 0.1, V1: 10, V2: 250 }, { kind: 'acid', ions: 1 }).answer).toContain('pH = 2.40');
  });
  it('mixing 25 mL 0.1 HCl with 40 mL 0.1 NaOH → pH 12.363', () => {
    expect(C.mixStrong({ Ma: 0.1, Va_mL: 25, acidH: 1, Mb: 0.1, Vb_mL: 40, baseOH: 1 }).answer).toContain('12.363');
  });
  it('H2SO4 titration needs 24.0 mL', () => {
    expect(C.neutralizationVolume({ Ma: 0.15, Va_mL: 20, acidH: 2, Mb: 0.25, baseOH: 1 }).answer).toContain('24');
  });
  it('nickel FCC density ≈ 8.90', () => {
    expect(C.cellDensity({ cell: 'FCC', M: 58.69, a_pm: 352.4 }).answer).toMatch(/8\.9/);
  });
  it('helium binding energy 28.30 MeV', () => {
    expect(C.bindingEnergy({ massDefect: 0.03038, A: 4 }).answer).toContain('28.3');
  });
  it('alpha decay of U-238 gives Th-234', () => {
    expect(C.decay({ A: 238, Z: 92 }, 'alpha').answer).toContain('Th');
  });
});

describe('mmw', () => {
  it('mod with negatives', () => {
    expect(M.mod(-7, 5)).toBe(3);
  });
  it('multiplicative inverse of 2 mod 7 is 4', () => {
    expect(M.multiplicativeInverse(2, 7).answer).toContain('is 4');
  });
  it('3x + 5 ≡ 3 (mod 4) → 2, 6, 10', () => {
    expect(M.solveCongruence(3, 5, 0, 3, 4).answer).toContain('2, 6, 10');
  });
  it('SD computational method uses N', () => {
    const s = M.computeStats([2, 4, 4, 4, 5, 5, 7, 9]);
    expect(s.sd).toBeCloseTo(2, 6);
    expect(s.variance).toBeCloseTo(4, 6);
  });
});

describe('generators + evaluation', () => {
  it('every generator produces a self-consistent problem', () => {
    for (const id of Object.keys(GENERATORS)) {
      for (const diff of ['easy', 'medium', 'hard'] as const) {
        for (let seed = 1; seed <= 6; seed++) {
          const q = generateQuestion(id, { subjectId: 1, topicId: 1, difficulty: diff, seed: seed * 977 });
          expect(q, `${id} ${diff}`).not.toBeNull();
          const d = q!.data as ProblemData;
          // "5.3" and "5.3e-25" can both be right
          const each = (x: { answerKind: string; answer: string }) => (x.answerKind === 'number' ? x.answer.split('|') : [x.answer]);
          for (const a of each(d)) expect(evaluateAnswer(q!, { kind: 'text', value: a }).correct, `${id} ${diff} seed ${seed}: ${q!.prompt} / ${a}`).toBe(true);
          for (const s of d.steps ?? []) for (const a of each(s)) expect(checkStep(s, a), `${id} step ${s.prompt} / ${a}`).toBe(true);
        }
      }
    }
  }, 60000);
  it('makes a multiple-choice version with one right answer and believable wrong ones', () => {
    for (const id of Object.keys(GENERATORS)) for (const diff of ['easy', 'medium', 'hard'] as const) for (let seed = 1; seed <= 8; seed++) {
      const q = generateQuestion(id, { subjectId: 1, topicId: 1, difficulty: diff, seed: seed * 1303 })!, d = q.data as ProblemData, m = asMultipleChoice(q, seed);
      if (m.type !== 'multiple_choice') { expect(['text', 'expression', 'coefficients']).toContain(d.answerKind); continue; }
      const { choices, answer } = m.data as { choices: string[]; answer: number };
      const about = `${id} ${diff} ${seed}: ${m.prompt} → ${choices.join(' | ')}`;
      expect(new Set(choices).size, about).toBe(choices.length);
      expect(evaluateAnswer(q, { kind: 'text', value: choices[answer] }).correct, about).toBe(true);
      expect(choices.filter((c) => evaluateAnswer(q, { kind: 'text', value: c }).correct), about).toHaveLength(1);
      // a lost sign is a common mistake with derivatives and with energies, but there is no negative amount
      if (!/^(?:diffcal|qm)\./.test(id) && Number(d.answer) >= 0) expect(choices.some((c) => /^[-−]/.test(c)), about).toBe(false);
      expect(m.prompt, about).not.toMatch(/\(type /i);
    }
  }, 60000);
  it('leads to the right pH when a weak acid is followed step by step', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const q = generateQuestion('chem.weak', { subjectId: 1, topicId: 1, difficulty: 'medium', seed: seed * 31 })!, d = q.data as ProblemData, steps = d.steps!;
      const x = Number(steps[steps.length - 2].answer), pH = q.prompt.includes('acid') ? -Math.log10(x) : 14 + Math.log10(x);
      expect(evaluateAnswer(q, { kind: 'text', value: pH.toFixed(2) }).correct, q.prompt).toBe(true);
    }
  });
  it('asks about data in ways that can be worked out step by step', () => {
    const kinds = new Set<string>();
    for (const diff of ['easy', 'medium', 'hard'] as const) for (let seed = 1; seed <= 60; seed++) {
      const q = generateQuestion('mmw.data', { subjectId: 1, topicId: 1, difficulty: diff, seed: seed * 7919 })!, d = q.data as ProblemData;
      expect(`${q.prompt} ${q.explanation} ${d.steps!.map((s) => s.prompt).join(' ')}`).not.toMatch(/lesson|undefined|NaN/i);
      kinds.add(q.prompt.match(/cumulative|percent|frequency|level of measurement|parameter|population/)![0]);
      const list = q.prompt.match(/^Scores: ([\d, ]+)\./)?.[1].split(', ').map(Number);
      if (!list) continue;
      const x = Number(q.prompt.match(/(?:of|are) (\d+)\?$/)![1]), f = list.filter((v) => v === x).length;
      const right = q.prompt.includes('cumulative') ? list.filter((v) => v <= x).length : q.prompt.includes('percent') ? (f / list.length) * 100 : f;
      expect(Number(d.answer), q.prompt).toBeCloseTo(right, 1);
    }
    expect([...kinds].sort()).toEqual(['cumulative', 'frequency', 'level of measurement', 'parameter', 'percent', 'population']);
  });
  it('parses student number formats', () => {
    expect(parseNumber('1.8 × 10^-5')).toBeCloseTo(1.8e-5);
    expect(parseNumber('3/4')).toBeCloseTo(0.75);
    expect(parseNumber('24.0 mL')).toBe(24);
    expect(parseNumber('1.8e-5')).toBeCloseTo(1.8e-5);
  });
});
