// The day of the next exam of a subject.
import type { Subject } from '@/types';
import { localDate } from '@/utils';

/** whole days from today; "Exam in 5 days" */
export function examIn(s: Pick<Subject, 'exam_date'>, today = localDate()): { days: number; text: string } | null {
  if (!s.exam_date || !/^\d{4}-\d{2}-\d{2}$/.test(s.exam_date)) return null;
  const day = (d: string) => { const [y, m, n] = d.split('-').map(Number); return Date.UTC(y, m - 1, n) / 86_400_000; };
  const days = day(s.exam_date) - day(today);
  if (!Number.isFinite(days) || days < 0) return null;
  return { days, text: days === 0 ? 'Exam today' : days === 1 ? 'Exam tomorrow' : `Exam in ${days} days` };
}
