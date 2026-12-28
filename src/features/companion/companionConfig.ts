// Maps the companion's expressions onto the sprites you provided, plus a motion style.
// To add more sprites: drop them in materials/character_assets/sprites, run
// scripts/build/prepare-assets.ps1, and point an expression at the new file here.
import type { Expression } from '@/types';

export type SpriteKey = 'neutral' | 'approve' | 'confused' | 'disappointed' | 'evil';
export type Motion = 'idle' | 'bounce' | 'tilt' | 'jump' | 'droop' | 'hop' | 'nod' | 'shake';

export const SPRITE_FILES: Record<SpriteKey, string> = {
  neutral: 'assets/companion/neutral.png',
  approve: 'assets/companion/approve.png',
  confused: 'assets/companion/confused.png',
  disappointed: 'assets/companion/disappointed.png',
  evil: 'assets/companion/evil.png',
};

/** Per-sprite framing so the cat's head stays the same size and position between expressions. */
export const SPRITE_FRAMING: Record<SpriteKey, { height: number; x: number }> = {
  neutral: { height: 1.0, x: 0 },
  approve: { height: 1.04, x: -2 },
  confused: { height: 1.08, x: 4 },
  disappointed: { height: 1.02, x: 0 },
  evil: { height: 1.02, x: 0 },
};

export const EXPRESSION_MAP: Record<Expression, { sprite: SpriteKey; motion: Motion; label: string }> = {
  neutral: { sprite: 'neutral', motion: 'idle', label: 'Neutral' },
  happy: { sprite: 'approve', motion: 'idle', label: 'Happy' },
  excited: { sprite: 'approve', motion: 'bounce', label: 'Excited' },
  thinking: { sprite: 'confused', motion: 'tilt', label: 'Thinking' },
  confused: { sprite: 'confused', motion: 'idle', label: 'Confused' },
  surprised: { sprite: 'confused', motion: 'jump', label: 'Surprised' },
  disappointed: { sprite: 'disappointed', motion: 'droop', label: 'Disappointed' },
  encouraging: { sprite: 'approve', motion: 'nod', label: 'Encouraging' },
  celebrating: { sprite: 'approve', motion: 'hop', label: 'Celebrating' },
  studying: { sprite: 'neutral', motion: 'nod', label: 'Studying' },
  evil: { sprite: 'evil', motion: 'shake', label: 'Evil laugh' },
};

/** Approximate length of the evil-laugh clip, used to time the sprite. */
export const EVIL_LAUGH_MS = 2300;
/** Rigby's dialogue closes by itself after this long with no interaction (counted once a line has finished typing). */
export const DIALOGUE_IDLE_MS = 15000;
