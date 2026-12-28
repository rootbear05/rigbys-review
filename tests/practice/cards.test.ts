// Flashcards: a card that is known comes back later and later, one that is forgotten starts again.
import { beforeEach, describe, expect, it } from 'vitest';
import { get, run } from '@/database/db';
import { addCard, countCards, editCard, getCard, gradeCard, listCards, removeCard, resetCards, restoreCard } from '@/database/repos/cards';
import { addMinigameRecord, memoryBests } from '@/database/repos/misc';
import { REVIEW_STEPS } from '@/database/repos/progress';
import { createSubject, createTopic } from '@/database/repos/subjects';
import { memoryPairs } from '@/features/minigames/MemoryMatch';
import { addDays, localDate } from '@/utils';
import { ask, freshDb } from './bank';

let bio = 0, cell = 0;
beforeEach(async () => { await freshDb(); bio = createSubject({ name: 'Biology' }); cell = createTopic({ subject_id: bio, name: 'Cells' }); });
const card = (front: string, back = `${front} means this`, topic_id: number | null = cell) => addCard({ subject_id: bio, topic_id, front, back });
const inDays = (n: number) => addDays(localDate(), n);
/** as if the day of the next repetition had come */
const wait = (id: number) => run('UPDATE cards SET due = ? WHERE id = ?', [localDate(), id]);

describe('repeating flashcards', () => {
  it('comes back later every time it is known', () => {
    const id = card('osmosis');
    expect(countCards({ fresh: true })).toBe(1);
    for (const days of REVIEW_STEPS) { expect(gradeCard(id, true)!.due).toBe(inDays(days)); wait(id); }
    // it never waits longer than the last step
    expect(gradeCard(id, true)!.due).toBe(inDays(REVIEW_STEPS.at(-1)!));
    expect(countCards({ fresh: true })).toBe(0);
  });

  it('starts again when it is forgotten, and counts that only for a card that was seen before', () => {
    const id = card('osmosis');
    expect(gradeCard(id, false)).toMatchObject({ box: 0, due: inDays(1), lapses: 0, seen: 1 });
    wait(id); gradeCard(id, true); wait(id); gradeCard(id, true); wait(id);
    expect(gradeCard(id, false)).toMatchObject({ box: 0, due: inDays(1), lapses: 1 });
    wait(id);
    expect(gradeCard(id, true)!.due).toBe(inDays(1));
  });

  it('does not move on when it is only looked at again before its day', () => {
    const id = card('osmosis');
    gradeCard(id, true); wait(id);
    const c = gradeCard(id, true)!;
    expect(gradeCard(id, true)).toMatchObject({ box: c.box, due: c.due });
    // but forgetting it counts at once
    expect(gradeCard(id, false)).toMatchObject({ box: 0, due: inDays(1) });
  });

  it('finds cards that are due, by topic and by text', () => {
    const a = card('osmosis'), b = card('diffusion', '50% of it is_this'), c = card('atom', 'smallest part', null);
    gradeCard(a, true);
    expect(countCards({ due: true })).toBe(0);
    wait(a);
    expect(listCards({ due: true }).map((x) => x.id)).toEqual([a]);
    expect(listCards({ topicIds: [cell] }).map((x) => x.id)).toEqual([a, b]);
    expect(listCards({ text: 'OSMO' }).map((x) => x.id)).toEqual([a]);
    // % and _ are ordinary letters here
    expect(listCards({ text: '%' }).map((x) => x.id)).toEqual([b]);
    expect(listCards({ text: 'is_t' }).map((x) => x.id)).toEqual([b]);
    expect(listCards({ text: 'smallest' }, 5).map((x) => x.id)).toEqual([c]);
    resetCards({ topicIds: [cell] });
    expect(getCard(a)).toMatchObject({ box: 0, due: null, seen: 0 });
  });

  it('can be edited, removed and brought back', () => {
    const own = card('osmosis'), made = card('diffusion');
    run("UPDATE cards SET gen_key = 'x' WHERE id = ?", [made]);
    editCard(own, ' new ', ' text ');
    expect(getCard(own)).toMatchObject({ front: 'new', back: 'text', edited: 1 });
    expect(() => editCard(own, '', 'x')).toThrow(/both sides/);
    expect(() => card('  ')).toThrow(/both sides/);
    removeCard(own); removeCard(made);
    expect(getCard(own)).toBeUndefined();
    expect(countCards()).toBe(0);
    expect(countCards({ hidden: true })).toBe(1);
    restoreCard(made);
    expect(countCards()).toBe(1);
  });
});

describe('Flashcard Memory', () => {
  it('takes pairs that fit on a card and cannot be mixed up', () => {
    card('osmosis', 'water moves through a membrane'); card('Osmosis', 'another meaning'); card('diffusion', 'WATER moves through a membrane');
    card('x'.repeat(41)); card('long', 'y'.repeat(111)); card('same', 'same');
    ask(bio, cell, 'Identify the term: the power house of the cell', { data: { answer: 'mitochondrion', accept: [], exact: false } });
    const pairs = memoryPairs(null, 8);
    const terms = pairs.map((p) => p.a.toLowerCase());
    expect(new Set(terms).size).toBe(terms.length);
    expect(new Set(pairs.map((p) => p.b.toLowerCase())).size).toBe(pairs.length);
    expect(terms).toContain('mitochondrion');
    expect(pairs.find((p) => p.a === 'mitochondrion')!.b).toBe('the power house of the cell');
    expect(terms).not.toContain('same');
    expect(pairs.every((p) => p.a.length <= 40 && p.b.length <= 110)).toBe(true);
    expect(memoryPairs(createSubject({ name: 'Chemistry' }), 8)).toEqual([]);
  });

  it('remembers the fewest moves for each size of the board', () => {
    addMinigameRecord('memory', 'moves', 14, { pairs: 6 });
    addMinigameRecord('memory', 'moves', 9, { pairs: 6 });
    addMinigameRecord('memory', 'moves', 7, { pairs: 4 });
    addMinigameRecord('memory', 'moves', 3);
    expect([...memoryBests()].sort()).toEqual([[4, 7], [6, 9]]);
    expect(get('SELECT COUNT(*) AS n FROM minigame_records')).toEqual({ n: 4 });
  });
});
