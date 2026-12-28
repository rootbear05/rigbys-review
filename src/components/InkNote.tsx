// A note you can type in AND draw on: the text and the drawing share one scrolling page.
// Type mode edits the text; Pen, Highlighter and Eraser draw on a transparent layer over it.
// The drawing is saved as vector strokes (JSON) in content coordinates, so it stays put while you scroll.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { play } from '@/services/sound';
import { confirmDialog } from '@/components/ui';

export interface Stroke { c: string; w: number; a?: number; e?: 1; p: number[] }
type Tool = 'type' | 'pen' | 'hl' | 'erase';

const PENS = ['#2f3b2a', '#c0392b', '#2c6fbb', '#2e8b57', '#8e44ad'];
const HIGHLIGHT = '#f2c200';

export function parseInk(ink: string | null | undefined): Stroke[] {
  if (!ink) return [];
  try { const v = JSON.parse(ink); return Array.isArray(v) ? v : []; } catch { return []; }
}

function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke) {
  const p = s.p;
  if (p.length < 2) return;
  ctx.save();
  ctx.globalCompositeOperation = s.e ? 'destination-out' : 'source-over';
  ctx.globalAlpha = s.e ? 1 : s.a ?? 1;
  ctx.strokeStyle = s.c;
  ctx.fillStyle = s.c;
  ctx.lineWidth = s.w;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (p.length === 2) {
    ctx.beginPath(); ctx.arc(p[0], p[1], s.w / 2, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    // smooth with midpoints
    for (let i = 2; i < p.length - 2; i += 2) {
      const mx = (p[i] + p[i + 2]) / 2, my = (p[i + 1] + p[i + 3]) / 2;
      ctx.quadraticCurveTo(p[i], p[i + 1], mx, my);
    }
    ctx.lineTo(p[p.length - 2], p[p.length - 1]);
    ctx.stroke();
  }
  ctx.restore();
}

export function InkNote({ body, ink, onChange, placeholder = 'Type here, or pick the pen to draw…', compact = false, label = 'Note' }: {
  body: string;
  ink: string;
  onChange: (patch: { body?: string; ink?: string }) => void;
  placeholder?: string;
  compact?: boolean;
  label?: string;
}) {
  const [tool, setTool] = useState<Tool>('type');
  const [color, setColor] = useState(PENS[0]);
  const [size, setSize] = useState(3);
  const [strokes, setStrokes] = useState<Stroke[]>(() => parseInk(ink));
  const surface = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef<Stroke | null>(null);
  const [dims, setDims] = useState({ w: 0, h: 0 });

  // a different note was loaded
  const lastInk = useRef(ink);
  useEffect(() => {
    if (ink !== lastInk.current) { lastInk.current = ink; setStrokes(parseInk(ink)); }
  }, [ink]);

  // the textarea grows with its text so text and drawing scroll together
  const measure = useCallback(() => {
    const s = surface.current, t = text.current;
    if (!s || !t) return;
    t.style.height = 'auto';
    const maxY = strokes.reduce((m, st) => { for (let i = 1; i < st.p.length; i += 2) m = Math.max(m, st.p[i] + st.w); return m; }, 0);
    const h = Math.max(s.clientHeight, t.scrollHeight, Math.ceil(maxY) + 24);
    t.style.height = `${h}px`;
    setDims((d) => (d.w === s.clientWidth && d.h === h ? d : { w: s.clientWidth, h }));
  }, [strokes]);
  useLayoutEffect(() => { measure(); }, [body, measure]);
  useEffect(() => {
    const s = surface.current;
    if (!s) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(s);
    return () => ro.disconnect();
  }, [measure]);

  // redraw everything
  useEffect(() => {
    const c = canvas.current;
    if (!c || !dims.w) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(dims.w * dpr); c.height = Math.round(dims.h * dpr);
    c.style.width = `${dims.w}px`; c.style.height = `${dims.h}px`;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, dims.w, dims.h);
    strokes.forEach((s) => drawStroke(ctx, s));
  }, [strokes, dims]);

  const commit = (next: Stroke[]) => {
    setStrokes(next);
    const json = next.length ? JSON.stringify(next) : '';
    lastInk.current = json;
    onChange({ ink: json });
  };

  const point = (e: React.PointerEvent) => {
    const r = surface.current!.getBoundingClientRect();
    return [Math.round((e.clientX - r.left + surface.current!.scrollLeft) * 10) / 10, Math.round((e.clientY - r.top + surface.current!.scrollTop) * 10) / 10];
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool === 'type') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = point(e);
    live.current = tool === 'erase' ? { c: '#000', w: size * 6, e: 1, p: [x, y] }
      : tool === 'hl' ? { c: HIGHLIGHT, w: size * 5, a: 0.35, p: [x, y] }
      : { c: color, w: size, p: [x, y] };
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = live.current;
    if (!s) return;
    const [x, y] = point(e);
    const n = s.p.length;
    if (Math.hypot(x - s.p[n - 2], y - s.p[n - 1]) < 1.5) return;
    s.p.push(x, y);
    const ctx = canvas.current?.getContext('2d');
    if (ctx) drawStroke(ctx, { ...s, p: s.p.slice(-6) });
  };
  const up = () => {
    const s = live.current;
    live.current = null;
    if (s) commit([...strokes, s]);
  };

  const undo = () => { if (strokes.length) { play('click'); commit(strokes.slice(0, -1)); } };
  const clear = async () => {
    if (!strokes.length) return;
    if (await confirmDialog('Clear drawing?', 'The drawing on this note is removed. The text stays.', { danger: true, okLabel: 'Clear' })) { play('click'); commit([]); }
  };

  const tools: [Tool, string, string][] = [['type', 'Aa', 'Type'], ['pen', '✎', 'Pen'], ['hl', '▮', 'Highlighter'], ['erase', '⌫', 'Eraser']];
  return (
    <div className={`ink-note ${compact ? 'compact' : ''} tool-${tool}`}>
      <div className="ink-tools" role="toolbar" aria-label="Note tools">
        {tools.map(([id, glyph, name]) => (
          <button key={id} className={`ink-tool ${tool === id ? 'on' : ''}`} aria-pressed={tool === id} title={name} aria-label={name}
            onClick={() => { setTool(id); if (id === 'type') setTimeout(() => text.current?.focus(), 0); }}>{glyph}</button>
        ))}
        {tool === 'pen' && (
          <span className="ink-colors">
            {PENS.map((c) => <button key={c} className={`ink-color ${color === c ? 'on' : ''}`} style={{ background: c }} aria-label={`Color ${c}`} onClick={() => setColor(c)} />)}
          </span>
        )}
        {tool !== 'type' && (
          <select className="ink-size" value={size} onChange={(e) => setSize(+e.target.value)} aria-label="Pen size">
            <option value={2}>Fine</option><option value={3}>Medium</option><option value={5}>Bold</option>
          </select>
        )}
        <span className="grow" />
        <button className="ink-tool" onClick={undo} disabled={!strokes.length} title="Undo last stroke" aria-label="Undo last stroke">↶</button>
        {!compact && <button className="ink-tool" onClick={clear} disabled={!strokes.length} title="Clear drawing" aria-label="Clear drawing">✕</button>}
      </div>
      <div className="ink-surface" ref={surface}>
        <textarea ref={text} className="ink-text" value={body} placeholder={placeholder} aria-label={label}
          onChange={(e) => onChange({ body: e.target.value })} readOnly={tool !== 'type'} tabIndex={tool === 'type' ? 0 : -1} />
        <canvas ref={canvas} className="ink-canvas" aria-hidden
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      </div>
    </div>
  );
}
