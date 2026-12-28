// Questions as a file: what one student saves has to arrive complete at another one, and a broken file must not harm.
import { beforeEach, describe, expect, it } from 'vitest';
import { createSubject, createTopic, listAllTopics, listSubjects, listTopics } from '@/database/repos/subjects';
import { deleteQuestion, listQuestions } from '@/database/repos/questions';
import { addQuestions, questionFile, readQuestionFile } from '@/features/practice/share';
import { ask, freshDb } from './bank';

beforeEach(async () => { await freshDb(); });

function bank() {
  const bio = createSubject({ name: 'Biology' }), cell = createTopic({ subject_id: bio, name: 'The Cell' });
  const organelles = createTopic({ subject_id: bio, parent_id: cell, name: 'Organelles' });
  ask(bio, organelles, 'Makes energy for the cell', { data: { answer: 'mitochondrion', accept: ['mitochondria'], exact: false }, explanation: 'It makes ATP.' });
  ask(bio, cell, 'Plant cells have a cell wall.', { type: 'true_false', data: { answer: true } });
  ask(bio, cell, 'Which one holds the DNA?', { type: 'multiple_choice', difficulty: 'hard', data: { choices: ['nucleus', 'vacuole', 'ribosome'], answer: 0 } });
  ask(bio, null, 'The cell is the ___ unit of ___.', { type: 'fill_blank', data: { blanks: [['basic', 'smallest'], ['life']], exact: false } });
  ask(bio, null, 'Match the parts', { type: 'matching', data: { left: ['nucleus', 'vacuole'], right: ['stores water', 'holds DNA'], pairs: [1, 0] } });
  ask(bio, cell, 'Name two organelles', { type: 'enumeration', data: { answers: ['nucleus', 'vacuole', 'ribosome'], ordered: false, minRequired: 2 } });
  ask(bio, cell, 'Why do cells divide?', { type: 'short_answer', data: { model: 'To grow and to replace old cells.', keywords: ['grow', 'replace'] } });
  ask(bio, cell, 'All cells have a nucleus.', { type: 'modified_true_false', data: { answer: false, underlined: 'All', correction: 'Some', accept: ['Not all'], exact: false } });
  ask(bio, cell, 'A cell is 20 µm wide. How many fit in 1 mm?', { type: 'problem_solving', data: { answerKind: 'number', answer: '50', unit: '', tolerance: 0.01, steps: [{ prompt: '1 mm in µm?', answerKind: 'number', answer: '1000', explanation: '' }], hints: [{ level: 'small', text: 'Use one unit.' }] }, solution: ['1000 ÷ 20 = 50'] });
  return { bio, cell, organelles };
}

describe('questions as a file', () => {
  it('brings every kind of question over with its topic', async () => {
    bank();
    const file = questionFile();
    expect(file.n).toBe(9);
    const before = listQuestions();
    await freshDb();
    const read = readQuestionFile(file.text);
    expect(read.unusable).toBe(0);
    expect(addQuestions(read.questions)).toEqual({ added: 9, there: 0, newSubjects: ['Biology'] });
    const after = listQuestions();
    const plain = (q: (typeof before)[number]) => ({ type: q.type, difficulty: q.difficulty, prompt: q.prompt, explanation: q.explanation, solution: q.solution });
    expect(after.map(plain)).toEqual(before.map(plain));
    for (let i = 0; i < before.length; i++) expect(after[i].data).toMatchObject(before[i].data);
    // the same two topics, one under the other, and questions without a topic stay without one
    const topics = listAllTopics();
    expect(topics.map((t) => t.name).sort()).toEqual(['Organelles', 'The Cell']);
    expect(topics.find((t) => t.name === 'Organelles')!.parent_id).toBe(topics.find((t) => t.name === 'The Cell')!.id);
    expect(after.filter((q) => q.topic_id === null)).toHaveLength(2);
  });

  it('adds nothing twice, also not what the student took out', () => {
    const { bio } = bank();
    const { questions } = readQuestionFile(questionFile().text);
    expect(addQuestions(questions)).toEqual({ added: 0, there: 9, newSubjects: [] });
    expect(listSubjects()).toHaveLength(1);
    expect(listTopics(bio)).toHaveLength(2);
    // spelled with other spaces and capitals it is still the same question
    expect(addQuestions([{ ...questions[0], subject: 'biology', prompt: ' makes  ENERGY for the cell ' }])).toMatchObject({ added: 0, there: 1 });
    deleteQuestion(listQuestions()[0].id);
    expect(addQuestions([questions[0], questions[0]])).toMatchObject({ added: 1, there: 1 });
  });

  it('can be only a part of the bank', () => {
    const { bio, organelles } = bank();
    ask(createSubject({ name: 'Chemistry' }), null, 'NaCl');
    expect(questionFile({ subjectId: bio }).n).toBe(9);
    expect(questionFile({ topicIds: [organelles] }).n).toBe(1);
    expect(questionFile({ types: ['true_false', 'matching'] }).n).toBe(2);
  });

  it('leaves out what a quiz could not use', () => {
    const bad = [
      null, 7, 'text', {}, { type: 'essay', prompt: 'Write', data: {} }, { type: 'identification', prompt: '  ', data: { answer: 'x' } }, { type: 'identification', prompt: 'A?', data: { answer: '  ' } },
      { type: 'multiple_choice', prompt: 'A?', data: { choices: ['one'], answer: 0 } }, { type: 'multiple_choice', prompt: 'A?', data: { choices: ['one', 'two'], answer: 2 } }, { type: 'multiple_choice', prompt: 'A?', data: { choices: ['one', ''], answer: 0 } },
      { type: 'true_false', prompt: 'A?', data: { answer: 'yes' } }, { type: 'fill_blank', prompt: 'One ___', data: { blanks: [['a'], ['b']] } }, { type: 'fill_blank', prompt: 'No blank', data: { blanks: [['a']] } },
      { type: 'matching', prompt: 'A?', data: { left: ['a', 'b'], right: ['c', 'd'], pairs: [0, 5] } }, { type: 'enumeration', prompt: 'A?', data: { answers: [] } }, { type: 'modified_true_false', prompt: 'A?', data: { answer: false, underlined: 'x' } },
      { type: 'problem_solving', prompt: 'A?', data: { answerKind: 'code', answer: '1' } }, { type: 'short_answer', prompt: 'A?', data: null }, { type: 'constructor', prompt: 'A?', data: {} },
    ];
    const r = readQuestionFile(JSON.stringify({ questions: [...bad, { type: 'identification', prompt: 'Good?', data: { answer: 'yes' }, difficulty: 'extreme' }] }));
    expect(r.unusable).toBe(bad.length);
    expect(r.questions).toHaveLength(1);
    expect(r.questions[0]).toMatchObject({ subject: 'Imported questions', topic: null, difficulty: 'medium', origin: 'user' });
  });

  it('says in plain words when it is another file', () => {
    expect(() => readQuestionFile('%PDF-1.7')).toThrow(/not a question file/);
    expect(() => readQuestionFile('{"name":"package"}')).toThrow(/no questions in this file/);
    expect(readQuestionFile('\uFEFF{"questions":[]}')).toEqual({ questions: [], unusable: 0 });
  });
});
