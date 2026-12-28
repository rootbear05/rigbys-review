// Where the student stopped reading in each lesson, so it can be opened there again.
import type { Topic } from '@/types';
import { getSetting, setSetting } from '@/database/repos/settings';
import { getTopic } from '@/database/repos/subjects';
import { nowIso } from '@/utils';

export interface Place { topicId: number; section: string; /** "part 3 of 8" */ part: number; of: number; at: string }

const KEY = 'study.places';
const MOST = 60;

/** newest first */
export const places = (): Place[] => { const p = getSetting<Place[]>(KEY, []); return Array.isArray(p) ? p : []; };
export const placeOf = (topicId: number): Place | undefined => places().find((p) => p.topicId === topicId);
export function rememberPlace(p: Omit<Place, 'at'>) {
  setSetting(KEY, [{ ...p, at: nowIso() }, ...places().filter((x) => x.topicId !== p.topicId)].slice(0, MOST));
}
export function forgetPlace(topicId: number) {
  const all = places();
  if (all.some((p) => p.topicId === topicId)) setSetting(KEY, all.filter((p) => p.topicId !== topicId));
}
/** the lesson that was left in the middle most recently */
export function unfinished(subjectId?: number | null): { place: Place; topic: Topic } | null {
  for (const place of places()) {
    const topic = getTopic(place.topicId);
    if (topic && (!subjectId || topic.subject_id === subjectId)) return { place, topic };
  }
  return null;
}
