// Quiz Arena: Quiz Show and Elimination (hot-seat real players + clearly labeled CPU players),
// and Solo Challenge (timed, counts toward your progress and rewards).
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { AppProps } from '@/app/registry';
import type { EvalResult, Question, QuestionType } from '@/types';
import { TopicPicker, usePick, type PickerValue } from '@/components/TopicPicker';
import { NoFiles } from '@/components/AddFiles';
import { Field, Group, Tabs, toast } from '@/components/ui';
import { QuestionView, Prompt, Feedback, type AnswerMeta } from '@/features/practice/QuestionView';
import { expectedText } from '@/features/practice/evaluate';
import { clipText, unsureCut } from '@/utils/cuts';
import { letters } from '@/components/Say';
import { buildPool, rewardAnswer, sessionFactor, sessionSource, closeSession } from '@/features/practice/engine';
import { recordAttempt, startPracticeSession, finishPracticeSession } from '@/database/repos/progress';
import { getSetting, setSetting } from '@/database/repos/settings';
import { listAllTopics } from '@/database/repos/subjects';
import { addMinigameRecord, bestRecord } from '@/database/repos/misc';
import { getProfile } from '@/database/repos/misc';
import { ensureStudyTracking } from '@/stores/timerStore';
import { useDbQuery } from '@/hooks/useDb';
import { play, answerSound } from '@/services/sound';
import { emit } from '@/services/events';
import { checkAchievements, unlockAchievement } from '@/services/rewards';
import { RIVALS, rivalById, rivalLine, type RivalEvent } from './rivals';
import { PixelRigby } from './PixelRigby';
import { HostPortrait } from './HostRigby';
import { ArenaStage } from './Stage';
import { PixelIcon } from '@/components/PixelIcon';
import type { WindowState } from '@/types';

const CalculatorApp = lazy(() => import('@/features/calculator/CalculatorApp'));
const CALC_WIN = { id: 'arena-calc', appId: 'calculator', title: 'Calculator', x: 0, y: 0, w: 320, h: 600, z: 1, minimized: false, maximized: false } as WindowState;

type Mode = 'show' | 'elim' | 'solo';
type CpuLevel = 'easy' | 'normal' | 'hard';
const CPU_ACC: Record<CpuLevel, number> = { easy: 0.45, normal: 0.65, hard: 0.85 };
const TYPES: QuestionType[] = ['multiple_choice', 'true_false', 'identification', 'fill_blank'];
/** fewer than this is not a game */
const LEAST = 3;
const tooFew = () => toast('Not enough questions here', 'Choose the whole subject, or add another file.', 'warning');

/** the last setup, so the next game starts with the same people */
interface Setup { humans: string[]; cpus: { level: CpuLevel; rival: string }[]; rounds: number; answerSec: number; soloSec: number }
const savedSetup = (): Partial<Setup> => getSetting<Partial<Setup>>('arena.setup', {});
const keepSetup = (s: Partial<Setup>) => setSetting('arena.setup', { ...savedSetup(), ...s });

interface Player { id: number; name: string; kind: 'human' | 'cpu'; level?: CpuLevel; rival?: string; score: number; correct: number; out: boolean }
interface Talk { ev: RivalEvent; line: string }
interface Ans { correct: boolean; close?: boolean; ms: number; points: number }

const points = (correct: boolean, ms: number) => (correct ? 100 + Math.max(0, 50 - Math.floor(ms / 1000) * 3) : 0);

export default function CompetitiveApp({ win }: AppProps) {
  const [mode, setMode] = useState<Mode>((win.props?.mode as Mode) ?? 'show');
  const [pick, setPick] = usePick(win.props, true);
  const empty = useDbQuery(() => !listAllTopics().length, []);
  // once a game is running the topic list folds away so the stage and the question get the room
  const [playing, setPlaying] = useState(false);
  // the calculator opens as its own column beside the game, so it never covers the question
  const [calc, setCalc] = useState(false);
  // put the cursor in the calculator once it has loaded, so you can type straight away
  useEffect(() => {
    if (!calc) return;
    let tries = 0;
    const t = setInterval(() => {
      const el = document.querySelector<HTMLElement>('.arena-calc .math-input');
      if (el) { el.focus(); clearInterval(t); } else if (++tries > 40) clearInterval(t);
    }, 50);
    return () => clearInterval(t);
  }, [calc]);
  return (
    <div className={`study-layout arena-layout ${playing ? 'playing' : ''} ${calc ? 'calc-open' : ''}`}>
      {calc && (
        <aside className="arena-calc" aria-label="Calculator">
          <header className="arena-calc-head">
            <PixelIcon name="calculator" size={16} /><strong className="pixel small">Calculator</strong><span className="grow" />
            <button className="btn sm ghost" onClick={() => setCalc(false)} aria-label="Close calculator">✕</button>
          </header>
          <div className="arena-calc-body">
            <Suspense fallback={<div className="empty"><div className="loader" aria-label="Loading" /></div>}><CalculatorApp win={CALC_WIN} /></Suspense>
          </div>
        </aside>
      )}
      <TopicPicker value={pick} onChange={setPick} />
      <section className="main">
        <div className="arena-top">
          <Tabs tabs={[{ id: 'show', label: 'Quiz Show' }, { id: 'elim', label: 'Elimination' }, { id: 'solo', label: 'Solo Challenge' }]} value={mode} onChange={setMode} />
          <button className={`arena-calc-btn ${calc ? 'on' : ''}`} onClick={() => setCalc((v) => !v)} aria-pressed={calc} title={calc ? 'Hide the calculator' : 'Open the calculator beside the game'}>
            <PixelIcon name="calculator" size={16} /><span>Calculator</span>
          </button>
        </div>
        {empty ? <NoFiles title="No questions to play with yet" icon="competitive">Add a file first. Its questions are what the players answer.</NoFiles>
          : mode === 'solo' ? <Solo key={`${pick.subjectId}-${pick.topicId}`} pick={pick} onPlaying={setPlaying} /> : <Show key={`${mode}-${pick.subjectId}-${pick.topicId}`} pick={pick} elimination={mode === 'elim'} onPlaying={setPlaying} />}
      </section>
    </div>
  );
}

// ---------------- Quiz Show / Elimination ----------------
/** tells the page whether a game is under way (true) or we're on the setup screen (false) */
function usePlaying(onPlaying: (on: boolean) => void, on: boolean) {
  useEffect(() => { onPlaying(on); }, [on, onPlaying]);
  useEffect(() => () => onPlaying(false), [onPlaying]);
}

function Show({ pick, elimination, onPlaying }: { pick: PickerValue; elimination: boolean; onPlaying: (on: boolean) => void }) {
  const [humans, setHumans] = useState<string[]>(() => savedSetup().humans ?? [getProfileName()]);
  const [cpus, setCpus] = useState<{ level: CpuLevel; rival: string }[]>(() => savedSetup().cpus?.filter((c) => RIVALS.some((r) => r.id === c.rival)) ?? [{ level: 'normal', rival: RIVALS[0].id }]);
  /** the next variant nobody has picked yet */
  const freeRival = (taken: string[]) => (RIVALS.find((r) => !taken.includes(r.id)) ?? RIVALS[0]).id;
  /** which variant each CPU player is, by player id, so their lines match their personality */
  const rivalOf = useRef<Record<number, string>>({});
  const [rounds, setRounds] = useState(() => savedSetup().rounds ?? 8);
  const [answerSec, setAnswerSec] = useState(() => savedSetup().answerSec ?? 30);
  const [players, setPlayers] = useState<Player[]>([]);
  const [qs, setQs] = useState<Question[]>([]);
  const [qi, setQi] = useState(0);
  const [phase, setPhase] = useState<'setup' | 'pass' | 'answer' | 'reveal' | 'end'>('setup');
  const [turn, setTurn] = useState(0); // index into active humans
  const [answers, setAnswers] = useState<Record<number, Ans>>({});
  const [eliminated, setEliminated] = useState<string | null>(null);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(Date.now());
  const answeredRef = useRef(false);
  const [talk, setTalk] = useState<Record<number, Talk>>({});
  const talkSeq = useRef(Math.floor(Math.random() * 100));
  /** every listed CPU Rigby says a line for its event */
  const speak = (events: { id: number; ev: RivalEvent }[]) => {
    const t: Record<number, Talk> = {};
    for (const e of events) t[e.id] = { ev: e.ev, line: rivalLine(rivalOf.current[e.id], e.ev, talkSeq.current++ * 7 + e.id * 3) };
    setTalk(t);
  };

  usePlaying(onPlaying, phase !== 'setup');
  const activeHumans = players.filter((p) => p.kind === 'human' && !p.out);
  const current = activeHumans[turn];

  useEffect(() => { if (phase !== 'answer') return; const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, [phase]);
  useEffect(() => {
    if (phase === 'answer' && now > deadline && !answeredRef.current) onAnswer({ correct: false, score: 0, feedback: 'Time up', expected: '' }, { hintsUsed: 0, revealed: false, ms: answerSec * 1000, response: { kind: 'text', value: '' } });
  }, [now]); // eslint-disable-line

  const start = () => {
    const names = humans.map((h) => h.trim()).filter(Boolean);
    if (!names.length) { toast('Add at least one real player', undefined, 'warning'); return; }
    if (names.length + cpus.length < 2) { toast('Add someone to play against', 'A friend on this device, or a CPU Rigby. The Solo Challenge is the game for one.', 'warning'); return; }
    const total = elimination ? Math.max(rounds, (names.length + cpus.length) * 3) : rounds;
    const pool = buildPool({ subjectId: pick.subjectId, topicId: pick.topicId, types: TYPES, difficulty: 'mixed', count: total, quizFriendly: true });
    if (pool.length < LEAST) { tooFew(); return; }
    keepSetup({ humans: names, cpus, rounds, answerSec });
    let id = 1;
    const roster: Player[] = [
      ...names.map((n) => ({ id: id++, name: n, kind: 'human' as const, score: 0, correct: 0, out: false })),
      ...cpus.map((c) => ({ id: id++, name: rivalById(c.rival).name, kind: 'cpu' as const, level: c.level, rival: c.rival, score: 0, correct: 0, out: false })),
    ];
    rivalOf.current = Object.fromEntries(roster.filter((p) => p.rival).map((p) => [p.id, p.rival!]));
    setPlayers(roster);
    speak(roster.filter((p) => p.kind === 'cpu').map((p) => ({ id: p.id, ev: 'intro' })));
    setQs(pool); setQi(0); setTurn(0); setAnswers({}); setPhase('pass'); setEliminated(null);
    ensureStudyTracking(pick.subjectId, pick.topicId);
  };

  const beginTurn = () => { setTalk({}); answeredRef.current = false; setDeadline(Date.now() + answerSec * 1000); setNow(Date.now()); setPhase('answer'); };

  const onAnswer = (r: EvalResult, meta: AnswerMeta) => {
    if (answeredRef.current || !current) return;
    answeredRef.current = true;
    const a: Ans = { correct: r.correct, close: r.close, ms: meta.ms, points: points(r.correct, meta.ms) };
    const next = { ...answers, [current.id]: a };
    setAnswers(next);
    // the first player is you (named after your profile): your answers count towards your topic progress
    if (current.id === players.find((p) => p.kind === 'human')?.id) {
      const cq = qs[qi];
      recordAttempt({ session_id: null, question_id: cq.id, subject_id: cq.subject_id, topic_id: cq.topic_id, question_type: cq.type, difficulty: cq.difficulty, correct: r.correct, score: r.score, response_ms: meta.ms, hints_used: 0, revealed: false, submitted: JSON.stringify(meta.response), mode: 'competitive' });
    }
    if (turn + 1 < activeHumans.length) { setTurn(turn + 1); setPhase('pass'); return; }
    // all humans answered: simulate labeled CPU players, then reveal
    const q = qs[qi];
    const diffAdj = q.difficulty === 'hard' ? -0.15 : q.difficulty === 'easy' ? 0.1 : 0;
    players.filter((p) => p.kind === 'cpu' && !p.out).forEach((p) => {
      const correct = Math.random() < Math.min(0.97, Math.max(0.05, CPU_ACC[p.level!] + diffAdj));
      const ms = 3000 + Math.random() * 15000;
      next[p.id] = { correct, ms, points: points(correct, ms) };
    });
    setAnswers({ ...next });
    const updated = players.map((p) => (next[p.id] ? { ...p, score: p.score + next[p.id].points, correct: p.correct + (next[p.id].correct ? 1 : 0) } : p));
    setPlayers(updated);
    // the CPU Rigbys react: right or wrong, and now and then a word about the scoreboard
    const top = Math.max(...updated.filter((p) => !p.out).map((p) => p.score));
    speak(updated.filter((p) => p.kind === 'cpu' && !p.out && next[p.id]).map((p) => {
      const banter = Math.random() < 0.3;
      const ev: RivalEvent = banter ? (p.score === top ? 'lead' : 'behind') : next[p.id].correct ? 'correct' : 'wrong';
      return { id: p.id, ev };
    }));
    // the sound follows how the people at the keyboard did: anyone right, anyone close, or all wrong
    const mine = activeHumans.map((p) => next[p.id]).filter(Boolean);
    answerSound({ correct: mine.some((x) => x.correct), close: mine.some((x) => x.close) });
    setPhase('reveal');
  };

  const nextQuestion = () => {
    let ps = players;
    let elim: string | null = null;
    const qNum = qi + 1;
    const active = ps.filter((p) => !p.out);
    if (elimination && active.length > 1 && qNum % 3 === 0) {
      const minScore = Math.min(...active.map((p) => p.score));
      const lows = active.filter((p) => p.score === minScore);
      const loser = lows[Math.floor(Math.random() * lows.length)];
      ps = ps.map((p) => (p.id === loser.id ? { ...p, out: true } : p));
      elim = loser.name;
      setPlayers(ps);
      if (loser.kind === 'cpu') speak([{ id: loser.id, ev: 'out' }]); else setTalk({});
    }
    setEliminated(elim);
    const remaining = ps.filter((p) => !p.out);
    const humansLeft = remaining.filter((p) => p.kind === 'human');
    if (qNum >= qs.length || (elimination && remaining.length <= 1) || humansLeft.length === 0) {
      const winner = [...ps].sort((a, b) => (Number(a.out) - Number(b.out)) || (b.score - a.score))[0];
      speak(ps.filter((p) => p.kind === 'cpu').map((p) => ({ id: p.id, ev: p.id === winner.id ? 'win' : 'lose' })));
      setPhase('end'); play('levelup');
      // a person (not a computer Rigby) won against at least one opponent
      if (winner.kind === 'human' && ps.length > 1) unlockAchievement(elimination ? 'elimination_win' : 'quiz_show_win');
      return;
    }
    if (!elim) setTalk({});
    setQi(qNum); setTurn(0); setAnswers({}); setPhase('pass');
  };

  if (phase === 'setup') {
    return (
      <div className="study-scroll col" style={{ maxWidth: 700 }}>
        <p className="small muted" style={{ margin: 0 }}>
          {elimination ? 'Every 3 questions, the lowest score is eliminated. Last one standing wins.' : 'Everyone answers every question; faster correct answers earn more points.'}
          {' '}Real players take turns on this device (pass it along). The first player is you: your answers count for your progress.
        </p>
        <Group label="Real players">
          <div className="col">
            {humans.map((h, i) => (
              <div className="row" key={i}>
                <span className="badge good">Player</span>
                <input className="input" maxLength={24} aria-label={`Name of player ${i + 1}`} value={h} onChange={(e) => setHumans(humans.map((x, k) => (k === i ? e.target.value : x)))} />
                <button className="btn sm" disabled={humans.length <= 1} aria-label={`Remove ${h || `player ${i + 1}`}`} onClick={() => setHumans(humans.filter((_, k) => k !== i))}>×</button>
              </div>
            ))}
            <button className="btn sm" disabled={humans.length >= 6} onClick={() => setHumans([...humans, `Player ${humans.length + 1}`])}>+ Real player</button>
          </div>
        </Group>
        <Group label="CPU Rigbys (computer players)">
          <div className="col">
            {cpus.map((c, i) => (
              <div className="row cpu-row" key={i} title={rivalById(c.rival).mood}>
                <span className="rival-chip" style={{ borderColor: rivalById(c.rival).color }} aria-hidden><PixelRigby expression="neutral" skin={c.rival} size={30} /></span>
                <span className="badge sim">CPU</span>
                <select className="input grow" aria-label="Which Rigby" value={c.rival} onChange={(e) => setCpus(cpus.map((x, k) => (k === i ? { ...x, rival: e.target.value } : x)))}>
                  {RIVALS.filter((r) => r.id === c.rival || !cpus.some((x) => x.rival === r.id)).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
                <select className="input" aria-label="Difficulty" style={{ width: 130 }} value={c.level} onChange={(e) => setCpus(cpus.map((x, k) => (k === i ? { ...x, level: e.target.value as CpuLevel } : x)))}>
                  <option value="easy">Easy (~45%)</option><option value="normal">Normal (~65%)</option><option value="hard">Hard (~85%)</option>
                </select>
                <button className="btn sm" aria-label={`Remove ${rivalById(c.rival).name}`} onClick={() => setCpus(cpus.filter((_, k) => k !== i))}>×</button>
              </div>
            ))}
            <button className="btn sm" disabled={cpus.length >= Math.min(6, RIVALS.length)} onClick={() => setCpus([...cpus, { level: 'normal', rival: freeRival(cpus.map((x) => x.rival)) }])}>+ CPU Rigby</button>
            <span className="tiny muted">Every CPU player is a different Rigby with their own look, personality and trash talk. Hover one to read about them.</span>
          </div>
        </Group>
        <div className="grid two">
          {!elimination && <Field label={`Questions: ${rounds}`}><input type="range" className="slider" min={3} max={20} value={rounds} onChange={(e) => setRounds(Number(e.target.value))} /></Field>}
          <Field label={`Time for each question: ${answerSec} s`}><input type="range" className="slider" min={15} max={120} step={15} value={answerSec} onChange={(e) => setAnswerSec(Number(e.target.value))} /></Field>
        </div>
        <button className="btn primary lg" onClick={start}>Start {elimination ? 'Elimination' : 'Quiz Show'}</button>
      </div>
    );
  }

  const q = qs[qi];
  const stageTitle = elimination ? 'ELIMINATION' : 'QUIZ SHOW';
  /** what the host says for each moment of the show */
  const hostLine = (winnerName?: string) => {
    if (winnerName) return `And the winner is… ${winnerName}!`;
    if (phase === 'pass' && current) return `Question ${qi + 1}${elimination ? '' : ` of ${qs.length}`}! ${current.name}, you’re up.`;
    if (phase === 'answer' && current) return `${current.name}, here’s your question. ${answerSec} seconds!`;
    // a printed formula stands on the card below; the host only points at it
    if (phase === 'reveal' && q) return unsureCut(expectedText(q)) ? 'And here is the right answer!' : letters(clipText(`The answer is: ${expectedText(q)}`, 70));
    return '';
  };
  const board = (winnerId?: number) => (
    <ArenaStage title={stageTitle} players={players} talk={talk} winnerId={winnerId}
      host={hostLine(winnerId !== undefined ? players.find((p) => p.id === winnerId)?.name : undefined)}
      activeId={phase === 'pass' || phase === 'answer' ? current?.id : null}
      results={phase === 'reveal' ? answers : undefined} />
  );

  if (phase === 'end') {
    const ranked = [...players].sort((a, b) => (Number(a.out) - Number(b.out)) || (b.score - a.score));
    const winner = ranked[0];
    return (
      <div className="arena-play">
        {board(winner.id)}
        <div className="arena-desk col">
        <h2 className="pixel center" style={{ margin: 0 }}>{winner.kind === 'cpu' ? `${winner.name} (computer) wins!` : `${winner.name} wins!`}</h2>
        <div className="row" style={{ justifyContent: 'center' }}><button className="btn primary" onClick={start}>Rematch</button><button className="btn" onClick={() => setPhase('setup')}>Change players</button></div>
        </div>
      </div>
    );
  }

  return (
    <div className="arena-play">
      {board()}
      <div className="arena-desk col">
      <div className="row between"><span className="pixel">Question {qi + 1} / {qs.length}</span>{eliminated && <span className="badge bad">{eliminated} was eliminated</span>}</div>
      {phase === 'pass' && current && (
        <div className="host-ask"><HostPortrait />
        <div className="card center col" style={{ alignItems: 'center', padding: 24 }}>
          <div className="pixel" style={{ fontSize: '1.4rem' }}>{activeHumans.length > 1 ? `Pass the device to ${current.name}` : `${current.name}, ready?`}</div>
          <small className="muted">{answerSec} seconds per question.{activeHumans.length > 1 ? ' Others, no peeking!' : ''}</small>
          <button className="btn primary lg" autoFocus onClick={beginTurn}>I’m ready</button>
        </div></div>
      )}
      {phase === 'answer' && current && (
        <div className="host-ask"><HostPortrait />
        <div className="card col">
          <div className="row between"><strong>{current.name}’s turn</strong><span className="lcd" style={{ fontSize: '1.4rem' }}>{Math.max(0, Math.ceil((deadline - now) / 1000))}s</span></div>
          <div className="timer-bar"><span style={{ width: `${Math.max(0, (deadline - now) / (answerSec * 10))}%` }} /></div>
          <QuestionView q={q} onAnswered={onAnswer} hints={false} allowReveal={false} hideFeedback />
        </div></div>
      )}
      {phase === 'reveal' && (
        <div className="host-ask"><HostPortrait />
        <div className="card col">
          <Prompt q={q} />
          <Feedback q={q} r={{ correct: false, score: 0, feedback: '', expected: expectedText(q) }} revealed />
          <div className="row end"><button className="btn primary" autoFocus onClick={nextQuestion}>Continue ▸</button></div>
        </div></div>
      )}
      </div>
    </div>
  );
}

function getProfileName() { try { return getProfile().name; } catch { return 'Player 1'; } }

// ---------------- Solo Challenge ----------------
function Solo({ pick, onPlaying }: { pick: PickerValue; onPlaying: (on: boolean) => void }) {
  const [seconds, setSeconds] = useState(() => savedSetup().soloSec ?? 90);
  const [qs, setQs] = useState<Question[]>([]);
  const [qi, setQi] = useState(0);
  const [score, setScore] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [phase, setPhase] = useState<'setup' | 'play' | 'end'>('setup');
  usePlaying(onPlaying, phase !== 'setup');
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(Date.now());
  // the result is counted here, so the last answer is in it whichever way the game ends
  const sess = useRef<{ id: number; source: string; factor: number; started: number; xp: number; coins: number; total: number; correct: number; score: number; best: number | null; over: boolean }>(null as any);
  const metric = `score:${pick.subjectId ?? 'all'}:${seconds}`;
  const best = useDbQuery(() => bestRecord('solo', metric, false), [metric]);
  const wait = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(wait.current), []);

  useEffect(() => { if (phase !== 'play') return; const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t); }, [phase]);
  useEffect(() => { if (phase === 'play' && now >= deadline) end(); }, [now]); // eslint-disable-line

  const start = () => {
    const pool = buildPool({ subjectId: pick.subjectId, topicId: pick.topicId, types: TYPES, difficulty: 'adaptive', count: Math.max(40, Math.round(seconds / 2)), quizFriendly: true });
    if (pool.length < LEAST) { tooFew(); return; }
    keepSetup({ soloSec: seconds });
    const source = sessionSource('solo', pick.subjectId, pick.topicId);
    sess.current = { id: startPracticeSession({ subject_id: pick.subjectId, topic_id: pick.topicId, mode: 'solo', difficulty: 'adaptive' }), source, factor: sessionFactor(source), started: Date.now(), xp: 0, coins: 0, total: 0, correct: 0, score: 0, best, over: false };
    ensureStudyTracking(pick.subjectId, pick.topicId);
    setQs(pool); setQi(0); setScore(0); setCorrect(0); setDeadline(Date.now() + seconds * 1000); setNow(Date.now()); setPhase('play');
  };

  const onAnswer = (r: EvalResult, meta: AnswerMeta) => {
    const q = qs[qi];
    if (sess.current.over) return;
    recordAttempt({ session_id: sess.current.id, question_id: q.id, subject_id: q.subject_id, topic_id: q.topic_id, question_type: q.type, difficulty: q.difficulty, correct: r.correct, score: r.score, response_ms: meta.ms, hints_used: 0, revealed: false, submitted: JSON.stringify(meta.response), mode: 'competitive' });
    const rw = rewardAnswer(q, r.correct, true, sess.current.factor);
    sess.current.xp += rw.xp; sess.current.coins += rw.coins; sess.current.total++;
    if (r.correct) { sess.current.score += points(true, meta.ms); sess.current.correct++; setScore(sess.current.score); setCorrect(sess.current.correct); }
    wait.current = setTimeout(() => { if (qi + 1 < qs.length) setQi(qi + 1); else end(); }, r.correct ? 650 : 1100);
  };

  const end = () => {
    const s = sess.current;
    if (s.over) return;
    s.over = true;
    clearTimeout(wait.current);
    setPhase('end');
    finishPracticeSession(s.id, { total: s.total, correct: s.correct, score: s.correct, duration_ms: Date.now() - s.started, xp: s.xp, coins: s.coins });
    if (s.total) { closeSession(s.source); addMinigameRecord('solo', metric, s.score, { correct: s.correct, total: s.total, seconds }); }
    const share = Math.round((s.correct / Math.max(1, s.total)) * 100);
    emit('companion', { event: share >= 80 ? 'practice_end_good' : share >= 50 ? 'practice_end_ok' : 'practice_end_low', context: { score: share } });
    try { checkAchievements(); } catch { /* */ }
    play('levelup');
  };

  if (phase === 'setup') return (
    <div className="study-scroll col" style={{ maxWidth: 600 }}>
      <p className="small muted" style={{ margin: 0 }}>Answer as many as you can before time runs out. Fast correct answers score more. Solo results count toward your progress and rewards.</p>
      <Field label={`Time: ${seconds}s`}><input type="range" className="slider" min={30} max={300} step={30} value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} /></Field>
      {best !== null && <div className="small">Your best with this time: <strong>{best}</strong> points</div>}
      <button className="btn primary lg" onClick={start}>Start Solo Challenge</button>
    </div>
  );

  if (phase === 'end') return (
    <div className="study-scroll col">
      <h2 className="pixel">Time!</h2>
      <div className="grid three">
        <div className="stat"><div className="k">Score</div><div className="v">{score}</div></div>
        <div className="stat"><div className="k">Correct</div><div className="v">{correct}/{sess.current.total}</div></div>
        <div className="stat"><div className="k">Rewards</div><div className="v">+{sess.current.xp}</div><div className="small muted">XP · +{sess.current.coins} coins</div></div>
      </div>
      {score > 0 && (sess.current.best === null || score > sess.current.best) && <div className="feedback ok">New personal best!</div>}
      <div className="row"><button className="btn primary" autoFocus onClick={start}>Play again</button><button className="btn" onClick={() => setPhase('setup')}>Change the time</button></div>
    </div>
  );

  return (
    <div className="study-scroll col">
      <div className="row between"><span className="pixel">Score {score} · {correct} correct</span><span className="lcd" style={{ fontSize: '1.6rem' }}>{Math.max(0, Math.ceil((deadline - now) / 1000))}s</span></div>
      <div className="timer-bar"><span style={{ width: `${Math.max(0, ((deadline - now) / (seconds * 1000)) * 100)}%` }} /></div>
      <div className="host-ask"><HostPortrait /><div className="card"><QuestionView key={qi} q={qs[qi]} onAnswered={onAnswer} hints={false} allowReveal={false} /></div></div>
    </div>
  );
}
