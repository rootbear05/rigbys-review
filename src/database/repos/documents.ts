import { all, get, run, tx, scalar } from '../db';
import type { Chunk, DocMeta, DocumentRow, DocStatus } from '@/types';
import { nowIso } from '@/utils';

export function listDocuments(subjectId?: number | null): DocumentRow[] {
  if (subjectId === undefined) return all<DocumentRow>('SELECT * FROM documents ORDER BY subject_id, name');
  if (subjectId === null) return all<DocumentRow>('SELECT * FROM documents WHERE subject_id IS NULL ORDER BY name');
  return all<DocumentRow>('SELECT * FROM documents WHERE subject_id = ? ORDER BY name', [subjectId]);
}

export function getDocument(id: number) {
  return get<DocumentRow>('SELECT * FROM documents WHERE id = ?', [id]);
}

export function getDocumentByPath(path: string) {
  return get<DocumentRow>('SELECT * FROM documents WHERE path = ?', [path]);
}

export function findByHash(hash: string, exceptId?: number) {
  return get<DocumentRow>(
    "SELECT * FROM documents WHERE hash = ? AND id != ? AND status != 'duplicate' ORDER BY id LIMIT 1",
    [hash, exceptId ?? -1],
  );
}

export function upsertDocument(d: {
  path: string; name: string; ext: string; size: number; mtime: number; subject_id: number | null;
}): number {
  const cur = getDocumentByPath(d.path);
  if (cur) {
    run('UPDATE documents SET name=?, ext=?, size=?, mtime=?, subject_id=COALESCE(subject_id, ?) WHERE id=?', [
      d.name, d.ext, d.size, d.mtime, d.subject_id, cur.id,
    ]);
    return cur.id;
  }
  return run(
    `INSERT INTO documents(path, name, ext, size, mtime, subject_id, status, imported_at)
     VALUES(?, ?, ?, ?, ?, ?, 'pending', ?)`,
    [d.path, d.name, d.ext, d.size, d.mtime, d.subject_id, nowIso()],
  ).lastId;
}

export function setDocumentStatus(id: number, status: DocStatus, extra: Partial<DocumentRow> = {}) {
  run(
    `UPDATE documents SET status=?, error=?, hash=COALESCE(?, hash), duplicate_of=?, page_count=COALESCE(?, page_count),
     char_count=COALESCE(?, char_count), title=COALESCE(?, title), indexed_at=? WHERE id=?`,
    [
      status, extra.error ?? null, extra.hash ?? null, extra.duplicate_of ?? null, extra.page_count ?? null,
      extra.char_count ?? null, extra.title ?? null, status === 'indexed' ? nowIso() : null, id,
    ],
  );
}

export function setDocumentSubject(id: number, subjectId: number | null) {
  run('UPDATE documents SET subject_id=? WHERE id=?', [subjectId, id]);
}

export function deleteDocument(id: number) {
  run('DELETE FROM documents WHERE id = ?', [id]);
}

export function setDocumentMeta(id: number, meta: DocMeta) {
  run('UPDATE documents SET meta=? WHERE id=?', [JSON.stringify(meta), id]);
}

export function replaceChunks(documentId: number, chunks: { page: number | null; section: string | null; text: string; topic_id?: number | null }[]) {
  tx(() => {
    run('DELETE FROM chunks WHERE document_id = ?', [documentId]);
    chunks.forEach((c, i) =>
      run('INSERT INTO chunks(document_id, ord, page, section, text, topic_id) VALUES(?, ?, ?, ?, ?, ?)', [
        documentId, i, c.page, c.section, c.text, c.topic_id ?? null,
      ]),
    );
  });
}

export function chunksForDocument(documentId: number): Chunk[] {
  return all<Chunk>('SELECT * FROM chunks WHERE document_id = ? ORDER BY ord', [documentId]);
}

export interface ChunkWithDoc extends Chunk { document_name: string; document_meta: string; subject_id: number | null }

/** Chunks from indexed documents for a subject (or all). */
export function chunksForSubject(subjectId: number | null): ChunkWithDoc[] {
  const where = subjectId === null ? '' : 'AND d.subject_id = ?';
  return all<ChunkWithDoc>(
    `SELECT c.*, d.name AS document_name, d.meta AS document_meta, d.subject_id FROM chunks c JOIN documents d ON d.id = c.document_id
     WHERE d.status = 'indexed' ${where} ORDER BY d.id, c.ord`,
    subjectId === null ? [] : [subjectId],
  );
}

export function chunksForDocuments(ids: number[]): ChunkWithDoc[] {
  if (!ids.length) return [];
  return all<ChunkWithDoc>(
    `SELECT c.*, d.name AS document_name, d.meta AS document_meta, d.subject_id FROM chunks c JOIN documents d ON d.id = c.document_id
     WHERE d.status = 'indexed' AND d.id IN (${ids.map(() => '?').join(',')}) ORDER BY d.id, c.ord`,
    ids,
  );
}

/** changes whenever the passages of these files change (cheap to ask) */
export function chunksStamp(of: { subjectId: number | null } | { ids: number[] }): string {
  const [where, params] = 'ids' in of
    ? [`AND d.id IN (${of.ids.map(() => '?').join(',')})`, of.ids]
    : of.subjectId === null ? ['', []] : ['AND d.subject_id = ?', [of.subjectId]];
  return scalar<string>(
    `SELECT COUNT(*) || ':' || COALESCE(MAX(c.id), 0) || ':' || COALESCE(SUM(c.id), 0) FROM chunks c JOIN documents d ON d.id = c.document_id
     WHERE d.status = 'indexed' ${where}`, params) ?? '';
}

// ---------- topic links ----------
export function topicsForDocument(documentId: number): { topic_id: number; manual: number }[] {
  return all('SELECT topic_id, manual FROM document_topics WHERE document_id = ?', [documentId]);
}

export function documentsForTopics(topicIds: number[]): DocumentRow[] {
  if (!topicIds.length) return [];
  return all<DocumentRow>(
    `SELECT DISTINCT d.* FROM documents d JOIN document_topics dt ON dt.document_id = d.id
     WHERE dt.topic_id IN (${topicIds.map(() => '?').join(',')}) AND d.status = 'indexed' ORDER BY d.name`,
    topicIds,
  );
}

export function linkTopic(documentId: number, topicId: number, manual: boolean) {
  run(
    `INSERT INTO document_topics(document_id, topic_id, manual) VALUES(?, ?, ?)
     ON CONFLICT(document_id, topic_id) DO UPDATE SET manual = MAX(manual, excluded.manual)`,
    [documentId, topicId, manual ? 1 : 0],
  );
}

export function unlinkTopic(documentId: number, topicId: number) {
  run('DELETE FROM document_topics WHERE document_id = ? AND topic_id = ?', [documentId, topicId]);
}

export function clearAutoLinks(documentId: number) {
  run('DELETE FROM document_topics WHERE document_id = ? AND manual = 0', [documentId]);
}

/** what was made from each file */
export function documentCounts(): Map<number, { topics: number; questions: number; cards: number }> {
  const out = new Map<number, { topics: number; questions: number; cards: number }>();
  const of = (id: number) => { let c = out.get(id); if (!c) out.set(id, (c = { topics: 0, questions: 0, cards: 0 })); return c; };
  type Row = { id: number; n: number };
  all<Row>('SELECT source_document_id AS id, COUNT(*) AS n FROM topics WHERE source_document_id IS NOT NULL GROUP BY 1').forEach((r) => { of(r.id).topics = r.n; });
  all<Row>('SELECT source_document_id AS id, COUNT(*) AS n FROM questions WHERE source_document_id IS NOT NULL AND hidden = 0 GROUP BY 1').forEach((r) => { of(r.id).questions = r.n; });
  all<Row>('SELECT document_id AS id, COUNT(*) AS n FROM cards WHERE document_id IS NOT NULL AND hidden = 0 GROUP BY 1').forEach((r) => { of(r.id).cards = r.n; });
  return out;
}

/** files in the app; the same file added twice counts once */
export const countFiles = (): number => scalar<number>("SELECT COUNT(*) FROM documents WHERE status <> 'duplicate'") ?? 0;
