// The page behind a page tag: how it looks in the file, and its text. Works for every kind of file.
import { useEffect, useMemo, useRef, useState } from 'react';
import { MarkWords } from '@/components/MarkWords';
import { PixelIcon } from '@/components/PixelIcon';
import { Tabs, toast } from '@/components/ui';
import { useDialog } from '@/hooks/useDialog';
import { useDbQuery } from '@/hooks/useDb';
import { chunksForDocument, getDocument } from '@/database/repos/documents';
import { kindIcon } from '@/features/importer/detect';
import { loadOriginal, originalPath } from '@/services/originals';
import { desktop, downloadBytes, isTauri } from '@/services/platform';
import { metaOf, placeLabel } from '@/utils/cite';
import { supify } from '@/utils/superscript';
import { drawRef, hasLooks } from './draw';
import { closePage, useViewer } from './viewerStore';
import './viewer.css';

function Look({ documentId, page, zoom }: { documentId: number; page: number; zoom: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'busy' | 'ok' | string>('busy');
  useEffect(() => {
    let gone = false;
    setState('busy');
    const doc = getDocument(documentId);
    const wide = box.current?.parentElement?.clientWidth ?? 800;
    const css = Math.min(1100, Math.max(260, wide - 24)) * zoom;
    if (!doc) return;
    drawRef(doc, `page:${page}`, Math.min(4000, css * Math.min(2.5, window.devicePixelRatio || 1))).then((c) => {
      if (gone) return;
      c.style.width = `${Math.min(css, zoom > 1 ? css : c.width)}px`;
      c.setAttribute('role', 'img');
      c.setAttribute('aria-label', `Page ${page} of ${doc.name}`);
      box.current?.replaceChildren(c);
      setState('ok');
    }, (e: Error) => { if (!gone) { box.current?.replaceChildren(); setState(e.message); } });
    return () => { gone = true; };
  }, [documentId, page, zoom]);
  return (
    <div className="pv-look">
      <div ref={box} className={`pv-canvas ${state === 'ok' ? '' : 'wait'}`} />
      {state === 'busy' && <div className="loader" aria-label="Opening the page" />}
      {state !== 'busy' && state !== 'ok' && <p className="small muted pv-note">{state}</p>}
    </div>
  );
}

export function PageViewerHost() {
  const at = useViewer((s) => s.at);
  return at ? <PageViewer key={at.documentId} {...at} /> : null;
}

function PageViewer({ documentId, page: first, words }: { documentId: number; page: number | null; words: string[] }) {
  const doc = useDbQuery(() => getDocument(documentId), [documentId]);
  const chunks = useDbQuery(() => chunksForDocument(documentId), [documentId]) ?? [];
  const ref = useDialog<HTMLDivElement>(closePage);
  const looks = !!doc && hasLooks(doc);
  const [tab, setTab] = useState<'look' | 'text'>(looks ? 'look' : 'text');
  const [page, setPage] = useState(first ?? 1);
  const [zoom, setZoom] = useState(1);
  useEffect(() => { setPage(first ?? 1); }, [first]);
  const meta = metaOf(doc);
  const single = !doc || meta.unit === '' || doc.page_count <= 1;
  const last = Math.max(1, doc?.page_count ?? 1);
  // pages without any text are skipped in the text view
  const withText = useMemo(() => [...new Set(chunks.map((c) => c.page ?? 1))].sort((a, b) => a - b), [chunks]);
  const go = (dir: 1 | -1) => setPage((p) => {
    if (tab === 'look' || !withText.length) return Math.min(last, Math.max(1, p + dir));
    return (dir > 0 ? withText.find((x) => x > p) : [...withText].reverse().find((x) => x < p)) ?? p;
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, select, textarea')) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(1); }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(-1); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { body.current?.scrollTo(0, 0); }, [page, tab]);
  if (!doc) return null;
  const shown = single ? chunks : chunks.filter((c) => (c.page ?? 1) === page);
  const unit = meta.unit || 'page';

  const openFile = async () => {
    try {
      const path = await originalPath(doc);
      if (path && isTauri()) { await desktop.openPath(path); return; }
      const bytes = await loadOriginal(doc);
      if (!bytes) { toast('The file is not there any more', 'Add it again to open it. The reviewer still works.', 'warning'); return; }
      downloadBytes(bytes, doc.name);
    } catch (e) { toast('The file could not be opened', String((e as Error).message ?? e), 'error'); }
  };

  return (
    <div className="modal-backdrop pv-back" onMouseDown={(e) => { if (e.target === e.currentTarget) closePage(); }}>
      <div ref={ref} tabIndex={-1} data-dialog className="modal pv" role="dialog" aria-modal="true" aria-label={`${doc.name}${single ? '' : `, ${unit} ${page}`}`}>
        <div className="win-titlebar"><PixelIcon name={kindIcon(doc.ext)} size={16} /><span className="win-title">{doc.name}</span><button className="win-ctrl close" onClick={closePage} aria-label="Close">✕</button></div>
        {looks && <Tabs tabs={[{ id: 'look', label: 'Page' }, { id: 'text', label: 'Text' }]} value={tab} onChange={setTab} />}
        <div ref={body} className="pv-body" tabIndex={0} aria-label={tab === 'look' ? 'The page' : 'The text of the page'}>
          {tab === 'look' ? <Look documentId={documentId} page={page} zoom={zoom} /> : (
            <div className="pv-text">
              {shown.slice(0, 400).map((c, i) => <section key={c.id}>{c.section && c.section !== shown[i - 1]?.section && <h4>{c.section}</h4>}<p><MarkWords text={supify(c.text)} words={words} /></p></section>)}
              {!shown.length && <p className="small muted">There is no text on this {unit}.{looks ? ' Look at the page itself instead.' : ''}</p>}
            </div>
          )}
        </div>
        <div className="modal-actions pv-foot">
          {!single && (
            <div className="row pv-nav">
              <button className="btn" onClick={() => go(-1)} disabled={page <= 1} aria-label={`Previous ${unit}`}>◂</button>
              <label className="row small"><span className="pv-unit">{unit}</span><input className="input" type="number" min={1} max={last} value={page} onChange={(e) => { const n = Number(e.target.value); if (n >= 1 && n <= last) setPage(n); }} aria-label={`Go to ${unit}`} /><span className="nowrap">of {last}</span></label>
              <button className="btn" onClick={() => go(1)} disabled={page >= last} aria-label={`Next ${unit}`}>▸</button>
            </div>
          )}
          {tab === 'look' && <div className="row"><button className="btn" onClick={() => setZoom((z) => Math.max(0.5, z / 1.25))} disabled={zoom <= 0.55} aria-label="Smaller">−</button><button className="btn" onClick={() => setZoom((z) => Math.min(4, z * 1.25))} disabled={zoom >= 3.9} aria-label="Bigger">＋</button></div>}
          <span className="grow" />
          <button className="btn" onClick={openFile} title={placeLabel(unit, page)}>{isTauri() ? 'Open the file' : 'Save the file'}</button>
        </div>
      </div>
    </div>
  );
}
