// Pieces of a scanned page in the middle of a text: they must survive every step from the reader to the screen in one piece.
import { clean } from '@/features/importer/textKit';
import { describe, expect, it } from 'vitest';
import { CutBag, CutBox, clipText, cutMark, dropCuts, each, GAP, hasCut, hasSign, HOLE, linkCuts, pieceRef, plainCuts, readRef, settleCuts, shownLength, signsIn, splitCuts, spokenCuts, titleCuts, unsureCut, type Cut } from '@/utils/cuts';

const cut = (guess: string, more: Partial<Cut> = {}): Cut => ({ page: 40, x: 604, y: 1094, w: 130, h: 98, base: 73, size: 100, guess, ...more });
const psi = cutMark(cut('¥(x,t)')), k = cutMark(cut('k', { sure: true, w: 50 }));

describe('a cut-out in a text', () => {
  it('comes back as it was put in', () => {
    expect(splitCuts(`The state ${psi} is a solution.`)).toEqual(['The state ', cut('¥(x,t)'), ' is a solution.']);
    expect(splitCuts(linkCuts(psi, 22))).toEqual([cut('¥(x,t)', { doc: 22 })]);
    // a second file number replaces the first one
    expect(splitCuts(linkCuts(linkCuts(k, 22), 5))).toEqual([cut('k', { doc: 5, sure: true, w: 50 })]);
    expect(splitCuts('no cut-out')).toEqual(['no cut-out']);
    expect(splitCuts('')).toEqual([]);
  });
  it('its guess can not break the mark', () => {
    const odd = cutMark(cut('a\uFFFBb \uFFF9c'));
    expect(splitCuts(`x ${odd} y`)).toEqual(['x ', cut('abc'), ' y']);
  });
  it('as letters, for places that can only show letters', () => {
    expect(plainCuts(`The state ${psi} with ${k}.`)).toBe('The state ¥(x,t) with k.');
    expect(plainCuts(`We find${HOLE}`)).toBe('We find');
    expect(settleCuts(`${psi} and ${k}`)).toBe(`${psi} and k`);
    expect(dropCuts(`The state ${psi} is`)).toBe('The state is');
    expect(spokenCuts(`The wave number ${k} of ${psi}, that is`)).toBe('The wave number k of …, that is');
    expect([unsureCut(`with ${k}`), unsureCut(`with ${psi}`), unsureCut('with k')]).toEqual([false, true, false]);
  });
  it('a name keeps what was read for certain, and leaves out what hangs on the rest', () => {
    expect(titleCuts(`Scattering of ${psi}`)).toBe('Scattering');
    expect(titleCuts(`The number ${k}`)).toBe('The number k');
    expect(titleCuts('The Hydrogen Atom')).toBe('The Hydrogen Atom');
  });
  it('is never cut in half when a text is shortened', () => {
    const long = `A particle in the state ${psi} moves along the line until it meets the wall of the box and comes back again.`;
    for (let n = 5; n < 110; n += 3) {
      const t = clipText(long, n);
      expect(hasCut(t) ? splitCuts(t).filter((p) => typeof p !== 'string') : [], t).toHaveLength(hasCut(t) ? 1 : 0);
      expect(plainCuts(t)).not.toMatch(/[\uFFF9-\uFFFB]|\d{3}/);
    }
  });
  it('counts as the letters that would fit in its place', () => {
    expect(shownLength('state')).toBe(5);
    expect(shownLength(`x${cutMark(cut('…', { w: 300 }))}y`)).toBe(8);
  });
  it('in an input box it is a number, and saving puts it back', () => {
    const box = new CutBox(), text = `If ${psi} and ${k}, then ${psi}.`;
    expect(box.fold(text)).toBe('If ⟦1⟧ and ⟦2⟧, then ⟦1⟧.');
    expect(box.unfold('Then ⟦2⟧ follows from ⟦1⟧ and ⟦9⟧.')).toBe(`Then ${k} follows from ${psi} and ⟦9⟧.`);
    expect(box.size).toBe(2);
  });
});

describe('while a reviewer is made', () => {
  it('every cut-out is one sign, the same one for the same piece', () => {
    const bag = new CutBag(), t = bag.pack(`${psi} is not ${k}, but ${psi}${HOLE}`);
    expect([...t.replace(/ is not | but |,/g, '')]).toHaveLength(4);
    expect(signsIn(t)).toBe(4);
    expect(hasSign(t) && t.endsWith(GAP)).toBe(true);
    expect(bag.unpack(t)).toBe(`${psi} is not ${k}, but ${psi}`);
  });
  it('packs whole lists, and leaves alone what has none', () => {
    const bag = new CutBag(), plain = { a: ['x', { b: 1 }], c: null }, data = { q: `What is ${psi}?`, options: ['1', k] };
    expect(bag.packAll(plain)).toBe(plain);
    expect(bag.unpackAll(bag.packAll(data))).toEqual(data);
    expect(each(data, (s) => s)).toBe(data);
  });
  it('a formula that ends with its own full stop gets no second one', () => {
    const bag = new CutBag(), dot = cutMark(cut('E=mc²'));
    const end = dot.replace(/\uFFFB$/, '.\uFFFB');
    expect(bag.unpack(`${bag.pack(`It is ${end}`)}.`)).toBe(`It is ${end}`);
  });
});

it('the address of a larger piece', () => {
  const ref = pieceRef(40, 604.4, 1094, 3000, 420, 152);
  expect(ref).toBe('page:40@604,1094,3000,420,152');
  expect(readRef(ref)).toEqual({ page: 40, x: 604, y: 1094, w: 3000, h: 420, size: 152 });
  expect(readRef('page:40')).toBeNull();
});

it('a file cannot bring signs of its own that the app would take for pieces of a page', () => {
  expect(clean('The energy \u{F0001}is\u{10FFFD} constant.')).toBe('The energy is constant.');
});
