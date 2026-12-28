// A reviewer in the database: reading a file again must never lose what the student did with it.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { all, get, initDatabase, run, scalar } from '@/database/db';
import { MemoryStorage } from '@/database/storage';
import { createSubject, createTopic, listTopics, updateTopic } from '@/database/repos/subjects';
import { deleteQuestion, flagQuestion, insertQuestion, listQuestions, updateQuestion } from '@/database/repos/questions';
import { countCards, editCard, gradeCard, listCards, removeCard } from '@/database/repos/cards';
import { listLessons } from '@/database/repos/misc';
import { finishPracticeSession, insertStudySession, markLessonCompleted, recordAttempt, startPracticeSession, topicProgressMap } from '@/database/repos/progress';
import { getDocument, listDocuments } from '@/database/repos/documents';
import { metaOf } from '@/utils/cite';
import { moveReviewer, openQuestions, removeReviewer, renameFile, saveReviewer, type Saved } from '@/features/reviewer/save';
import { browserParts } from '../importer/helpers';
import { fileInfo, reviewer } from './helpers';

beforeAll(browserParts);
let bio = 0;
beforeEach(async () => {
  await initDatabase({ storage: new MemoryStorage(), bytes: null });
  bio = createSubject({ name: 'Biology' });
});

const save = async (name: string, text?: string, more: { subjectId?: number; documentId?: number; hash?: string } = {}): Promise<Saved> =>
  saveReviewer({ built: await reviewer(name, text), pages: 1, chars: 1000, file: fileInfo(name, more.hash ?? name), subjectId: more.subjectId ?? bio, documentId: more.documentId });
const count = (table: string) => scalar<number>(`SELECT COUNT(*) FROM ${table}`) ?? 0;

const NOTES = `# Cell Transport

## Diffusion
Diffusion is the movement of particles from an area of high concentration to an area of low concentration.
Diffusion continues until equilibrium is reached.

## Osmosis
Osmosis is the diffusion of water across a selectively permeable membrane.
Water moves toward the side with the higher solute concentration.

## Active transport
Active transport is the movement of substances against their concentration gradient using energy from ATP.
The sodium-potassium pump moves three sodium ions out of the cell for every two potassium ions it brings in.
`;
const attempt = (questionId: number, topicId: number | null, correct: boolean) => recordAttempt({ session_id: null, question_id: questionId, subject_id: bio, topic_id: topicId, question_type: 'identification', difficulty: 'easy', correct, score: correct ? 1 : 0, response_ms: 900, hints_used: 0, revealed: false, submitted: 'x', mode: 'practice' });

describe('saving a reviewer', () => {
  it('makes topics, lessons, questions, flashcards and passages that belong together', async () => {
    const s = await save('Cell Biology Notes.md');
    expect(s.topics).toBeGreaterThan(1);
    expect(s.lessons).toBeGreaterThan(1);
    expect(s.questions).toBeGreaterThan(20);
    expect(s.cards).toBeGreaterThan(5);
    expect(count('topics')).toBe(s.topics);
    expect(count('questions')).toBe(s.questions);
    expect(count('cards')).toBe(s.cards);
    expect(count('chunks')).toBeGreaterThan(3);
    // everything points to an existing topic and to the file
    expect(scalar('SELECT COUNT(*) FROM questions WHERE topic_id IS NULL OR source_document_id <> ?', [s.documentId])).toBe(0);
    expect(scalar('SELECT COUNT(*) FROM chunks WHERE topic_id IS NULL')).toBe(0);
    expect(new Set(all('SELECT gen_key FROM questions').map((r: any) => r.gen_key)).size).toBe(s.questions);
    const cited = listTopics(bio).flatMap((t) => listLessons(t.id)).flatMap((l) => l.sections).flatMap((x) => x.items).filter((i) => i.citation);
    expect(cited.length).toBeGreaterThan(0);
    expect(cited.every((i) => i.citation!.documentId === s.documentId && i.citation!.documentName === 'Cell Biology Notes.md')).toBe(true);
  });

  it('two different files stand side by side', async () => {
    const a = await save('Cell Biology Notes.md');
    const b = await save('Transport.md', NOTES);
    expect(b.documentId).not.toBe(a.documentId);
    const tops = listTopics(bio).filter((t) => t.parent_id === null);
    expect(tops.map((t) => t.id)).toEqual([...a.topicIds, ...b.topicIds]);
    expect(new Set(tops.map((t) => t.sort_order)).size).toBe(tops.length);
  });
});

describe('reading the same file again', () => {
  it('changes nothing when the file is the same', async () => {
    const a = await save('Transport.md', NOTES);
    const before = all('SELECT id, gen_key, prompt FROM questions ORDER BY id');
    const topics = listTopics(bio).map((t) => t.id);
    const b = await save('Transport.md', NOTES);
    expect(b.documentId).toBe(a.documentId);
    expect(all('SELECT id, gen_key, prompt FROM questions ORDER BY id')).toEqual(before);
    expect(listTopics(bio).map((t) => t.id)).toEqual(topics);
    expect(listDocuments()).toHaveLength(1);
  });

  it('keeps answers, stars, edits, removed questions, own questions and new names', async () => {
    const a = await save('Transport.md', NOTES);
    const qs = listQuestions({ subjectId: bio });
    const [star, gone, mine, tried] = qs;
    flagQuestion(star.id, true);
    deleteQuestion(gone.id);
    updateQuestion(mine.id, { prompt: 'My own wording of this question' });
    attempt(tried.id, tried.topic_id, false);
    const topic = listTopics(bio)[0];
    updateTopic(topic.id, { name: 'How cells move things' });
    const own = insertQuestion({ ...star, prompt: 'A question I wrote', origin: 'user', gen_key: null, source_document_id: null });
    const card = listCards({ subjectId: bio });
    editCard(card[0].id, 'My front', 'My back');
    removeCard(card[1].id);
    gradeCard(card[2].id, true);

    // the teacher adds a part and changes a sentence
    await save('Transport.md', `${NOTES}\n## Endocytosis\nEndocytosis is the process by which a cell takes in material by folding its membrane around it.\nPhagocytosis is a form of endocytosis that takes in large particles.\n`.replace('Diffusion continues until equilibrium is reached.', 'Diffusion stops when equilibrium is reached.'), { documentId: a.documentId, hash: 'v2' });

    const now = new Map(listQuestions({ subjectId: bio, hidden: true }).map((q) => [q.id, q]));
    expect(now.get(star.id)?.flagged).toBe(1);
    expect(now.get(gone.id)?.hidden).toBe(1);
    expect(now.get(mine.id)?.prompt).toBe('My own wording of this question');
    expect(now.get(own)?.prompt).toBe('A question I wrote');
    expect(get('SELECT * FROM reviews WHERE question_id = ?', [tried.id])).toBeTruthy();
    expect(listTopics(bio).find((t) => t.id === topic.id)?.name).toBe('How cells move things');
    const cards = new Map(all('SELECT * FROM cards').map((c: any) => [c.id, c]));
    expect(cards.get(card[0].id)).toMatchObject({ front: 'My front', back: 'My back' });
    expect(cards.get(card[1].id).hidden).toBe(1);
    expect(cards.get(card[2].id).seen).toBe(1);
    // the new part is there, and nothing is there twice
    expect(listCards({ subjectId: bio }).some((c) => /endocytosis/i.test(c.front))).toBe(true);
    expect(scalar('SELECT COUNT(*) - COUNT(DISTINCT gen_key) FROM questions WHERE gen_key IS NOT NULL')).toBe(0);
    expect(listDocuments()).toHaveLength(1);
  });

  it('takes away what the file no longer says, but never what the student changed', async () => {
    const a = await save('Transport.md', NOTES);
    const osmosis = listQuestions({ subjectId: bio }).filter((q) => /osmosis/i.test(`${q.prompt} ${JSON.stringify(q.data)}`));
    expect(osmosis.length).toBeGreaterThan(1);
    updateQuestion(osmosis[0].id, { explanation: 'Remember: water only.' });
    await save('Transport.md', NOTES.replace(/## Osmosis[\s\S]*?(?=## Active)/, ''), { documentId: a.documentId, hash: 'v2' });
    const left = listQuestions({ subjectId: bio }).filter((q) => /osmosis/i.test(`${q.prompt} ${JSON.stringify(q.data)}`));
    expect(left.map((q) => q.id)).toEqual([osmosis[0].id]);
    expect(left[0]).toMatchObject({ origin: 'user', explanation: 'Remember: water only.' });
  });
});

// (the topics of a book change a little while it is still being read, chapter by chapter)
describe('a topic that gets another name or place', () => {
  const sub = (name: RegExp) => listTopics(bio).find((t) => t.parent_id !== null && name.test(t.name))!;
  const of = (topicId: number) => listQuestions({ subjectId: bio, hidden: true }).filter((q) => q.topic_id === topicId);
  const LONG = `# Cell Transport

## Diffusion
Diffusion is the movement of particles from an area of high concentration to an area of low concentration.
Diffusion continues until equilibrium is reached. Small molecules such as oxygen pass through the membrane without any help from the cell.
Facilitated diffusion is diffusion through a channel protein of the membrane.

## Osmosis
Osmosis is the diffusion of water across a selectively permeable membrane.
Water moves toward the side with the higher solute concentration. A cell in salt water loses water and becomes smaller, while a cell in pure water takes in water and may burst.
Turgor pressure is the pressure of the water against the wall of a plant cell.

## Active transport
Active transport is the movement of substances against their concentration gradient using energy from ATP.
The sodium-potassium pump moves three sodium ions out of the cell for every two potassium ions it brings in.
Endocytosis is the process by which a cell takes in material by folding its membrane around it.
`;

  it('keeps its stars, answers, dates to repeat, cards, time and finished lesson', async () => {
    const a = await save('Transport.md', LONG);
    const topic = sub(/osmosis/i), [star, tried, gone] = of(topic.id), card = listCards({ subjectId: bio }).find((c) => c.topic_id === topic.id)!;
    flagQuestion(star.id, true);
    attempt(tried.id, topic.id, true);
    deleteQuestion(gone.id);
    gradeCard(card.id, true);
    markLessonCompleted(topic.id);
    insertStudySession({ kind: 'auto', subject_id: bio, topic_id: topic.id, label: '', started_at: '2026-12-29T01:00:00Z', ended_at: '2026-12-29T01:10:00Z', active_seconds: 600, idle_seconds: 0, goal_seconds: 0 });

    await save('Transport.md', LONG.replace('## Osmosis', '## How water crosses the skin of a cell'), { documentId: a.documentId, hash: 'v2' });
    expect(sub(/how water/i)?.id).toBe(topic.id);
    expect(listTopics(bio).some((t) => /^osmosis$/i.test(t.name))).toBe(false);
    const now = new Map(listQuestions({ subjectId: bio, hidden: true }).map((q) => [q.id, q]));
    expect([now.get(star.id)?.flagged, now.get(gone.id)?.hidden, now.get(tried.id)?.topic_id]).toEqual([1, 1, topic.id]);
    expect(get('SELECT * FROM reviews WHERE question_id = ?', [tried.id])).toBeTruthy();
    expect(get<any>('SELECT * FROM cards WHERE id = ?', [card.id])).toMatchObject({ seen: 1, topic_id: topic.id });
    expect(topicProgressMap().get(topic.id)).toMatchObject({ lessons_completed: 1 });
    expect(scalar('SELECT COUNT(*) FROM study_sessions WHERE topic_id = ?', [topic.id])).toBe(1);
    expect(scalar('SELECT COUNT(*) FROM attempts WHERE topic_id = ? AND question_id = ?', [topic.id, tried.id])).toBe(1);
  });

  it('hands everything over when its text becomes part of another topic', async () => {
    const a = await save('Transport.md', LONG);
    const topic = sub(/osmosis/i), [star, tried] = of(topic.id);
    flagQuestion(star.id, true);
    attempt(tried.id, topic.id, true);
    await save('Transport.md', LONG.replace('## Osmosis\n', ''), { documentId: a.documentId, hash: 'v2' });
    expect(listTopics(bio).some((t) => t.id === topic.id)).toBe(false);
    const home = sub(/diffusion/i).id;
    expect(get('SELECT flagged, topic_id FROM questions WHERE id = ?', [star.id])).toEqual({ flagged: 1, topic_id: home });
    expect(get('SELECT question_id, topic_id FROM attempts')).toEqual({ question_id: tried.id, topic_id: home });
    expect(topicProgressMap().get(home)?.mastery).toBeGreaterThan(0);
  });

  it('stands where the file has it, but stays where the student put it', async () => {
    const a = await save('Transport.md', LONG);
    const top = a.topicIds[0], topic = sub(/osmosis/i), mine = createTopic({ subject_id: bio, name: 'My own list' });
    // under a topic of the student's, then as a main topic
    for (const parent of [mine, null]) {
      updateTopic(topic.id, { parent_id: parent });
      await save('Transport.md', LONG, { documentId: a.documentId });
      expect(listTopics(bio).find((t) => t.id === topic.id)?.parent_id).toBe(parent);
    }
    expect(sub(/diffusion/i).parent_id).toBe(top);
    // never more than two levels
    updateTopic(mine, { parent_id: top });
    updateTopic(topic.id, { parent_id: mine });
    await save('Transport.md', LONG, { documentId: a.documentId });
    const all3 = listTopics(bio), up = (id: number | null) => all3.find((t) => t.id === id)?.parent_id ?? null;
    expect(all3.filter((t) => t.parent_id !== null && up(t.parent_id) !== null)).toEqual([]);
  });

  it('an answer still counts when its question or topic has just gone', async () => {
    await save('Transport.md', LONG);
    const session = startPracticeSession({ subject_id: bio, topic_id: 9999, mode: 'practice', difficulty: 'easy' });
    const id = recordAttempt({ session_id: session, question_id: 9999, subject_id: bio, topic_id: 9999, question_type: 'identification', difficulty: 'easy', correct: true, score: 1, response_ms: 100, hints_used: 0, revealed: false, submitted: '', mode: 'practice' });
    expect(get('SELECT question_id, topic_id, correct FROM attempts WHERE id = ?', [id])).toEqual({ question_id: null, topic_id: null, correct: 1 });
    finishPracticeSession(session, { total: 1, correct: 1, score: 1, duration_ms: 1000, xp: 5, coins: 1 });
    markLessonCompleted(9999);
    insertStudySession({ kind: 'auto', subject_id: 9999, topic_id: 9999, label: '', started_at: '2026-12-29T01:00:00Z', ended_at: '2026-12-29T01:10:00Z', active_seconds: 600, idle_seconds: 0, goal_seconds: 0 });
    expect(count('study_sessions')).toBe(1);
  });
});

const QUIZ = 'Quiz 7: The Skin\nIdentification\n1. The largest organ of the human body.\n2. The pigment that gives skin its color.\n3. The outer layer of the skin.\nTrue or False\n4. Hair grows from follicles.\n5. The dermis is above the epidermis.\n';
const KEY = 'Answer Key\nQuiz 7: The Skin\n1. Skin\n2. Melanin\n3. Epidermis\n4. True\n5. False\n';

describe('a quiz in one file and its answers in another', () => {
  it.each([['quiz first', true], ['key first', false]])('%s', async (_n, quizFirst) => {
    const first = quizFirst ? await save('Quiz 7.txt', QUIZ) : await save('Answers.txt', KEY);
    if (quizFirst) expect(first.waiting).toBe(5);
    const second = quizFirst ? await save('Answers.txt', KEY) : await save('Quiz 7.txt', QUIZ);
    const quizDoc = quizFirst ? first.documentId : second.documentId;
    expect(second.answered).toHaveLength(1);
    expect(second.answered[0]).toMatchObject({ n: 5, from: 'Answers.txt', documentId: quizDoc });
    expect(openQuestions(quizDoc)).toBe(0);
    const qs = listQuestions({ subjectId: bio });
    expect(qs.find((q) => q.prompt.startsWith('The pigment'))?.data).toMatchObject({ answer: 'Melanin' });
    expect(qs.find((q) => q.prompt.startsWith('The dermis'))?.data).toMatchObject({ answer: false });
    // the lesson shows the answers behind the questions
    const items = listTopics(bio).flatMap((t) => listLessons(t.id)).flatMap((l) => l.sections).flatMap((s) => s.items).filter((i) => i.tag === 'open');
    expect(items.map((i) => i.more ?? '').join('\n')).toContain('Melanin');
    expect(items.some((i) => i.note?.includes('Answers.txt'))).toBe(true);
  });

  it('a key for another quiz is not used', async () => {
    await save('Quiz 7.txt', QUIZ);
    const s = await save('Answers.txt', 'Answer Key\nQuiz 3: The Atom\n1. Proton\n2. Neutron\n3. Electron\n4. False\n5. True\n');
    expect(s.answered).toEqual([]);
  });

  it('when the key is removed, the quiz waits again', async () => {
    const quiz = await save('Quiz 7.txt', QUIZ);
    const key = await save('Answers.txt', KEY);
    removeReviewer(key.documentId);
    expect(openQuestions(quiz.documentId)).toBe(5);
    expect(listQuestions({ subjectId: bio })).toHaveLength(0);
    const items = listTopics(bio).flatMap((t) => listLessons(t.id)).flatMap((l) => l.sections).flatMap((s) => s.items).filter((i) => i.tag === 'open');
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => !i.more && !i.note)).toBe(true);
  });
});

describe('moving, renaming and removing a file', () => {
  it('takes everything along to the other subject', async () => {
    const s = await save('Transport.md', NOTES);
    const q = listQuestions({ subjectId: bio })[0];
    attempt(q.id, q.topic_id, true);
    const med = createSubject({ name: 'Medicine' });
    moveReviewer(s.documentId, med);
    for (const t of ['topics', 'questions', 'cards', 'documents', 'attempts']) expect(scalar(`SELECT COUNT(*) FROM ${t} WHERE subject_id <> ?`, [med]), t).toBe(0);
    expect(listQuestions({ subjectId: med }).length).toBe(s.questions);
  });

  it('a quiz finds its key after it was moved to the right subject', async () => {
    const med = createSubject({ name: 'Medicine' });
    const quiz = await save('Quiz 7.txt', QUIZ, { subjectId: med });
    await save('Answers.txt', KEY);
    expect(openQuestions(quiz.documentId)).toBe(5);
    moveReviewer(quiz.documentId, bio);
    expect(openQuestions(quiz.documentId)).toBe(0);
  });

  it('a new file name shows up in the page tags', async () => {
    const s = await save('Transport.md', NOTES);
    renameFile(s.documentId, 'Week 3 Transport.md');
    expect(getDocument(s.documentId)?.name).toBe('Week 3 Transport.md');
    expect(scalar("SELECT COUNT(*) FROM questions WHERE source_label NOT LIKE 'Week 3 Transport.md%'")).toBe(0);
    const names = listTopics(bio).flatMap((t) => listLessons(t.id)).flatMap((l) => l.sections).flatMap((x) => x.items).flatMap((i) => (i.citation ? [i.citation.documentName] : []));
    expect(new Set(names)).toEqual(new Set(['Week 3 Transport.md']));
  });

  it('removes the file with everything made from it, and nothing else', async () => {
    const s = await save('Transport.md', NOTES);
    const other = await save('Cell Biology Notes.md');
    const topic = listTopics(bio).find((t) => t.source_document_id === s.documentId && /osmosis/i.test(t.name)) ?? listTopics(bio).find((t) => t.source_document_id === s.documentId)!;
    const own = insertQuestion({ ...listQuestions({ subjectId: bio })[0], prompt: 'A question I wrote', origin: 'user', gen_key: null, source_document_id: null, topic_id: topic.id });
    const kept = listQuestions({ subjectId: bio }).filter((q) => q.source_document_id === s.documentId)[1];
    updateQuestion(kept.id, { prompt: 'Changed by me' });
    removeReviewer(s.documentId);
    expect(getDocument(s.documentId)).toBeUndefined();
    const left = listQuestions({ subjectId: bio }).filter((q) => q.source_document_id !== other.documentId);
    expect(left.map((q) => q.prompt).sort()).toEqual(['A question I wrote', 'Changed by me']);
    expect(listTopics(bio).find((t) => t.id === topic.id)).toMatchObject({ source_document_id: null });
    expect(left.find((q) => q.id === own)?.topic_id).toBe(topic.id);
    expect(countCards({ subjectId: bio })).toBe(other.cards);
    expect(count('chunks')).toBe(scalar('SELECT COUNT(*) FROM chunks WHERE document_id = ?', [other.documentId]));
    expect(scalar('SELECT COUNT(*) FROM lessons WHERE source_document_id IS NULL OR source_document_id <> ?', [other.documentId])).toBe(0);
  });

  it('replaces what an older version of the app made from the same file', async () => {
    const s = await save('Transport.md', NOTES);
    // a file from an older version: no label, and questions without a key
    run("UPDATE documents SET meta = '{}' WHERE id = ?", [s.documentId]);
    run("UPDATE questions SET gen_key = NULL, origin = 'reference' WHERE source_document_id = ?", [s.documentId]);
    const old = listQuestions({ subjectId: bio }), star = old[0];
    flagQuestion(star.id, true);
    const again = await save('Transport.md', NOTES);
    expect(again.documentId).toBe(s.documentId);
    const now = listQuestions({ subjectId: bio });
    expect(now).toHaveLength(again.questions + 1);
    expect(now.filter((q) => old.some((o) => o.id === q.id)).map((q) => [q.id, q.origin])).toEqual([[star.id, 'user']]);
    // and reading it once more changes nothing
    await save('Transport.md', NOTES);
    expect(listQuestions({ subjectId: bio })).toHaveLength(now.length);
  });

  it('remembers where the copy of the original is', async () => {
    const built = await reviewer('Transport.md', NOTES);
    const s = saveReviewer({ built, pages: 1, chars: 10, file: { ...fileInfo('Transport.md'), original: 'materials/imports/abc-Transport.md' }, subjectId: bio });
    expect(metaOf(getDocument(s.documentId)).original).toBe('materials/imports/abc-Transport.md');
    // reading it again without saying where the copy is keeps the old place
    saveReviewer({ built, pages: 1, chars: 10, file: fileInfo('Transport.md'), subjectId: bio, documentId: s.documentId });
    expect(metaOf(getDocument(s.documentId)).original).toBe('materials/imports/abc-Transport.md');
    expect(removeReviewer(s.documentId)).toEqual({ original: 'materials/imports/abc-Transport.md' });
    run('DELETE FROM subjects WHERE id = ?', [bio]);
    expect(count('topics') + count('questions') + count('cards') + count('lessons')).toBe(0);
  });
});
