// Data + layout for the Progress Board: every top-level topic is a card pinned on a corkboard,
// one lane per subject, with a string joining the topics of a subject in order.
import { listSubjects, listAllTopics } from '@/database/repos/subjects';
import { topicProgressMap, topicRollup } from '@/database/repos/progress';
import type { Subject, Topic } from '@/types';

export type PinStatus = 'new' | 'learning' | 'mastered';

export interface PinTopic {
  topic: Topic;
  subtopics: Topic[];
  mastery: number;
  lessons: number;
  lastStudied: string | null;
  status: PinStatus;
}
export interface PinSubject { subject: Subject; topics: PinTopic[] }

export function loadPinboard(): PinSubject[] {
  const prog = topicProgressMap();
  const all = listAllTopics();
  const roll = topicRollup(all, prog);
  return listSubjects().map((subject) => {
    const mine = all.filter((t) => t.subject_id === subject.id);
    const topics = mine.filter((t) => t.parent_id === null).map((topic): PinTopic => {
      const subtopics = mine.filter((t) => t.parent_id === topic.id);
      const p = prog.get(topic.id);
      // a topic's mastery takes in its subtopics (most questions are filed under a subtopic)
      const mastery = roll.get(topic.id) ?? 0;
      const lessons = (p?.lessons_completed ?? 0) + subtopics.reduce((n, s) => n + (prog.get(s.id)?.lessons_completed ?? 0), 0);
      const dates = [p?.last_studied, ...subtopics.map((s) => prog.get(s.id)?.last_studied)].filter(Boolean) as string[];
      const status: PinStatus = mastery >= 0.8 || p?.status === 'completed' ? 'mastered'
        : mastery > 0 || lessons > 0 || p?.status === 'in_progress' || subtopics.some((s) => prog.has(s.id)) ? 'learning' : 'new';
      return { topic, subtopics, mastery, lessons, lastStudied: dates.sort().pop() ?? null, status };
    });
    return { subject, topics };
  });
}

// ---------- layout (board units = CSS px at zoom 1) ----------
export const CARD_W = 158, CARD_H = 96, LANE_H = 200, STEP = 186, LABEL_W = 150, LEFT = 30, TOP = 34;

function hash(n: number) { let x = (n * 2654435761) >>> 0; x ^= x >>> 15; return (x % 1000) / 1000; }

export interface PlacedCard { x: number; y: number; rot: number; pin: { x: number; y: number } }

export function layoutBoard(subjects: PinSubject[]) {
  let maxTopics = 0;
  const lanes = subjects.map((s, i) => {
    const y0 = TOP + i * LANE_H;
    maxTopics = Math.max(maxTopics, s.topics.length);
    const label: PlacedCard = { x: LEFT, y: y0 + 46, rot: -2 + hash(s.subject.id) * 4, pin: { x: LEFT + LABEL_W / 2, y: y0 + 52 } };
    const cards = s.topics.map((t, j): PlacedCard => {
      const x = LEFT + LABEL_W + 40 + j * STEP + (hash(t.topic.id * 3) - 0.5) * 18;
      const y = y0 + (j % 2 ? 84 : 14) + (hash(t.topic.id * 7) - 0.5) * 16;
      return { x, y, rot: (hash(t.topic.id) - 0.5) * 6, pin: { x: x + CARD_W / 2, y: y + 8 } };
    });
    return { label, cards };
  });
  return { lanes, width: LEFT + LABEL_W + 40 + maxTopics * STEP + 30, height: TOP + subjects.length * LANE_H + 10 };
}

/** A sagging string between two pins. */
export function stringPath(a: { x: number; y: number }, b: { x: number; y: number }) {
  const sag = 26 + Math.abs(b.x - a.x) * 0.06;
  return `M${a.x} ${a.y} Q${(a.x + b.x) / 2} ${Math.max(a.y, b.y) + sag} ${b.x} ${b.y}`;
}
