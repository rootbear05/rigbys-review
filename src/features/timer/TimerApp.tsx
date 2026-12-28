// Study timer: stopwatch, countdown, pomodoro and auto-tracking with active-time detection.
import { useState } from 'react';
import type { AppProps } from '@/app/registry';
import { unsavedSeconds, useTimer, type TimerMode } from '@/stores/timerStore';
import { useSettings } from '@/stores/settingsStore';
import { Field, Progress, Stat } from '@/components/ui';
import { listSubjects } from '@/database/repos/subjects';
import { studySecondsOn } from '@/database/repos/progress';
import { useDbQuery } from '@/hooks/useDb';
import { formatClock, formatDuration, localDate } from '@/utils';

export default function TimerApp(_: AppProps) {
  const t = useTimer();
  const settings = useSettings((s) => s.settings.study);
  const update = useSettings((s) => s.update);
  const [mode, setMode] = useState<TimerMode>('pomodoro');
  const [goal, setGoal] = useState(25);
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [label, setLabel] = useState('');
  const subjects = useDbQuery(() => listSubjects(), []);
  const today = useDbQuery(() => studySecondsOn(localDate()), []);

  const workTarget = t.goalSec;
  const workDone = t.activeSec - t.phaseStart;
  const display = !t.running ? 0
    : t.phase === 'break' ? settings.pomodoroBreak * 60 - t.breakSec
    : (t.mode === 'countdown' || t.mode === 'pomodoro') ? Math.max(0, workTarget - workDone) : t.activeSec;

  return (
    <div className="col" style={{ padding: 14, height: '100%', overflow: 'auto' }}>
      <div className="inset center" style={{ padding: 16 }}>
        <div className="hud small">{t.running ? (t.phase === 'break' ? 'Break' : t.paused ? 'Paused' : t.idle ? 'Paused: nothing is happening' : t.mode === 'auto' ? 'Auto-tracking' : 'Focus') : 'Ready'}</div>
        <div className="lcd" style={{ fontSize: '4.2rem', lineHeight: 1, color: t.idle && t.running ? 'var(--c-muted)' : undefined }} aria-live="off">{formatClock(display)}</div>
        {t.running && (t.mode === 'countdown' || t.mode === 'pomodoro') && t.phase === 'work' && <Progress value={workTarget ? workDone / workTarget : 0} className="mt" />}
        {t.running && <div className="small muted mt">Active {formatDuration(t.activeSec)} · idle {formatDuration(t.idleSec)}{t.mode === 'pomodoro' ? ` · pomodoros ${t.cycles}` : ''}</div>}
      </div>

      {!t.running ? (
        <>
          <div className="row wrap">
            {(['pomodoro', 'countdown', 'stopwatch'] as TimerMode[]).map((m) => (
              <button key={m} className="chip" aria-pressed={mode === m} onClick={() => setMode(m)}>{m === 'pomodoro' ? 'Pomodoro' : m === 'countdown' ? 'Countdown' : 'Stopwatch'}</button>
            ))}
          </div>
          {mode === 'countdown' && <Field label={`Minutes: ${goal}`}><input type="range" className="slider" min={5} max={180} step={5} value={goal} onChange={(e) => setGoal(Number(e.target.value))} /></Field>}
          {mode === 'pomodoro' && (
            <div className="grid two">
              <Field label={`Focus: ${settings.pomodoroWork} min`}><input type="range" className="slider" min={10} max={90} step={5} value={settings.pomodoroWork} onChange={(e) => update({ study: { pomodoroWork: Number(e.target.value) } })} /></Field>
              <Field label={`Break: ${settings.pomodoroBreak} min`}><input type="range" className="slider" min={2} max={30} value={settings.pomodoroBreak} onChange={(e) => update({ study: { pomodoroBreak: Number(e.target.value) } })} /></Field>
            </div>
          )}
          <div className="grid two">
            <Field label="Subject (optional)">
              <select className="input" value={subjectId ?? ''} onChange={(e) => setSubjectId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">Any</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Label (optional)"><input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="for example: Chapter 3" /></Field>
          </div>
          <button className="btn primary lg" onClick={() => t.start({ mode, goalMin: goal, label, subjectId })}>Start</button>
        </>
      ) : (
        <div className="row wrap">
          {t.paused ? <button className="btn primary" onClick={t.resume}>Resume</button> : <button className="btn" onClick={t.pause}>Pause</button>}
          {t.mode === 'pomodoro' && <button className="btn" onClick={t.skipPhase}>{t.phase === 'work' ? 'Start break' : 'Skip break'}</button>}
          <button className="btn danger" onClick={() => t.stop()}>Stop & save</button>
        </div>
      )}

      <div className="grid two">
        <Stat k="Studied today" v={formatDuration(today + unsavedSeconds())} sub={`goal ${settings.dailyGoalMinutes} min`} />
        <Stat k="Pauses after" v={formatDuration(settings.idleTimeoutSec)} sub="without a key, click or touch" />
      </div>
      <small className="muted">Only time with the window open and in use counts. Lessons and quizzes start counting by themselves when no timer is running. Anything under 20 seconds is left out.</small>
    </div>
  );
}
