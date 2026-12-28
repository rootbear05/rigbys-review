// Shows a question of any kind, takes the answer, checks it, and explains: feedback, hints one by one, the worked
// solution, and the page it comes from.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { EvalResult, Question, ProblemData, MCData, MTFData, EnumerationData, IdentificationData, MatchingData, FillBlankData, ShortAnswerData, Hint } from '@/types';
import { QUESTION_TYPE_LABELS } from '@/types';
import { evaluateAnswer, expectedText, type Response } from './evaluate';
import { emit } from '@/services/events';
import { play, answerSound } from '@/services/sound';
import { plural, shuffle } from '@/utils';
import { markActivity } from '@/stores/timerStore';
import { PageTag } from '@/features/viewer/PageTag';
import { supQuestion } from '@/utils/superscript';
import { shownLength } from '@/utils/cuts';
import { letters, say } from '@/components/Say';
import './practice.css';

export interface AnswerMeta { hintsUsed: number; revealed: boolean; ms: number; response: Response }

interface Props {
  q: Question;
  onAnswered: (r: EvalResult, meta: AnswerMeta) => void;
  /** offers "My answer was right" when a typed answer was marked wrong */
  onAccept?: () => void;
  hints?: boolean;
  allowReveal?: boolean;
  /** games: the parent shows the answer */
  hideFeedback?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  /** 1–6 or A–F choose, T/F answer, Enter checks, H gives a hint */
  keys?: boolean;
}

export const HINT_LABEL: Record<Hint['level'], string> = {
  small: 'Small hint', concept: 'Concept', formula: 'Formula', step: 'Next step', full: 'Full solution',
};

export function genericHints(q: Question): Hint[] {
  const d: any = q.data;
  if (q.type === 'problem_solving' && (d as ProblemData).hints?.length) return (d as ProblemData).hints!;
  const hs: Hint[] = [];
  switch (q.type) {
    case 'multiple_choice': {
      const m = d as MCData;
      const wrong = m.choices.filter((_, i) => i !== m.answer);
      if (wrong.length > 1) hs.push({ level: 'small', text: `It is not “${wrong[0]}”.` });
      if (wrong.length > 2) hs.push({ level: 'small', text: `It is not “${wrong[1]}” either.` });
      break;
    }
    case 'identification': {
      const a = (d as IdentificationData).answer;
      hs.push({ level: 'small', text: `The answer has ${plural(a.trim().split(/\s+/).length, 'word')} and starts with “${[...a][0]}”.` });
      if (a.length > 3) hs.push({ level: 'small', text: `It begins with “${a.slice(0, Math.ceil(a.length / 3))}…”` });
      break;
    }
    case 'fill_blank': {
      const b = (d as FillBlankData).blanks.map((x) => x[0]).filter(Boolean);
      if (b.length) hs.push({ level: 'small', text: b.length === 1 ? `The missing word starts with “${[...b[0]][0]}”.` : `The blanks start with ${b.map((x) => `“${[...x][0]}”`).join(', ')}.` });
      break;
    }
    case 'enumeration': {
      const e = d as EnumerationData;
      hs.push({ level: 'small', text: `There ${e.answers.length === 1 ? 'is one item' : `are ${e.answers.length} items`}.${e.answers.length > 1 ? ` ${e.ordered ? 'The first' : 'One'} is “${e.answers[0]}”.` : ''}` });
      break;
    }
    case 'matching': {
      const m = d as MatchingData;
      if (m.left.length > 2) hs.push({ level: 'small', text: `“${m.left[0]}” goes with “${m.right[m.pairs[0]]}”.` });
      break;
    }
    case 'short_answer': {
      const k = (d as ShortAnswerData).keywords;
      if (k.length > 1) hs.push({ level: 'small', text: `Think of ${plural(k.length, 'key idea')}. One of them: ${k[0]}.` });
      break;
    }
    default:
  }
  if (q.formula) hs.push({ level: 'formula', text: q.formula });
  if (q.explanation) hs.push({ level: 'full', text: q.explanation });
  return hs;
}

/** where the question comes from: a page of a file, a method with new numbers, or what the student wrote */
export function SourceCite({ q }: { q: Question }) {
  if (q.origin === 'generated') return <span className="cite supp" title="Made by the app with the method of this topic. It is not from your file.">New numbers</span>;
  if (q.source_document_id) return <PageTag documentId={q.source_document_id} page={q.source_page} />;
  return q.source_label ? <span className="cite"><span className="cite-text">{q.source_label}</span></span> : null;
}

/** what was answered, for the review at the end */
export function responseText(q: Question, r: Response): string {
  switch (r.kind) {
    case 'choice': return (q.data as MCData).choices?.[r.index] ?? '';
    case 'bool': return r.value ? 'True' : `False${r.correction?.trim() ? ` — ${r.correction.trim()}` : ''}`;
    case 'list': return r.values.map((v) => v.trim()).filter(Boolean).join(', ');
    case 'pairs': return (q.data as MatchingData).left.map((l, i) => { const p = r.pairs[i]; return `${l} → ${p === null || p === undefined ? '…' : (q.data as MatchingData).right[p]}`; }).join('; ');
    default: return r.value.trim();
  }
}

const TYPED = new Set<Question['type']>(['identification', 'enumeration', 'fill_blank', 'short_answer', 'modified_true_false']);

/** Another question starts with a clean slate. */
export function QuestionView(p: Props) {
  return <Asked key={`${p.q.id}|${p.q.prompt}`} {...p} />;
}

function Asked({ q, onAnswered, onAccept, hints = true, allowReveal = true, hideFeedback, disabled, autoFocus = true, keys = true }: Props) {
  const d: any = q.data;
  const p = d as ProblemData;
  const enumData = d as EnumerationData;
  const fields = q.type === 'enumeration' ? enumData.minRequired ?? enumData.answers.length : q.type === 'fill_blank' ? (d as FillBlankData).blanks.length : 0;
  const [result, setResult] = useState<EvalResult | null>(null);
  const [given, setGiven] = useState<Response | null>(null);
  const [hintIdx, setHintIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [text, setText] = useState('');
  const [choice, setChoice] = useState<number | null>(null);
  const [bool, setBool] = useState<boolean | null>(null);
  const [correction, setCorrection] = useState('');
  const [list, setList] = useState<string[]>(() => Array(fields).fill(''));
  const [pairs, setPairs] = useState<(number | null)[]>(() => (q.type === 'matching' ? Array((d as MatchingData).left.length).fill(null) : []));
  const [started] = useState(() => Date.now());
  const root = useRef<HTMLDivElement>(null);
  const firstInput = useRef<HTMLElement | null>(null);
  const hintList = useMemo(() => genericHints(q), [q]);
  const matchingRight = useMemo(() => (q.type === 'matching' ? shuffle((d as MatchingData).right.map((r, i) => ({ r, i }))) : []), []); // eslint-disable-line react-hooks/exhaustive-deps
  const locked = !!result || !!disabled;

  useEffect(() => {
    if (!autoFocus) return;
    const t = setTimeout(() => firstInput.current?.focus({ preventScroll: true }), 50);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const response = (): Response | null => {
    switch (q.type) {
      case 'multiple_choice': return choice === null ? null : { kind: 'choice', index: choice };
      case 'true_false': return bool === null ? null : { kind: 'bool', value: bool };
      case 'modified_true_false': return bool === null ? null : { kind: 'bool', value: bool, correction };
      case 'enumeration': case 'fill_blank': return list.some((v) => v.trim()) ? { kind: 'list', values: list } : null;
      case 'matching': return pairs.every((x) => x !== null) ? { kind: 'pairs', pairs } : null;
      default: return text.trim() ? { kind: 'text', value: text } : null;
    }
  };

  const submit = (reveal = false) => {
    if (locked) return;
    const r = reveal ? null : response();
    if (!r && !reveal) return;
    markActivity();
    const res: EvalResult = r ? evaluateAnswer(q, r) : { correct: false, score: 0, feedback: 'Answer shown.', expected: expectedText(q) };
    setRevealed(reveal); setGiven(r); setResult(res);
    // the solution of a matching set is the filled-in set
    if (reveal && q.type === 'matching') setPairs([...(d as MatchingData).pairs]);
    if (!hideFeedback && !reveal) answerSound(res);
    onAnswered(res, { hintsUsed: hintIdx, revealed: reveal, ms: Date.now() - started, response: r ?? { kind: 'text', value: '' } });
  };
  const showHint = () => {
    if (locked || hintIdx >= hintList.length) return;
    setHintIdx(hintIdx + 1);
    play('hint');
    emit('companion', { event: 'hint' });
  };
  const choose = (i: number) => { if (locked) return; setChoice(i); play('click'); };
  const judge = (v: boolean) => { if (locked) return; setBool(v); play('click'); };

  const act = useRef<(e: KeyboardEvent) => void>(() => undefined);
  act.current = (e) => {
    const el = e.target as HTMLElement, view = root.current;
    if (!view || locked || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[data-dialog], .modal-backdrop')) return;
    // only while nothing else on the screen has the keyboard
    if (el !== document.body && !el.contains(view) && !view.contains(el)) return;
    if (/^(?:INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'enter') {
      if (el.tagName === 'BUTTON' && !(el.matches('.choice, .tf') && response() && (el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-pressed') === 'true'))) return;
      e.preventDefault(); submit(); return;
    }
    if (k === 'h' && hints) { e.preventDefault(); showHint(); return; }
    if (q.type === 'multiple_choice') {
      const i = k.length === 1 ? Math.max('123456'.indexOf(k), 'abcdef'.indexOf(k)) : -1;
      if (i >= 0 && i < (d as MCData).choices.length) { e.preventDefault(); choose(i); }
    } else if (q.type === 'true_false' || q.type === 'modified_true_false') {
      if (k === 't' || k === '1') { e.preventDefault(); judge(true); } else if (k === 'f' || k === '2') { e.preventDefault(); judge(false); }
    }
  };
  useEffect(() => {
    if (!keys) return;
    const h = (e: KeyboardEvent) => act.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [keys]);

  /** Enter goes to the next empty field, and checks when all are filled */
  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || (e.target as HTMLElement).tagName !== 'INPUT') return;
    e.preventDefault();
    const boxes = [...(root.current?.querySelectorAll<HTMLInputElement>('.q-fields input') ?? [])];
    const at = boxes.indexOf(e.target as HTMLInputElement);
    const next = at < 0 || !boxes[at].value.trim() ? undefined : [...boxes.slice(at + 1), ...boxes.slice(0, at)].find((b) => !b.value.trim());
    if (next) next.focus(); else submit();
  };

  const accept = () => {
    if (!result) return;
    setResult({ ...result, correct: true, score: 1, feedback: 'Counted as right.' });
    play('correct');
    onAccept?.();
  };
  const canAccept = !!onAccept && !!result && !result.correct && !revealed && !!given && (TYPED.has(q.type) || (q.type === 'problem_solving' && p.answerKind !== 'number'));
  const mark = (ok: boolean) => (result && !hideFeedback ? (ok ? 'ok' : 'bad') : '');

  return (
    <div className="qview col" ref={root} onKeyDown={onEnter}>
      <div className="row wrap" style={{ gap: 6 }}>
        <span className="badge">{QUESTION_TYPE_LABELS[q.type]}</span>
        <span className={`badge ${q.difficulty === 'hard' ? 'bad' : q.difficulty === 'medium' ? 'warn' : 'good'}`}>{q.difficulty}</span>
        <SourceCite q={q} />
      </div>
      <Prompt q={q} />

      {q.type === 'multiple_choice' && (
        <div className="col" role="radiogroup" aria-label="Choices">
          {(d as MCData).choices.map((c, i) => {
            const state = result && !hideFeedback ? (i === (d as MCData).answer ? 'right' : i === choice ? 'wrong' : '') : '';
            return (
              <button key={i} role="radio" aria-checked={choice === i} disabled={locked} className={`choice ${choice === i ? 'picked' : ''} ${state}`} onClick={() => choose(i)}>
                <span className="choice-key">{String.fromCharCode(65 + i)}</span><span className="choice-text">{say(c)}</span>
              </button>
            );
          })}
        </div>
      )}
      {(q.type === 'true_false' || q.type === 'modified_true_false') && (
        <div className="col">
          <div className="row">
            {[true, false].map((v) => {
              const state = result && !hideFeedback ? (v === (d as { answer: boolean }).answer ? 'right' : bool === v ? 'wrong' : '') : bool === v ? 'primary' : '';
              return <button key={String(v)} className={`btn lg tf ${state}`} disabled={locked} aria-pressed={bool === v} onClick={() => judge(v)}>{v ? 'True' : 'False'}</button>;
            })}
          </div>
          {q.type === 'modified_true_false' && bool === false && (
            <input ref={(el) => { if (el && !firstInput.current) { firstInput.current = el; el.focus(); } }} className={`input ${mark(!!result?.correct)}`} placeholder={`Instead of “${letters((d as MTFData).underlined)}”…`} aria-label={`The right word instead of ${letters((d as MTFData).underlined)}`} value={correction} disabled={locked} onChange={(e) => setCorrection(e.target.value)} />
          )}
        </div>
      )}
      {(q.type === 'identification' || q.type === 'problem_solving') && (
        <div className="col">
          <input ref={(el) => { firstInput.current = el; }} className={`input ${p.answerKind === 'expression' || p.answerKind === 'number' ? 'mono' : ''} ${mark(!!result?.correct)}`}
            value={text} disabled={locked} onChange={(e) => setText(e.target.value)} autoComplete="off" spellCheck={false}
            placeholder={q.type === 'problem_solving' ? (p.answerKind === 'number' ? `Number${p.unit ? ` (${p.unit})` : ''}, for example 2.45 or 1.8e-5` : p.answerKind === 'expression' ? 'Expression, for example 6x^2 - 2x + 1' : 'Answer') : 'Type the term'}
            aria-label="Your answer" />
          {q.type === 'problem_solving' && p.answerKind === 'expression' && <small className="muted">Use ^ for powers, sqrt(), ln(), sin(), e^x. Other ways to write the same thing also count.</small>}
        </div>
      )}
      {q.type === 'short_answer' && (
        <textarea ref={(el) => { firstInput.current = el; }} className="textarea" value={text} disabled={locked} onChange={(e) => setText(e.target.value)} placeholder="Explain in your own words…" aria-label="Your answer"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } }} />
      )}
      {fields > 0 && (
        <div>
          {q.type === 'enumeration' && fields < enumData.answers.length && <div className="small muted q-any">Any {fields} of the {enumData.answers.length} will do.</div>}
          {q.type === 'enumeration' && enumData.ordered && <div className="small muted q-any">In the right order.</div>}
          <div className="grid two q-fields">
            {list.map((v, i) => (
              <input key={i} ref={i === 0 ? (el) => { firstInput.current = el; } : undefined} className="input" value={v} disabled={locked} autoComplete="off" spellCheck={false}
                placeholder={q.type === 'fill_blank' ? `Blank ${i + 1}` : `${i + 1}.`} aria-label={q.type === 'fill_blank' ? `Blank ${i + 1}` : `Item ${i + 1}`}
                onChange={(e) => setList((l) => l.map((x, k) => (k === i ? e.target.value : x)))} />
            ))}
          </div>
        </div>
      )}
      {q.type === 'matching' && (
        <div className="q-match">
          {(d as MatchingData).left.map((l, i) => {
            const right = pairs[i] === (d as MatchingData).pairs[i];
            return (
              <div key={i} className="q-pair">
                <span className="q-left">{result && !hideFeedback && !revealed && <span className={right ? 'good' : 'bad'} aria-label={right ? 'right' : 'wrong'}>{right ? '✓ ' : '✗ '}</span>}{say(l)}</span>
                <select className={`select input ${revealed ? '' : mark(right)}`} value={pairs[i] ?? ''} disabled={locked} aria-label={`What goes with ${letters(l)}`}
                  onChange={(e) => setPairs((ps) => ps.map((x, k) => (k === i ? (e.target.value === '' ? null : Number(e.target.value)) : x)))}>
                  <option value="">Choose…</option>
                  {matchingRight.map(({ r, i: ri }) => <option key={ri} value={ri}>{pairs.some((x, k) => k !== i && x === ri) ? '· ' : ''}{letters(r)}</option>)}
                </select>
              </div>
            );
          })}
        </div>
      )}

      {hints && hintIdx > 0 && (
        <ol className="col hint-list">
          {hintList.slice(0, hintIdx).map((h, i) => <li key={i} className="hint-bubble"><strong className="pixel">{HINT_LABEL[h.level]}: </strong><span style={{ whiteSpace: 'pre-wrap' }}>{say(h.text)}</span></li>)}
        </ol>
      )}

      {!result && (
        <div className="row wrap">
          <button className="btn primary" onClick={() => submit()} disabled={disabled || !response()}>Check answer</button>
          {hints && hintList.length > 0 && <button className="btn" onClick={showHint} disabled={hintIdx >= hintList.length || disabled}>Hint ({hintIdx}/{hintList.length})</button>}
          {allowReveal && <button className="btn ghost" onClick={() => { emit('companion', { event: 'reveal' }); submit(true); }} disabled={disabled}>Show answer</button>}
        </div>
      )}

      {result && !hideFeedback && <Feedback q={q} r={result} revealed={revealed} />}
      {canAccept && <div className="small"><button className="link" onClick={accept}>My answer was right</button> <span className="muted">if you only said it in other words.</span></div>}
    </div>
  );
}

/** What is asked, as it is shown everywhere. */
export function Prompt({ q }: { q: Question }) {
  return <div className="q-prompt">{q.type === 'modified_true_false' ? <MTFPrompt q={supQuestion(q)} /> : say(q.type === 'fill_blank' ? q.prompt.replace(/_{3,}/g, '_____') : q.prompt)}</div>;
}

function MTFPrompt({ q }: { q: Question }) {
  const u = (q.data as MTFData).underlined;
  const idx = q.prompt.toLowerCase().indexOf(u.toLowerCase());
  if (idx < 0) return <>{say(q.prompt)} <small className="muted">(judge: <u>{say(u)}</u>)</small></>;
  return <>{say(q.prompt.slice(0, idx))}<u className="q-underlined">{say(q.prompt.slice(idx, idx + u.length))}</u>{say(q.prompt.slice(idx + u.length))}</>;
}

export function Feedback({ q: raw, r, revealed }: { q: Question; r: EvalResult; revealed?: boolean }) {
  const q = supQuestion(raw);
  // the right match of every pair stands in the list below
  const told = q.type === 'matching' && (!!r.details || (q.data as MatchingData).left.every((l) => q.explanation?.includes(l)));
  const answer = !r.correct && !told ? r.expected : '';
  const long = shownLength(answer) > 60 || answer.includes('\n');
  return (
    <div className={`feedback ${r.correct ? 'ok' : 'no'}`} role="status">
      <div className="row between wrap">
        <strong className="pixel">{revealed ? 'Solution' : r.correct ? '✔ Correct!' : r.score > 0 ? '◐ Partly correct' : '✘ Not quite'}</strong>
        {answer && !long && <span className="small">Answer: <strong>{say(answer)}</strong></span>}
      </div>
      {answer && long && <div className="q-answer small"><strong>Answer: </strong>{say(answer)}</div>}
      {r.feedback && !r.correct && !revealed && !/^(?:not quite|partly correct)\.?$/i.test(r.feedback) && <div className="small">{say(r.feedback)}</div>}
      {r.details && !(r.correct && q.type !== 'enumeration') && <ul className="small q-details">{r.details.map((x, i) => <li key={i}>{say(x)}</li>)}</ul>}
      {q.explanation && <div className="mt small q-why"><strong>Why: </strong>{q.explanation.startsWith('•') ? '\n' : ''}{say(q.explanation)}</div>}
      {q.formula && <div className="formula mt small">{say(q.formula)}</div>}
      {q.solution.length > 0 && (
        <details className="mt" open={!r.correct}>
          <summary className="pixel small">Worked solution</summary>
          <ol className="steps mt">{q.solution.map((s, i) => <li key={i} className="small" style={{ whiteSpace: 'pre-wrap' }}>{say(s)}</li>)}</ol>
        </details>
      )}
      {q.common_mistakes && <div className="small mt"><strong>Common mistake: </strong>{say(q.common_mistakes)}</div>}
      {r.selfGrade && <div className="small mt muted">Short answers are checked by their key ideas. Compare yours with the model answer above.</div>}
    </div>
  );
}
