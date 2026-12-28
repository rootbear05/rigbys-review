import { all, run, scalar, tx } from '../db';
import type { Difficulty, Topic } from '@/types';
import { addDays, localDate, nowIso } from '@/utils';

// ---------- practice sessions & attempts ----------
export function startPracticeSession(s: { subject_id: number | null; topic_id: number | null; mode: string; difficulty: string }) {
  return run(
    'INSERT INTO practice_sessions(subject_id, topic_id, mode, difficulty, started_at) VALUES((SELECT id FROM subjects WHERE id = ?), (SELECT id FROM topics WHERE id = ?), ?, ?, ?)',
    [s.subject_id, s.topic_id, s.mode, s.difficulty, nowIso()],
  ).lastId;
}

export function finishPracticeSession(id: number, r: { total: number; correct: number; score: number; duration_ms: number; xp: number; coins: number }) {
  run(
    `UPDATE practice_sessions SET ended_at=?, total=?, correct=?, score=?, accuracy=?, duration_ms=?, xp=?, coins=? WHERE id=?`,
    [nowIso(), r.total, r.correct, r.score, r.total ? r.score / r.total : 0, r.duration_ms, r.xp, r.coins, id],
  );
}

export interface AttemptInput {
  session_id: number | null;
  question_id: number | null;
  subject_id: number | null;
  topic_id: number | null;
  question_type: string;
  difficulty: Difficulty;
  correct: boolean;
  score: number;
  response_ms: number;
  hints_used: number;
  revealed: boolean;
  submitted: string;
  mode: 'practice' | 'solve' | 'teach-check' | 'competitive';
}

/** (A file can be read again while its questions are on the screen: then a question may have another topic by now, or be gone. The answer counts all the same.) */
export function recordAttempt(a: AttemptInput): number {
  const independent = a.hints_used === 0 && !a.revealed;
  const asked = a.question_id && a.question_id > 0 ? all<{ id: number; topic_id: number | null }>('SELECT id, topic_id FROM questions WHERE id = ?', [a.question_id])[0] : undefined;
  const topicId = asked ? asked.topic_id : a.topic_id && isTopic(a.topic_id) ? a.topic_id : null;
  const id = run(
    `INSERT INTO attempts(session_id, question_id, subject_id, topic_id, question_type, difficulty, correct, score,
      response_ms, hints_used, independent, revealed, submitted, mode, created_at)
     VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      a.session_id, asked?.id ?? null, a.subject_id, topicId,
      a.question_type, a.difficulty, a.correct ? 1 : 0, a.score, Math.round(a.response_ms), a.hints_used,
      independent ? 1 : 0, a.revealed ? 1 : 0, a.submitted.slice(0, 2000), a.mode, nowIso(),
    ],
  ).lastId;
  if (asked) scheduleReview(asked.id, a.correct && !a.revealed);
  if (topicId) updateMastery(topicId);
  return id;
}
const isTopic = (id: number) => !!scalar<number>('SELECT 1 FROM topics WHERE id = ?', [id]);

/** "My answer was right": the student overrules the checker for an answer written in other words. */
export function acceptAttempt(id: number) {
  const a = all<{ question_id: number | null; topic_id: number | null; correct: number }>('SELECT question_id, topic_id, correct FROM attempts WHERE id = ?', [id])[0];
  if (!a || a.correct) return;
  tx(() => {
    run('UPDATE attempts SET correct = 1, score = 1 WHERE id = ?', [id]);
    // as if it had been right the first time: known, back in a few days
    if (a.question_id) run('UPDATE reviews SET box = 2, due = ? WHERE question_id = ?', [nextDue(2), a.question_id]);
    if (a.topic_id) updateMastery(a.topic_id);
  });
}

/** days until something that was remembered comes back, one step further every time */
export const REVIEW_STEPS = [1, 3, 7, 16, 35, 70];
export const nextDue = (box: number) => addDays(localDate(), REVIEW_STEPS[Math.min(box, REVIEW_STEPS.length - 1)]);

/** A missed question returns the next day; one that was right moves one step further. */
function scheduleReview(questionId: number, right: boolean) {
  const cur = all<{ box: number; due: string }>('SELECT box, due FROM reviews WHERE question_id = ?', [questionId])[0];
  // right on the first try: the student knows it, nothing to repeat soon
  const box = !right ? 0 : cur ? (cur.due <= localDate() || cur.box === 0 ? cur.box + 1 : cur.box) : 2;
  run(
    `INSERT INTO reviews(question_id, box, due, last_at) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM questions WHERE id = ?)
     ON CONFLICT(question_id) DO UPDATE SET box = excluded.box, due = excluded.due, last_at = excluded.last_at`,
    [questionId, box, right && cur && cur.due > localDate() && cur.box > 0 ? cur.due : nextDue(box), nowIso(), questionId],
  );
}

/** how many questions wait to be repeated, per topic */
export function dueReviews(subjectId?: number | null): { topic_id: number | null; subject_id: number; n: number }[] {
  return all(
    `SELECT q.topic_id, q.subject_id, COUNT(*) AS n FROM reviews r JOIN questions q ON q.id = r.question_id
     WHERE q.hidden = 0 AND r.due <= ? ${subjectId ? 'AND q.subject_id = ?' : ''} GROUP BY q.subject_id, q.topic_id`,
    subjectId ? [localDate(), subjectId] : [localDate()],
  );
}

const DIFF_WEIGHT: Record<Difficulty, number> = { easy: 0.8, medium: 1, hard: 1.25 };
const RECENT = 20;       // answers that count towards a topic's mastery
const FULL_EVIDENCE = 8; // answers needed before mastery can reach its full value
const LESSON_CREDIT = 0.15, LESSON_CAP = 0.3;

/** Mastery of one topic (0..1) from its recent answers: weighted accuracy (hints or a reveal count for 60%,
 *  harder questions weigh a little more), scaled by how much evidence there is, so 8 good answers already
 *  show real progress. Finished lessons give a starting credit of up to 30%. */
export function computeMastery(topicId: number): number {
  const rows = all<{ score: number; independent: number; difficulty: Difficulty }>(
    'SELECT score, independent, difficulty FROM attempts WHERE topic_id = ? ORDER BY id DESC LIMIT ?', [topicId, RECENT]);
  let practice = 0;
  if (rows.length) {
    let sum = 0, weight = 0;
    for (const r of rows) {
      const w = DIFF_WEIGHT[r.difficulty] ?? 1;
      sum += w * Math.max(0, Math.min(1, r.score)) * (r.independent ? 1 : 0.6);
      weight += w;
    }
    practice = (sum / weight) * Math.min(1, rows.length / FULL_EVIDENCE);
  }
  const lessons = scalar<number>('SELECT lessons_completed FROM topic_progress WHERE topic_id = ?', [topicId]) ?? 0;
  return Math.max(practice, Math.min(LESSON_CAP, lessons * LESSON_CREDIT));
}

/** Recomputes and stores a topic's mastery (call after an answer or a finished lesson). */
export function updateMastery(topicId: number) {
  if (!isTopic(topicId)) return;
  const mastery = computeMastery(topicId);
  const status = mastery >= 0.8 ? 'completed' : 'in_progress';
  run(
    `INSERT INTO topic_progress(topic_id, mastery, status, last_studied) VALUES(?, ?, ?, ?)
     ON CONFLICT(topic_id) DO UPDATE SET mastery=excluded.mastery,
       status=CASE WHEN topic_progress.status='completed' THEN 'completed' ELSE excluded.status END,
       last_studied=excluded.last_studied`,
    [topicId, mastery, status, nowIso()],
  );
}

/** Brings every stored mastery up to date with the current formula (run once at start-up). */
export function recomputeAllMastery() {
  const ids = all<{ id: number }>('SELECT DISTINCT a.topic_id AS id FROM attempts a JOIN topics t ON t.id = a.topic_id UNION SELECT topic_id FROM topic_progress');
  if (!ids.length) return;
  tx(() => {
    for (const { id } of ids) {
      const m = computeMastery(id);
      run(`UPDATE topic_progress SET mastery = ?, status = CASE WHEN status = 'completed' OR ? >= 0.8 THEN 'completed' ELSE status END WHERE topic_id = ?`, [m, m, id]);
      run(`INSERT OR IGNORE INTO topic_progress(topic_id, mastery, status, last_studied)
           SELECT ?, ?, 'in_progress', MAX(created_at) FROM attempts WHERE topic_id = ?`, [id, m, id]);
    }
  });
}

/** Progress of each top-level topic: its subtopics averaged (untouched ones count as 0), with the topic's
 *  own questions as one more part when it has been practised directly or has no subtopics. */
export function topicRollup(topics: Topic[], prog: Map<number, TopicProgressRow> = topicProgressMap()): Map<number, number> {
  const out = new Map<number, number>();
  for (const t of topics) {
    if (t.parent_id !== null) continue;
    const subs = topics.filter((c) => c.parent_id === t.id).map((c) => prog.get(c.id)?.mastery ?? 0);
    const own = prog.get(t.id)?.mastery ?? 0;
    const parts = subs.length ? (own > 0 ? [...subs, own] : subs) : [own];
    out.set(t.id, parts.reduce((a, b) => a + b, 0) / parts.length);
  }
  return out;
}

/** A subject's progress: the average of its top-level topics' progress. */
export function subjectMastery(subjectId: number, topics: Topic[], rollup = topicRollup(topics)): number {
  const tops = topics.filter((t) => t.subject_id === subjectId && t.parent_id === null).map((t) => rollup.get(t.id) ?? 0);
  return tops.length ? tops.reduce((a, b) => a + b, 0) / tops.length : 0;
}

export function markLessonCompleted(topicId: number) {
  if (!isTopic(topicId)) return;
  run(
    `INSERT INTO topic_progress(topic_id, mastery, lessons_completed, status, last_studied) VALUES(?, 0, 1, 'in_progress', ?)
     ON CONFLICT(topic_id) DO UPDATE SET lessons_completed = lessons_completed + 1,
       status = CASE WHEN status = 'not_started' THEN 'in_progress' ELSE status END, last_studied = excluded.last_studied`,
    [topicId, nowIso()],
  );
  updateMastery(topicId);
}

export function setTopicStatus(topicId: number, status: 'not_started' | 'in_progress' | 'completed') {
  if (!isTopic(topicId)) return;
  run(
    `INSERT INTO topic_progress(topic_id, status, last_studied) VALUES(?, ?, ?)
     ON CONFLICT(topic_id) DO UPDATE SET status = excluded.status`,
    [topicId, status, nowIso()],
  );
}

export interface TopicProgressRow { topic_id: number; mastery: number; lessons_completed: number; status: string; last_studied: string | null }

export function topicProgressMap(): Map<number, TopicProgressRow> {
  return new Map(all<TopicProgressRow>('SELECT * FROM topic_progress').map((r) => [r.topic_id, r]));
}

export function recentAccuracy(topicIds: number[], limit = 20): { n: number; acc: number } {
  if (!topicIds.length) return { n: 0, acc: 0 };
  const rows = all<{ score: number }>(
    `SELECT score FROM attempts WHERE topic_id IN (${topicIds.map(() => '?').join(',')}) ORDER BY id DESC LIMIT ?`,
    [...topicIds, limit],
  );
  return { n: rows.length, acc: rows.length ? rows.reduce((s, r) => s + r.score, 0) / rows.length : 0 };
}

export interface AnswerStats {
  n: number;
  /** average score, 0..1 */
  acc: number;
  /** right without a hint and without looking */
  alone: number; hints: number;
  byDay: { date: string; n: number; acc: number }[]; bySubject: Map<number, number>;
}
/** The answers of the last days. They are stored with UTC times, but a day here is a day on the student's own calendar. */
export function answerStats(days: number): AnswerStats {
  const since = new Date(`${addDays(localDate(), -(days - 1))}T00:00:00`).toISOString();
  const rows = all<{ created_at: string; score: number; correct: number; independent: number; hints_used: number; subject_id: number | null }>(
    'SELECT created_at, score, correct, independent, hints_used, subject_id FROM attempts WHERE created_at >= ? ORDER BY created_at', [since]);
  const day = new Map<string, { n: number; sum: number }>(), subj = new Map<number, { n: number; sum: number }>();
  const add = <K,>(m: Map<K, { n: number; sum: number }>, k: K, score: number) => { const c = m.get(k) ?? { n: 0, sum: 0 }; c.n++; c.sum += score; m.set(k, c); };
  let sum = 0, alone = 0, hints = 0;
  for (const r of rows) {
    sum += r.score; hints += r.hints_used;
    if (r.correct && r.independent) alone++;
    add(day, localDate(new Date(r.created_at)), r.score);
    if (r.subject_id) add(subj, r.subject_id, r.score);
  }
  return {
    n: rows.length, acc: rows.length ? sum / rows.length : 0, alone, hints,
    byDay: [...day].map(([date, c]) => ({ date, n: c.n, acc: c.sum / c.n })), bySubject: new Map([...subj].map(([id, c]) => [id, c.sum / c.n])),
  };
}

/** topics whose last answers were right less than 70% of the time, the weakest first */
export function weakTopics(limit = 6): { topic_id: number; acc: number; n: number }[] {
  return all(
    `SELECT topic_id, AVG(score) AS acc, COUNT(*) AS n FROM (SELECT topic_id, score, ROW_NUMBER() OVER (PARTITION BY topic_id ORDER BY id DESC) AS k FROM attempts WHERE topic_id IS NOT NULL)
     WHERE k <= ${RECENT} GROUP BY topic_id HAVING n >= 3 AND acc < 0.7 ORDER BY acc LIMIT ?`, [limit]);
}

// ---------- study sessions ----------
export function insertStudySession(s: {
  kind: string; subject_id: number | null; topic_id: number | null; label: string;
  started_at: string; ended_at: string; active_seconds: number; idle_seconds: number; goal_seconds: number;
}) {
  return run(
    `INSERT INTO study_sessions(kind, subject_id, topic_id, label, started_at, ended_at, active_seconds, idle_seconds, goal_seconds, local_date)
     VALUES(?, (SELECT id FROM subjects WHERE id = ?), (SELECT id FROM topics WHERE id = ?), ?, ?, ?, ?, ?, ?, ?)`,
    [s.kind, s.subject_id, s.topic_id, s.label, s.started_at, s.ended_at, Math.round(s.active_seconds),
      Math.round(s.idle_seconds), s.goal_seconds, localDate(new Date(s.started_at))],
  ).lastId;
}

export function updateStudySession(id: number, s: { ended_at: string; active_seconds: number; idle_seconds: number }) {
  run('UPDATE study_sessions SET ended_at=?, active_seconds=?, idle_seconds=? WHERE id=?', [
    s.ended_at, Math.round(s.active_seconds), Math.round(s.idle_seconds), id,
  ]);
}

export function deleteStudySession(id: number) {
  run('DELETE FROM study_sessions WHERE id=?', [id]);
}

export function studySecondsOn(date: string): number {
  return scalar<number>('SELECT COALESCE(SUM(active_seconds),0) FROM study_sessions WHERE local_date = ?', [date]) ?? 0;
}

export function studySecondsBetween(from: string, to: string): number {
  return scalar<number>(
    'SELECT COALESCE(SUM(active_seconds),0) FROM study_sessions WHERE local_date >= ? AND local_date <= ?', [from, to],
  ) ?? 0;
}

/** the days of a month (or any span) with at least `minSeconds` studied, as YYYY-MM-DD */
export function studyDays(from: string, to: string, minSeconds = 300): Set<string> {
  return new Set(all<{ local_date: string }>(
    'SELECT local_date FROM study_sessions WHERE local_date >= ? AND local_date <= ? GROUP BY local_date HAVING SUM(active_seconds) >= ?', [from, to, minSeconds],
  ).map((r) => r.local_date));
}

export function dailyStudySeries(days: number): { date: string; seconds: number }[] {
  const today = localDate();
  const from = addDays(today, -(days - 1));
  const rows = all<{ local_date: string; s: number }>(
    'SELECT local_date, SUM(active_seconds) AS s FROM study_sessions WHERE local_date >= ? GROUP BY local_date',
    [from],
  );
  const m = new Map(rows.map((r) => [r.local_date, r.s]));
  return Array.from({ length: days }, (_, i) => {
    const d = addDays(from, i);
    return { date: d, seconds: m.get(d) ?? 0 };
  });
}

/** Consecutive days (ending today or yesterday) with at least `minSeconds` studied. */
export function studyStreak(minSeconds = 300): { current: number; best: number } {
  const rows = all<{ local_date: string }>(
    'SELECT local_date FROM study_sessions GROUP BY local_date HAVING SUM(active_seconds) >= ? ORDER BY local_date',
    [minSeconds],
  ).map((r) => r.local_date);
  if (!rows.length) return { current: 0, best: 0 };
  let best = 1, run_ = 1;
  for (let i = 1; i < rows.length; i++) {
    if (addDays(rows[i - 1], 1) === rows[i]) { run_++; best = Math.max(best, run_); } else run_ = 1;
  }
  const set = new Set(rows);
  const today = localDate();
  let cur = 0;
  let d = set.has(today) ? today : addDays(today, -1);
  while (set.has(d)) { cur++; d = addDays(d, -1); }
  return { current: cur, best: Math.max(best, cur) };
}

export function recentStudySessions(limit = 30) {
  return all<{ id: number; kind: string; subject_id: number | null; topic_id: number | null; label: string; local_date: string; active_seconds: number; idle_seconds: number }>('SELECT * FROM study_sessions ORDER BY id DESC LIMIT ?', [limit]);
}
