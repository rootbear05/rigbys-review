// Text of the student's files as it is shown everywhere: powers are raised, and symbols of a scanned book that no text
// recognition can read stand in the sentence as they are printed.
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { hasCut, plainCuts, splitCuts, type Cut } from '@/utils/cuts';
import { supify } from '@/utils/superscript';
import type { Crop } from '@/features/viewer/crops';
import './say.css';

type Crops = typeof import('@/features/viewer/crops');
let crops: Crops | null = null;
const loadCrops = async (): Promise<Crops> => (crops ??= await import('@/features/viewer/crops'));

/** pieces near the screen are drawn, the others wait */
const waiting = new WeakMap<Element, () => void>();
let watcher: IntersectionObserver | null = null;
function whenNear(el: Element, go: () => void): () => void {
  if (typeof IntersectionObserver === 'undefined') { go(); return () => undefined; }
  watcher ??= new IntersectionObserver((seen) => { for (const e of seen) if (e.isIntersecting) { watcher!.unobserve(e.target); waiting.get(e.target)?.(); waiting.delete(e.target); } }, { rootMargin: '700px' });
  waiting.set(el, go);
  watcher.observe(el);
  return () => { watcher?.unobserve(el); waiting.delete(el); };
}

export function CutOut({ cut }: { cut: Cut }) {
  const box = useRef<HTMLSpanElement>(null);
  const [crop, setCrop] = useState<Crop | null>(() => crops?.readyCrop(cut) ?? null);
  const [lost, setLost] = useState(!cut.doc);
  const key = `${cut.doc}:${cut.page}.${cut.x}.${cut.y}.${cut.w}.${cut.h}`;
  useEffect(() => {
    const el = box.current;
    if (!cut.doc || !el) return;
    const have = crops?.readyCrop(cut);
    if (have) { setCrop(have); return; }
    let live = true;
    setCrop(null); setLost(false);
    const stop = whenNear(el, () => { void loadCrops().then((m) => m.cropOf(cut)).then((c) => { if (live) setCrop(c); }, () => { if (live) setLost(true); }); });
    return () => { live = false; stop(); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (lost) return <span className="cut-lost" title="Read by the computer from the scanned page, so it may not be right.">{cut.guess || '…'}</span>;
  // the box of the finished piece can be a little wider, so that no letter is cut in half
  const { y, w, h } = crop ?? cut;
  const down = h - (cut.y + cut.base - y);
  const style: CSSProperties = { width: `${(w / cut.size).toFixed(3)}em`, aspectRatio: `${w.toFixed(1)} / ${h.toFixed(1)}`, verticalAlign: `${(-down / cut.size).toFixed(3)}em` };
  if (crop) { style.maskImage = `url(${crop.url})`; style.WebkitMaskImage = `url(${crop.url})`; }
  return <span ref={box} className={crop ? 'cut' : 'cut wait'} role="img" aria-label={cut.guess ? `formula: ${cut.guess}` : 'formula'} style={style} />;
}

/** S_z, E_F, v_group: a letter with a small name under the line */
const LOW = /(?<![\p{L}_])(\p{L})_([A-Za-z]{1,6})(?![\p{L}\p{N}_(])/gu;
function lowered(t: string): ReactNode {
  if (!t.includes('_')) return t;
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of t.matchAll(LOW)) { const i = m.index + m[1].length; out.push(t.slice(at, i), <sub key={i}>{m[2]}</sub>); at = i + 1 + m[2].length; }
  return at ? [...out, t.slice(at)] : t;
}

/** Text with its cut-outs, ready to be shown. */
export function say(text: string | null | undefined): ReactNode {
  if (!text) return text ?? '';
  const s = supify(text);
  return hasCut(s) ? splitCuts(s).map((p, i) => (typeof p === 'string' ? <Fragment key={i}>{lowered(p)}</Fragment> : <CutOut key={i} cut={p} />)) : lowered(s);
}
/** The same, with something done to the words (searched words or key terms marked). */
export function sayWith(text: string, words: (part: string, i: number) => ReactNode): ReactNode {
  return hasCut(text) ? splitCuts(text).map((p, i) => <Fragment key={i}>{typeof p === 'string' ? words(p, i) : <CutOut cut={p} />}</Fragment>) : words(text, 0);
}
/** For places that can only hold letters: titles, menus, placeholders. */
export const letters = (text: string | null | undefined): string => plainCuts(supify(text ?? ''));
