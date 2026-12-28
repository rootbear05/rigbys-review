import { all, get, run, runQuiet, scalar } from '../db';
import type { Lesson } from '@/types';
import { nowIso, parseJson } from '@/utils';

// ---------- profile ----------
export interface Profile { id: 1; name: string; xp: number; coins: number; created_at: string }

export function getProfile(): Profile {
  let p = get<Profile>('SELECT * FROM profile WHERE id = 1');
  if (!p) {
    run('INSERT INTO profile(id, name, xp, coins, created_at) VALUES(1, ?, 0, 0, ?)', ['Student', nowIso()]);
    p = get<Profile>('SELECT * FROM profile WHERE id = 1')!;
  }
  return p;
}

export function setProfileName(name: string) {
  getProfile();
  run('UPDATE profile SET name = ? WHERE id = 1', [name.trim().slice(0, 40) || 'Student']);
}

// ---------- lessons ----------
export function listLessons(topicId: number): Lesson[] {
  return all<any>('SELECT * FROM lessons WHERE topic_id = ? ORDER BY sort_order, id', [topicId]).map((r) => ({
    ...r, sections: parseJson(r.sections, []),
  }));
}

// ---------- notes ----------
export interface Note { id: number; title: string; body: string; ink: string; subject_id: number | null; updated_at: string }
export const listNotes = () => all<Note>('SELECT * FROM notes ORDER BY updated_at DESC');
/** ink: the note's drawing (JSON strokes); leave it out to keep the current drawing */
export function saveNote(n: { id?: number; title: string; body: string; subject_id?: number | null; ink?: string }) {
  if (n.id) {
    if (n.ink !== undefined) {
      run('UPDATE notes SET title=?, body=?, subject_id=?, ink=?, updated_at=? WHERE id=?', [n.title, n.body, n.subject_id ?? null, n.ink, nowIso(), n.id]);
    } else {
      run('UPDATE notes SET title=?, body=?, subject_id=?, updated_at=? WHERE id=?', [n.title, n.body, n.subject_id ?? null, nowIso(), n.id]);
    }
    return n.id;
  }
  return run('INSERT INTO notes(title, body, subject_id, ink, updated_at) VALUES(?, ?, ?, ?, ?)', [n.title, n.body, n.subject_id ?? null, n.ink ?? '', nowIso()]).lastId;
}
export const deleteNote = (id: number) => run('DELETE FROM notes WHERE id=?', [id]);

// ---------- notifications ----------
export interface NotificationRow { id: number; title: string; body: string; kind: string; read: number; created_at: string }
export const listNotifications = (limit = 50) =>
  all<NotificationRow>('SELECT * FROM notifications ORDER BY id DESC LIMIT ?', [limit]);
export const unreadCount = () => scalar<number>('SELECT COUNT(*) FROM notifications WHERE read = 0') ?? 0;
export function addNotification(title: string, body = '', kind = 'info') {
  return run('INSERT INTO notifications(title, body, kind, created_at) VALUES(?, ?, ?, ?)', [title, body, kind, nowIso()]).lastId;
}
export const markAllRead = () => run('UPDATE notifications SET read = 1 WHERE read = 0');
export const clearNotifications = () => run('DELETE FROM notifications');
export const deleteNotification = (id: number) => run('DELETE FROM notifications WHERE id = ?', [id]);
export const setNotificationRead = (id: number, read: boolean) => run('UPDATE notifications SET read = ? WHERE id = ?', [read ? 1 : 0, id]);

// ---------- minigames ----------
export function addMinigameRecord(game: string, metric: string, value: number, meta: object = {}) {
  run('INSERT INTO minigame_records(game, metric, value, meta, created_at) VALUES(?, ?, ?, ?, ?)', [
    game, metric, value, JSON.stringify(meta), nowIso(),
  ]);
}
export function bestRecord(game: string, metric: string, lowerIsBetter = true): number | null {
  const v = scalar<number | null>(
    `SELECT ${lowerIsBetter ? 'MIN' : 'MAX'}(value) FROM minigame_records WHERE game = ? AND metric = ?`, [game, metric],
  );
  return v ?? null;
}
/** the fewest moves in Flashcard Memory for each number of pairs; a bigger board always takes more */
export function memoryBests(): Map<number, number> {
  const out = new Map<number, number>();
  for (const r of all<{ value: number; meta: string }>("SELECT value, meta FROM minigame_records WHERE game = 'memory' AND metric = 'moves'")) {
    const pairs = Number(parseJson<{ pairs?: number }>(r.meta, {}).pairs) || 0;
    if (pairs) out.set(pairs, Math.min(out.get(pairs) ?? Infinity, r.value));
  }
  return out;
}
export const minigameHistory = (game: string, limit = 10) =>
  all<any>('SELECT * FROM minigame_records WHERE game = ? ORDER BY id DESC LIMIT ?', [game, limit]);

// ---------- companion log ----------
export function logCompanion(expression: string, text: string, context = '') {
  runQuiet('INSERT INTO companion_log(expression, text, context, created_at) VALUES(?, ?, ?, ?)', [expression, text, context, nowIso()]);
  // keep the history bounded
  runQuiet('DELETE FROM companion_log WHERE id <= (SELECT MAX(id) FROM companion_log) - 300');
}
export const companionHistory = (limit = 100) =>
  all<{ id: number; expression: string; text: string; context: string; created_at: string }>(
    'SELECT * FROM companion_log ORDER BY id DESC LIMIT ?', [limit],
  );
