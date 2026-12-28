import { describe, expect, it } from 'vitest';
import type { Question, QuestionType } from '@/types';
import { evaluateAnswer, expectedText, parseNumber } from '@/features/practice/evaluate';

const q = (type: QuestionType, data: unknown, prompt = 'Question'): Question => ({ id: 1, subject_id: 1, topic_id: null, type, difficulty: 'easy', prompt, data, explanation: '', solution: [], formula: '', common_mistakes: '', objective: '', source_document_id: null, source_page: null, source_label: '', origin: 'user', created_at: '' } as unknown as Question);
const text = (value: string) => ({ kind: 'text' as const, value });

describe('numbers the way people type them', () => {
  it('reads units, powers of ten and fractions', () => {
    expect(parseNumber('8.94 g/cm3')).toBe(8.94);
    expect(parseNumber('8.94 g/cm³')).toBe(8.94);
    expect(parseNumber('9.8 m s⁻²')).toBe(9.8);
    expect(parseNumber('1.8 x 10^-5 M')).toBeCloseTo(1.8e-5, 12);
    expect(parseNumber('6.02 × 10²³')).toBeCloseTo(6.02e23, -15);
    expect(parseNumber('3/4')).toBe(0.75);
    expect(parseNumber('25%')).toBe(25);
    expect(parseNumber('x = 5')).toBe(5);
    expect(parseNumber('1,250 pesos')).toBe(1250);
    expect(parseNumber('2pi')).toBeCloseTo(Math.PI * 2);
    expect(parseNumber('2√3')).toBeCloseTo(2 * Math.sqrt(3));
    expect(parseNumber('hello')).toBeNull();
    expect(parseNumber('')).toBeNull();
  });
  it('takes any of several right values and shows the first', () => {
    const p = q('problem_solving', { answerKind: 'number', answer: '0.024|24', unit: 'L', tolerance: 0.01 });
    expect(evaluateAnswer(p, text('24 mL')).correct).toBe(true);
    expect(evaluateAnswer(p, text('0.024')).correct).toBe(true);
    expect(evaluateAnswer(p, text('0.24')).correct).toBe(false);
    expect(expectedText(p)).toBe('0.024 L');
  });
});

describe('checking answers', () => {
  it('modified true or false takes the other names of the term too', () => {
    const m = q('modified_true_false', { answer: false, underlined: 'Lewis', correction: 'Brønsted–Lowry', accept: ['Bronsted'] });
    expect(evaluateAnswer(m, { kind: 'bool', value: false, correction: 'bronsted lowry' }).correct).toBe(true);
    expect(evaluateAnswer(m, { kind: 'bool', value: false, correction: 'Bronsted' }).correct).toBe(true);
    expect(evaluateAnswer(m, { kind: 'bool', value: false, correction: 'Arrhenius' }).correct).toBe(false);
  });
  it('modified true or false never takes the wrong word itself for the right one', () => {
    for (const [wrong, right] of [['dependent', 'independent'], ['stationary', 'stationery'], ['wave length', 'wavelength A'], ['commutator', 'commutators B'], ['Hamiltonien', 'Hamiltonian']]) {
      const m = q('modified_true_false', { answer: false, underlined: wrong, correction: right });
      expect(evaluateAnswer(m, { kind: 'bool', value: false, correction: wrong }).correct, wrong).toBe(false);
      expect(evaluateAnswer(m, { kind: 'bool', value: false, correction: right }).correct, right).toBe(true);
    }
    const m = q('modified_true_false', { answer: false, underlined: 'reduction', correction: 'oxidation' });
    expect(evaluateAnswer(m, { kind: 'bool', value: false, correction: 'oxydation' }).correct).toBe(true);
    // the answer is only half: the statement was seen to be false, the correction was not
    expect(evaluateAnswer(m, { kind: 'bool', value: false, correction: 'reduction' }).score).toBe(0.5);
  });
  it('a list accepts each item once, in any order, without small words', () => {
    const e = q('enumeration', { answers: ['Explain the purpose', 'Obtain consent', 'Listen carefully'] });
    expect(evaluateAnswer(e, { kind: 'list', values: ['listen carefully', 'explain purpose', 'obtain consent'] }).correct).toBe(true);
    const twice = evaluateAnswer(e, { kind: 'list', values: ['obtain consent', 'obtain consent', 'obtain consent'] });
    expect(twice.correct).toBe(false);
    expect(twice.score).toBeCloseTo(1 / 3);
  });
  it('a term with a close neighbour must be spelled right', () => {
    const id = q('identification', { answer: 'Glycogen', exact: true });
    expect(evaluateAnswer(id, text('glycogem')).correct).toBe(false);
    expect(evaluateAnswer(id, text('glycogen')).correct).toBe(true);
  });
});
