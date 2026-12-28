// Tiny typed event bus used to connect systems without import cycles
// (rewards -> toasts, practice -> companion reactions, etc.).
import type { Expression } from '@/types';

export interface AppEvents {
  toast: { title: string; body?: string; kind?: 'info' | 'reward' | 'achievement' | 'warning' | 'error' };
  companion: { event: CompanionEvent; text?: string; expression?: Expression; context?: Record<string, string | number> };
  levelup: { level: number };
  'open-app': { appId: string; props?: Record<string, unknown> };
  'study-activity': { kind: string };
  'study-session': { state: 'start' | 'stop' | 'break' | 'resume'; kind: string };
}

export type CompanionEvent =
  | 'greeting' | 'lesson_start' | 'lesson_end' | 'correct' | 'incorrect' | 'struggling' | 'answer_streak' | 'streak'
  | 'hint' | 'reveal' | 'practice_start' | 'practice_end_good' | 'practice_end_ok' | 'practice_end_low'
  | 'achievement' | 'levelup' | 'weak_topic' | 'import_done' | 'import_part' | 'break' | 'idle' | 'custom';

type Handler<T> = (payload: T) => void;
const handlers: { [K in keyof AppEvents]?: Set<Handler<AppEvents[K]>> } = {};

export function on<K extends keyof AppEvents>(event: K, h: Handler<AppEvents[K]>) {
  (handlers[event] ??= new Set() as any).add(h);
  return () => { handlers[event]?.delete(h as any); };
}

export function emit<K extends keyof AppEvents>(event: K, payload: AppEvents[K]) {
  handlers[event]?.forEach((h) => {
    try { (h as Handler<AppEvents[K]>)(payload); } catch (e) { console.error(`event ${event} handler failed`, e); }
  });
}
