// Settings › Data & backup: safety copies, moving to another device, questions as a file, and starting over.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useSettings } from '@/stores/settingsStore';
import { useTimer } from '@/stores/timerStore';
import { useImport } from '@/features/importer/importStore';
import { addQuestions, questionFile, readQuestionFile } from '@/features/practice/share';
import { confirmDialog, toast } from '@/components/ui';
import { all, exportBytes, flush, getLastSaveError, replaceDatabase, validateBackup } from '@/database/db';
import { hasOldCourse, removeOldCourse } from '@/database/oldCourse';
import { countQuestions } from '@/database/repos/questions';
import { setSetting } from '@/database/repos/settings';
import { KEEP_COURSE } from '@/app/startup';
import { listBackups, makeBackup, readBackup, REASONS, removeBackup, type Backup } from '@/services/backups';
import { desktop, isTauri, pickFilesWeb, saveFile } from '@/services/platform';
import { useDbQuery } from '@/hooks/useDb';
import { localDate, plural } from '@/utils';
import { Section } from './parts';

/** what the JSON export holds; files are left out, because their entries name folders of this computer */
const EXPORT_TABLES = ['subjects', 'topics', 'lessons', 'questions', 'cards', 'notes', 'attempts', 'study_sessions', 'achievements', 'minigame_records'];
const sizeText = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const day = (at: string) => new Date(at.replace(' ', 'T')).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

async function openFile(exts: string[]): Promise<Uint8Array | null> {
  if (isTauri()) {
    const p = await desktop.pickOpenFile(exts);
    return p ? desktop.readFile(p) : null;
  }
  const [f] = await pickFilesWeb(exts.map((e) => `.${e}`).join(','), false);
  return f ? new Uint8Array(await f.arrayBuffer()) : null;
}

/** Replaces everything with a backup. The present state is copied first, so it can be undone. */
async function restore(bytes: Uint8Array, what: ReactNode): Promise<void> {
  const check = validateBackup(bytes);
  if (!check.ok) { toast('This backup cannot be used', check.error, 'error'); return; }
  if (useImport.getState().working) { toast('Files are still being read', 'Wait until that is done, then restore.', 'warning'); return; }
  if (!(await confirmDialog('Restore this backup?', <>Everything in the app is replaced by {what}. How it is now is kept under “Automatic copies”, so you can come back.</>, { danger: true, okLabel: 'Restore' }))) return;
  useTimer.getState().stop();
  await flush();
  try { await makeBackup('restore'); } catch (e) {
    if (!(await confirmDialog('No copy of the present state', `It could not be saved (${(e as Error).message}). Restore anyway? What you have now is then lost.`, { danger: true, okLabel: 'Restore anyway' }))) return;
  }
  await replaceDatabase(bytes);
  if (hasOldCourse()) {
    const keep = await confirmDialog('Keep the old course?', 'This backup still holds the ready-made course that older versions came with. Reviewers are now made from your own files.', { okLabel: 'Keep it', cancelLabel: 'Take it out' });
    if (keep) setSetting(KEEP_COURSE, true); else removeOldCourse();
  }
  await flush();
  toast('Restored', 'The app starts again in a moment.');
  setTimeout(() => location.reload(), 900);
}

function Copies({ guard, busy }: { guard: (fn: () => Promise<void>) => void; busy: boolean }) {
  const [list, setList] = useState<Backup[] | null>(null);
  const load = useCallback(() => { void listBackups().then(setList); }, []);
  useEffect(load, [load]);
  return (
    <Section title="Automatic copies" hint={`One copy a day, and one before anything big changes. They stay ${isTauri() ? 'in the app’s own folder on this computer' : 'in this browser'}, so also save a backup somewhere else now and then.`}>
      {list && !list.length && <span className="small muted">None yet. The first one is made while you study.</span>}
      {!!list?.length && (
        <ul className="copy-list">
          {list.map((b) => (
            <li key={b.id}>
              <span className="grow"><strong>{day(b.at)}</strong> <span className="small muted">{REASONS[b.reason] ?? 'Copy'} · {sizeText(b.size)}</span></span>
              <button className="btn sm" disabled={busy} onClick={() => guard(async () => { await restore(await readBackup(b), `the copy of ${day(b.at)}`); load(); })}>Restore</button>
              <button className="btn sm ghost" disabled={busy} aria-label={`Delete the copy of ${day(b.at)}`} onClick={() => guard(async () => { if (await confirmDialog('Delete this copy?', day(b.at), { danger: true, okLabel: 'Delete' })) { await removeBackup(b); load(); } })}>Delete</button>
            </li>
          ))}
        </ul>
      )}
      <div><button className="btn sm" disabled={busy} onClick={() => guard(async () => { await makeBackup('manual'); load(); toast('Copy made'); })}>Make a copy now</button></div>
    </Section>
  );
}

export function DataTab() {
  const [busy, setBusy] = useState(false);
  const reset = useSettings((st) => st.reset);
  const own = useDbQuery(() => countQuestions({ origin: 'user' }), []);
  const total = useDbQuery(() => countQuestions(), []);
  const oldCourse = useDbQuery(() => hasOldCourse(), []);
  const stamp = localDate();
  const saveErr = getLastSaveError();
  const guard = (fn: () => Promise<void>) => { void (async () => { setBusy(true); try { await fn(); } catch (e) { toast('That did not work', (e as Error).message, 'error'); } finally { setBusy(false); } })(); };
  const saved = (where: string | boolean, text: string) => { if (where) toast(text, typeof where === 'string' ? where : 'It is in your downloads.'); };

  const saveQuestions = (ownOnly: boolean) => guard(async () => {
    const f = questionFile(ownOnly ? { origin: 'user' } : {});
    saved(await saveFile(f.text, `questions-${stamp}.json`, 'application/json'), `${plural(f.n, 'question')} saved`);
  });
  const importQuestions = () => guard(async () => {
    const bytes = await openFile(['json']);
    if (!bytes) return;
    const { questions, unusable } = readQuestionFile(new TextDecoder().decode(bytes));
    if (!questions.length) { toast('Nothing to add', 'None of the questions in this file are complete.', 'warning'); return; }
    const names = [...new Set(questions.map((q) => q.subject))];
    if (!(await confirmDialog('Add these questions?', <>{plural(questions.length, 'question')} for {names.slice(0, 4).join(', ')}{names.length > 4 ? ` and ${names.length - 4} more` : ''}.{unusable ? ` ${plural(unusable, 'question')} in the file cannot be used and ${unusable === 1 ? 'is' : 'are'} left out.` : ''}</>, { okLabel: 'Add' }))) return;
    const r = addQuestions(questions);
    toast(`${plural(r.added, 'question')} added`, [r.there ? `${plural(r.there, 'question')} ${r.there === 1 ? 'was' : 'were'} there already.` : '', r.newSubjects.length ? `New: ${r.newSubjects.join(', ')}.` : ''].filter(Boolean).join(' ') || undefined);
  });

  return (
    <>
      <Section title="Backup and restore" hint="A backup is one file with everything: subjects, lessons, questions, progress, notes, rewards and settings. Your original files and the Spotify sign-in are not in it.">
        <div className="row wrap">
          <button className="btn primary" disabled={busy} onClick={() => guard(async () => { await flush(); saved(await saveFile(exportBytes(), `rigbys-review-${stamp}.studyverse`), 'Backup saved'); })}>Save a backup…</button>
          <button className="btn" disabled={busy} onClick={() => guard(async () => { const bytes = await openFile(['studyverse', 'sqlite', 'db']); if (bytes) await restore(bytes, 'this backup'); })}>Restore a backup…</button>
        </div>
        {saveErr && <div className="feedback no small">The last change could not be saved: {saveErr}</div>}
      </Section>
      <Copies guard={guard} busy={busy} />
      <Section title="Questions as a file" hint="Give your questions to a friend, or bring theirs in. Subjects and topics that are missing are made for you.">
        <div className="row wrap">
          <button className="btn" disabled={busy || !total} onClick={() => saveQuestions(false)}>Save all questions ({(total ?? 0).toLocaleString()})…</button>
          {!!own && own !== total && <button className="btn" disabled={busy} onClick={() => saveQuestions(true)}>Save only your own ({own.toLocaleString()})…</button>}
          <button className="btn" disabled={busy} onClick={importQuestions}>Add questions from a file…</button>
        </div>
      </Section>
      <Section title="For other programs" hint="Everything as plain JSON, for a spreadsheet or a script. The app cannot read this one back; use a backup for that.">
        <div><button className="btn" disabled={busy} onClick={() => guard(async () => {
          const data: Record<string, unknown[]> = {};
          for (const t of EXPORT_TABLES) data[t] = all(`SELECT * FROM ${t}`);
          saved(await saveFile(JSON.stringify({ app: 'studyverse', kind: 'export', exported_at: new Date().toISOString(), data }, null, 1), `rigbys-review-${stamp}.json`, 'application/json'), 'Export saved');
        })}>Export as JSON…</button></div>
      </Section>
      {oldCourse && (
        <Section title="The old course" hint="This is the ready-made course from older versions. Your own files, notes, XP and progress stay when you take it out.">
          <div><button className="btn danger" disabled={busy} onClick={() => guard(async () => {
            if (!(await confirmDialog('Take the old course out?', 'Its lessons and questions are deleted. A copy of everything is made first.', { danger: true, okLabel: 'Take it out' }))) return;
            await makeBackup('cleanup');
            removeOldCourse();
            setSetting(KEEP_COURSE, false);
            toast('The old course is gone');
          })}>Take it out…</button></div>
        </Section>
      )}
      <Section title="Start fresh with the settings">
        <div><button className="btn danger" onClick={async () => {
          if (await confirmDialog('Reset the settings?', 'Theme, sounds, board and other choices go back to how they were at the start. Your study data, files, pins, desk, room and Spotify setup stay.', { danger: true, okLabel: 'Reset' })) { reset(); toast('Settings reset'); }
        }}>Reset all settings…</button></div>
      </Section>
    </>
  );
}
