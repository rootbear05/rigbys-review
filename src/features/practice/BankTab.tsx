// The question bank: every question of a subject, from files and written by the student.
import { useEffect, useState } from 'react';
import type { PickerValue } from '@/components/TopicPicker';
import type { Question, QuestionType } from '@/types';
import { QUESTION_TYPE_LABELS } from '@/types';
import { confirmDialog, Empty } from '@/components/ui';
import { NoFiles } from '@/components/AddFiles';
import { PixelIcon } from '@/components/PixelIcon';
import { countByType, countQuestions, deleteQuestion, listQuestions, restoreQuestion, type QuestionFilter } from '@/database/repos/questions';
import { useDbQuery } from '@/hooks/useDb';
import { say } from '@/components/Say';
import { expectedText } from './evaluate';
import { topicLabel, topicsOf } from './engine';
import { SourceCite } from './QuestionView';
import { QuestionEditor } from './QuestionEditor';
import { StarButton } from './QuizTab';

const PAGE = 60;
type Show = 'all' | 'starred' | 'mine' | 'missed' | 'removed';

export function BankTab({ pick }: { pick: PickerValue }) {
  const [editing, setEditing] = useState<Question | 'new' | null>(null);
  const [type, setType] = useState<QuestionType | ''>('');
  const [show, setShow] = useState<Show>('all');
  const [text, setText] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const where: QuestionFilter = { subjectId: pick.subjectId ?? undefined, topicIds: pick.topicId ? topicsOf(pick).map((t) => t.id) : undefined };
  const filter: QuestionFilter = { ...where, types: type ? [type] : undefined, text, flagged: show === 'starred', origin: show === 'mine' ? 'user' : undefined, missed: show === 'missed', hidden: show === 'removed' ? 'only' : undefined };
  const at = [pick.subjectId, pick.topicId, type, show, text] as const;
  const rows = useDbQuery(() => listQuestions(filter, limit), [...at, limit]);
  const n = useDbQuery(() => ({
    found: countQuestions(filter), types: countByType(where), all: countQuestions(where), removed: countQuestions({ ...where, hidden: 'only' }),
    starred: countQuestions({ ...where, flagged: true }), mine: countQuestions({ ...where, origin: 'user' }), missed: countQuestions({ ...where, missed: true }),
  }), [...at]);
  useEffect(() => { setLimit(PAGE); }, at); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setType(''); setEditing(null); }, [pick.subjectId, pick.topicId]);

  if (editing) {
    const q = editing === 'new' ? null : editing;
    return <div className="study-scroll"><QuestionEditor initial={q} subjectId={q?.subject_id ?? pick.subjectId!} topicId={q ? q.topic_id : pick.topicId} onDone={() => setEditing(null)} /></div>;
  }
  if (!n.all && !n.removed) {
    return pick.subjectId
      ? <Empty title="No saved questions here"><p className="no-files-text">Questions from your files appear here. You can also write your own.</p><button className="btn primary" onClick={() => setEditing('new')}>Write a question</button></Empty>
      : <NoFiles title="No questions yet" />;
  }
  const views: { id: Show; label: string; n: number }[] = [
    { id: 'all', label: 'All', n: n.all }, { id: 'starred', label: 'Starred', n: n.starred }, { id: 'missed', label: 'Missed', n: n.missed }, { id: 'mine', label: 'Written by you', n: n.mine }, { id: 'removed', label: 'Removed', n: n.removed },
  ];
  return (
    <div className="study-scroll col">
      <div className="bank-bar">
        <input className="input" type="search" placeholder="Search questions and answers…" aria-label="Search questions" value={text} onChange={(e) => setText(e.target.value)} />
        <select className="input bank-type" value={type} aria-label="Kind of question" onChange={(e) => setType(e.target.value as QuestionType | '')}>
          <option value="">All kinds</option>
          {[...n.types].map(([t, k]) => <option key={t} value={t}>{QUESTION_TYPE_LABELS[t]} ({k})</option>)}
        </select>
        <button className="btn primary" disabled={!pick.subjectId} title={pick.subjectId ? undefined : 'Choose a subject first'} onClick={() => setEditing('new')}><PixelIcon name="add" size={16} />Write a question</button>
      </div>
      <div className="row wrap" role="group" aria-label="Show">
        {views.filter((v) => v.n || v.id === show || v.id === 'all').map((v) => <button key={v.id} className="chip" aria-pressed={show === v.id} onClick={() => setShow(v.id)}>{v.label} <span className="tiny muted">{v.n}</span></button>)}
      </div>
      <ul className="bank-list">
        {rows.map((q) => (
          <li key={q.id} className="bank-row">
            <StarButton q={q} />
            <div className="grow">
              <div className="bank-prompt">{say(q.prompt)}</div>
              <div className="small bank-answer">{say(expectedText(q))}</div>
              <div className="row wrap tiny muted">
                <span>{QUESTION_TYPE_LABELS[q.type]}, {q.difficulty}</span>
                {pick.topicId !== q.topic_id && <span>{topicLabel(q.topic_id)}</span>}
                <SourceCite q={q} />
                {q.origin === 'user' && <span className="badge">yours</span>}
              </div>
            </div>
            <div className="bank-acts">
              {show === 'removed' ? <button className="btn sm" onClick={() => restoreQuestion(q.id)}>Bring back</button> : <>
                <button className="btn sm icon" onClick={() => setEditing(q)} aria-label="Edit this question" title="Edit"><PixelIcon name="edit" size={16} /></button>
                <button className="btn sm icon" aria-label="Remove this question" title="Remove" onClick={async () => { if (await confirmDialog('Remove this question?', q.gen_key ? 'You won’t see it again in quizzes. You can bring it back from “Removed”.' : 'A question you wrote yourself is deleted for good.', { danger: true, okLabel: 'Remove' })) deleteQuestion(q.id); }}><PixelIcon name="trash" size={16} /></button>
              </>}
            </div>
          </li>
        ))}
      </ul>
      {!rows.length && <p className="small muted">Nothing here{text.trim() ? ` contains “${text.trim()}”` : ''}.</p>}
      {n.found > rows.length && <div className="row"><button className="btn" onClick={() => setLimit(limit + 200)}>Show more</button><span className="small muted">{rows.length} of {n.found}</span></div>}
    </div>
  );
}
