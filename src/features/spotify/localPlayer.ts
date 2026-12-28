// Offline player for your own audio files (works without Spotify), plus local .lrc lyrics.
// Desktop: reads <app data>/materials/music. Browser/mobile: files you pick (kept for this session).
// Lyrics are only ever read from files you provide; nothing is downloaded.
import { create } from 'zustand';
import { desktop, isTauri, pickFilesWeb } from '@/services/platform';
import { getSettings, useSettings } from '@/stores/settingsStore';
import { extractCover } from './coverArt';

export const AUDIO_EXT = ['mp3', 'ogg', 'wav', 'm4a', 'flac', 'aac'];
export interface LocalTrack { id: string; name: string; artist: string; title: string; path?: string; file?: File }
export interface LyricLine { t: number | null; text: string }

interface LocalState {
  tracks: LocalTrack[];
  lyricFiles: Map<string, { path?: string; file?: File }>;  // key: normalized "artist - title"
  index: number;
  playing: boolean;
  position: number;
  duration: number;
  shuffle: boolean;
  repeat: boolean;
  folder: string | null;
  error: string | null;
  /** album cover embedded in the playing file (object URL), if it has one */
  art: string | null;
  set: (p: Partial<LocalState>) => void;
}
export const useLocal = create<LocalState>((set) => ({
  tracks: [], lyricFiles: new Map(), index: -1, playing: false, position: 0, duration: 0, shuffle: false, repeat: true, folder: null, error: null, art: null,
  set: (p) => set(p),
}));
const ls = () => useLocal.getState();

export const lyricKey = (s: string) => s.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, ' ').trim();

function splitName(file: string): { artist: string; title: string } {
  const base = file.replace(/\.[^.]+$/, '');
  const i = base.indexOf(' - ');
  return i > 0 ? { artist: base.slice(0, i).trim(), title: base.slice(i + 3).trim() } : { artist: '', title: base };
}

// ---------- audio element ----------
let audio: HTMLAudioElement | null = null;
let objectUrl: string | null = null;
function el(): HTMLAudioElement {
  if (audio) return audio;
  audio = new Audio();
  audio.preload = 'auto';
  applyVolume();
  audio.addEventListener('timeupdate', () => ls().set({ position: audio!.currentTime }));
  audio.addEventListener('loadedmetadata', () => ls().set({ duration: audio!.duration || 0 }));
  audio.addEventListener('play', () => ls().set({ playing: true }));
  audio.addEventListener('pause', () => ls().set({ playing: false }));
  audio.addEventListener('ended', () => { void step(1, true); });
  audio.addEventListener('error', () => ls().set({ error: 'This file could not be played.', playing: false }));
  return audio;
}
function applyVolume() {
  if (!audio) return;
  const a = getSettings().audio;
  audio.volume = a.muted ? 0 : a.music;
}
useSettings.subscribe(() => applyVolume());

const MIME: Record<string, string> = { mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', flac: 'audio/flac', aac: 'audio/aac' };

export async function playIndex(i: number) {
  const t = ls().tracks[i];
  if (!t) return;
  if (ls().art) URL.revokeObjectURL(ls().art!);
  ls().set({ index: i, error: null, position: 0, duration: 0, art: null });
  const a = el();
  if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
  try {
    let blob: Blob;
    let bytes: Uint8Array;
    if (t.file) { blob = t.file; bytes = new Uint8Array(await t.file.arrayBuffer()); }
    else {
      bytes = await desktop.readFile(t.path!);
      const ext = t.path!.split('.').pop()!.toLowerCase();
      blob = new Blob([bytes as BlobPart], { type: MIME[ext] ?? 'audio/mpeg' });
    }
    const cover = extractCover(bytes);
    if (cover && ls().index === i) ls().set({ art: URL.createObjectURL(new Blob([cover.data as BlobPart], { type: cover.mime })) });
    objectUrl = URL.createObjectURL(blob);
    a.src = objectUrl;
    await a.play();
  } catch (e) {
    ls().set({ error: (e as Error).message || 'Could not play this file.', playing: false });
  }
}
export function toggleLocal() {
  const a = el();
  if (ls().index < 0) { if (ls().tracks.length) void playIndex(0); return; }
  if (a.paused) void a.play(); else a.pause();
}
export function pauseLocal() { audio?.pause(); }
export function seekLocal(sec: number) { if (audio) audio.currentTime = sec; }
/** songs played before the current one, so Previous goes back to what you actually heard (also with shuffle) */
const history: number[] = [];
export async function step(dir: 1 | -1, auto = false) {
  const { tracks, index, shuffle, repeat } = ls();
  if (!tracks.length) return;
  if (dir === -1) {
    while (history.length) {
      const back = history.pop()!;
      if (back < tracks.length && back !== index) { await playIndex(back); return; }
    }
    if (shuffle) { await playIndex(index > 0 ? index - 1 : tracks.length - 1); return; }
  } else if (index >= 0) { history.push(index); if (history.length > 50) history.shift(); }
  let n = shuffle && tracks.length > 1 ? (index + 1 + Math.floor(Math.random() * (tracks.length - 1))) % tracks.length : index + dir;
  if (n >= tracks.length) { if (!repeat && auto) { ls().set({ playing: false }); return; } n = 0; }
  if (n < 0) n = tracks.length - 1;
  await playIndex(n);
}

// ---------- loading files ----------
export async function musicFolder(): Promise<string | null> {
  if (!isTauri()) return null;
  return `${await desktop.appDataDir()}\\materials\\music`;
}

export async function scanLocalFolder(): Promise<number> {
  const folder = await musicFolder();
  if (!folder) return 0;
  try {
    const files = await desktop.scanDir(folder);
    const tracks: LocalTrack[] = [];
    const lyricFiles = new Map<string, { path?: string }>();
    for (const f of files) {
      const ext = f.ext.toLowerCase().replace('.', '');
      if (AUDIO_EXT.includes(ext)) tracks.push({ id: f.path, name: f.name, path: f.path, ...splitName(f.name) });
      else if (ext === 'lrc' || ext === 'txt') lyricFiles.set(lyricKey(f.name), { path: f.path });
    }
    tracks.sort((a, b) => a.name.localeCompare(b.name));
    ls().set({ tracks, lyricFiles, folder, error: null, index: -1 });
    return tracks.length;
  } catch (e) {
    ls().set({ error: `Could not read ${folder}: ${(e as Error).message}`, folder });
    return 0;
  }
}

export async function pickLocalFiles(): Promise<number> {
  const files = await pickFilesWeb([...AUDIO_EXT.map((e) => `.${e}`), '.lrc', '.txt'].join(','), true);
  if (!files.length) return 0;
  const tracks = [...ls().tracks];
  const lyricFiles = new Map(ls().lyricFiles);
  let added = 0;
  for (const f of files) {
    const ext = f.name.split('.').pop()!.toLowerCase();
    if (AUDIO_EXT.includes(ext)) {
      const id = `web:${f.name}:${f.size}`;
      if (!tracks.some((t) => t.id === id)) { tracks.push({ id, name: f.name, file: f, ...splitName(f.name) }); added++; }
    } else lyricFiles.set(lyricKey(f.name), { file: f });
  }
  ls().set({ tracks, lyricFiles });
  return added;
}

export function removeTrack(id: string) {
  const { tracks, index } = ls();
  const i = tracks.findIndex((t) => t.id === id);
  if (i < 0) return;
  if (i === index) { audio?.pause(); ls().set({ index: -1 }); }
  else if (i < index) ls().set({ index: index - 1 });
  ls().set({ tracks: tracks.filter((t) => t.id !== id) });
}

// ---------- lyrics ----------
export function parseLrc(text: string): LyricLine[] {
  const out: LyricLine[] = [];
  let timed = false;
  for (const raw of text.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    const line = raw.replace(/\[[^\]]*\]/g, '').trim();
    if (stamps.length) {
      timed = true;
      for (const s of stamps) out.push({ t: +s[1] * 60 + +s[2] + (s[3] ? +s[3] / 10 ** s[3].length : 0), text: line });
    } else if (line && !/^\[[a-z]+:/i.test(raw)) out.push({ t: null, text: line });
  }
  return timed ? out.filter((l) => l.t !== null).sort((a, b) => a.t! - b.t!) : out;
}

/** Finds a lyrics file you provided for "artist - title" (or just the title). */
export async function findLyrics(artist: string, title: string): Promise<LyricLine[] | null> {
  const files = ls().lyricFiles;
  const firstArtist = artist.split(',')[0].trim();
  const keys = [lyricKey(`${firstArtist} - ${title}`), lyricKey(`${artist} - ${title}`), lyricKey(title)];
  for (const k of keys) {
    const f = files.get(k);
    if (!f) continue;
    try {
      const text = f.file ? await f.file.text() : new TextDecoder().decode(await desktop.readFile(f.path!));
      return parseLrc(text);
    } catch { return null; }
  }
  return null;
}

/** Index of the active timed lyric line for a playback position (seconds). */
export function activeLine(lines: LyricLine[], sec: number): number {
  let k = -1;
  for (let i = 0; i < lines.length; i++) { if (lines[i].t !== null && lines[i].t! <= sec + 0.15) k = i; else if (lines[i].t !== null) break; }
  return k;
}
