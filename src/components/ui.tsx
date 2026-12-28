// Reusable UI primitives.
import { useEffect, useState, type ReactNode, type CSSProperties } from 'react';
import { create } from 'zustand';
import { on } from '@/services/events';
import { play } from '@/services/sound';
import { useDialog } from '@/hooks/useDialog';
import { clamp } from '@/utils';

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean }) {
  return (
    <label className="toggle" style={disabled ? { opacity: 0.5 } : undefined}>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => { play('click'); onChange(e.target.checked); }} />
      <span className="track" aria-hidden />
      {label && <span>{label}</span>}
    </label>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="muted small">{hint}</small>}
    </label>
  );
}

/** Like Field, for a group of buttons or several inputs (a click between them must not press the first one). */
export function Group({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="field" role="group" aria-label={label}>
      <span>{label}</span>
      {children}
      {hint && <small className="muted small">{hint}</small>}
    </div>
  );
}

export function Progress({ value, className = '', label }: { value: number; className?: string; label?: string }) {
  const v = clamp(value, 0, 1);
  return (
    <div className={`progress ${className}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} aria-label={label}>
      <span style={{ width: `${v * 100}%` }} />
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" className="tab" aria-selected={value === t.id} onClick={() => { play('click'); onChange(t.id); }}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="empty">
      <div>
        {icon}
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

export function Stat({ k, v, sub }: { k: string; v: ReactNode; sub?: ReactNode }) {
  return (
    <div className="stat">
      <div className="k">{k}</div>
      <div className="v">{v}</div>
      {sub && <div className="small muted">{sub}</div>}
    </div>
  );
}

// ---------------- Toasts ----------------
interface Toast { id: number; title: string; body?: string; kind: string }
const useToasts = create<{ toasts: Toast[]; push: (t: Omit<Toast, 'id'>) => void; remove: (id: number) => void }>((set, get) => ({
  toasts: [],
  push: (t) => {
    const id = Date.now() + Math.random();
    set({ toasts: [...get().toasts.slice(-3), { ...t, id }] });
    setTimeout(() => get().remove(id), t.kind === 'achievement' ? 6000 : 4000);
  },
  remove: (id) => set({ toasts: get().toasts.filter((x) => x.id !== id) }),
}));

export function toast(title: string, body?: string, kind: 'info' | 'reward' | 'achievement' | 'warning' | 'error' = 'info') {
  useToasts.getState().push({ title, body, kind });
}

export function Toaster() {
  const { toasts, remove } = useToasts();
  useEffect(() => on('toast', (t) => toast(t.title, t.body, t.kind ?? 'info')), []);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} onClick={() => remove(t.id)} role="status">
          <strong>{t.title}</strong>
          {t.body && <div className="small">{t.body}</div>}
        </div>
      ))}
    </div>
  );
}

// ---------------- Dialogs (confirm / prompt / alert) ----------------
interface DialogReq {
  id: number;
  kind: 'confirm' | 'prompt' | 'alert';
  title: string;
  message: ReactNode;
  defaultValue?: string;
  okLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  /** the safe button has the focus, so Enter does not say yes by accident */
  careful?: boolean;
  /** hide what is typed */
  secret?: boolean;
  resolve: (v: any) => void;
}
let dialogId = 1;
const useDialogs = create<{ queue: DialogReq[]; push: (d: Omit<DialogReq, 'id'>) => void; pop: () => void }>((set, get) => ({
  queue: [],
  push: (d) => set({ queue: [...get().queue, { ...d, id: dialogId++ }] }),
  pop: () => set({ queue: get().queue.slice(1) }),
}));

export function confirmDialog(title: string, message: ReactNode, opts: { okLabel?: string; cancelLabel?: string; danger?: boolean; careful?: boolean } = {}): Promise<boolean> {
  return new Promise((resolve) => useDialogs.getState().push({ kind: 'confirm', title, message, resolve, ...opts }));
}
export function promptDialog(title: string, message: ReactNode, defaultValue = '', opts: { okLabel?: string; secret?: boolean } = {}): Promise<string | null> {
  return new Promise((resolve) => useDialogs.getState().push({ kind: 'prompt', title, message, defaultValue, resolve, ...opts }));
}
export function alertDialog(title: string, message: ReactNode): Promise<void> {
  return new Promise((resolve) => useDialogs.getState().push({ kind: 'alert', title, message, resolve }));
}

export function DialogHost() {
  const { queue, pop } = useDialogs();
  const d = queue[0];
  return d ? <DialogBox key={d.id} d={d} done={(v) => { d.resolve(v); pop(); }} /> : null;
}

function DialogBox({ d, done }: { d: DialogReq; done: (v: any) => void }) {
  const [value, setValue] = useState(d.defaultValue ?? '');
  const cancel = () => done(d.kind === 'confirm' ? false : null);
  const ref = useDialog<HTMLDivElement>(cancel);
  return (
    <div className="modal-backdrop">
      <div ref={ref} tabIndex={-1} data-dialog className="modal" role="alertdialog" aria-modal="true" aria-label={d.title}>
        <div className="win-titlebar"><span className="win-title">{d.title}</span></div>
        <div className="modal-body">
          <div>{d.message}</div>
          {d.kind === 'prompt' && (
            <input className="input mt" type={d.secret ? 'password' : 'text'} autoComplete="off" autoFocus aria-label={d.title} value={value} onChange={(e) => setValue(e.target.value)}
              onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === 'Enter') done(value); }} />
          )}
        </div>
        <div className="modal-actions">
          {d.kind !== 'alert' && <button className="btn" autoFocus={d.careful} data-first={d.careful || undefined} onClick={cancel}>{d.cancelLabel ?? 'Cancel'}</button>}
          <button className={`btn ${d.danger ? 'danger' : 'primary'}`} autoFocus={d.kind !== 'prompt' && !d.careful} data-first={(d.kind !== 'prompt' && !d.careful) || undefined}
            onClick={() => done(d.kind === 'prompt' ? value : true)}>
            {d.okLabel ?? 'OK'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- Draggable helper ----------------
export function useDrag(onMove: (dx: number, dy: number) => void, onEnd?: () => void) {
  return (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const startX = e.clientX, startY = e.clientY;
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture?.(e.pointerId);
    let last = { x: startX, y: startY };
    const move = (ev: PointerEvent) => {
      onMove(ev.clientX - last.x, ev.clientY - last.y);
      last = { x: ev.clientX, y: ev.clientY };
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      onEnd?.();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
}

export function Swatch({ color, size = 18, style }: { color: string; size?: number; style?: CSSProperties }) {
  return <span style={{ display: 'inline-block', width: size, height: size, background: color, border: '2px solid var(--c-outline)', borderRadius: 3, ...style }} />;
}
