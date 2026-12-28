// A quiz: which questions it takes, and that nothing of it is lost on the way.
import { beforeEach, describe, expect, it } from 'vitest';
import { all, get, run, scalar } from '@/database/db';
import { createSubject, createTopic, updateTopic } from '@/database/repos/subjects';
import { deleteQuestion, flagQuestion, getQuestion } from '@/database/repos/questions';
import { recordAttempt } from '@/database/repos/progress';
import { adaptiveDifficulty, buildPool, rewardAnswer } from '@/features/practice/engine';
import { acceptAnswer, answerQuiz, changeQuestion, endQuiz, isAnswered, nextQuestion, pauseQuiz, resumeQuiz, SETUP, skipQuestion, spent, starQuestion, startQuiz, totals, useQuiz, weakest } from '@/features/practice/quiz';
import type { EvalResult } from '@/types';
import { addDays, localDate } from '@/utils';
import { ask, freshDb } from './bank';

let bio = 0, cell = 0, dna = 0, chem = 0;
beforeEach(async () => {
  await freshDb();
  useQuiz.setState({ run: null, done: null });
  bio = createSubject({ name: 'Biology' }); chem = createSubject({ name: 'Chemistry' });
  cell = createTopic({ subject_id: bio, name: 'Cells' }); dna = createTopic({ subject_id: bio, name: 'DNA' });
});
const now = () => useQuiz.getState().run!;
const RIGHT: EvalResult = { correct: true, score: 1 } as EvalResult, WRONG: EvalResult = { correct: false, score: 0 } as EvalResult;
const meta = (more = {}) => ({ ms: 1000, hintsUsed: 0, revealed: false, response: { kind: 'text', value: 'x' }, ...more }) as Parameters<typeof answerQuiz>[1];
const tried = (id: number, topic: number, correct: boolean) => recordAttempt({ session_id: null, question_id: id, subject_id: bio, topic_id: topic, question_type: 'identification', difficulty: 'easy', correct, score: correct ? 1 : 0, response_ms: 1, hints_used: 0, revealed: false, submitted: '', mode: 'practice' });

describe('choosing the questions', () => {
  it('takes turns between the topics', () => {
    for (let i = 0; i < 30; i++) ask(bio, cell, `cell ${i}`);
    for (let i = 0; i < 5; i++) ask(bio, dna, `dna ${i}`);
    const pool = buildPool({ subjectId: bio, difficulty: 'mixed', count: 10 });
    expect(pool).toHaveLength(10);
    expect(pool.filter((q) => q.topic_id === dna)).toHaveLength(5);
    expect(new Set(pool.map((q) => q.id)).size).toBe(10);
  });

  it('asks one fact once, unless there is nothing else', () => {
    for (let i = 0; i < 4; i++) for (const form of ['a', 'b', 'c']) ask(bio, cell, `${form}${i}`, { fact: `f${i}` });
    const four = buildPool({ subjectId: bio, difficulty: 'mixed', count: 4 });
    expect(new Set(four.map((q) => q.fact)).size).toBe(4);
    expect(buildPool({ subjectId: bio, difficulty: 'mixed', count: 10 })).toHaveLength(10);
    expect(buildPool({ subjectId: bio, difficulty: 'mixed', count: 50 })).toHaveLength(12);
  });

  it('keeps to the subject, the topic with its subtopics, and the kinds that were chosen', () => {
    const sub = createTopic({ subject_id: bio, parent_id: cell, name: 'Membrane' });
    ask(bio, cell, 'a'); ask(bio, sub, 'b', { type: 'true_false', data: { answer: true } }); ask(bio, dna, 'c'); ask(chem, null, 'd');
    const prompts = (o: Partial<Parameters<typeof buildPool>[0]>) => buildPool({ subjectId: bio, difficulty: 'mixed', count: 10, ...o }).map((q) => q.prompt).sort();
    expect(prompts({})).toEqual(['a', 'b', 'c']);
    expect(prompts({ topicId: cell })).toEqual(['a', 'b']);
    expect(prompts({ topicId: sub, count: 1 })).toEqual(['b']);
    expect(prompts({ types: ['true_false'] })).toEqual(['b']);
    expect(prompts({ subjectId: null })).toEqual(['a', 'b', 'c', 'd']);
  });

  it('leaves removed questions out, and finds the missed, starred and due ones', () => {
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((p) => ask(bio, cell, p, { gen_key: `k-${p}` }));
    tried(a, cell, false); tried(b, cell, true); flagQuestion(c, true); deleteQuestion(d);
    const prompts = (only?: 'missed' | 'due' | 'starred') => buildPool({ subjectId: bio, difficulty: 'mixed', count: 10, only }).map((q) => q.prompt).sort();
    expect(prompts()).toEqual(['a', 'b', 'c']);
    expect(prompts('missed')).toEqual(['a']);
    expect(prompts('starred')).toEqual(['c']);
    // a missed one comes back tomorrow, not the same day
    expect(prompts('due')).toEqual([]);
    run('UPDATE reviews SET due = ?', [addDays(localDate(), -1)]);
    expect(prompts('due')).toEqual(['a', 'b']);
  });

  it('mixes in problems with new numbers, half of the quiz at most', () => {
    updateTopic(cell, { generator: 'chem.halflife' });
    for (let i = 0; i < 20; i++) ask(bio, cell, `q${i}`);
    const pool = buildPool({ subjectId: bio, difficulty: 'mixed', count: 10 });
    expect(pool).toHaveLength(10);
    const fresh = pool.filter((q) => q.id < 0);
    expect(fresh).toHaveLength(5);
    expect(fresh.every((q) => q.type === 'problem_solving' && q.topic_id === cell)).toBe(true);
    expect(buildPool({ subjectId: bio, difficulty: 'mixed', count: 10, includeGenerated: false }).every((q) => q.id > 0)).toBe(true);
    expect(buildPool({ subjectId: bio, difficulty: 'mixed', count: 10, types: ['identification'] }).every((q) => q.type === 'identification')).toBe(true);
  });

  it('has fewer calculations when the files give plenty of other questions', () => {
    for (let i = 0; i < 60; i++) ask(bio, cell, `cell ${i}`, { type: 'multiple_choice', data: { choices: ['a', 'b', 'c', 'd'], answer: 0 } });
    updateTopic(cell, { generator: 'mmw.mod' });
    const calc = (o: object) => buildPool({ subjectId: bio, difficulty: 'mixed', count: 20, ...o }).filter((q) => q.id < 0).length;
    expect(calc({})).toBe(7);
    expect(calc({ quizFriendly: true, types: ['multiple_choice', 'true_false'] })).toBe(4);
    expect(calc({ count: 30 })).toBe(15);
  });

  it('a small subtopic borrows from its chapter, never from elsewhere', () => {
    const small = createTopic({ subject_id: bio, name: 'Mitosis', parent_id: cell }), big = createTopic({ subject_id: bio, name: 'Meiosis', parent_id: cell });
    for (let i = 0; i < 2; i++) ask(bio, small, `mitosis ${i}`);
    for (let i = 0; i < 20; i++) { ask(bio, big, `meiosis ${i}`); ask(bio, dna, `dna ${i}`); }
    const pool = buildPool({ subjectId: bio, topicId: small, difficulty: 'mixed', count: 10 });
    expect(pool).toHaveLength(10);
    expect(pool.filter((q) => q.topic_id === small)).toHaveLength(2);
    expect(pool.filter((q) => q.topic_id === big)).toHaveLength(8);
    // the missed ones of a topic are only its own, and a chapter does not borrow from other chapters
    expect(buildPool({ subjectId: bio, topicId: small, difficulty: 'mixed', count: 10, only: 'missed' })).toHaveLength(0);
    expect(buildPool({ subjectId: bio, topicId: cell, difficulty: 'mixed', count: 50 })).toHaveLength(22);
  });

  it('gets harder when the answers are right', () => {
    expect(adaptiveDifficulty([cell])).toBe('easy');
    const id = ask(bio, cell, 'a');
    for (let i = 0; i < 6; i++) tried(id, cell, true);
    expect(adaptiveDifficulty([cell])).toBe('hard');
    for (let i = 0; i < 12; i++) tried(id, cell, i % 2 === 0);
    expect(adaptiveDifficulty([cell])).toBe('medium');
    for (let i = 0; i < 12; i++) tried(id, cell, false);
    expect(adaptiveDifficulty([cell])).toBe('easy');
  });

  it('pays for a question only once', () => {
    const q = getQuestion(ask(bio, cell, 'a'))!;
    expect(rewardAnswer(q, false, true)).toMatchObject({ xp: 0, repeat: false });
    expect(rewardAnswer(q, true, true).xp).toBeGreaterThan(0);
    expect(rewardAnswer(q, true, true)).toEqual({ xp: 0, coins: 0, repeat: true });
  });
});

describe('the quiz that is going on', () => {
  const begin = (n = 3) => { for (let i = 0; i < n; i++) ask(bio, i % 2 ? dna : cell, `q${i}`); return startQuiz({ subjectId: bio, topicId: null, setup: { ...SETUP, count: n } }); };

  it('does not start without questions', () => {
    expect(startQuiz({ subjectId: chem, topicId: null, setup: SETUP })).toBe(false);
    expect(useQuiz.getState().run).toBeNull();
  });

  it('writes every answer down at once and the result at the end', () => {
    expect(begin(3)).toBe(true);
    expect(now().title).toBe('Biology');
    expect(scalar('SELECT COUNT(*) FROM practice_sessions')).toBe(0);
    answerQuiz(RIGHT, meta());
    expect(isAnswered(now())).toBe(true);
    expect(scalar('SELECT COUNT(*) FROM attempts')).toBe(1);
    // a second click on "Check answer" does nothing
    answerQuiz(WRONG, meta());
    expect(scalar('SELECT COUNT(*) FROM attempts')).toBe(1);
    nextQuestion(); answerQuiz(WRONG, meta());
    nextQuestion(); answerQuiz(RIGHT, meta({ hintsUsed: 1 }));
    nextQuestion();
    expect(useQuiz.getState().run).toBeNull();
    const done = useQuiz.getState().done!;
    expect(totals(done)).toMatchObject({ total: 3, correct: 2, alone: 1 });
    expect(get('SELECT total, correct FROM practice_sessions')).toEqual({ total: 3, correct: 2 });
  });

  it('"My answer was right" counts, but pays nothing and is not "alone"', () => {
    begin(2);
    answerQuiz(WRONG, meta());
    const { xp } = now();
    acceptAnswer();
    expect(now().answers[0]).toMatchObject({ accepted: true, r: { correct: true, score: 1 } });
    expect(now().xp).toBe(xp);
    expect(all('SELECT correct, score FROM attempts')).toEqual([{ correct: 1, score: 1 }]);
    expect(totals(now())).toMatchObject({ correct: 1, alone: 0 });
    // no longer among the questions that were missed
    expect(scalar('SELECT COUNT(*) FROM reviews WHERE box = 0')).toBe(0);
  });

  it('a skipped question comes back at the end, the last one cannot be skipped', () => {
    begin(3);
    const [a, b, c] = now().questions;
    skipQuestion();
    expect(now().questions.map((q) => q.id)).toEqual([b.id, c.id, a.id]);
    answerQuiz(RIGHT, meta());
    skipQuestion();
    expect(now().questions.map((q) => q.id)).toEqual([b.id, c.id, a.id]);
    nextQuestion(); answerQuiz(RIGHT, meta()); nextQuestion();
    skipQuestion();
    expect(now().at).toBe(2);
    expect(now().questions[2].id).toBe(a.id);
  });

  it('goes on with the next question when one is taken out', () => {
    begin(3);
    const [a, b, c] = now().questions;
    changeQuestion(a.id, null);
    expect(now().questions.map((q) => q.id)).toEqual([b.id, c.id]);
    changeQuestion(b.id, { ...b, prompt: 'better' });
    expect(now().questions[0].prompt).toBe('better');
    answerQuiz(RIGHT, meta());
    // already answered: its explanation stays on the screen
    changeQuestion(b.id, null);
    expect(now().questions[0].id).toBe(b.id);
    changeQuestion(c.id, null);
    expect(now().questions).toHaveLength(1);
    nextQuestion();
    expect(totals(useQuiz.getState().done!)).toMatchObject({ total: 1, correct: 1 });
  });

  it('ends without a result when nothing was answered', () => {
    begin(2);
    endQuiz();
    expect(useQuiz.getState()).toMatchObject({ run: null, done: null });
    expect(scalar('SELECT COUNT(*) FROM practice_sessions')).toBe(0);
  });

  it('stops the clock during a break and goes on behind an answered question', () => {
    begin(2);
    pauseQuiz();
    const t = spent(now());
    expect(now().since).toBeNull();
    resumeQuiz();
    expect(now().since).not.toBeNull();
    expect(spent(now())).toBeGreaterThanOrEqual(t);
    answerQuiz(RIGHT, meta());
    pauseQuiz(); resumeQuiz();
    expect(now().at).toBe(1);
    answerQuiz(RIGHT, meta());
    pauseQuiz(); resumeQuiz();
    expect(useQuiz.getState().run).toBeNull();
    expect(useQuiz.getState().done).not.toBeNull();
  });

  it('a star stays on the question everywhere', () => {
    begin(2);
    const q = now().questions[0];
    answerQuiz(RIGHT, meta());
    starQuestion(q, true);
    expect(now().questions[0].flagged).toBe(1);
    expect(now().answers[0].q.flagged).toBe(1);
    expect(getQuestion(q.id)!.flagged).toBe(1);
  });

  it('knows the topic to look at again', () => {
    begin(4);
    while (useQuiz.getState().run) { answerQuiz(now().questions[now().at].topic_id === dna ? WRONG : RIGHT, meta()); nextQuestion(); }
    expect(weakest(useQuiz.getState().done!)).toEqual({ id: dna, subjectId: bio, name: 'DNA' });
  });

  it('starting another quiz keeps the result of the first', () => {
    begin(3);
    answerQuiz(RIGHT, meta());
    expect(startQuiz({ subjectId: bio, topicId: null, setup: SETUP })).toBe(true);
    expect(get('SELECT total, correct FROM practice_sessions')).toEqual({ total: 1, correct: 1 });
    expect(now().answers).toHaveLength(0);
  });
});
