// Widget bodies for the board. Each one shows live data and its own quick actions;
// the ↗ button on a widget opens the full app in the focus panel.
import { lazy, Suspense, useEffect, useRef, useState, type FC, type ReactNode } from 'react';
import { AddFilesButton } from '@/components/AddFiles';
import { useImport, BUSY, PENDING } from '@/features/importer/importStore';
import { examIn } from '@/features/subjects/exam';
import { countCards } from '@/database/repos/cards';
import { Cassette } from '@/features/spotify/Cassette';
import { DeskScene } from '@/features/pins/DeskScene';
import { unlockAchievement } from '@/services/rewards';
import { InkNote } from '@/components/InkNote';
import { EXPRESSION_MAP } from '@/features/companion/companionConfig';
import { PixelIcon } from '@/components/PixelIcon';
import { PixelSprite, PixelScene, dayPhase } from '@/components/PixelArt';
import { RoomView } from '@/features/room/RoomView';
import { PinboardMini } from '@/features/pinboard/PinboardMini';
import { openApp, minigameMinutesLeft } from '@/stores/shellStore';
import { useSettings } from '@/stores/settingsStore';
import { useTimer } from '@/stores/timerStore';
import { useCompanion } from '@/stores/companionStore';
import { useDbQuery, useNow } from '@/hooks/useDb';
import { isPaused, useQuiz } from '@/features/practice/quizState';
import { studySecondsOn, studyDays, studyStreak, dailyStudySeries, dueReviews, topicProgressMap, recentAccuracy, topicRollup, subjectMastery } from '@/database/repos/progress';
import { listSubjects, listAllTopics } from '@/database/repos/subjects';
import { listNotes, saveNote, getProfile, bestRecord } from '@/database/repos/misc';
import { scalar } from '@/database/db';
import { countFiles } from '@/database/repos/documents';
import { levelFromXp, ACHIEVEMENTS } from '@/config/rewards';
import { unlockedAchievements } from '@/services/rewards';
import { MINIGAMES } from '@/config/minigames';
import { formatClock, formatDuration, formatMs, localDate, plural } from '@/utils';
import { pickFilesWeb } from '@/services/platform';
import { fileToDataUrl } from '@/features/companion/customSprites';
import { CompanionSprite } from '@/features/companion/CompanionSprite';
import { useSpotify, togglePlay, next as spNext, previous as spPrev } from '@/features/spotify/spotify';
import { useLocal, toggleLocal, step as localStep } from '@/features/spotify/localPlayer';
import { useActiveSource, useNowPlaying, safely } from '@/features/spotify/NowPlayingMini';
import { Vinyl, Marquee } from '@/features/spotify/FloatingPlayer';
import { toast } from '@/components/ui';
import { play } from '@/services/sound';
import { PAGE_OPTIONS, type WidgetDef, type PageId } from './boardConfig';

const Tile = ({ icon, label, onClick, sub }: { icon: string; label: string; onClick: () => void; sub?: ReactNode }) => (
  <button className="w-tile" onClick={onClick}>
    <span className="w-tile-icon"><PixelIcon name={icon} size={26} /></span>
    <span className="w-tile-label">{label}</span>
    {sub && <span className="w-tile-sub">{sub}</span>}
  </button>
);

// ---------------- today ----------------
function SceneW() {
  const now = useNow(30000);
  const name = useDbQuery(() => getProfile().name, []) ?? '';
  const ph = dayPhase(now);
  const hello = { dawn: 'Early bird', day: 'Good day', dusk: 'Good evening', night: 'Cozy night' }[ph];
  return (
    <div className="w-scene">
      <PixelScene className="w-scene-canvas" words />
      <div className="w-scene-text">
        <div className="lcd w-scene-clock">{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div>
        <div className="w-scene-date">{now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
        <div className="w-scene-hello pixel">{hello}, {name || 'friend'} ✿</div>
      </div>
    </div>
  );
}

function FocusW() {
  const t = useTimer();
  const goal = useSettings((s) => s.settings.study.dailyGoalMinutes);
  const data = useDbQuery(() => ({ today: studySecondsOn(localDate()), streak: studyStreak().current }), []);
  const today = data?.today ?? 0;
  const pct = Math.min(1, today / 60 / Math.max(1, goal));
  return (
    <div className="w-focus">
      <div className="w-focus-clock">
        <span className={`lcd ${t.running && t.idle ? 'muted' : ''}`}>{t.running ? (t.phase === 'break' ? formatClock(t.breakSec) : formatClock(t.activeSec)) : formatDuration(today)}</span>
        <span className="tiny muted">{t.running ? (t.phase === 'break' ? 'break' : t.paused ? 'paused' : t.idle ? 'idle: paused' : 'focusing') : 'studied today'}</span>
      </div>
      <div className="col grow" style={{ gap: 6, minWidth: 0 }}>
        <div className="progress sm" title={`Daily goal ${goal} min`}><span style={{ width: `${pct * 100}%` }} /></div>
        <div className="row between tiny"><span>goal {goal}m</span><span>streak {data?.streak ?? 0}d</span></div>
        <div className="row" style={{ gap: 6 }}>
          {!t.running && <>
            <button className="btn sm primary" onClick={() => t.start({ mode: 'stopwatch' })}>Start</button>
            <button className="btn sm" onClick={() => t.start({ mode: 'pomodoro' })}>Pomodoro</button>
          </>}
          {t.running && <>
            {t.paused ? <button className="btn sm primary" onClick={t.resume}>Resume</button> : <button className="btn sm" onClick={t.pause}>Pause</button>}
            <button className="btn sm ghost" onClick={() => t.stop()}>Stop</button>
          </>}
        </div>
      </div>
    </div>
  );
}

function NextW() {
  const pick = useDbQuery(() => {
    const prog = topicProgressMap();
    const subjects = new Map(listSubjects().map((s) => [s.id, s]));
    const everything = listAllTopics();
    const roll = topicRollup(everything, prog);
    // the subject with the next exam comes first, as long as something in it is not known well yet
    const days = (id: number) => { const s = subjects.get(id), e = s && examIn(s); return e && e.days <= 21 ? e.days : 999; };
    const topics = everything.filter((t) => t.parent_id === null).sort((a, b) => days(a.subject_id) - days(b.subject_id));
    // a topic counts as started when it or any of its subtopics has been studied
    const started = (id: number) => prog.has(id) || everything.some((c) => c.parent_id === id && prog.has(c.id));
    const m = (id: number) => roll.get(id) ?? 0;
    const weak = topics.filter((t) => started(t.id) && m(t.id) < 0.6).sort((a, b) => days(a.subject_id) - days(b.subject_id) || m(a.id) - m(b.id))[0];
    const fresh = topics.find((t) => !started(t.id));
    const t = weak ?? fresh ?? topics[0];
    return t ? { topic: t, subject: subjects.get(t.subject_id), mastery: m(t.id), weak: !!weak } : null;
  }, []);
  if (!pick) return <NoneYet>Add a file, and the next thing to study shows up here.</NoneYet>;
  const go = (tab: string) => openApp('study', { tab, subjectId: pick.topic.subject_id, topicId: pick.topic.id });
  return (
    <div className="col" style={{ gap: 6, height: '100%' }}>
      <div className="row" style={{ gap: 8 }}>
        <span className="w-dot" style={{ background: pick.subject?.color ?? 'var(--c-primary)' }} />
        <span className="tiny hud muted">{pick.subject?.name}{pick.weak ? ' · needs review' : ' · new'}</span>
      </div>
      <strong className="w-next-title">{pick.topic.name}</strong>
      <div className="row" style={{ gap: 8 }}>
        <div className="progress sm grow" title={`Mastery ${Math.round(pick.mastery * 100)}%`}><span style={{ width: `${pick.mastery * 100}%` }} /></div>
        <span className="tiny muted">{Math.round(pick.mastery * 100)}%</span>
      </div>
      <div className="row" style={{ gap: 6, marginTop: 'auto' }}>
        <button className="btn sm primary" onClick={() => go('teach')}>Teach me</button>
        <button className="btn sm" onClick={() => openApp('practice', { subjectId: pick.topic.subject_id, topicId: pick.topic.id })}>Practice</button>
      </div>
    </div>
  );
}

/** What is waiting today: exams, questions and cards that come back, and a quiz that was not finished. */
function PlanW() {
  const now = useNow(60_000);
  const today = localDate(now);
  const paused = useQuiz(isPaused);
  const d = useDbQuery(() => {
    const subjects = listSubjects();
    return {
      any: subjects.length > 0,
      exams: subjects.flatMap((s) => { const e = examIn(s, today); return e ? [{ s, ...e }] : []; }).sort((a, b) => a.days - b.days).slice(0, 3),
      due: dueReviews().reduce((n, r) => n + r.n, 0),
      cards: countCards({ due: true }),
    };
  }, [today]);
  if (!d.any) return <NoneYet>Drop in a PDF, slides, a document or a photo of your notes. Rigby turns it into lessons, quizzes and flashcards.</NoneYet>;
  return (
    <ul className="w-plan">
      {d.exams.map((e) => (
        <li key={e.s.id}><button onClick={() => openApp('study', { subjectId: e.s.id })} className={e.days <= 3 ? 'soon' : ''}><span className="w-dot" style={{ background: e.s.color }} /><span className="grow">{e.s.name}</span><strong>{e.text}</strong></button></li>
      ))}
      {paused && <li><button onClick={() => openApp('practice')}><PixelIcon name="practice" size={18} /><span className="grow">A quiz is waiting for you</span><strong>Go on</strong></button></li>}
      {d.due > 0 && <li><button onClick={() => openApp('practice', { only: 'due' })}><PixelIcon name="repeat" size={18} /><span className="grow">{plural(d.due, 'question')} to repeat</span><strong>Review</strong></button></li>}
      {d.cards > 0 && <li><button onClick={() => openApp('practice', { tab: 'cards' })}><PixelIcon name="cards" size={18} /><span className="grow">{plural(d.cards, 'flashcard')} to repeat</span><strong>Review</strong></button></li>}
      {!d.due && !d.cards && !paused && <li className="small muted">Nothing to repeat today. Questions you miss come back here the next day.</li>}
      {!d.exams.length && <li><button onClick={() => openApp('subjects')}><PixelIcon name="calendar" size={18} /><span className="grow muted">When is your next exam?</span><strong>Set the day</strong></button></li>}
    </ul>
  );
}

function MusicW() {
  const src = useActiveSource();
  const sp = useSpotify((s) => s.now);
  const status = useSpotify((s) => s.status);
  const loc = useLocal((s) => (s.index >= 0 ? s.tracks[s.index] : null));
  const locPlaying = useLocal((s) => s.playing);
  const title = src === 'spotify' ? sp?.title : loc?.title;
  const artist = src === 'spotify' ? sp?.artist : loc?.artist;
  const playing = src === 'spotify' ? !!sp?.playing : locPlaying;
  const art = useNowPlaying().art;
  const skin = useSettings((s) => s.settings.playerSkin);
  return (
    <div className={`w-music skin-${skin}`}>
      {skin === 'cassette'
        ? <Cassette playing={playing} label={src ? title : undefined} size={10} />
        : art
        ? <img className="w-music-art" src={art} alt="" />
        : <span className={`w-music-tape ${playing ? 'spin' : ''}`}><PixelSprite name="cassette" scale={4} /></span>}
      <div className="col grow" style={{ minWidth: 0, gap: 4 }}>
        {src ? <>
          <strong className="ellipsis">{title}</strong>
          <span className="tiny muted ellipsis">{artist || 'Unknown artist'}</span>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn sm" aria-label="Previous song" title="Previous song" onClick={() => (src === 'spotify' ? safely(spPrev) : void localStep(-1))}><PixelIcon name="prev" size={16} /></button>
            <button className="btn sm primary" aria-label={playing ? 'Pause' : 'Play'} onClick={() => (src === 'spotify' ? safely(togglePlay) : toggleLocal())}><PixelIcon name={playing ? 'pause' : 'play'} size={14} /></button>
            <button className="btn sm" aria-label="Next" onClick={() => (src === 'spotify' ? safely(spNext) : void localStep(1))}><PixelIcon name="next" size={14} /></button>
          </div>
        </> : <>
          <strong>Quiet for now</strong>
          <span className="tiny muted">{status === 'connected' ? 'Pick a playlist to study to.' : 'Connect Spotify or play your own files.'}</span>
          <div><button className="btn sm" onClick={() => openApp('music')}>{status === 'connected' ? 'Choose music' : 'Set up music'}</button></div>
        </>}
      </div>
    </div>
  );
}

/** Album: the cover, a record sliding out of its sleeve (spinning while it plays), and the song. */
function AlbumW() {
  const np = useNowPlaying();
  const status = useSpotify((s) => s.status);
  return (
    <div className={`w-album ${np.playing ? 'playing' : ''}`}>
      <button className="w-album-stage" onClick={() => openApp('music')} aria-label={np.src ? `${np.title} by ${np.artist || 'unknown artist'}. Open Music` : 'Open Music'}>
        <span className="w-album-vinyl"><Vinyl spinning={np.playing} art={np.art} size={0} /></span>
        <span className="w-album-sleeve">
          {np.art ? <img src={np.art} alt="" /> : <span className="w-album-blank"><PixelIcon name="music" size={40} /></span>}
        </span>
      </button>
      <div className="w-album-text">
        <span className="w-album-title"><Marquee text={np.src ? np.title : 'Nothing playing'} on={np.playing && np.title.length > 16} /></span>
        <span className="tiny muted ellipsis">{np.src ? (np.artist || 'Unknown artist') + (np.album ? ` · ${np.album}` : '') : status === 'connected' ? 'Pick a playlist in Music' : 'Play something to see its cover'}</span>
      </div>
    </div>
  );
}

function CalendarW() {
  const now = useNow(60000);
  const y = now.getFullYear(), m = now.getMonth();
  const days = new Date(y, m + 1, 0).getDate(), first = new Date(y, m, 1).getDay();
  const studied = useDbQuery(() => studyDays(localDate(new Date(y, m, 1)), localDate(new Date(y, m, days))), [y, m]);
  const exams = useDbQuery(() => new Map(listSubjects().filter((s) => s.exam_date).map((s) => [s.exam_date!, s.name])), []);
  return (
    <div className="w-cal">
      <div className="w-cal-head"><span className="pixel">{now.toLocaleString(undefined, { month: 'long' })}</span><span className="tiny muted">{plural(studied.size, 'study day')}</span></div>
      <div className="w-cal-grid">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i} className="w-cal-h">{d}</span>)}
        {Array.from({ length: first }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const d = i + 1, date = localDate(new Date(y, m, d));
          const exam = exams.get(date), on = studied.has(date);
          return <span key={d} className={`w-cal-d ${d === now.getDate() ? 'today' : ''} ${on ? 'on' : ''} ${exam ? 'exam' : ''}`} title={exam ? `${exam} exam` : on ? 'Studied 5 minutes or more' : undefined}>{d}</span>;
        })}
      </div>
    </div>
  );
}

// ---------------- learn ----------------
function StudyW() {
  return (
    <div className="w-tiles three">
      <Tile icon="study" label="Teach me" onClick={() => openApp('study', { tab: 'teach' })} sub="lessons from your files" />
      <Tile icon="library" label="Ask" onClick={() => openApp('study', { tab: 'ask' })} sub="answers with the page" />
      <Tile icon="solvers" label="Solve it" onClick={() => openApp('study', { tab: 'solve' })} sub="hints, step checks" />
    </div>
  );
}

function SubjectsW() {
  const rows = useDbQuery(() => {
    const topics = listAllTopics();
    const roll = topicRollup(topics);
    return listSubjects().map((s) => ({
      s, n: topics.filter((t) => t.subject_id === s.id).length, mastery: subjectMastery(s.id, topics, roll),
    }));
  }, []) ?? [];
  if (!rows.length) return <NoneYet>Every subject you study gets a line here.</NoneYet>;
  return (
    <ul className="w-subjects">
      {rows.map(({ s, n, mastery }) => (
        <li key={s.id}>
          <button onClick={() => openApp('study', { subjectId: s.id })} title={[plural(n, 'topic'), `${Math.round(mastery * 100)}% learned`, examIn(s)?.text].filter(Boolean).join(' · ')}>
            <span className="w-dot" style={{ background: s.color || 'var(--c-primary)' }} />
            <span className="grow ellipsis">{s.name}</span>
            <span className="tiny muted">{Math.round(mastery * 100)}%</span>
          </button>
          <div className="w-bar"><span style={{ width: `${mastery * 100}%`, background: s.color || 'var(--c-chart)' }} /></div>
        </li>
      ))}
      <li className="w-subjects-add"><AddFilesButton className="btn sm" /></li>
    </ul>
  );
}

function PracticeW() {
  const acc = useDbQuery(() => recentAccuracy(listAllTopics().map((t) => t.id), 30), []);
  const due = useDbQuery(() => dueReviews().reduce((n, r) => n + r.n, 0), []);
  const any = useDbQuery(() => scalar<number>('SELECT EXISTS(SELECT 1 FROM questions WHERE hidden = 0)') === 1, []);
  if (due > 0) return (
    <div className="w-center">
      <div className="lcd w-big">{due}</div>
      <div className="tiny muted">{due === 1 ? 'question comes back' : 'questions come back'} today</div>
      <button className="btn sm primary" onClick={() => openApp('practice', { only: 'due' })}>Review {due === 1 ? 'it' : 'them'}</button>
    </div>
  );
  return (
    <div className="w-center">
      <div className="lcd w-big">{acc?.n ? `${Math.round(acc.acc * 100)}%` : '—'}</div>
      <div className="tiny muted">{acc?.n ? `last ${acc.n} answers` : any ? 'no answers yet' : 'no questions yet'}</div>
      <button className="btn sm primary" disabled={!any} onClick={() => openApp('practice')}>Quick quiz</button>
    </div>
  );
}

function LibraryW() {
  const files = useDbQuery(() => countFiles(), []);
  const left = useImport((s) => (s.working ? s.jobs.filter((j) => BUSY.includes(j.stage) || PENDING.includes(j.stage)).length : 0));
  return (
    <div className="w-center">
      <PixelIcon name="library" size={28} />
      <button className="link small" onClick={() => openApp('library')}>{left ? `Reading ${plural(left, 'file')}…` : files ? plural(files, 'file') : 'No files yet'}</button>
      <AddFilesButton className="btn sm primary" />
    </div>
  );
}

/** what a widget says before there is anything to study */
const NoneYet = ({ children }: { children: ReactNode }) => (
  <div className="w-center"><p className="small" style={{ margin: 0 }}>{children}</p><AddFilesButton className="btn sm primary" /></div>
);

function SolversW() {
  const own = useDbQuery(() => (scalar<number>("SELECT EXISTS(SELECT 1 FROM topics WHERE extras LIKE '%\"formulas\":[{%')") ?? 0) === 1, []);
  return (
    <div className="w-tiles three">
      <Tile icon="solvers" label="Calculus" onClick={() => openApp('solvers', { kit: 'diffcal' })} sub="derivatives, limits" />
      <Tile icon="solvers" label="Chemistry" onClick={() => openApp('solvers', { kit: 'chem' })} sub="pH, cells, nuclear" />
      {own
        ? <Tile icon="doc" label="Your formulas" onClick={() => openApp('solvers', { kit: 'own' })} sub="from your files" />
        : <Tile icon="solvers" label="Statistics" onClick={() => openApp('solvers', { kit: 'mmw' })} sub="averages, mod math" />}
    </div>
  );
}

// ---------------- tools ----------------
const CalcPad = lazy(() => import('./CalcWidget'));
const CalcW = () => <Suspense fallback={<div className="w-calc" />}><CalcPad /></Suspense>;

/** One note you can type on and draw on, right on the board. Pick another note or start a new one. */
function NotesW() {
  const notes = useDbQuery(() => listNotes().slice(0, 8), []) ?? [];
  const [pick, setPick] = useState<number | null>(null);
  const cur = notes.find((n) => n.id === pick) ?? notes[0] ?? null;
  const [draft, setDraft] = useState({ body: cur?.body ?? '', ink: cur?.ink ?? '' });
  const idRef = useRef<number | null>(cur?.id ?? null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<{ body: string; ink: string } | null>(null);

  const flush = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const d = pending.current;
    pending.current = null;
    if (!d) return;
    const title = (d.body.split('\n')[0] || 'Sketch').slice(0, 60);
    if (idRef.current) {
      const n = notes.find((x) => x.id === idRef.current);
      saveNote({ id: idRef.current, title: n?.title && n.title !== 'New note' ? n.title : title, body: d.body, ink: d.ink, subject_id: n?.subject_id ?? null });
    } else if (d.body.trim() || d.ink) {
      idRef.current = saveNote({ title, body: d.body, ink: d.ink });
      unlockAchievement('note_taker');
      setPick(idRef.current);
    }
  };
  // switching notes: save the old one, load the new one
  useEffect(() => {
    if (cur?.id === idRef.current && pending.current) return;
    flush();
    idRef.current = cur?.id ?? null;
    setDraft({ body: cur?.body ?? '', ink: cur?.ink ?? '' });
  }, [cur?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (patch: { body?: string; ink?: string }) => {
    const d = { ...draft, ...patch };
    setDraft(d);
    pending.current = d;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 500);
  };
  const fresh = () => {
    flush();
    const id = saveNote({ title: 'New note', body: '', ink: '' });
    idRef.current = id;
    setPick(id);
    setDraft({ body: '', ink: '' });
    play('click');
  };

  return (
    <div className="w-ink col">
      <div className="row w-ink-head">
        <select className="input" value={cur?.id ?? ''} onChange={(e) => { flush(); setPick(e.target.value ? +e.target.value : null); }} aria-label="Which note">
          {!notes.length && <option value="">New note</option>}
          {notes.map((n) => <option key={n.id} value={n.id}>{n.title || 'Untitled'}</option>)}
        </select>
        <button className="btn sm" onClick={fresh} title="Start a new note" aria-label="New note">＋</button>
        <button className="btn sm" onClick={() => { flush(); openApp('notes'); }} title="Open all notes" aria-label="Open the Notes app">↗</button>
      </div>
      <InkNote compact body={draft.body} ink={draft.ink} onChange={change} label="Quick note" placeholder="Type a note, or pick ✎ to draw…" />
    </div>
  );
}

function DeskW() {
  return (
    <div className="w-desk">
      <DeskScene />
      <div className="w-desk-bar">
        <button className="btn sm primary" onClick={() => openApp('desk', { side: 'pin' })}>Pin up</button>
        <button className="btn sm" onClick={() => openApp('desk', { side: 'desk' })}>Decorate</button>
      </div>
    </div>
  );
}

function ShelfW() {
  const [bob, setBob] = useState<string | null>(null);
  const poke = (k: string) => { setBob(k); play('click'); setTimeout(() => setBob(null), 500); };
  return (
    <div className="w-shelf" aria-label="A little desk shelf">
      <div className="w-shelf-items">
        <button className={bob === 'plant' ? 'bob' : ''} onClick={() => poke('plant')} aria-label="Plant"><PixelSprite name="plant" scale={3} /></button>
        <button className={bob === 'books' ? 'bob' : ''} onClick={() => poke('books')} aria-label="Books"><PixelSprite name="books" scale={3} /></button>
        <button className={bob === 'latte' ? 'bob' : ''} onClick={() => poke('latte')} aria-label="Matcha latte"><PixelSprite name="latte" scale={3} /></button>
      </div>
      <div className="w-shelf-board" />
    </div>
  );
}

function ShortcutsW() {
  const apps: [string, string, string][] = [['phone', 'phone', 'Phone'], ['notifications', 'bell', 'Alerts'], ['timer', 'timer', 'Timer'], ['calculator', 'calculator', 'Calc'], ['library', 'library', 'My files'], ['subjects', 'subjects', 'Subjects']];
  return <div className="w-tiles six">{apps.map(([id, icon, label]) => <Tile key={id} icon={icon} label={label} onClick={() => openApp(id)} />)}</div>;
}

// ---------------- play ----------------
function GamesW() {
  useDbQuery(() => studySecondsOn(localDate()), []); // refresh lock state as study time grows
  const unlock = useSettings((s) => s.settings.minigames);
  useTimer((s) => Math.floor(s.activeSec / 30));
  return (
    <div className="w-games">
      {MINIGAMES.map((g) => {
        const left = minigameMinutesLeft(g.id);
        const need = unlock.unlockMinutes[g.id] ?? g.defaultUnlockMinutes;
        const best = g.id === 'memory' ? null : g.id === 'chess' ? bestRecord('chess', 'moves') : bestRecord('rubiks', 'time_ms');
        return (
          <button key={g.id} className={`w-game ${left ? 'locked' : ''}`} onClick={() => openApp(g.appId)}>
            <span className="w-game-icon"><PixelIcon name={g.id === 'rubiks' ? 'cube' : g.id === 'chess' ? 'chess' : 'star'} size={30} /></span>
            <span className="col grow" style={{ minWidth: 0, gap: 3, alignItems: 'flex-start' }}>
              <strong className="ellipsis">{g.name}</strong>
              {left
                ? <><span className="tiny muted">study {left} more min</span><span className="w-bar"><span style={{ width: `${need ? ((need - left) / need) * 100 : 100}%` }} /></span></>
                : <span className="tiny muted">{best ? (g.id === 'chess' ? `best win: ${best} moves` : `best ${formatMs(best)}`) : 'unlocked: play!'}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ArenaW() {
  return (
    <div className="w-center">
      <PixelIcon name="competitive" size={30} />
      <div className="tiny muted">Show · Elimination · Solo</div>
      <button className="btn sm primary" onClick={() => openApp('competitive')}>Play</button>
    </div>
  );
}

function RewardsW() {
  const data = useDbQuery(() => {
    const p = getProfile();
    const got = unlockedAchievements();
    return { p, got: got.size, nextA: ACHIEVEMENTS.find((a) => !got.has(a.id)) };
  }, []);
  if (!data) return null;
  const lvl = levelFromXp(data.p.xp);
  return (
    <div className="w-rewards">
      <div className="row" style={{ gap: 10 }}>
        <span className="w-coin" title="Coins: spend them in the Cozy Store"><PixelIcon name="coin" size={20} /><span className="lcd">{data.p.coins}</span></span>
        <span className="hud tiny">LVL {lvl.level}</span>
        <div className="progress sm grow" title={`${lvl.into}/${lvl.needed} XP`}><span style={{ width: `${lvl.progress * 100}%` }} /></div>
      </div>
      {data.nextA && <div className="w-next-ach" title={data.nextA.description}><PixelIcon name="star" size={16} /><span className="small"><strong>{data.nextA.name}</strong>: {data.nextA.description}</span></div>}
      <div className="row" style={{ gap: 6 }}>
        <span className="tiny muted grow w-ach-count">{data.got}/{ACHIEVEMENTS.length} badges</span>
        <button className="btn sm" onClick={() => openApp('rewards')}>Badges</button>
        <button className="btn sm primary" onClick={() => openApp('store')}>Cozy Store</button>
      </div>
    </div>
  );
}

function RoomW() {
  return <RoomView />;
}

// ---------------- you ----------------
function ProgressW() {
  const series = useDbQuery(() => dailyStudySeries(7), []) ?? [];
  const max = Math.max(1, ...series.map((d) => d.seconds));
  const total = series.reduce((s, d) => s + d.seconds, 0);
  return (
    <div className="col" style={{ gap: 6, height: '100%' }}>
      <div className="row between"><span className="small"><strong>{formatDuration(total)}</strong> this week</span></div>
      <div className="w-spark" role="img" aria-label={`Study minutes per day: ${series.map((d) => `${d.date.slice(5)} ${Math.round(d.seconds / 60)}`).join(', ')}`}>
        {series.map((d) => (
          <div key={d.date} className="w-spark-col" title={`${new Date(d.date + 'T00:00').toLocaleDateString(undefined, { weekday: 'short' })}: ${Math.round(d.seconds / 60)} min`}>
            <span className="w-spark-bar" style={{ height: `${Math.max(d.seconds ? 6 : 2, (d.seconds / max) * 100)}%` }} />
            <span className="w-spark-l">{new Date(d.date + 'T00:00').toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Rigby's card: a round portrait that follows his mood, his name, and a quick way to say hi. */
function CompanionW() {
  const { expression, talking, react, openGuide } = useCompanion();
  const name = useSettings((s) => s.settings.companion.name);
  const mood = EXPRESSION_MAP[expression]?.label ?? 'Neutral';
  return (
    <div className="w-companion">
      <span className="w-comp-wrap">
        <button className={`w-comp-portrait ${talking ? 'talking' : ''}`} onClick={() => react('greeting')} title={`Say hi to ${name}`} aria-label={`Say hi to ${name}`}>
          <CompanionSprite expression={expression} talking={talking} size={80} />
        </button>
        {/* a small round badge on the portrait, so it fits however narrow the widget is */}
        <button className="w-comp-ask" onClick={() => openGuide()} title={`Ask ${name} how something works`} aria-label={`Ask ${name} how something works`}>?</button>
      </span>
      <div className="w-comp-info">
        <span className="w-companion-name pixel">{name}</span>
        <span className="tiny muted">{talking ? 'talking…' : `feeling ${mood.toLowerCase()}`}</span>
        <button className="btn sm" onClick={() => react('greeting')}>Say hi</button>
      </div>
    </div>
  );
}

function ArtW() {
  const art = useSettings((s) => s.settings.board.art);
  const update = useSettings((s) => s.update);
  const pick = async () => {
    const [f] = await pickFilesWeb('image/png,image/gif,image/jpeg,image/webp', false);
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { toast('Image too large', 'Pick an image under 5 MB.', 'warning'); return; }
    update({ board: { art: await fileToDataUrl(f) } });
  };
  return (
    <div className="w-art">
      <div className="w-art-frame">
        {art ? <img src={art} alt="Your art" className="pixelated" /> : <PixelScene phase="dusk" className="w-art-canvas" />}
      </div>
      <div className="row" style={{ gap: 6, justifyContent: 'center' }}>
        <button className="btn sm" onClick={pick}>{art ? 'Change' : 'Hang your art…'}</button>
        {art && <button className="btn sm ghost" onClick={() => update({ board: { art: null } })}>Reset</button>}
      </div>
    </div>
  );
}

function SettingsW() {
  const audio = useSettings((s) => s.settings.audio);
  const update = useSettings((s) => s.update);
  return (
    <div className="w-center">
      <button className="btn sm" onClick={() => update({ audio: { muted: !audio.muted } })}>{audio.muted ? 'Sound off' : 'Sound on'}</button>
      <button className="btn sm ghost" onClick={() => openApp('settings')}>All settings</button>
    </div>
  );
}

export const WIDGET_BODIES: Record<string, FC> = {
  scene: SceneW, plan: PlanW, focus: FocusW, next: NextW, music: MusicW, album: AlbumW, calendar: CalendarW,
  study: StudyW, subjects: SubjectsW, practice: PracticeW, library: LibraryW, solvers: SolversW, pinboard: PinboardMini,
  desk: DeskW, calc: CalcW, notes: NotesW, shelf: ShelfW, shortcuts: ShortcutsW,
  games: GamesW, arena: ArenaW, rewards: RewardsW, room: RoomW,
  progress: ProgressW, companion: CompanionW, art: ArtW, settings: SettingsW,
};

export function WidgetFrame({ def, editing, first, last, onHide, onMove, children, hideLabel = 'Hide', page, onPlace }: {
  def: WidgetDef; editing: boolean; first: boolean; last: boolean; onHide: () => void; onMove: (d: -1 | 1) => void; children: ReactNode;
  hideLabel?: string;
  /** in Arrange mode: the page this widget is on, and a callback to move it to another page */
  page?: PageId; onPlace?: (p: PageId) => void;
}) {
  const groups = [...new Set(PAGE_OPTIONS.map((o) => o.group))];
  return (
    <article className={`widget-card size-${def.size} wid-${def.id}`} aria-label={def.title}>
      <header className="widget-tab">
        <PixelIcon name={def.icon} size={16} />
        <span className="widget-title">{def.title}</span>
        <span className="grow" />
        {editing ? (
          <span className="row" style={{ gap: 2 }}>
            <button className="w-ctl" onClick={() => onMove(-1)} disabled={first} aria-label={`Move ${def.title} earlier`}>◀</button>
            <button className="w-ctl" onClick={() => onMove(1)} disabled={last} aria-label={`Move ${def.title} later`}>▶</button>
            <button className="w-ctl" onClick={onHide} aria-label={`${hideLabel}: ${def.title}`} title={hideLabel}>✕</button>
          </span>
        ) : def.app ? (
          <button className="w-ctl" onClick={() => openApp(def.app!)} aria-label={`Open ${def.title}`} title="Open">↗</button>
        ) : null}
      </header>
      <div className="widget-body">{children}</div>
      {editing && page && onPlace && (
        <label className="w-place">
          <span className="tiny">Move to</span>
          <select value={page} onChange={(e) => onPlace(e.target.value as PageId)} aria-label={`Move ${def.title} to another page`}>
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {PAGE_OPTIONS.filter((o) => o.group === g).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
      )}
    </article>
  );
}
