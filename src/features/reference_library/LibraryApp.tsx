// My Files: every file that was added, what was made from it, and a search through all of their text.
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { AppProps } from '@/app/registry';
import type { DocumentRow, Subject } from '@/types';
import { AddFilesButton, NoFiles } from '@/components/AddFiles';
import { MarkWords } from '@/components/MarkWords';
import { PixelIcon } from '@/components/PixelIcon';
import { confirmDialog, Empty, promptDialog, toast, Toggle } from '@/components/ui';
import { all } from '@/database/db';
import { documentCounts, getDocument, listDocuments } from '@/database/repos/documents';
import { listSubjects } from '@/database/repos/subjects';
import { kindIcon } from '@/features/importer/detect';
import { bringBack, canPickFolder, checkFolder, folderPath, forgetFolder, pickFolder, useFolder } from '@/features/importer/folder';
import { isMade, isUnread, readAgain, subjectIdFor, useImport, BUSY, type Target } from '@/features/importer/importStore';
import { SubjectPick } from '@/features/importer/ImportHost';
import { inFolder, removeFiles } from '@/features/importer/remove';
import { moveReviewer, renameFile } from '@/features/reviewer/save';
import { openQuestions } from '@/features/reviewer/waiting';
import { openPage } from '@/features/viewer/viewerStore';
import { useDbQuery } from '@/hooks/useDb';
import { desktop, isTauri } from '@/services/platform';
import { useSettings } from '@/stores/settingsStore';
import { openApp } from '@/stores/shellStore';
import { metaOf, placeLabel } from '@/utils/cite';
import { supify } from '@/utils/superscript';
import { searchSubject, snippet, tokenize } from './search';
import './library.css';

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const sizeText = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const iconOf = (d: DocumentRow) => (metaOf(d).label === 'Photos' ? 'image' : kindIcon(d.ext));
type Counts = { topics: number; questions: number; cards: number };
type Where = number | 'all' | 'none';

const study = (d: DocumentRow) => {
  const first = all<{ id: number }>('SELECT id FROM topics WHERE source_document_id = ? ORDER BY parent_id IS NOT NULL, sort_order, id LIMIT 1', [d.id])[0];
  openApp('study', { subjectId: d.subject_id, topicId: first?.id ?? null, tab: 'teach' });
};

/** What keeps a file from being a complete reviewer, in one line. */
function trouble(d: DocumentRow, n?: Counts): { text: string; bad?: boolean } | null {
  if (d.status === 'error' || d.status === 'unsupported') return { text: d.error ?? 'This file could not be read.', bad: true };
  if (d.status === 'pending') return { text: 'Not read yet.' };
  if (d.status === 'duplicate') return { text: d.error ?? 'The same file is already in your files.' };
  if (!isMade(d)) return { text: 'Added with an older version of the app. Read it again to get its lessons and questions.' };
  if (d.error) return { text: d.error };
  const { reading, open: sets, keys } = metaOf(d);
  if (reading) return { text: reading.done ? `So far the first ${reading.done} of ${reading.total} scanned pages are in the reviewer.` : 'Its scanned pages have not been read yet.' };
  if (isUnread(d)) return { text: 'Its pages are scans that an older version of the app could not read. Read it again to get its lessons and questions.' };
  const open = sets ? openQuestions(d.id) : 0;
  if (open) return { text: `${plural(open, 'question')} in it ${open === 1 ? 'waits' : 'wait'} for an answer key.` };
  if (n && !n.questions && !n.cards && keys?.length) return { text: 'An answer key: its answers go to the quizzes in the same subject.' };
  return n && !n.questions && !n.cards ? { text: 'There was too little readable text in it to make questions from.' } : null;
}
/** the file is being read at this moment: how far it is */
const useProgress = (id: number) => { const j = useImport((s) => s.jobs.find((x) => x.documentId === id && BUSY.includes(x.stage))); return j ? `${j.note || 'Being read'} (${Math.round(j.progress * 100)}%)` : null; };
/** what the button for reading a file says */
const readLabel = (d: DocumentRow) => (metaOf(d).reading?.done ? 'Read the rest' : d.status === 'pending' || metaOf(d).reading ? 'Read it' : isMade(d) ? 'Read again' : 'Try again');
const facts = (d: DocumentRow, n?: Counts) => {
  const m = metaOf(d);
  return [m.label ?? d.ext.toUpperCase(), d.page_count > 1 ? plural(d.page_count, m.unit || 'page') : '', n?.topics ? plural(n.topics, 'topic') : '', n?.questions ? plural(n.questions, 'question') : '', n?.cards ? plural(n.cards, 'flashcard') : ''].filter(Boolean).join(' · ');
};

function FileRow({ d, n, onOpen }: { d: DocumentRow; n?: Counts; onOpen: () => void }) {
  const t = trouble(d, n), going = useProgress(d.id);
  return (
    <li className="lib-row">
      <button className="lib-open" onClick={onOpen}>
        <PixelIcon name={iconOf(d)} size={32} />
        <span className="lib-what">
          <span className="lib-name">{d.name}</span>
          <span className="tiny muted">{facts(d, n)}</span>
          {going ? <span className="tiny lib-warn">{going}</span> : t && <span className={`tiny ${t.bad ? 'lib-bad' : 'lib-warn'}`}>{t.text}</span>}
        </span>
      </button>
      {!going && d.status !== 'duplicate' && (!isMade(d) || metaOf(d).reading || isUnread(d)) && <button className="btn sm" onClick={() => readAgain([d])}>{readLabel(d)}</button>}
      {d.status === 'indexed' && isMade(d) && <button className="btn sm" onClick={() => study(d)}>Study</button>}
    </li>
  );
}

function FolderCard() {
  const { busy, name, last } = useFolder();
  const settings = useSettings((s) => s.settings.references);
  const update = useSettings((s) => s.update);
  const [path, setPath] = useState<string | null>(null);
  useEffect(() => { void folderPath().then(setPath, () => setPath(null)); }, [settings.folder]);
  if (!canPickFolder()) return null;
  const place = isTauri() ? path : name;
  const check = async (first = false) => {
    const r = await checkFolder({ ask: true });
    if (r.error) toast('The folder could not be checked', r.error, 'error');
    else if (r.fresh) toast(`${plural(r.fresh, 'new file')} found`, 'They are being read now.');
    else toast(r.files ? 'Nothing new' : 'The folder is empty', r.files ? `All ${plural(r.files, 'file')} are up to date.` : first ? 'Files you put there later become reviewers by themselves.' : 'Put files in it, one folder per subject.');
  };
  const choose = async () => {
    try { if (await pickFolder()) await check(true); } catch (e) { toast('The folder could not be opened', (e as Error).message, 'error'); }
  };
  return (
    <details className="lib-folder">
      <summary>
        <PixelIcon name="folder" size={20} />
        <span><strong>Watched folder</strong> <span className="small muted">{place ? 'New files in it become reviewers by themselves' : 'Choose a folder, and its files become reviewers by themselves'}</span></span>
      </summary>
      <div className="lib-folder-body">
        {place && <div className="lib-path">{place}</div>}
        <div className="row wrap">
          {place && <button className="btn sm primary" disabled={busy} onClick={() => void check()}>{busy ? 'Checking…' : 'Check now'}</button>}
          <button className={`btn sm ${place ? '' : 'primary'}`} disabled={busy} onClick={() => void choose()}>{place ? 'Choose another folder…' : 'Choose a folder…'}</button>
          {isTauri() && path && <button className="btn sm" onClick={() => desktop.openPath(path).catch((e) => toast('The folder could not be opened', String(e), 'error'))}>Open the folder</button>}
          {(isTauri() ? settings.folder : name) && <button className="btn sm" onClick={() => void forgetFolder()}>{isTauri() ? 'Back to the usual folder' : 'Stop watching'}</button>}
        </div>
        {place && <Toggle checked={settings.autoScan} onChange={(v) => update({ references: { autoScan: v } })} label="Look for new files whenever the app starts" />}
        {!!last?.skipped && <div className="small">{plural(last.skipped, 'file')} you removed from the app {last.skipped === 1 ? 'is' : 'are'} left out. <button className="btn sm" onClick={() => { bringBack(); void check(); }}>Bring {last.skipped === 1 ? 'it' : 'them'} back</button></div>}
        <div className="tiny muted">Use one folder per subject, for example “Biology” with your lectures inside. The app only reads the files; it never changes, moves or deletes them.</div>
      </div>
    </details>
  );
}

function Results({ query, where, subjects }: { query: string; where: Where; subjects: Subject[] }) {
  const words = useMemo(() => tokenize(query), [query]);
  const files = useDbQuery(() => listDocuments().filter((d) => d.status === 'indexed' && words.length > 0 && words.every((w) => tokenize(d.name.replace(/[_.-]+/g, ' ')).some((x) => x.startsWith(w)))).slice(0, 5), [words]);
  const hits = useDbQuery(() => searchSubject(typeof where === 'number' ? where : null, query, 40), [query, where]);
  const nameOf = (id: number | null) => subjects.find((s) => s.id === id)?.name;
  if (!words.length) return <Empty title="Keep typing">Use a word that stands for what you are looking for.</Empty>;
  if (!hits.length && !files.length) return <Empty title="Nothing found"><p className="no-files-text">None of your files mention “{query}”{typeof where === 'number' ? ` in ${nameOf(where)}` : ''}. Try another word, or fewer words.</p></Empty>;
  return (
    <div>
      <div className="small muted mb">{plural(hits.length, 'passage')}{hits.length === 40 ? ' or more' : ''} found. Press one to see its page.</div>
      {files.map((d) => (
        <button key={`f${d.id}`} className="lib-hit" onClick={() => openPage(d.id)}><span className="row small"><PixelIcon name={iconOf(d)} size={18} /><strong><MarkWords text={d.name} words={words} /></strong></span></button>
      ))}
      {hits.map(({ chunk: c }) => (
        <button key={c.id} className="lib-hit" onClick={() => openPage(c.document_id, c.page, words)}>
          <span className="row wrap small"><strong><MarkWords text={c.section ?? c.document_name} words={words} /></strong><span className="muted">{c.document_name}{placeLabel(metaOf({ meta: c.document_meta }).unit, c.page) ? `, ${placeLabel(metaOf({ meta: c.document_meta }).unit, c.page)}` : ''}{where === 'all' && nameOf(c.subject_id) ? ` · ${nameOf(c.subject_id)}` : ''}</span></span>
          <div className="small lib-hit-text"><MarkWords text={supify(snippet(c.text, query))} words={words} /></div>
        </button>
      ))}
    </div>
  );
}

function FileDetails({ id, onClose }: { id: number; onClose: () => void }) {
  const d = useDbQuery(() => getDocument(id), [id]);
  const n = useDbQuery(() => documentCounts().get(id), [id]);
  const topics = useDbQuery(() => all<{ id: number; parent_id: number | null; name: string; q: number }>(
    `SELECT t.id, t.parent_id, t.name, (SELECT COUNT(*) FROM questions q WHERE q.topic_id = t.id AND q.hidden = 0) AS q FROM topics t LEFT JOIN topics p ON p.id = t.parent_id
     WHERE t.source_document_id = ? ORDER BY COALESCE(p.sort_order, t.sort_order), COALESCE(p.id, t.id), t.parent_id IS NOT NULL, t.sort_order, t.id`, [id]), [id]);
  const copies = useDbQuery(() => listDocuments().filter((x) => x.duplicate_of === id), [id]);
  const [moving, setMoving] = useState<Target | null>(null);
  const going = useProgress(id);
  if (!d) return <Empty title="This file is no longer here"><button className="btn" onClick={onClose}>Back to my files</button></Empty>;
  const meta = metaOf(d), made = isMade(d), t = trouble(d, n);

  const rename = async () => {
    const name = await promptDialog('Rename this file', 'The new name is used in the app only. Your own file keeps its name.', d.name, { okLabel: 'Rename' });
    if (name?.trim() && name.trim() !== d.name) renameFile(id, name);
  };
  const move = (to: Target) => {
    if ('name' in to) { setMoving(to); return; }
    setMoving(null);
    if (to.id !== d.subject_id) { moveReviewer(id, to.id); toast('Moved', 'Its topics, questions, flashcards and your progress moved along.'); }
  };
  const remove = async () => {
    const ok = await confirmDialog('Remove this file?', <><p>“{d.name}” goes away with everything made from it{n ? <>: {[plural(n.topics, 'topic'), plural(n.questions, 'question'), plural(n.cards, 'flashcard')].join(', ')}</> : null}.</p><p>{inFolder(d) ? 'The file itself stays in your folder.' : 'Your own file is not touched; only the copy inside the app is deleted.'} Questions you wrote or changed yourself stay.</p></>, { danger: true, okLabel: 'Remove' });
    if (!ok) return;
    onClose();
    await removeFiles([d]);
    toast('File removed', d.name);
  };

  return (
    <article className="lib-doc">
      <button className="btn sm mb" onClick={onClose}>‹ All files</button>
      <div className="lib-doc-head">
        <PixelIcon name={iconOf(d)} size={48} />
        <div className="grow">
          <h2>{d.name}</h2>
          <div className="small muted">{facts(d, n)}</div>
          <div className="tiny muted">{d.size ? `${sizeText(d.size)} · ` : ''}added {new Date(d.imported_at).toLocaleDateString()}{meta.from ? ` · came in ${meta.from}` : ''}{inFolder(d) ? ' · in your watched folder' : ''}</div>
        </div>
      </div>
      {going ? <p className="small lib-warn">{going}. You can study what is there already.</p> : t && <p className={`small ${t.bad ? 'lib-bad' : 'lib-warn'}`}>{t.text}</p>}
      <div className="lib-doc-acts">
        {made && <button className="btn primary" onClick={() => study(d)}>Study</button>}
        {made && !!n?.questions && <button className="btn" onClick={() => openApp('practice', { subjectId: d.subject_id, topicId: topics.length && topics.filter((x) => !x.parent_id).length === 1 ? topics[0].id : null })}>Practice</button>}
        {d.status === 'indexed' && <button className="btn" onClick={() => openPage(d.id)}>Look inside</button>}
        {d.status === 'duplicate' || going ? null : <button className={`btn ${made && !meta.reading && !isUnread(d) ? '' : 'primary'}`} onClick={() => readAgain([d])} title="Makes the reviewer again from the file. Your progress, stars and own changes stay.">{readLabel(d)}</button>}
        <button className="btn" onClick={() => void rename()}>Rename</button>
        <button className="btn danger" onClick={() => void remove()}>Remove</button>
      </div>
      {d.status !== 'duplicate' && (
        <div className="field" style={{ maxWidth: 460 }}><span>Subject</span>
          <SubjectPick label="Subject of this file" value={moving ?? (d.subject_id ? { id: d.subject_id } : { name: '' })} onChange={move} />
          {moving && 'name' in moving && <div className="row mt"><button className="btn sm primary" disabled={!moving.name.trim()} onClick={() => move({ id: subjectIdFor(moving) })}>Move it there</button><button className="btn sm" onClick={() => setMoving(null)}>Cancel</button></div>}
        </div>
      )}
      {!!meta.warnings?.length && <section><h3>Good to know</h3><ul className="small">{meta.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></section>}
      {!!topics.length && (
        <section>
          <h3>What is in it</h3>
          <ul className="lib-topics">
            {topics.map((x) => (
              <li key={x.id}><button className={x.parent_id ? 'sub' : ''} onClick={() => openApp('study', { subjectId: d.subject_id, topicId: x.id, tab: 'teach' })}><span className="grow">{x.name}</span>{x.q > 0 && <span className="tiny muted nowrap">{plural(x.q, 'question')}</span>}</button></li>
            ))}
          </ul>
        </section>
      )}
      {!!copies.length && <section><h3>The same file again</h3><ul className="small">{copies.map((c) => <li key={c.id}>{inFolder(c) ? c.path.replace(/^web:/, '') : c.name}</li>)}</ul></section>}
    </article>
  );
}

export default function LibraryApp({ win }: AppProps) {
  const [where, setWhere] = useState<Where>((win.props?.subjectId as number) ?? 'all');
  const [open, setOpen] = useState<number | null>((win.props?.documentId as number) ?? null);
  const [text, setText] = useState('');
  const query = useDeferredValue(text.trim());
  const subjects = useDbQuery(() => listSubjects(), []);
  const docs = useDbQuery(() => listDocuments().sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), []);
  const counts = useDbQuery(() => documentCounts(), []);
  const main = docs.filter((d) => d.status !== 'duplicate');
  const loose = main.filter((d) => d.subject_id === null);
  const shown = main.filter((d) => where === 'all' || (where === 'none' ? d.subject_id === null : d.subject_id === where));
  const groups = [...subjects.map((s) => ({ s: s as Subject | null, list: shown.filter((d) => d.subject_id === s.id) })), { s: null, list: shown.filter((d) => d.subject_id === null) }].filter((g) => g.list.length);
  const bytes = main.reduce((n, d) => n + d.size, 0);
  const go = (w: Where) => { setWhere(w); setOpen(null); };
  // the last file of a subject was moved or removed
  useEffect(() => { if (where === 'none' && !loose.length) setWhere('all'); else if (typeof where === 'number' && !subjects.some((s) => s.id === where)) setWhere('all'); }, [where, loose.length, subjects]);

  const Group = ({ w, name, color, n }: { w: Where; name: string; color?: string; n: number }) => (
    <button className="lib-group" aria-current={where === w} onClick={() => go(w)}>
      {color ? <span className="picker-dot" style={{ background: color }} /> : <PixelIcon name={w === 'all' ? 'library' : 'folder'} size={16} />}
      <span className="grow">{name}</span><span className="tiny muted">{n}</span>
    </button>
  );

  return (
    <div className="lib">
      <nav className="lib-side" aria-label="Subjects">
        {Group({ w: 'all', name: 'All files', n: main.length })}
        {subjects.map((s) => <div key={s.id} style={{ display: 'contents' }}>{Group({ w: s.id, name: s.name, color: s.color, n: main.filter((d) => d.subject_id === s.id).length })}</div>)}
        {!!loose.length && Group({ w: 'none', name: 'No subject', n: loose.length })}
        {main.length > 0 && (
          <div className="lib-side-foot">
            <span className="tiny muted">{plural(main.length, 'file')}, {sizeText(bytes)}</span>
            <button className="btn sm" title="Makes every reviewer again, for example after an update of the app. Your progress stays."
              onClick={async () => { if (await confirmDialog('Read all files again?', 'Every reviewer is made again from its file. That can take a few minutes; you can keep studying meanwhile. Your progress, stars and own changes stay.', { okLabel: 'Read again' })) readAgain(main); }}>Read all again</button>
          </div>
        )}
      </nav>
      <main className="lib-main">
        {open !== null ? <FileDetails key={open} id={open} onClose={() => setOpen(null)} /> : (
          <>
            <div className="lib-bar">
              <AddFilesButton subjectId={typeof where === 'number' ? where : null} />
              {main.some((d) => d.status === 'indexed') && (
                <div className="lib-find"><PixelIcon name="search" size={16} /><input className="input" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={typeof where === 'number' ? `Search in ${subjects.find((s) => s.id === where)?.name ?? 'this subject'}` : 'Search in all of your files'} aria-label="Search in your files" /></div>
              )}
            </div>
            {query ? <Results query={query} where={where} subjects={subjects} /> : (
              <>
                {where === 'all' && <FolderCard />}
                {!shown.length && <NoFiles title={where === 'all' ? 'No files yet' : 'No files in this subject'} subjectId={typeof where === 'number' ? where : null} icon="pdf" />}
                {groups.map(({ s, list }) => (
                  <section key={s?.id ?? 0} className="lib-subject">
                    {where === 'all' && <header>{s && <span className="picker-dot" style={{ background: s.color }} />}<h3>{s?.name ?? 'No subject'}</h3></header>}
                    <ul className="lib-list">{list.map((d) => <FileRow key={d.id} d={d} n={counts.get(d.id)} onOpen={() => setOpen(d.id)} />)}</ul>
                  </section>
                ))}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
