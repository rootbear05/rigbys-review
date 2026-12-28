// Very long files: text without line breaks, endless tables, marks that are never closed. Nothing may be lost in silence, and nothing may hang.
import { beforeAll, describe, expect, it } from 'vitest';
import { notTooLong } from '@/features/importer/importStore';
import { readFile } from '@/features/importer/read';
import { cutLong } from '@/features/importer/structure';
import { dropBetween, joinWrapped, pieces } from '@/features/importer/textKit';
import { CannotRead, type Block, type ParsedDoc } from '@/features/importer/types';
import { browserParts, bytes, lines } from './helpers';

beforeAll(browserParts);
const read = async (name: string, text: string) => (await readFile(name, bytes(text))).doc!;
const all = (d: ParsedDoc): Block[] => d.units.flatMap((u) => u.blocks);
const text = (d: ParsedDoc) => all(d).map((b) => ('text' in b ? b.text : '')).join(' ');
const sentence = (i: number) => `Sentence number ${i} says that water of kind ${i % 7} moves through membrane ${i % 5} of the cell. `;
const timed = async <T,>(f: () => Promise<T>, most = 3000): Promise<T> => { const t = Date.now(), r = await f(); expect(Date.now() - t).toBeLessThan(most); return r; };

describe('text without line breaks', () => {
  const long = Array.from({ length: 1200 }, (_, i) => sentence(i)).join('').trim();

  it.each(['talk.txt', 'talk.md', 'talk.html'])('%s: becomes readable paragraphs, no word is lost', async (name) => {
    const d = await read(name, name.endsWith('html') ? `<html><body><p>${long}</p></body></html>` : long);
    const parts = all(d).filter((b) => b.t === 'p').map((b) => ('text' in b ? b.text : ''));
    expect(parts.length).toBeGreaterThan(60);
    expect(Math.max(...parts.map((p) => p.length))).toBeLessThan(2500);
    expect(parts.every((p) => /^Sentence number/.test(p) && /\.$/.test(p))).toBe(true);
    expect(text(d)).toBe(long);
  });

  it('a text file gets several parts, so that a source can say where', async () => {
    expect((await read('talk.txt', long)).units.length).toBeGreaterThan(20);
  });

  it('is cut after a sentence, else at a space, else anywhere', () => {
    expect(pieces('short', 900)).toEqual(['short']);
    expect(pieces(long, 900).join(' ')).toBe(long);
    expect(pieces('word '.repeat(1000), 900).every((p) => p.length <= 1440 && /^(?:word ?)+$/.test(p))).toBe(true);
    expect(pieces('x'.repeat(5000), 900).join('')).toBe('x'.repeat(5000));
  });

  it('pictures stay where they were', () => {
    const d: ParsedDoc = { title: null, unitName: 'page', warnings: [], units: [{ n: 1, blocks: [{ t: 'h', level: 1, text: 'Water' }, { t: 'p', text: long }, { t: 'p', text: 'The end.' }], pics: [{ ref: 'a', after: 1 }, { ref: 'b', after: 2 }, { ref: 'c', after: 999 }] }] };
    const u = cutLong(d).units[0];
    expect(u.pics?.map((p) => p.after)).toEqual([1, u.blocks.length - 1, u.blocks.length]);
    expect(cutLong({ ...d, units: [{ n: 1, blocks: [{ t: 'p', text: 'short' }] }] }).units[0].blocks).toHaveLength(1);
  });

  it('a "title" of a thousand letters is text', async () => {
    const d = await read('a.md', `# ${sentence(1).repeat(12)}\n\nAnd this is the rest.`);
    expect(all(d).some((b) => b.t === 'h')).toBe(false);
  });
});

describe('lines that belong together', () => {
  it('words that were cut at the end of a line are joined again', () => {
    expect(joinWrapped('This is an exam-', 'ple of it.')).toBe('This is an example of it.');
    expect(joinWrapped('a well-', 'known case')).toBe('a well-known case');
    expect(joinWrapped('one', 'two')).toBe('one two');
  });
  it('a paragraph of many wrapped lines stays one paragraph', async () => {
    const wrapped = Array.from({ length: 30 }, (_, i) => `this line has number ${String(i).padStart(2, '0')} and goes on until the margin of the page`).join('\n');
    expect(all(await read('a.txt', `The start of it all, which is a rather long line of text\n${wrapped}.`))).toHaveLength(1);
  });
});

describe('marks that are never closed', () => {
  it('cost no time', async () => {
    for (const odd of ['[', '*', '_', '|', '$x ', '`', '![', '<b>', '\\(', '==', '#', '- [', '> ']) {
      const d = await timed(() => read('odd.md', `Osmosis is the movement of water.\n\n${odd.repeat(60_000 / odd.length)}\n\nThe end is here.`));
      expect(text(d), odd).toContain('Osmosis is the movement of water.');
      expect(text(d), odd).toContain('The end is here.');
    }
  });
  it('a formula without an end is only its own line', async () => {
    const d = await read('a.md', `# Motion\n\n$$ v = d / t\n\n${Array.from({ length: 300 }, (_, i) => sentence(i)).join('\n\n')}`);
    expect(all(d).filter((b) => b.t === 'p')).toHaveLength(300);
  });
  it('a formula over several lines still works', async () => {
    const d = await read('a.md', '$$\nv = \\frac{d}{t}\n$$\n\nVelocity is distance over time.');
    expect(lines(d)).toEqual(['v = d/t', 'Velocity is distance over time.']);
  });
  it('notes between two marks are taken out', () => {
    expect(dropBetween('a<!-- x -->b<!-- y -->c', '<!--', '-->')).toBe('abc');
    expect(dropBetween('a<!-- never closed', '<!--', '-->')).toBe('a<!-- never closed');
  });
  it('links keep their words', async () => {
    const d = await read('a.md', 'See [the *cell* wall](http://x.y/z_(1)) and [[Osmosis|water moving]] and [[Diffusion]] and [notes][1].');
    expect(lines(d)).toEqual(['See the cell wall and water moving and Diffusion and notes.']);
  });
});

describe('long tables', () => {
  it('say how much of them was used', async () => {
    const rows = Array.from({ length: 6500 }, (_, i) => `term ${i},the meaning of term number ${i}`).join('\n');
    const d = await timed(() => read('big.csv', `Term,Meaning\n${rows}`));
    expect(d.warnings).toEqual(['This table has 6,501 rows; the first 6,000 were used.']);
    expect(d.cards!.length).toBeGreaterThan(5900);
    expect((await read('small.csv', 'Term,Meaning\na cell,the basic unit of life\nan atom,the basic unit of matter\na word,the basic unit of a text')).warnings).toEqual([]);
  });
  it('data files as well', async () => {
    const d = await read('big.json', JSON.stringify(Array.from({ length: 6500 }, (_, i) => ({ planet: `Planet ${i}`, moons: i, size: i * 2 }))));
    expect(d.warnings.join()).toMatch(/6,500 rows; the first 6,000/);
  });
  it('columns typed with spaces: a long list that is no table is read quickly', async () => {
    const d = await timed(() => read('log.txt', Array.from({ length: 12_000 }, (_, i) => `at ${i}   ${i % 3 ? 'then something happened here' : 'x'}   and more   of it${i % 11 ? '' : '   again   and   again   and   again'}`).join('\n')));
    expect(all(d).length).toBeGreaterThan(10);
  });
});

describe('the limit', () => {
  const doc = (units: number, letters: number): ParsedDoc => ({ title: null, unitName: 'section', warnings: [], units: Array.from({ length: units }, (_, i) => ({ n: i + 1, blocks: Array.from({ length: 10 }, () => ({ t: 'p' as const, text: 'x'.repeat(letters / 10) })) })) });
  it('takes whole parts and says how much was used', () => {
    const d = notTooLong(doc(10, 1000), 4500);
    expect(d.units).toHaveLength(4);
    expect(d.warnings.join()).toMatch(/only about the first 45% of it was used/);
  });
  it('cuts inside when there is only one part', () => {
    const d = notTooLong(doc(1, 10_000), 4500);
    expect(d.units[0].blocks).toHaveLength(4);
    expect(d.warnings).toHaveLength(1);
  });
  it('leaves everything else alone', () => { const d = doc(3, 1000); expect(notTooLong(d, 3000)).toBe(d); });
});

describe('parts inside parts', () => {
  it('thousands of levels end in a clear sentence', async () => {
    const e = await read('deep.json', '['.repeat(50_000) + ']'.repeat(50_000)).catch((x: Error) => x);
    expect(e).toBeInstanceOf(CannotRead);
    expect((e as Error).message).toMatch(/could not be read\.$/);
  });
  it('rich text with thousands of groups', async () => {
    const d = await timed(() => read('deep.rtf', `{\\rtf1 ${'{\\b x'.repeat(20_000)}${'}'.repeat(20_001)}`));
    expect(text(d).replace(/\s/g, '')).toBe('x'.repeat(20_000));
  });
  it('bold words that touch are one word, others are not', async () => {
    const d = await read('a.rtf', '{\\rtf1 {\\b Osmo}{\\b sis} is the movement of water, and {\\b diffusion} is not. Osmosis {\\b again}.\\par}');
    expect(all(d)[0]).toMatchObject({ t: 'p', keys: ['Osmosis', 'diffusion', 'again'] });
  });
});
