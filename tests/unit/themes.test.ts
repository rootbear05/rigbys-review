import { describe, expect, it } from 'vitest';
import { THEMES, contrast, readable, textColors, themeById, themeColors, type ColorVision } from '@/config/themes';

const VISION: ColorVision[] = ['none', 'deuteranopia', 'protanopia', 'tritanopia'];

describe('themes', () => {
  it.each(THEMES.map((t) => [t.name, t] as const))('%s can be read everywhere', (_name, theme) => {
    for (const highContrast of [false, true]) {
      for (const colorVision of VISION) {
        const t = themeColors(theme, { highContrast, colorVision });
        const on = textColors(t);
        const pairs: [string, string, string, number][] = [
          ['text on the background', t.text, t.bg, 7],
          ['text on a card', t.text, t.card, 7],
          ['text on a window', t.text, t.window, 6],
          ['a pressed chip', on['--c-on-primary'], t.primary, 3.4],
          ['a main button', on['--c-on-dark'], t.primaryDark, 3.4],
          ['a delete button', on['--c-on-danger'], t.danger, 3.4],
          ['a green button', on['--c-on-success'], t.success, 3.4],
          ['“wrong” on a card', t.danger, t.card, 3],
          ['“right” on a card', t.success, t.card, 3],
        ];
        for (const [what, a, b, min] of pairs) {
          expect(contrast(a, b), `${what} (${colorVision}${highContrast ? ', high contrast' : ''}): ${a} on ${b}`).toBeGreaterThanOrEqual(min);
        }
      }
    }
  });

  it('gives right and wrong other colours for a colour vision deficiency', () => {
    const plain = themeColors(THEMES[0]);
    const blue = themeColors(THEMES[0], { colorVision: 'deuteranopia' });
    expect(blue.success).not.toBe(plain.success);
    expect(blue.danger).not.toBe(plain.danger);
    expect(blue.text).toBe(plain.text);
    const night = THEMES.find((t) => t.id === 'midnight_forest')!;
    expect(themeColors(night, { colorVision: 'deuteranopia' }).success).not.toBe(blue.success);
  });

  it('picks the first colour that can be read, or else the best one', () => {
    expect(readable('#000080', ['#000000', '#FFFFFF'])).toBe('#FFFFFF');
    expect(readable('#657A59', ['#FFFFFF', '#000000'])).toBe('#FFFFFF');
    expect(readable('#777777', ['#707070', '#808080', '#999999'], 10)).toBe('#999999');
    expect(contrast('#000', '#fff')).toBeCloseTo(21, 1);
  });

  it('reads a theme of the user’s own, and ignores what is not a colour', () => {
    const own = themeById('mine', [{ id: 'mine', name: 'Mine', tokens: { primary: '#123456', '--c-bg': '#fff', text: 'red; }' } }]);
    expect(own.tokens.primary).toBe('#123456');
    expect(own.tokens.bg).toBe('#fff');
    expect(own.tokens.text).toBe(THEMES[0].tokens.text);
    expect(themeById('gone').id).toBe(THEMES[0].id);
  });
});
