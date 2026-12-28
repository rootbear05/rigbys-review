// The widget board layout: sections in order, and the widgets that live in each.
// To add a widget: write a component in widgets.tsx and list it here.
import type { SpriteName } from '@/components/PixelArt';

export type SectionId = 'today' | 'learn' | 'tools' | 'play' | 'you';
/** s = 1×1, m = 2×1 (wide), t = 1×2 (tall), l = 2×2 */
export type WidgetSize = 's' | 'm' | 't' | 'l';

export interface SectionDef { id: SectionId; label: string; blurb: string; sprite: SpriteName; icon: string }
export interface WidgetDef { id: string; section: SectionId; size: WidgetSize; title: string; icon: string; app?: string }

export const SECTIONS: SectionDef[] = [
  { id: 'today', label: 'Today', blurb: 'your day at a glance', sprite: 'latte', icon: 'timer' },
  { id: 'learn', label: 'Learn', blurb: 'lessons, practice & your files', sprite: 'books', icon: 'study' },
  { id: 'tools', label: 'Tools', blurb: 'calculators, solvers & notes', sprite: 'plant', icon: 'calculator' },
  { id: 'play', label: 'Play', blurb: 'games, quizzes & rewards', sprite: 'mushroom', icon: 'minigames' },
  { id: 'you', label: 'You', blurb: 'progress, companion & settings', sprite: 'heart', icon: 'heart' },
];

export const WIDGETS: WidgetDef[] = [
  // today
  { id: 'scene', section: 'today', size: 'l', title: 'Window', icon: 'sparkle' },
  { id: 'desk', section: 'today', size: 'l', title: 'Desk', icon: 'notes', app: 'desk' },
  { id: 'plan', section: 'today', size: 'm', title: 'Today’s plan', icon: 'cards' },
  { id: 'focus', section: 'today', size: 'm', title: 'Focus timer', icon: 'timer', app: 'timer' },
  { id: 'next', section: 'today', size: 'm', title: 'Up next', icon: 'study', app: 'study' },
  { id: 'music', section: 'today', size: 'm', title: 'Now playing', icon: 'music', app: 'music' },
  { id: 'album', section: 'today', size: 't', title: 'Album', icon: 'music', app: 'music' },
  { id: 'calendar', section: 'today', size: 'm', title: 'Calendar', icon: 'calendar' },
  // learn
  { id: 'study', section: 'learn', size: 'm', title: 'Study', icon: 'study', app: 'study' },
  { id: 'subjects', section: 'learn', size: 't', title: 'Subjects', icon: 'subjects', app: 'subjects' },
  { id: 'practice', section: 'learn', size: 's', title: 'Practice', icon: 'practice', app: 'practice' },
  { id: 'library', section: 'learn', size: 's', title: 'My files', icon: 'library', app: 'library' },
  { id: 'solvers', section: 'learn', size: 'm', title: 'Solvers', icon: 'solvers', app: 'solvers' },
  { id: 'pinboard', section: 'learn', size: 'm', title: 'Progress board', icon: 'board', app: 'pinboard' },
  // tools
  { id: 'calc', section: 'tools', size: 'm', title: 'Quick calc', icon: 'calculator', app: 'calculator' },
  { id: 'notes', section: 'tools', size: 't', title: 'Notes', icon: 'notes', app: 'notes' },
  { id: 'shelf', section: 'tools', size: 's', title: 'Shelf', icon: 'sparkle' },
  { id: 'shortcuts', section: 'tools', size: 'm', title: 'Apps', icon: 'folder' },
  // play
  { id: 'games', section: 'play', size: 'l', title: 'Minigames', icon: 'minigames', app: 'minigames' },
  { id: 'arena', section: 'play', size: 's', title: 'Quiz Arena', icon: 'competitive', app: 'competitive' },
  { id: 'rewards', section: 'play', size: 'm', title: 'Rewards', icon: 'rewards', app: 'rewards' },
  { id: 'room', section: 'play', size: 'l', title: 'Cozy room', icon: 'room', app: 'store' },
  // you
  { id: 'progress', section: 'you', size: 'm', title: 'This week', icon: 'progress', app: 'progress' },
  { id: 'companion', section: 'you', size: 's', title: 'Companion', icon: 'cat', app: 'companion' },
  { id: 'art', section: 'you', size: 't', title: 'Art frame', icon: 'star' },
  { id: 'settings', section: 'you', size: 's', title: 'Settings', icon: 'settings', app: 'settings' },
];

/** A page a widget can live on: a board section, or the side rail of a study page ("app:study"). */
export type PageId = SectionId | `app:${string}`;

/** Apps essential for studying: they open as full pages with Rigby beside them, not in a small window. */
export const STUDY_PAGE_APPS = ['study', 'practice', 'solvers', 'pinboard', 'library', 'subjects', 'progress'] as const;
export const STUDY_PAGE_LABEL: Record<string, string> = {
  study: 'Study', practice: 'Practice', solvers: 'Solvers', pinboard: 'Progress board', library: 'My files', subjects: 'Subjects', progress: 'Progress',
};
/** Where a widget can be moved to, for the Arrange menu. */
export const PAGE_OPTIONS: { id: PageId; label: string; group: string }[] = [
  ...SECTIONS.map((s) => ({ id: s.id as PageId, label: s.label, group: 'Board pages' })),
  ...STUDY_PAGE_APPS.map((a) => ({ id: `app:${a}` as PageId, label: `Beside ${STUDY_PAGE_LABEL[a]}`, group: 'Study pages (side rail)' })),
];
export const isStudyPage = (appId: string) => (STUDY_PAGE_APPS as readonly string[]).includes(appId);

/** Games open on their own full page (no side rail) so they have room. */
export const GAME_PAGE_APPS = ['competitive', 'memory', 'chess', 'rubiks', 'minigames'] as const;
export const GAME_PAGE_LABEL: Record<string, string> = { competitive: 'Quiz Arena', memory: 'Flashcard Memory', chess: 'Chess', rubiks: 'Rubik’s Cube', minigames: 'All games' };
export const isGamePage = (appId: string) => (GAME_PAGE_APPS as readonly string[]).includes(appId);

export function widgetPage(w: WidgetDef, place: Record<string, string> = {}): PageId {
  const p = place[w.id];
  if (!p) return w.section;
  if (SECTIONS.some((s) => s.id === p)) return p as SectionId;
  if (p.startsWith('app:') && isStudyPage(p.slice(4))) return p as PageId;
  return w.section;
}

/** Every widget visible again, at home and in the first order. Settings are merged, so each saved list is emptied by name. */
export const freshBoard = (b: { order: Record<string, string[]>; place: Record<string, string> }) => ({
  hidden: [] as string[],
  order: Object.fromEntries(Object.keys(b.order).map((k) => [k, [] as string[]])),
  place: Object.fromEntries(Object.keys(b.place).map((k) => [k, ''])),
});

/** Widgets on a page in the user's saved order (new widgets appended). */
export function orderedWidgets(page: PageId, order: Record<string, string[]>, place: Record<string, string> = {}): WidgetDef[] {
  const list = WIDGETS.filter((w) => widgetPage(w, place) === page);
  const saved = order[page] ?? [];
  return [...list].sort((a, b) => {
    const ia = saved.indexOf(a.id), ib = saved.indexOf(b.id);
    return (ia < 0 ? 999 + WIDGETS.indexOf(a) : ia) - (ib < 0 ? 999 + WIDGETS.indexOf(b) : ib);
  });
}
