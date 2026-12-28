import { scalar } from '@/database/db';
import { getDocument } from '@/database/repos/documents';
import { metaOf } from '@/utils/cite';

/** How many questions of a file still wait for an answer key. */
export function openQuestions(docId: number): number {
  const all = (metaOf(getDocument(docId)).open ?? []).reduce((n, o) => n + o.items.length, 0);
  return all ? Math.max(0, all - (scalar<number>("SELECT COUNT(*) FROM questions WHERE source_document_id = ? AND gen_key LIKE 'k:%'", [docId]) ?? 0)) : 0;
}
