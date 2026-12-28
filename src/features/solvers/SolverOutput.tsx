import { Fragment } from 'react';
import type { SolverResult } from '@/types';
import { say } from '@/components/Say';

/** What is given, the formula, every step, and the answer. */
export function SolverOutput({ r }: { r: SolverResult }) {
  if (!r.ok) return <div className="feedback no"><strong className="pixel">Can’t solve that yet</strong><div className="small">{r.error}</div></div>;
  return (
    <div className="solver-out col">
      <div className="card">
        <div className="card-header">Given</div>
        <div className="given">{r.given.map((g, i) => <Fragment key={i}><span className="muted">{g.label}</span><span className="mono">{say(g.value)}</span></Fragment>)}</div>
        <div className="mt small"><strong>Find:</strong> {r.unknown}</div>
        {r.formula && <div className="formula mt">{say(r.formula)}</div>}
      </div>
      <ol className="steps">
        {r.steps.map((s, i) => (
          <li key={i}>
            <strong className="pixel">{s.title}</strong>
            {s.detail && <div className="small muted">{say(s.detail)}</div>}
            {s.math && <div className="mono small" style={{ whiteSpace: 'pre-wrap', marginTop: 2 }}>{say(s.math)}</div>}
          </li>
        ))}
      </ol>
      <div className="answer">{say(r.answer)}</div>
    </div>
  );
}
