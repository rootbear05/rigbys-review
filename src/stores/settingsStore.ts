import { create } from 'zustand';
import { getSetting, setSetting } from '@/database/repos/settings';
import type { CustomTheme } from '@/config/themes';
import { MINIGAMES } from '@/config/minigames';
import { DEFAULT_ROOM, type PlacedItem } from '@/config/room';

/** Something pinned up: a sticker, or a piece of art in a frame. It stays on the page it was put on. */
export interface Pin {
  uid: string;
  kind: 'sticker' | 'art' | 'letter';
  /** letters only: colour id from LETTER_COLORS */
  color?: string;
  /** a character for letters, sticker art id, or art id ('user:file.jpg', 'custom:abc', 'pix:catloaf', 'rigby:neutral') */
  id: string;
  /** art only: how it is displayed (polaroid, crt, handheld...) */
  frame?: string;
  caption?: string;
  /** 'board:today', 'app:study', or 'desk' (the corkboard) */
  where: string;
  /** position of the centre as fractions of the page (or corkboard) */
  x: number; y: number;
  /** degrees */
  rot: number;
  scale: number;
}

export interface AppSettings {
  theme: string;
  wallpaper: string;               // 'meadow' | 'sky' | 'plain' | 'checker' | 'dots' | 'stripes' | 'hills' | 'stars' | 'custom'
  customWallpaper: string | null;  // data URL
  iconStyle: 'plain' | 'round' | 'sticker';   // icon tiles on widgets and the dock
  cursor: 'default' | 'leaf' | 'pencil' | 'paw' | 'heart' | 'star' | 'wand';
  windowStyle: 'classic' | 'lace' | 'glossy' | 'pixel' | 'washi' | 'stitch' | 'gold';  // widget frame style
  /** ambient screen effect drawn over the board (pointer-events none) */
  effect: 'none' | 'sakura' | 'snow' | 'fireflies' | 'leaves' | 'rain' | 'sparkles' | 'confetti';
  /** the HUD level bar */
  xpBar: 'default' | 'hearts' | 'candy' | 'rainbow' | 'gold';
  /** HUD title badge ('' = none) */
  title: string;
  /** @deprecated: the old screen stickers (moved into pins on load) */
  stickers: { id: string; x: number; y: number }[];
  /** stickers and framed art pinned to pages and to the desk's corkboard */
  pins: Pin[];
  /** the desk widget: wall and pin-up board styles, and what stands on the desk (x = fraction of the desk width) */
  desk: { wall: string; board: string; items: { id: string; x: number; flip?: boolean }[]; lamp: boolean };
  /** Rigby's look: skin ('classic' = the photos) and gear in each slot ('' = none) */
  rigby: { skin: string; hat: string; face: string; neck: string; prop: string };
  uiScale: number;                 // 0.8 .. 1.5
  fontSize: number;                // px, 12 .. 22
  dialogue: {
    speed: number;                 // characters per second
    instant: boolean;
    autoAdvance: boolean;
    autoAdvanceDelay: number;      // seconds after a line finishes
    animations: boolean;
    showCompanion: boolean;
    voice: boolean;                // Animalese talking sound
    voicePitch: number;            // 0.6 .. 1.6
    evilLaughs: boolean;           // occasional evil laugh
    idleChatter: boolean;          // fun facts and jokes on the main board
    sectionTips: boolean;          // guided intros, hellos and tips in each page
    lessonHighlights: boolean;     // key terms and key lines marked in lessons
  };
  pet: { enabled: boolean; speed: number; size: number; clickThrough: boolean };
  music: { autoPlayOnStudy: boolean; studyPlaylistUri: string; studyPlaylistName: string; pauseOnBreak: boolean };
  audio: { music: number; sfx: number; muted: boolean; soundPack: 'soft' | 'chime' | 'chip' };
  a11y: {
    highContrast: boolean;
    reducedMotion: boolean;
    colorblind: 'none' | 'deuteranopia' | 'protanopia' | 'tritanopia';
    touchMode: boolean;
    focusRings: boolean;
  };
  companion: {
    name: string;
    outfit: 'default' | 'cardigan' | 'hoodie' | 'labcoat';
    accessory: 'none' | 'glasses' | 'bow' | 'leaf';
    useCustomSprites: boolean;
    sheetFrames: number;
    /** the companion (and on big screens the widgets) beside the study pages */
    rail: boolean;
  };
  minigames: { requireStudy: boolean; unlockMinutes: Record<string, number> };
  study: { idleTimeoutSec: number; dailyGoalMinutes: number; pomodoroWork: number; pomodoroBreak: number };
  /** the watched folder, and whether text in pictures is read */
  references: { folder: string | null; autoScan: boolean; ocr: boolean };
  spotify: { clientId: string; redirectUri: string };
  phone: { wallpaper: string; skin: 'matcha' | 'cream' | 'pink' | 'midnight' };
  playerSkin: 'default' | 'cassette' | 'lcd';
  /** the floating music player that follows you onto every page; x/y are fractions of the screen (-1 = default spot) */
  floatPlayer: { show: boolean; x: number; y: number; size: 'small' | 'medium' | 'large'; expanded: boolean; opacity: number; hideWhenIdle: boolean };
  decor: Record<string, boolean>;
  customThemes: CustomTheme[];
  /** widget board: hidden widgets, custom order per section, and the image in the art frame */
  board: { hidden: string[]; order: Record<string, string[]>; art: string | null; compact: boolean; /** widget id -> page it was moved to ('' = its home section) */ place: Record<string, string> };
  /** the cozy room widget and the floor strip along the bottom of the screen */
  room: { items: PlacedItem[]; welcomeGift: boolean };
  screen: { fullscreen: boolean };
  controller: { enabled: boolean; vibration: boolean };
  onboarded: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'matcha_y2k',
  wallpaper: 'meadow',
  customWallpaper: null,
  iconStyle: 'plain',
  cursor: 'default',
  windowStyle: 'classic',
  effect: 'none',
  xpBar: 'default',
  title: '',
  stickers: [],
  pins: [],
  desk: { wall: 'cream', board: 'cork', items: [{ id: 'desk_lamp', x: 0.12 }, { id: 'desk_mug', x: 0.8 }, { id: 'desk_plant', x: 0.92 }], lamp: true },
  rigby: { skin: 'classic', hat: '', face: '', neck: '', prop: '' },
  uiScale: 1,
  fontSize: 14,
  dialogue: {
    speed: 40, instant: false, autoAdvance: false, autoAdvanceDelay: 2.5, animations: true, showCompanion: true,
    voice: true, voicePitch: 1.25, evilLaughs: true, idleChatter: true, sectionTips: true, lessonHighlights: true,
  },
  pet: { enabled: true, speed: 1, size: 1, clickThrough: false },
  music: { autoPlayOnStudy: true, studyPlaylistUri: '', studyPlaylistName: '', pauseOnBreak: false },
  audio: { music: 0.6, sfx: 0.5, muted: false, soundPack: 'soft' },
  a11y: { highContrast: false, reducedMotion: false, colorblind: 'none', touchMode: false, focusRings: true },
  companion: { name: 'Rigby', outfit: 'default', accessory: 'none', useCustomSprites: false, sheetFrames: 4, rail: true },
  minigames: {
    requireStudy: true,
    unlockMinutes: Object.fromEntries(MINIGAMES.map((g) => [g.id, g.defaultUnlockMinutes])),
  },
  study: { idleTimeoutSec: 120, dailyGoalMinutes: 60, pomodoroWork: 25, pomodoroBreak: 5 },
  references: { folder: null, autoScan: true, ocr: true },
  spotify: {
    clientId: (import.meta.env?.VITE_SPOTIFY_CLIENT_ID as string) ?? '',
    redirectUri: (import.meta.env?.VITE_SPOTIFY_REDIRECT_URI as string) ?? '',
  },
  phone: { wallpaper: 'matcha', skin: 'matcha' },
  playerSkin: 'default',
  floatPlayer: { show: true, x: -1, y: -1, size: 'medium', expanded: false, opacity: 1, hideWhenIdle: false },
  decor: {},
  customThemes: [],
  board: { hidden: [], order: {}, art: null, compact: false, place: {} },
  room: { items: DEFAULT_ROOM, welcomeGift: false },
  screen: { fullscreen: false },
  controller: { enabled: true, vibration: true },
  onboarded: false,
};

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? (T[K] extends any[] ? T[K] : DeepPartial<T[K]>) : T[K] };

function merge<T>(base: T, patch: DeepPartial<T>): T {
  const out: any = Array.isArray(base) ? [...(base as any)] : { ...base };
  for (const [k, v] of Object.entries(patch ?? {})) {
    const cur = (base as any)[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && cur && typeof cur === 'object' && !Array.isArray(cur)) {
      out[k] = merge(cur, v as any);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

interface SettingsState {
  settings: AppSettings;
  loaded: boolean;
  load: () => void;
  update: (patch: DeepPartial<AppSettings>) => void;
  reset: () => void;
}

export const useSettings = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  loaded: false,
  load: () => {
    const stored = getSetting<DeepPartial<AppSettings>>('app', {});
    const settings = merge(DEFAULT_SETTINGS, stored);
    // a blank saved Spotify Client ID falls back to the build-time default from .env
    if (!settings.spotify.clientId.trim()) settings.spotify = { ...settings.spotify, clientId: DEFAULT_SETTINGS.spotify.clientId };
    // the old companion outfit/accessory became Rigby gear slots
    if (stored.companion && !stored.rigby) {
      const acc = settings.companion.accessory, out = settings.companion.outfit;
      settings.rigby = {
        ...settings.rigby,
        hat: acc === 'bow' ? 'bow' : acc === 'leaf' ? 'leaf' : '',
        face: acc === 'glasses' ? 'glasses' : out === 'labcoat' ? 'goggles' : '',
        neck: out === 'cardigan' ? 'scarf' : out === 'hoodie' ? 'bandana' : '',
      };
    }
    // old screen stickers become pins on the Today page
    if (settings.stickers.length && !(stored as any).pins) {
      settings.pins = settings.stickers.map((st, i) => ({ uid: `m${i}${Date.now().toString(36)}`, kind: 'sticker' as const, id: st.id, where: 'board:today', x: st.x, y: st.y, rot: 0, scale: 1 }));
      settings.stickers = [];
    }
    // the companion was renamed from Mochi to Rigby
    if (settings.companion.name === 'Mochi') settings.companion = { ...settings.companion, name: 'Rigby' };
    // the Nap spot widget became the Room widget
    settings.board = {
      ...settings.board,
      hidden: settings.board.hidden.map((h) => (h === 'nap' ? 'room' : h)),
      order: Object.fromEntries(Object.entries(settings.board.order).map(([k, ids]) => [k, ids.map((i) => (i === 'nap' ? 'room' : i))])),
    };
    set({ settings, loaded: true });
  },
  update: (patch) => {
    const next = merge(get().settings, patch);
    set({ settings: next });
    setSetting('app', next);
  },
  reset: () => {
    const { references, spotify, room, pins, desk, customThemes } = get().settings;
    const keep = { onboarded: true, references, spotify, room, pins, desk, customThemes };
    const next = merge(DEFAULT_SETTINGS, keep);
    set({ settings: next });
    setSetting('app', next);
  },
}));

export const getSettings = () => useSettings.getState().settings;
