// Quick search (Ctrl + K).
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createSubject, createTopic } from '@/database/repos/subjects';
import { saveNote } from '@/database/repos/misc';
import { addCard, gradeCard } from '@/database/repos/cards';
import { run } from '@/database/db';
import { rememberPlace } from '@/features/study/places';
import { saveReviewer } from '@/features/reviewer/save';
import { findAnything, findSolversToo, fit } from '@/features/search/find';
import { localDate } from '@/utils';
import { browserParts } from '../importer/helpers';
import { fileInfo, reviewer } from '../reviewer/helpers';
import { freshDb } from '../practice/bank';

beforeAll(browserParts);
let bio = 0, cell = 0;
beforeEach(async () => { await freshDb(); bio = createSubject({ name: 'Biology' }); cell = createTopic({ subject_id: bio, name: 'Cell Transport' }); });
const group = (typed: string, name: string) => findAnything(typed).find((g) => g.name === name)?.hits.map((h) => h.title) ?? [];

describe('how well a name fits', () => {
  it('wants the whole name, then its start, then the start of every word', () => {
    expect(fit('Cells', 'cells')).toBeGreaterThan(fit('Cells and DNA', 'cells'));
    expect(fit('Cells and DNA', 'cells')).toBeGreaterThan(fit('The Cells', 'cells'));
    expect(fit('Cell Transport', 'trans cel')).toBeGreaterThan(0);
    expect(fit('Cell Transport', 'cell dna')).toBe(0);
    expect(fit('Cell Transport', '   ')).toBe(0);
  });
  it('does not mind accents and capitals', () => {
    expect(fit('Café Économie', 'economie')).toBeGreaterThan(0);
    expect(fit('Pagsasanay', 'PAGSASANAY')).toBe(100);
  });
  it('finds the middle of a word only from three letters on', () => { expect(fit('Photosynthesis', 'synth')).toBe(20); expect(fit('Photosynthesis', 'yn')).toBe(0); });
});

describe('searching everything', () => {
  it('finds topics, subjects, notes and pages', () => {
    saveNote({ title: 'Groceries', body: 'milk\ncell phone charger' });
    expect(group('cell', 'Topics')).toEqual(['Cell Transport']);
    expect(group('cell', 'Notes')).toEqual(['Groceries']);
    expect(group('biol', 'Subjects')).toEqual(['Biology']);
    expect(group('practice', 'Go to')[0]).toBe('Practice');
    expect(group('rigby', 'Go to').length).toBeGreaterThan(0);
    expect(group('memory', 'Go to')).toEqual(['Flashcard Memory']);
    expect(group('games', 'Go to')).toEqual(['Minigames']);
    expect(group('zzzz', 'Go to')).toEqual([]);
    expect(findAnything('zzzz')).toEqual([]);
  });

  it('finds the words inside a file and says where they stand', async () => {
    const built = await reviewer('Cell Biology Notes.md');
    saveReviewer({ built, pages: 1, chars: 1000, file: fileInfo('Cell Biology Notes.md'), subjectId: bio });
    expect(group('cell biology', 'Files')).toEqual(['Cell Biology Notes.md']);
    const hits = findAnything('osmosis').find((g) => g.name === 'In your files')?.hits ?? [];
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].title.toLowerCase()).toContain('osmosis');
    expect(hits[0].sub).toContain('Cell Biology Notes.md');
    // signs that mean something to the database are only text
    for (const odd of ['"', "'", '%', '100% (a OR b)', 'NEAR/3', '*', '\\', 'x AND', '^']) expect(() => findAnything(odd)).not.toThrow();
  });

  it('has the solvers as soon as they are loaded', async () => {
    await findSolversToo();
    expect(findAnything('half-life').flatMap((g) => g.hits).some((h) => h.sub === 'Solver')).toBe(true);
    const n = findAnything('half-life').flatMap((g) => g.hits).length;
    await findSolversToo();
    expect(findAnything('half-life').flatMap((g) => g.hits)).toHaveLength(n);
  });

  it('offers what is waiting before anything is typed', () => {
    expect(findAnything('').map((g) => g.name)).toEqual(['Go to']);
    expect(findAnything(' ')[0].hits.every((h) => h && h.title)).toBe(true);
    rememberPlace({ topicId: cell, section: 's2', part: 2, of: 5 });
    const id = addCard({ subject_id: bio, topic_id: cell, front: 'a', back: 'b' });
    gradeCard(id, true);
    run('UPDATE cards SET due = ?', [localDate()]);
    const [first] = findAnything('');
    expect(first.hits.map((h) => h.title)).toEqual(['Go on with “Cell Transport”', 'Repeat 1 flashcard']);
    expect(first.hits[0].sub).toBe('part 2 of 5');
  });
});
