// Where a variant's accessories go on each of Rigby's expressions. Everything is measured on the 40-pixel-wide
// pixel Rigby (the expression photo shrunk to 40 pixels across), so the gear can be stamped pixel-for-pixel on
// the game-show sprites, and the same positions are converted to percentages for the photo companion.
import type { SpriteKey } from './companionConfig';
import type { PartPlace, VariantPart } from '@/config/rigbyVariants';
import { VARIANT_ART } from '@/config/variantArt';

/** Landmarks of each pixel sprite, in pixels: grid height (h), head centre (hx), top of the head (top), head
 *  width (hw), centre between the eyes (ex, ey), eye spacing (es), neck line (ny) and where a held tool goes (px). */
export const PX_ANCHORS: Record<SpriteKey, { h: number; hx: number; top: number; hw: number; ex: number; ey: number; es: number; ny: number; px: number }> = {
  neutral: { h: 51, hx: 17, top: 1, hw: 26, ex: 16.5, ey: 7.5, es: 13.5, ny: 23, px: 34 },
  approve: { h: 46, hx: 17.5, top: 0, hw: 28, ex: 16.5, ey: 7, es: 15, ny: 23, px: 34 },
  confused: { h: 57, hx: 16, top: 2, hw: 30, ex: 16.5, ey: 8.5, es: 16.5, ny: 30, px: 34 },
  disappointed: { h: 59, hx: 19, top: 1, hw: 26, ex: 19, ey: 8, es: 12, ny: 25, px: 34 },
  evil: { h: 43, hx: 17.5, top: 3, hw: 24, ex: 18, ey: 9, es: 11, ny: 22, px: 30 },
};

export interface PlacedPart { art: string; x: number; y: number; w: number; h: number; flip?: boolean }

/** anchor point on the sprite and the matching point on the art (fractions of its width and height) */
function anchor(place: PartPlace, a: (typeof PX_ANCHORS)[SpriteKey]): { x: number; y: number; ox: number; oy: number } {
  switch (place) {
    case 'hat': return { x: a.hx, y: a.top + 3, ox: 0.5, oy: 1 };
    case 'clip': return { x: a.hx + a.hw * 0.3, y: a.top + 5, ox: 0.5, oy: 1 };
    case 'brows': return { x: a.ex, y: a.ey - 2, ox: 0.5, oy: 0.5 };
    case 'eyes': return { x: a.ex, y: a.ey, ox: 0.5, oy: 0.5 };
    // the eyepatch art is drawn with the patch at its left end
    case 'patch': return { x: a.ex - a.es / 2, y: a.ey, ox: 0.15, oy: 0.6 };
    case 'lashL': return { x: a.ex - a.es / 2 - 3, y: a.ey - 2, ox: 0.5, oy: 0.5 };
    case 'lashR': return { x: a.ex + a.es / 2 + 3, y: a.ey - 2, ox: 0.5, oy: 0.5 };
    case 'cheekL': return { x: a.ex - a.es * 0.62, y: a.ey + a.es * 0.5, ox: 0.5, oy: 0.5 };
    case 'cheekR': return { x: a.ex + a.es * 0.62, y: a.ey + a.es * 0.5, ox: 0.5, oy: 0.5 };
    case 'neck': return { x: a.hx, y: a.ny, ox: 0.5, oy: 0 };
    case 'prop': return { x: a.px, y: a.h - 1, ox: 0.5, oy: 1 };
  }
}

/** collars rise up the sides of the face, so their anchor is lower down the art */
const NECK_RISE: Record<string, number> = { villaincollar: 6 };

/** top-left corner of each accessory, in whole pixels of the 40-pixel grid (may be negative: above or left of the sprite) */
export function placeParts(parts: VariantPart[] | undefined, sprite: SpriteKey): PlacedPart[] {
  if (!parts?.length) return [];
  const a = PX_ANCHORS[sprite];
  const out: PlacedPart[] = [];
  for (const p of parts) {
    const art = VARIANT_ART[p.art];
    if (!art) continue;
    const w = Math.max(...art.rows.map((r) => r.length)), h = art.rows.length;
    const an = anchor(p.place, a);
    const rise = p.place === 'neck' ? NECK_RISE[p.art] ?? 0 : 0;
    const ox = p.flip ? 1 - an.ox : an.ox;
    out.push({
      art: p.art, w, h, flip: p.flip,
      x: Math.round(an.x - w * ox + (p.dx ?? 0)),
      y: Math.round(an.y - h * an.oy - rise + (p.dy ?? 0)),
    });
  }
  return out;
}

/** which of your own gear slots a variant's accessories replace */
export function slotsUsed(parts: VariantPart[] | undefined): Set<'hat' | 'face' | 'neck' | 'prop'> {
  const s = new Set<'hat' | 'face' | 'neck' | 'prop'>();
  for (const p of parts ?? []) {
    s.add(p.place === 'hat' || p.place === 'clip' ? 'hat' : p.place === 'neck' ? 'neck' : p.place === 'prop' ? 'prop' : 'face');
  }
  return s;
}

/** whether the variant wears something on top of its head (so Rigby is drawn a little smaller to fit it) */
export const hasHeadwear = (parts: VariantPart[] | undefined) => !!parts?.some((p) => p.place === 'hat' || p.place === 'clip');
