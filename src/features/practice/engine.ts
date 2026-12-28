// Practice engine: chooses the questions of a quiz (from the files, the student's own, and problems with new numbers),
// adapts the difficulty, and pays rewards that shrink after many sessions on the same topic in one day.
import type { Difficulty, Question, QuestionType, Topic } from '@/types';
import { questionKeys, questionsById, type QuestionKey } from '@/database/repos/questions';
import { getTopic, listAllTopics, listTopics, topicFamilyIds } from '@/database/repos/subjects';
import { recentAccuracy } from '@/database/repos/progress';
import { asMultipleChoice } from '@/features/solvers/generators';
import { problemMakers, type ProblemMaker } from '@/features/solvers/problems';
import { XP_RULES } from '@/config/rewards';
import { grant, repeatFactor, everPaid } from '@/services/rewards';
import { localDate, shuffle } from '@/utils';

export type DiffChoice = Difficulty | 'adaptive' | 'mixed';
/** a quiz made only of questions that were missed, have to be repeated today, or have a star */
export type Only = 'missed' | 'due' | 'starred';

export interface PoolOptions {
  /** null: every subject */
  subjectId: number | null;
  /** with its subtopics */
  topicId?: number | null;
  /** empty: all */
  types?: QuestionType[];
  difficulty: DiffChoice;
  count: number;
  only?: Only;
  includeGenerated?: boolean;
  /** problems as multiple choice (games) */
  quizFriendly?: boolean;
}

export function adaptiveDifficulty(topicIds: number[]): Difficulty {
  const { n, acc } = recentAccuracy(topicIds, 15);
  if (n < 4) return 'easy';
  if (acc >= 0.8) return 'hard';
  if (acc >= 0.55) return 'medium';
  return 'easy';
}

export function topicsOf(o: Pick<PoolOptions, 'subjectId' | 'topicId'>): Topic[] {
  const list = o.subjectId ? listTopics(o.subjectId) : listAllTopics();
  if (!o.topicId) return list;
  const ids = new Set(topicFamilyIds(o.topicId));
  return list.filter((t) => ids.has(t.id));
}
export const onlyFilter = (only?: Only) => (only === 'missed' ? { missed: true } : only === 'due' ? { dueBy: localDate() } : only === 'starred' ? { flagged: true } : {});

/** Ranks the questions, then takes turns between the topics so a quiz about a whole subject covers it. One fact is asked once. */
function choose(keys: QuestionKey[], target: Difficulty | null, count: number): number[] {
  const scored = keys.map((k) => ({ k, s: Math.random() + (k.last === null ? 1.5 : k.last ? 0 : 2.5) + (target && k.difficulty === target ? 1.2 : 0) })).sort((a, b) => b.s - a.s);
  const byTopic = new Map<number | null, QuestionKey[]>();
  for (const { k } of scored) { const l = byTopic.get(k.topic_id); if (l) l.push(k); else byTopic.set(k.topic_id, [k]); }
  const lanes = [...byTopic.values()];
  const out: number[] = [], later: number[] = [];
  const facts = new Set<string>();
  while (out.length < count && lanes.some((l) => l.length)) {
    for (const lane of lanes) {
      while (lane.length) {
        const k = lane.shift()!;
        if (k.fact && facts.has(k.fact)) { later.push(k.id); continue; }
        if (k.fact) facts.add(k.fact);
        out.push(k.id);
        break;
      }
      if (out.length >= count) break;
    }
  }
  // too few different facts: the same one in another form is better than a short quiz
  return [...out, ...later].slice(0, count);
}

/** the other subtopics of the same chapter: they help out when a subtopic has too few questions of its own */
export function neighbours(topicId: number | null | undefined): number[] {
  const parent = topicId ? getTopic(topicId)?.parent_id : null;
  return parent ? topicFamilyIds(parent).filter((id) => id !== topicId) : [];
}

export function buildPool(o: PoolOptions): Question[] {
  const topics = topicsOf(o);
  const target: Difficulty | null = o.difficulty === 'adaptive' ? adaptiveDifficulty(topics.map((t) => t.id)) : o.difficulty === 'mixed' ? null : o.difficulty;
  const keysOf = (topicIds?: number[]) => questionKeys({ subjectId: o.subjectId ?? undefined, topicIds, types: o.types?.length ? o.types : undefined, ...onlyFilter(o.only) });
  const keys = keysOf(o.topicId ? topics.map((t) => t.id) : undefined);
  if (o.only) return shuffle(questionsById(choose(keys, null, o.count)));

  const wantNew = o.includeGenerated !== false && (!o.types?.length || o.types.includes('problem_solving') || (o.quizFriendly && o.types.includes('multiple_choice')));
  const byTopic = new Map<number, ProblemMaker[]>();
  if (wantNew) for (const m of problemMakers(topics)) { const l = byTopic.get(m.topic.id); if (l) l.push(m); else byTopic.set(m.topic.id, [m]); }
  const lanes = shuffle([...byTopic.values()]);

  // New problems never run out, so they only take a part of the quiz: in proportion to the topics that have any, and less
  // when the files give plenty of questions about ideas. A game has no time for long calculations.
  const topicsWithQuestions = new Set(keys.map((k) => k.topic_id)).size;
  const most = keys.length < o.count * 3 ? 0.5 : o.quizFriendly ? 0.2 : 0.35;
  const share = !lanes.length ? 0 : !keys.length ? 1 : Math.min(most, lanes.length / Math.max(1, topicsWithQuestions));
  const nNew = lanes.length ? Math.max(1, Math.round(o.count * share)) : 0;

  const fresh: Question[] = [];
  const levels: Difficulty[] = ['easy', 'medium', 'hard'];
  const make = (want: number) => {
    for (let i = 0; lanes.length && fresh.length < want && i < want * 6; i++) {
      const lane = lanes[i % lanes.length];
      let q = lane[Math.floor(Math.random() * lane.length)].make(target ?? levels[i % 3]);
      if (q && o.quizFriendly) q = asMultipleChoice(q, Date.now() + i);
      if (q && (!o.types?.length || o.types.includes(q.type)) && !fresh.some((x) => x.prompt === q!.prompt)) fresh.push(q);
    }
  };
  make(nNew);
  const stored = questionsById(choose(keys, target, o.count - fresh.length));
  if (stored.length + fresh.length < o.count) {
    // a small subtopic: new problems for up to half of the quiz, then questions of the same chapter, then more problems
    make(Math.min(o.count - stored.length, Math.ceil(o.count / 2)));
    const near = neighbours(o.topicId);
    if (near.length) stored.push(...questionsById(choose(keysOf(near), target, o.count - stored.length - fresh.length)));
    make(o.count - stored.length);
  }
  return shuffle([...stored, ...fresh]).slice(0, o.count);
}

/**
 * Anti-farming works per session: the same mode and topic pays full rewards for the first few sessions of a day,
 * then less. Ask at the start of a session and pass the factor to rewardAnswer.
 */
export function sessionSource(mode: string, subjectId: number | null, topicId: number | null) {
  return `session:${mode}:${topicId ?? (subjectId ? `s${subjectId}` : 'all')}`;
}
export function sessionFactor(source: string) { return repeatFactor(source); }
/** Record that a session happened (counts toward the daily repeat limit). */
export function closeSession(source: string) { grant(source, 0, 0, 'session', { applyDecay: false, silent: true }); }

export function answerSource(q: Pick<Question, 'id' | 'type' | 'prompt' | 'data'>): string {
  if (q.id > 0) return `answer:q${q.id}`;
  // generated problems: identify by content, so the same generated problem only pays once too
  const key = `${q.type}|${q.prompt}|${JSON.stringify(q.data ?? null)}`;
  let h = 5381;
  for (let i = 0; i < key.length; i++) h = ((h << 5) + h + key.charCodeAt(i)) | 0;
  return `answer:g${(h >>> 0).toString(36)}`;
}

/** XP/coins for one answer: paid only the first time you get that question right. */
export function rewardAnswer(q: Question, correct: boolean, independent: boolean, factor = 1): { xp: number; coins: number; repeat: boolean } {
  if (!correct) return { xp: 0, coins: 0, repeat: false };
  const source = answerSource(q);
  if (everPaid(source)) return { xp: 0, coins: 0, repeat: true };
  const base = XP_RULES.perCorrect[q.difficulty];
  const coins = XP_RULES.coinsPerCorrect[q.difficulty];
  const k = (independent ? XP_RULES.independentBonus : 0.5) * factor;
  const r = grant(source, base * k, coins * k, q.prompt.slice(0, 60), { silent: true, applyDecay: false });
  return { xp: r.xp, coins: r.coins, repeat: false };
}

export function topicLabel(id: number | null): string {
  if (!id) return '';
  const t = getTopic(id);
  if (!t) return '';
  if (t.parent_id) { const p = getTopic(t.parent_id); return p ? `${p.name} › ${t.name}` : t.name; }
  return t.name;
}
