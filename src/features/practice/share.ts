// Questions as a file: for a friend, for another device, or to keep. The file is plain JSON. Reading one never trusts
// it: every question is checked first, and what would not work in a quiz is left out.
import { tx } from '@/database/db';
import { insertQuestions, listQuestions, type NewQuestion, type QuestionFilter } from '@/database/repos/questions';
import { createSubject, createTopic, findSubject, listAllTopics, listSubjects, listTopics } from '@/database/repos/subjects';
import { COLORS } from '@/features/importer/importStore';
import { QUESTION_TYPE_LABELS, type Difficulty, type QuestionType } from '@/types';
import { each, hasCut, plainCuts, spokenCuts, unsureCut } from '@/utils/cuts';

type Shared = Omit<NewQuestion, 'subject_id' | 'topic_id'> & { subject: string; topic: string | null; main: string | null };

export function questionFile(f: QuestionFilter = {}): { text: string; n: number } {
  const subjects = new Map(listSubjects().map((s) => [s.id, s.name]));
  const topics = new Map(listAllTopics().map((t) => [t.id, t]));
  // a symbol that is only a picture of the page means nothing on another device
  const questions = listQuestions(f).filter((q) => !hasCut(JSON.stringify([q.prompt, q.data])) || !unsureCut(JSON.stringify([q.prompt, q.data]))).map((raw) => {
    const q = { ...raw, prompt: plainCuts(raw.prompt), data: each(raw.data, plainCuts), explanation: spokenCuts(raw.explanation), solution: raw.solution.map(spokenCuts), formula: unsureCut(raw.formula) ? '' : plainCuts(raw.formula) };
    const t = q.topic_id ? topics.get(q.topic_id) : undefined;
    return {
      subject: subjects.get(q.subject_id) ?? 'My subject', topic: t?.name ?? null, main: t?.parent_id ? topics.get(t.parent_id)?.name ?? null : null,
      type: q.type, difficulty: q.difficulty, prompt: q.prompt, data: q.data, explanation: q.explanation, solution: q.solution,
      formula: q.formula, common_mistakes: q.common_mistakes, objective: q.objective, source_label: q.source_label,
    };
  });
  return { text: JSON.stringify({ app: 'studyverse', kind: 'questions', questions }, null, 1), n: questions.length };
}

const str = (x: unknown): string => (typeof x === 'string' ? x : typeof x === 'number' && Number.isFinite(x) ? String(x) : '');
const strs = (x: unknown): string[] => (Array.isArray(x) ? x.map((v) => str(v).trim()).filter(Boolean) : []);

/** The answer part of a question, or null when a quiz could not use it. */
function answerPart(type: QuestionType, d: any, prompt: string): Record<string, unknown> | null {
  if (!d || typeof d !== 'object') return null;
  switch (type) {
    case 'multiple_choice': {
      const choices = strs(d.choices);
      return choices.length >= 2 && choices.length === d.choices.length && Number.isInteger(d.answer) && d.answer >= 0 && d.answer < choices.length ? { choices, answer: d.answer } : null;
    }
    case 'true_false': return typeof d.answer === 'boolean' ? { answer: d.answer } : null;
    case 'modified_true_false':
      return typeof d.answer === 'boolean' && str(d.underlined).trim() && (d.answer || str(d.correction).trim()) ? { answer: d.answer, underlined: str(d.underlined), correction: str(d.correction), accept: strs(d.accept), exact: !!d.exact } : null;
    case 'enumeration': { const answers = strs(d.answers); return answers.length ? { answers, ordered: !!d.ordered, ...(Number.isInteger(d.minRequired) ? { minRequired: d.minRequired } : {}) } : null; }
    case 'identification': return str(d.answer).trim() ? { answer: str(d.answer), accept: strs(d.accept), exact: !!d.exact } : null;
    case 'matching': {
      const left = strs(d.left), right = strs(d.right);
      const pairs = Array.isArray(d.pairs) ? d.pairs : [];
      return left.length >= 2 && right.length >= 2 && pairs.length === left.length && pairs.every((p: unknown) => Number.isInteger(p) && (p as number) >= 0 && (p as number) < right.length) ? { left, right, pairs } : null;
    }
    case 'fill_blank': {
      const blanks = Array.isArray(d.blanks) ? d.blanks.map(strs) : [];
      return blanks.length && blanks.every((b: string[]) => b.length) && (prompt.match(/___/g)?.length ?? 0) === blanks.length ? { blanks, exact: !!d.exact } : null;
    }
    case 'short_answer': return str(d.model).trim() ? { model: str(d.model), keywords: strs(d.keywords), ...(Number.isInteger(d.minKeywords) ? { minKeywords: d.minKeywords } : {}) } : null;
    case 'problem_solving': {
      const answer = str(d.answer).trim();
      if (!answer || !['number', 'expression', 'text', 'coefficients'].includes(d.answerKind)) return null;
      const steps = (Array.isArray(d.steps) ? d.steps : []).filter((s: any) => str(s?.prompt) && str(s?.answer) && ['number', 'expression', 'text'].includes(s.answerKind))
        .map((s: any) => ({ prompt: str(s.prompt), answerKind: s.answerKind, answer: str(s.answer), explanation: str(s.explanation), ...(str(s.variable) ? { variable: str(s.variable) } : {}) }));
      const hints = (Array.isArray(d.hints) ? d.hints : []).filter((h: any) => str(h?.text) && ['small', 'concept', 'formula', 'step', 'full'].includes(h.level)).map((h: any) => ({ level: h.level, text: str(h.text) }));
      return { answerKind: d.answerKind, answer, unit: str(d.unit), variable: str(d.variable) || 'x', tolerance: typeof d.tolerance === 'number' && d.tolerance >= 0 ? d.tolerance : 0.001, steps, hints };
    }
  }
}

/** Throws with a sentence for the student when the file holds no questions at all. */
export function readQuestionFile(text: string): { questions: Shared[]; unusable: number } {
  let parsed: any;
  try { parsed = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('This file is not a question file: it is not valid JSON.'); }
  const list: any[] | undefined = Array.isArray(parsed) ? parsed : parsed?.questions;
  if (!Array.isArray(list)) throw new Error('There are no questions in this file. Use a file that was saved with “Save questions”.');
  const questions: Shared[] = [];
  let unusable = 0;
  for (const q of list) {
    const type = q?.type as QuestionType, prompt = str(q?.prompt).trim();
    const data = prompt && type in QUESTION_TYPE_LABELS ? answerPart(type, q.data, prompt) : null;
    if (!data) { unusable++; continue; }
    questions.push({
      subject: str(q.subject).trim() || 'Imported questions', topic: str(q.topic).trim() || null, main: str(q.main).trim() || null,
      type, difficulty: (['easy', 'medium', 'hard'].includes(q.difficulty) ? q.difficulty : 'medium') as Difficulty, prompt, data,
      explanation: str(q.explanation), solution: strs(q.solution), formula: str(q.formula), common_mistakes: str(q.common_mistakes), objective: str(q.objective),
      source_document_id: null, source_page: null, source_label: str(q.source_label) || null, origin: 'user',
    });
  }
  return { questions, unusable };
}

const same = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** Puts them in the bank. Subjects and topics that are not there yet are made; a question that is there already is skipped. */
export function addQuestions(list: Shared[]): { added: number; there: number; newSubjects: string[] } {
  return tx(() => {
    const newSubjects: string[] = [], ready: NewQuestion[] = [];
    const known = new Map<number, Set<string>>();
    let there = 0;
    const topicId = (subject: number, name: string | null, main: string | null): number | null => {
      if (!name) return null;
      const all = listTopics(subject);
      const parent = main ? all.find((t) => t.parent_id === null && same(t.name) === same(main))?.id ?? createTopic({ subject_id: subject, name: main }) : null;
      const found = all.find((t) => same(t.name) === same(name) && (parent === null || t.parent_id === parent));
      return found?.id ?? createTopic({ subject_id: subject, parent_id: parent, name });
    };
    const topics = new Map<string, number | null>();
    for (const { subject, topic, main, ...q } of list) {
      let id = findSubject(subject)?.id;
      if (!id) { id = createSubject({ name: subject, color: COLORS[listSubjects().length % COLORS.length], icon: 'subjects' }); newSubjects.push(subject); }
      if (!known.has(id)) known.set(id, new Set(listQuestions({ subjectId: id, hidden: true }).map((x) => `${x.type}|${same(x.prompt)}`)));
      const key = `${q.type}|${same(q.prompt)}`;
      if (known.get(id)!.has(key)) { there++; continue; }
      known.get(id)!.add(key);
      const place = `${id}|${main ?? ''}|${topic ?? ''}`;
      if (!topics.has(place)) topics.set(place, topicId(id, topic, main));
      ready.push({ ...q, subject_id: id, topic_id: topics.get(place)! });
    }
    insertQuestions(ready);
    return { added: ready.length, there, newSubjects };
  });
}
