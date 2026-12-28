// Numbers as they are compared and as they are shown.
import { describe, expect, it } from 'vitest';
import { numbersMatch } from '@/features/practice/evaluate';
import { plural, withUnit } from '@/utils';

describe('is it the same number?', () => {
  it('always in proportion, however small or large', () => {
    expect(numbersMatch(3.0004, 3)).toBe(true);
    expect(numbersMatch(3.01, 3)).toBe(false);
    expect(numbersMatch(1e-12, 3e-12)).toBe(false);
    expect(numbersMatch(2.999e-12, 3e-12)).toBe(true);
    expect(numbersMatch(1.055e-34, 1.0546e-34)).toBe(true);
    expect(numbersMatch(1.055e-34, 6.626e-34)).toBe(false);
    expect(numbersMatch(6.02e23, 6.022e23)).toBe(true);
    expect(numbersMatch(-2, 2)).toBe(false);
  });
  it('a rough answer needs a wide limit, and nought stays nought', () => {
    expect(numbersMatch(0.26, 0.25, 0.05)).toBe(true);
    expect(numbersMatch(0.3, 0.25, 0.05)).toBe(false);
    expect(numbersMatch(0, 0)).toBe(true);
    expect(numbersMatch(0.0004, 0)).toBe(true);
    // 5% of nothing is nothing: 0.04 is not "about 0"
    expect(numbersMatch(0.04, 0, 0.05)).toBe(false);
    expect(numbersMatch(0, 1e-15)).toBe(false);
  });
});

it('a number with its unit', () => {
  expect(withUnit('26.57', '°')).toBe('26.57°');
  expect(withUnit('-13.6', 'eV')).toBe('−13.6 eV');
  expect(withUnit('-3')).toBe('−3');
  expect([withUnit('1', 'states'), withUnit('3', 'states'), withUnit('1', 'electrons'), withUnit('1', 'years')]).toEqual(['1 state', '3 states', '1 electron', '1 year']);
  // "1 as" is one attosecond, no plural
  expect(withUnit('1', 'as')).toBe('1 as');
  expect([plural(1, 'page'), plural(0, 'page'), plural(2, 'category', 'categories')]).toEqual(['1 page', '0 pages', '2 categories']);
});
