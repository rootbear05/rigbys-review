// Books, endless tables and long lists of terms: they must give a useful reviewer in a short time, from every part of the file.
// Also: small rules of the question writer that went wrong once.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Sec } from '@/features/reviewer/outline';
import { outline } from '@/features/reviewer/outline';
import { browserParts } from '../importer/helpers';
import { allQuestions, allTopics, reviewer } from './helpers';

beforeAll(browserParts);
const timed = async <T,>(f: () => Promise<T>, most: number): Promise<T> => { const t = Date.now(), r = await f(); expect(Date.now() - t).toBeLessThan(most); return r; };

// words that look like words, always the same ones for the same number
const PARTS = ['ba', 'co', 'di', 'fe', 'gu', 'lo', 'mi', 'na', 'pe', 'ru', 'sa', 'ti', 'vo', 'zu'];
const word = (n: number) => PARTS[n % 14] + PARTS[Math.floor(n / 14) % 14] + PARTS[Math.floor(n / 196) % 14] + 'lin';
const KINDS = ['mineral', 'river', 'enzyme', 'battle', 'poem', 'muscle', 'planet', 'bridge', 'virus', 'tool', 'dance'];
const PLACES = ['the northern hills', 'warm shallow seas', 'the human liver', 'old city walls', 'dry desert soil', 'high mountain lakes', 'deep forest valleys'];
const USES = ['cutting glass', 'storing energy', 'carrying letters', 'measuring time', 'making paper', 'cleaning water', 'guarding harbours', 'dyeing cloth', 'curing fever'];
const def = (n: number) => `${word(n).replace(/^./, (c) => c.toUpperCase())} is a ${KINDS[n % 11]} from ${PLACES[n % 7]} that people use for ${USES[n % 9]} since the year ${1000 + (n * 7) % 900}.`;

describe('long files', () => {
  it('a long table is asked about from top to bottom', async () => {
    const rows = Array.from({ length: 400 }, (_, i) => `| ${word(i)} | ${KINDS[(i * 5) % 11]} ${i} | ${1 + i * 3} |`).join('\n');
    const all = allQuestions(await reviewer('elements.md', `# Things\n\n| Name | Kind | Weight |\n|---|---|---|\n${rows}\n`));
    expect(all.length).toBeGreaterThan(100);
    expect(all.length).toBeLessThanOrEqual(260);
    const text = JSON.stringify(all);
    const seen = (from: number, to: number) => Array.from({ length: to - from }, (_, k) => k + from).filter((i) => new RegExp(`${word(i)}`, 'i').test(text)).length;
    expect(seen(0, 60)).toBeGreaterThan(10);
    expect(seen(340, 400)).toBeGreaterThan(10);
  });

  it('two thousand terms: quickly, and with questions from every part', async () => {
    const b = await timed(() => reviewer('terms.md', Array.from({ length: 20 }, (_, p) => `# Part ${KINDS[p % 11]} ${p + 1}\n\n${Array.from({ length: 100 }, (_, i) => def(p * 100 + i)).join('\n\n')}`).join('\n\n')), 12_000);
    const topics = allTopics(b), all = allQuestions(b);
    expect(all.length).toBeGreaterThan(400);
    expect(new Set(all.map((q) => q.key)).size).toBe(all.length);
    for (const q of all) if (q.type === 'multiple_choice') { const c = (q.data as unknown as { choices: string[] }).choices; expect(new Set(c).size).toBe(c.length); }
    const withQuestions = new Set(all.map((q) => Math.floor((q.u ?? 1) / 4)));
    expect(withQuestions.size).toBeGreaterThan(3);
    expect(topics.every((t) => t.name.length < 90)).toBe(true);
  }, 20_000);

  it('a book without one heading gets sections, and every paragraph is in one of them', async () => {
    const paras = Array.from({ length: 900 }, (_, i) => `${def(i)} ${def(i + 900)} It is number ${i} of the long list in this book, and nobody knows why it was written down.`);
    const doc = { title: null, unitName: 'section' as const, warnings: [], units: paras.map((t, i) => ({ n: i + 1, blocks: [{ t: 'p' as const, text: t }] })) };
    const t = Date.now(), plan = outline(doc, 'book.txt');
    expect(Date.now() - t).toBeLessThan(4000);
    const secs = plan.mains.flatMap((m) => m.subs).flatMap((s) => s.secs);
    const walk = (s: Sec): string[] => [...s.pieces.map((p) => ('text' in p.b ? p.b.text : '')), ...s.kids.flatMap(walk)];
    const texts = secs.flatMap(walk);
    expect(texts).toHaveLength(900);
    expect(new Set(texts).size).toBe(900);
    const count = (s: Sec): number => (s.kids.length ? s.kids.reduce((k, x) => k + count(x), 0) : 1);
    expect(secs.reduce((k, s) => k + count(s), 0)).toBeGreaterThan(40);
  });
});

describe('rules that went wrong once', () => {
  it('a term that is only explained with itself is no definition', async () => {
    const b = await reviewer('stats.md', '# Statistics\n\nZ score: Mean + Z score\n\nThe median is the middle value of an ordered list.\n\nThe mode is the value that comes up most often in a list.\n\nThe range is the difference between the highest and the lowest value.\n');
    const text = JSON.stringify([allQuestions(b), allTopics(b).flatMap((t) => t.cards)]);
    expect(text).toMatch(/middle value/);
    expect(text).not.toMatch(/Mean \+ Z score/);
  });

  it('plural and singular names are found in the sentences about them', async () => {
    const b = await reviewer('chem.md', '# Acids and bases\n\nA base is a substance that accepts protons from other substances.\n\nAn acid is a substance that gives protons to other substances.\n\nStrong bases break apart completely when they are put in water.\n\nWeak acids only break apart a little when they are put in water.\n\nA buffer is a solution that keeps its pH when a little acid is added.\n');
    const about = allQuestions(b).filter((q) => /Strong bases/.test(q.prompt) && q.type === 'true_false');
    expect(about.length).toBeGreaterThan(0);
    expect(about.every((q) => /accepts protons|give protons|gives protons/.test(q.explanation))).toBe(true);
  });

  it('what is asked "which one does not belong" really does not belong', async () => {
    const b = await reviewer('rocks.md', '# Rocks\n\nThe three types of rocks are:\n- Igneous rock\n- Sedimentary rock\n- Metamorphic rock\n\nThe layers of the Earth are:\n- Crust\n- Mantle\n- Outer core\n- Inner core\n\nThe states of matter are:\n- Solid\n- Liquid\n- Gas\n- Plasma\n');
    const lists = [['igneous rock', 'sedimentary rock', 'metamorphic rock'], ['crust', 'mantle', 'outer core', 'inner core'], ['solid', 'liquid', 'gas', 'plasma']];
    const odd = allQuestions(b).filter((q) => q.type === 'multiple_choice' && / NOT /.test(q.prompt));
    expect(odd.length).toBeGreaterThan(0);
    for (const q of odd) {
      const d = q.data as unknown as { choices: string[]; answer: number };
      const right = d.choices[d.answer].toLowerCase(), rest = d.choices.filter((_, i) => i !== d.answer).map((c) => c.toLowerCase());
      const home = lists.find((l) => rest.every((c) => l.includes(c)));
      expect(home, q.prompt).toBeDefined();
      expect(home, q.prompt).not.toContain(right);
    }
  });

  it('formulas keep the name the file gives them', async () => {
    const b = await reviewer('physics.md', '# Motion\n\n## Speed\n\nSpeed: v = d / t\n\nwhere v is the speed (m/s), d is the distance (m) and t is the time (s).\n\n## Force\n\nNewton’s second law: F = m × a\n\nwhere F is the force (N), m is the mass (kg) and a is the acceleration (m/s²).\n');
    const f = allTopics(b).flatMap((t) => t.formulas);
    expect(f.map((x) => x.text.replace(/\s/g, ''))).toEqual(expect.arrayContaining(['v=d/t', 'F=m×a']));
    expect(f.map((x) => x.name).join(' | ')).toMatch(/Speed/);
    expect(f.map((x) => x.name).join(' | ')).toMatch(/Newton’s second law/);
  });
});
