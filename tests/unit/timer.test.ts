// The study timer: only active time counts, and nothing of it is counted twice or lost.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, get, scalar } from '@/database/db';
import { createSubject } from '@/database/repos/subjects';
import { studySecondsOn } from '@/database/repos/progress';
import { ensureStudyTracking, markActivity, unsavedSeconds, useTimer } from '@/stores/timerStore';
import { useSettings } from '@/stores/settingsStore';
import { localDate } from '@/utils';
import { freshDb } from '../practice/bank';

const t = () => useTimer.getState();
/** the student does something every ten seconds */
const busy = (seconds: number) => { for (let i = 0; i < seconds; i++) { if (i % 10 === 0) markActivity(); vi.advanceTimersByTime(1000); } };
const away = (seconds: number) => vi.advanceTimersByTime(seconds * 1000);

beforeEach(async () => {
  await freshDb();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'], now: new Date(2026, 11, 28, 10, 0) });
  useSettings.getState().update({ study: { idleTimeoutSec: 60, pomodoroWork: 2, pomodoroBreak: 1 } });
});
afterEach(() => { if (t().running) t().stop(); vi.useRealTimers(); });

describe('counting', () => {
  it('counts active and idle time apart', () => {
    t().start({ mode: 'stopwatch' });
    busy(100);
    expect(t()).toMatchObject({ activeSec: 100, idleSec: 0, idle: false });
    // the last minute without a sign still counts, then it is a break
    away(120);
    expect(t().idle).toBe(true);
    expect(t().activeSec).toBeLessThanOrEqual(160);
    expect(t().activeSec + t().idleSec).toBe(220);
    const before = t().activeSec;
    busy(10);
    expect(t().activeSec).toBe(before + 10);
    t().stop();
    expect(get('SELECT active_seconds AS a, idle_seconds AS i FROM study_sessions')).toEqual({ a: before + 10, i: t().idleSec });
  });

  it('stands still while it is paused', () => {
    t().start({ mode: 'stopwatch' });
    busy(30); t().pause(); away(500);
    expect(t()).toMatchObject({ activeSec: 30, idleSec: 0 });
    t().resume(); busy(5);
    expect(t().activeSec).toBe(35);
  });

  it('saves on the way, so "today" is neither short nor counted twice', () => {
    t().start({ mode: 'stopwatch' });
    const today = () => studySecondsOn(localDate()) + unsavedSeconds();
    busy(20);
    expect(today()).toBe(20);
    busy(25);
    expect(studySecondsOn(localDate())).toBe(30);
    expect(unsavedSeconds()).toBe(15);
    expect(today()).toBe(45);
    t().stop();
    expect(unsavedSeconds()).toBe(0);
    expect(today()).toBe(45);
  });

  it('forgets a session of a few seconds', () => {
    t().start({ mode: 'stopwatch' }); busy(10); t().stop();
    expect(scalar('SELECT COUNT(*) FROM study_sessions')).toBe(0);
  });
});

describe('goals', () => {
  it('a countdown ends by itself', () => {
    t().start({ mode: 'countdown', goalMin: 1 });
    busy(59);
    expect(t().running).toBe(true);
    busy(1);
    expect(t().running).toBe(false);
    expect(scalar("SELECT COUNT(*) FROM notifications WHERE title = 'Study session complete'")).toBe(1);
  });

  it('every focus phase of a pomodoro has its full length', () => {
    t().start({ mode: 'pomodoro' });
    busy(120);
    expect(t()).toMatchObject({ phase: 'break', cycles: 1 });
    busy(60);
    expect(t()).toMatchObject({ phase: 'work', activeSec: 120 });
    busy(119);
    expect(t().phase).toBe('work');
    busy(1);
    expect(t()).toMatchObject({ phase: 'break', cycles: 2, activeSec: 240 });
    t().skipPhase();
    expect(t().phase).toBe('work');
    busy(30); t().skipPhase(); t().skipPhase(); busy(119);
    expect(t().phase).toBe('work');
    busy(1);
    expect(t().phase).toBe('break');
  });
});

describe('counting by itself while studying', () => {
  it('gives the time to the subject on the screen', () => {
    const a = createSubject({ name: 'A' }), b = createSubject({ name: 'B' });
    ensureStudyTracking(a); busy(60);
    ensureStudyTracking(a); busy(60);
    ensureStudyTracking(b); busy(40);
    t().stop();
    expect(all('SELECT subject_id, active_seconds FROM study_sessions ORDER BY id')).toEqual([{ subject_id: a, active_seconds: 120 }, { subject_id: b, active_seconds: 40 }]);
  });
  it('leaves a timer alone that the student started', () => {
    const a = createSubject({ name: 'A' }), b = createSubject({ name: 'B' });
    t().start({ mode: 'countdown', goalMin: 10, subjectId: a });
    ensureStudyTracking(b);
    expect(t()).toMatchObject({ mode: 'countdown', subjectId: a });
  });
  it('ends after the student has gone away', () => {
    ensureStudyTracking(null); busy(60); away(400);
    expect(t().running).toBe(false);
    expect(scalar('SELECT active_seconds FROM study_sessions')).toBeLessThanOrEqual(120);
  });
});
