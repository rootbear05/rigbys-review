// The quiz: what to practice, the questions one by one, and the review at the end.
import { useEffect, useMemo, useState } from 'react';
import type { PickerValue } from '@/components/TopicPicker';
import type { Question, QuestionType } from '@/types';
import { QUESTION_TYPE_LABELS } from '@/types';
import { Empty, Field, Group, Progress, Stat, confirmDialog, toast } from '@/components/ui';
import { NoFiles } from '@/components/AddFiles';
import { PixelIcon } from '@/components/PixelIcon';
import { CompanionScene } from '@/features/companion/Companion';
import { countByType, countQuestions, deleteQuestion, getQuestion } from '@/database/repos/questions';
import { countCards } from '@/database/repos/cards';
import { useDbQuery } from '@/hooks/useDb';
import { openApp } from '@/stores/shellStore';
import { play } from '@/services/sound';
import { problemMakers } from '@/features/solvers/problems';
import { formatDuration, pct, plural } from '@/utils';
import { say } from '@/components/Say';
import { QuestionView, responseText, SourceCite } from './QuestionView';
import { QuestionEditor } from './QuestionEditor';
import { adaptiveDifficulty, neighbours, onlyFilter, topicLabel, topicsOf, type DiffChoice, type Only } from './engine';
import {
  acceptAnswer, answerQuiz, changeQuestion, endQuiz, isAnswered, loadSetup, nextQuestion, ONLY_NAMES, pauseQuiz, quizTitle, resumeQuiz, saveSetup, skipQuestion, spent,
  starQuestion, startQuiz, totals, useQuiz, weakest, type Quiz, type QuizSetup,
} from './quiz';

const TYPES = Object.keys(QUESTION_TYPE_LABELS) as QuestionType[];

export function QuizTab({ pick, only, onPlaying }: { pick: PickerValue; only?: Only; onPlaying: (on: boolean) => void }) {
  const { run, done } = useQuiz();
  /** a quiz from before waits behind a "Continue" button */
  const [open, setOpen] = useState(false);
  const go = (o: Parameters<typeof startQuiz>[0]) => {
    if (!startQuiz(o)) { toast('No questions for this', 'Choose other question types or another topic.', 'warning'); return; }
    play('open');
    setOpen(true);
  };
  useEffect(() => {
    // opened with "review": straight to the questions
    if (only) go({ subjectId: pick.subjectId, topicId: pick.topicId, setup: { ...loadSetup(), count: 20 }, only });
    return pauseQuiz;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const playing = open && !!run;
  useEffect(() => { onPlaying(playing); return () => onPlaying(false); }, [playing, onPlaying]);

  if (playing) return <Running run={run} />;
  if (open && done) return <Results done={done} onAgain={go} onBack={() => { useQuiz.setState({ done: null }); setOpen(false); }} />;
  return <Setup key={`${pick.subjectId}-${pick.topicId}`} pick={pick} waiting={run} onStart={go} onContinue={() => { resumeQuiz(); setOpen(true); }} />;
}

function Setup({ pick, waiting, onStart, onContinue }: { pick: PickerValue; waiting: Quiz | null; onStart: (o: Parameters<typeof startQuiz>[0]) => void; onContinue: () => void }) {
  const [setup, setSetup] = useState<QuizSetup>(loadSetup);
  const have = useDbQuery(() => {
    const topics = topicsOf(pick);
    const where = { subjectId: pick.subjectId ?? undefined, topicIds: pick.topicId ? topics.map((t) => t.id) : undefined };
    const n = (only: Only) => countQuestions({ ...where, ...onlyFilter(only) });
    const near = neighbours(pick.topicId);
    return {
      near: near.length ? countQuestions({ subjectId: pick.subjectId ?? undefined, topicIds: near }) : 0,
      types: countByType(where), makers: problemMakers(topics).length, cards: countCards({ subjectId: pick.subjectId, topicIds: where.topicIds }),
      missed: n('missed'), due: n('due'), starred: n('starred'), level: adaptiveDifficulty(topics.map((t) => t.id)),
    };
  }, [pick.subjectId, pick.topicId]);
  const stored = [...have.types.values()].reduce((a, b) => a + b, 0);
  const offered = TYPES.filter((t) => have.types.get(t) || (t === 'problem_solving' && have.makers));
  // a type that this topic does not have must not empty the quiz
  const types = setup.types.filter((t) => offered.includes(t));
  const change = (s: Partial<QuizSetup>) => { const next = { ...setup, ...s }; setSetup(next); saveSetup(next); };
  const start = (o: { only?: Only; count?: number } = {}) => onStart({ subjectId: pick.subjectId, topicId: pick.topicId, setup: { ...setup, types, count: o.count ?? setup.count }, only: o.only });
  const title = quizTitle(pick.subjectId, pick.topicId);

  if (!stored && !have.makers) {
    return pick.topicId
      ? <Empty title="No questions about this topic yet"><p className="no-files-text">Its lesson may still help. You can also write a question of your own in the Question bank.</p><button className="btn" onClick={() => openApp('study', { subjectId: pick.subjectId, topicId: pick.topicId })}>Open the lesson</button></Empty>
      : <NoFiles title="No questions yet" subjectId={pick.subjectId}>Add a file and its questions appear here: multiple choice, identification, enumeration, matching, problems and more.</NoFiles>;
  }
  const quick: { only: Only; n: number; icon: string; text: string }[] = [
    { only: 'due' as const, n: have.due, icon: 'calendar', text: 'Things you learned that are easy to forget by now' },
    { only: 'missed' as const, n: have.missed, icon: 'repeat', text: 'The ones you got wrong the last time' },
    { only: 'starred' as const, n: have.starred, icon: 'star', text: 'The ones you marked with a star' },
  ].filter((x) => x.n > 0);

  return (
    <div className="study-scroll col quiz-setup">
      {waiting && (
        <button className="card hover study-continue" onClick={() => { play('open'); onContinue(); }}>
          <PixelIcon name="play" size={24} />
          <span className="grow"><span className="small muted">Continue your quiz</span><br /><strong>{waiting.title}</strong></span>
          <span className="badge">Question {Math.min(waiting.answers.length + 1, waiting.questions.length)} of {waiting.questions.length}</span>
        </button>
      )}
      <div>
        <h2 style={{ margin: 0 }}>{title}</h2>
        <p className="muted small" style={{ margin: '4px 0 0' }}>{[stored ? plural(stored, 'question') : '', have.makers ? 'endless problems with new numbers' : ''].filter(Boolean).join(' and ')}</p>
      </div>
      {quick.length > 0 && (
        <div className="quiz-quick">
          {quick.map((x) => (
            <button key={x.only} className="card hover quiz-quick-card" onClick={() => start({ only: x.only, count: 20 })}>
              <PixelIcon name={x.icon} size={22} />
              <span className="grow"><strong>{ONLY_NAMES[x.only]}</strong><br /><span className="small muted">{x.text}</span></span>
              <span className="quiz-quick-n">{x.n}</span>
            </button>
          ))}
        </div>
      )}
      {offered.length > 1 && (
        <Group label="Kinds of questions" hint={types.length ? undefined : 'None chosen means all of them.'}>
          <div className="row wrap">
            {offered.map((t) => (
              <button key={t} className="chip" aria-pressed={types.includes(t)} onClick={() => change({ types: types.includes(t) ? types.filter((x) => x !== t) : [...types, t] })}>
                {QUESTION_TYPE_LABELS[t]}{have.types.get(t) ? <span className="tiny muted">{have.types.get(t)}</span> : null}
              </button>
            ))}
            {types.length > 0 && <button className="link small" onClick={() => change({ types: [] })}>all kinds</button>}
          </div>
        </Group>
      )}
      <div className="grid two">
        <Field label="Difficulty" hint={setup.difficulty === 'adaptive' ? `Follows how you do. Now: ${have.level}.` : undefined}>
          <select className="input" value={setup.difficulty} onChange={(e) => change({ difficulty: e.target.value as DiffChoice })}>
            <option value="adaptive">Adapts to you</option><option value="mixed">Mixed</option><option value="easy">Easy first</option><option value="medium">Medium first</option><option value="hard">Hard first</option>
          </select>
        </Field>
        <Field label={`Number of questions: ${setup.count}`} hint={have.near && stored + (have.makers ? Math.ceil(setup.count / 2) : 0) < setup.count ? 'This topic is small, so some questions come from the rest of its chapter.' : undefined}>
          <input type="range" className="slider" min={5} max={50} step={5} value={setup.count} onChange={(e) => change({ count: Number(e.target.value) })} />
        </Field>
      </div>
      <div className="row wrap">
        <button className="btn primary lg" onClick={() => start()}>Start quiz</button>
        {have.cards > 0 && <button className="btn lg" onClick={() => openApp('practice', { subjectId: pick.subjectId, topicId: pick.topicId, tab: 'cards' })}>Flashcards ({have.cards})</button>}
      </div>
      <p className="tiny muted quiz-keys">On a keyboard: 1 to 6 choose, T and F answer, Enter checks and goes on, H gives a hint.</p>
    </div>
  );
}

export function StarButton({ q, size = 16 }: { q: Question; size?: number }) {
  if (q.id <= 0) return null;
  const on = !!q.flagged;
  return (
    <button className={`star-btn ${on ? 'on' : ''}`} aria-pressed={on} title={on ? 'Take the star away' : 'Mark with a star to practice it again'} aria-label="Star this question" onClick={(e) => { e.stopPropagation(); e.preventDefault(); play('click'); starQuestion(q, !on); }}>
      <PixelIcon name="star" size={size} />
    </button>
  );
}

function Running({ run }: { run: Quiz }) {
  const [editing, setEditing] = useState(false);
  const q = run.questions[run.at];
  const answered = isAnswered(run);
  const last = run.at + 1 >= run.questions.length;
  const stored = q.id > 0;
  const stop = async () => {
    if (!run.answers.length || last && answered || await confirmDialog('End this quiz?', `${plural(run.answers.length, 'answer')} of ${run.questions.length} will be counted.`, { okLabel: 'End quiz', cancelLabel: 'Keep going' })) endQuiz();
  };
  const remove = async () => {
    if (!await confirmDialog('Remove this question?', 'You won’t see it again. You can bring it back from the Question bank.', { okLabel: 'Remove', danger: true })) return;
    deleteQuestion(q.id);
    if (answered) nextQuestion();
    changeQuestion(q.id, null);
  };
  if (editing) {
    return (
      <div className="study-scroll">
        <QuestionEditor initial={getQuestion(q.id) ?? q} subjectId={q.subject_id} topicId={q.topic_id} onDone={() => { const now = getQuestion(q.id); if (now) changeQuestion(q.id, now); setEditing(false); if (answered) nextQuestion(); }} />
      </div>
    );
  }
  return (
    <div className="study-scroll col">
      <div className="row between">
        <span className="pixel">Question {run.at + 1} of {run.questions.length}</span>
        {(run.xp > 0 || run.streak > 1) && <span className="hud small quiz-score">{run.xp > 0 ? `+${run.xp} XP` : ''}{run.xp > 0 && run.streak > 1 ? ' · ' : ''}{run.streak > 1 ? `${run.streak} in a row` : ''}</span>}
        <button className="btn sm" onClick={() => void stop()}>End quiz</button>
      </div>
      <Progress value={run.answers.length / run.questions.length} label="Progress of the quiz" />
      <CompanionScene height={200} />
      <div className="card quiz-card">
        <QuestionView key={`${run.at}`} q={q} onAnswered={answerQuiz} onAccept={acceptAnswer} />
        <div className="quiz-tools">
          <span className="tiny muted grow">{topicLabel(q.topic_id)}</span>
          {stored && <StarButton q={q} />}
          {stored && <button className="link small" onClick={() => setEditing(true)}>Edit</button>}
          {stored && <button className="link small" onClick={() => void remove()}>Remove</button>}
          {!answered && !last && <button className="link small" onClick={() => { play('click'); skipQuestion(); }}>Later</button>}
        </div>
      </div>
      {answered && <div className="row end"><button className="btn primary lg" autoFocus onClick={nextQuestion}>{last ? 'See the results' : 'Next question ▸'}</button></div>}
    </div>
  );
}

function Results({ done, onAgain, onBack }: { done: Quiz; onAgain: (o: Parameters<typeof startQuiz>[0]) => void; onBack: () => void }) {
  const t = totals(done);
  const missed = done.answers.filter((a) => !a.r.correct);
  const weak = useMemo(() => weakest(done), [done]);
  const again = { subjectId: done.subjectId, topicId: done.topicId, setup: loadSetup() };
  return (
    <div className="study-scroll col">
      <h2 style={{ margin: 0 }}>{t.share >= 0.95 ? 'Perfect!' : t.share >= 0.75 ? 'Well done!' : t.share >= 0.5 ? 'Getting there!' : 'Good practice!'}</h2>
      <div className="grid three">
        <Stat k="Score" v={pct(t.share)} sub={`${t.correct} of ${t.total} right`} />
        <Stat k="On your own" v={t.alone} sub="without hints" />
        <Stat k="Time" v={formatDuration(spent(done) / 1000)} sub={`${plural(Math.max(1, Math.round(spent(done) / 1000 / t.total)), 'second')} a question`} />
        <Stat k="Earned" v={`${done.xp} XP`} sub={plural(done.coins, 'coin')} />
      </div>
      <div className="row wrap">
        {missed.length > 0 && <button className="btn primary" onClick={() => onAgain({ ...again, title: ONLY_NAMES.missed, questions: missed.map((a) => a.q) })}>Try the {missed.length === 1 ? 'missed one' : `${missed.length} missed ones`} again</button>}
        <button className={`btn ${missed.length ? '' : 'primary'}`} onClick={() => onAgain({ ...again, only: done.only })}>{done.only ? 'More of these' : 'New quiz'}</button>
        {weak && <button className="btn" onClick={() => openApp('study', { subjectId: weak.subjectId, topicId: weak.id })}>Reread {weak.name}</button>}
        <button className="btn ghost" onClick={onBack}>Change the quiz</button>
      </div>
      <h3 className="mt" style={{ marginBottom: 0 }}>Your answers</h3>
      <ol className="quiz-review">
        {done.answers.map((a, i) => {
          const mine = a.meta.revealed ? '' : responseText(a.q, a.meta.response);
          return (
            <li key={i}>
              <details open={!a.r.correct && missed.length <= 5}>
                <summary><span className={a.r.correct ? 'good' : 'bad'} aria-label={a.r.correct ? 'right' : 'wrong'}>{a.r.correct ? '✔' : '✘'}</span><span className="grow">{say(a.q.prompt)}</span><StarButton q={a.q} size={14} /></summary>
                <div className="quiz-review-body small">
                  {!a.r.correct && <div><strong>You:</strong> {mine ? say(mine) : 'no answer'}</div>}
                  <div><strong>Answer:</strong> {say(a.r.expected)}</div>
                  {a.q.explanation && <div className="q-why">{say(a.q.explanation)}</div>}
                  {a.q.solution.length > 0 && <ol className="steps">{a.q.solution.map((s, k) => <li key={k} style={{ whiteSpace: 'pre-wrap' }}>{say(s)}</li>)}</ol>}
                  <div><SourceCite q={a.q} /></div>
                </div>
              </details>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
