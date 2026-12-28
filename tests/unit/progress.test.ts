// The numbers on the Progress page and in Today's plan.
import { beforeEach, describe, expect, it } from 'vitest';
import { all, run, scalar } from '@/database/db';
import { createSubject, createTopic, listTopics } from '@/database/repos/subjects';
import { acceptAttempt, answerStats, computeMastery, dueReviews, insertStudySession, markLessonCompleted, recordAttempt, studyDays, studyStreak, topicProgressMap, topicRollup, weakTopics } from '@/database/repos/progress';
import { examIn } from '@/features/subjects/exam';
import { freshBoard, orderedWidgets, WIDGETS } from '@/features/board/boardConfig';
import { useSettings } from '@/stores/settingsStore';
import { addDays, localDate } from '@/utils';
import { ask, freshDb } from '../practice/bank';

let bio = 0, cell = 0;
beforeEach(async () => { await freshDb(); bio = createSubject({ name: 'Biology' }); cell = createTopic({ subject_id: bio, name: 'Cells' }); });
const answer = (question: number | null, topic: number | null, correct: boolean, more: { hints?: number; revealed?: boolean } = {}) => recordAttempt({
  session_id: null, question_id: question, subject_id: bio, topic_id: topic, question_type: 'identification', difficulty: 'medium', correct, score: correct ? 1 : 0, response_ms: 500.4, hints_used: more.hints ?? 0, revealed: !!more.revealed, submitted: 'x', mode: 'practice',
});
const review = (q: number) => all<{ box: number; due: string }>('SELECT box, due FROM reviews WHERE question_id = ?', [q])[0];

describe('questions that come back', () => {
  it('a missed one tomorrow, one that was right later', () => {
    const a = ask(bio, cell, 'a'), b = ask(bio, cell, 'b');
    answer(a, cell, false); answer(b, cell, true);
    expect(review(a)).toEqual({ box: 0, due: addDays(localDate(), 1) });
    expect(review(b)).toEqual({ box: 2, due: addDays(localDate(), 7) });
    expect(dueReviews()).toEqual([]);
    run('UPDATE reviews SET due = ? WHERE question_id = ?', [localDate(), a]);
    expect(dueReviews()).toEqual([{ topic_id: cell, subject_id: bio, n: 1 }]);
    expect(dueReviews(bio + 1)).toEqual([]);
    // right now: one step further, not to the end
    answer(a, cell, true);
    expect(review(a)).toEqual({ box: 1, due: addDays(localDate(), 3) });
    // looking at the answer is not knowing it
    answer(b, cell, true, { revealed: true });
    expect(review(b).box).toBe(0);
  });

  it('works for problems that are not in the bank', () => {
    expect(() => answer(-5, cell, true)).not.toThrow();
    expect(scalar('SELECT COUNT(*) FROM reviews')).toBe(0);
    expect(scalar('SELECT COUNT(*) FROM attempts WHERE question_id IS NULL')).toBe(1);
  });

  it('an answer the student overrules counts as right everywhere', () => {
    const q = ask(bio, cell, 'a');
    const id = answer(q, cell, false);
    const before = computeMastery(cell);
    acceptAttempt(id);
    expect(review(q)).toEqual({ box: 2, due: addDays(localDate(), 7) });
    expect(topicProgressMap().get(cell)!.mastery).toBeGreaterThan(before);
    acceptAttempt(id); acceptAttempt(999);
    expect(answerStats(1)).toMatchObject({ n: 1, acc: 1 });
  });
});

describe('statistics', () => {
  it('counts by the day on the student’s own calendar', () => {
    const chem = createSubject({ name: 'Chemistry' });
    answer(null, cell, true); answer(null, cell, false, { hints: 2 }); answer(null, cell, true, { revealed: true });
    const at = (days: number, h: number) => { const d = new Date(`${addDays(localDate(), -days)}T00:00:00`); d.setHours(h, 30); return d.toISOString(); };
    // late in the evening and just after midnight: different days, whatever the UTC date is
    run("INSERT INTO attempts(subject_id, question_type, difficulty, correct, score, response_ms, hints_used, independent, revealed, submitted, mode, created_at) VALUES (?, 'identification', 'easy', 1, 1, 1, 0, 1, 0, '', 'practice', ?), (?, 'identification', 'easy', 0, 0.5, 1, 0, 1, 0, '', 'practice', ?), (?, 'identification', 'easy', 1, 1, 1, 0, 1, 0, '', 'practice', ?)",
      [chem, at(2, 23), chem, at(1, 0), chem, at(7, 23)]);
    const s = answerStats(7);
    expect(s.n).toBe(5);
    expect(s.hints).toBe(2);
    expect(s.alone).toBe(2);
    expect(s.byDay).toEqual([{ date: addDays(localDate(), -2), n: 1, acc: 1 }, { date: addDays(localDate(), -1), n: 1, acc: 0.5 }, { date: localDate(), n: 3, acc: 2 / 3 }]);
    expect(s.bySubject.get(chem)).toBe(0.75);
    expect(answerStats(8).n).toBe(6);
  });

  it('is empty, not broken, without any answers', () => {
    expect(answerStats(30)).toEqual({ n: 0, acc: 0, alone: 0, hints: 0, byDay: [], bySubject: new Map() });
    expect(weakTopics()).toEqual([]);
    expect(studyStreak()).toEqual({ current: 0, best: 0 });
  });

  it('names weak topics from the last answers only', () => {
    const dna = createTopic({ subject_id: bio, name: 'DNA' }), few = createTopic({ subject_id: bio, name: 'Few' });
    for (let i = 0; i < 20; i++) answer(null, cell, false);
    for (let i = 0; i < 4; i++) answer(null, dna, i > 1);
    answer(null, few, false); answer(null, few, false);
    expect(weakTopics().map((w) => w.topic_id)).toEqual([cell, dna]);
    // learned since then
    for (let i = 0; i < 20; i++) answer(null, cell, true);
    expect(weakTopics().map((w) => w.topic_id)).toEqual([dna]);
  });

  it('a main topic shows the average of its subtopics', () => {
    const a = createTopic({ subject_id: bio, parent_id: cell, name: 'A' }); createTopic({ subject_id: bio, parent_id: cell, name: 'B' });
    for (let i = 0; i < 8; i++) answer(null, a, true);
    expect(topicRollup(listTopics(bio)).get(cell)).toBeCloseTo(0.5);
    // reading alone gives a start, never more than 30%
    for (let i = 0; i < 5; i++) markLessonCompleted(cell);
    expect(computeMastery(cell)).toBeCloseTo(0.3);
  });

  it('knows the days that were studied and the streak', () => {
    const study = (daysAgo: number, seconds: number) => {
      const start = new Date(`${addDays(localDate(), -daysAgo)}T10:00:00`).toISOString();
      insertStudySession({ kind: 'auto', subject_id: bio, topic_id: null, label: '', started_at: start, ended_at: start, active_seconds: seconds, idle_seconds: 0, goal_seconds: 0 });
    };
    study(1, 200); study(1, 150); study(2, 600); study(3, 100); study(4, 900); study(5, 900); study(6, 900);
    const from = addDays(localDate(), -10);
    // two short sessions on one day add up
    expect([...studyDays(from, localDate())].sort()).toEqual([6, 5, 4, 2, 1].map((n) => addDays(localDate(), -n)));
    // today is not over yet: the streak goes on until yesterday
    expect(studyStreak()).toEqual({ current: 2, best: 3 });
    study(0, 400);
    expect(studyStreak()).toEqual({ current: 3, best: 3 });
  });
});

describe('the day of the exam', () => {
  it('counts whole days, also over the end of a month and a leap day', () => {
    expect(examIn({ exam_date: '2027-01-02' }, '2026-12-28')).toEqual({ days: 5, text: 'Exam in 5 days' });
    expect(examIn({ exam_date: '2026-12-29' }, '2026-12-28')!.text).toBe('Exam tomorrow');
    expect(examIn({ exam_date: '2026-12-28' }, '2026-12-28')!.text).toBe('Exam today');
    expect(examIn({ exam_date: '2028-03-01' }, '2028-02-28')!.days).toBe(2);
  });
  it('says nothing when it is over or not set', () => {
    for (const exam_date of ['2026-12-27', '', null, 'soon', '2026-1-1']) expect(examIn({ exam_date } as { exam_date: string }, '2026-12-28')).toBeNull();
  });
});

describe('the board', () => {
  it('can be put back the way it was', () => {
    const board = () => useSettings.getState().settings.board;
    const first = orderedWidgets('today', board().order, board().place).map((w) => w.id);
    const [a, b] = first;
    useSettings.getState().update({ board: { hidden: [a], order: { today: [b, a] }, place: { [b]: 'play' } } });
    expect(orderedWidgets('today', board().order, board().place).map((w) => w.id)).not.toEqual(first);
    expect(orderedWidgets('play', board().order, board().place).map((w) => w.id)).toContain(b);
    useSettings.getState().update({ board: freshBoard(board()) });
    expect(board().hidden).toEqual([]);
    expect(orderedWidgets('today', board().order, board().place).map((w) => w.id)).toEqual(first);
  });
  it('has every widget exactly once', () => { expect(new Set(WIDGETS.map((w) => w.id)).size).toBe(WIDGETS.length); });
});
