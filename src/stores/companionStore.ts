import { create } from 'zustand';
import type { DialogueLine, Expression } from '@/types';
import type { CompanionEvent } from '@/services/events';
import { pickLine, EVIL_LINES } from '@/features/companion/dialogue';
import { EVIL_LAUGH_MS } from '@/features/companion/companionConfig';
import { play } from '@/services/sound';
import { getSettings } from './settingsStore';
import { logCompanion, getProfile } from '@/database/repos/misc';

/**
 * Where a line belongs: 'board' (the main board), 'app:<id>' (an open page such as a lesson), or
 * 'global' (achievements, level-ups, breaks) which follows you everywhere. Lines for a place you left
 * are dropped, so Rigby never keeps teaching a lesson you already closed.
 */
export type LineScope = string;
interface QueuedLine extends DialogueLine { id: number; evil?: boolean; context?: string; scope: LineScope; shownAt?: number }

/** events that are about you, not about the page you are on */
const GLOBAL_EVENTS = new Set(['achievement', 'levelup', 'break', 'greeting', 'import_done', 'import_part']);

/** lines that are only small talk: they give way to anything about what the student is doing */
const SMALL_TALK = new Set(['greeting', 'chatter', 'tip', 'section-hello', 'preview']);
const isNews = (l: QueuedLine) => l.scope === 'global' && !SMALL_TALK.has(l.context ?? '');
/** Has this line been up long enough to make room for one about something else? */
function givesWay(l: QueuedLine, to: string): boolean {
  const c = l.context ?? '', up = Date.now() - (l.shownAt ?? 0);
  if (l.evil || c === to || SMALL_TALK.has(to)) return false;
  return SMALL_TALK.has(c) ? up > 2500 : GLOBAL_EVENTS.has(c) && up > 8000;
}

interface CompanionState {
  /** desktop dock bubble is open */
  open: boolean;
  queue: QueuedLine[];
  current: QueuedLine | null;
  expression: Expression;
  talking: boolean;
  /** number of active "stages" (study scene, practice box) that display the companion */
  stages: number;
  /** where you are right now: 'board' or 'app:<id>' */
  location: LineScope;
  setLocation: (loc: LineScope) => void;
  say: (lines: DialogueLine | DialogueLine[], context?: string, scope?: LineScope) => void;
  react: (event: CompanionEvent, ctx?: Record<string, string | number>) => void;
  next: () => void;
  dismiss: () => void;
  /** drop the showing and queued lines from these contexts (e.g. the old lesson's narration) */
  forget: (contexts: string[]) => void;
  evilLaugh: (text?: string) => void;
  setTalking: (v: boolean) => void;
  setExpression: (e: Expression) => void;
  registerStage: () => () => void;
  /** the Ask Rigby guide panel */
  guideOpen: boolean;
  guideQuery: string;
  openGuide: (query?: string) => void;
  closeGuide: () => void;
}

let idSeq = 1;
let evilTimer: ReturnType<typeof setTimeout> | null = null;

function baseContext(): Record<string, string | number> {
  let name = 'friend';
  try { name = getProfile().name; } catch { /* db not ready */ }
  return { name, companion: getSettings().companion.name };
}

export const useCompanion = create<CompanionState>((set, get) => ({
  open: false,
  queue: [],
  current: null,
  expression: 'neutral',
  talking: false,
  stages: 0,
  location: 'board',
  guideOpen: false,
  guideQuery: '',
  openGuide: (query = '') => set({ guideOpen: true, guideQuery: query }),
  closeGuide: () => set({ guideOpen: false }),

  setLocation: (loc) => {
    if (loc === get().location) return;
    const keep = (l: QueuedLine) => l.scope === 'global' || l.scope === loc;
    const { current, queue } = get();
    const rest = queue.filter(keep);
    if (current && !keep(current)) {
      if (evilTimer) { clearTimeout(evilTimer); evilTimer = null; }
      const [first, ...more] = rest;
      set({ location: loc, current: first ? { ...first, shownAt: Date.now() } : null, queue: more, talking: false, expression: first?.expression ?? 'neutral' });
    } else set({ location: loc, queue: rest });
  },

  say: (lines, context = '', scope) => {
    const arr = (Array.isArray(lines) ? lines : [lines]).filter((l) => l.text.trim());
    if (!arr.length) return;
    const where = scope ?? (GLOBAL_EVENTS.has(context) ? 'global' : get().location);
    const queued: QueuedLine[] = arr.map((l) => ({ ...l, id: idSeq++, context, scope: where }));
    const { current } = get();
    const old = !!current && givesWay(current, context);
    const queue = old ? get().queue.filter((l) => !SMALL_TALK.has(l.context ?? '')) : get().queue;
    if (!current || old) {
      const [first, ...rest] = queued;
      set({ current: { ...first, shownAt: Date.now() }, queue: [...queue, ...rest], expression: first.expression, open: true });
      try { logCompanion(first.expression, first.text, context); } catch { /* ignore */ }
    } else {
      // keep the queue short so reactions stay relevant
      set({ queue: [...queue, ...queued].slice(-4), open: true });
    }
  },

  react: (event, ctx = {}) => {
    const s = getSettings();
    const line = pickLine(event, { ...baseContext(), ...ctx });
    const laughChance = event === 'incorrect' ? 0.15 : event === 'reveal' ? 0.12 : event === 'struggling' ? 0.1 : 0;
    if (s.dialogue.evilLaughs && laughChance && Math.random() < laughChance) {
      get().evilLaugh();
      return;
    }
    // reactions replace whatever reaction is showing, instead of piling up
    const cur = get().current;
    if (cur && !cur.evil && ['correct', 'incorrect', 'hint'].includes(event)) {
      // an achievement or a new level is not lost: it stays for a moment, or comes right after
      const fresh = isNews(cur) && Date.now() - (cur.shownAt ?? 0) < 4000;
      set({ current: fresh ? cur : null, queue: get().queue.filter(isNews) });
    }
    get().say(line, event);
  },

  next: () => {
    const { queue } = get();
    if (evilTimer) { clearTimeout(evilTimer); evilTimer = null; }
    if (!queue.length) {
      set({ current: null, expression: get().expression === 'evil' ? 'neutral' : get().expression, talking: false });
      return;
    }
    const [first, ...rest] = queue;
    set({ current: { ...first, shownAt: Date.now() }, queue: rest, expression: first.expression });
    try { logCompanion(first.expression, first.text, first.context ?? ''); } catch { /* ignore */ }
  },

  forget: (contexts) => {
    const drop = (l: QueuedLine) => contexts.includes(l.context ?? '');
    const { current, queue } = get();
    const rest = queue.filter((l) => !drop(l));
    if (current && drop(current)) {
      const [first, ...more] = rest;
      set({ current: first ? { ...first, shownAt: Date.now() } : null, queue: more, talking: false, expression: first?.expression ?? 'neutral' });
    } else set({ queue: rest });
  },

  dismiss: () => {
    if (evilTimer) { clearTimeout(evilTimer); evilTimer = null; }
    set({ open: false, current: null, queue: [], talking: false, expression: 'neutral' });
  },

  evilLaugh: (text) => {
    const line: QueuedLine = {
      id: idSeq++, expression: 'evil', evil: true, scope: get().location, shownAt: Date.now(),
      text: text ?? EVIL_LINES[Math.floor(Math.random() * EVIL_LINES.length)],
    };
    play('evil');
    set({ current: line, expression: 'evil', open: true, queue: get().queue.slice(0, 2) });
    try { logCompanion('evil', line.text, 'evil-laugh'); } catch { /* ignore */ }
    if (evilTimer) clearTimeout(evilTimer);
    // After the laugh, settle back to a calmer face (the line stays until advanced).
    evilTimer = setTimeout(() => {
      evilTimer = null;
      if (get().current?.id === line.id) set({ expression: 'happy' });
    }, EVIL_LAUGH_MS + 600);
  },

  setTalking: (v) => { if (get().talking !== v) set({ talking: v }); },
  setExpression: (e) => set({ expression: e }),
  registerStage: () => {
    set({ stages: get().stages + 1 });
    return () => set({ stages: Math.max(0, get().stages - 1) });
  },
}));
