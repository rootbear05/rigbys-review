// A long scan takes minutes to read: its first chapters are ready early, other files go first, and what was begun is finished.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const kept = vi.hoisted(() => new Map<string, Uint8Array>());
vi.mock('@/services/originals', () => ({
  keepOriginal: async (hash: string, name: string, b: Uint8Array) => { const ref = `${hash}/${name}`; kept.set(ref, b); return ref; },
  dropOriginal: async (ref: string) => { kept.delete(ref); },
  loadOriginal: async (d: { meta: string }) => kept.get((JSON.parse(d.meta || '{}') as { original?: string }).original ?? '') ?? null,
}));
/** stands for the slow reading of a scanned PDF; all other files are read by the app itself */
const scan = vi.hoisted(() => ({ pages: 90, seen: [] as number[], at: async (_page: number): Promise<void> => undefined, empty: false }));
vi.mock('@/features/importer/read', async (load) => {
  const real = await load<typeof import('@/features/importer/read')>();
  return {
    ...real,
    readFile: async (name: string, bytes: Uint8Array, opts: ReadOptions = {}) => {
      if (!name.endsWith('.pdf')) return real.readFile(name, bytes, opts);
      const type = { kind: 'pdf', ext: 'pdf', label: 'PDF' } as const;
      for (let p = 1; p <= scan.pages; p++) {
        await opts.between?.(scan.pages - p + 1);
        await scan.at(p);
        // a real page takes a second: time for the queue to look around
        await new Promise((r) => setTimeout(r, 0));
        if (opts.signal?.aborted) throw new Error('stopped');
        scan.seen.push(p);
        opts.onProgress?.(p / scan.pages, `Reading page ${p} of ${scan.pages}`);
        if (p === 30 || p === 60) await opts.onPart?.(book(p), p, scan.pages, type);
      }
      return { type, doc: scan.empty ? { ...book(0), units: [{ n: 1, blocks: [{ t: 'p', text: 'Scanned by hand' }] }] } : book(scan.pages) };
    },
  };
});

import { all, get, run } from '@/database/db';
import { upsertDocument } from '@/database/repos/documents';
import { createSubject } from '@/database/repos/subjects';
import { fromBytes } from '@/features/importer/gather';
import { addFiles, addQuiet, closeImport, closing, dropJob, readAgain, readOn, setTarget, startImport, stopJob, unfinished, useImport, work, type Job } from '@/features/importer/importStore';
import type { ParsedDoc, ReadOptions } from '@/features/importer/types';
import { on } from '@/services/events';
import type { DocumentRow } from '@/types';
import { sha256Hex } from '@/utils';
import { freshDb } from '../practice/bank';
import { browserParts, bytes } from './helpers';

const CHAPTERS: [string, [string, string][]][] = [
  ['The Cell', [['nucleus', 'the part of the cell that holds the DNA'], ['ribosome', 'the place in the cell where proteins are built'], ['cell membrane', 'the thin skin that lets food in and waste out'], ['mitochondrion', 'the part of the cell that turns sugar into energy'], ['cytoplasm', 'the jelly that fills the space inside a cell'], ['vacuole', 'a bag in the cell that stores water and salts'], ['lysosome', 'the small bag that breaks down what the cell no longer needs'], ['chromosome', 'a long thread of DNA with many genes on it']]],
  ['The Blood', [['plasma', 'the yellow liquid in which the blood cells swim'], ['hemoglobin', 'the red protein that carries oxygen through the body'], ['platelet', 'a small piece of a cell that closes wounds'], ['artery', 'a vessel that takes blood away from the heart'], ['vein', 'a vessel that brings blood back to the heart'], ['capillary', 'the thinnest vessel, where oxygen leaves the blood'], ['aorta', 'the largest vessel, which begins at the left side of the heart'], ['heart valve', 'a door in the heart that lets blood pass in one direction']]],
  ['The Plants', [['chlorophyll', 'the green dye that catches the light of the sun'], ['stoma', 'a tiny opening in a leaf through which gases pass'], ['xylem', 'the tissue that carries water up from the roots'], ['phloem', 'the tissue that carries sugar down from the leaves'], ['pollen', 'the fine dust that holds the male cells of a flower'], ['seed', 'a young plant with its food inside a hard coat'], ['root hair', 'a thin cell of the root that takes in water'], ['petal', 'a coloured leaf of the flower that attracts insects']]],
];
/** the first pages of a book with a chapter every thirty pages */
function book(pages: number): ParsedDoc {
  const units: ParsedDoc['units'] = [];
  CHAPTERS.forEach(([name, facts], c) => {
    facts.forEach(([term, meaning], i) => { const n = c * 30 + i * 3 + 1; if (n <= pages) units.push({ n, ocr: true, blocks: [...(i ? [] : [{ t: 'h' as const, level: 1, text: `Chapter ${c + 1} ${name}` }]), { t: 'p', text: `The ${term} is ${meaning}.`, keys: [term] }] }); });
  });
  return { title: 'Life', unitName: 'page', units, pages: scan.pages, sure: true, warnings: [], ...(pages < scan.pages ? { part: { book: true } } : {}) };
}

const SMALL = '# Water\n\nEvaporation is the change of water from a liquid to a gas.\n\nCondensation is the change of water from a gas to a liquid.\n';
const job = (name = 'life.pdf') => useImport.getState().jobs.find((j) => j.name === name) as Job;
const doc = () => get<DocumentRow>("SELECT * FROM documents WHERE name = 'life.pdf'")!;
const reading = () => (JSON.parse(doc().meta) as { reading?: { done: number; total: number; stopped?: boolean } }).reading;
const n = (sql: string) => get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${sql}`)!.n;
const start = () => { addFiles([fromBytes('life.pdf', bytes('%PDF- a scan'))]); setTarget({ name: 'Biology' }); startImport(); };
const news = () => all<{ title: string }>('SELECT title FROM notifications ORDER BY id').map((x) => x.title).filter((t) => !/^(?:Achievement|New exclusive)/.test(t));

beforeAll(browserParts);
beforeEach(async () => {
  for (const j of useImport.getState().jobs) dropJob(j.id);
  kept.clear();
  Object.assign(scan, { pages: 90, seen: [], at: async () => undefined, empty: false });
  const notes = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => notes.get(k) ?? null, setItem: (k: string, v: string) => { notes.set(k, v); }, removeItem: (k: string) => { notes.delete(k); } });
  await freshDb();
});

describe('the first chapters', () => {
  it('can be studied while the rest is read, and become one whole reviewer', async () => {
    const early: { page: number; topics: number; questions: number; id: number }[] = [];
    scan.at = async (p) => { if (p === 31 || p === 61) early.push({ page: p, topics: n("topics WHERE name LIKE '%Chapter%'"), questions: n('questions'), id: doc().id }); };
    start();
    await work();
    expect(job()).toMatchObject({ stage: 'done', part: { done: 60, total: 90 } });
    expect(early.map((e) => e.topics)).toEqual([1, 2]);
    expect(early[0].questions).toBeGreaterThanOrEqual(6);
    expect(early[1].questions).toBeGreaterThan(early[0].questions);
    expect(n('questions')).toBeGreaterThan(early[1].questions);
    // one file, one subject, nothing twice
    expect([n('documents'), n('subjects'), n("topics WHERE name LIKE '%Chapter%'")]).toEqual([1, 1, 3]);
    expect(all('SELECT prompt FROM questions GROUP BY prompt, data HAVING COUNT(*) > 1')).toEqual([]);
    expect(reading()).toBeUndefined();
    expect(news().map((t) => t.replace(/:.*/, ''))).toEqual(['The first chapters are ready', 'Read to the end']);
  });

  it('answers given in the meantime stay', async () => {
    let q = 0;
    scan.at = async (p) => {
      if (p !== 31) return;
      q = get<{ id: number }>('SELECT id FROM questions ORDER BY id LIMIT 1')!.id;
      run('UPDATE questions SET flagged = 1 WHERE id = ?', [q]);
    };
    start();
    await work();
    expect(get<{ flagged: number }>('SELECT flagged FROM questions WHERE id = ?', [q])?.flagged).toBe(1);
  });

  it('a shorter file that is added meanwhile is ready first', async () => {
    let first = '';
    scan.at = async (p) => {
      if (p === 40) { addFiles([fromBytes('water.md', bytes(SMALL))]); startImport(); }
      // the big one only goes on after the small one
      if (p === 45) first = `${job('water.md').stage}, ${job().stage}`;
    };
    start();
    await work();
    expect(first).toBe('done, reading');
    expect(job().stage).toBe('done');
    expect(scan.seen).toHaveLength(90);
  });
});

describe('stopping and going on', () => {
  it('stop keeps what was read, and nothing starts again by itself', async () => {
    scan.at = async (p) => { if (p === 40) stopJob(job().id); };
    start();
    await work();
    expect(job().stage).toBe('cancelled');
    expect(reading()).toEqual({ done: 30, total: 90, stopped: true });
    const early = n('questions');
    expect(early).toBeGreaterThan(5);
    expect(readOn()).toBe(0);
    // "Read the rest"
    scan.at = async () => undefined;
    readAgain([doc()]);
    await work();
    expect([job().stage, reading()]).toEqual(['done', undefined]);
    expect(n('questions')).toBeGreaterThan(early);
    expect(n('documents')).toBe(1);
  });

  it('closing the app in the middle is no loss: it goes on at the next start', async () => {
    scan.at = async (p) => { if (p === 40) { expect(unfinished()).toEqual({ lost: 0, goesOn: ['life.pdf'] }); stopJob(job().id); } };
    start();
    await work();
    // closing does not press "Stop"
    const { id, meta } = doc();
    run('UPDATE documents SET meta = ? WHERE id = ?', [meta.replace(',"stopped":true', ''), id]);
    for (const j of useImport.getState().jobs) dropJob(j.id);
    closeImport();
    scan.at = async () => undefined;
    expect(readOn()).toBe(1);
    expect(useImport.getState().open).toBe(false);
    await work();
    expect([job().stage, reading(), doc().id]).toEqual(['done', undefined, id]);
    expect(n("topics WHERE name LIKE '%Chapter%'")).toBe(3);
    expect(readOn()).toBe(0);
  });

  it('a file that is still at its first pages would be lost, and the student is told', async () => {
    let left: ReturnType<typeof unfinished> | null = null;
    scan.at = async (p) => { if (p === 5) left = unfinished(); };
    start();
    await work();
    expect(left).toEqual({ lost: 1, goesOn: [] });
  });

  it('closing in the usual way is not counted as a crash', async () => {
    const path = 'C:\\School\\life.pdf';
    scan.at = async (p) => { if (p === 5) { expect(localStorage.getItem('studyverse-reading')).toContain('life.pdf'); closing(); expect(localStorage.getItem('studyverse-reading')).toBeNull(); } };
    addQuiet([{ ...fromBytes('life.pdf', bytes('%PDF- a scan')), path, subject: { name: 'Biology' }, mtime: 5 }]);
    await work();
    expect(doc()).toMatchObject({ path, status: 'indexed' });
  });
});

describe('a reviewer that an older version left empty', () => {
  /** what the first version made of a scanned book: a file "indexed" without any text */
  async function broken() {
    const b = bytes('%PDF- a scan'), hash = await sha256Hex(b), subject = createSubject({ name: 'Physics' }), id = upsertDocument({ path: `import:${hash}/life.pdf`, name: 'life.pdf', ext: 'pdf', size: b.length, mtime: 0, subject_id: subject });
    kept.set('old', b);
    run("UPDATE documents SET status = 'indexed', hash = ?, page_count = 90, char_count = 51, meta = ? WHERE id = ?", [hash, JSON.stringify({ unit: 'page', label: 'PDF', original: 'old' }), id]);
    return { id, subject };
  }

  it('is read again by itself, in the same place', async () => {
    const { id, subject } = await broken();
    const toasts: string[] = [];
    const off = on('toast', (t: { title: string }) => { toasts.push(t.title); });
    expect(readOn()).toBe(1);
    await work();
    off();
    expect(doc()).toMatchObject({ id, subject_id: subject, status: 'indexed' });
    expect(n(`questions WHERE subject_id = ${subject}`)).toBeGreaterThan(15);
    expect(n('subjects')).toBe(1);
    expect(toasts[0]).toBe('I can read scanned books now');
    expect(readOn()).toBe(0);
  });

  it('adding the same file once more repairs it instead of "you already have this"', async () => {
    const { id } = await broken();
    start();
    await work();
    expect([job().stage, doc().id, n('documents')]).toEqual(['done', id, 1]);
    expect(n('questions')).toBeGreaterThan(15);
  });
});

describe('a file without anything to practise', () => {
  it('is never called ready', async () => {
    Object.assign(scan, { pages: 3, empty: true });
    start();
    await work();
    expect(job().saved).toMatchObject({ questions: 0, cards: 0 });
    expect(news()).toEqual(['Nothing to practise in “Life” yet']);
  });
});
