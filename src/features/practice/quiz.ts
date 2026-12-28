// The quiz that is going on. It lives outside the screen, so closing Practice (or jumping to a lesson) does not lose it.
import type { EvalResult, Question } from '@/types';
import { getSubject, getTopic } from '@/database/repos/subjects';
import { acceptAttempt, finishPracticeSession, recordAttempt, startPracticeSession } from '@/database/repos/progress';
import { flagQuestion } from '@/database/repos/questions';
import { getSetting, setSetting } from '@/database/repos/settings';
import { scalar } from '@/database/db';
import { checkAchievements, grant } from '@/services/rewards';
import { emit } from '@/services/events';
import { toast } from '@/components/ui';
import { XP_RULES } from '@/config/rewards';
import { ensureStudyTracking } from '@/stores/timerStore';
import { localDate } from '@/utils';
import type { QuestionType } from '@/types';
import type { AnswerMeta } from './QuestionView';
import { useQuiz, type Quiz } from './quizState';
import { buildPool, closeSession, rewardAnswer, sessionFactor, sessionSource, topicLabel, type DiffChoice, type Only } from './engine';

export { useQuiz, isPaused, type Quiz, type Answered } from './quizState';
export interface QuizSetup { types: QuestionType[]; difficulty: DiffChoice; count: number }
export const SETUP: QuizSetup = { types: [], difficulty: 'adaptive', count: 10 };
export const loadSetup = (): QuizSetup => ({ ...SETUP, ...getSetting<Partial<QuizSetup>>('practice.setup', {}) });
export const saveSetup = (s: QuizSetup) => setSetting('practice.setup', s);

export const ONLY_NAMES: Record<Only, string> = { missed: 'Questions you missed', due: 'Review for today', starred: 'Starred questions' };

export const isAnswered = (q: Quiz) => q.answers.length > q.at;
export const spent = (q: Quiz) => q.ms + (q.since ? Date.now() - q.since : 0);
export const quizTitle = (subjectId: number | null, topicId: number | null) => (topicId ? topicLabel(topicId) : subjectId ? getSubject(subjectId)?.name ?? '' : 'All subjects');

/** Starts a quiz; false when there is nothing to ask. */
export function startQuiz(o: { subjectId: number | null; topicId: number | null; setup: QuizSetup; only?: Only; questions?: Question[]; title?: string }): boolean {
  const { subjectId, topicId, setup, only } = o;
  const questions = o.questions ?? buildPool({ subjectId, topicId, types: only ? [] : setup.types, difficulty: setup.difficulty, count: setup.count, only });
  if (!questions.length) return false;
  const old = useQuiz.getState().run;
  if (old) close(old);
  const source = sessionSource('practice', subjectId, topicId);
  const factor = sessionFactor(source);
  if (factor < 1) toast('Fewer rewards for now', `You practiced this a lot today, so rewards are at ${Math.round(factor * 100)}%. Another topic pays in full!`);
  const title = o.title ?? (only ? ONLY_NAMES[only] : quizTitle(subjectId, topicId));
  useQuiz.setState({
    done: null,
    run: { session: null, subjectId, topicId, title, only, difficulty: setup.difficulty, source, factor, questions, at: 0, answers: [], ms: 0, since: Date.now(), xp: 0, coins: 0, streak: 0, wrong: 0 },
  });
  // questions from several subjects: the study time goes to the first one
  const first = questions[0];
  ensureStudyTracking(subjectId ?? first.subject_id, topicId ?? (subjectId ? null : first.topic_id));
  emit('companion', { event: 'practice_start', context: { topic: title } });
  return true;
}

const set = (q: Quiz) => useQuiz.setState({ run: q });

export function answerQuiz(r: EvalResult, meta: AnswerMeta) {
  const cur = useQuiz.getState().run;
  if (!cur || isAnswered(cur)) return;
  const q = cur.questions[cur.at];
  const alone = meta.hintsUsed === 0 && !meta.revealed;
  const session = cur.session ?? startPracticeSession({ subject_id: cur.subjectId, topic_id: cur.topicId, mode: 'practice', difficulty: cur.only ?? cur.difficulty });
  const attempt = recordAttempt({
    session_id: session, question_id: q.id, subject_id: q.subject_id, topic_id: q.topic_id, question_type: q.type, difficulty: q.difficulty,
    correct: r.correct, score: r.score, response_ms: meta.ms, hints_used: meta.hintsUsed, revealed: meta.revealed, submitted: JSON.stringify(meta.response), mode: 'practice',
  });
  const paid = rewardAnswer(q, r.correct, alone, cur.factor);
  const streak = r.correct ? cur.streak + 1 : 0, wrong = r.correct ? 0 : cur.wrong + 1;
  if (!meta.revealed) {
    if (r.correct) emit('companion', { event: streak >= 3 && streak % 3 === 0 ? 'answer_streak' : 'correct', context: { n: streak } });
    else emit('companion', { event: wrong >= 3 ? 'struggling' : 'incorrect' });
  }
  set({ ...cur, session, answers: [...cur.answers, { q, r, meta, attempt }], xp: cur.xp + paid.xp, coins: cur.coins + paid.coins, streak, wrong });
}

/** "My answer was right": it counts for progress, without a reward */
export function acceptAnswer() {
  const cur = useQuiz.getState().run;
  const last = cur?.answers[cur.at];
  if (!cur || !last || last.r.correct) return;
  acceptAttempt(last.attempt);
  set({ ...cur, wrong: 0, streak: cur.streak + 1, answers: [...cur.answers.slice(0, -1), { ...last, accepted: true, r: { ...last.r, correct: true, score: 1 } }] });
}

export function nextQuestion() {
  const cur = useQuiz.getState().run;
  if (!cur) return;
  if (cur.at + 1 < cur.questions.length) set({ ...cur, at: cur.at + 1 }); else endQuiz();
}
/** the question comes back at the end */
export function skipQuestion() {
  const cur = useQuiz.getState().run;
  if (!cur || isAnswered(cur) || cur.at + 1 >= cur.questions.length) return;
  const q = cur.questions[cur.at];
  set({ ...cur, questions: [...cur.questions.slice(0, cur.at), ...cur.questions.slice(cur.at + 1), q] });
}
/** takes a question out of the quiz (it was edited or removed from the bank) */
export function changeQuestion(id: number, next: Question | null) {
  const cur = useQuiz.getState().run;
  if (!cur) return;
  const questions = next ? cur.questions.map((q) => (q.id === id ? next : q)) : cur.questions.filter((q, i) => i < cur.at || q.id !== id || (i === cur.at && isAnswered(cur)));
  if (questions.length <= cur.at) { useQuiz.setState({ run: { ...cur, questions } }); endQuiz(); return; }
  set({ ...cur, questions });
}
export function starQuestion(q: Question, on: boolean) {
  flagQuestion(q.id, on);
  const mark = (x: Quiz | null): Quiz | null => (x ? { ...x, questions: x.questions.map((y) => (y.id === q.id ? { ...y, flagged: on ? 1 : 0 } : y)), answers: x.answers.map((a) => (a.q.id === q.id ? { ...a, q: { ...a.q, flagged: on ? 1 : 0 } } : a)) } : null);
  useQuiz.setState((s) => ({ run: mark(s.run), done: mark(s.done) }));
}

/** the clock stands still while the quiz is not on the screen */
export function pauseQuiz() { const q = useQuiz.getState().run; if (q?.since) set({ ...q, ms: spent(q), since: null }); }
export function resumeQuiz() {
  const q = useQuiz.getState().run;
  if (!q) return;
  // the answer was given before the break, and its explanation is gone from the screen
  if (!q.since && isAnswered(q)) { if (q.at + 1 >= q.questions.length) { endQuiz(); return; } set({ ...q, at: q.at + 1, since: Date.now() }); return; }
  if (!q.since) set({ ...q, since: Date.now() });
}

export function totals(q: Quiz) {
  const total = q.answers.length;
  const score = q.answers.reduce((s, a) => s + a.r.score, 0);
  return { total, score, correct: q.answers.filter((a) => a.r.correct).length, alone: q.answers.filter((a) => a.r.correct && !a.accepted && !a.meta.hintsUsed && !a.meta.revealed).length, share: total ? score / total : 0 };
}

/** writes the result down */
function close(q: Quiz): Quiz {
  const t = totals(q);
  if (!t.total || !q.session) return q;
  let { xp, coins } = q;
  if (t.total >= 5 && t.correct === t.total) {
    // the bonus for a perfect quiz pays once per topic and day
    const src = `perfect:${q.topicId ?? (q.subjectId ? `s${q.subjectId}` : 'all')}`;
    const paid = (scalar<number>('SELECT COUNT(*) FROM reward_log WHERE source = ? AND local_date = ? AND xp > 0', [src, localDate()]) ?? 0) > 0;
    const b = paid ? { xp: 0, coins: 0 } : grant(src, XP_RULES.perfectBonus.xp * q.factor, XP_RULES.perfectBonus.coins * q.factor, 'Perfect quiz', { applyDecay: false });
    xp += b.xp; coins += b.coins;
  }
  closeSession(q.source);
  const ms = spent(q);
  finishPracticeSession(q.session, { total: t.total, correct: t.correct, score: t.score, duration_ms: ms, xp, coins });
  try { checkAchievements(); } catch { /* the quiz is saved either way */ }
  return { ...q, xp, coins, ms, since: null };
}

export function endQuiz() {
  const cur = useQuiz.getState().run;
  if (!cur) return;
  const t = totals(cur);
  if (!t.total) { useQuiz.setState({ run: null, done: null }); return; }
  const done = close(cur);
  useQuiz.setState({ run: null, done });
  emit('companion', { event: t.share >= 0.8 ? 'practice_end_good' : t.share >= 0.5 ? 'practice_end_ok' : 'practice_end_low', context: { score: Math.round(t.share * 100) } });
}

/** the topic that went worst, to send the student back to its lesson */
export function weakest(q: Quiz): { id: number; subjectId: number; name: string } | null {
  const by = new Map<number, { n: number; s: number }>();
  for (const a of q.answers) if (a.q.topic_id) { const b = by.get(a.q.topic_id) ?? { n: 0, s: 0 }; b.n++; b.s += a.r.score; by.set(a.q.topic_id, b); }
  const worst = [...by].map(([id, b]) => ({ id, lost: b.n - b.s })).filter((x) => x.lost >= 1).sort((a, b) => b.lost - a.lost)[0];
  const t = worst && getTopic(worst.id);
  return t ? { id: t.id, subjectId: t.subject_id, name: t.name } : null;
}
