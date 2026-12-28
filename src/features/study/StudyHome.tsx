// What Study shows before a topic is chosen: the subjects, then the topics of one subject with how far each one is.
import { AddFilesButton, NoFiles } from '@/components/AddFiles';
import { PixelIcon } from '@/components/PixelIcon';
import { Progress } from '@/components/ui';
import type { PickerValue } from '@/components/TopicPicker';
import { getSubject, listAllTopics, listSubjects, listTopics, topicCounts } from '@/database/repos/subjects';
import { subjectMastery, topicProgressMap, topicRollup } from '@/database/repos/progress';
import { useDbQuery } from '@/hooks/useDb';
import { openApp } from '@/stores/shellStore';
import { play } from '@/services/sound';
import { plural } from '@/utils';
import { examIn } from '@/features/subjects/exam';
import { unfinished } from './places';
import { printSubject } from './print';

function Continue({ subjectId, onPick }: { subjectId?: number; onPick: (v: PickerValue) => void }) {
  const last = useDbQuery(() => unfinished(subjectId), [subjectId]);
  if (!last) return null;
  return (
    <button className="card hover study-continue" onClick={() => { play('open'); onPick({ subjectId: last.topic.subject_id, topicId: last.topic.id }); }}>
      <PixelIcon name="play" size={24} />
      <span className="grow"><span className="small muted">Continue where you left off</span><br /><strong>{last.topic.name}</strong></span>
      <span className="badge">Part {last.place.part} of {last.place.of}</span>
    </button>
  );
}

export function SubjectGrid({ onPick }: { onPick: (v: PickerValue) => void }) {
  const list = useDbQuery(() => {
    const topics = listAllTopics();
    const roll = topicRollup(topics);
    return listSubjects().map((s) => ({ s, n: topics.filter((t) => t.subject_id === s.id).length, m: subjectMastery(s.id, topics, roll), exam: examIn(s) }));
  }, []);
  if (!list.length) return <NoFiles title="What do you want to learn?" />;
  return (
    <div className="study-scroll col">
      <Continue onPick={onPick} />
      <h2 style={{ margin: 0 }}>What do you want to learn?</h2>
      <div className="grid two">
        {list.map(({ s, n, m, exam }) => (
          <button key={s.id} className="card hover study-card" onClick={() => { play('open'); onPick({ subjectId: s.id, topicId: null }); }}>
            <span className="study-card-name"><span className="picker-dot" style={{ background: s.color }} />{s.name}</span>
            {s.description && <span className="small study-card-about">{s.description}</span>}
            <Progress value={m} className="sm" label={`${s.name}: ${Math.round(m * 100)}% learned`} />
            <span className="small muted">{plural(n, 'topic')} · {Math.round(m * 100)}% learned{exam && <> · <strong className={exam.days <= 3 ? 'bad' : undefined}>{exam.text}</strong></>}</span>
          </button>
        ))}
      </div>
      <div><AddFilesButton label="Add more files" className="btn" /></div>
    </div>
  );
}

export function TopicGrid({ subjectId, onPick }: { subjectId: number; onPick: (v: PickerValue) => void }) {
  const data = useDbQuery(() => {
    const subject = getSubject(subjectId);
    if (!subject) return null;
    const topics = listTopics(subjectId);
    const counts = topicCounts(subjectId);
    const roll = topicRollup(topics, topicProgressMap());
    return {
      subject, exam: examIn(subject),
      rows: topics.filter((t) => t.parent_id === null).map((t) => {
        const subs = topics.filter((c) => c.parent_id === t.id);
        const ids = [t.id, ...subs.map((c) => c.id)];
        return { t, subs: subs.length, m: roll.get(t.id) ?? 0, questions: ids.reduce((n, id) => n + (counts.get(id)?.questions ?? 0), 0), cards: ids.reduce((n, id) => n + (counts.get(id)?.cards ?? 0), 0) };
      }),
    };
  }, [subjectId]);
  if (!data) return <SubjectGrid onPick={onPick} />;
  const { subject, exam, rows } = data;
  return (
    <div className="study-scroll col">
      <div className="row between wrap">
        <h2 style={{ margin: 0 }}>{subject.name}</h2>
        <div className="row wrap">
          {exam && <span className={`badge ${exam.days <= 3 ? 'bad' : 'warn'}`}>{exam.text}</span>}
          {rows.length > 0 && <button className="btn sm" onClick={() => openApp('practice', { subjectId })}><PixelIcon name="practice" size={14} />Practice everything</button>}
          {rows.length > 0 && <button className="btn sm" onClick={() => printSubject(subjectId)}><PixelIcon name="print" size={14} />Print</button>}
          <AddFilesButton subjectId={subjectId} className="btn sm primary" />
        </div>
      </div>
      {subject.description && <p className="muted" style={{ margin: 0 }}>{subject.description}</p>}
      <Continue subjectId={subjectId} onPick={onPick} />
      {!rows.length && <NoFiles title="No topics yet" subjectId={subjectId}>Add a file for {subject.name}. Its topics appear here with lessons, questions and flashcards.</NoFiles>}
      <div className="grid two">
        {rows.map(({ t, subs, m, questions, cards }) => (
          <button key={t.id} className="card hover study-card" onClick={() => { play('open'); onPick({ subjectId, topicId: t.id }); }}>
            <span className="study-card-name">{t.name}</span>
            {t.description && <span className="small study-card-about">{t.description}</span>}
            <Progress value={m} className="sm" label={`${t.name}: ${Math.round(m * 100)}% learned`} />
            <span className="small muted">{[subs ? plural(subs, 'lesson') : '', questions ? plural(questions, 'question') : '', cards ? plural(cards, 'flashcard') : '', `${Math.round(m * 100)}% learned`].filter(Boolean).join(' · ')}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
