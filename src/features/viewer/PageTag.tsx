// The small tag that says where something comes from. A click shows that page.
import { useDbQuery } from '@/hooks/useDb';
import { getDocument } from '@/database/repos/documents';
import { citeLabel, metaOf, placeLabel } from '@/utils/cite';
import { openPage } from './viewerStore';

const FULL: Record<string, string> = { 'p.': 'page' };

export function PageTag({ documentId, page, words, short }: {
  documentId: number | null | undefined; page?: number | null; words?: string[];
  /** only the page, for a screen that already names the file */
  short?: boolean;
}) {
  const doc = useDbQuery(() => (documentId ? getDocument(documentId) : undefined), [documentId]);
  if (!doc) return null;
  const label = citeLabel(doc.name, metaOf(doc).unit, page);
  const at = placeLabel(metaOf(doc).unit, page);
  const place = at.replace(/^\S+/, (w) => FULL[w] ?? w);
  // a file with a single page needs no tag on every line
  if (short && !place) return null;
  return (
    <button type="button" className="cite" title={`Show ${label}`} onClick={(e) => { e.stopPropagation(); openPage(doc.id, page, words); }}>
      {/* a long name gets shorter, the page never does */}
      {short ? <span className="cite-place">{place}</span> : <><span className="cite-text">{doc.name}</span>{at && <span className="cite-place">· {at}</span>}</>}
    </button>
  );
}
