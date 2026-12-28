// What a running quiz consists of. Apart from quiz.ts, so the board can show "go on with your quiz" without loading
// everything that makes and checks questions.
import { create } from 'zustand';
import type { EvalResult, Question } from '@/types';
import type { AnswerMeta } from './QuestionView';
import type { DiffChoice, Only } from './engine';

export interface Answered { q: Question; r: EvalResult; meta: AnswerMeta; attempt: number; accepted?: boolean }
export interface Quiz {
  /** the row in practice_sessions, made with the first answer */
  session: number | null;
  subjectId: number | null; topicId: number | null;
  title: string;
  only?: Only;
  difficulty: DiffChoice;
  source: string; factor: number;
  questions: Question[];
  at: number;
  answers: Answered[];
  /** time spent, without breaks */
  ms: number; since: number | null;
  xp: number; coins: number;
  streak: number; wrong: number;
}

export const useQuiz = create<{ run: Quiz | null; done: Quiz | null }>(() => ({ run: null, done: null }));

/** a quiz that was started but is not on the screen */
export const isPaused = (s: { run: Quiz | null }) => !!s.run && s.run.since === null;
