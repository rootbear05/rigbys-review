// Theme manager definitions. Every theme sets the same token names, so the whole UI
// (windows, buttons, panels, borders, icons, phone, charts) follows the active theme.

export interface ThemeTokens {
  primary: string;      // title bars, main accents
  primaryDark: string;  // buttons, emphasis
  secondary: string;    // secondary panels
  highlight: string;    // highlights, selection
  bg: string;           // app background
  window: string;       // window interiors
  border: string;       // borders and accents
  text: string;         // readable text (never pure black)
  accent: string;       // secondary accents
  card: string;         // cards and inputs
  desktop: string;      // desktop color behind wallpaper patterns
  success: string;
  danger: string;
  warning: string;
  info: string;
  textOnPrimary: string;
}

export interface ThemeDef {
  id: string;
  name: string;
  description: string;
  tokens: ThemeTokens;
  /** Shop item that unlocks it; undefined = free */
  unlockItem?: string;
}

export const THEMES: ThemeDef[] = [
  {
    id: 'matcha_y2k',
    name: 'Matcha Y2K',
    description: 'Creamy matcha greens with vanilla windows. The default.',
    tokens: {
      primary: '#A8B89A', primaryDark: '#657A59', secondary: '#C2CEB5', highlight: '#DCE5CF',
      bg: '#F5F1E6', window: '#EAE4D5', border: '#78896C', text: '#354936', accent: '#A9957D',
      card: '#EDF1E5', desktop: '#B9C6AC', success: '#5E8C4F', danger: '#B05A4A', warning: '#C08B3E',
      info: '#5B7F8C', textOnPrimary: '#FFFFFF',
    },
  },
  {
    id: 'strawberry_milk',
    name: 'Strawberry Milk',
    description: 'Soft pinks and milky cream.',
    unlockItem: 'theme_strawberry_milk',
    tokens: {
      primary: '#E8AFB8', primaryDark: '#B86B78', secondary: '#F2CBD1', highlight: '#FBE3E6',
      bg: '#FFF6F4', window: '#F8E9E4', border: '#C98C96', text: '#5A2F36', accent: '#B9957D',
      card: '#FFF0F1', desktop: '#EFC3C9', success: '#6E8F5A', danger: '#B04A55', warning: '#C08B3E',
      info: '#6A7FA0', textOnPrimary: '#FFFFFF',
    },
  },
  {
    id: 'blueberry_dream',
    name: 'Blueberry Dream',
    description: 'Dusty blues with cream.',
    unlockItem: 'theme_blueberry_dream',
    tokens: {
      primary: '#9DB2D3', primaryDark: '#55709C', secondary: '#BFCDE3', highlight: '#DDE6F3',
      bg: '#F4F5F8', window: '#E6E8EE', border: '#7189AE', text: '#273650', accent: '#A9957D',
      card: '#EEF2F9', desktop: '#AFC0DB', success: '#5E8C4F', danger: '#B05A4A', warning: '#C08B3E',
      info: '#55709C', textOnPrimary: '#FFFFFF',
    },
  },
  {
    id: 'lavender_haze',
    name: 'Lavender Haze',
    description: 'Hazy purples, very calm.',
    unlockItem: 'theme_lavender_haze',
    tokens: {
      primary: '#B9A8D3', primaryDark: '#7B649E', secondary: '#D3C7E5', highlight: '#E9E2F3',
      bg: '#F7F4FA', window: '#ECE6F2', border: '#9381B2', text: '#3A2D52', accent: '#A9957D',
      card: '#F3EEF9', desktop: '#C5B8DD', success: '#5E8C4F', danger: '#B05A6A', warning: '#C08B3E',
      info: '#6A7FA0', textOnPrimary: '#FFFFFF',
    },
  },
  {
    id: 'vanilla_cream',
    name: 'Vanilla Cream',
    description: 'Warm vanilla and butter tones.',
    unlockItem: 'theme_vanilla_cream',
    tokens: {
      primary: '#D9C99A', primaryDark: '#9C8650', secondary: '#E6DCBC', highlight: '#F3ECD6',
      bg: '#FBF8EF', window: '#F1EBDB', border: '#B3A06E', text: '#4A3F22', accent: '#A9957D',
      card: '#FAF5E6', desktop: '#E3D6AE', success: '#6E8F4F', danger: '#B05A4A', warning: '#B07A2E',
      info: '#6A7F8C', textOnPrimary: '#FFFFFF',
    },
  },
  {
    id: 'chocolate_mocha',
    name: 'Chocolate Mocha',
    description: 'Cocoa browns with latte foam.',
    unlockItem: 'theme_chocolate_mocha',
    tokens: {
      primary: '#A68A73', primaryDark: '#6E5443', secondary: '#C4AD99', highlight: '#E1D3C5',
      bg: '#F6F0EA', window: '#EADFD3', border: '#8A6F5B', text: '#3D2B20', accent: '#7F9471',
      card: '#F3EBE2', desktop: '#B89F8A', success: '#5E8C4F', danger: '#A84A3A', warning: '#C08B3E',
      info: '#5B7F8C', textOnPrimary: '#FFFFFF',
    },
  },
  {
    id: 'midnight_forest',
    name: 'Midnight Forest',
    description: 'A dark theme of deep greens for night study.',
    unlockItem: 'theme_midnight_forest',
    tokens: {
      primary: '#4F6B4A', primaryDark: '#86A77A', secondary: '#33463A', highlight: '#3E5544',
      bg: '#1C2620', window: '#243029', border: '#5F7D5A', text: '#E3ECD9', accent: '#B39B7D',
      card: '#2B3A31', desktop: '#16201A', success: '#8DC07A', danger: '#E08A7A', warning: '#E0B36A',
      info: '#8AB4C2', textOnPrimary: '#F2F7EC',
    },
  },
  {
    id: 'classic_98',
    name: 'Classic Windows 98',
    description: 'Teal desktop, grey windows, navy title bars.',
    unlockItem: 'theme_classic_98',
    tokens: {
      primary: '#000080', primaryDark: '#000080', secondary: '#C0C0C0', highlight: '#DFDFDF',
      bg: '#C0C0C0', window: '#C0C0C0', border: '#808080', text: '#000000', accent: '#808080',
      card: '#FFFFFF', desktop: '#008080', success: '#007A00', danger: '#A00000', warning: '#8A6A00',
      info: '#000080', textOnPrimary: '#FFFFFF',
    },
  },
  {
    id: 'peach_soda',
    name: 'Peach Soda',
    description: 'Fizzy peach and vanilla cream.',
    unlockItem: 'theme_peach_soda',
    tokens: {
      primary: '#F4B183', primaryDark: '#B8673A', secondary: '#F9D1B3', highlight: '#FDE9DA',
      bg: '#FFF7F1', window: '#FBEADF', border: '#D2895E', text: '#5A3220', accent: '#E58E8E',
      card: '#FFF2E8', desktop: '#F6C7A6', success: '#6E8F5A', danger: '#B04A3A', warning: '#C08B3E',
      info: '#6A7FA0', textOnPrimary: '#FFFFFF',
    },
  },
  {
    id: 'mint_choco',
    name: 'Mint Chocolate',
    description: 'Mint ice cream with cocoa chips.',
    unlockItem: 'theme_mint_choco',
    tokens: {
      primary: '#8FD3C7', primaryDark: '#5B3A2E', secondary: '#BFE6DE', highlight: '#E1F4F0',
      bg: '#F4FBF9', window: '#E3F2EE', border: '#6E4A3B', text: '#3B2620', accent: '#8A5A44',
      card: '#EEF8F5', desktop: '#A5DCD1', success: '#4E8C5E', danger: '#B04A4A', warning: '#C08B3E',
      info: '#4F7FA0', textOnPrimary: '#2E1D17',
    },
  },
  {
    id: 'sakura_night',
    name: 'Sakura Night',
    description: 'Dark plum with cherry-blossom pink.',
    unlockItem: 'theme_sakura_night',
    tokens: {
      primary: '#6B3F5E', primaryDark: '#F2A7C3', secondary: '#4A2C43', highlight: '#5A3550',
      bg: '#24151F', window: '#2E1C28', border: '#9A5C84', text: '#F6E4EE', accent: '#F2A7C3',
      card: '#382332', desktop: '#1B0F18', success: '#9CCB8A', danger: '#F08A9A', warning: '#E8C07A',
      info: '#A7B8F2', textOnPrimary: '#FFF2F8',
    },
  },
  {
    id: 'golden_hour',
    name: 'Golden Hour',
    description: 'Warm sunset gold. Exclusive: a 7-day streak.',
    unlockItem: 'theme_golden_hour',
    tokens: {
      primary: '#E0A458', primaryDark: '#9C5B1E', secondary: '#F0C98E', highlight: '#FBE6C2',
      bg: '#FFF8EC', window: '#F8EAD2', border: '#B9772F', text: '#4E2E10', accent: '#D9735B',
      card: '#FFF3DF', desktop: '#EBB46E', success: '#6E8F3A', danger: '#B0442E', warning: '#B9772F',
      info: '#6A7FA0', textOnPrimary: '#FFFFFF',
    },
  },
  {
    id: 'pocket_console',
    name: 'Pocket Console',
    description: 'Four shades of handheld green. Exclusive: solve the cube.',
    unlockItem: 'theme_pocket',
    tokens: {
      primary: '#306230', primaryDark: '#0F380F', secondary: '#8BAC0F', highlight: '#BACF5A',
      bg: '#C4D78A', window: '#B5CB6E', border: '#306230', text: '#0F380F', accent: '#306230',
      card: '#CADC9F', desktop: '#8BAC0F', success: '#0F380F', danger: '#5A2A0F', warning: '#4A5A0F',
      info: '#0F380F', textOnPrimary: '#CADC9F',
    },
  },
];

/** High-contrast override (accessibility setting), applied on top of any theme, dark ones too. */
export const HIGH_CONTRAST: Partial<ThemeTokens> = {
  bg: '#FFFFFF', window: '#FFFFFF', card: '#FFFFFF', text: '#0B1A0C', border: '#0B1A0C',
  primary: '#1F3A1F', primaryDark: '#0B1A0C', secondary: '#C9D3C4', highlight: '#FFF3A0', accent: '#4E5B4A',
  success: '#1F6B2A', danger: '#9B1C1C', warning: '#7A5200', info: '#1F4E79', textOnPrimary: '#FFFFFF',
};

/** Colours for right and wrong that stay apart with a colour vision deficiency (accessibility setting). */
const RIGHT_WRONG = {
  blueOrange: { light: { success: '#2F6DB5', danger: '#A85508' }, dark: { success: '#7FB2F0', danger: '#F0A35E' } },
  greenPink: { light: { success: '#20714A', danger: '#C2185B' }, dark: { success: '#7CCB9A', danger: '#F48FB1' } },
};
export type ColorVision = 'none' | 'deuteranopia' | 'protanopia' | 'tritanopia';

const VAR_NAMES: Record<keyof ThemeTokens, string> = {
  primary: '--c-primary', primaryDark: '--c-primary-dark', secondary: '--c-secondary', highlight: '--c-highlight',
  bg: '--c-bg', window: '--c-window', border: '--c-border', text: '--c-text', accent: '--c-accent',
  card: '--c-card', desktop: '--c-desktop', success: '--c-success', danger: '--c-danger', warning: '--c-warning',
  info: '--c-info', textOnPrimary: '--c-text-on-primary',
};

export interface CustomTheme { id: string; name: string; tokens: Record<string, string> }

export function themeById(id: string, custom: CustomTheme[] = []): ThemeDef {
  const t = THEMES.find((x) => x.id === id);
  if (t) return t;
  const c = custom.find((x) => x.id === id);
  if (c) {
    const base = THEMES[0].tokens;
    const tokens = { ...base } as ThemeTokens;
    for (const [k, v] of Object.entries(c.tokens)) {
      const key = (Object.keys(VAR_NAMES) as (keyof ThemeTokens)[]).find((kk) => VAR_NAMES[kk] === k || kk === k);
      if (key && /^#[0-9a-f]{3,8}$/i.test(v)) tokens[key] = v;
    }
    return { id: c.id, name: c.name, description: 'Custom theme', tokens };
  }
  return THEMES[0];
}

/** The colours of a theme with the accessibility settings applied. */
export function themeColors(theme: ThemeDef, opts: { highContrast?: boolean; colorVision?: ColorVision } = {}): ThemeTokens {
  const tokens = { ...theme.tokens, ...(opts.highContrast ? HIGH_CONTRAST : {}) };
  if (!opts.colorVision || opts.colorVision === 'none') return tokens;
  const set = opts.colorVision === 'tritanopia' ? RIGHT_WRONG.greenPink : RIGHT_WRONG.blueOrange;
  return { ...tokens, ...set[isDark(tokens.bg) ? 'dark' : 'light'] };
}

/** Text colours for things painted in a theme colour (buttons, pressed chips): always one that can be read there. */
export function textColors(t: ThemeTokens): Record<string, string> {
  return {
    '--c-on-primary': readable(t.primary, [t.text, t.textOnPrimary, '#FFFFFF', t.bg]),
    '--c-on-dark': readable(t.primaryDark, [t.textOnPrimary, '#FFFFFF', t.bg, t.text]),
    '--c-on-danger': readable(t.danger, ['#FFFFFF', t.bg, t.text]),
    '--c-on-success': readable(t.success, ['#FFFFFF', t.bg, t.text]),
  };
}

export function applyTheme(theme: ThemeDef, opts: { highContrast?: boolean; colorVision?: ColorVision } = {}) {
  const root = document.documentElement;
  const tokens = themeColors(theme, opts);
  for (const [k, v] of Object.entries(tokens)) root.style.setProperty(VAR_NAMES[k as keyof ThemeTokens], v);
  for (const [name, v] of Object.entries(textColors(tokens))) root.style.setProperty(name, v);
  root.dataset.theme = theme.id;
  root.dataset.dark = isDark(tokens.bg) ? 'true' : 'false';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tokens.primaryDark);
}

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length < 6 ? h.slice(0, 3).split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function isDark(hex: string) {
  const [r, g, b] = rgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) < 110;
}

/** How well two colours can be told apart as text and background (WCAG): 1 not at all, 21 black on white. */
export function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, bl] = rgb(hex).map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** The first of these colours that can be read on the background, or else the one that reads best. */
export function readable(background: string, options: string[], enough = 3.4): string {
  return options.find((c) => contrast(background, c) >= enough)
    ?? options.reduce((best, c) => (contrast(background, c) > contrast(background, best) ? c : best));
}
