// Which subject a file belongs to: from its name, from the folders around it, or from the watched folder.
import { beforeEach, describe, expect, it } from 'vitest';
import { createSubject, updateSubject } from '@/database/repos/subjects';
import { fromBytes, IGNORED, subjectFromName, subjectsOf } from '@/features/importer/gather';
import { subjectInFolder } from '@/features/importer/folder';
import { freshDb } from '../practice/bank';

describe('a subject for one file', () => {
  it.each([
    ['BIO101_Cell_Notes_v2.pdf', /cell/i],
    ['Chapter 5 - Photosynthesis.pptx', /^Photosynthesis$/],
    ['Lesson 3 The French Revolution.docx', /^The French Revolution$/],
    ['quiz_4_nuclear_chemistry.pdf', /^Nuclear chemistry$/i],
    ['Midterm Reviewer in Accounting.docx', /^Accounting$/],
    ['MODULE FIVE MMW.pdf', /^MMW$/],
    ['1987 Constitution.pdf', /^1987 Constitution$/],
  ])('%s', (file, want) => { expect(subjectFromName(file)).toMatch(want); });

  it('always gives a name that can be used', () => {
    for (const f of ['quiz 3.pdf', '12.png', 'notes.txt', 'final exam.docx', '___.pdf', 'Week 1.pptx', 'x.md', '答案.pdf', 'a'.repeat(300) + '.pdf']) {
      const s = subjectFromName(f);
      expect(s.length, f).toBeGreaterThan(0);
      expect(s.length, f).toBeLessThanOrEqual(60);
    }
  });
});

describe('subjects from folders', () => {
  const of = (...rel: string[]) => subjectsOf(rel.map((r) => ({ rel: r })));
  it('takes the folder the files were in', () => {
    expect(of('Biology/cells.pdf', 'Biology/Week 1/dna.pdf')).toEqual(['Biology', 'Biology']);
    expect(of('cells.pdf')).toEqual([null]);
  });
  it('sees when one folder holds several subjects', () => {
    expect(of('School/Biology/a.pdf', 'School/Chemistry/Week 2/b.pdf')).toEqual(['Biology', 'Chemistry']);
    expect(of('Downloads/Biology/a.pdf')).toEqual(['Biology']);
    // one file lies beside the folders: then the first level is the subject
    expect(of('Biology/a.pdf', 'Biology/Cells/b.pdf')).toEqual(['Biology', 'Biology']);
  });
  it('does not take a part of a subject for the subject', () => {
    expect(of('Week 3/a.pdf', 'Module 2/b.pdf', 'pdfs/c.pdf', '12/d.pdf', 'Finals/e.pdf')).toEqual([null, null, null, null, null]);
    expect(of('Chem_101/Week 1/a.pdf', 'Chem_101/Week 2/b.pdf')).toEqual(['Chem 101', 'Chem 101']);
  });
  it('passes over files that are nothing to study', () => {
    for (const f of ['.DS_Store', 'Thumbs.db', 'desktop.ini', '~$notes.docx', 'README.md', 'readme', 'movie.part', 'link.lnk']) expect(IGNORED.test(f), f).toBe(true);
    for (const f of ['notes.md', 'readme first chapter.pdf', 'Reading list.txt', 'a.initial.pdf']) expect(IGNORED.test(f), f).toBe(false);
  });
  it('hands the bytes over as they are', async () => {
    const f = fromBytes('a.txt', new Uint8Array([1, 2]));
    expect(f).toMatchObject({ name: 'a.txt', rel: 'a.txt', size: 2 });
    expect(await f.load()).toEqual(new Uint8Array([1, 2]));
  });
});

describe('the watched folder', () => {
  beforeEach(async () => { await freshDb(); });
  it('names the subject after the first folder', () => {
    expect(subjectInFolder('Biology/PDFs/cells.pdf', 'C:\\Users\\me\\School')).toEqual({ name: 'Biology' });
    expect(subjectInFolder('cells.pdf', 'C:\\Users\\me\\Biology\\')).toEqual({ name: 'Biology' });
    expect(subjectInFolder('Week 3/cells.pdf', '/home/me/Biology')).toEqual({ name: 'Biology' });
    // neither says anything about the subject
    expect(subjectInFolder('Week 3/cells.pdf', '/home/me/Documents')).toEqual({ name: 'Week 3' });
    expect(subjectInFolder('cells.pdf', '/home/me/Documents')).toEqual({ name: 'My files' });
  });
  it('uses a subject that is there already, also after it was renamed', () => {
    const id = createSubject({ name: 'Biology' });
    expect(subjectInFolder('biology/a.pdf', 'C:\\School')).toEqual({ id });
    updateSubject(id, { name: 'Life Science' });
    expect(subjectInFolder('Biology/a.pdf', 'C:\\School')).toEqual({ id });
    expect(subjectInFolder('Life Science/a.pdf', 'C:\\School')).toEqual({ id });
  });
});
