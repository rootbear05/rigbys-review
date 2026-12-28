import { describe, it, expect } from 'vitest';
import { VARIANTS, RIVAL_ORDER } from '@/config/rigbyVariants';
import { VARIANT_ART } from '@/config/variantArt';
import { RIGBY_SKINS, COSMETICS } from '@/config/cosmetics';
import { placeParts, PX_ANCHORS } from '@/features/companion/variantGear';

const EVENTS = ['intro', 'correct', 'wrong', 'lead', 'behind', 'win', 'lose', 'out'] as const;

describe('Rigby variants', () => {
  it('every variant is a skin with lines for every game event and a greeting', () => {
    for (const [id, v] of Object.entries(VARIANTS)) {
      expect(RIGBY_SKINS[id], id).toBeTruthy();
      for (const ev of EVENTS) expect(v.lines[ev].length, `${id} ${ev}`).toBeGreaterThan(0);
      expect(v.greetings.length, id).toBeGreaterThan(0);
      expect(v.personality.length, id).toBeGreaterThan(10);
    }
  });
  it('every skin has a personality, and every rival is a variant', () => {
    for (const id of Object.keys(RIGBY_SKINS)) expect(VARIANTS[id], id).toBeTruthy();
    for (const id of RIVAL_ORDER) expect(VARIANTS[id], id).toBeTruthy();
  });
  it('the new variants are in the shop', () => {
    for (const id of ['chef', 'evil', 'girl', 'pirate', 'detective', 'rockstar', 'sleepy'])
      expect(COSMETICS.some((c) => c.category === 'rigby_skin' && c.equip?.value === id), id).toBe(true);
  });
  it('accessory art exists, rows are even, and gear lands near the sprite on every expression', () => {
    for (const sp of Object.values(VARIANT_ART)) expect(new Set(sp.rows.map((r) => r.length)).size).toBe(1);
    for (const v of Object.values(VARIANTS)) for (const p of v.parts ?? []) expect(VARIANT_ART[p.art], p.art).toBeTruthy();
    for (const v of Object.values(VARIANTS)) for (const k of Object.keys(PX_ANCHORS) as (keyof typeof PX_ANCHORS)[]) {
      for (const g of placeParts(v.parts, k)) {
        // within the stage sprite's padding (6 each side, 14 above)
        expect(g.x, `${v.name} ${g.art} ${k}`).toBeGreaterThanOrEqual(-6);
        expect(g.x + g.w, `${v.name} ${g.art} ${k}`).toBeLessThanOrEqual(46);
        expect(g.y, `${v.name} ${g.art} ${k}`).toBeGreaterThanOrEqual(-14);
      }
    }
  });
});
