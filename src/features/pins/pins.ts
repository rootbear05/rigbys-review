// Pin helpers: where you are (each page keeps its own pins), which frames you can use, and placing.
import { useSettings, type Pin } from '@/stores/settingsStore';
import { useShell } from '@/stores/shellStore';
import { FRAMES } from '@/config/deskArt';
import { ownedItems } from '@/services/rewards';
import { play } from '@/services/sound';

export const MAX_PINS = 200; // room for words spelled in pixel letters

/** the page on screen: an open app ('app:study') or a board section ('board:today') */
export function usePinLocation(): string {
  return useShell((s) => (s.focus ? `app:${s.focus.appId}` : `board:${s.page}`));
}
export function currentLocation(): string {
  const s = useShell.getState();
  return s.focus ? `app:${s.focus.appId}` : `board:${s.page}`;
}

export function availableFrames(): string[] {
  let owned = new Set<string>();
  try { owned = ownedItems(); } catch { /* db not ready */ }
  return FRAMES.filter((f) => f.free || owned.has(`frame_${f.id}`)).map((f) => f.id);
}

export function placePin(p: Omit<Pin, 'uid' | 'x' | 'y' | 'rot' | 'scale'> & Partial<Pick<Pin, 'x' | 'y' | 'rot' | 'scale'>>): Pin | null {
  const s = useSettings.getState();
  if (s.settings.pins.length >= MAX_PINS) return null;
  const pin: Pin = {
    uid: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    x: 0.3 + Math.random() * 0.4, y: 0.3 + Math.random() * 0.35,
    rot: Math.round((Math.random() - 0.5) * 12), scale: 1,
    ...p,
  };
  s.update({ pins: [...s.settings.pins, pin] });
  play('sticker');
  return pin;
}

export const locationLabel = (where: string) =>
  where === 'desk' ? 'the desk board' : where.startsWith('board:') ? `the ${where.slice(6)} page` : `the ${where.slice(4)} page`;
