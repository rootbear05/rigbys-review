// The widget board has one page per section. Apps open one at a time: essential study apps as a full
// page with Rigby beside them, everything else in a focus panel on top of the board.
import { create } from 'zustand';
import { appById } from '@/app/registry';
import { play } from '@/services/sound';
import { MINIGAMES } from '@/config/minigames';
import { getSettings } from './settingsStore';
import { unsavedSeconds } from './timerStore';
import { studySecondsOn } from '@/database/repos/progress';
import { localDate } from '@/utils';
import { emit } from '@/services/events';
import type { SectionId } from '@/features/board/boardConfig';

export interface FocusedApp { appId: string; props?: Record<string, unknown>; title?: string; key: number }

interface ShellState {
  mobile: boolean;
  setMobile: (m: boolean) => void;
  /** the app open in the focus panel, if any */
  focus: FocusedApp | null;
  /** recently opened apps, newest first (for the quick switcher) */
  recent: string[];
  closeApp: () => void;
  /** the board page (section) on screen */
  page: SectionId;
  setPage: (p: SectionId) => void;
}

export const useShell = create<ShellState>((set) => ({
  mobile: false,
  setMobile: (m) => set({ mobile: m }),
  focus: null,
  recent: [],
  closeApp: () => { play('close'); set({ focus: null }); },
  page: 'today',
  setPage: (page) => set({ page }),
}));

/** Minutes of study still needed today before a minigame unlocks (0 = unlocked). */
export function minigameMinutesLeft(gameId: string): number {
  const s = getSettings();
  if (!s.minigames.requireStudy) return 0;
  const def = MINIGAMES.find((g) => g.id === gameId);
  if (!def) return 0;
  const need = s.minigames.unlockMinutes[gameId] ?? def.defaultUnlockMinutes;
  let have = 0;
  try {
    have = (studySecondsOn(localDate()) + unsavedSeconds()) / 60;
  } catch { /* not ready */ }
  return Math.max(0, Math.ceil(need - have));
}

export function openApp(appId: string, props?: Record<string, unknown>, title?: string): boolean {
  const app = appById(appId);
  if (!app) return false;
  const game = MINIGAMES.find((g) => g.appId === appId);
  if (game) {
    const left = minigameMinutesLeft(game.id);
    if (left > 0) {
      play('error');
      emit('toast', { title: `${game.name} is locked`, body: `Study ${left} more minute${left === 1 ? '' : 's'} today to unlock it. Settings › Study & games can change this.`, kind: 'warning' });
      return false;
    }
  }
  play('open');
  const { recent } = useShell.getState();
  useShell.setState({
    focus: { appId, props, title, key: Date.now() },
    recent: [appId, ...recent.filter((r) => r !== appId)].slice(0, 6),
  });
  return true;
}
