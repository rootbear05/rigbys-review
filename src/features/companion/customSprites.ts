// Optional runtime override of companion sprites (Settings → Companion → Import sprites).
// Images are stored as data URLs in the settings table so they survive restarts and backups.
import { useSyncExternalStore } from 'react';
import { getSetting, setSetting } from '@/database/repos/settings';
import type { SpriteKey } from './companionConfig';

type Overrides = Partial<Record<SpriteKey, string>>;
let cache: Overrides | null = null;
const listeners = new Set<() => void>();

function load(): Overrides {
  if (cache) return cache;
  try { cache = getSetting<Overrides>('customSprites', {}); } catch { cache = {}; }
  return cache;
}

export function setCustomSprite(key: SpriteKey, dataUrl: string | null) {
  const next = { ...load() };
  if (dataUrl) next[key] = dataUrl; else delete next[key];
  cache = next;
  setSetting('customSprites', next);
  listeners.forEach((l) => l());
}

export function clearCustomSprites() {
  cache = {};
  setSetting('customSprites', {});
  listeners.forEach((l) => l());
}

export function useCustomSprites(): Overrides {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => load(),
    () => ({}),
  );
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}
