// The update from the version with the built-in course: the course goes, everything of the student stays.
import initSqlJs from 'sql.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { all, get, initDatabase, run, scalar } from '@/database/db';
import { MIGRATIONS, LATEST_VERSION } from '@/database/migrations';
import { MemoryStorage } from '@/database/storage';
import { hasOldCourse, removeOldCourse } from '@/database/oldCourse';
import { listAllTopics, listSubjects } from '@/database/repos/subjects';
import { listQuestions } from '@/database/repos/questions';

const T = '2026-11-30T08:00:00.000Z';
/** a small database the way version 2 of the app left it */
async function oldDatabase(): Promise<Uint8Array> {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  for (const m of MIGRATIONS.filter((x) => x.version <= 2)) db.exec(m.sql);
  db.exec('PRAGMA user_version = 2');
  const subject = (id: number, name: string) => db.run("INSERT INTO subjects(id, name, folder_name, created_at) VALUES (?, ?, ?, ?)", [id, name, name, T]);
  const topic = (id: number, s: number, parent: number | null, name: string, generator: string | null = null) => db.run('INSERT INTO topics(id, subject_id, parent_id, name, generator, created_at) VALUES (?, ?, ?, ?, ?, ?)', [id, s, parent, name, generator, T]);
  const question = (id: number, s: number, t: number | null, origin: string) => db.run("INSERT INTO questions(id, subject_id, topic_id, type, prompt, data, origin, created_at) VALUES (?, ?, ?, 'true_false', ?, '{\"answer\":true}', ?, ?)", [id, s, t, `question ${id}`, origin, T]);
  const lesson = (t: number, origin: string) => db.run("INSERT INTO lessons(topic_id, title, sections, origin, created_at) VALUES (?, 'L', '[]', ?, ?)", [t, origin, T]);
  const file = (id: number, s: number, path: string, more: { status?: string; twin?: number } = {}) => db.run("INSERT INTO documents(id, subject_id, path, name, ext, hash, status, duplicate_of, mtime, imported_at) VALUES (?, ?, ?, ?, 'pdf', ?, ?, ?, 5, ?)", [id, s, path, path.split('/').pop()!, `h${id}`, more.status ?? 'indexed', more.twin ?? null, T]);

  subject(1, 'Chem'); subject(2, 'MMW'); subject(3, 'UTS'); subject(4, 'Filipino');
  topic(10, 1, null, 'Nuclear Chemistry'); topic(11, 1, 10, 'Fission and Fusion', 'chem.binding'); topic(12, 1, null, 'My own chem topic');
  topic(20, 2, null, 'Module 5: Data Management'); topic(21, 2, 20, '5.1 The Data');
  topic(30, 3, null, 'The Digital Self'); topic(40, 4, null, 'Balarila');
  question(100, 1, 11, 'builtin'); question(101, 1, 12, 'user'); question(102, 2, 21, 'builtin'); question(103, 3, 30, 'builtin'); question(104, 4, 40, 'user'); question(105, 3, 30, 'user');
  lesson(10, 'builtin'); lesson(11, 'builtin'); lesson(21, 'builtin'); lesson(40, 'user'); lesson(30, 'builtin');
  file(1, 1, 'bundled/Chem/Nuclear.pdf'); file(2, 1, 'C:/School/Nuclear.pdf', { status: 'duplicate', twin: 1 }); file(3, 4, 'C:/School/Balarila.pdf');
  db.run("INSERT INTO profile(id, name, xp, coins, created_at) VALUES (1, 'Ana', 695, 120, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, xp = excluded.xp, coins = excluded.coins", [T]);
  for (const [q, s, t] of [[100, 1, 11], [102, 2, 21], [104, 4, 40]]) db.run("INSERT INTO attempts(question_id, subject_id, topic_id, question_type, difficulty, correct, score, created_at) VALUES (?, ?, ?, 'true_false', 'easy', 1, 1, ?)", [q, s, t, T]);
  db.run("INSERT INTO study_sessions(kind, subject_id, topic_id, label, started_at, active_seconds, local_date) VALUES ('auto', 2, 21, '', ?, 900, '2026-11-30'), ('stopwatch', 4, 40, 'Mine', ?, 600, '2026-11-30')", [T, T]);
  db.run("INSERT INTO achievements VALUES ('first-steps', ?)", [T]);
  db.run("INSERT INTO inventory VALUES ('hat.bow', ?)", [T]);
  db.run("INSERT INTO notes(title, body, subject_id, updated_at) VALUES ('Note', 'text', 1, ?)", [T]);
  db.run("INSERT INTO settings VALUES ('content.version', '9'), ('app', '{\"theme\":\"mint\"}')");
  const bytes = db.export();
  db.close();
  return bytes;
}

describe('taking the old course out', () => {
  let saved: { bytes: Uint8Array; from: number } | null = null;
  let report: ReturnType<typeof removeOldCourse>;
  beforeAll(async () => {
    const bytes = await oldDatabase();
    const r = await initDatabase({ storage: new MemoryStorage(), bytes, beforeUpgrade: async (b, from) => { saved = { bytes: b, from }; } });
    expect(r).toEqual({ created: false, migratedFrom: 2 });
    expect(scalar('PRAGMA user_version')).toBe(LATEST_VERSION);
    expect(hasOldCourse()).toBe(true);
    report = removeOldCourse();
  });

  it('offers the file as it was for a safety copy first', async () => {
    expect(saved!.from).toBe(2);
    const SQL = await initSqlJs();
    const old = new SQL.Database(saved!.bytes);
    expect(old.exec('SELECT COUNT(*) FROM questions')[0].values[0][0]).toBe(6);
    old.close();
  });
  it('removes the course and says how much it was', () => {
    expect(report).toMatchObject({ questions: 3, lessons: 4, subjects: 1 });
    expect(hasOldCourse()).toBe(false);
    expect(listAllTopics().map((t) => t.name).sort()).toEqual(['Balarila', 'My own chem topic', 'The Digital Self']);
    // MMW had nothing of the student in it
    expect(listSubjects().map((s) => s.name)).toEqual(['Chem', 'UTS', 'Filipino']);
    expect(report.kept.sort()).toEqual(['Chem', 'UTS']);
  });
  it('keeps everything the student made', () => {
    expect(listQuestions().map((q) => q.id)).toEqual([101, 104, 105]);
    expect(all('SELECT topic_id FROM lessons')).toEqual([{ topic_id: 40 }]);
    expect(get('SELECT name, xp, coins FROM profile')).toEqual({ name: 'Ana', xp: 695, coins: 120 });
    for (const t of ['achievements', 'inventory', 'notes']) expect(scalar(`SELECT COUNT(*) FROM ${t}`), t).toBeGreaterThanOrEqual(1);
    expect(scalar("SELECT value FROM settings WHERE key = 'app'")).toBe('{"theme":"mint"}');
    expect(scalar("SELECT COUNT(*) FROM settings WHERE key LIKE 'content.%'")).toBe(0);
  });
  it('keeps the results and the study time, without pointing to what is gone', () => {
    expect(all('SELECT subject_id, topic_id FROM attempts ORDER BY id')).toEqual([{ subject_id: 1, topic_id: null }, { subject_id: null, topic_id: null }, { subject_id: 4, topic_id: 40 }]);
    expect(all('SELECT label, active_seconds, subject_id FROM study_sessions ORDER BY id')).toEqual([{ label: 'MMW', active_seconds: 900, subject_id: null }, { label: 'Mine', active_seconds: 600, subject_id: 4 }]);
    expect(all('PRAGMA foreign_key_check')).toEqual([]);
  });
  it('the student’s own copy of an old module can become a reviewer', () => {
    expect(all('SELECT id, status, duplicate_of, mtime FROM documents ORDER BY id')).toEqual([{ id: 2, status: 'pending', duplicate_of: null, mtime: 0 }, { id: 3, status: 'indexed', duplicate_of: null, mtime: 5 }]);
  });
  it('is over after that', () => {
    expect(removeOldCourse()).toMatchObject({ questions: 0, lessons: 0, topics: 0 });
    run('DELETE FROM notes');
    expect(listSubjects().map((s) => s.name)).toContain('Chem');
  });
});
