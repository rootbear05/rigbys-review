// Solvers › Your formulas: every formula the reader found in the student's files, solved for any of its letters.
import { useState } from 'react';
import type { SolverResult, Topic } from '@/types';
import { Empty, Field } from '@/components/ui';
import { AddFilesButton } from '@/components/AddFiles';
import { listAllTopics, listSubjects } from '@/database/repos/subjects';
import { equationOf, solveFormula, type Formula } from '@/features/reviewer/formulas';
import { parseNumber } from '@/features/practice/evaluate';
import { useDbQuery } from '@/hooks/useDb';
import { play } from '@/services/sound';
import { unlockAchievement } from '@/services/rewards';
import { markActivity } from '@/stores/timerStore';
import { openApp } from '@/stores/shellStore';
import { upFirst } from '@/features/reviewer/language';
import { supify } from '@/utils/superscript';
import { SolverOutput } from './SolverOutput';

export interface OwnFormula { f: Formula; topic: Topic; subject: string }

/** one entry for each formula, although it can stand in several files */
export function ownFormulas(): OwnFormula[] {
  const names = new Map(listSubjects().map((s) => [s.id, s.name]));
  const seen = new Set<string>();
  return listAllTopics().flatMap((topic) => (topic.extras.formulas ?? []).filter((f) => !seen.has(f.text) && !!seen.add(f.text) && !!equationOf(f)).map((f) => ({ f, topic, subject: names.get(topic.subject_id) ?? '' })));
}
const titleOf = (f: Formula) => (f.name && f.name !== f.text ? upFirst(f.name) : f.text);

export function OwnFormulas({ first }: { first?: string }) {
  const list = useDbQuery(() => ownFormulas(), []);
  const [find, setFind] = useState('');
  const [picked, setPicked] = useState<string | undefined>(first);
  if (!list.length) {
    return (
      <Empty title="No formulas yet">
        <p className="no-files-text">When a file has formulas, like “F = ma” or “Density = mass ÷ volume”, they show up here. Type what you know and get the rest, step by step.</p>
        <AddFilesButton />
      </Empty>
    );
  }
  const q = find.trim().toLowerCase();
  const shown = q ? list.filter((x) => `${x.f.name} ${x.f.text} ${x.topic.name} ${x.f.vars.map((v) => v.name ?? '').join(' ')}`.toLowerCase().includes(q)) : list;
  const sel = shown.find((x) => x.f.text === picked) ?? shown[0];
  const many = new Set(list.map((x) => x.subject)).size > 1;
  // three formulas under one heading are told apart by what they say
  const names = list.map((x) => titleOf(x.f));
  const shared = new Set(names.filter((n, i) => names.indexOf(n) !== i));
  const label = (f: Formula) => supify(shared.has(titleOf(f)) ? f.text : titleOf(f));
  return (
    <div className="split" style={{ flex: 1, minHeight: 0 }}>
      <div className="phone-pick"><select className="input" aria-label="Formula" value={sel?.f.text} onChange={(e) => { setFind(''); setPicked(e.target.value); }}>{list.map((x) => <option key={x.f.text} value={x.f.text}>{label(x.f)}</option>)}</select></div>
      <aside className="side">
        {list.length > 8 && <input className="input mb" type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a formula" aria-label="Find a formula" />}
        <ul className="list">
          {shown.map((x) => (
            <li key={x.f.text}><button className="list-item solver-pick" aria-current={x === sel || undefined} onClick={() => setPicked(x.f.text)}><span>{label(x.f)}</span><span className="tiny muted">{[...new Set([...(shared.has(titleOf(x.f)) ? [titleOf(x.f)] : []), x.topic.name, ...(many ? [x.subject] : [])])].join(' · ')}</span></button></li>
          ))}
        </ul>
        {!shown.length && <p className="small muted">No formula fits “{find}”.</p>}
      </aside>
      <section className="main">{sel && <FormulaForm key={sel.f.text} own={sel} />}</section>
    </div>
  );
}

function FormulaForm({ own: { f, topic } }: { own: OwnFormula }) {
  const free = f.vars.filter((v) => v.fixed === undefined);
  const [want, setWant] = useState((free[0] ?? f.vars[0]).id);
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(f.vars.map((v) => [v.id, v.fixed !== undefined ? String(v.fixed) : ''])));
  const [res, setRes] = useState<SolverResult | null>(null);
  const nameOf = (v: Formula['vars'][number]) => (v.name && v.name.toLowerCase() !== v.id.toLowerCase() ? `${v.id}, ${v.name}` : v.id);
  const run = () => {
    markActivity();
    const given: Record<string, number> = {};
    for (const v of f.vars) if (v.id !== want) { const n = parseNumber(vals[v.id] ?? ''); if (Number.isFinite(n)) given[v.id] = n as number; }
    const r = solveFormula(f, want, given);
    setRes(r);
    if (r.ok) { play('hint'); unlockAchievement('solver_used'); } else play('error');
  };
  return (
    <div className="col" style={{ maxWidth: 760 }}>
      <h2 className="pixel" style={{ margin: 0 }}>{supify(titleOf(f))}</h2>
      {titleOf(f) !== f.text && <div className="formula">{supify(f.text)}</div>}
      <div className="small muted">From <button className="link" onClick={() => openApp('study', { subjectId: topic.subject_id, topicId: topic.id, tab: 'teach' })}>{topic.name}</button></div>
      <Field label="I am looking for">
        <select className="input" value={want} onChange={(e) => { setWant(e.target.value); setRes(null); }}>{f.vars.map((v) => <option key={v.id} value={v.id}>{nameOf(v)}</option>)}</select>
      </Field>
      <div className="grid two" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } }}>
        {f.vars.filter((v) => v.id !== want).map((v) => (
          <Field key={v.id} label={`${nameOf(v)}${v.unit ? ` (${v.unit})` : ''}`} hint={v.fixed !== undefined ? 'The value from your file.' : undefined}>
            <input className="input mono" inputMode="decimal" value={vals[v.id] ?? ''} onChange={(e) => setVals({ ...vals, [v.id]: e.target.value })} />
          </Field>
        ))}
      </div>
      <div className="row"><button className="btn primary" onClick={run}>Solve step by step</button><button className="btn ghost" onClick={() => { setVals(Object.fromEntries(f.vars.map((v) => [v.id, v.fixed !== undefined ? String(v.fixed) : '']))); setRes(null); }}>Clear</button></div>
      {res && <SolverOutput r={res} />}
    </div>
  );
}
