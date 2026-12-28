// Fullscreen for the desktop window (Tauri) and the browser (Fullscreen API). F11 toggles it.
import { isTauri } from './platform';
import { useSettings } from '@/stores/settingsStore';

async function tauriWindow() {
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  return getCurrentWindow();
}

export async function isFullscreen(): Promise<boolean> {
  if (isTauri()) return (await tauriWindow()).isFullscreen();
  return !!document.fullscreenElement;
}

export async function setFullscreen(on: boolean): Promise<boolean> {
  try {
    if (isTauri()) await (await tauriWindow()).setFullscreen(on);
    else if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen();
    else if (!on && document.fullscreenElement) await document.exitFullscreen();
  } catch (e) {
    console.warn('Fullscreen not available', e);
  }
  const now = await isFullscreen();
  if (useSettings.getState().settings.screen.fullscreen !== now) useSettings.getState().update({ screen: { fullscreen: now } });
  return now;
}

export async function toggleFullscreen() { return setFullscreen(!(await isFullscreen())); }

/** F11 shortcut, keeping the saved setting in step, and restoring fullscreen on desktop start. */
export function initScreen() {
  const key = (e: KeyboardEvent) => { if (e.key === 'F11') { e.preventDefault(); void toggleFullscreen(); } };
  const sync = () => {
    const on = !!document.fullscreenElement;
    if (!isTauri() && useSettings.getState().settings.screen.fullscreen !== on) useSettings.getState().update({ screen: { fullscreen: on } });
  };
  window.addEventListener('keydown', key);
  document.addEventListener('fullscreenchange', sync);
  // browsers only allow fullscreen after a click, so the saved choice is restored on desktop only
  if (isTauri() && useSettings.getState().settings.screen.fullscreen) void setFullscreen(true);
  return () => { window.removeEventListener('keydown', key); document.removeEventListener('fullscreenchange', sync); };
}
