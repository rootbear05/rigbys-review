// Scanned pages: from the raw reading of the letters to clean lines, with a cut-out of the print wherever something could not be read.
import { describe, expect, it } from 'vitest';
import { finishScan, mend, type PageScan } from '@/features/importer/readers/scan';
import { grow, shrink } from '@/features/importer/readers/scanner';
import { scansToUnits } from '@/features/importer/readers/scanText';
import type { Line } from '@/features/importer/layout';
import { readRef, splitCuts, type Cut } from '@/utils/cuts';
import { PX, lines, page, read, row, stats, talk } from './print';

const one = (l: Parameters<typeof page>[1]) => read([page(1, l)])[0];
const text = (l: Parameters<typeof page>[1]) => lines(one(l)).join(' ');
const K = 595.22 / PX.w;

describe('words and symbols', () => {
  it('ordinary text stays text', () => {
    expect(text(['The state of the particle is a solution of the equation, and the', 'energy of the particle is constant.'])).toBe('The state of the particle is a solution of the equation, and the energy of the particle is constant.');
  });

  it('a symbol that was not read well is shown as it is printed', () => {
    const p = one(['The state of the particle is ¥~30 at any time, and the', 'energy of the particle is constant.']);
    const [before, cut, after] = splitCuts(p.lines[0].text) as [string, Cut, string];
    expect([before, cut.guess, after]).toEqual(['The state of the particle is ', 'ψ', ' at any time, and the']);
    // the place is on the page, in tenths of a point: the sign and a little air around it
    const [sign] = page(1, ['The state of the particle is ¥~30 at any time, and the']).rows[0].words.filter((w) => w.text === '¥');
    expect(cut).toMatchObject({ page: 1 });
    expect(Math.abs(cut.x - sign.x * K * 10)).toBeLessThan(15);
    expect(cut.w).toBeGreaterThan((sign.x2 - sign.x) * K * 10);
    expect(cut.w).toBeLessThan((sign.x2 - sign.x) * K * 10 + 40);
  });

  it('ink that nothing was read for does not leave a hole in the sentence', () => {
    expect(text(['But what if the energy of the particle {} is constant at any time, when', 'the state is a solution of the equation?'])).toContain('of the particle ⟦…⟧ is constant');
    // the removed number of a footnote is no such place
    expect(text(['The energy of the particle^12 is constant at any time, and the state of the', 'particle is a solution.'])).toContain('the particle is constant');
  });

  it('numbers and stars of footnotes are no part of the word before them', () => {
    expect(text(['The probability is constant by the solution of the equation^*: it is a', 'solution^13, and the state of the particle^2 is a sum of states.'])).toBe('The probability is constant by the solution of the equation: it is a solution, and the state of the particle is a sum of states.');
  });

  it('a dash separates a symbol from a word', () => {
    expect(text(['We measure one energy for every state E,—certain~30 values of the time are the', 'solution—the sum of the two states.'])).toBe('We measure one energy for every state ⟦E⟧,—certain values of the time are the solution—the sum of the two states.');
  });

  it('a bracket is a bracket only when it reaches below the line', () => {
    expect(text(['when we measure the energy {[|l} is also the state of the particle at any time.'])).toContain('the energy ⟦[⟧ is also');
    expect(text(['when we measure the energy [ is also the state of the particle at any time.'])).toContain('the energy [is also');
  });

  it('an article that cannot be one is a symbol', () => {
    expect(text(['The state of the particle and the energy show that A is constant at any time.'])).toContain('show that ⟦A⟧ is constant');
    expect(text(['A solution of the equation is constant, and a state is a sum of states.'])).toBe('A solution of the equation is constant, and a state is a sum of states.');
  });

  it('names and very common words are read although the engine doubts', () => {
    expect(text(["When we measure the energy, Newton's~2 equation tells the state~3 of the particle."])).toBe("When we measure the energy, Newton's equation tells the state of the particle.");
  });
});

describe('formulas', () => {
  const SUM = ['The energy of the particle with the potential at any time is a constant and', 'the solution of the equation for the wave function of the particle is then the', 'sum', ''];
  const eq = (n: string): [string, { x: number; end: string }] => ['¥~30 =~70 Ae~20 +~60 Be~20 +~50 Ce~20', { x: 700, end: n }];

  it('on a line of their own become pictures with their number', () => {
    const p = one([...SUM, eq('[2.4]'), '', 'where the energy of the particle is constant and the state is a solution of the', 'equation.']);
    expect(lines(p)).toEqual([SUM[0], SUM[1], 'sum⟪⟫', '[2.4]', '⟪⟫where the energy of the particle is constant and the state is a solution of the', 'equation.']);
    const pic = p.lines.find((l) => l.pic)!.pic!, whole = readRef(pic.wide!)!, cut = readRef(pic.ref)!;
    // the picture for questions and cards does not show the number
    expect(cut.x + cut.w).toBeLessThan(((PX.right - 120) * K) * 10);
    expect(whole.x + whole.w).toBeGreaterThan((PX.right * K) * 10 - 10);
  });

  it('a number that could not be read is found by its ink, and follows from the ones around it', () => {
    const p = one([...SUM, eq('[2.4]'), '', SUM[0], '', eq('[7~20'), '', SUM[0], '', eq('[2.6]'), '', 'The probability is constant.']);
    const pics = p.lines.filter((l) => l.pic).map((l) => l.pic!);
    expect(pics.map((x) => x.eq)).toEqual(['2.4', '2.5', '2.6']);
    const cut = readRef(pics[1].ref)!;
    expect(cut.x + cut.w).toBeLessThan(((PX.right - 60) * K) * 10);
  });

  it('numbers start again in a new chapter', () => {
    const pic = (eq: string): Line => ({ text: '', x: 0, x2: 10, y: 0, size: 14, bold: false, keys: [], cells: [], page: 1, pic: { ref: 'page:1@1,1,1,1,1', eq, say: '' } });
    const list = ['3.161', '3.162', '?', '?', '?', '4.4', '4.5'].map(pic);
    finishScan([{ lines: list }]);
    expect(list.map((l) => l.pic!.eq)).toEqual(['3.161', '3.162', '4.1', '4.2', '4.3', '4.4', '4.5']);
  });

  it('a formula that ends a paragraph stays in it', () => {
    expect(text(['The probability is constant. When we measure the energy of the particle we know that', 'T~40 +~70 R~40 =~70 1.~60', '', 'The sum of two solutions is itself a solution of the equation.'])).toBe('The probability is constant. When we measure the energy of the particle we know that ⟦T+R=1⟧. The sum of two solutions is itself a solution of the equation.');
  });
});

describe('key terms', () => {
  it('bold words are found, also with a bracket inside and over the end of a line', () => {
    const p = one(['The state of the particle is the *certain* *(constant)* *solution* of the equation, and the *probability*', '*function* is the sum of two states.']);
    expect(p.lines.flatMap((l) => l.keys)).toEqual(['certain (constant) solution', 'probability function']);
  });
});

describe('slips of the engine', () => {
  const book = stats();
  const fix = (t: string, conf: number, last = true) => { const r = row(`${t}~${conf}${last ? '' : ' of the'}`, { y: 300 }).row.words; return mend(r, 0, book).map((w) => `${w.text}${w.conf <= 10 ? '?' : ''}`); };
  it('a word that the book uses often is put right', () => {
    expect(fix('solurion', 60, false)).toEqual(['solution']);
    expect(fix('potentia].', 60, false)).toEqual(['potential.']);
  });
  it('what stays in doubt is shown as printed, and good words are not touched', () => {
    expect(fix('the:', 60)).toEqual(['the:?']);
    expect(fix('energy', 60, false)).toEqual(['energy']);
    expect(fix('xylophone', 60, false)).toEqual(['xylophone']);
  });
});

describe('kept pages', () => {
  it('a read page is stored small and comes back the same', () => {
    const p = page(7, ['The state of the particle is ¥~30 at any time, and the *probability* is', 'constant.']);
    const back = grow(shrink(p), 7);
    expect(back.ink).toEqual(p.ink);
    expect([back.page, back.w, back.h, back.pw, back.ph, back.cell]).toEqual([p.page, p.w, p.h, p.pw, p.ph, p.cell]);
    const flat = (x: PageScan) => x.rows.map((r) => r.words.map((w) => [w.text, Math.round(w.conf), Math.round(w.x), Math.round(w.x2), w.glyphs.length]));
    expect(flat(back)).toEqual(flat(p));
    expect(lines(read([back])[0])).toEqual(lines(read([p])[0]));
    expect(shrink(p).length).toBeLessThan(JSON.stringify(p).length / 2);
  });
  it('a damaged one is noticed', () => {
    expect(() => grow('{"broken', 1)).toThrow();
  });
});

describe('photos', () => {
  const PAGE = ['The state of the particle is ¥~30 at any time, and the', 'energy of the particle is constant.'];
  it('places on a page that was turned to be read are not places in the file', () => {
    const words = (p: PageScan) => scansToUnits([p, ...talk(900)], { cuts: true }).get(1)!.blocks.map((b) => ('text' in b ? b.text : '')).join(' ');
    expect(splitCuts(words(page(1, PAGE))).some((x) => typeof x !== 'string')).toBe(true);
    expect(words({ ...page(1, PAGE), turned: 90 })).toBe('The state of the particle is ψ at any time, and the energy of the particle is constant.');
  });
  it('a page of scribbles gives no text', () => {
    const p = page(1, ['a~3 ~~2 x~4 b~1 {} o~5', 'v~2 {} n~3']);
    expect(scansToUnits([p, ...talk(900)], { cuts: true }).get(1)!.blocks).toEqual([]);
  });
});
