// The window that asks what goes on paper, and the printing itself. The page is put next to the app, hidden on the
// screen and shown only to the printer, so it works with "Save as PDF" of every system.
import { useMemo, useState } from 'react';
import { usePrint, type PrintJob } from './print';
import { sheetHtml, SHEET_CSS, webPage, type PrintParts } from './printout';
import { useDialog } from '@/hooks/useDialog';
import { Field, toast } from '@/components/ui';
import { parseSrc, refUrl } from '@/features/viewer/draw';
import { cropOf } from '@/features/viewer/crops';
import type { Cut } from '@/utils/cuts';
import { sanitizeFolderName, topicFamilyIds } from '@/database/repos/subjects';
import { countQuestions } from '@/database/repos/questions';
import { countCards } from '@/database/repos/cards';
import { isCapacitor, saveFile } from '@/services/platform';

/** symbols and formulas as they are printed, page by page */
async function fillCuts(root: ParentNode, asData: boolean, onStep: (done: number, of: number) => void) {
  const list = [...root.querySelectorAll<HTMLImageElement>('img[data-cut]')].map((img) => ({ img, cut: JSON.parse(img.dataset.cut!) as Cut })).sort((a, b) => (a.cut.doc ?? 0) - (b.cut.doc ?? 0) || a.cut.page - b.cut.page);
  let n = 0;
  for (const { img, cut } of list) {
    if (n++ % 25 === 0) onStep(n - 1, list.length);
    try {
      const c = await cropOf(cut);
      img.src = asData ? await dataUrl(c.url) : c.url;
      img.style.width = `${(c.w / cut.size).toFixed(3)}em`;
      img.style.verticalAlign = `${(-(c.y + c.h - cut.y - cut.base) / cut.size).toFixed(3)}em`;
      img.removeAttribute('data-cut');
    } catch { const i = document.createElement('i'); i.textContent = cut.guess || '…'; img.replaceWith(i); }
  }
}
/** the pictures of the lesson, drawn from the kept files */
async function fillPictures(root: ParentNode, asData: boolean) {
  for (const img of [...root.querySelectorAll<HTMLImageElement>('img[data-src]')]) {
    const at = parseSrc(img.dataset.src ?? '');
    try {
      if (!at) throw new Error();
      const url = await refUrl(at.documentId, at.ref, 1200);
      img.src = asData ? await dataUrl(url) : url;
      img.removeAttribute('data-src');
      await img.decode().catch(() => undefined);
    } catch { img.closest('figure')?.remove(); }
  }
}
const dataUrl = async (url: string) => {
  const blob = await (await fetch(url)).blob();
  return new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
};

async function toPrinter(html: string, onStep: (done: number, of: number) => void) {
  document.querySelectorAll('.print-sheet').forEach((x) => x.remove());
  const box = document.createElement('div');
  box.className = 'print-sheet sheet';
  box.innerHTML = html;
  const style = document.createElement('style');
  style.textContent = `@media screen { .print-sheet { display: none; } }
@media print { @page { margin: 16mm 15mm; } html, body { height: auto !important; overflow: visible !important; background: #fff !important; } body > *:not(.print-sheet) { display: none !important; } }
${SHEET_CSS}`;
  box.append(style);
  await fillCuts(box, false, onStep);
  await fillPictures(box, false);
  document.body.append(box);
  const done = () => { window.removeEventListener('afterprint', done); setTimeout(() => box.remove(), 500); };
  window.addEventListener('afterprint', done);
  window.print();
}

const COUNTS = [0, 10, 20, 40, 100, 100000];

export default function PrintWindow({ job }: { job: PrintJob }) {
  const close = () => usePrint.setState({ job: null });
  const ref = useDialog<HTMLDivElement>(close);
  const have = useMemo(() => {
    const topicIds = job.topicIds.flatMap(topicFamilyIds);
    return { questions: countQuestions({ subjectId: job.subjectId, topicIds }), cards: countCards({ subjectId: job.subjectId, topicIds }) };
  }, [job]);
  const [o, setO] = useState<PrintParts>({ lessons: true, terms: have.cards > 0, questions: have.questions ? 20 : 0, answers: true, pictures: job.topicIds.length === 1 });
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');
  const onStep = (done: number, of: number) => { if (of > 60) setStep(`Formula ${done} of ${of}…`); };
  const box = (key: 'lessons' | 'terms' | 'answers' | 'pictures', label: string, off = false) => (
    <label className="check"><input type="checkbox" checked={o[key] && !off} disabled={off || busy} onChange={(e) => setO({ ...o, [key]: e.target.checked })} /> {label}</label>
  );
  const make = async (how: 'print' | 'file') => {
    setBusy(true);
    try {
      const html = sheetHtml(job, o);
      if (how === 'print') { await toPrinter(html, onStep); close(); return; }
      const root = new DOMParser().parseFromString(html, 'text/html');
      await fillCuts(root, true, onStep);
      await fillPictures(root, true);
      const saved = await saveFile(webPage(job.title, root.body.innerHTML), `${sanitizeFolderName(job.title)} reviewer.html`, 'text/html');
      if (saved) { toast('Reviewer saved', typeof saved === 'string' ? saved : 'Look in your downloads. It opens in any browser.'); close(); }
    } catch (e) { toast('Could not make the page', (e as Error).message, 'error'); } finally { setBusy(false); setStep(''); }
  };
  const nothing = !o.lessons && !o.terms && !o.questions;
  return (
    <div className="modal-backdrop">
      <div ref={ref} tabIndex={-1} data-dialog className="modal" role="dialog" aria-modal="true" aria-label="Print this reviewer">
        <div className="win-titlebar"><span className="win-title">Reviewer on paper</span></div>
        <div className="modal-body col">
          <p style={{ margin: 0 }}><strong>{job.title}</strong></p>
          {box('lessons', 'Lessons')}
          {box('pictures', 'Pictures from the files', !o.lessons)}
          {box('terms', `Key terms and formulas (${have.cards})`, !have.cards)}
          <Field label="Practice questions">
            <select className="input" value={o.questions} disabled={!have.questions || busy} onChange={(e) => setO({ ...o, questions: Number(e.target.value) })}>
              {COUNTS.filter((n) => n === 0 || n === 100000 || n < have.questions).map((n) => <option key={n} value={n}>{n === 0 ? 'None' : n === 100000 ? `All ${have.questions}` : n}</option>)}
            </select>
          </Field>
          {box('answers', 'Answer key at the end', !o.questions && !o.lessons)}
        </div>
        <div className="modal-actions" style={{ flexWrap: 'wrap' }}>
          <button className="btn" onClick={close}>Cancel</button>
          <button className="btn" disabled={busy || nothing} onClick={() => void make('file')}>Save as web page</button>
          {!isCapacitor() && <button className="btn primary" disabled={busy || nothing} onClick={() => void make('print')}>{busy ? step || 'Preparing…' : 'Print or save as PDF'}</button>}
        </div>
      </div>
    </div>
  );
}
