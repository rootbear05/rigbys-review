import { all, get, run, scalar, tx } from '../db';
import type { Difficulty, Question, QuestionType, QuestionOrigin } from '@/types';
import { nowIso, parseJson } from '@/utils';

export function mapQuestion(r: any): Question {
  return { ...r, data: parseJson(r.data, {}), solution: parseJson(r.solution, []) };
}

export interface QuestionFilter {
  subjectId?: number;
  topicIds?: number[];
  types?: QuestionType[];
  difficulty?: Difficulty;
  origin?: QuestionOrigin;
  flagged?: boolean;
  /** only questions whose review date has come */
  dueBy?: string;
  /** only questions the student got wrong the last time */
  missed?: boolean;
  /** also the ones the student removed; `'only'`: just those */
  hidden?: boolean | 'only';
  /** words in the question, its choices or its answer */
  text?: string;
}

function filterOf(f: QuestionFilter): { sql: string; params: any[] } {
  const where: string[] = [];
  const params: any[] = [];
  if (f.subjectId !== undefined) { where.push('subject_id = ?'); params.push(f.subjectId); }
  if (f.topicIds?.length) { where.push(`topic_id IN (${f.topicIds.map(() => '?').join(',')})`); params.push(...f.topicIds); }
  if (f.types?.length) { where.push(`type IN (${f.types.map(() => '?').join(',')})`); params.push(...f.types); }
  if (f.difficulty) { where.push('difficulty = ?'); params.push(f.difficulty); }
  if (f.origin) { where.push('origin = ?'); params.push(f.origin); }
  if (f.hidden === 'only') where.push('hidden = 1'); else if (!f.hidden) where.push('hidden = 0');
  if (f.text?.trim()) { const like = `%${f.text.trim().replace(/[\\%_]/g, '\\$&')}%`; where.push("(prompt LIKE ? ESCAPE '\\' OR data LIKE ? ESCAPE '\\')"); params.push(like, like); }
  if (f.flagged) where.push('flagged = 1');
  if (f.dueBy) { where.push('id IN (SELECT question_id FROM reviews WHERE due <= ?)'); params.push(f.dueBy); }
  if (f.missed) where.push('id IN (SELECT question_id FROM reviews WHERE box = 0)');
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

export function listQuestions(f: QuestionFilter = {}, limit?: number): Question[] {
  const { sql, params } = filterOf(f);
  return all(`SELECT * FROM questions ${sql} ORDER BY id${limit ? ' LIMIT ?' : ''}`, limit ? [...params, limit] : params).map(mapQuestion);
}
export function countQuestions(f: QuestionFilter = {}): number {
  const { sql, params } = filterOf(f);
  return scalar<number>(`SELECT COUNT(*) FROM questions ${sql}`, params) ?? 0;
}

/** What a quiz needs to choose its questions, without loading the whole bank. `last`: how the last try went (0/1). */
export interface QuestionKey { id: number; topic_id: number | null; type: QuestionType; difficulty: Difficulty; fact: string | null; last: number | null }
export function questionKeys(f: QuestionFilter = {}): QuestionKey[] {
  const { sql, params } = filterOf(f);
  return all<QuestionKey>(`SELECT id, topic_id, type, difficulty, fact, (SELECT a.correct FROM attempts a WHERE a.question_id = questions.id ORDER BY a.id DESC LIMIT 1) AS last FROM questions ${sql} ORDER BY id`, params);
}
/** the questions with these ids, in this order */
export function questionsById(ids: number[]): Question[] {
  if (!ids.length) return [];
  const found = new Map(all(`SELECT * FROM questions WHERE id IN (${ids.map(() => '?').join(',')})`, ids).map((r) => [Number(r.id), mapQuestion(r)]));
  return ids.map((id) => found.get(id)).filter((q): q is Question => !!q);
}
export function countByType(f: QuestionFilter = {}): Map<QuestionType, number> {
  const { sql, params } = filterOf(f);
  return new Map(all<{ type: QuestionType; n: number }>(`SELECT type, COUNT(*) AS n FROM questions ${sql} GROUP BY type`, params).map((r) => [r.type, r.n]));
}

export function getQuestion(id: number) {
  const r = get('SELECT * FROM questions WHERE id = ?', [id]);
  return r ? mapQuestion(r) : undefined;
}

export type NewQuestion = Omit<Question, 'id' | 'created_at'>;

export function insertQuestion(q: NewQuestion): number {
  if (!q.prompt.trim()) throw new Error('Question prompt is required');
  return run(
    `INSERT INTO questions(subject_id, topic_id, type, difficulty, prompt, data, explanation, solution, formula,
      common_mistakes, objective, source_document_id, source_page, source_label, origin, gen_key, fact, flagged, created_at)
     VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      q.subject_id, q.topic_id, q.type, q.difficulty, q.prompt, JSON.stringify(q.data), q.explanation,
      JSON.stringify(q.solution), q.formula, q.common_mistakes, q.objective, q.source_document_id,
      q.source_page, q.source_label, q.origin, q.gen_key ?? null, q.fact ?? null, q.flagged ?? 0, nowIso(),
    ],
  ).lastId;
}

export function insertQuestions(qs: NewQuestion[]): number {
  return tx(() => { qs.forEach(insertQuestion); return qs.length; });
}

/** a change made by the student: a question from a file is then kept as it is when the file is read again */
export function updateQuestion(id: number, q: Partial<NewQuestion>) {
  const cur = getQuestion(id);
  if (!cur) throw new Error('Question not found');
  const n = { ...cur, ...q };
  run(
    `UPDATE questions SET subject_id=?, topic_id=?, type=?, difficulty=?, prompt=?, data=?, explanation=?, solution=?,
      formula=?, common_mistakes=?, objective=?, source_label=?, edited=1 WHERE id=?`,
    [
      n.subject_id, n.topic_id, n.type, n.difficulty, n.prompt, JSON.stringify(n.data), n.explanation,
      JSON.stringify(n.solution), n.formula, n.common_mistakes, n.objective, n.source_label, id,
    ],
  );
}

/** Removes a question. One made from a file is only hidden, so reading the file again does not bring it back. */
export function deleteQuestion(id: number) {
  const made = scalar<number>('SELECT COUNT(*) FROM questions WHERE id = ? AND gen_key IS NOT NULL', [id]);
  if (made) tx(() => { run('UPDATE questions SET hidden = 1 WHERE id = ?', [id]); run('DELETE FROM reviews WHERE question_id = ?', [id]); });
  else run('DELETE FROM questions WHERE id = ?', [id]);
}

export function restoreQuestion(id: number) { run('UPDATE questions SET hidden = 0 WHERE id = ?', [id]); }

export function flagQuestion(id: number, on: boolean) { run('UPDATE questions SET flagged = ? WHERE id = ?', [on ? 1 : 0, id]); }

export function questionCounts(subjectId: number): { topic_id: number | null; type: string; n: number }[] {
  return all('SELECT topic_id, type, COUNT(*) AS n FROM questions WHERE subject_id = ? AND hidden = 0 GROUP BY topic_id, type', [subjectId]);
}
