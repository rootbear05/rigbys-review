import { describe, it, expect } from 'vitest';
import { emptyMath, mathInsert, mathInsertBox, mathInsertText, mathType, mathBackspace, mathMove, serializeMath, EmptySlotError } from '@/services/mathInput';
import { evaluate } from '@/services/math';

const typed = (text: string) => mathInsertText(emptyMath(), text);
const value = (s: ReturnType<typeof emptyMath>) => evaluate(serializeMath(s.row));

describe('structured math input', () => {
  it('xʸ takes the number before the caret as the base and puts the caret in the exponent', () => {
    let s = mathInsertBox(typed('2'), 'pow');
    expect(s.cur.path).toEqual([[0, 1]]);
    s = mathInsertText(s, '10');
    expect(serializeMath(s.row)).toBe('(2)^(10)');
    expect(value(s)).toBe(1024);
  });

  it('typing ^ on the keyboard makes a power box, never a visible caret symbol', () => {
    const s = typed('3^4');
    expect(s.row.some((t) => t === '^')).toBe(false);
    expect(value(s)).toBe(81);
  });

  it('a power box takes a whole bracket group as its base', () => {
    const s = mathInsertText(mathInsertBox(typed('(1+2)'), 'pow'), '2');
    expect(value(s)).toBe(9);
  });

  it('x² squares and leaves the caret after the box', () => {
    let s = mathInsertBox(typed('5'), 'pow', { exp: ['2'], caretAfter: true });
    s = mathInsertText(s, '+1');
    expect(value(s)).toBe(26);
  });

  it('√ and ⁿ√ boxes', () => {
    expect(value(mathInsertText(mathInsertBox(emptyMath(), 'sqrt'), '81'))).toBe(9);
    let r = mathInsertBox(emptyMath(), 'root');
    r = mathInsertText(r, '3');
    r = mathMove(r, 1); // to the radicand
    r = mathInsertText(r, '27');
    expect(value(r)).toBeCloseTo(3);
  });

  it('typing sqrt( turns into a root box', () => {
    const s = typed('sqrt(16');
    expect(typeof s.row[0]).toBe('object');
    expect(value(s)).toBe(4);
  });

  it('arrow right leaves a box so you can keep typing after it', () => {
    let s = mathInsertText(mathInsertBox(typed('2'), 'pow'), '3');
    s = mathMove(s, 1);
    s = mathInsertText(s, '*2');
    expect(value(s)).toBe(16);
  });

  it('an empty slot is reported instead of guessed', () => {
    const s = mathInsertBox(emptyMath(), 'sqrt');
    expect(() => serializeMath(s.row)).toThrow(EmptySlotError);
  });

  it('backspace removes an empty box and unwraps a root', () => {
    let s = mathBackspace(mathInsertBox(emptyMath(), 'sqrt'));
    expect(s.row).toEqual([]);
    s = mathInsertText(mathInsertBox(emptyMath(), 'sqrt'), '9');
    s = mathBackspace(mathBackspace(s)); // delete 9, then at the box start: unwrap
    expect(s.row).toEqual([]);
  });

  it('ignores characters that are not maths', () => {
    expect(mathType(emptyMath(), ';').row).toEqual([]);
    expect(mathType(emptyMath(), '"').row).toEqual([]);
  });

  it('function names become single tokens', () => {
    const s = mathInsert(typed('sin('), '0');
    expect(s.row[0]).toBe('sin(');
  });
});
