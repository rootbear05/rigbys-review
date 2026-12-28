// "Answer My Question": the answer has to be in the files, and a half match is no answer.
import { beforeAll, describe, expect, it } from 'vitest';
import { all, initDatabase } from '@/database/db';
import { MemoryStorage } from '@/database/storage';
import { createSubject } from '@/database/repos/subjects';
import { insertQuestion } from '@/database/repos/questions';
import { saveReviewer } from '@/features/reviewer/save';
import { quizItems, tableLines } from '@/features/reviewer/passages';
import { answerQuestion, type AnswerMode } from '@/features/study/answerer';
import { searchSubject } from '@/features/reference_library/search';
import { browserParts } from '../importer/helpers';
import { fileInfo, reviewer } from './helpers';

const CELLS = `# The Cell

## Cell Theory
The cell theory was developed by Matthias Schleiden and Theodor Schwann in 1839.
Osmosis is the movement of water across a selectively permeable membrane.

## Kinds of cells
Prokaryotic cells are cells that do not have a nucleus. Eukaryotic cells are cells that have a nucleus.

| Feature | Prokaryotic cell | Eukaryotic cell |
|---|---|---|
| Nucleus | Absent | Present |
| Size | 1–10 µm | 10–100 µm |
| DNA shape | Circular | Linear |

## Organelles

### Mitochondria
- Function: produces ATP through cellular respiration
- Structure: double membrane with folds called cristae
- Location: found in the cytoplasm

### Ribosomes
- Function: makes proteins by joining amino acids
- Location: floats in the cytoplasm or sits on the rough ER

## Average
The most widely used measure of the center is the mean. It is the sum of all scores divided by their number.
`;
const QUIZ = `GEOGRAPHY QUIZ
I. Matching type. Match the country in column A with its capital in column B. Write the letter only.
1. Japan    a. Hanoi
2. Vietnam    b. Tokyo
3. Thailand    c. Bangkok

II. True or False
4. The capital of the Philippines is Cebu.
5. Mount Everest is in Asia.

ANSWER KEY
1. b
2. a
3. c
4. False
5. True
`;
let bio = 0, geo = 0;
beforeAll(async () => {
  browserParts();
  await initDatabase({ storage: new MemoryStorage(), bytes: null });
  bio = createSubject({ name: 'Biology' });
  geo = createSubject({ name: 'Geography' });
  saveReviewer({ built: await reviewer('Cells.md', CELLS), pages: 1, chars: 900, file: fileInfo('Cells.md'), subjectId: bio });
  saveReviewer({ built: await reviewer('Geography quiz.txt', QUIZ), pages: 1, chars: 400, file: fileInfo('Geography quiz.txt'), subjectId: geo });
});
const ask = (q: string, subject = bio, mode: AnswerMode = 'quick') => answerQuestion(q, mode, subject);
const text = (q: string, subject = bio, mode: AnswerMode = 'quick') => ask(q, subject, mode).parts.map((p) => `${p.title ? `${p.title} | ` : ''}${p.text}`).join('\n');

describe('answers from the files', () => {
  it('uses the heading above a line', () => {
    expect(text('What does the mitochondria do?')).toBe('Mitochondria | Function: produces ATP through cellular respiration');
    expect(text('what is the function of ribosomes')).toBe('Ribosomes | Function: makes proteins by joining amino acids');
    expect(text('Where are mitochondria found?')).toBe('Mitochondria | Location: found in the cytoplasm');
    expect(text('What are mitochondria?')).toContain('Structure: double membrane');
  });
  it('gives a definition, a person and a date', () => {
    expect(text('What is osmosis?')).toMatch(/^Osmosis \| The movement of water across/);
    expect(text('who developed the cell theory')).toContain('Matthias Schleiden');
    expect(text('When was the cell theory developed?')).toContain('1839');
    expect(ask('who developed the cell theory').mention).toBeUndefined();
  });
  it('keeps the sentence that explains what "it" is', () => {
    expect(text('What is the mean?')).toBe('The most widely used measure of the center is the mean. It is the sum of all scores divided by their number.');
  });
  it('finds one cell of a table', () => {
    expect(text('What is the size of a prokaryotic cell?')).toBe('Size — Prokaryotic cell | 1–10 µm');
  });
  it('sets two things side by side', () => {
    const a = ask('What is the difference between prokaryotic and eukaryotic cells?');
    expect(a.parts.map((p) => p.title)).toEqual(['Prokaryotic cells', 'Eukaryotic cells', undefined]);
    expect(a.parts[2].table).toEqual([['', 'Prokaryotic cell', 'Eukaryotic cell'], ['Nucleus', 'Absent', 'Present'], ['Size', '1–10 µm', '10–100 µm'], ['DNA shape', 'Circular', 'Linear']]);
  });
  it('says which file and page it comes from, and which lesson to read', () => {
    const a = ask('What is osmosis?');
    expect(a.parts[0].citation?.documentName).toBe('Cells.md');
    expect(a.topics[0]?.subject_id).toBe(bio);
  });
  it.each(['guided', 'source', 'simple'] as const)('answers in the "%s" way too', (mode) => {
    expect(text('What is osmosis?', bio, mode)).toMatch(/movement of water across a selectively permeable membrane/i);
  });
});

describe('what the files do not say', () => {
  it('gives no answer when only a part of the question is there', () => {
    expect(ask('What is the capital of France?').parts).toEqual([]);
    expect(ask('What is the capital of France?', geo).parts).toEqual([]);
    expect(ask('What is photosynthesis?').parts).toEqual([]);
    expect(ask('').parts).toEqual([]);
    expect(ask('???').parts).toEqual([]);
  });
  it('never repeats the wrong statement of a true-or-false question', () => {
    for (const mode of ['quick', 'guided', 'simple'] as const) expect(text('What is the capital of the Philippines?', geo, mode)).not.toContain('Cebu');
    expect(text('Where is Mount Everest?', geo)).toContain('Mount Everest is in Asia.');
  });
  it('says so when another subject has the answer', () => {
    const a = ask('What is osmosis?', geo);
    expect(a.elsewhere).toBe('Biology');
    expect(ask('What is osmosis?').elsewhere).toBeUndefined();
  });
  it('answers for a misspelled word, and says which question it answers', () => {
    const a = ask('What does the mitocondria do?');
    expect(a.instead).toBe('What does the mitochondria do?');
    expect(a.parts[0].text).toContain('produces ATP');
  });
});

describe('quizzes in the files', () => {
  it('knows the pairs of a matching set by its directions', () => {
    expect(text('What is the capital of Japan?', geo)).toBe('Japan: Tokyo');
  });
  it('uses the questions the student wrote', () => {
    insertQuestion({ subject_id: geo, topic_id: null, type: 'identification', difficulty: 'easy', prompt: 'Which river is the longest in the Philippines?', data: { answer: 'Cagayan River' }, explanation: '', solution: [], formula: '', source_document_id: null, source_page: null, source_label: '', common_mistakes: '', objective: '', origin: 'user' });
    expect(text('What is the longest river in the Philippines?', geo)).toBe('Which river is the longest in the Philippines? | Cagayan River');
  });
  it('keeps every question findable with the search, next to its answer', () => {
    const rows = all<{ text: string }>("SELECT c.text FROM chunks c JOIN documents d ON d.id = c.document_id WHERE d.name = 'Geography quiz.txt'").map((r) => r.text);
    const items = rows.flatMap((t) => quizItems(t) ?? []);
    expect(items.find((x) => x.question.includes('Cebu'))).toMatchObject({ tf: true, answer: 'False' });
    expect(items.find((x) => x.question.startsWith('Match the country with its capital'))?.more).toEqual(['Japan: Tokyo', 'Vietnam: Hanoi', 'Thailand: Bangkok']);
    expect(searchSubject(geo, 'Everest', 3).length).toBeGreaterThan(0);
  });
});

describe('tables in words', () => {
  it('names the column of every cell', () => {
    expect(tableLines([['Element', 'Symbol', 'State'], ['Sodium', 'Na', 'Solid'], ['Bromine', 'Br', '']])).toEqual(['Sodium — Symbol: Na · State: Solid', 'Bromine — Symbol: Br']);
    expect(tableLines([['el perro', 'the dog'], ['la casa', 'the house']])).toEqual(['el perro: the dog', 'la casa: the house']);
    expect(tableLines([])).toEqual([]);
  });
});
