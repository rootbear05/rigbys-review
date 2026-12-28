// Taking files and subjects out of the app, together with everything that was made from them.
import type { DocumentRow } from '@/types';
import { findByHash, listDocuments } from '@/database/repos/documents';
import { removeReviewer, removeSubject } from '@/features/reviewer/save';
import { dropOriginal } from '@/services/originals';
import { skipFile } from './folder';
import { forgetReading } from './importStore';

/** a file of the watched folder: the app reads it where it is */
export const inFolder = (d: Pick<DocumentRow, 'path'>) => !/^(import:|bundled\/)/.test(d.path);

/** what was recognised on scanned pages is kept apart from the reviewer */
async function forgetPages(docs: DocumentRow[]) {
  const gone = [...new Set(docs.flatMap((d) => (d.hash && d.ext === 'pdf' && !findByHash(d.hash) ? [d.hash] : [])))];
  if (!gone.length) return;
  const { forgetScan } = await import('./readers/scanner');
  for (const h of gone) await forgetScan(h);
}
/** The student's own file is never touched. One in the watched folder is left alone from now on. */
export async function removeFiles(docs: DocumentRow[]) {
  for (const d of docs) {
    forgetReading(d.id);
    const { original } = removeReviewer(d.id);
    if (inFolder(d)) skipFile(d);
    await dropOriginal(original);
  }
  await forgetPages(docs);
}
export async function removeWholeSubject(subjectId: number) {
  const docs = listDocuments(subjectId), files = docs.filter(inFolder);
  for (const d of docs) forgetReading(d.id);
  const copies = removeSubject(subjectId);
  files.forEach(skipFile);
  for (const c of copies) await dropOriginal(c);
  await forgetPages(docs);
}
