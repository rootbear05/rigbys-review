// "Print this reviewer": what is to be printed. The window and the page itself are only loaded when they are needed.
import { create } from 'zustand';
import { getSubject, getTopic, listTopics } from '@/database/repos/subjects';

export interface PrintJob { title: string; subjectId: number; /** main topics or single subtopics, in order */ topicIds: number[] }

/** the "what goes on paper?" window (see PrintHost) */
export const usePrint = create<{ job: PrintJob | null }>(() => ({ job: null }));
export function printReviewer(topicIds: number[]) {
  const topics = topicIds.flatMap((id) => getTopic(id) ?? []);
  if (topics.length) usePrint.setState({ job: { title: topics.length === 1 ? topics[0].name : getSubject(topics[0].subject_id)?.name ?? 'Reviewer', subjectId: topics[0].subject_id, topicIds: topics.map((t) => t.id) } });
}
export function printSubject(subjectId: number) {
  const s = getSubject(subjectId);
  if (s) usePrint.setState({ job: { title: s.name, subjectId, topicIds: listTopics(subjectId).filter((t) => t.parent_id === null).map((t) => t.id) } });
}
