// The exercises of a textbook, one at a time: counting, order, figures, and what counts as solved.
import { beforeEach, describe, expect, it } from 'vitest';
import { run, scalar } from '@/database/db';
import { createSubject, createTopic } from '@/database/repos/subjects';
import { bookProblems, countBookProblems, nextBookProblem, solveBookProblem, solvedBookProblems } from '@/features/study/bookProblems';
import type { LessonItem } from '@/types';
import { nowIso } from '@/utils';
import { freshDb } from '../practice/bank';

let physics = 0, waves = 0, atoms = 0;
const task = (n: string): LessonItem => ({ kind: 'text', tag: 'task', title: `Problem ${n}`, text: `Show that ${n} holds.` });
const lesson = (topic: number, items: LessonItem[]) => run('INSERT INTO lessons(topic_id, title, sections, origin, sort_order, created_at) VALUES(?, ?, ?, ?, 0, ?)', [topic, 't', JSON.stringify([
  { id: 's1', title: 'Text', items: [{ kind: 'text', text: 'Only text.' }, { kind: 'figure', text: 'Figure 1', src: 'doc:1#page:1' }] },
  { id: 'formulas', title: 'Key formulas', items: [{ kind: 'formula', title: 'Energy', text: 'E = hf' }] },
  { id: 'tasks1', title: 'Problems from the book', items },
]), 'user', nowIso()]);
beforeEach(async () => {
  await freshDb();
  physics = createSubject({ name: 'Physics' });
  atoms = createTopic({ subject_id: physics, name: 'Atoms' }); waves = createTopic({ subject_id: physics, name: 'Waves', parent_id: atoms });
  lesson(waves, [task('1.1'), { kind: 'figure', text: 'Figure 2', src: 'doc:1#page:2', citation: { documentId: 1, documentName: 'Book', page: 2 } }, task('1.2')]);
  lesson(atoms, [task('1.0')]);
});

describe('the exercises of a textbook', () => {
  it('counts them without the other text, and lists them in the order of the book', () => {
    expect(countBookProblems(physics)).toBe(3);
    expect(countBookProblems(physics, [waves])).toBe(2);
    expect(countBookProblems(physics, [])).toBe(0);
    const list = bookProblems(physics);
    expect(list.map((p) => p.title)).toEqual(['Problem 1.0', 'Problem 1.1', 'Problem 1.2']);
    // a figure belongs to the problem before it, and the formulas of the lesson are the hint
    expect(list[1].items.map((x) => x.text)).toEqual(['Show that 1.1 holds.', 'Figure 2']);
    expect(list[2].formulas).toHaveLength(1);
    // the page stands behind the last item of the page only
    expect(list[1].items[0].citation?.page).toBe(2);
    expect(list[2].items[0].citation).toBeUndefined();
  });

  it('goes on with the next one that is not solved, and pays once', () => {
    const list = bookProblems(physics);
    const first = nextBookProblem(list, solvedBookProblems())!;
    expect(first.title).toBe('Problem 1.0');
    expect(solveBookProblem(first)).toBe(true);
    expect(solveBookProblem(first)).toBe(false);
    expect(scalar<number>('SELECT COUNT(*) FROM reward_log')).toBe(1);
    expect(nextBookProblem(list, solvedBookProblems(), first)!.title).toBe('Problem 1.1');
    // "Another one" from the last goes back to the first that is open
    expect(nextBookProblem(list, solvedBookProblems(), list[2])!.title).toBe('Problem 1.1');
    list.forEach(solveBookProblem);
    expect(nextBookProblem(list, solvedBookProblems(), list[2])!.title).toBe('Problem 1.0');
    expect(nextBookProblem([], new Set())).toBeNull();
  });
});
