// What the student sees of a reviewer: lessons, the printed page, problems with new numbers, own formulas, reading places.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { initDatabase, run } from '@/database/db';
import { MemoryStorage } from '@/database/storage';
import { createSubject, createTopic, deleteTopic, listTopics, updateTopic } from '@/database/repos/subjects';
import { listQuestions } from '@/database/repos/questions';
import { saveReviewer } from '@/features/reviewer/save';
import { buildLesson, lessonStamp, narrationFor } from '@/features/study/lessonBuilder';
import { pickQuestions, sheetHtml, webPage } from '@/features/study/printout';
import { forgetPlace, placeOf, places, rememberPlace, unfinished } from '@/features/study/places';
import { anyProblem, problemMakers } from '@/features/solvers/problems';
import { ownFormulas } from '@/features/solvers/OwnFormulas';
import { evaluateAnswer } from '@/features/practice/evaluate';
import { browserParts } from '../importer/helpers';
import { fileInfo, reviewer } from './helpers';

beforeAll(browserParts);
let subject = 0;
beforeEach(async () => { await initDatabase({ storage: new MemoryStorage(), bytes: null }); subject = createSubject({ name: 'Physics' }); });
const save = async (name: string, text?: string) => saveReviewer({ built: await reviewer(name, text), pages: 1, chars: 1000, file: fileInfo(name), subjectId: subject });

const PHYSICS = `# Motion

## Speed
Speed is the distance an object travels in a unit of time.
v = d / t
where v is the speed in m/s, d is the distance in m, and t is the time in s.

## Force
Force is a push or a pull on an object.
F = m × a
where F is the force in N, m is the mass in kg, and a is the acceleration in m/s².
`;

describe('a lesson', () => {
  it('comes from the file, with the file named', async () => {
    await save('motion.md', PHYSICS);
    const speed = listTopics(subject).find((t) => t.name === 'Speed')!;
    const l = buildLesson(speed.id)!;
    expect(l.source).toBe('file');
    expect(l.files.map((f) => f.name)).toEqual(['motion.md']);
    expect(JSON.stringify(l.sections)).toContain('the distance an object travels');
    expect(new Set(l.sections.map((s) => s.id)).size).toBe(l.sections.length);
    for (const s of l.sections) expect(narrationFor(s).length).toBeGreaterThan(5);
    // a worked problem is added and marked as not from the file
    const ex = l.sections.find((s) => s.id === 'example')!;
    expect(ex.items.filter((i) => i.kind === 'example').every((i) => i.supplementary && i.steps!.length > 0)).toBe(true);
  });
  it('is put together again only when something changed', async () => {
    await save('motion.md', PHYSICS);
    const id = listTopics(subject)[0].id, before = lessonStamp(id);
    expect(lessonStamp(id)).toBe(before);
    updateTopic(id, { description: 'All about moving things.' });
    expect(lessonStamp(id)).not.toBe(before);
  });
  it('a topic without a lesson gets an outline from the files of its subject', async () => {
    await save('motion.md', PHYSICS);
    const id = createTopic({ subject_id: subject, name: 'Acceleration and force', description: 'My own topic' });
    const l = buildLesson(id)!;
    expect(l.source).toBe('outline');
    expect(JSON.stringify(l.sections)).toContain('My own topic');
    expect(l.sections.some((s) => s.id === 'passages')).toBe(true);
    expect(buildLesson(9999)).toBeNull();
    // and nothing at all when there is nothing
    const empty = createTopic({ subject_id: createSubject({ name: 'Empty' }), name: 'Nothing' });
    expect(buildLesson(empty)!.sections).toEqual([]);
  });
});

describe('formulas of the student’s files', () => {
  it('become problems whose own answer is accepted', async () => {
    await save('motion.md', PHYSICS);
    expect(ownFormulas().map((x) => x.f.text).sort()).toEqual(['F = m × a', 'v = d / t']);
    const makers = problemMakers(listTopics(subject));
    expect(makers.filter((m) => m.kind === 'formula')).toHaveLength(2);
    for (const m of makers) for (const level of ['easy', 'medium', 'hard'] as const) for (let seed = 1; seed < 12; seed++) {
      const q = m.make(level, seed);
      if (!q) continue;
      expect(q.prompt).not.toMatch(/undefined|NaN|null/);
      expect(evaluateAnswer(q, { kind: 'text', value: (q.data as { answer: string }).answer }).correct, `${m.name} ${level} ${seed}: ${q.prompt}`).toBe(true);
      expect(m.make(level, seed)!.prompt).toBe(q.prompt);
    }
    const one = anyProblem(makers, 'easy')!;
    expect(anyProblem(makers, 'easy', one.prompt)!.prompt).not.toBe(one.prompt);
    expect(anyProblem([], 'easy')).toBeNull();
  });
});

describe('the printed reviewer', () => {
  const all = { lessons: true, terms: true, questions: 12, answers: true, pictures: false };
  it('has lessons, terms, questions and a key with as many entries', async () => {
    await save('motion.md', PHYSICS);
    const ids = listTopics(subject).filter((t) => t.parent_id === null).map((t) => t.id);
    const html = sheetHtml({ title: 'Physics', subjectId: subject, topicIds: ids } as Parameters<typeof sheetHtml>[0], all, new Date(2026, 11, 28));
    expect(html).toContain('the distance an object travels');
    expect(html).toContain('Practice questions');
    const list = (cls: string) => new DOMParser().parseFromString(html, 'text/html').querySelectorAll(`ol.${cls} > li`).length;
    expect(list('asks')).toBeGreaterThan(3);
    expect(list('key')).toBe(list('asks'));
    expect(html).not.toMatch(/undefined|\[object|NaN/);
    const less = sheetHtml({ title: 'Physics', subjectId: subject, topicIds: ids } as Parameters<typeof sheetHtml>[0], { ...all, questions: 0, terms: false });
    expect(less).not.toContain('Practice questions');
    expect(less).not.toContain('Key terms');
  });
  it('shows signs from the file as text, never as code', async () => {
    await save('tags.md', '# Web pages\n\n## Tags\nThe tag <script>alert(1)</script> is a script tag.\nHTML is the language of web pages & forms.\nCSS is the language that styles <b>pages</b>.\n');
    const ids = listTopics(subject).filter((t) => t.parent_id === null).map((t) => t.id);
    const page = webPage('A <b>title</b>', sheetHtml({ title: '<img src=x onerror=alert(1)>', subjectId: subject, topicIds: ids } as Parameters<typeof sheetHtml>[0], all));
    const doc = new DOMParser().parseFromString(page, 'text/html');
    expect(doc.querySelectorAll('script, [onerror]')).toHaveLength(0);
    expect(doc.querySelector('h1')!.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(doc.title).toBe('A <b>title</b>');
  });
  it('mixes topics and kinds and never asks one fact twice', async () => {
    await save('Cell Biology Notes.md');
    const q = listQuestions({ subjectId: subject });
    const some = pickQuestions(q, 8);
    expect(some).toHaveLength(8);
    const facts = some.map((x) => x.fact).filter(Boolean);
    expect(new Set(facts).size).toBe(facts.length);
    expect(new Set(some.map((x) => x.type)).size).toBeGreaterThan(2);
    expect(some.map((x) => x.id)).toEqual([...some.map((x) => x.id)].sort((a, b) => a - b));
  });
});

describe('where the student stopped reading', () => {
  it('comes back to the last lesson that was left in the middle', () => {
    const a = createTopic({ subject_id: subject, name: 'A' }), b = createTopic({ subject_id: subject, name: 'B' });
    expect(unfinished()).toBeNull();
    rememberPlace({ topicId: a, section: 's2', part: 2, of: 6 });
    rememberPlace({ topicId: b, section: 's3', part: 3, of: 4 });
    expect(unfinished()!.topic.name).toBe('B');
    rememberPlace({ topicId: a, section: 's5', part: 5, of: 6 });
    expect(places()).toHaveLength(2);
    expect(placeOf(a)).toMatchObject({ section: 's5', part: 5 });
    expect(unfinished()!.topic.name).toBe('A');
    forgetPlace(a);
    expect(unfinished()!.topic.name).toBe('B');
    // a topic that is gone does not break it
    deleteTopic(b);
    expect(unfinished()).toBeNull();
    run("UPDATE settings SET value = '7' WHERE key = 'study.places'");
    expect(places()).toEqual([]);
  });
});
