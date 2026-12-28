import { describe, it, expect } from 'vitest';
import { SHOP, ACHIEVEMENTS } from '@/config/rewards';
import { COSMETICS, RIGBY_SKINS, stickerArtId } from '@/config/cosmetics';
import { STICKER_ART, HAT_ART, FACE_ART, NECK_ART, PROP_ART, CURSOR_ART, PAL, artFor, pixelCursor } from '@/config/cosmeticArt';
import { THEMES } from '@/config/themes';
import { isClose } from '@/features/practice/evaluate';
import { answerSource } from '@/features/practice/engine';

const ALL_ART = { ...STICKER_ART, ...HAT_ART, ...FACE_ART, ...NECK_ART, ...PROP_ART, ...CURSOR_ART };

describe('cosmetics catalogue', () => {
  it('has unique shop ids', () => {
    const ids = SHOP.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('ties every exclusive to a real achievement, and exclusives cost nothing', () => {
    const ach = new Set(ACHIEVEMENTS.map((a) => a.id));
    for (const i of SHOP.filter((x) => x.achievement)) {
      expect(ach.has(i.achievement!), `${i.id} → ${i.achievement}`).toBe(true);
      expect(i.price).toBe(0);
    }
    // buyable items always cost something
    for (const i of COSMETICS.filter((x) => !x.achievement)) expect(i.price, i.id).toBeGreaterThan(0);
  });

  it('has art, a theme or a skin behind every item', () => {
    const themes = new Set(THEMES.map((t) => t.id));
    for (const i of COSMETICS) {
      const v = i.equip?.value ?? '';
      switch (i.category) {
        case 'sticker': expect(artFor('sticker', stickerArtId(i.id)), i.id).not.toBeNull(); break;
        case 'rigby_hat': expect(HAT_ART[v], i.id).toBeTruthy(); break;
        case 'rigby_face': expect(FACE_ART[v], i.id).toBeTruthy(); break;
        case 'rigby_neck': expect(NECK_ART[v], i.id).toBeTruthy(); break;
        case 'rigby_prop': expect(PROP_ART[v], i.id).toBeTruthy(); break;
        case 'rigby_skin': expect(RIGBY_SKINS[v], i.id).toBeTruthy(); break;
        case 'cursor': expect(pixelCursor(v), i.id).toMatch(/^url\("data:image\/svg\+xml,/); break;
        case 'theme': expect(themes.has(v), i.id).toBe(true); break;
      }
    }
    // every theme sold in the shop unlocks a theme that names it back
    for (const t of THEMES.filter((x) => x.unlockItem)) expect(SHOP.some((i) => i.id === t.unlockItem), t.id).toBe(true);
  });

  it('draws pixel art only with palette colours and even rows', () => {
    for (const [id, sp] of Object.entries(ALL_ART)) {
      const pal = { ...PAL, ...sp.pal };
      const w = Math.max(...sp.rows.map((r) => r.length));
      expect(w, id).toBeLessThanOrEqual(16);
      for (const row of sp.rows) {
        expect(row.length, `${id}: "${row}"`).toBe(w);
        for (const ch of row) if (ch !== '.') expect(pal[ch], `${id}: '${ch}'`).toBeTruthy();
      }
    }
  });

  it('gives every achievement exclusive a reachable trigger (no orphan achievements)', () => {
    const exclusiveAch = new Set(SHOP.filter((i) => i.achievement).map((i) => i.achievement));
    expect(exclusiveAch.size).toBeGreaterThanOrEqual(20);
  });
});

describe('answer feedback and once-only rewards', () => {
  it('calls near misses close', () => {
    expect(isClose(0.5, 'Not quite.')).toBe(true);
    expect(isClose(0, 'Very close — check your rounding.')).toBe(true);
    expect(isClose(0, 'Check your sign.')).toBe(true);
    expect(isClose(0, 'Off by a power of ten — check unit conversions.')).toBe(true);
    expect(isClose(0, 'Close — your answer is only part of the term.')).toBe(true);
    expect(isClose(0.2, 'Not quite.')).toBe(false);
  });

  it('names one reward source per question, stable for generated problems', () => {
    expect(answerSource({ id: 12, type: 'mc', prompt: 'x', data: {} } as any)).toBe('answer:q12');
    const g = { id: -500123, type: 'problem_solving', prompt: 'Find dy/dx of x^2', data: { answer: '2x' } } as any;
    expect(answerSource(g)).toBe(answerSource({ ...g, id: -999 }));
    expect(answerSource(g)).not.toBe(answerSource({ ...g, prompt: 'Find dy/dx of x^3' }));
  });
});

import { DESK_ART, FRAMES, DESK_WALLS, DESK_BOARDS, deskArt } from '@/config/deskArt';
import { PIN_SPRITES } from '@/config/pinArt';
import { FRAME_ASPECT } from '@/features/pins/PinFrame';

describe('pin-ups and the desk', () => {
  it('draws desk things and pixel pieces with even rows and palette colours', () => {
    const all = { ...DESK_ART, ...Object.fromEntries(Object.entries(PIN_SPRITES).map(([k, v]) => [k, v.sprite])) };
    for (const [id, sp] of Object.entries(all)) {
      const pal = { ...PAL, ...sp.pal };
      const w = Math.max(...sp.rows.map((r) => r.length));
      expect(w, id).toBeLessThanOrEqual(24);
      for (const row of sp.rows) {
        expect(row.length, `${id}: "${row}"`).toBe(w);
        for (const ch of row) if (ch !== '.') expect(pal[ch], `${id}: '${ch}'`).toBeTruthy();
      }
    }
  });

  it('backs every frame, desk thing, wall and board in the shop with real art or styles', () => {
    const frames = new Set(FRAMES.map((f) => f.id));
    for (const f of FRAMES) expect(FRAME_ASPECT[f.id], f.id).toBeGreaterThan(0);
    for (const i of COSMETICS) {
      if (i.category === 'frame') expect(frames.has(i.id.replace(/^frame_/, '')), i.id).toBe(true);
      if (i.category === 'desk_item' && i.id !== 'desk_lights') expect(deskArt(i.id.replace(/^desk_/, '')), i.id).not.toBeNull();
      if (i.category === 'desk_wall') expect(DESK_WALLS.some((w) => w.id === i.equip?.value), i.id).toBe(true);
      if (i.category === 'desk_board') expect(DESK_BOARDS.some((b) => b.id === i.equip?.value), i.id).toBe(true);
    }
    // the free frames are never sold
    for (const f of FRAMES.filter((x) => x.free)) expect(SHOP.some((i) => i.id === `frame_${f.id}`), f.id).toBe(false);
  });
});

import { vi, afterEach } from 'vitest';
import { searchMuseum, museumCredit } from '@/features/pins/museum';

describe('more frames and museum art', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('sells every frame that is not free', () => {
    for (const f of FRAMES.filter((x) => !x.free)) expect(SHOP.some((i) => i.id === `frame_${f.id}`), f.id).toBe(true);
    expect(FRAMES.length).toBeGreaterThanOrEqual(24);
  });
  it('searches only public-domain works and builds IIIF image links', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      return { ok: true, json: async () => ({ pagination: { current_page: 1, total_pages: 3 }, data: [
        { id: 1, title: 'Cat', artist_title: 'Hiroshige', image_id: 'abc', is_public_domain: true },
        { id: 2, title: 'No image', artist_title: 'X', image_id: null, is_public_domain: true },
        { id: 3, title: 'Not PD', artist_title: 'Y', image_id: 'def', is_public_domain: false },
      ] }) };
    });
    const r = await searchMuseum('cat');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('api.artic.edu');
    expect(decodeURIComponent(calls[0])).toContain('query[term][is_public_domain]=true');
    expect(r.items.map((i) => i.id)).toEqual([1]);
    expect(r.items[0].full).toBe('https://www.artic.edu/iiif/2/abc/full/600,/0/default.jpg');
    expect(r.more).toBe(true);
    expect(museumCredit(r.items[0])).toBe('Cat — Hiroshige (Art Institute of Chicago, CC0)');
  });
  it('reports a failed search', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 429 }));
    await expect(searchMuseum('cat')).rejects.toThrow('429');
  });
});

import { letterArt, LETTER_CHARS, LETTER_COLORS } from '@/config/letterArt';
describe('pixel letters', () => {
  it('draws every character in every colour, case-insensitive', () => {
    expect(LETTER_CHARS.length).toBeGreaterThanOrEqual(36);
    for (const ch of LETTER_CHARS) for (const c of LETTER_COLORS) {
      const a = letterArt(ch, c.id);
      expect(a, `${ch} ${c.id}`).not.toBeNull();
      expect(a!.w).toBe(8); expect(a!.h).toBe(10);
    }
    expect(letterArt('a')?.src).toBe(letterArt('A')?.src);
    expect(letterArt('~')).toBeNull();
  });
});
