// The import window: pick files, choose a subject, press one button. It can be closed while it works;
// a small button at the edge of the screen keeps showing how far it is.
import { useEffect, useMemo, useState } from 'react';
import { PixelIcon } from '@/components/PixelIcon';
import { Progress } from '@/components/ui';
import { useDialog } from '@/hooks/useDialog';
import { useDbQuery } from '@/hooks/useDb';
import { listSubjects } from '@/database/repos/subjects';
import { openQuestions } from '@/features/reviewer/waiting';
import { openApp, useShell } from '@/stores/shellStore';
import { play } from '@/services/sound';
import { extOf, kindIcon } from './detect';
import {
  addNote, BUSY, choose, closeImport, dropJob, emptyText, ENDED, givePassword, isEmpty, madeText, openImport, outcomeOf, readTwin, sameTarget, setJobSubject, setTarget, splitPhotos,
  startImport, stopAll, stopJob, subjectPerFile, targetFor, tryAgain, useImport, writeNote, type Job, type Target,
} from './importStore';
import { canChooseFolder, chooseFiles, chooseFolder, hasCamera, listenEverywhere, takePhoto } from './pick';
import { useSettings } from '@/stores/settingsStore';
import './importer.css';

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const sizeText = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** An existing subject, or a new one by its name. */
export function SubjectPick({ value, onChange, label }: { value: Target | null; onChange: (t: Target) => void; label: string }) {
  const subjects = useDbQuery(() => listSubjects(), []) ?? [];
  const fresh = !!value && 'name' in value;
  return (
    <div className="imp-pick">
      <select className="select" aria-label={label} value={value && 'id' in value ? String(value.id) : 'new'}
        onChange={(e) => onChange(e.target.value === 'new' ? { name: '' } : { id: Number(e.target.value) })}>
        {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        <option value="new">＋ New subject…</option>
      </select>
      {fresh && <input className="input" value={value.name} maxLength={60} placeholder="Name of the subject, e.g. Biology" aria-label="Name of the new subject" autoFocus={!value.name} onChange={(e) => onChange({ name: e.target.value })} />}
    </div>
  );
}

function RowSubject({ job }: { job: Job }) {
  const subjects = useDbQuery(() => listSubjects(), []) ?? [];
  const v = job.subject;
  const fresh = v && 'name' in v ? v.name : null;
  return (
    <select className="select imp-row-subject" aria-label={`Subject for ${job.name}`} value={!v ? '' : 'id' in v ? String(v.id) : 'new'}
      onChange={(e) => setJobSubject(job.id, e.target.value === '' ? null : e.target.value === 'new' ? { name: fresh! } : { id: Number(e.target.value) })}>
      <option value="">Subject: as above</option>
      {fresh !== null && <option value="new">New: {fresh}</option>}
      {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
}

function Password({ job }: { job: Job }) {
  const [text, setText] = useState('');
  return (
    <form className="imp-ask" onSubmit={(e) => { e.preventDefault(); if (text) givePassword(job.id, text); }}>
      <span className="small">{job.ask === 'wrong' ? 'That password did not work. Try again:' : 'This file is locked. Its password:'}</span>
      <input className="input" type="password" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} aria-label={`Password for ${job.name}`} />
      <button className="btn sm primary" disabled={!text}>Open</button>
      <button type="button" className="btn sm" onClick={() => stopJob(job.id)}>Skip</button>
    </form>
  );
}

const go = (app: string, props: Record<string, unknown>) => { closeImport(); openApp(app, props); };
/** scanned pages were left out because reading pictures is switched off */
const needsPictures = (j: Job) => !!j.saved?.warnings.some((w) => /Turn on "Read text in pictures"/.test(w));
const readPictures = (id: number) => { useSettings.getState().update({ references: { ocr: true } }); readTwin(id); };

function Row({ job, many }: { job: Job; many: boolean }) {
  const waiting = useDbQuery(() => (job.saved ? openQuestions(job.saved.documentId) : 0), [job.saved?.documentId]);
  const busy = BUSY.includes(job.stage);
  const s = job.saved;
  return (
    <li className={`imp-row is-${job.stage}`}>
      <span className="imp-icon"><PixelIcon name={job.photos ? 'image' : kindIcon(extOf(job.name))} size={32} /></span>
      <div className="imp-what">
        <div className="imp-name"><strong>{job.photos ? plural(job.photos, 'photo') : job.name}</strong>{job.from && <span className="tiny muted"> from {job.from}</span>}</div>
        {job.stage === 'ready' && <div className="tiny muted">{job.photos ? 'Together as one reviewer, in this order' : job.size ? sizeText(job.size) : ''}</div>}
        {job.stage === 'waiting' && <div className="tiny muted">Waiting for its turn</div>}
        {busy && <><Progress value={job.progress} className="sm" label={`Reading ${job.name}`} /><div className="tiny muted">{job.note || 'Working'}{/left$/.test(job.note) ? '' : '…'}</div></>}
        {busy && job.long && !s && <div className="tiny muted">A scanned book. The first chapters are ready in about a minute, and you can study them while the rest is read.</div>}
        {job.stage === 'password' && <Password job={job} />}
        {job.stage === 'choice' && (
          <div className="imp-ask">
            <span className="small">You already have a reviewer from a file with this name. Is this a newer version?</span>
            <button className="btn sm primary" onClick={() => choose(job.id, 'replace')} title="Your progress, stars and own changes stay">Yes, update it</button>
            <button className="btn sm" onClick={() => choose(job.id, 'both')}>No, keep both</button>
          </div>
        )}
        {job.stage === 'same' && <div className="small">Already in your files{job.existing && job.existing.name !== job.name ? ` as “${job.existing.name}”` : ''}.</div>}
        {job.stage === 'opened' && <div className="small muted">Opened. The files inside are listed below.{job.note && ` ${job.note}`}</div>}
        {job.stage === 'cancelled' && <div className="small muted">{job.part ? `Stopped. The first ${job.part.done} of ${job.part.total} pages stay in the reviewer.` : 'Stopped. Nothing was saved.'}</div>}
        {job.stage === 'failed' && <div className="small imp-bad">{job.error}</div>}
        {s && (busy || job.part && job.stage !== 'done') && <div className="small" role="status">Ready so far: {madeText(s)}</div>}
        {s && job.stage === 'done' && (
          <>
            <div className="small">{isEmpty(s) ? emptyText(s) : madeText(s)}</div>
            {s.answered.map((a, i) => <div key={i} className="tiny imp-good">Found the answers for {a.quiz} in {a.from}: {plural(a.n, 'question')} added.</div>)}
            {!!waiting && !isEmpty(s) && <div className="tiny muted">{plural(waiting, 'question')} in this file {waiting === 1 ? 'has' : 'have'} no answer yet. Add the file with the answers to the same subject and they are matched by themselves.</div>}
            {s.warnings.filter((w) => !isEmpty(s) || w !== emptyText(s)).map((w, i) => <div key={i} className="tiny muted">{w}</div>)}
          </>
        )}
      </div>
      <div className="imp-acts">
        {job.stage === 'ready' && (many || job.subject) && <RowSubject job={job} />}
        {job.stage === 'ready' && !!job.photos && <button className="btn sm" onClick={() => splitPhotos(job.id)} title="Make one reviewer per photo">Split up</button>}
        {busy && <button className="btn sm" onClick={() => stopJob(job.id)}>Stop</button>}
        {job.stage === 'done' && needsPictures(job) && <button className="btn sm primary" onClick={() => readPictures(job.id)}>Read the pictures</button>}
        {s && <button className="btn sm" onClick={() => go('study', { subjectId: s.subjectId, topicId: s.topicIds[0], tab: 'teach' })}>Open</button>}
        {job.stage === 'same' && job.existing && <>
          <button className="btn sm" onClick={() => go('library', { documentId: job.existing!.id })}>Show it</button>
          <button className="btn sm" onClick={() => readTwin(job.id)} title="Makes the reviewer again from the file. Your progress stays.">Read again</button>
        </>}
        {(job.stage === 'failed' || job.stage === 'cancelled') && <button className="btn sm" onClick={() => tryAgain(job.id)}>{job.part ? 'Read the rest' : 'Try again'}</button>}
        {(job.stage === 'ready' || job.stage === 'waiting' || ENDED.includes(job.stage)) && <button className="btn sm ghost" onClick={() => dropJob(job.id)} aria-label={`Take ${job.name} off the list`}>✕</button>}
      </div>
    </li>
  );
}

function Welcome({ subjectId }: { subjectId?: number }) {
  return (
    <div className="imp-drop">
      <div className="imp-drop-icons" aria-hidden>{['pdf', 'doc', 'slides', 'image', 'sheet'].map((n) => <PixelIcon key={n} name={n} size={32} />)}</div>
      <h3>{hasCamera() ? 'Add your study files' : 'Drop your study files here'}</h3>
      <div className="row wrap imp-ways">
        <button className="btn primary" autoFocus onClick={() => chooseFiles(subjectId)}>Choose files…</button>
        {canChooseFolder() && <button className="btn" onClick={() => chooseFolder(subjectId)}>Choose a folder…</button>}
        {hasCamera() && <button className="btn" onClick={() => takePhoto(subjectId)}>Take a photo</button>}
        <button className="btn" onClick={() => writeNote({ title: '', text: '' })}>Type or paste notes</button>
      </div>
      <p className="small">PDF, Word, PowerPoint, Excel, photos and scans, e-books, web pages, text, Anki decks, emails, ZIP folders and more. Each file becomes lessons, practice questions, flashcards and games.</p>
      <p className="tiny muted">Everything is read on this device. Nothing is uploaded.</p>
    </div>
  );
}

function NoteEditor() {
  const note = useImport((s) => s.note)!;
  const words = note.text.trim() ? note.text.trim().split(/\s+/).length : 0;
  return (
    <form className="col imp-note" onSubmit={(e) => { e.preventDefault(); if (words) addNote(note.title, note.text, note.html); }}>
      <label className="field"><span>Title</span><input className="input" value={note.title} maxLength={90} placeholder="e.g. Cell biology, week 3" autoFocus onChange={(e) => writeNote({ ...note, title: e.target.value })} /></label>
      <label className="field grow"><span>Notes</span>
        <textarea className="textarea" value={note.text} rows={12} placeholder={'Osmosis: the movement of water across a membrane\nDiffusion: …\n\nParagraphs, lists and questions with answers all work.'}
          onChange={(e) => writeNote({ ...note, text: e.target.value, html: undefined })}
          onPaste={(e) => {
            // headings, tables and bold words of a web page or Word document are worth keeping
            const html = e.clipboardData.getData('text/html');
            if (note.text.trim() || !/<(h[1-6]|table|ul|ol|li|b|strong)\b/i.test(html)) return;
            e.preventDefault();
            writeNote({ ...note, text: e.clipboardData.getData('text/plain'), html });
          }} />
      </label>
      <div className="tiny muted">{plural(words, 'word')}{note.html ? '. Headings, lists and tables are kept.' : ''}</div>
      <div className="row end"><button type="button" className="btn" onClick={() => writeNote(null)}>Back</button><button className="btn primary" disabled={!words}>Use these notes</button></div>
    </form>
  );
}

/** What can be studied now: finished reviewers, or the first chapters of a scan that is still being read. */
function Result({ jobs }: { jobs: Job[] }) {
  const o = outcomeOf(jobs.filter((j) => j.saved && !isEmpty(j.saved)));
  const begun = o.done.length ? undefined : jobs.find((j) => BUSY.includes(j.stage) && j.part && j.saved);
  const first = o.done[0]?.saved ?? begun?.saved;
  if (!first) return null;
  const one = o.done.length < 2, made = begun?.saved ?? o;
  const at = { subjectId: first.subjectId, ...(one && first.topicIds.length === 1 ? { topicId: first.topicIds[0] } : {}) };
  return (
    <div className="imp-result" role="status">
      <PixelIcon name="sparkle" size={32} />
      <div className="grow">
        <h3>{begun ? `The first chapters of “${first.title}” are ready` : one ? `“${first.title}” is ready` : `${o.done.length} reviewers are ready`}</h3>
        <div className="small">{madeText(made)}{begun ? ' so far. The rest is read while you study.' : ''}</div>
      </div>
      <div className="row wrap">
        <button className="btn primary" onClick={() => go('study', { ...at, topicId: first.topicIds[0], tab: 'teach' })}>Start learning</button>
        <button className="btn" onClick={() => go('practice', at)}>Practice</button>
        {!!made.cards && <button className="btn" onClick={() => go('practice', { ...at, tab: 'cards' })}>Flashcards</button>}
      </div>
    </div>
  );
}

function ImportSheet() {
  const { jobs, note, target, working } = useImport();
  const ready = jobs.filter((j) => j.stage === 'ready');
  const mine = jobs.filter((j) => !j.quiet);
  const shown = mine.length ? mine : jobs;
  const needs = jobs.some((j) => j.stage === 'password' || j.stage === 'choice');
  // a long scan goes on for minutes: it does not keep the others from being shown as ready
  const inHand = jobs.some((j) => !j.long && (j.stage === 'waiting' || BUSY.includes(j.stage)));
  const ref = useDialog<HTMLDivElement>(closeImport);
  const own = ready.length > 0 && ready.every((j) => j.subject);
  const unnamed = !own && !!target && 'name' in target && !target.name.trim();
  // a name that is typed and already exists means that subject
  const begin = () => { if (target && 'name' in target) setTarget(targetFor(target.name)); play('start'); startImport(); };
  return (
    <div className="modal-backdrop imp-back" onMouseDown={(e) => { if (e.target === e.currentTarget && !ready.length && !note) closeImport(); }}>
      <div ref={ref} tabIndex={-1} data-dialog className="modal imp-sheet" role="dialog" aria-modal="true" aria-label="Make a reviewer from your files">
        <div className="win-titlebar"><PixelIcon name="add" size={16} /><span className="win-title">Make a reviewer</span><button className="win-ctrl close" onClick={closeImport} aria-label="Close">✕</button></div>
        <div className="imp-body">
          {note ? <NoteEditor /> : !shown.length ? <Welcome subjectId={target && 'id' in target ? target.id : undefined} /> : (
            <>
              {ready.length > 0 && !own && (
                <div className="imp-for"><span className="label">{ready.length > 1 ? 'Put them in' : 'Put it in'}</span><SubjectPick value={target} onChange={setTarget} label="Subject" />
                  {ready.filter((j) => !j.subject).length > 1 && <button className="btn sm" onClick={subjectPerFile} title="Takes the subject from the name of each file. You can change it in the list.">One subject per file</button>}</div>
              )}
              {!inHand && !ready.length && !needs && <Result jobs={shown} />}
              <ul className="imp-list">{shown.map((j) => <Row key={j.id} job={j} many={ready.length > 1 && !ready.every((x) => sameTarget(x.subject, null))} />)}</ul>
            </>
          )}
        </div>
        {!note && shown.length > 0 && (
          <div className="modal-actions imp-foot">
            <button className="btn" onClick={() => chooseFiles()}>＋ Add more</button>
            <span className="grow" />
            {ready.length > 0 && <><button className="btn" onClick={closeImport}>Cancel</button><button className="btn primary" disabled={unnamed} onClick={begin} autoFocus>{ready.length > 1 ? `Make ${ready.length} reviewers` : 'Make the reviewer'}</button></>}
            {!ready.length && working && <><button className="btn" onClick={stopAll}>Stop all</button><button className="btn primary" onClick={closeImport}>Keep going in the background</button></>}
            {!ready.length && !working && <button className="btn primary" onClick={closeImport}>{needs ? 'Later' : 'Done'}</button>}
          </div>
        )}
      </div>
    </div>
  );
}

/** what is going on while the window is closed */
function Pill() {
  const { jobs, working } = useImport();
  const focus = useShell((s) => s.focus);
  const left = jobs.filter((j) => !ENDED.includes(j.stage));
  const needs = left.filter((j) => j.stage === 'password' || j.stage === 'choice');
  const cur = left.find((j) => BUSY.includes(j.stage));
  const done = jobs.length - left.length;
  const all = useMemo(() => (jobs.length ? (done + (cur?.progress ?? 0)) / jobs.length : 0), [jobs.length, done, cur?.progress]);
  // (between two files there is a moment without one)
  if (!needs.length && (!working || !cur)) return null;
  // the rest of a long book takes minutes: the button "Add files" shows how far that is, and nothing lies on the page
  if (left.length === 1 && cur?.part) return null;
  return (
    <button className={`imp-pill${focus ? ' small' : ''}`} aria-label={cur ? `Reading ${cur.name}, ${Math.round(cur.progress * 100)}%` : undefined} onClick={() => openImport()} title={cur ? `${cur.photos ? 'Your photos' : cur.name}: ${cur.note || 'working'}. Press to see more.` : 'Show the import window'}>
      <PixelIcon name={needs.length && !cur ? 'lock' : 'add'} size={16} />
      <span className="imp-pill-text">{cur ? `Reading ${cur.photos ? `${cur.photos} photos` : cur.name}` : `${plural(needs.length, 'file')} ${needs.length === 1 ? 'needs' : 'need'} an answer`}</span>
      {cur && <span className="tiny nowrap">{left.length > 1 ? `${left.length} left` : cur.long ? `${Math.round(cur.progress * 100)}%` : ''}</span>}
      {cur && <span className="imp-pill-bar"><span style={{ width: `${Math.round(all * 100)}%` }} /></span>}
    </button>
  );
}

export function ImportHost() {
  const open = useImport((s) => s.open);
  const [over, setOver] = useState(false);
  useEffect(() => listenEverywhere(setOver), []);
  return (
    <>
      {open ? <ImportSheet /> : <Pill />}
      {over && <div className="imp-veil" aria-hidden><div><PixelIcon name="add" size={64} /><strong>Drop to make a reviewer</strong><span className="small">Files or whole folders</span></div></div>}
    </>
  );
}
