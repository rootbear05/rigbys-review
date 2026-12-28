// Subjects: names, colours, exam days, and the topics inside. Everything is saved while you type.
import { useState } from 'react';
import type { AppProps } from '@/app/registry';
import type { Subject, Topic } from '@/types';
import {
  createSubject, createTopic, deleteTopic, getSubject, getTopic, listSubjects, listTopics, moveSubject, moveTopic, topicCounts, topicTree, updateSubject, updateTopic,
} from '@/database/repos/subjects';
import { countCards } from '@/database/repos/cards';
import { countQuestions } from '@/database/repos/questions';
import { listDocuments } from '@/database/repos/documents';
import { topicProgressMap } from '@/database/repos/progress';
import { useDbQuery } from '@/hooks/useDb';
import { useAutosave } from '@/hooks/useAutosave';
import { Empty, Field, Group, Swatch, confirmDialog, promptDialog, toast } from '@/components/ui';
import { AddFilesButton, NoFiles } from '@/components/AddFiles';
import { PixelIcon } from '@/components/PixelIcon';
import { METHOD_NAMES } from '@/features/solvers/generators';
import { COLORS } from '@/features/importer/importStore';
import { removeWholeSubject } from '@/features/importer/remove';
import { printSubject } from '@/features/study/print';
import { openApp } from '@/stores/shellStore';
import { plural } from '@/utils';
import { examIn } from './exam';
import './subjects.css';

export default function SubjectsApp({ win }: AppProps) {
  const subjects = useDbQuery(() => listSubjects(), []);
  const [selId, setSelId] = useState<number | null>((win.props?.subjectId as number) ?? null);
  const sel = subjects.find((s) => s.id === selId) ?? subjects[0];

  const add = async () => {
    const name = await promptDialog('New subject', 'What is it called?', '', { okLabel: 'Create' });
    if (!name?.trim()) return;
    try { setSelId(createSubject({ name, color: COLORS[subjects.length % COLORS.length], icon: 'subjects' })); } catch (e) { toast('Could not create the subject', (e as Error).message, 'error'); }
  };

  if (!sel) {
    return (
      <div className="study-scroll">
        <NoFiles title="No subjects yet" icon="subjects">Add files and give them a subject, or make an empty one first.</NoFiles>
        <div className="center"><button className="btn" onClick={() => void add()}>Make an empty subject</button></div>
      </div>
    );
  }
  return (
    <div className="split">
      <aside className="side col subj-side">
        <div className="row between"><strong className="pixel">Subjects</strong><button className="btn sm" onClick={() => void add()}><PixelIcon name="add" size={14} />New</button></div>
        <ul className="list">
          {subjects.map((s, i) => (
            <li key={s.id} className={`subj-row ${sel.id === s.id ? 'on' : ''}`}>
              <button className="subj-pick" aria-current={sel.id === s.id || undefined} onClick={() => setSelId(s.id)}><Swatch color={s.color} size={14} /><span className="grow">{s.name}</span></button>
              {subjects.length > 1 && <>
                <button className="btn sm ghost icon" aria-label={`Move ${s.name} up`} disabled={i === 0} onClick={() => moveSubject(s.id, -1)}>▲</button>
                <button className="btn sm ghost icon" aria-label={`Move ${s.name} down`} disabled={i === subjects.length - 1} onClick={() => moveSubject(s.id, 1)}>▼</button>
              </>}
            </li>
          ))}
        </ul>
      </aside>
      <section className="main"><SubjectDetail key={sel.id} s={sel} onDeleted={() => setSelId(null)} /></section>
    </div>
  );
}

function SubjectDetail({ s, onDeleted }: { s: Subject; onDeleted: () => void }) {
  const [form, setForm] = useState({ name: s.name, description: s.description, color: s.color, exam_date: s.exam_date ?? '' });
  const [wrong, setWrong] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const tree = useDbQuery(() => topicTree(s.id), [s.id]);
  const prog = useDbQuery(() => topicProgressMap(), []);
  const counts = useDbQuery(() => topicCounts(s.id), [s.id]);
  const files = useDbQuery(() => listDocuments(s.id).length, [s.id]);
  const change = (p: Partial<typeof form>) => setForm((f) => ({ ...f, ...p }));
  useAutosave(form, (f) => {
    // the subject can be gone by the time the last change is written
    if (!getSubject(s.id)) return;
    const rest = { description: f.description.trim(), color: f.color, exam_date: f.exam_date || null };
    try { updateSubject(s.id, { ...rest, name: f.name }); setWrong(''); } catch (e) { setWrong((e as Error).message); updateSubject(s.id, rest); }
  });

  const remove = async () => {
    const q = countQuestions({ subjectId: s.id }), c = countCards({ subjectId: s.id });
    const what = [plural(listTopics(s.id).length, 'topic'), plural(q, 'question'), plural(c, 'flashcard'), ...(files ? [plural(files, 'file')] : [])].join(', ');
    if (!await confirmDialog(`Delete ${s.name}?`, <>This deletes the subject with {what}. Your own files on this device stay where they are, and you keep your XP, coins and study time.</>, { danger: true, okLabel: 'Delete the subject' })) return;
    setBusy(true);
    try { await removeWholeSubject(s.id); onDeleted(); toast('Subject deleted', s.name); } catch (e) { setBusy(false); toast('Could not delete it', (e as Error).message, 'error'); }
  };
  const addTopic = async (parent: number | null) => {
    const name = await promptDialog(parent ? 'New subtopic' : 'New topic', parent ? `Part of “${getTopic(parent)?.name}”` : `A topic of ${s.name}`, '', { okLabel: 'Add' });
    if (!name?.trim()) return;
    try { setOpen(createTopic({ subject_id: s.id, parent_id: parent, name })); } catch (e) { toast('Could not add it', (e as Error).message, 'error'); }
  };
  const exam = examIn({ exam_date: form.exam_date || null });

  return (
    <div className="col subj">
      <div className="row wrap">
        <AddFilesButton subjectId={s.id} />
        {tree.length > 0 && <button className="btn" onClick={() => openApp('study', { subjectId: s.id })}><PixelIcon name="study" size={16} />Lessons</button>}
        {tree.length > 0 && <button className="btn" onClick={() => openApp('practice', { subjectId: s.id })}><PixelIcon name="practice" size={16} />Practice</button>}
        {tree.length > 0 && <button className="btn" onClick={() => printSubject(s.id)}><PixelIcon name="print" size={16} />Print</button>}
        {files > 0 && <button className="btn ghost" onClick={() => openApp('library', { subjectId: s.id })}>{plural(files, 'file')}</button>}
      </div>
      <div className="grid two mt">
        <Field label="Name" hint={wrong ? <span className="bad">{wrong}</span> : undefined}><input className={`input ${wrong ? 'bad' : ''}`} maxLength={80} value={form.name} onChange={(e) => change({ name: e.target.value })} /></Field>
        <Field label="Day of the exam" hint={exam ? exam.text : form.exam_date ? 'This day is over.' : 'Counts down on your board.'}>
          <span className="row"><input className="input" type="date" value={form.exam_date} onChange={(e) => change({ exam_date: e.target.value })} />{form.exam_date && <button type="button" className="btn sm" onClick={(e) => { e.preventDefault(); change({ exam_date: '' }); }}>Clear</button>}</span>
        </Field>
      </div>
      <Field label="About this subject"><textarea className="textarea" value={form.description} onChange={(e) => change({ description: e.target.value })} /></Field>
      <Group label="Colour">
        <div className="row wrap">
          {COLORS.map((c) => <button key={c} className="btn icon" aria-pressed={form.color.toLowerCase() === c.toLowerCase()} onClick={() => change({ color: c })} aria-label={`Colour ${c}`}><Swatch color={c} /></button>)}
          <input type="color" value={/^#[0-9a-f]{6}$/i.test(form.color) ? form.color : '#8fa77f'} onChange={(e) => change({ color: e.target.value })} aria-label="Another colour" title="Another colour" />
        </div>
      </Group>

      <div className="row between wrap mt"><h3 style={{ margin: 0 }}>Topics</h3><button className="btn sm" onClick={() => void addTopic(null)}><PixelIcon name="add" size={14} />New topic</button></div>
      {!tree.length && <Empty title="No topics yet"><p className="no-files-text">Add a file and its topics appear here. You can also make topics yourself, for questions and flashcards you write.</p></Empty>}
      <ol className="topic-list">
        {tree.map((t, i) => (
          <li key={t.id} className="card">
            <TopicRow t={t} first={i === 0} last={i === tree.length - 1} mastery={prog.get(t.id)?.mastery} counts={counts.get(t.id)} open={open === t.id} onOpen={() => setOpen(open === t.id ? null : t.id)} onAddSub={() => void addTopic(t.id)} subs={t.children.length} mains={tree} />
            {t.children.length > 0 && (
              <ol className="topic-subs">
                {t.children.map((c, k) => (
                  <li key={c.id}><TopicRow t={c} first={k === 0} last={k === t.children.length - 1} mastery={prog.get(c.id)?.mastery} counts={counts.get(c.id)} open={open === c.id} onOpen={() => setOpen(open === c.id ? null : c.id)} subs={0} mains={tree} /></li>
                ))}
              </ol>
            )}
          </li>
        ))}
      </ol>
      <div className="mt"><button className="btn danger" disabled={busy} onClick={() => void remove()}>Delete this subject…</button></div>
    </div>
  );
}

interface RowProps { t: Topic; first: boolean; last: boolean; mastery?: number; counts?: { questions: number; cards: number }; open: boolean; onOpen: () => void; onAddSub?: () => void; subs: number; mains: Topic[] }

function TopicRow({ t, first, last, mastery, counts, open, onOpen, onAddSub, subs, mains }: RowProps) {
  const about = [counts?.questions ? plural(counts.questions, 'question') : '', counts?.cards ? plural(counts.cards, 'card') : '', mastery ? `${Math.round(mastery * 100)}% learned` : ''].filter(Boolean).join(' · ');
  return (
    <div>
      <div className="topic-row">
        <button className="topic-open" aria-expanded={open} onClick={onOpen}><strong>{t.name}</strong>{about && <span className="tiny muted">{about}</span>}</button>
        <button className="btn sm ghost icon" disabled={first} onClick={() => moveTopic(t.id, -1)} aria-label={`Move ${t.name} up`}>▲</button>
        <button className="btn sm ghost icon" disabled={last} onClick={() => moveTopic(t.id, 1)} aria-label={`Move ${t.name} down`}>▼</button>
        <button className="btn sm" onClick={onOpen}>{open ? 'Close' : 'Edit'}</button>
      </div>
      {open && <TopicEditor key={t.id} t={t} subs={subs} mains={mains} onAddSub={onAddSub} />}
    </div>
  );
}

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

function TopicEditor({ t, subs, mains, onAddSub }: { t: Topic; subs: number; mains: Topic[]; onAddSub?: () => void }) {
  const [form, setForm] = useState({ name: t.name, description: t.description, objectives: t.objectives.join('\n'), keywords: t.keywords.join(', '), generator: t.generator ?? '' });
  const [wrong, setWrong] = useState('');
  const change = (p: Partial<typeof form>) => setForm((f) => ({ ...f, ...p }));
  useAutosave(form, (f) => {
    // the topic can be gone by the time the last change is written
    if (!getTopic(t.id)) return;
    const rest = { description: f.description.trim(), objectives: lines(f.objectives), keywords: f.keywords.split(',').map((x) => x.trim()).filter(Boolean), generator: f.generator || null };
    try { updateTopic(t.id, { ...rest, name: f.name }); setWrong(''); } catch (e) { setWrong((e as Error).message); updateTopic(t.id, rest); }
  });
  const remove = async () => {
    const text = `Its lesson, questions and flashcards are deleted${subs ? `, and so ${subs === 1 ? 'is its subtopic' : `are its ${subs} subtopics`}` : ''}.${t.source_document_id ? ' Reading the file again brings back what came from it.' : ''}`;
    if (await confirmDialog(`Delete “${t.name}”?`, text, { danger: true, okLabel: 'Delete the topic' })) deleteTopic(t.id);
  };
  return (
    <div className="inset mt col">
      <div className="grid two">
        <Field label="Name" hint={wrong ? <span className="bad">{wrong}</span> : undefined}><input className={`input ${wrong ? 'bad' : ''}`} value={form.name} onChange={(e) => change({ name: e.target.value })} /></Field>
        {!subs && mains.length > 1 && (
          <Field label="Part of">
            <select className="input" value={t.parent_id ?? ''} onChange={(e) => { updateTopic(t.id, { parent_id: e.target.value ? Number(e.target.value) : null }); }}>
              <option value="">nothing, it is a main topic</option>
              {mains.filter((m) => m.id !== t.id).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </Field>
        )}
      </div>
      <Field label="About this topic"><textarea className="textarea" value={form.description} onChange={(e) => change({ description: e.target.value })} /></Field>
      <Field label="Goals, one per line"><textarea className="textarea" value={form.objectives} onChange={(e) => change({ objectives: e.target.value })} /></Field>
      <Field label="Key words, with commas between them" hint="They are marked in the lesson, and they help “Answer My Question” to find this topic."><input className="input" value={form.keywords} onChange={(e) => change({ keywords: e.target.value })} /></Field>
      <Field label="Problems with new numbers" hint="Rigby makes endless problems of this kind for the topic.">
        <select className="input" value={form.generator} onChange={(e) => change({ generator: e.target.value })}>
          <option value="">None</option>
          {[['diffcal', 'Calculus'], ['chem', 'Chemistry'], ['mmw', 'Numbers and statistics'], ['qm', 'Quantum physics']].map(([k, name]) => (
            <optgroup key={k} label={name}>{Object.entries(METHOD_NAMES).filter(([id]) => id.startsWith(`${k}.`)).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</optgroup>
          ))}
        </select>
      </Field>
      <div className="row wrap">
        {onAddSub && <button className="btn sm" onClick={onAddSub}><PixelIcon name="add" size={14} />Subtopic</button>}
        <span className="grow" />
        <button className="btn sm danger" onClick={() => void remove()}>Delete this topic…</button>
      </div>
    </div>
  );
}
