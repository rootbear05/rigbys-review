// Small rules that decide what a file is about: paragraphs that go on, words worth asking for, sentences that were cut off,
// and which of the app's own problems fit a heading.
import { describe, expect, it } from 'vitest';
import { linesToParas } from '@/features/importer/layout';
import type { ParsedDoc } from '@/features/importer/types';
import { buildReviewer } from '@/features/reviewer/build';
import { conceptsOf, isBook } from '@/features/reviewer/concepts';
import { makeLexicon, putName, withoutLead } from '@/features/reviewer/language';
import { matchSolvers } from '@/features/reviewer/solverMatch';
import { read, page } from '../importer/print';
import { allQuestions } from './helpers';

describe('paragraphs of a printed page', () => {
  const paras = (l: string[]) => linesToParas(read([page(1, l)])[0].lines).map((p) => p.text);
  it('a line that ends with "by the" goes on, also when a name with a colon comes next', () => {
    expect(paras(['The force on a moving particle is always given by the', 'Lorentz force: it depends on the charge of the particle.'])).toEqual(['The force on a moving particle is always given by the Lorentz force: it depends on the charge of the particle.']);
  });
  it('a line that is complete does not', () => {
    expect(paras(['The force on a moving particle depends on its speed.', 'Lorentz force: it depends on the charge of the particle.'])).toHaveLength(2);
  });
});

describe('what a textbook is about', () => {
  const sentence = (t: string, i: number) => `The ${t} was measured in experiment number ${i} by several groups, and they agreed about the ${t} within the limits of their instruments.`;
  const terms = ['wave function', 'ground state', 'group velocity', 'angular momentum', 'Schrödinger equation', 'uncertainty principle', 'commutator', 'spinor', 'lattice spacing', 'photon', 'fine structure', 'cross section'];
  const doc = (over: Partial<ParsedDoc> = {}): ParsedDoc => ({ title: null, unitName: 'page', warnings: [], terms: terms.map((term, i) => ({ term, pages: [i + 1] })) as never, units: terms.map((t, i) => ({ n: i + 1, blocks: [{ t: 'p', text: sentence(t, i + 1) }] })), ...over });
  const lex = (d: ParsedDoc) => makeLexicon(d.units.flatMap((u) => u.blocks.map((b) => ('text' in b ? b.text : ''))));
  it('the words of its index, as they stand in the middle of a sentence', () => {
    const d = doc(), found = conceptsOf(d, lex(d));
    expect(found.map((c) => c.name)).toEqual(expect.arrayContaining(['wave function', 'Schrödinger equation', 'spinor']));
    expect(found.find((c) => c.name === 'group velocity')).toMatchObject({ u: 3, count: 1, strong: false });
  });
  it('bold words count more, everyday words not at all, and what is never used is left out', () => {
    const d = doc({ terms: [{ term: 'parity', pages: [1] }] as never, units: [{ n: 1, blocks: [{ t: 'p', text: 'A good answer needs the wave function of the state at that time.', keys: ['wave function', 'good', 'time'] }] }] });
    expect(conceptsOf(d, lex(d))).toEqual([{ name: 'wave function', strong: true, count: 1, u: 1 }]);
  });
  it('a few words do not make a book, thirty with long paragraphs do', () => {
    const d = doc();
    expect(isBook(d, conceptsOf(d, lex(d)))).toBe(false);
    const long = doc({ units: Array.from({ length: 40 }, (_, i) => ({ n: i + 1, blocks: [{ t: 'p' as const, text: Array.from({ length: 5 }, (_, k) => sentence(terms[(i + k) % 12], i * 5 + k)).join(' ') }] })) });
    const many = Array.from({ length: 30 }, (_, i) => ({ name: `term ${i}`, strong: false, count: 1, u: 1 }));
    expect(isBook(long, many)).toBe(true);
    // notes with short lines are no book, however many terms they have
    const notes = doc({ units: Array.from({ length: 40 }, (_, i) => ({ n: i + 1, blocks: Array.from({ length: 5 }, (_, k) => ({ t: 'p' as const, text: sentence(terms[(i + k) % 12], i * 5 + k) })) })) });
    expect(isBook(notes, many)).toBe(false);
  });
});

it('a sentence that a figure or a table cuts off is not asked for', () => {
  const said = ['The nucleus is the small and heavy center of an atom.', 'A proton is a particle with a positive charge in the nucleus.', 'A neutron is a particle without a charge in the nucleus.', 'An electron is a light particle that moves around the nucleus.', 'An isotope is an atom with another number of neutrons.'];
  const talk = (i: number) => Array.from({ length: 6 }, (_, k) => `In lesson ${i * 6 + k} the nucleus and the electron of an atom are looked at again, and every student writes down what the proton does in it.`).join(' ');
  const keys = Array.from({ length: 70 }, (_, i) => ({ term: i < 5 ? ['nucleus', 'proton', 'neutron', 'electron', 'isotope'][i] : `word${i}`, pages: [1] }));
  const units = Array.from({ length: 12 }, (_, i) => ({ n: i + 1, blocks: [...(i ? [] : [{ t: 'h' as const, level: 1, text: 'The Atom' }]), { t: 'p' as const, text: `${said[i % 5]} ${talk(i)}` }, ...(i === 3 ? [{ t: 'p' as const, text: 'The neutron is a stable particle in the nucleus. For the energy of the electron in the atom there are two linearly independent' }] : [])] }));
  const all = JSON.stringify(allQuestions(buildReviewer({ title: null, unitName: 'page', warnings: [], terms: keys as never, units } as ParsedDoc, 'atoms.pdf', '')));
  expect(all).toContain('heavy center');
  expect(all).not.toContain('linearly independent');
});

describe('another name in the place of one', () => {
  const put = (s: string, old: string, name: string) => putName(s, s.indexOf(old), old.length, name);
  it('takes "the" along or leaves it', () => {
    expect(put('It is a solution to the Schrödinger equation.', 'Schrödinger equation', 'Rayleigh’s formula')).toBe('It is a solution to Rayleigh’s formula.');
    expect(put('The Rydberg formula gives the energy.', 'Rydberg formula', 'Hooke’s law')).toBe('Hooke’s law gives the energy.');
    expect(put('It follows from Hooke’s law.', 'Hooke’s law', 'Rydberg formula')).toBe('It follows from the Rydberg formula.');
    expect(put('Hooke’s law gives the force.', 'Hooke’s law', 'Rydberg formula')).toBe('The Rydberg formula gives the force.');
    expect(put('It is an operator.', 'operator', 'function')).toBe('It is a function.');
    expect(put('It follows from Hooke’s law.', 'Hooke’s law', 'Newton’s laws')).toBe('It follows from Newton’s laws.');
  });
  it('"Proof:" in front of a sentence is no part of it', () => expect(withoutLead('Proof: The sum of two even numbers is even.')).toBe('The sum of two even numbers is even.'));
});

describe('problems that fit a heading', () => {
  const text = 'The wave function of the electron is an eigenstate of the Hamiltonian. The oscillator, angular momentum, bosons and fermions, spin up and spinors are examples in quantum mechanics.';
  it.each([
    [['The Free Particle'], 'qm.free'], [['The Infinite Square Well'], 'qm.well'], [['The Harmonic Oscillator', 'Algebraic Method'], 'qm.oscillator'], [['Normalization'], 'qm.normalize'],
    [['The Hydrogen Atom', 'The Spectrum of Hydrogen'], 'qm.hydrogen'], [['Spin 1/2'], 'qm.spin'], [['Tunneling'], 'qm.barrier'], [['Two-Particle Systems', 'Bosons and Fermions'], 'qm.count'],
  ])('%s', (heads, id) => expect(matchSolvers(heads, text)).toContain(id));
  it('the same words in another subject give none', () => {
    expect(matchSolvers(['Tunneling'], 'The mole digs its tunnels at night and rests during the day.')).toEqual([]);
    expect(matchSolvers(['Momentum'], 'The team gained momentum after the first game.')).toEqual([]);
    expect(matchSolvers(['Spin'], 'A ball with spin follows a curve through the air.')).toEqual([]);
    expect(matchSolvers(['Probability'], 'The chance of rain is higher in the wet season.')).toEqual([]);
  });
  it('never more than four for one part', () => expect(matchSolvers(['Quantum Mechanics', 'Normalization', 'Momentum', 'The Free Particle', 'The Infinite Square Well', 'Tunneling', 'Spin 1/2', 'The Hydrogen Atom'], text).length).toBeLessThanOrEqual(4));
});
