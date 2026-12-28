// Flashcards: made from the terms, dates and formulas of a file, or written by the student. A card that is remembered
// comes back later and later; one that is forgotten starts again.
import { all, get, run, scalar, tx } from '../db';
import type { CardRow } from '@/types';
import { localDate, nowIso } from '@/utils';
import { nextDue } from './progress';

export interface CardFilter {
  subjectId?: number | null; topicIds?: number[]; due?: boolean; fresh?: boolean;
  /** only the ones the student removed */
  hidden?: boolean;
  text?: string;
}

function where(f: CardFilter): { sql: string; params: (string | number)[] } {
  const w = [f.hidden ? 'hidden = 1' : 'hidden = 0'];
  const params: (string | number)[] = [];
  if (f.text?.trim()) { const like = `%${f.text.trim().replace(/[\\%_]/g, '\\$&')}%`; w.push("(front LIKE ? ESCAPE '\\' OR back LIKE ? ESCAPE '\\')"); params.push(like, like); }
  if (f.subjectId) { w.push('subject_id = ?'); params.push(f.subjectId); }
  if (f.topicIds?.length) { w.push(`topic_id IN (${f.topicIds.map(() => '?').join(',')})`); params.push(...f.topicIds); }
  if (f.due) { w.push('due IS NOT NULL AND due <= ?'); params.push(localDate()); }
  if (f.fresh) w.push('due IS NULL');
  return { sql: w.join(' AND '), params };
}
export function listCards(f: CardFilter = {}, limit?: number): CardRow[] {
  const { sql, params } = where(f);
  return all<CardRow>(`SELECT * FROM cards WHERE ${sql} ORDER BY id${limit ? ' LIMIT ?' : ''}`, limit ? [...params, limit] : params);
}
export function countCards(f: CardFilter = {}): number {
  const { sql, params } = where(f);
  return scalar<number>(`SELECT COUNT(*) FROM cards WHERE ${sql}`, params) ?? 0;
}
export const getCard = (id: number) => get<CardRow>('SELECT * FROM cards WHERE id = ?', [id]);

export function addCard(c: { subject_id: number; topic_id: number | null; front: string; back: string }): number {
  if (!c.front.trim() || !c.back.trim()) throw new Error('A card needs both sides.');
  return run('INSERT INTO cards(subject_id, topic_id, kind, front, back, created_at) VALUES(?, ?, ?, ?, ?, ?)', [c.subject_id, c.topic_id, 'card', c.front.trim(), c.back.trim(), nowIso()]).lastId;
}
export function editCard(id: number, front: string, back: string) {
  if (!front.trim() || !back.trim()) throw new Error('A card needs both sides.');
  run('UPDATE cards SET front = ?, back = ?, edited = 1 WHERE id = ?', [front.trim(), back.trim(), id]);
}
/** a card made from a file is only hidden, so reading the file again does not bring it back */
export function removeCard(id: number) {
  const c = getCard(id);
  if (!c) return;
  if (c.gen_key) run('UPDATE cards SET hidden = 1 WHERE id = ?', [id]); else run('DELETE FROM cards WHERE id = ?', [id]);
}

export function restoreCard(id: number) { run('UPDATE cards SET hidden = 0 WHERE id = ?', [id]); }

/** remembered → one step further; forgotten → again from the start (tomorrow) */
export function gradeCard(id: number, knew: boolean): CardRow | undefined {
  const c = getCard(id);
  if (!c) return undefined;
  const early = c.due !== null && c.due > localDate();
  const box = knew ? (early ? c.box : c.box + 1) : 0;
  run('UPDATE cards SET box = ?, due = ?, seen = seen + 1, lapses = lapses + ?, last_seen = ? WHERE id = ?', [box, knew && early ? c.due : nextDue(knew ? Math.max(0, box - 1) : 0), knew ? 0 : c.seen ? 1 : 0, nowIso(), id]);
  return getCard(id);
}
export const resetCards = (f: CardFilter) => { const { sql, params } = where(f); tx(() => run(`UPDATE cards SET box = 0, due = NULL, seen = 0, lapses = 0, last_seen = NULL WHERE ${sql}`, params)); };
