import { all, get, run, tx, scalar } from '../db';
import type { Subject, Topic, SolverKit } from '@/types';
import { nowIso, parseJson } from '@/utils';

function mapTopic(r: any): Topic {
  return { ...r, objectives: parseJson(r.objectives, []), keywords: parseJson(r.keywords, []), extras: parseJson(r.extras, {}) };
}

export function listSubjects(): Subject[] {
  return all<Subject>('SELECT * FROM subjects ORDER BY sort_order, id');
}

export function getSubject(id: number): Subject | undefined {
  return get<Subject>('SELECT * FROM subjects WHERE id = ?', [id]);
}

export function sanitizeFolderName(name: string) {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Subject';
}

export function createSubject(input: {
  name: string; description?: string; color?: string; icon?: string; solver_kit?: SolverKit; folder_name?: string;
}): number {
  const name = input.name.trim();
  if (!name) throw new Error('Subject name is required');
  const exists = scalar<number>('SELECT COUNT(*) FROM subjects WHERE lower(name) = lower(?)', [name]);
  if (exists) throw new Error(`A subject named "${name}" already exists`);
  const order = (scalar<number>('SELECT COALESCE(MAX(sort_order), -1) FROM subjects') ?? -1) + 1;
  return run(
    `INSERT INTO subjects(name, folder_name, description, color, icon, solver_kit, sort_order, created_at)
     VALUES(?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      name,
      sanitizeFolderName(input.folder_name ?? name),
      input.description ?? '',
      input.color ?? '#A8B89A',
      input.icon ?? 'book',
      input.solver_kit ?? 'none',
      order,
      nowIso(),
    ],
  ).lastId;
}

/** a subject by its name, ignoring case and extra spaces */
export function findSubject(name: string): Subject | undefined {
  return get<Subject>('SELECT * FROM subjects WHERE lower(trim(name)) = lower(trim(?))', [name]);
}

export function updateSubject(id: number, patch: Partial<Omit<Subject, 'id' | 'created_at'>>) {
  const cur = getSubject(id);
  if (!cur) throw new Error('Subject not found');
  const next = { ...cur, ...patch };
  if (!next.name.trim()) throw new Error('Subject name is required');
  const same = findSubject(next.name);
  if (same && same.id !== id) throw new Error(`A subject named "${next.name.trim()}" already exists`);
  run(
    `UPDATE subjects SET name=?, folder_name=?, description=?, color=?, icon=?, solver_kit=?, sort_order=?, exam_date=? WHERE id=?`,
    [next.name.trim(), sanitizeFolderName(next.folder_name), next.description, next.color, next.icon, next.solver_kit, next.sort_order, next.exam_date ?? null, id],
  );
}

export function deleteSubject(id: number) {
  run('DELETE FROM subjects WHERE id = ?', [id]);
}

export function moveSubject(id: number, dir: -1 | 1) {
  const list = listSubjects();
  const i = list.findIndex((s) => s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  tx(() => {
    list.forEach((s, k) => run('UPDATE subjects SET sort_order=? WHERE id=?', [k, s.id]));
    run('UPDATE subjects SET sort_order=? WHERE id=?', [j, list[i].id]);
    run('UPDATE subjects SET sort_order=? WHERE id=?', [i, list[j].id]);
  });
}

// ---------- Topics ----------
export function listTopics(subjectId: number): Topic[] {
  return all('SELECT * FROM topics WHERE subject_id = ? ORDER BY sort_order, id', [subjectId]).map(mapTopic);
}

export function listAllTopics(): Topic[] {
  return all('SELECT * FROM topics ORDER BY subject_id, sort_order, id').map(mapTopic);
}

export function getTopic(id: number): Topic | undefined {
  const r = get('SELECT * FROM topics WHERE id = ?', [id]);
  return r ? mapTopic(r) : undefined;
}

export interface TopicNode extends Topic { children: Topic[] }

export function topicTree(subjectId: number): TopicNode[] {
  const topics = listTopics(subjectId);
  const roots = topics.filter((t) => t.parent_id === null);
  return roots.map((r) => ({ ...r, children: topics.filter((t) => t.parent_id === r.id) }));
}

export function createTopic(input: {
  subject_id: number; parent_id?: number | null; name: string; description?: string;
  objectives?: string[]; keywords?: string[]; generator?: string | null;
}): number {
  const name = input.name.trim();
  if (!name) throw new Error('Topic name is required');
  const parent = input.parent_id ?? null;
  if (parent !== null) {
    const p = getTopic(parent);
    if (!p) throw new Error('Parent topic not found');
    if (p.parent_id !== null) throw new Error('Subtopics cannot have their own subtopics');
  }
  const order =
    (scalar<number>(
      'SELECT COALESCE(MAX(sort_order), -1) FROM topics WHERE subject_id = ? AND parent_id IS ?',
      [input.subject_id, parent],
    ) ?? -1) + 1;
  return run(
    `INSERT INTO topics(subject_id, parent_id, name, description, objectives, keywords, generator, sort_order, created_at)
     VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.subject_id, parent, name, input.description ?? '',
      JSON.stringify(input.objectives ?? []), JSON.stringify(input.keywords ?? []),
      input.generator ?? null, order, nowIso(),
    ],
  ).lastId;
}

export function updateTopic(id: number, patch: Partial<Pick<Topic, 'name' | 'description' | 'objectives' | 'keywords' | 'generator' | 'parent_id'>>) {
  const cur = getTopic(id);
  if (!cur) throw new Error('Topic not found');
  const next = { ...cur, ...patch };
  if (!next.name.trim()) throw new Error('Topic name is required');
  run(
    'UPDATE topics SET name=?, description=?, objectives=?, keywords=?, generator=?, parent_id=? WHERE id=?',
    [next.name.trim(), next.description, JSON.stringify(next.objectives), JSON.stringify(next.keywords), next.generator, next.parent_id, id],
  );
}

export function deleteTopic(id: number) {
  run('DELETE FROM topics WHERE id = ?', [id]);
}

export function moveTopic(id: number, dir: -1 | 1) {
  const t = getTopic(id);
  if (!t) return;
  const siblings = all<{ id: number }>(
    'SELECT id FROM topics WHERE subject_id = ? AND parent_id IS ? ORDER BY sort_order, id',
    [t.subject_id, t.parent_id],
  );
  const i = siblings.findIndex((s) => s.id === id);
  const j = i + dir;
  if (j < 0 || j >= siblings.length) return;
  tx(() => {
    siblings.forEach((s, k) => run('UPDATE topics SET sort_order=? WHERE id=?', [k, s.id]));
    run('UPDATE topics SET sort_order=? WHERE id=?', [j, siblings[i].id]);
    run('UPDATE topics SET sort_order=? WHERE id=?', [i, siblings[j].id]);
  });
}

/** how many questions and flashcards stand directly in each topic */
export function topicCounts(subjectId: number): Map<number, { questions: number; cards: number }> {
  const out = new Map<number, { questions: number; cards: number }>();
  const add = (sql: string, key: 'questions' | 'cards') => all<{ id: number; n: number }>(sql, [subjectId]).forEach((r) => { const c = out.get(r.id) ?? { questions: 0, cards: 0 }; c[key] = r.n; out.set(r.id, c); });
  add('SELECT topic_id AS id, COUNT(*) AS n FROM questions WHERE subject_id = ? AND hidden = 0 AND topic_id IS NOT NULL GROUP BY topic_id', 'questions');
  add('SELECT topic_id AS id, COUNT(*) AS n FROM cards WHERE subject_id = ? AND hidden = 0 AND topic_id IS NOT NULL GROUP BY topic_id', 'cards');
  return out;
}

/** Topic plus its subtopics' ids (used for "practice this topic"). */
export function topicFamilyIds(topicId: number): number[] {
  return [topicId, ...all<{ id: number }>('SELECT id FROM topics WHERE parent_id = ?', [topicId]).map((r) => r.id)];
}
