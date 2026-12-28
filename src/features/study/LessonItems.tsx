// How the pieces of a lesson look: text, terms, lists, tables, formulas, worked problems, questions and pictures,
// with Rigby's highlights (key terms in yellow, important lines underlined) and page tags that open the real page.
import { createContext, Fragment, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Citation, LessonItem } from '@/types';
import { PageTag } from '@/features/viewer/PageTag';
import { parseSrc, refUrl } from '@/features/viewer/draw';
import { AddFilesButton } from '@/components/AddFiles';
import { useDialog } from '@/hooks/useDialog';
import { play } from '@/services/sound';
import { supItem } from '@/utils/superscript';
import { CutBag, dropCuts, hasCut } from '@/utils/cuts';
import { letters, say, sayWith } from '@/components/Say';
import { pointOf, sentences } from './lessonCoach';
import './study.css';

export interface Coach {
  /** highlights are on */
  on: boolean;
  re: RegExp | null;
  keys: Set<string>;
  /** the line the companion is talking about */
  flash: string | null;
  /** the lesson comes from one file, which its title already names */
  oneFile: boolean;
  subjectId: number | null;
}
export const CoachCtx = createContext<Coach>({ on: false, re: null, keys: new Set(), flash: null, oneFile: false, subjectId: null });

export function CiteTag({ c, supplementary }: { c?: Citation; supplementary?: boolean }) {
  const { oneFile } = useContext(CoachCtx);
  if (supplementary) return <span className="cite supp" title="Made by the app with the method of this topic. It is not from your file.">New numbers</span>;
  return c ? <PageTag documentId={c.documentId} page={c.page} short={oneFile} /> : null;
}

/** Marks the key terms. A term that comes again in the same text (`seen`) is not marked twice, or whole paragraphs turn yellow. */
function withTerms(text: string, re: RegExp | null, seen: Set<string>): ReactNode {
  if (!re) return text;
  return text.split(re).map((p, i) => {
    const key = p.toLowerCase().replace(/(?:es|s)$/, '');
    if (i % 2 === 0 || seen.has(key)) return <Fragment key={i}>{p}</Fragment>;
    seen.add(key);
    return <mark key={i} className="key-term">{p}</mark>;
  });
}

/** "Mitosis: the cell divides" → 7, the length of the label in front */
function labelLength(text: string): number {
  const m = /^([^:.!?=]{2,60}):\s+\S/.exec(text);
  return m && m[1].trim().split(/\s+/).length <= 8 && !/^https?$/i.test(m[1]) ? m[1].length + 1 : 0;
}

/** Lesson text with the highlights. `label` makes the words before a colon bold. */
function Marked({ text: whole, label }: { text: string; label?: boolean }) {
  const c = useContext(CoachCtx);
  if (!whole) return null;
  // every symbol that is shown as it is printed counts as one letter here, so that no rule trips over its address
  const bag = hasCut(whole) ? new CutBag() : null;
  const text = bag ? bag.pack(whole) : whole, full = (t: string) => (bag ? bag.unpack(t) : t);
  const bold = label ? labelLength(text) : 0;
  const re = c.on ? c.re : null;
  const seen = new Set<string>();
  const show = (t: string) => sayWith(full(t), (x) => withTerms(x, re, seen));
  const words = (t: string, n: number): ReactNode => (n > 0 ? <><strong>{show(t.slice(0, n))}</strong>{show(t.slice(n))}</> : <>{show(t)}</>);
  if (!c.on) return <>{words(text, bold)}</>;
  return (
    <>
      {sentences(text).map((part, i) => {
        const t = full(part).trim();
        const inner = words(part, i ? 0 : Math.min(bold, part.length));
        return c.keys.has(t)
          ? <span key={i} className={c.flash === t ? 'key-line flash' : 'key-line'} title="An important line">{inner}</span>
          : <Fragment key={i}>{inner}</Fragment>;
      })}
    </>
  );
}

/** Something that is only shown after a click: a solution or the answers. */
function More({ show, hide, children }: { show: string; hide: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="lesson-more">
      <button className="btn sm" aria-expanded={open} onClick={() => { play(open ? 'click' : 'hint'); setOpen(!open); }}>{open ? hide : show}</button>
      {open && <div className="lesson-more-text">{children}</div>}
    </div>
  );
}

const LETTERED = /^(?:\(?[a-zA-Z0-9]{1,2}[.)]|[•–-])\s/;

/** a line that is nothing but a formula of the page */
const onlyCut = (t: string) => hasCut(t) && !/[\p{L}\p{N}]/u.test(dropCuts(t));
/** A formula as it is printed, with its number at the right. A long one can be scrolled on a small screen. */
export function Printed({ text, no }: { text: string; no?: string }) {
  return <div className="formula printed" tabIndex={0}><span className="printed-f">{say(text)}</span>{no && <span className="printed-n muted">({no})</span>}</div>;
}
/** text with formulas on lines of their own */
function Lines({ text }: { text: string }) {
  return <>{text.split('\n').map((t, i) => (onlyCut(t) ? <Printed key={i} text={t} /> : <p key={i} className="lesson-p"><Marked text={t} label={i === 0} /></p>))}</>;
}

export function Item({ it: raw }: { it: LessonItem }) {
  const { subjectId } = useContext(CoachCtx);
  const it = useMemo(() => supItem(raw), [raw]);
  const tag = <CiteTag c={it.citation} supplementary={it.supplementary} />;
  switch (it.kind) {
    case 'heading':
      return <h4 className="lesson-h">{say(it.text)}</h4>;
    case 'definition':
      return <dl className="lesson-item definition"><dt>{say(it.title)} {tag}</dt><dd><Marked text={it.text} /></dd></dl>;
    case 'formula':
    {
      const [f, ...rest] = it.text.split('\n');
      return (
        <div className="lesson-item">
          {it.title && <div className="lesson-label">{say(it.title)}</div>}
          {hasCut(f) ? <Printed text={f} no={it.note} /> : <div className="formula">{hasCut(it.text) ? f : it.text}</div>}
          {hasCut(it.text) && rest.length > 0 && <p className="lesson-p lesson-where"><Marked text={rest.join('\n')} /></p>}
          {tag}
        </div>
      );
    }
    case 'code':
      return <div className="lesson-item">{it.title && <div className="lesson-label">{it.title}</div>}<pre className="lesson-code">{it.text}</pre>{tag}</div>;
    case 'note':
      return <div className="lesson-item hint-bubble lesson-note"><strong>{say(it.title)}: </strong>{say(it.text)}</div>;
    case 'figure':
      return <LessonFigure it={it} />;
    case 'table':
      return <LessonTable it={it} tag={tag} />;
    case 'example':
      return (
        <div className="lesson-item">
          <div className="q-prompt"><strong>{say(it.title)}: </strong><Marked text={it.text} /> {tag}</div>
          {!!it.steps?.length && (
            <More show="Show the solution" hide="Hide the solution">
              {it.note && <div className="formula">{say(it.note)}</div>}
              <ol className="steps">{it.steps.map((s, i) => <li key={i} className="lesson-step"><Marked text={s} label /></li>)}</ol>
            </More>
          )}
        </div>
      );
    case 'list': {
      if (it.tag === 'notes') {
        const n = it.steps?.length ?? 0;
        return <div className="lesson-item"><More show={n === 1 ? 'Show the footnote' : `Show the ${n} footnotes`} hide={n === 1 ? 'Hide the footnote' : 'Hide the footnotes'}><ul className="lesson-notes">{it.steps?.map((s, i) => <li key={i}><Marked text={s} /></li>)}</ul></More></div>;
      }
      const points = (it.steps ?? []).map(pointOf);
      const lettered = points.length > 1 && points.every((p) => LETTERED.test(p.text));
      return (
        <div className="lesson-item">
          {it.title && <div className="lesson-label"><Marked text={it.title} /></div>}
          <ul className={`lesson-list ${lettered ? 'plain' : ''}`}>
            {points.map((p, i) => <li key={i} style={p.depth ? { marginLeft: p.depth * 20 } : undefined} className={p.depth ? 'deeper' : undefined}><Marked text={p.text} label /></li>)}
          </ul>
          {tag}
        </div>
      );
    }
    case 'steps': case 'summary': {
      const asks = it.tag === 'open' || !!it.more;
      return (
        <div className={`lesson-item ${it.kind === 'summary' ? 'lesson-summary' : ''}`}>
          {it.title && <div className="lesson-label">{say(it.title)}</div>}
          {(it.note || it.text) && <p className="small muted lesson-lead">{say(it.note ?? it.text)}</p>}
          <ol className={it.kind === 'steps' ? 'steps' : 'lesson-recap'}>
            {(it.steps ?? []).map((s, i) => <li key={i} className="lesson-step">{asks ? say(s) : <Marked text={s} label />}</li>)}
          </ol>
          {it.more && <More show="Show the answers" hide="Hide the answers">{say(it.more)}</More>}
          {it.tag === 'open' && !it.more && <AddFilesButton subjectId={subjectId} label="Add the answer key" className="btn sm" />}
          {tag}
        </div>
      );
    }
    default:
      if (it.tag === 'task') return <div className="lesson-item lesson-task"><div className="lesson-label">{say(it.title)}</div><Lines text={it.text} />{tag}</div>;
      return (
        <div className="lesson-item">
          {it.title && <div className="lesson-label">{say(it.title)}</div>}
          {it.text && <p className="lesson-p"><Marked text={it.text} /></p>}
          {it.more && <More show="Show the answers" hide="Hide the answers">{say(it.more)}</More>}
          {tag}
        </div>
      );
  }
}

const NUMBER = /^[\s\d.,:%₱$€+−–×/()<>≤≥~≈-]*\d[\s\d.,:%₱$€+−–×/()<>≤≥~≈-]*$/;
export function LessonTable({ it, tag }: { it: LessonItem; tag: ReactNode }) {
  const rows = it.rows ?? [];
  const head = it.head ? rows[0] : null;
  const body = head ? rows.slice(1) : rows;
  // a column of numbers is easier to compare when the numbers stand on the right
  const right = (rows[0] ?? []).map((_, c) => body.length > 1 && body.every((r) => !r[c] || NUMBER.test(r[c])) && body.some((r) => r[c]));
  return (
    <div className="lesson-item">
      {it.title && <div className="lesson-label">{say(it.title)}</div>}
      <div className="lesson-table" tabIndex={0} role="group" aria-label={letters(it.title) || 'Table'}>
        <table className="table">
          {head && <thead><tr>{head.map((c, i) => <th key={i} className={right[i] ? 'num' : undefined}>{say(c)}</th>)}</tr></thead>}
          <tbody>{body.map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k} className={right[k] ? 'num' : undefined}>{say(c)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {tag}
    </div>
  );
}

/** A picture from the file. It is drawn from the kept copy when it comes near the screen; a click shows it big. */
function LessonFigure({ it }: { it: LessonItem }) {
  const box = useRef<HTMLButtonElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const src = it.src ?? '';
  useEffect(() => {
    const at = parseSrc(src);
    const el = box.current;
    if (!at || !el) return;
    let live = true;
    setUrl(null); setError('');
    const io = new IntersectionObserver((seen) => {
      if (!seen.some((e) => e.isIntersecting)) return;
      io.disconnect();
      refUrl(at.documentId, at.ref, window.innerWidth * window.devicePixelRatio < 1100 ? 1000 : 1400)
        .then((u) => { if (live) setUrl(u); }, (e) => { if (live) setError(String(e?.message ?? e)); });
    }, { rootMargin: '500px' });
    io.observe(el);
    return () => { live = false; io.disconnect(); };
  }, [src]);
  if (!parseSrc(src)) return null;
  const name = letters(it.text) || 'Picture';
  return (
    <figure className="lesson-item lesson-figure">
      {error
        ? <div className="lf-missing small">{error}</div>
        : (
          <button ref={box} className={`lf-frame ${url ? '' : 'loading'}`} onClick={() => url && setOpen(true)} aria-label={`Show big: ${name}`}>
            {url ? <img src={url} alt={name} decoding="async" onError={() => setError('This picture could not be shown.')} /> : <span className="loader" aria-hidden />}
            {url && <span className="lf-zoom" aria-hidden>⤢</span>}
          </button>
        )}
      <figcaption>{say(it.text)} <CiteTag c={it.citation} /></figcaption>
      {open && url && <Lightbox src={src} url={url} name={name} onClose={() => setOpen(false)} />}
    </figure>
  );
}

function Lightbox({ src, url, name, onClose }: { src: string; url: string; name: string; onClose: () => void }) {
  const ref = useDialog<HTMLDivElement>(onClose);
  const [big, setBig] = useState(url);
  useEffect(() => {
    let live = true;
    const at = parseSrc(src);
    if (at) refUrl(at.documentId, at.ref, 2400).then((u) => { if (live) setBig(u); }, () => undefined);
    return () => { live = false; };
  }, [src]);
  return createPortal(
    <div ref={ref} tabIndex={-1} data-dialog className="lf-lightbox" role="dialog" aria-modal="true" aria-label={name} onClick={onClose}>
      <img src={big} alt={name} />
      <p>{name}</p>
      <button className="btn sm" onClick={onClose} autoFocus>Close</button>
    </div>, document.body);
}
