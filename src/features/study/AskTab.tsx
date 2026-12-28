// Answer My Question: the answer comes from the student's own files, with the page it stands on.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PickerValue } from '@/components/TopicPicker';
import { NoFiles, AddFilesButton } from '@/components/AddFiles';
import { MarkWords } from '@/components/MarkWords';
import { Empty } from '@/components/ui';
import { CompanionScene } from '@/features/companion/Companion';
import { PageTag } from '@/features/viewer/PageTag';
import { tokenize } from '@/features/reference_library/search';
import { getSubject } from '@/database/repos/subjects';
import { chunksStamp } from '@/database/repos/documents';
import { useDbQuery } from '@/hooks/useDb';
import { useCompanion } from '@/stores/companionStore';
import { markActivity } from '@/stores/timerStore';
import { supify } from '@/utils/superscript';
import { shownLength } from '@/utils/cuts';
import { say as shown } from '@/components/Say';
import { LessonTable } from './LessonItems';
import { ANSWER_MODES, answerQuestion, askable, type Answer, type AnswerMode } from './answerer';

export function AskTab({ pick, onLesson, start }: { pick: PickerValue; onLesson: (v: PickerValue) => void; start?: string }) {
  const [question, setQuestion] = useState(start ?? '');
  const [mode, setMode] = useState<AnswerMode>('quick');
  const [answer, setAnswer] = useState<{ asked: string; a: Answer } | null>(null);
  const [round, setRound] = useState(0);
  const say = useCompanion((s) => s.say);
  const input = useRef<HTMLInputElement>(null);
  const subject = pick.subjectId ? getSubject(pick.subjectId) : undefined;
  const stamp = useDbQuery(() => chunksStamp({ subjectId: null }), []);
  const ideas = useMemo(() => askable(pick.subjectId), [pick.subjectId, stamp, round]); // eslint-disable-line react-hooks/exhaustive-deps

  const ask = (q: string, m: AnswerMode) => {
    const text = q.trim();
    if (!text) return;
    markActivity();
    const a = answerQuestion(text, m, pick.subjectId);
    setAnswer({ asked: text, a });
    useCompanion.getState().forget(['ask']);
    if (!a.parts.length) say({ expression: 'confused', text: a.topics.length ? 'I can\'t find it in words, but there\'s a lesson about it. The slides may show it in a picture.' : 'I couldn\'t find that in your files. Try other words, or add the file that covers it.' }, 'ask');
    else say({ expression: m === 'simple' ? 'happy' : 'studying', text: a.instead ? 'I think I know which word you mean. Here\'s what your files say.' : a.elsewhere ? `Nothing in this subject, but ${a.elsewhere} knows something about it!` : a.mention ? 'Your files only mention it. A lesson that explains it isn\'t in there yet.' : m === 'source' ? 'Here are the exact passages from your files.' : `Here's what your files say${m === 'guided' ? ', step by step' : ''}.` }, 'ask');
  };
  // an answer belongs to the subject it was asked in
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; if (start) ask(start, mode); return; }
    setAnswer(null);
  }, [pick.subjectId]); // eslint-disable-line react-hooks/exhaustive-deps

  const words = useMemo(() => (answer ? tokenize(answer.a.instead ?? answer.asked) : []), [answer]);
  if (stamp.startsWith('0:')) return <NoFiles title="Ask your files anything">Add your files first. Then you can ask “What is a buffer?” and get the answer with the page it stands on.</NoFiles>;

  return (
    <div className="study-scroll col">
      <CompanionScene height={180} />
      <form className="row" onSubmit={(e) => { e.preventDefault(); ask(question, mode); }}>
        <input ref={input} className="input grow" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={subject ? `Ask about ${subject.name}…` : 'Ask anything from your files…'} aria-label="Your question" />
        <button className="btn primary" type="submit" disabled={!question.trim()}>Ask</button>
      </form>
      <div className="mode-pills" role="group" aria-label="Kind of answer">
        {ANSWER_MODES.map((m) => (
          <button key={m.id} className="chip" aria-pressed={mode === m.id} title={m.help}
            onClick={() => { setMode(m.id); if (answer) ask(answer.asked, m.id); }}>{m.label}</button>
        ))}
      </div>
      {!answer && ideas.length > 0 && (
        <div className="row wrap small">
          <span className="muted">Try:</span>
          {ideas.map((t) => <button key={t} className="chip" onClick={() => { setQuestion(t); ask(t, mode); }}>{t}</button>)}
          <button className="link" onClick={() => setRound((n) => n + 1)}>others</button>
        </div>
      )}
      <small className="muted">Answers come only from your own files{subject ? ` in ${subject.name}` : ''}, and nothing is sent anywhere.</small>
      {answer && (answer.a.parts.length ? (
        <div className="card col answer-card">
          <div className="card-header"><span>{answer.a.instead ?? answer.asked}</span></div>
          {answer.a.instead && <div className="hint-bubble">Nothing found for “{answer.asked}”. This answers <strong>{answer.a.instead}</strong></div>}
          {answer.a.elsewhere && <div className="hint-bubble">Nothing about this in {subject?.name}. This comes from <strong>{answer.a.elsewhere}</strong>.</div>}
          {answer.a.mention && <div className="hint-bubble">Your files don’t explain this. They only mention it:</div>}
          {answer.a.parts.map((p, i) => (
            <div key={i} className="lesson-item">
              {p.title && <div className="lesson-label">{shown(p.title)}</div>}
              {p.text && <div className={mode === 'source' || shownLength(p.text) > 420 ? 'passage' : 'answer-line'}><MarkWords text={supify(p.text)} words={p.supplementary ? [] : words} /></div>}
              {p.table && <LessonTable it={{ kind: 'table', text: '', rows: p.table, head: true }} tag={null} />}
              {p.steps && <details className="mt"><summary className="pixel small">Show the solution</summary><ol className="steps mt">{p.steps.map((s, k) => <li key={k} className="small lesson-step">{shown(s)}</li>)}</ol></details>}
              {p.supplementary ? <span className="cite supp" title="Made by the app with the method of this topic. It is not from your file.">New numbers</span> : p.citation && <PageTag documentId={p.citation.documentId} page={p.citation.page} words={words} />}
            </div>
          ))}
          {answer.a.topics.length > 0 && (
            <div className="row wrap small">
              <span className="muted">Read more:</span>
              {answer.a.topics.map((t) => <button key={t.id} className="btn sm" onClick={() => onLesson({ subjectId: t.subject_id, topicId: t.id })}>{t.name} ▸</button>)}
            </div>
          )}
        </div>
      ) : (
        <Empty title={answer.a.topics.length ? 'Not written out in your files' : 'Not in your files'}>
          {answer.a.topics.length > 0 ? (
            <>
              <p className="no-files-text">There is no sentence that answers this, but there is a lesson about it. Slides often have the explanation in a picture.</p>
              <div className="row wrap center">{answer.a.topics.map((t) => <button key={t.id} className="btn" onClick={() => onLesson({ subjectId: t.subject_id, topicId: t.id })}>{t.name} ▸</button>)}</div>
            </>
          ) : (
            <>
              <p className="no-files-text">Rigby’s Review doesn’t make things up. Try other words{subject ? ', choose another subject,' : ''} or add the file that covers this.</p>
              <AddFilesButton subjectId={pick.subjectId} className="btn" />
            </>
          )}
        </Empty>
      ))}
    </div>
  );
}
