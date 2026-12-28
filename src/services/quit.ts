// Closing the desktop app from inside: "Quit to desktop" in Settings, or Escape on the board and the start screen.
// It always asks first, and everything is saved before the window closes. In a browser or on a phone there is nothing to quit.
import { confirmDialog } from '@/components/ui';
import { flush, getLastSaveError } from '@/database/db';
import { closing, unfinished } from '@/features/importer/importStore';
import { useQuiz } from '@/features/practice/quizState';
import { useCompanion } from '@/stores/companionStore';
import { useShell } from '@/stores/shellStore';
import { useTimer } from '@/stores/timerStore';
import { isTauri } from './platform';

export const canQuit = () => isTauri();

/** What the student should know before the app closes. */
export function quitMessage(now: { quiz: boolean; files: { lost: number; goesOn: string[] } }): string {
  const { lost: gone, goesOn } = now.files;
  const lost = [
    gone ? `Your files are still being turned into reviewers. ${gone === 1 ? 'One is' : `${gone} are`} not ready yet and ${gone === 1 ? 'has' : 'have'} to be added again.` : '',
    goesOn.length ? `${goesOn.length === 1 ? `“${goesOn[0]}” is` : `${goesOn.length} files are`} still being read. That goes on the next time you open the app.` : '',
    now.quiz ? 'You have an unfinished quiz. The answers you gave are saved, but you can’t go on with it later.' : '',
  ].filter(Boolean);
  return [...lost, lost.length ? 'Everything else is saved.' : 'Your progress is saved.'].join(' ');
}

let asking = false;
export async function askToQuit(): Promise<void> {
  if (!canQuit() || asking) return;
  asking = true;
  try {
    const message = quitMessage({ quiz: !!useQuiz.getState().run, files: unfinished() });
    if (!(await confirmDialog('Quit to desktop?', message, { okLabel: 'Quit', cancelLabel: 'Stay', danger: true, careful: true }))) return;
    if (useTimer.getState().running) useTimer.getState().stop();
    await flush();
    if (getLastSaveError() && !(await confirmDialog('Your changes could not be saved', 'If you quit now, your latest changes are lost. You can stay, make some room on this computer and try again.', { okLabel: 'Quit without saving', cancelLabel: 'Stay', danger: true, careful: true }))) return;
    closing();
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().destroy();
  } finally { asking = false; }
}

/** Something that Escape closes or leaves first. */
const BUSY = '.modal-backdrop, [data-dialog], .hud-pin-pop, .pin.sel, .board.editing';
const TYPING = 'input, textarea, select, [contenteditable="true"], .math-input';

/** Escape with nothing open asks to quit. Looks before anything else reacts, so the Escape that closes a page never asks. */
export function initQuitKey() {
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.repeat || e.isComposing || !canQuit()) return;
    if (useShell.getState().focus || useCompanion.getState().guideOpen || document.querySelector(BUSY)) return;
    if (e.target instanceof Element && e.target.closest(TYPING)) return;
    // after this key press is over, or the new window would take it as its own Escape
    setTimeout(() => { void askToQuit(); }, 0);
  };
  window.addEventListener('keydown', key, true);
  return () => window.removeEventListener('keydown', key, true);
}
