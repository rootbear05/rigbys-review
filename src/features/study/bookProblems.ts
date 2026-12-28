// The exercises printed in a textbook, one at a time. A book rarely prints their answers, so none are made up here: the
// student works on paper and says how it went.
import type { LessonItem, LessonSection } from '@/types';
import { all, scalar } from '@/database/db';
import { XP_RULES } from '@/config/rewards';
import { grantOnce } from '@/services/rewards';
import { parseJson } from '@/utils';

export interface BookProblem {
  topicId: number;
  /** "Problem 2.4" */
  title: string;
  /** its text with formulas, then its figures and tables */
  items: LessonItem[];
  /** the key formulas of the same part of the book */
  formulas: LessonItem[];
  /** under this name the reward log keeps that it was solved */
  key: string;
}

const TASK = '"tag":"task"';
const where = (topicIds?: number[]) => (topicIds ? `AND t.id IN (${topicIds.map(() => '?').join(',') || 'NULL'})` : '');
const args = (subjectId: number, topicIds?: number[]): number[] => [subjectId, ...(topicIds ?? [])];

/** how many there are, without reading every lesson */
export function countBookProblems(subjectId: number, topicIds?: number[]): number {
  return scalar<number>(
    `SELECT SUM(length(l.sections) - length(replace(l.sections, '${TASK}', ''))) / ${TASK.length} FROM lessons l JOIN topics t ON t.id = l.topic_id WHERE t.subject_id = ? ${where(topicIds)}`,
    args(subjectId, topicIds),
  ) ?? 0;
}

/** All of them, in the order of the book. */
export function bookProblems(subjectId: number, topicIds?: number[]): BookProblem[] {
  const rows = all<{ topic_id: number; sections: string }>(
    `SELECT l.topic_id, l.sections FROM lessons l JOIN topics t ON t.id = l.topic_id LEFT JOIN topics p ON p.id = t.parent_id
     WHERE t.subject_id = ? ${where(topicIds)} AND l.sections LIKE '%${TASK}%'
     ORDER BY COALESCE(p.sort_order, t.sort_order), COALESCE(p.id, t.id), t.parent_id IS NOT NULL, t.sort_order, t.id, l.id`,
    args(subjectId, topicIds),
  );
  return rows.flatMap((r) => {
    const sections = parseJson<LessonSection[]>(r.sections, []);
    const formulas = sections.find((s) => s.id === 'formulas')?.items ?? [];
    const out: BookProblem[] = [];
    for (const { it, page } of sections.flatMap((s) => (s.items.some((x) => x.tag === 'task') ? s.items.map((it, i) => ({ it, page: s.items.slice(i).find((x) => x.citation)?.citation })) : []))) {
      // a lesson shows the page only behind the last item of each page
      if (it.tag === 'task') out.push({ topicId: r.topic_id, title: it.title ?? '', items: [page ? { ...it, citation: page } : it], formulas, key: `book:${r.topic_id}:${it.title}` });
      // a figure or a table behind a problem belongs to it
      else if (out.length && (it.kind === 'figure' || it.kind === 'table')) out[out.length - 1].items.push(it);
    }
    return out;
  });
}

/** the problems the student said they solved */
export const solvedBookProblems = (): Set<string> => new Set(all<{ source: string }>("SELECT DISTINCT source FROM reward_log WHERE source LIKE 'book:%'").map((r) => r.source));

/** The first time pays a little: nobody can check the answer. */
export const solveBookProblem = (p: BookProblem): boolean => grantOnce(p.key, XP_RULES.perCorrect.medium, XP_RULES.coinsPerCorrect.easy, p.title);

/** The next one that is not solved yet, after the one on the table; when all are solved, simply the next. */
export function nextBookProblem(list: BookProblem[], solved: Set<string>, now?: BookProblem | null): BookProblem | null {
  if (!list.length) return null;
  const at = now ? list.findIndex((p) => p.key === now.key) : -1;
  const round = [...list.slice(at + 1), ...list.slice(0, at + 1)];
  return round.find((p) => !solved.has(p.key) && p.key !== now?.key) ?? round[0];
}
