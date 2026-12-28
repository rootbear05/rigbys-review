// Natural-display math editor: powers show as superscripts and roots as √ boxes with slots to type in.
// Logic lives in services/mathInput.ts; this file only draws it and handles keys/clicks.
import { forwardRef, useImperativeHandle, useRef, useState, type KeyboardEvent, type MouseEvent as RMouseEvent, type ReactNode } from 'react';
import {
  mathType, mathBackspace, mathMove, mathSetCursor, mathInsertText, mathToText, DISPLAY,
  type MathState, type MRow, type MCursor,
} from '@/services/mathInput';
import './mathInput.css';

type Path = [number, number][];
const same = (a: Path, b: Path) => a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]);

function Row({ row, path, cur, focused, onPick, small }: {
  row: MRow; path: Path; cur: MCursor | null; focused: boolean; onPick: (path: Path, pos: number) => void; small?: boolean;
}) {
  const here = !!cur && same(cur.path, path);
  const caret = (i: number) => (here && focused && cur!.pos === i ? <span key={`c${i}`} className="mi-caret" aria-hidden /> : null);
  const out: ReactNode[] = [];
  row.forEach((it, i) => {
    out.push(caret(i));
    const pickAfter = (e: RMouseEvent) => { e.stopPropagation(); e.preventDefault(); onPick(path, i + 1); };
    if (typeof it === 'string') {
      out.push(<span key={i} className={`mi-tok ${/^[a-z]+\($/i.test(it) ? 'fn' : ''}`} onMouseDown={pickAfter}>{DISPLAY[it] ?? it}</span>);
    } else if (it.kind === 'pow') {
      out.push(
        <span key={i} className="mi-pow">
          <Row row={it.slots[0]} path={[...path, [i, 0]]} cur={cur} focused={focused} onPick={onPick} small={small} />
          <span className="mi-exp"><Row row={it.slots[1]} path={[...path, [i, 1]]} cur={cur} focused={focused} onPick={onPick} small /></span>
        </span>,
      );
    } else {
      const radSlot = it.kind === 'sqrt' ? 0 : 1;
      out.push(
        <span key={i} className="mi-root">
          {it.kind === 'root' && <span className="mi-idx"><Row row={it.slots[0]} path={[...path, [i, 0]]} cur={cur} focused={focused} onPick={onPick} small /></span>}
          <span className="mi-radic" aria-hidden>√</span>
          <span className="mi-rad"><Row row={it.slots[radSlot]} path={[...path, [i, radSlot]]} cur={cur} focused={focused} onPick={onPick} small={small} /></span>
        </span>,
      );
    }
  });
  out.push(caret(row.length));
  return (
    <span className={`mi-row ${row.length ? '' : 'empty'} ${here && focused ? 'active' : ''}`}
      onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); onPick(path, row.length); }}>
      {out}
    </span>
  );
}

/** Read-only rendering (history lists). */
export function MathView({ row }: { row: MRow }) {
  return <span className="mi-view" aria-label={mathToText(row)}><Row row={row} path={[]} cur={null} focused={false} onPick={() => {}} /></span>;
}

export const MathInput = forwardRef<HTMLDivElement, {
  value: MathState; onChange: (s: MathState) => void; onEnter?: () => void; onEscape?: () => void;
  placeholder?: string; className?: string; label: string; autoFocus?: boolean;
}>(function MathInput({ value, onChange, onEnter, onEscape, placeholder, className, label, autoFocus }, ref) {
  const [focused, setFocused] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => box.current!, []);
  const pick = (p: Path, pos: number) => { box.current?.focus(); onChange(mathSetCursor(value, p, pos)); };
  const key = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    let next: MathState | null = null;
    if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); onEnter?.(); return; }
    if (e.key === 'Escape') { if (onEscape) { e.preventDefault(); e.stopPropagation(); onEscape(); } return; }
    if (e.key === 'Backspace') next = mathBackspace(value);
    else if (e.key === 'Delete') { const m = mathMove(value, 1); next = m.cur.pos !== value.cur.pos || m.cur.path.length !== value.cur.path.length ? mathBackspace(m) : value; }
    else if (e.key === 'ArrowLeft') next = mathMove(value, -1);
    else if (e.key === 'ArrowRight' || (e.key === 'Tab' && value.cur.path.length)) next = mathMove(value, 1);
    else if (e.key === 'Home') next = mathSetCursor(value, [], 0);
    else if (e.key === 'End') next = mathSetCursor(value, [], value.row.length);
    else if (e.key.length === 1) next = mathType(value, e.key);
    if (next) { e.preventDefault(); e.stopPropagation(); onChange(next); }
  };
  return (
    <div ref={box} className={`math-input ${focused ? 'focused' : ''} ${className ?? ''}`} tabIndex={0} role="textbox" aria-label={label}
      aria-description={value.row.length ? mathToText(value.row) : undefined} autoFocus={autoFocus}
      onKeyDown={key} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onPaste={(e) => { e.preventDefault(); onChange(mathInsertText(value, e.clipboardData.getData('text').slice(0, 200))); }}
      onMouseDown={(e) => { (e.currentTarget as HTMLElement).focus(); if (e.target === e.currentTarget) { e.preventDefault(); onChange(mathSetCursor(value, [], value.row.length)); } }}>
      {!value.row.length && !focused && placeholder ? <span className="mi-placeholder">{placeholder}</span>
        : <Row row={value.row} path={[]} cur={value.cur} focused={focused} onPick={pick} />}
    </div>
  );
});
