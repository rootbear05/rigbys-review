import { describe, it, expect } from 'vitest';
import { ROOM_SPRITES } from '@/features/room/roomSprites';
import { ROOM_CATALOG, DEFAULT_ROOM } from '@/config/room';
import { SHOP } from '@/config/rewards';
import { SPRITES } from '@/components/PixelArt';

describe('room sprites and catalogue', () => {
  for (const [name, rows] of Object.entries(ROOM_SPRITES)) {
    it(`${name} rows are all the same width`, () => {
      expect(new Set(rows.map((r) => r.length)).size).toBe(1);
    });
  }
  it('every catalogue item has a sprite', () => {
    for (const i of ROOM_CATALOG) expect(i.sprite === 'napcat' || i.sprite in ROOM_SPRITES || i.sprite in SPRITES).toBe(true);
  });
  it('paid items are in the coin shop, starters are not', () => {
    for (const i of ROOM_CATALOG) expect(SHOP.some((s) => s.id === i.id)).toBe(i.price > 0);
  });
  it('the default room only uses starter items', () => {
    for (const p of DEFAULT_ROOM) expect(ROOM_CATALOG.find((c) => c.id === p.id)?.price).toBe(0);
  });
});
