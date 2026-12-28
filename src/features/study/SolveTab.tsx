// Let Me Solve It: one problem, step by step. Steps can be checked as often as needed; the final answer has three tries.
import { useEffect, useRef, useState } from 'react';
import type { PickerValue } from '@/components/TopicPicker';
import type { Difficulty, EvalResult, ProblemData, Question } from '@/types';
import { Empty, Stat, toast } from '@/components/ui';
import { CompanionScene } from '@/features/companion/Companion';
import { countQuestions, listQuestions } from '@/database/repos/questions';
import { getSubject, listTopics, topicFamilyIds } from '@/database/repos/subjects';
import { recordAttempt } from '@/database/repos/progress';
import { scalar } from '@/database/db';
import { checkStep, evaluateAnswer, expectedText } from '@/features/practice/evaluate';
import { closeSession, rewardAnswer, sessionFactor, sessionSource, topicLabel } from '@/features/practice/engine';
import { Feedback, genericHints, HINT_LABEL, SourceCite } from '@/features/practice/QuestionView';
import { anyProblem, problemMakers } from '@/features/solvers/problems';
import { checkAchievements } from '@/services/rewards';
import { answerSound, play } from '@/services/sound';
import { useDbQuery } from '@/hooks/useDb';
import { useCompanion } from '@/stores/companionStore';
import { ensureStudyTracking, markActivity } from '@/stores/timerStore';
import { openApp } from '@/stores/shellStore';
import { plural, shuffle } from '@/utils';
import { letters, say } from '@/components/Say';
import { BookProblemCard } from './BookProblemCard';
import { bookProblems, countBookProblems, nextBookProblem, solvedBookProblems, type BookProblem } from './bookProblems';

const TRIES = 3;

export function SolveTab({ pick }: { pick: PickerValue }) {
  const [diff, setDiff] = useState<Difficulty>('easy');
  const [method, setMethod] = useState('');
  const [q, setQ] = useState<Question | null>(null);
  /** a problem printed in the book: it has no answer to check */
  const [book, setBook] = useState<BookProblem | null>(null);
  const [vals, setVals] = useState<string[]>([]);
  const [state, setState] = useState<('idle' | 'ok' | 'bad')[]>([]);
  const [hintIdx, setHintIdx] = useState(0);
  const [final, setFinal] = useState('');
  const [result, setResult] = useState<EvalResult | null>(null);
  const [revealed, setRevealed] = useState(false);
  /** wrong final answers; wrong steps cost nothing */
  const [missed, setMissed] = useState(0);
  const [last, setLast] = useState('');
  const slips = useRef(0);
  const started = useRef(Date.now());
  const session = useRef({ source: '', factor: 1 });
  const seen = useRef<number[]>([]);
  const react = useCompanion((s) => s.react);

  const topicIds = pick.subjectId && pick.topicId ? topicFamilyIds(pick.topicId) : undefined;
  const pool = useDbQuery(() => {
    if (!pick.subjectId) return { makers: [], stored: 0, printed: 0 };
    const makers = problemMakers(listTopics(pick.subjectId).filter((t) => !topicIds || topicIds.includes(t.id)));
    return { makers, stored: countQuestions({ subjectId: pick.subjectId, topicIds, types: ['problem_solving'] }), printed: countBookProblems(pick.subjectId, topicIds) };
  }, [pick.subjectId, pick.topicId]);
  const done = useDbQuery(() => solvedBookProblems(), []);
  const solved = useDbQuery(() => scalar<number>("SELECT COUNT(*) FROM attempts WHERE mode='solve' AND independent=1 AND correct=1") ?? 0, []);

  // another topic: the problem on the table is no longer about it
  useEffect(() => { setQ(null); setBook(null); setMethod(''); seen.current = []; }, [pick.subjectId, pick.topicId]);

  if (!pick.subjectId) return <Empty title="What do you want to solve?">Choose a subject or a topic in the list.</Empty>;
  const subjectId = pick.subjectId;

  /** nothing here has an answer that can be checked, but the book has problems */
  const onlyPrinted = !pool.makers.length && !pool.stored && pool.printed > 0;
  const printedProblem = () => {
    const next = nextBookProblem(bookProblems(subjectId, topicIds), solvedBookProblems(), book);
    if (!next) return;
    setQ(null); setBook(next);
    ensureStudyTracking(subjectId, next.topicId);
    const c = useCompanion.getState();
    c.forget(['solve', 'correct', 'incorrect', 'struggling', 'hint', 'reveal']);
    c.say({ expression: 'encouraging', text: `${next.title} comes straight from your file. Grab some paper, and take your time!` }, 'solve');
  };
  const newProblem = () => {
    if (method === 'book' || onlyPrinted) { printedProblem(); return; }
    setBook(null);
    let next: Question | null = null;
    const makers = method ? pool.makers.filter((m) => m.id === method) : pool.makers;
    if (method !== 'file' && makers.length && !(pool.stored && !method && Math.random() < 0.4)) next = anyProblem(makers, diff, q?.prompt);
    if (!next && pool.stored && (!method || method === 'file')) {
      const list = listQuestions({ subjectId, topicIds, types: ['problem_solving'] });
      const fresh = list.filter((x) => !seen.current.includes(x.id));
      next = shuffle(fresh.length ? fresh : list).find((x) => x.id !== q?.id) ?? list[0] ?? null;
      if (!fresh.length) seen.current = [];
      if (next) seen.current.push(next.id);
    }
    next ??= anyProblem(makers, 'easy');
    if (!next) { toast('No problem came out', 'Try another level or another method.', 'warning'); return; }
    const steps = (next.data as ProblemData).steps ?? [];
    setQ(next); setVals(steps.map(() => '')); setState(steps.map(() => 'idle')); setHintIdx(0); setFinal(''); setResult(null); setRevealed(false); setMissed(0); setLast('');
    slips.current = 0;
    started.current = Date.now();
    const source = sessionSource('solve', subjectId, pick.topicId);
    session.current = { source, factor: sessionFactor(source) };
    ensureStudyTracking(subjectId, pick.topicId);
    const c = useCompanion.getState();
    c.forget(['solve', 'correct', 'incorrect', 'struggling', 'hint', 'reveal']);
    c.say({ expression: 'encouraging', text: steps.length ? 'Let\'s solve this one step at a time. Fill in each step, or jump straight to the final answer if you\'re confident!' : 'Give it your best shot. Ask for a hint if you get stuck!' }, 'solve');
  };

  const data = q?.data as ProblemData | undefined;
  const steps = data?.steps ?? [];
  const hints = q ? genericHints(q) : [];

  const slip = () => { slips.current++; react(slips.current >= 3 ? 'struggling' : 'incorrect'); };
  const checkOne = (i: number) => {
    if (!vals[i]?.trim() || state[i] === 'ok' || result) return;
    markActivity();
    const ok = checkStep(steps[i], vals[i]);
    setState((s) => s.map((x, k) => (k === i ? (ok ? 'ok' : 'bad') : x)));
    play(ok ? 'correct' : 'wrong');
    if (ok) react('correct'); else slip();
    // straight on to the next step, or to the final answer
    if (ok) setTimeout(() => document.querySelector<HTMLInputElement>(`[data-step="${i + 1}"], [data-step="final"]`)?.focus(), 30);
  };

  const submit = (reveal = false) => {
    if (!q || result || (!reveal && !final.trim())) return;
    markActivity();
    const r: EvalResult = reveal ? { correct: false, score: 0, feedback: 'Solution shown.', expected: expectedText(q) } : evaluateAnswer(q, { kind: 'text', value: final });
    if (reveal) { setRevealed(true); react('reveal'); }
    if (!reveal && !r.correct) {
      answerSound(r);
      slip();
      setLast(r.feedback);
      setMissed(missed + 1);
      if (missed + 1 < TRIES) return;
    }
    setLast('');
    setResult(r);
    recordAttempt({
      session_id: null, question_id: q.id, subject_id: q.subject_id, topic_id: q.topic_id, question_type: q.type, difficulty: q.difficulty,
      correct: r.correct, score: r.score, response_ms: Date.now() - started.current, hints_used: hintIdx, revealed: reveal, submitted: final, mode: 'solve',
    });
    const alone = r.correct && hintIdx === 0 && missed === 0;
    const paid = rewardAnswer(q, r.correct, alone, session.current.factor);
    closeSession(session.current.source);
    if (r.correct) {
      play('correct');
      react('correct');
      toast(alone ? 'Solved on your own!' : 'Solved!', paid.repeat ? 'You already earned the reward for this problem.' : `+${paid.xp} XP, +${paid.coins} coins`, paid.repeat ? 'info' : 'reward');
      if (diff !== 'hard' && alone) setDiff(diff === 'easy' ? 'medium' : 'hard');
    }
    try { checkAchievements(); } catch { /* the answer is saved either way */ }
  };

  const none = !pool.makers.length && !pool.stored && !pool.printed;
  const formulas = pool.makers.filter((m) => m.kind === 'formula').length;
  return (
    <div className="study-scroll col">
      <div className="row wrap between">
        <span className="pixel">{pick.topicId ? topicLabel(pick.topicId) : getSubject(subjectId)?.name}</span>
        {!none && (
          <div className="row wrap">
            {pool.makers.length + (pool.stored ? 1 : 0) + (pool.printed ? 1 : 0) > 1 && (
              <select className="input solve-method" value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Kind of problem">
                <option value="">Any kind of problem</option>
                {pool.stored > 0 && <option value="file">Problems from your files ({pool.stored})</option>}
                {pool.printed > 0 && <option value="book">Exercises printed in the book ({pool.printed})</option>}
                {pool.makers.map((m) => <option key={m.id} value={m.id}>{letters(m.name)}</option>)}
              </select>
            )}
            {method !== 'book' && !onlyPrinted && (
              <select className="input" style={{ width: 110 }} value={diff} onChange={(e) => setDiff(e.target.value as Difficulty)} aria-label="Difficulty">
                <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
              </select>
            )}
            <button className="btn primary" onClick={newProblem}>{q || book ? 'New problem' : 'Give me a problem'}</button>
          </div>
        )}
      </div>
      {none && (
        <Empty title="Nothing to calculate here">
          <p className="no-files-text">Problems appear for topics with formulas or worked problems in your files. This {pick.topicId ? 'topic' : 'subject'} is about ideas and terms: practice those instead.</p>
          <button className="btn primary" onClick={() => openApp('practice', { subjectId, topicId: pick.topicId })}>Practice this {pick.topicId ? 'topic' : 'subject'}</button>
        </Empty>
      )}
      <CompanionScene height={200} />
      {book && <BookProblemCard key={book.key} p={book} solved={done.has(book.key)} subjectId={subjectId} onNext={printedProblem} />}
      {q && (
        <div className="card col">
          <div className="row wrap"><span className={`badge ${q.difficulty === 'hard' ? 'bad' : q.difficulty === 'medium' ? 'warn' : 'good'}`}>{q.difficulty}</span><SourceCite q={q} /></div>
          <div className="q-prompt">{say(q.prompt)}</div>

          {steps.length > 0 && (
            <ol className="steps">
              {steps.map((s, i) => {
                const unlocked = i === 0 || state[i - 1] === 'ok' || !!result;
                return (
                  <li key={i} style={{ opacity: unlocked ? 1 : 0.55 }}>
                    <div className="step-row">
                      <span className="small">{say(s.prompt)}</span>
                      <input data-step={i} className={`input mono ${state[i] === 'ok' ? 'ok' : state[i] === 'bad' ? 'bad' : ''}`} value={vals[i] ?? ''} disabled={!unlocked || state[i] === 'ok' || !!result}
                        onChange={(e) => { setVals((v) => v.map((x, k) => (k === i ? e.target.value : x))); if (state[i] === 'bad') setState((v) => v.map((x, k) => (k === i ? 'idle' : x))); }}
                        onKeyDown={(e) => { if (e.key === 'Enter') checkOne(i); }} aria-label={`Step ${i + 1}`} placeholder={s.answerKind === 'expression' ? 'expression' : s.answerKind === 'number' ? 'number' : 'answer'} />
                      <button className="btn sm" disabled={!unlocked || state[i] === 'ok' || !vals[i]?.trim() || !!result} onClick={() => checkOne(i)}>Check</button>
                    </div>
                    {(state[i] === 'ok' || result) && <div className="tiny muted mt">{say(s.explanation)}</div>}
                    {state[i] === 'bad' && <div className="tiny bad mt">Not quite. Check your work or take a hint; steps can be tried as often as you like.</div>}
                  </li>
                );
              })}
            </ol>
          )}

          {hintIdx > 0 && (
            <ol className="col hint-list">{hints.slice(0, hintIdx).map((h, i) => <li key={i} className="hint-bubble"><strong className="pixel">{HINT_LABEL[h.level]}: </strong><span style={{ whiteSpace: 'pre-wrap' }}>{say(h.text)}</span></li>)}</ol>
          )}

          {!result && (
            <>
              <div className="row">
                <input data-step="final" className={`input mono grow ${last ? 'bad' : ''}`} placeholder={`Final answer${data?.unit ? ` (${data.unit})` : ''}`} value={final} onChange={(e) => { setFinal(e.target.value); setLast(''); }} onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} aria-label="Final answer" />
                <button className="btn primary" onClick={() => submit()} disabled={!final.trim()}>Submit</button>
              </div>
              {(last || missed > 0) && <div className="small bad" role="status">{last || 'Not quite.'} {plural(TRIES - missed, 'try', 'tries')} left.</div>}
              <div className="row wrap">
                <button className="btn" disabled={hintIdx >= hints.length} onClick={() => { setHintIdx((h) => h + 1); play('hint'); react('hint'); }}>Hint ({hintIdx}/{hints.length})</button>
                <button className="btn ghost" onClick={() => submit(true)}>Show the solution</button>
                <span className="small muted">Solving it without hints on the first try counts as an independent solve.</span>
              </div>
            </>
          )}
          {result && <Feedback q={q} r={result} revealed={revealed} />}
          {result && <div className="row end"><button className="btn primary" autoFocus onClick={newProblem}>Next problem ▸</button></div>}
        </div>
      )}
      {!q && !book && !none && (
        <div className="grid three">
          {pool.makers.length > 0 && <Stat k="Kinds of problems" v={pool.makers.length} sub={formulas ? `${plural(formulas, 'formula')} from your files` : 'with new numbers every time'} />}
          <Stat k="Problems from your files" v={pool.stored + pool.printed} sub={pool.printed ? `${plural(pool.printed, 'exercise')} printed in the book` : undefined} />
          <Stat k="Independent solves" v={solved} sub="all time" />
        </div>
      )}
    </div>
  );
}
