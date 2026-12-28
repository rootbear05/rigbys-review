// The companion sprite with smooth cross-fades between expressions.
// Two image layers overlap during a change: the old face fades/settles out while the new one
// fades/rises in, so switching from "neutral" to "confused" never pops.
import { useEffect, useRef, useState } from 'react';
import type { Expression } from '@/types';
import { EXPRESSION_MAP, SPRITE_FILES, SPRITE_FRAMING, type SpriteKey } from './companionConfig';
import { useSettings } from '@/stores/settingsStore';
import { useCustomSprites } from './customSprites';
import { RIGBY_SKINS } from '@/config/cosmetics';
import { artFor, pixelArt } from '@/config/cosmeticArt';
import { VARIANTS, type VariantPart } from '@/config/rigbyVariants';
import { VARIANT_ART } from '@/config/variantArt';
import { PX_ANCHORS, placeParts, slotsUsed, hasHeadwear } from './variantGear';
import { pixelSpriteSrc } from '@/features/competitive/PixelRigby';

/** Where Rigby's eyes, head and neck are in each sprite, as fractions of the sprite box (x of width, y of height).
 *  ex/ey: centre between the eyes, es: eye span (of width), top: top of the head, ny: neck line. */
const ANCHORS: Record<SpriteKey, { ex: number; ey: number; es: number; top: number; ny: number }> = {
  neutral: { ex: 0.43, ey: 0.14, es: 0.31, top: 0, ny: 0.47 },
  approve: { ex: 0.43, ey: 0.13, es: 0.38, top: 0, ny: 0.5 },
  confused: { ex: 0.45, ey: 0.115, es: 0.37, top: 0, ny: 0.54 },
  disappointed: { ex: 0.48, ey: 0.125, es: 0.26, top: 0, ny: 0.44 },
  evil: { ex: 0.48, ey: 0.23, es: 0.27, top: 0.09, ny: 0.55 },
};
/** with a hat on, Rigby is drawn a little smaller so the hat fits inside the same box */
const HAT_SCALE = 0.84;

function usePixelSources(on: boolean) {
  const [srcs, setSrcs] = useState<Partial<Record<SpriteKey, string>>>({});
  useEffect(() => {
    if (!on) return;
    let alive = true;
    (Object.keys(SPRITE_FILES) as SpriteKey[]).forEach((k) => {
      pixelSpriteSrc(k).then((s) => { if (alive) setSrcs((cur) => (cur[k] ? cur : { ...cur, [k]: s })); }).catch(() => { /* keep the photo */ });
    });
    return () => { alive = false; };
  }, [on]);
  return srcs;
}

/** Rigby's equipped hat, face accessory, neckwear and held tool, drawn over the sprite.
 *  Positions are worked out on a 100 × 110 box and applied as percentages, so the gear stays on Rigby
 *  whatever size a page (or a CSS rule for phones, tablets or game pages) draws him at. */
function RigbyGear({ sprite, k, skip }: { sprite: SpriteKey; k: number; skip: Set<string> }) {
  const all = useSettings((s) => s.settings.rigby);
  const gear = { hat: skip.has('hat') ? '' : all.hat, face: skip.has('face') ? '' : all.face, neck: skip.has('neck') ? '' : all.neck, prop: skip.has('prop') ? '' : all.prop };
  const W = 100, H = 110;
  const a = ANCHORS[sprite];
  const ex = W / 2 + (a.ex * W - W / 2) * k;
  const ey = H - (H - a.ey * H) * k;
  const es = a.es * W * k;
  const ny = H - (H - a.ny * H) * k;
  const parts: { key: string; kind: 'hat' | 'face' | 'neck' | 'prop'; id: string; w: number; cx: number; y: number; from: 'bottom' | 'center' | 'top' }[] = [];
  if (gear.hat) {
    const clip = gear.hat === 'bow' || gear.hat === 'leaf';
    const wide = gear.hat === 'headphones' ? 1.9 : clip ? 0.8 : 1.5;
    // the brim sits on top of the head; the halo floats above it; headphones reach down beside the eyes
    const bottom = gear.hat === 'halo' ? ey - es * 0.95 : gear.hat === 'headphones' ? ey + es * 0.05 : ey - es * 0.2;
    const cx = clip ? ex + es * 0.6 : ex;
    parts.push({ key: 'hat', kind: 'hat', id: gear.hat, w: es * wide, cx, y: clip ? bottom - es * 0.05 : bottom, from: 'bottom' });
  }
  if (gear.face) {
    const blush = gear.face === 'blush';
    parts.push({ key: 'face', kind: 'face', id: gear.face, w: es * (blush ? 1.7 : 1.55), cx: ex, y: ey + (blush ? es * 0.42 : es * 0.06), from: 'center' });
  }
  if (gear.neck) {
    const small = gear.neck === 'bowtie' || gear.neck === 'medal';
    parts.push({ key: 'neck', kind: 'neck', id: gear.neck, w: es * (small ? 1.0 : 1.7), cx: ex, y: ny - es * 0.05, from: 'top' });
  }
  if (gear.prop) {
    // tools are sized by height (about a third of Rigby), never wider than a quarter of the box
    const art = artFor('prop', gear.prop);
    const w = art ? Math.min(W * 0.24, (H * 0.3 * art.w) / art.h) : W * 0.2;
    parts.push({ key: 'prop', kind: 'prop', id: gear.prop, w, cx: W * 0.8, y: H * 0.97, from: 'bottom' });
  }
  if (!parts.length) return null;
  return (
    <div className="rigby-gear" aria-hidden>
      {parts.map((p) => {
        const art = artFor(p.kind, p.id);
        if (!art) return null;
        const h = (p.w * art.h) / art.w;
        const top = p.from === 'bottom' ? p.y - h : p.from === 'center' ? p.y - h / 2 : p.y;
        const pct = (v: number, of: number) => `${(v / of) * 100}%`;
        return <img key={p.key} src={art.src} alt="" draggable={false} className={`gear gear-${p.kind}`}
          style={{ left: pct(p.cx - p.w / 2, W), top: pct(top, H), width: pct(p.w, W), height: pct(h, H) }} />;
      })}
    </div>
  );
}

const variantSrc = new Map<string, string>();
function variantArtSrc(id: string, flip?: boolean): string | null {
  const key = `${id}${flip ? ':flip' : ''}`;
  let src = variantSrc.get(key);
  if (!src) {
    const art = VARIANT_ART[id];
    if (!art) return null;
    src = pixelArt({ ...art, rows: flip ? art.rows.map((r) => [...r].reverse().join('')) : art.rows }).src;
    variantSrc.set(key, src);
  }
  return src;
}

/** where a pixel of the 40-pixel grid lands in the 100 × 110 box, for a sprite drawn at scale k */
function gridToBox(sprite: SpriteKey, k: number) {
  const a = PX_ANCHORS[sprite], f = SPRITE_FRAMING[sprite];
  const imgH = f.height * 110 * k, u = imgH / a.h; // box units per grid pixel
  return { u, left: 50 + (f.x * k) / 3 - 20 * u, top: 110 - imgH };
}

/** A variant's signature accessories on the photo companion, at the same pixel positions as on the pixel sprites. */
function VariantGear({ sprite, k, parts }: { sprite: SpriteKey; k: number; parts?: VariantPart[] }) {
  const placed = placeParts(parts, sprite);
  if (!placed.length) return null;
  const { u, left, top } = gridToBox(sprite, k);
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  return (
    <div className="rigby-gear variant-gear" aria-hidden>
      {placed.map((p, i) => {
        const src = variantArtSrc(p.art, p.flip);
        return src && <img key={`${p.art}${i}`} src={src} alt="" draggable={false} className="gear vgear"
          style={{ left: pct(left + p.x * u, 100), top: pct(top + p.y * u, 110), width: pct(p.w * u, 100), height: pct(p.h * u, 110) }} />;
      })}
    </div>
  );
}

const fitCache = new Map<string, number>();
/** the scale Rigby is drawn at so a variant's gear stays inside the box on every expression */
function variantScale(skin: string, parts?: VariantPart[]): number {
  let k = fitCache.get(skin);
  if (k !== undefined) return k;
  k = hasHeadwear(parts) ? HAT_SCALE : 1;
  for (const sprite of Object.keys(PX_ANCHORS) as SpriteKey[]) {
    for (const p of placeParts(parts, sprite)) {
      const a = PX_ANCHORS[sprite], f = SPRITE_FRAMING[sprite], g = (f.height * 110) / a.h;
      // top edge: 110 − f.height·110·k + y·g·k ≥ 1
      const up = f.height * 110 - p.y * g;
      if (up > 0) k = Math.min(k, 109 / up);
      // left and right edges: 50 + k·(f.x/3 + g·(x − 20)) inside 1..99
      for (const x of [p.x, p.x + p.w]) {
        const d = Math.abs(f.x / 3 + g * (x - 20));
        if (d > 0) k = Math.min(k, 49 / d);
      }
    }
  }
  fitCache.set(skin, k);
  return k;
}

interface Layer { id: number; sprite: SpriteKey; leaving: boolean }

let layerSeq = 1;

// Warm the browser cache so the first switch to each face is instant.
if (typeof window !== 'undefined') {
  for (const src of Object.values(SPRITE_FILES)) { const img = new Image(); img.src = src; }
}

export function CompanionSprite({ expression, talking, size = 300, className = '', plain = false, skinId }: {
  expression: Expression; talking?: boolean; size?: number; className?: string;
  /** draw the plain Rigby, without your skin and gear */
  plain?: boolean;
  /** draw this skin with only its own accessories (shop previews and the computer rivals) */
  skinId?: string;
}) {
  const map = EXPRESSION_MAP[expression] ?? EXPRESSION_MAP.neutral;
  const [layers, setLayers] = useState<Layer[]>([{ id: layerSeq++, sprite: map.sprite, leaving: false }]);
  const animations = useSettings((s) => s.settings.dialogue.animations);
  const reduced = useSettings((s) => s.settings.a11y.reducedMotion);
  const custom = useCustomSprites();
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const gear = useSettings((s) => s.settings.rigby);
  const skinKey = plain ? 'classic' : skinId ?? gear.skin;
  const skin = RIGBY_SKINS[skinKey] ?? RIGBY_SKINS.classic;
  const parts = VARIANTS[skinKey]?.parts;
  const skip = slotsUsed(parts);
  const ownGear = !plain && !skinId;
  const pixelSrc = usePixelSources(!!skin.pixel);
  const ownHat = ownGear && !!gear.hat && !skip.has('hat');
  const k = Math.min(ownHat ? HAT_SCALE : 1, variantScale(skinKey, parts));
  const topSprite = layers[layers.length - 1]?.sprite ?? map.sprite;

  useEffect(() => {
    setLayers((cur) => {
      const top = cur[cur.length - 1];
      if (top && top.sprite === map.sprite && !top.leaving) return cur;
      const next = [...cur.map((l) => ({ ...l, leaving: true })), { id: layerSeq++, sprite: map.sprite, leaving: false }];
      return next.slice(-3);
    });
    const t = setTimeout(() => setLayers((cur) => cur.filter((l) => !l.leaving)), 420);
    timers.current.push(t);
  }, [map.sprite]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const motion = animations && !reduced ? map.motion : 'none';
  return (
    <div
      className={`companion-sprite motion-${motion} ${talking && animations ? 'talking' : ''} ${skin.pixel ? 'skin-pixel' : ''} ${className}`}
      style={{ width: size, height: size * 1.1 }}
      aria-label={`Companion looking ${map.label.toLowerCase()}`}
      role="img"
    >
      <div className="companion-skin" style={{ filter: skin.filter }}>
      {layers.map((l) => {
        const f = SPRITE_FRAMING[l.sprite];
        const src = (skin.pixel && pixelSrc[l.sprite]) || custom[l.sprite] || SPRITE_FILES[l.sprite];
        return (
          <img
            key={l.id}
            src={src}
            alt=""
            draggable={false}
            className={`companion-layer ${l.leaving ? 'leaving' : 'entering'}`}
            style={{ height: `${f.height * k * 100}%`, transform: `translateX(calc(-50% + ${(f.x * k) / 3}cqw))`}}
          />
        );
      })}
      </div>
      {!plain && <VariantGear sprite={topSprite} k={k} parts={parts} />}
      {ownGear && <RigbyGear sprite={topSprite} k={k} skip={skip} />}
    </div>
  );
}
