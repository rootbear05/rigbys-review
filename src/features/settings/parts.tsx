import type { ReactNode } from 'react';
import { Field } from '@/components/ui';

export function Section({ title, children, hint }: { title: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <section className="set-section">
      <h3 className="set-h">{title}</h3>
      {hint && <p className="small muted" style={{ marginTop: -4 }}>{hint}</p>}
      <div className="col" style={{ gap: 10 }}>{children}</div>
    </section>
  );
}

export function Range({ label, value, min, max, step, onChange, fmt = (v: number) => String(v) }: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt?: (v: number) => string;
}) {
  return (
    <Field label={`${label}: ${fmt(value)}`}>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} aria-label={label} />
    </Field>
  );
}

/** a row of choices where exactly one is on */
export function Choice<T extends string>({ options, value, onPick }: { options: { id: T; label: string }[]; value: string; onPick: (v: T) => void }) {
  return <div className="row wrap">{options.map((o) => <button key={o.id} type="button" className="chip" aria-pressed={value === o.id} onClick={() => onPick(o.id)}>{o.label}</button>)}</div>;
}
