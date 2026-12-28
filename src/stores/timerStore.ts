// Study timer with active-time detection. Only time with recent keyboard/mouse/touch activity
// while the window is visible counts as study; idle time is recorded separately and earns nothing.
import { create } from 'zustand';
import { insertStudySession, updateStudySession, deleteStudySession } from '@/database/repos/progress';
import { addNotification } from '@/database/repos/misc';
import { grantStudyMinutes, checkAchievements, maybeGrantStreakBonus } from '@/services/rewards';
import { emit } from '@/services/events';
import { play } from '@/services/sound';
import { getSettings } from './settingsStore';
import { nowIso } from '@/utils';

export type TimerMode = 'stopwatch' | 'countdown' | 'pomodoro' | 'auto';

interface TimerState {
  running: boolean;
  paused: boolean;
  mode: TimerMode;
  phase: 'work' | 'break';
  sessionId: number | null;
  startedAt: string | null;
  activeSec: number;
  idleSec: number;
  breakSec: number;
  goalSec: number;
  label: string;
  subjectId: number | null;
  topicId: number | null;
  idle: boolean;
  rewardedMinutes: number;
  cycles: number;
  /** active seconds when this focus phase began */
  phaseStart: number;
  /** active seconds of this session that are already in the database */
  savedSec: number;
  start: (o: { mode: TimerMode; goalMin?: number; label?: string; subjectId?: number | null; topicId?: number | null }) => void;
  pause: () => void;
  resume: () => void;
  stop: (reason?: string) => void;
  skipPhase: () => void;
  tick: () => void;
}

let lastActivity = Date.now();
let interval: ReturnType<typeof setInterval> | null = null;
let listenersAttached = false;

export function markActivity() { lastActivity = Date.now(); }

function attachActivityListeners() {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;
  let last = 0;
  const h = () => { const n = Date.now(); if (n - last > 1000) { last = n; lastActivity = n; } };
  for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(ev, h, { passive: true });
}

export const useTimer = create<TimerState>((set, get) => ({
  running: false, paused: false, mode: 'stopwatch', phase: 'work', sessionId: null, startedAt: null,
  activeSec: 0, idleSec: 0, breakSec: 0, goalSec: 0, label: '', subjectId: null, topicId: null, idle: false,
  rewardedMinutes: 0, cycles: 0, phaseStart: 0, savedSec: 0,

  start: ({ mode, goalMin, label = '', subjectId = null, topicId = null }) => {
    if (mode !== 'auto') play('timer');
    const goesOn = mode === 'auto' && get().running;
    if (get().running) get().stop('restart');
    attachActivityListeners();
    lastActivity = Date.now();
    const s = getSettings().study;
    const goal = mode === 'pomodoro' ? s.pomodoroWork * 60 : mode === 'countdown' ? Math.max(1, goalMin ?? 25) * 60 : 0;
    const startedAt = nowIso();
    let sessionId: number | null = null;
    try {
      sessionId = insertStudySession({
        kind: mode, subject_id: subjectId, topic_id: topicId, label: label || (mode === 'auto' ? 'Auto-tracked study' : ''),
        started_at: startedAt, ended_at: startedAt, active_seconds: 0, idle_seconds: 0, goal_seconds: goal,
      });
    } catch (e) { console.error(e); }
    set({
      running: true, paused: false, mode, phase: 'work', sessionId, startedAt, activeSec: 0, idleSec: 0, breakSec: 0,
      goalSec: goal, label, subjectId, topicId, idle: false, rewardedMinutes: 0, cycles: 0, phaseStart: 0, savedSec: 0,
    });
    if (interval) clearInterval(interval);
    interval = setInterval(() => get().tick(), 1000);
    if (!goesOn) emit('study-session', { state: 'start', kind: mode });
  },

  pause: () => { play('click'); set({ paused: true }); },
  resume: () => { lastActivity = Date.now(); set({ paused: false }); },

  tick: () => {
    const st = get();
    if (!st.running || st.paused) return;
    const s = getSettings().study;
    const hidden = typeof document !== 'undefined' && document.hidden;
    const idle = hidden || Date.now() - lastActivity > s.idleTimeoutSec * 1000;

    if (st.phase === 'break') {
      const breakSec = st.breakSec + 1;
      set({ breakSec, idle });
      if (breakSec >= s.pomodoroBreak * 60) {
        play('notify');
        emit('toast', { title: 'Break is over', body: 'Back to focus!', kind: 'info' });
        emit('study-session', { state: 'resume', kind: st.mode });
        set({ phase: 'work', breakSec: 0, goalSec: s.pomodoroWork * 60, phaseStart: st.activeSec });
      }
      return;
    }

    // auto sessions end themselves after a long idle stretch
    if (st.mode === 'auto' && idle && st.idleSec > s.idleTimeoutSec * 2) { get().stop('idle'); return; }

    const activeSec = st.activeSec + (idle ? 0 : 1);
    const idleSec = st.idleSec + (idle ? 1 : 0);
    set({ activeSec, idleSec, idle });

    // reward each full active minute as it happens (daily cap applies)
    const minutes = Math.floor(activeSec / 60);
    if (minutes > st.rewardedMinutes) {
      try { grantStudyMinutes(minutes - st.rewardedMinutes); } catch { /* ignore */ }
      set({ rewardedMinutes: minutes });
    }

    // checkpoint every 30 s so progress survives closing the app
    if ((activeSec + idleSec) % 30 === 0 && st.sessionId) {
      try { updateStudySession(st.sessionId, { ended_at: nowIso(), active_seconds: activeSec, idle_seconds: idleSec }); set({ savedSec: activeSec }); } catch { /* ignore */ }
    }

    // countdown / pomodoro goal reached
    if ((st.mode === 'countdown' || st.mode === 'pomodoro') && st.goalSec && activeSec - st.phaseStart >= st.goalSec) {
      play('levelup');
      if (st.mode === 'countdown') {
        addNotification('Study session complete', `${Math.round(st.goalSec / 60)} focused minutes done.`, 'reward');
        emit('companion', { event: 'break' });
        get().stop('goal');
      } else {
        addNotification('Pomodoro complete', `Take a ${s.pomodoroBreak}-minute break.`, 'reminder');
        emit('companion', { event: 'break' });
        emit('study-session', { state: 'break', kind: 'pomodoro' });
        set({ phase: 'break', breakSec: 0, cycles: st.cycles + 1 });
      }
    }
  },

  skipPhase: () => {
    const st = get();
    const s = getSettings().study;
    if (st.mode !== 'pomodoro') return;
    if (st.phase === 'work') { set({ phase: 'break', breakSec: 0, cycles: st.cycles + 1 }); emit('study-session', { state: 'break', kind: 'pomodoro' }); }
    else { set({ phase: 'work', breakSec: 0, goalSec: s.pomodoroWork * 60, phaseStart: st.activeSec }); emit('study-session', { state: 'resume', kind: 'pomodoro' }); }
  },

  stop: (reason = 'user') => {
    const st = get();
    if (interval) { clearInterval(interval); interval = null; }
    if (st.sessionId) {
      try {
        if (st.activeSec < 20) deleteStudySession(st.sessionId);
        else updateStudySession(st.sessionId, { ended_at: nowIso(), active_seconds: st.activeSec, idle_seconds: st.idleSec });
      } catch { /* ignore */ }
    }
    set({ running: false, paused: false, sessionId: null, idle: false, phase: 'work', savedSec: st.activeSec });
    if (st.activeSec >= 20) {
      try { maybeGrantStreakBonus(); checkAchievements(); } catch { /* ignore */ }
    }
    if (reason !== 'restart') emit('study-session', { state: 'stop', kind: st.mode });
  },
}));

/** Called by Study/Practice: starts counting if no timer is running. The time goes to the subject on screen, so another
 *  subject begins a session of its own; a timer that the student started keeps the subject they chose. */
export function ensureStudyTracking(subjectId?: number | null, topicId?: number | null) {
  markActivity();
  const t = useTimer.getState();
  if (!t.running || (t.mode === 'auto' && subjectId && t.subjectId !== subjectId)) t.start({ mode: 'auto', subjectId: subjectId ?? null, topicId: topicId ?? null });
}

/** seconds of the running session that the database does not know about yet */
export function unsavedSeconds(): number {
  const t = useTimer.getState();
  return t.running ? Math.max(0, t.activeSec - t.savedSec) : 0;
}
