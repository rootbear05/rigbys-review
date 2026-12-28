// Everything between opening the app and the start button: the student's data is opened, brought up to date and
// kept safe. Anything that changes a lot (an update, the old course going away) happens after a safety copy.
import { initDatabase, scalar } from '@/database/db';
import { defaultStorage } from '@/database/storage';
import { getProfile, addNotification } from '@/database/repos/misc';
import { getSetting, setSetting } from '@/database/repos/settings';
import { recomputeAllMastery } from '@/database/repos/progress';
import { hasOldCourse, removeOldCourse } from '@/database/oldCourse';
import { useSettings } from '@/stores/settingsStore';
import { dailyBackup, makeBackup } from '@/services/backups';

/** set when the student wants to keep the old course after restoring an old backup */
export const KEEP_COURSE = 'course.keep';
const PICTURES_ON = 'references.ocrOffline';

export interface StartNote { oldCourse: boolean }

export async function openData(wasmUrl: string): Promise<StartNote> {
  let safe = false;
  await initDatabase({
    storage: defaultStorage(), wasmUrl,
    // the file exactly as the previous version left it
    beforeUpgrade: async (bytes) => { try { await makeBackup('update', bytes); safe = true; } catch (e) { console.warn('no copy before the update', e); } },
  });
  getProfile();
  const note: StartNote = { oldCourse: false };
  try { note.oldCourse = await dropOldCourse(safe); } catch (e) { console.warn('the old course could not be removed', e); }
  // keep every topic's mastery in step with the current formula (cheap: one pass over past answers)
  try { recomputeAllMastery(); } catch (e) { console.warn('mastery refresh failed', e); }
  useSettings.getState().load();
  // text in pictures is now read on this device, without a download: on once for everyone, then it is the student's choice
  if (!getSetting(PICTURES_ON, false)) {
    if (!useSettings.getState().settings.references.ocr) useSettings.getState().update({ references: { ocr: true } });
    setSetting(PICTURES_ON, true);
  }
  return note;
}

/** Takes the old ready-made course out, but never without a copy to go back to. */
export async function dropOldCourse(haveCopy: boolean): Promise<boolean> {
  if (!hasOldCourse() || getSetting(KEEP_COURSE, false)) return false;
  if (!haveCopy) await makeBackup('cleanup');
  const was = removeOldCourse();
  addNotification('Your reviewers now come from your own files', `The ready-made course (${was.lessons} lessons, ${was.questions} questions) was taken out. Your XP, coins, achievements, notes and study time are all still here. Add any file to make a reviewer from it.`, 'info');
  return true;
}

/** once the board is up and nothing is in a hurry */
export function lateChores() {
  setTimeout(() => { void dailyBackup(); }, 20_000);
}

export const hasReviewers = (): boolean => (scalar<number>('SELECT EXISTS(SELECT 1 FROM topics)') ?? 0) === 1;
