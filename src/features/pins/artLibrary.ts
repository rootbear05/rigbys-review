// Every piece of art you can pin up:
//  - your own pictures in materials/arts (picked up automatically when the app is built),
//  - pictures you import in the app (shrunk to 512 px and kept in the local database),
//  - Pixel Rigby portraits, painted pixel scenes and hand-drawn pixel pieces that ship with the app.
// Nothing is uploaded anywhere.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { getSetting, setSetting } from '@/database/repos/settings';
import { SCENE_IDS, sceneName, sceneSrc, PIN_SPRITES, pinSpriteSrc } from '@/config/pinArt';
import { pixelSpriteSrc } from '@/features/competitive/PixelRigby';
import type { SpriteKey } from '@/features/companion/companionConfig';

export interface ArtEntry { id: string; name: string; src: string | null; pixel: boolean; group: 'yours' | 'imported' | 'rigby' | 'scenes' | 'pixel' }

// ---------- materials/arts
const FOLDER = import.meta.glob('@user-arts/*.{png,jpg,jpeg,webp,gif,PNG,JPG,JPEG,WEBP,GIF}', { eager: true, import: 'default', query: '?url' }) as Record<string, string>;
const folderArt: ArtEntry[] = Object.entries(FOLDER).sort(([a], [b]) => a.localeCompare(b)).map(([path, url], i) => ({
  id: `user:${path.split('/').pop()}`, name: `Your art ${i + 1}`, src: url, pixel: false, group: 'yours',
}));

// ---------- imported in the app
interface Imported { id: string; name: string; src: string }
let imported: Imported[] | null = null;
const listeners = new Set<() => void>();
function loadImported(): Imported[] {
  if (imported) return imported;
  try { imported = getSetting<Imported[]>('customArt', []); } catch { imported = []; }
  return imported;
}
function saveImported(next: Imported[]) { imported = next; setSetting('customArt', next); listeners.forEach((l) => l()); }
export function useImported(): Imported[] {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, loadImported, () => []);
}

/** Shrink a picture to at most 512 px and keep it locally. */
export async function importArt(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 512 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext('2d')!;
    // small pictures (pixel art) stay crisp
    g.imageSmoothingEnabled = k < 1 && Math.max(img.width, img.height) > 160;
    g.drawImage(img, 0, 0, c.width, c.height);
    const src = c.toDataURL(file.type === 'image/png' || file.type === 'image/gif' ? 'image/png' : 'image/webp', 0.86);
    const id = `custom:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    saveImported([...loadImported(), { id, name: file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Imported art', src }]);
    return id;
  } finally { URL.revokeObjectURL(url); }
}
/** Shrink a picture to a few dozen pixels and cut it down to a small palette, so it matches the
 *  pixel style. Done on the device. */
function pixelate(img: HTMLImageElement, wide = 64): string {
  const k = wide / img.width;
  const c = document.createElement('canvas'); c.width = wide; c.height = Math.max(8, Math.round(img.height * k));
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height);
  const q = (v: number) => Math.min(255, Math.round(v / 36) * 36 + 12); // ~8 levels per channel
  for (let i = 0; i < d.data.length; i += 4) { d.data[i] = q(d.data[i]); d.data[i + 1] = q(d.data[i + 1]); d.data[i + 2] = q(d.data[i + 2]); d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0);
  return c.toDataURL('image/png');
}

/** Keep a picture from the internet (fetched only when you ask), optionally turned into pixel art. */
export async function importArtFromUrl(url: string, name: string, opts: { pixel?: boolean } = {}): Promise<string> {
  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const blobUrl = URL.createObjectURL(await res.blob());
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = blobUrl; });
    let src: string;
    if (opts.pixel) src = pixelate(img);
    else {
      const k = Math.min(1, 512 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      src = c.toDataURL('image/webp', 0.86);
    }
    const id = `custom:${opts.pixel ? 'px-' : ''}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    saveImported([...loadImported(), { id, name: name.slice(0, 120), src }]);
    return id;
  } finally { URL.revokeObjectURL(blobUrl); }
}
export function removeImported(id: string) { saveImported(loadImported().filter((a) => a.id !== id)); }

// ---------- built-in
const RIGBY_POSES: [SpriteKey, string][] = [['neutral', 'Pixel Rigby'], ['approve', 'Rigby approves'], ['confused', 'Confused Rigby'], ['disappointed', 'Rigby, unimpressed'], ['evil', 'Evil Rigby']];
const rigbySrc = new Map<string, string>();

/** The image for an art id ('' while it is still being drawn). */
export function artSrcSync(id: string): string | null {
  const [kind, rest] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
  switch (kind) {
    case 'user': return folderArt.find((a) => a.id === id)?.src ?? null;
    case 'custom': return loadImported().find((a) => a.id === id)?.src ?? null;
    case 'scene': return sceneSrc(rest);
    case 'pix': return pinSpriteSrc(rest)?.src ?? null;
    case 'rigby': return rigbySrc.get(rest) ?? null;
    default: return null;
  }
}
export const isPixelArt = (id: string) => /^(scene:|pix:|rigby:|custom:px-)/.test(id);

/** Image source for one art id; Pixel Rigby is drawn asynchronously the first time. */
export function useArtSrc(id: string): string | null {
  useImported();
  const [, bump] = useState(0);
  useEffect(() => {
    if (!id.startsWith('rigby:') || rigbySrc.has(id.slice(6))) return;
    let alive = true;
    pixelSpriteSrc(id.slice(6) as SpriteKey).then((s) => { rigbySrc.set(id.slice(6), s); if (alive) bump((n) => n + 1); }).catch(() => undefined);
    return () => { alive = false; };
  }, [id]);
  return artSrcSync(id);
}

export function useArtList(): ArtEntry[] {
  const imp = useImported();
  return [
    ...folderArt,
    ...imp.map((a): ArtEntry => ({ id: a.id, name: a.name, src: a.src, pixel: a.id.startsWith('custom:px-'), group: 'imported' })),
    ...RIGBY_POSES.map(([k, name]): ArtEntry => ({ id: `rigby:${k}`, name, src: null, pixel: true, group: 'rigby' })),
    ...SCENE_IDS.map((k): ArtEntry => ({ id: `scene:${k}`, name: sceneName(k), src: null, pixel: true, group: 'scenes' })),
    ...Object.entries(PIN_SPRITES).map(([k, v]): ArtEntry => ({ id: `pix:${k}`, name: v.name, src: null, pixel: true, group: 'pixel' })),
  ];
}
export const FOLDER_ART_COUNT = folderArt.length;
