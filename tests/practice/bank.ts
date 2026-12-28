// Small helpers for tests that need subjects, topics and questions of their own.
import { MemoryStorage } from '@/database/storage';
import { initDatabase } from '@/database/db';
import { insertQuestion, type NewQuestion } from '@/database/repos/questions';

export const freshDb = () => initDatabase({ storage: new MemoryStorage(), bytes: null });

export function ask(subject_id: number, topic_id: number | null, prompt: string, more: Partial<NewQuestion> = {}): number {
  return insertQuestion({
    subject_id, topic_id, type: 'identification', difficulty: 'easy', prompt, data: { answer: `answer to ${prompt}`, accept: [], exact: false }, explanation: '', solution: [], formula: '',
    common_mistakes: '', objective: '', source_document_id: null, source_page: null, source_label: null, origin: 'user', ...more,
  });
}
