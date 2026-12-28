// Notes: quick notes with optional subject tags, search, autosave and plain text export.
// Each note is a page you can type on and draw on (pen, highlighter, eraser).
import { useEffect, useRef, useState } from 'react';
import { unlockAchievement } from '@/services/rewards';
import type { AppProps } from '@/app/registry';
import { listNotes, saveNote, deleteNote, type Note } from '@/database/repos/misc';
import { listSubjects } from '@/database/repos/subjects';
import { useDbQuery } from '@/hooks/useDb';
import { confirmDialog, Empty, toast } from '@/components/ui';
import { PixelIcon } from '@/components/PixelIcon';
import { saveFile } from '@/services/platform';
import { addNote } from '@/features/importer/importStore';
import { InkNote } from '@/components/InkNote';

export default function NotesApp({ win }: AppProps) {
  const notes = useDbQuery(() => listNotes(), []) ?? [];
  const subjects = useDbQuery(() => listSubjects(), []) ?? [];
  const [sel, setSel] = useState<number | null>((win.props?.noteId as number) ?? null);
  const [q, setQ] = useState('');
  const [subj, setSubj] = useState<number | 'all'>('all');
  const [draft, setDraft] = useState<{ title: string; body: string; ink: string; subject_id: number | null } | null>(null);
  const [saved, setSaved] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const current = notes.find((n) => n.id === sel) ?? null;

  // load the selected note into the editor
  useEffect(() => {
    if (current) setDraft({ title: current.title, body: current.body, ink: current.ink ?? '', subject_id: current.subject_id });
    else setDraft(null);
    setSaved(true);
  }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps

  const flushSave = (d = draft, id = sel) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (!d || !id) return;
    saveNote({ id, title: d.title.trim() || 'Untitled', body: d.body, ink: d.ink, subject_id: d.subject_id });
    if (d.body.trim() || d.ink) unlockAchievement('note_taker');
    setSaved(true);
  };
  useEffect(() => () => flushSave(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const edit = (patch: Partial<NonNullable<typeof draft>>) => {
    if (!draft) return;
    const d = { ...draft, ...patch };
    setDraft(d); setSaved(false);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flushSave(d, sel), 600);
  };

  const create = () => {
    flushSave();
    const id = saveNote({ title: 'New note', body: '', subject_id: subj === 'all' ? null : subj });
    setSel(id);
  };
  const remove = async (n: Note) => {
    if (!(await confirmDialog('Delete note?', `"${n.title}" will be deleted.`, { danger: true, okLabel: 'Delete' }))) return;
    if (timer.current) clearTimeout(timer.current);
    deleteNote(n.id);
    if (sel === n.id) setSel(null);
  };
  const exportNote = () => {
    if (!draft) return;
    void saveFile(`${draft.title}\n\n${draft.body}\n`, `${(draft.title || 'note').replace(/[\\/:*?"<>|]+/g, '_')}.txt`, 'text/plain').then((where) => { if (where) toast('Note saved', typeof where === 'string' ? where : undefined); }, (e) => toast('The note could not be saved', (e as Error).message, 'error'));
  };
  /** the text goes through the same way as a file */
  const makeReviewer = () => { if (!draft) return; flushSave(); addNote(draft.title, draft.body); };

  const shown = notes.filter((n) =>
    (subj === 'all' || n.subject_id === subj) &&
    (!q || `${n.title}\n${n.body}`.toLowerCase().includes(q.toLowerCase())));
  const subjName = (id: number | null) => subjects.find((s) => s.id === id)?.name;

  return (
    <div className="notes-app">
      <aside className="notes-list">
        <div className="col" style={{ gap: 6, padding: 8 }}>
          <button className="btn primary sm" onClick={create}>+ New note</button>
          <input className="input" placeholder="Search notes" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search notes" />
          <select className="input" value={String(subj)} onChange={(e) => setSubj(e.target.value === 'all' ? 'all' : +e.target.value)} aria-label="Filter by subject">
            <option value="all">All subjects</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <ul className="list" style={{ overflow: 'auto', flex: 1 }}>
          {shown.map((n) => (
            <li key={n.id} className="list-item" aria-selected={n.id === sel} onClick={() => { flushSave(); setSel(n.id); }}>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="ellipsis" style={{ fontWeight: 700 }}>{n.title || 'Untitled'}</div>
                <div className="tiny muted ellipsis">{subjName(n.subject_id) ? `${subjName(n.subject_id)} · ` : ''}{new Date(n.updated_at).toLocaleDateString()}</div>
              </div>
            </li>
          ))}
          {!shown.length && <li className="small muted" style={{ padding: 8 }}>{notes.length ? 'No matching notes.' : 'No notes yet.'}</li>}
        </ul>
      </aside>
      <section className="notes-editor">
        {!draft || !current ? (
          <Empty title="Pick or create a note" icon={<PixelIcon name="notes" size={40} />}>Notes save automatically and stay on this device.</Empty>
        ) : (
          <>
            <div className="row" style={{ gap: 6 }}>
              <input className="input grow" value={draft.title} onChange={(e) => edit({ title: e.target.value })} aria-label="Note title" style={{ fontWeight: 700 }} />
              <select className="input" value={draft.subject_id ?? ''} onChange={(e) => edit({ subject_id: e.target.value ? +e.target.value : null })} aria-label="Subject">
                <option value="">No subject</option>
                {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="grow notes-ink" onBlur={() => flushSave()}>
              <InkNote key={current.id} body={draft.body} ink={draft.ink} onChange={(patch) => edit(patch)} label="Note text" placeholder="Write here, or pick the pen to draw…" />
            </div>
            <div className="row between tiny muted">
              <span>{saved ? 'Saved' : 'Saving…'} · {draft.body.trim() ? draft.body.trim().split(/\s+/).length : 0} words</span>
              <span className="row">
                {draft.body.trim().length > 60 && <button className="btn sm" onClick={makeReviewer} title="Lessons, questions and flashcards from this note">Make a reviewer</button>}
                <button className="btn sm" onClick={exportNote}>Save as text…</button>
                <button className="btn sm danger" onClick={() => remove(current)}>Delete</button>
              </span>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
