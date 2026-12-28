// A pixel cat that lives on the floor strip along the bottom of the screen, using your pet sprite sheet
// (materials/character_assets/sprites/pet sprite.png, eye holes filled in, then rebuilt as true pixel art:
// public/assets/pet/cat-pixel.png, 7 colours, 4 columns × 8 rows of 32×32 cells). It is drawn at a whole-number
// scale for your screen so every art pixel stays sharp.
//   row 0 walk down · 1 walk right · 2 walk up · 3 walk left · 4 sit down · 5 groom · 6 lie down · 7 sleep
// She walks left and right along the bottom, climbs cat trees, naps in beds and boxes, bats toys
// and stretches on scratching posts that you put "outside" (see features/room/FloorLayer).
import { useEffect, useRef } from 'react';
import { useSettings, getSettings } from '@/stores/settingsStore';
import { play } from '@/services/sound';
import { floorItemRect, bumpToy, floorBottom } from '@/features/room/FloorLayer';
import type { PlacedItem } from '@/config/room';
import './pet.css';

const CELL = 32;
/** on-screen size: the nearest whole-number scale of the 32px art to ~88px × the size setting, for this screen */
function petSize(setting: number): number {
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  const zoom = dpr * (getSettings().uiScale || 1);
  const device = Math.max(2, Math.round((88 * setting * zoom) / CELL)) * CELL;
  return device / zoom;
}
const COLS = 4;
const ROWS = { down: 0, right: 1, up: 2, left: 3, sit: 4, groom: 5, lie: 6, sleep: 7 } as const;
/** where the cat's feet are inside a cell (fraction of the cell height) */
const FEET = 0.93;

type Mode = 'walk' | 'climb' | 'sitting' | 'grooming' | 'lying' | 'sleeping' | 'standing' | 'playing' | 'scratching';
type Step = { x: number; y: number; climb?: boolean };

interface PetState {
  x: number; y: number;
  path: Step[];
  mode: Mode;
  row: number;
  frame: number;
  frameTimer: number;
  until: number;
  /** what to do when the path ends */
  then: ((now: number) => void) | null;
  /** true while resting somewhere above the floor (perch, bed) */
  up: boolean;
  lastToy: number;
  /** the toy being batted, and which way it gets knocked */
  toy?: string;
  toyDir?: 1 | -1;
}

function rand(a: number, b: number) { return a + Math.random() * (b - a); }
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

function floorY(size: number) { return window.innerHeight - floorBottom() - size * FEET - 2; }
function xBounds(size: number) { return { min: -size * 0.15, max: window.innerWidth - size * 0.85 }; }

export function PetLayer() {
  const pet = useSettings((s) => s.settings.pet);
  const reduced = useSettings((s) => s.settings.a11y.reducedMotion);
  const uiScale = useSettings((s) => s.settings.uiScale);
  const items = useSettings((s) => s.settings.room.items);
  const elRef = useRef<HTMLButtonElement>(null);
  const heartRef = useRef<HTMLDivElement>(null);
  const st = useRef<PetState | null>(null);
  const outside = useRef<PlacedItem[]>([]);
  outside.current = items.filter((p) => p.where === 'outside');

  useEffect(() => {
    if (!pet.enabled) return;
    const size = petSize(pet.size);
    const b = xBounds(size);
    st.current = {
      x: rand(b.min, b.max), y: floorY(size), path: [], mode: 'standing', row: ROWS.sit, frame: 0,
      frameTimer: 0, until: performance.now() + 1500, then: null, up: false, lastToy: 0,
    };
    let last = performance.now();
    let raf = 0;

    const rest = (s: PetState, now: number, mode: 'sitting' | 'grooming' | 'lying' | 'standing', ms: number) => {
      s.mode = mode; s.frame = 0; s.until = now + ms;
      s.row = mode === 'grooming' ? ROWS.groom : mode === 'lying' ? ROWS.lie : ROWS.sit;
    };

    /** Come back down to the floor from a perch or bed, then carry on. */
    const getDown = (s: PetState) => {
      const fy = floorY(size);
      s.path = [{ x: s.x, y: fy, climb: true }];
      s.mode = 'walk';
      s.then = (n) => { s.up = false; choose(s, n); };
    };

    const walkTo = (s: PetState, x: number, then: (now: number) => void) => {
      const bb = xBounds(size);
      s.path = [{ x: Math.min(bb.max, Math.max(bb.min, x)), y: floorY(size) }];
      s.mode = 'walk'; s.then = then;
    };

    /** Use one of the things outside. */
    const useItem = (s: PetState, p: PlacedItem) => {
      const r = floorItemRect(p);
      if (!r) return false;
      const act = r.item.petAction;
      const centre = r.left + r.w / 2 - size / 2;
      if (act === 'climb' && r.item.perches?.length) {
        const perch = pick(r.item.perches);
        const px = r.left + perch.x * r.w - size / 2;
        const py = r.top + perch.y * r.h - size * FEET + size * 0.04;
        const post = r.left + r.w * 0.48 - size / 2;
        walkTo(s, post, () => {
          s.path = [{ x: post, y: py, climb: true }, { x: px, y: py }];
          s.mode = 'walk';
          s.then = (n) => { s.up = true; Math.random() < 0.5 ? rest(s, n, 'sitting', rand(4000, 8000)) : rest(s, n, 'lying', rand(900, 1200)); };
        });
        return true;
      }
      if (act === 'sleep') {
        const perch = r.item.perches?.[0];
        const py = perch ? r.top + perch.y * r.h - size * FEET : r.top + r.h * 0.45 - size * FEET;
        walkTo(s, centre, () => {
          s.path = [{ x: centre, y: Math.min(floorY(size), py), climb: true }];
          s.mode = 'walk';
          s.then = (n) => { s.up = true; rest(s, n, 'lying', rand(900, 1200)); };
        });
        return true;
      }
      if (act === 'bat') {
        const side = s.x < centre ? -1 : 1;
        walkTo(s, centre + side * (r.w / 2 + size * 0.25), (n) => {
          s.mode = 'playing'; s.row = ROWS.groom; s.frame = 0; s.until = n + rand(2200, 3600);
          s.lastToy = 0;
          s.toy = p.uid;
          s.toyDir = side > 0 ? -1 : 1;
        });
        return true;
      }
      if (act === 'scratch') {
        walkTo(s, centre, (n) => { s.mode = 'scratching'; s.row = ROWS.up; s.frame = 0; s.until = n + rand(2000, 3200); });
        return true;
      }
      // plain decor: wander over and sit beside it
      walkTo(s, centre + (Math.random() < 0.5 ? -1 : 1) * (r.w / 2 + size * 0.2), (n) => rest(s, n, 'sitting', rand(2500, 4500)));
      return true;
    };

    const choose = (s: PetState, now: number) => {
      s.then = null;
      if (reduced) { s.mode = 'sleeping'; s.row = ROWS.sleep; s.frame = 0; s.until = now + 60000; return; }
      if (s.up) { getDown(s); return; }
      const things = outside.current.filter((p) => floorItemRect(p));
      const r = Math.random();
      if (things.length && r < 0.38 && useItem(s, pick(things))) return;
      if (r < 0.72) {
        const bb = xBounds(size);
        const far = Math.random() < 0.5;
        const target = far ? rand(bb.min, bb.max) : s.x + (Math.random() < 0.5 ? -1 : 1) * rand(80, 240);
        walkTo(s, target, (n) => choose(s, n));
        return;
      }
      if (r < 0.84) rest(s, now, 'sitting', rand(2500, 5000));
      else if (r < 0.93) rest(s, now, 'grooming', rand(2500, 4500));
      else rest(s, now, 'lying', rand(900, 1200));
    };

    const tick = (now: number) => {
      const s = st.current!;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const el = elRef.current;
      if (!el) { raf = requestAnimationFrame(tick); return; }
      s.frameTimer += dt;
      let fps = 7;
      const sp = getSettings().pet.speed;

      if (s.mode === 'walk') {
        const target = s.path[0];
        if (!target) { const t = s.then; s.then = null; if (t) t(now); else choose(s, now); }
        else {
          const dx = target.x - s.x, dy = target.y - s.y;
          const dist = Math.hypot(dx, dy);
          const speed = (target.climb ? 55 : 70) * sp;
          if (dist < 2) {
            s.x = target.x; s.y = target.y;
            s.path.shift();
            if (!s.path.length) { const t = s.then; s.then = null; if (t) t(now); else choose(s, now); }
          } else {
            const step = Math.min(dist, speed * dt);
            s.x += (dx / dist) * step; s.y += (dy / dist) * step;
            s.row = Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? ROWS.down : ROWS.up) : (dx > 0 ? ROWS.right : ROWS.left);
          }
          fps = 8 * sp;
        }
      } else if (s.mode === 'sitting') {
        fps = s.frame >= COLS - 1 ? 0 : 6; // play the sit-down frames once, then hold
        if (now > s.until) choose(s, now);
      } else if (s.mode === 'grooming') {
        fps = 5;
        if (now > s.until) choose(s, now);
      } else if (s.mode === 'playing') {
        fps = 6;
        if (s.toy && now - s.lastToy > 900) { s.lastToy = now; bumpToy(s.toy, s.toyDir ?? 1); }
        if (now > s.until) { s.toy = undefined; play('meow'); choose(s, now); }
      } else if (s.mode === 'scratching') {
        fps = 3;
        if (s.frame > 1) s.frame = 0;
        if (now > s.until) choose(s, now);
      } else if (s.mode === 'lying') {
        fps = s.frame >= COLS - 1 ? 0 : 5;
        if (s.frame >= COLS - 1 && now > s.until) { s.mode = 'sleeping'; s.row = ROWS.sleep; s.frame = 0; s.until = now + rand(6000, 14000); }
      } else if (s.mode === 'sleeping') {
        fps = 1.5;
        if (now > s.until) choose(s, now);
      } else if (s.mode === 'standing') {
        fps = 0;
        if (now > s.until) choose(s, now);
      }

      if (fps > 0 && s.frameTimer >= 1 / fps) {
        s.frameTimer = 0;
        s.frame = (s.frame + 1) % COLS;
      }
      el.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(s.y)}px)`;
      (el.lastElementChild as HTMLElement).style.backgroundPosition = `${-s.frame * size}px ${-s.row * size}px`;
      el.dataset.mode = s.mode;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    const onResize = () => {
      const s = st.current!; const bb = xBounds(size);
      s.x = Math.min(bb.max, Math.max(bb.min, s.x)); s.y = floorY(size); s.up = false;
      s.path = []; s.then = null; s.mode = 'standing'; s.row = ROWS.sit; s.until = performance.now() + 800;
    };
    window.addEventListener('resize', onResize);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); };
  }, [pet.enabled, pet.size, reduced, uiScale]);

  if (!pet.enabled) return null;
  const size = petSize(pet.size);

  const onPet = () => {
    const s = st.current;
    if (!s) return;
    play('meow');
    s.mode = 'sitting'; s.row = ROWS.sit; s.frame = 0; s.path = []; s.then = null; s.until = performance.now() + 3000;
    const h = heartRef.current;
    if (h && elRef.current) {
      h.style.transform = `translate(${s.x + size / 2 - 10}px, ${s.y - 6}px)`;
      h.classList.remove('pop'); void h.offsetWidth; h.classList.add('pop');
    }
  };

  return (
    <div className="pet-layer" aria-hidden={pet.clickThrough}>
      <div ref={heartRef} className="pet-heart" aria-hidden>
        <svg width="20" height="18" viewBox="0 0 10 9" shapeRendering="crispEdges"><path d="M1 0h3v1h2V0h3v1h1v3H9v1H8v1H7v1H6v1H4V7H3V6H2V5H1V4H0V1h1z" fill="#E07A8A" stroke="#5A2F36" strokeWidth=".6" /></svg>
      </div>
      <button
        ref={elRef}
        className="pet"
        style={{
          width: size, height: size,
          pointerEvents: pet.clickThrough ? 'none' : 'auto',
        }}
        onClick={onPet}
        aria-label="Pet the cat"
        title="Pet the cat"
        tabIndex={-1}
      >
        <span className="pet-shadow" />
        <span className="pet-sprite" style={{ backgroundSize: `${size * COLS}px ${size * 8}px` }} />
      </button>
    </div>
  );
}
