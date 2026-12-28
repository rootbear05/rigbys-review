import { describe, it, expect } from 'vitest';
import { supify, unsupify } from '@/utils/superscript';
import { pretty, fmt, sci, equivalent, evaluate } from '@/services/math';

describe('superscript display', () => {
  it('writes powers as superscripts', () => {
    expect(supify('x^2 + 3x^3')).toBe('x² + 3x³');
    expect(supify('10^(-5)')).toBe('10⁻⁵');
    expect(supify('e^(-2x)')).toBe('e⁻²ˣ');
    expect(supify('x^(1/2)')).toBe('x¹ᐟ²');
    expect(supify('sec(x) ^ 2')).toBe('sec(x)²');
    expect(supify('e^x')).toBe('eˣ');
  });
  it('leaves exponents it cannot show', () => {
    expect(supify('2^(x^2)')).toBe('2^(x²)');
    expect(supify('e^(πx)')).toBe('e^(πx)');
  });
  it('never prints ^ for math output', () => {
    expect(pretty('x^2 + 2*x')).not.toContain('^');
    expect(fmt(1.5e-9)).toBe('1.5 × 10⁻⁹');
    expect(sci(3.2e-4)).not.toContain('^');
  });
  it('reads superscripts back as powers', () => {
    expect(unsupify('x²')).toBe('x^2');
    expect(unsupify('e⁻²ˣ')).toBe('e^(-2x)');
    expect(equivalent('x²·3', '3x^2')).toBe(true);
    expect(equivalent(pretty('(x+1)^3'), '(x+1)^3')).toBe(true);
    expect(evaluate('2³')).toBe(8);
  });
});
