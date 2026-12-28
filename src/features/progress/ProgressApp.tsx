// Progress: study time, accuracy, independent solving, mastery and weak topics.
import { useState } from 'react';
import type { AppProps } from '@/app/registry';
import { Stat, Tabs } from '@/components/ui';
import { NoFiles } from '@/components/AddFiles';
import { BarChart, LineChart, MeterList } from '@/components/Charts';
import { useDbQuery } from '@/hooks/useDb';
import { all, scalar } from '@/database/db';
import { answerStats, dailyStudySeries, recentStudySessions, studySecondsOn, studyStreak, weakTopics } from '@/database/repos/progress';
import { listSubjects, listAllTopics } from '@/database/repos/subjects';
import { getProfile } from '@/database/repos/misc';
import { levelFromXp } from '@/config/rewards';
import { unsavedSeconds, useTimer } from '@/stores/timerStore';
import { openApp } from '@/stores/shellStore';
import { useSettings } from '@/stores/settingsStore';
import { formatDuration, localDate, pct, addDays, plural } from '@/utils';

const KINDS: Record<string, string> = { auto: 'Studying', stopwatch: 'Stopwatch', countdown: 'Countdown', pomodoro: 'Pomodoro' };
const dayName = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export default function ProgressApp(_: AppProps) {
  const [range, setRange] = useState<'7' | '30' | '90'>('7');
  const days = Number(range);
  useTimer((s) => s.activeSec); // the clock below runs along
  const live = unsavedSeconds();
  const goal = Math.max(1, useSettings((s) => s.settings.study.dailyGoalMinutes));
  const data = useDbQuery(() => {
    const from = addDays(localDate(), -(days - 1));
    const answers = answerStats(days);
    const subjects = listSubjects();
    const topics = new Map(listAllTopics().map((t) => [t.id, t]));
    return {
      answers, subjects, series: dailyStudySeries(days), streak: studyStreak(), today: studySecondsOn(localDate()), sessions: recentStudySessions(12), profile: getProfile(),
      bySubject: subjects.map((s) => ({ s, secs: scalar<number>('SELECT COALESCE(SUM(active_seconds),0) FROM study_sessions WHERE subject_id = ? AND local_date >= ?', [s.id, from]) ?? 0, acc: answers.bySubject.get(s.id) })),
      mastery: all<{ topic_id: number; mastery: number }>('SELECT topic_id, mastery FROM topic_progress WHERE mastery > 0 ORDER BY mastery DESC').flatMap((r) => { const t = topics.get(r.topic_id); return t ? [{ t, m: r.mastery }] : []; }).slice(0, 12),
      weak: weakTopics().flatMap((r) => { const t = topics.get(r.topic_id); return t ? [{ ...r, t }] : []; }),
    };
  }, [days]);

  const lvl = levelFromXp(data.profile.xp);
  const todayLive = data.today + live;
  const totalSecs = data.series.reduce((s, d) => s + d.seconds, 0) + live;

  if (!data.subjects.length && !data.sessions.length && !data.answers.n) {
    return <NoFiles title="Nothing to show yet" icon="progress">Add a file and start studying. Your study time, your answers and how well you know each topic will show up here.</NoFiles>;
  }
  return (
    <div className="col" style={{ height: '100%', gap: 0 }}>
      <div className="row between wrap" style={{ padding: '6px 10px' }}>
        <Tabs tabs={[{ id: '7', label: '7 days' }, { id: '30', label: '30 days' }, { id: '90', label: '90 days' }]} value={range} onChange={setRange} />
        <span className="small muted">Only the time you are active counts.</span>
      </div>
      <div className="study-scroll col">
        <div className="grid three">
          <Stat k="Today" v={formatDuration(todayLive)} sub={`goal ${goal}m · ${pct(Math.min(1, todayLive / 60 / goal))}`} />
          <Stat k={`Last ${days} days`} v={formatDuration(totalSecs)} sub={`about ${formatDuration(totalSecs / days)} a day`} />
          <Stat k="Streak" v={plural(data.streak.current, 'day')} sub={`best: ${plural(data.streak.best, 'day')}`} />
          <Stat k="Accuracy" v={data.answers.n ? pct(data.answers.acc) : '—'} sub={plural(data.answers.n, 'answer')} />
          <Stat k="Solved on your own" v={data.answers.alone} sub={`${plural(data.answers.hints, 'hint')} used`} />
          <Stat k="Level" v={lvl.level} sub={`${lvl.into}/${lvl.needed} XP`} />
        </div>
        <BarChart title="Minutes studied each day" data={data.series.map((d, i) => ({ label: dayName(d.date), value: (d.seconds + (i === data.series.length - 1 ? live : 0)) / 60 }))}
          format={(v) => `${Math.round(v)}m`} every={days <= 7 ? 1 : days <= 30 ? 5 : 15} least={10} />
        <div className="grid two">
          <LineChart title="Accuracy by day" data={data.answers.byDay.map((a) => ({ label: dayName(a.date), value: a.acc * 100, tip: `${dayName(a.date)} · ${plural(a.n, 'answer')}` }))} format={(v) => `${Math.round(v)}%`} maxValue={100} />
          <MeterList title={`Accuracy by subject (last ${days} days)`} rows={data.bySubject.flatMap((b) => (b.acc === undefined ? [] : [{ label: b.s.name, value: b.acc, sub: formatDuration(b.secs) }]))} />
        </div>
        <div className="grid two">
          <MeterList title="What you know best" rows={data.mastery.map((x) => ({ label: x.t.name, value: x.m }))} />
          <div className="chart-box">
            <h4>Needs attention</h4>
            {!data.weak.length ? <div className="small muted">No weak topics. A topic shows up here when your last answers were right less than 70% of the time.</div> : (
              <ul className="list">
                {data.weak.map((w) => (
                  <li key={w.topic_id} className="row" style={{ padding: '4px 0' }}>
                    <span className="grow small">{w.t.name}</span><span className="badge bad" title={`Your last ${plural(w.n, 'answer')}`}>{pct(w.acc)}</span>
                    <button className="btn sm" onClick={() => openApp('study', { subjectId: w.t.subject_id, topicId: w.topic_id, tab: 'teach' })} aria-label={`Study ${w.t.name}`}>Study</button>
                    <button className="btn sm primary" onClick={() => openApp('practice', { subjectId: w.t.subject_id, topicId: w.topic_id, tab: 'quiz' })} aria-label={`Practice ${w.t.name}`}>Practice</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        {data.bySubject.length > 0 && (
          <div className="chart-box">
            <h4>Study time by subject (last {days} days)</h4>
            <table className="table"><tbody>{data.bySubject.map((b) => <tr key={b.s.id}><td>{b.s.name}</td><td style={{ textAlign: 'right' }}>{formatDuration(b.secs)}</td></tr>)}</tbody></table>
          </div>
        )}
        <div className="chart-box" style={{ overflowX: 'auto' }}>
          <h4>Last sessions</h4>
          <table className="table">
            <thead><tr><th>Day</th><th>Timer</th><th>Subject</th><th>Active</th><th>Away</th></tr></thead>
            <tbody>
              {data.sessions.map((s) => (
                <tr key={s.id}><td className="nowrap">{dayName(s.local_date)}</td><td>{KINDS[s.kind] ?? s.kind}</td><td>{data.subjects.find((x) => x.id === s.subject_id)?.name ?? '—'}</td><td className="nowrap">{formatDuration(s.active_seconds)}</td><td className="muted nowrap">{formatDuration(s.idle_seconds)}</td></tr>
              ))}
              {!data.sessions.length && <tr><td colSpan={5} className="muted">No sessions yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
