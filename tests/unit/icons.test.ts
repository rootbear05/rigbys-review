import { describe, it, expect } from 'vitest';
import { ICONS, ICON_PALETTE } from '@/components/pixelIconData';

describe('pixel icons', () => {
  for (const [name, rows] of Object.entries(ICONS)) {
    it(`${name} is a clean 16x16 grid`, () => {
      expect(rows).toHaveLength(16);
      rows.forEach((row) => {
        expect(row).toHaveLength(16);
        for (const ch of row) expect(ch === '.' || ch in ICON_PALETTE).toBe(true);
      });
    });
  }
});
