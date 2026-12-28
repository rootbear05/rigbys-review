// The import queue from start to end: files are added, read, turned into reviewers and saved, one after the other.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// the kept copies of the files themselves live in the browser's own storage or on disk
const kept = vi.hoisted(() => new Map<string, Uint8Array>());
vi.mock('@/services/originals', () => ({
  keepOriginal: async (hash: string, name: string, b: Uint8Array) => { const ref = `${hash}/${name}`; kept.set(ref, b); return ref; },
  dropOriginal: async (ref: string) => { kept.delete(ref); },
  loadOriginal: async (d: { meta: string }) => kept.get((JSON.parse(d.meta || '{}') as { original?: string }).original ?? '') ?? null,
}));

import { all, get } from '@/database/db';
import { fromBytes } from '@/features/importer/gather';
import { addFiles, addQuiet, choose, clearEnded, dropJob, emptyText, outcomeOf, readAgain, setTarget, startImport, stopJob, useImport, work, type Job } from '@/features/importer/importStore';
import type { DocumentRow } from '@/types';
import { freshDb } from '../practice/bank';
import { breakPart, browserParts, bytes, zipOf } from './helpers';

const CELLS = '# Cells\n\nA cell is the basic unit of life.\n\nThe nucleus is the part of the cell that holds the DNA.\n\nMitochondria are the parts of the cell that make energy.\n\nOsmosis is the movement of water through a membrane.\n';
const QUIZ = 'Quiz 1\n\n1. What is the basic unit of life?\n2. What part of the cell holds the DNA?\n3. Which part of the cell makes energy?\n4. What is the movement of water through a membrane?\n5. What does DNA stand for?\n';
const KEY = 'Quiz 1 Answer Key\n\n1. Cell\n2. Nucleus\n3. Mitochondria\n4. Osmosis\n5. Deoxyribonucleic acid\n';
const jobs = () => useImport.getState().jobs;
const named = (name: string) => jobs().find((j) => j.name === name) as Job;
const n = (sql: string, args: (string | number)[] = []) => get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${sql}`, args)!.n;
async function add(files: Record<string, string | Uint8Array>, subject = 'Biology') {
  addFiles(Object.entries(files).map(([k, v]) => fromBytes(k, typeof v === 'string' ? bytes(v) : v)));
  setTarget({ name: subject });
  startImport();
  await work();
}

beforeAll(browserParts);
beforeEach(async () => {
  for (const j of jobs()) dropJob(j.id);
  kept.clear();
  const notes = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => notes.get(k) ?? null, setItem: (k: string, v: string) => { notes.set(k, v); }, removeItem: (k: string) => { notes.delete(k); } });
  await freshDb();
});

describe('adding files', () => {
  it('makes a subject, topics, lessons, questions and flashcards', async () => {
    await add({ 'cells.md': CELLS });
    const j = named('cells.md');
    expect([j.stage, j.error]).toEqual(['done', '']);
    expect(j.saved!.questions).toBeGreaterThan(5);
    expect(get<{ name: string }>('SELECT name FROM subjects')?.name).toBe('Biology');
    for (const t of ['topics', 'lessons', 'questions', 'cards']) expect(n(t), t).toBeGreaterThan(0);
    expect(kept.size).toBe(1);
    expect(outcomeOf(jobs())).toMatchObject({ questions: j.saved!.questions });
  });

  it('a quiz gets its answers from a key in another file of the subject', async () => {
    await add({ 'quiz.txt': QUIZ, 'answers.txt': KEY });
    expect(jobs().map((j) => j.stage)).toEqual(['done', 'done']);
    const q = all<{ prompt: string; data: string }>("SELECT prompt, data FROM questions WHERE prompt LIKE '%holds the DNA%'");
    expect(q.length).toBeGreaterThan(0);
    expect(q.some((x) => (JSON.parse(x.data) as { answer?: string }).answer === 'Nucleus')).toBe(true);
    // the rows tell what each file is
    const quiz = named('quiz.txt').saved!, key = named('answers.txt').saved!;
    expect([quiz.questions, quiz.waiting]).toEqual([5, 0]);
    expect(emptyText(key)).toBe('An answer key. It has the answers for Quiz 1.');
    expect(outcomeOf(jobs())).toMatchObject({ questions: 5 });
    expect(all<{ title: string }>('SELECT title FROM notifications').map((x) => x.title).join(' | ')).toMatch(/Reviewer ready: quiz/i);
  });

  it('a quiz without answers and answers without a quiz are not called empty', async () => {
    await add({ 'quiz.txt': QUIZ });
    expect(emptyText(named('quiz.txt').saved!)).toMatch(/^A quiz without answers: 5 questions\. Add the file with the answers/);
    await add({ 'answers.txt': KEY }, 'Chemistry');
    expect(emptyText(named('answers.txt').saved!)).toMatch(/^An answer key with 5 answers\. Add the quiz/);
    // the answers come later
    await add({ 'key.txt': `${KEY}\n` });
    const titles = all<{ title: string }>('SELECT title FROM notifications ORDER BY id').map((x) => x.title);
    expect(titles.some((t) => /needs its answers$/.test(t)), titles.join(' | ')).toBe(true);
    expect(titles.some((t) => /needs its quiz$/.test(t)), titles.join(' | ')).toBe(true);
    expect(titles.at(-1)).toBe('Answers found: 5 questions added');
    expect(titles.join()).not.toMatch(/Nothing to practise/);
  });

  it('one bad file does not stop the others', async () => {
    await add({ 'a.docx': bytes('PK\u0003\u0004 not really'), 'nothing.txt': '   ', 'cells.md': CELLS });
    expect(named('cells.md').stage).toBe('done');
    for (const f of ['a.docx', 'nothing.txt']) { expect(named(f).stage, f).toBe('failed'); expect(named(f).error, f).toMatch(/^[A-Z].*\.$/); }
    expect(outcomeOf(jobs()).failed).toHaveLength(2);
  });

  it('a ZIP folder is opened; a broken file in it has its own row', async () => {
    await add({ 'week.zip': breakPart(await zipOf({ 'cells.md': CELLS, 'lost.txt': 'Diffusion is the movement of particles. '.repeat(20) }), 'lost.txt') });
    expect(named('week.zip').stage).toBe('opened');
    expect(named('cells.md').stage).toBe('done');
    expect(named('lost.txt')).toMatchObject({ stage: 'failed', from: 'week.zip' });
    expect(named('lost.txt').error).toMatch(/damaged/);
  });

  it('can be stopped', async () => {
    addFiles([fromBytes('one.md', bytes(CELLS)), fromBytes('two.md', bytes(`${CELLS}\nDiffusion is the movement of particles.`))]);
    setTarget({ name: 'Biology' });
    startImport();
    stopJob(named('one.md').id);
    await work();
    expect(named('one.md').stage).toBe('cancelled');
    expect(named('two.md').stage).toBe('done');
    expect(n("documents WHERE status = 'indexed'")).toBe(1);
  });
});

describe('the same file again', () => {
  it('is recognised, whatever it is called', async () => {
    await add({ 'cells.md': CELLS });
    const before = n('questions');
    clearEnded();
    await add({ 'copy of cells.md': CELLS });
    expect(named('copy of cells.md').stage).toBe('same');
    expect(n('questions')).toBe(before);
  });

  it('a new version asks: replace or keep both', async () => {
    await add({ 'cells.md': CELLS });
    clearEnded();
    const newer = `${CELLS}\nDiffusion is the movement of particles from a crowded place to an empty one.\n`;
    await add({ 'cells.md': newer });
    expect(named('cells.md').stage).toBe('choice');
    choose(named('cells.md').id, 'replace');
    await work();
    expect(named('cells.md').stage).toBe('done');
    expect(n("documents WHERE status = 'indexed'")).toBe(1);
    expect(n("questions WHERE prompt LIKE '%crowded place%' OR data LIKE '%iffusion%'")).toBeGreaterThan(0);
    // only the copy of the newer file is kept
    expect(kept.size).toBe(1);
    clearEnded();
    await add({ 'cells.md': `${newer}\nThe membrane is the skin of the cell.\n` });
    choose(named('cells.md').id, 'both');
    await work();
    expect(n("documents WHERE status = 'indexed'")).toBe(2);
  });

  it('can be read again; starred questions and results stay', async () => {
    await add({ 'cells.md': CELLS });
    const { run } = await import('@/database/db');
    const q = get<{ id: number }>('SELECT id FROM questions ORDER BY id LIMIT 1')!.id;
    run('UPDATE questions SET flagged = 1 WHERE id = ?', [q]);
    clearEnded();
    readAgain(all<DocumentRow>('SELECT * FROM documents'));
    await work();
    expect(jobs().map((j) => [j.stage, j.error])).toEqual([['done', '']]);
    expect(get<{ flagged: number }>('SELECT flagged FROM questions WHERE id = ?', [q])?.flagged).toBe(1);
  });
});

describe('the watched folder', () => {
  const file = (name: string, text: string, more: object = {}) => ({ ...fromBytes(name, bytes(text)), path: `C:\\School\\${name}`, subject: { name: 'Biology' }, mtime: 5, ...more });
  const doc = () => get<DocumentRow>("SELECT * FROM documents WHERE path LIKE 'C:%'");

  it('reads a new file by itself and leaves it where it is', async () => {
    addQuiet([file('cells.md', CELLS)]);
    await work();
    expect(doc()).toMatchObject({ status: 'indexed', path: 'C:\\School\\cells.md' });
    expect(kept.size).toBe(0);
    expect(localStorage.getItem('studyverse-reading')).toBeNull();
  });

  it('a file during which the app stopped twice is not read by itself again', async () => {
    const f = file('huge.md', CELLS);
    localStorage.setItem('studyverse-reading', JSON.stringify({ [`${f.path}|${f.size}|5`]: 2 }));
    addQuiet([f]);
    await work();
    expect(doc()).toMatchObject({ status: 'error' });
    expect(doc()?.error).toMatch(/stopped twice/);
    // added by hand it gets another chance
    await add({ 'huge.md': CELLS });
    expect(jobs().filter((j) => !j.quiet).map((j) => j.stage)).toEqual(['done']);
  });

  it('after one stop it is tried once more', async () => {
    const f = file('cells.md', CELLS);
    localStorage.setItem('studyverse-reading', JSON.stringify({ [`${f.path}|${f.size}|5`]: 1 }));
    addQuiet([f]);
    await work();
    expect(doc()?.status).toBe('indexed');
  });

  it('a newer version that cannot be read leaves the reviewer as it was, with a note', async () => {
    addQuiet([file('cells.md', CELLS)]);
    await work();
    const before = n('questions'), d = doc()!;
    addQuiet([file('cells.md', '   ', { mtime: 9, documentId: d.id })]);
    await work();
    expect(n('questions')).toBe(before);
    expect(doc()).toMatchObject({ id: d.id, status: 'indexed', mtime: 9 });
    expect(doc()?.error).toMatch(/newer version of this file could not be read/);
  });
});
