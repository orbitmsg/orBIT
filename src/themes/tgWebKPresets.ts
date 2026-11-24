export type TgBaseThemeName = 'day' | 'night' | 'light' | 'tinted';

export type TgAccentPreset = {
  id: string;
  accentColor: string;
  messageColors: string[];
  wallpaper?: {
    colors: string[];
    dark?: boolean;
    intensity?: number;
  };
};

export type TgChatTheme = {
  id: string;
  emoticon: string;
  nameRu: string;
  nameEn: string;
  patternUrl?: string;
  day: {
    accentColor: string;
    messageColors: string[];
    wallpaperColors: string[];
    patternOpacity?: number;
  };
  night: {
    accentColor: string;
    messageColors: string[];
    wallpaperColors: string[];
    patternOpacity?: number;
  };
};

export type TgWallpaperPreset = {
  id: string;
  colors: string[];
  patternUrl?: string;
  dark?: boolean;
  patternOpacity?: number;
  angle?: number;
};

export const TG_SOLID_COLORS: string[] = [
  '#E6EBEE',
  '#B2CEE1',
  '#008DD0',
  '#C6E7CB',
  '#C4E1A6',
  '#60B16E',
  '#CCD0AF',
  '#A6A997',
  '#7A7072',
  '#FDD7AF',
  '#FDB76E',
  '#DD8851',
];

export type BaseColorName =
  | 'blue'
  | 'cyan'
  | 'green'
  | 'pink'
  | 'orange'
  | 'purple'
  | 'red'
  | 'yellow'
  | 'gray';

const BASE_COLOR_RGB: Record<BaseColorName, number> = {
  blue: 0x0088ff,
  cyan: 0x00c2ed,
  green: 0x29b327,
  pink: 0xeb6ca4,
  orange: 0xf08200,
  purple: 0x9472ee,
  red: 0xd33213,
  yellow: 0xedb400,
  gray: 0x6d839e,
};

const BASE_COLOR_INDEX: Record<BaseColorName, number> = {
  blue: 10,
  cyan: 11,
  green: 12,
  pink: 13,
  orange: 14,
  purple: 15,
  red: 16,
  yellow: 17,
  gray: 18,
};

const TINTED_BASE_WALLPAPERS: Record<BaseColorName, string[]> = {
  blue: ['#1e3557', '#182036', '#1c4352', '#16263a'],
  cyan: ['#1e3557', '#151a36', '#1c4352', '#2a4541'],
  green: ['#2d4836', '#172b19', '#364331', '#103231'],
  pink: ['#2c0b22', '#290020', '#160a22', '#3b1834'],
  orange: ['#2c211b', '#442917', '#22191f', '#3b2714'],
  purple: ['#3a1c3a', '#24193c', '#392e3e', '#1a1632'],
  red: ['#2c211b', '#44332a', '#22191f', '#3b2d36'],
  yellow: ['#2c2512', '#45360b', '#221d08', '#3b2f13'],
  gray: ['#1c2731', '#1a1c25', '#27303b', '#1b1b21'],
};

export function hexFromInt(n: number): string {
  return '#' + (n & 0xffffff).toString(16).padStart(6, '0');
}

export function intFromHex(hex: string): number {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const expanded = clean.split('').map((c) => c + c).join('');
    return parseInt(expanded, 16) || 0;
  }
  return parseInt(clean.slice(0, 6), 16) || 0;
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const n = intFromHex(hex);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

export function rgbToHexString(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + ((clamp(r) << 16) | (clamp(g) << 8) | clamp(b)).toString(16).padStart(6, '0');
}

export function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = v - c;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hn < 60) [rp, gp, bp] = [c, x, 0];
  else if (hn < 120) [rp, gp, bp] = [x, c, 0];
  else if (hn < 180) [rp, gp, bp] = [0, c, x];
  else if (hn < 240) [rp, gp, bp] = [0, x, c];
  else if (hn < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  return [
    Math.round((rp + m) * 255),
    Math.round((gp + m) * 255),
    Math.round((bp + m) * 255),
  ];
}

export function withMulRgb(rgbInt: number, hMul: number, sMul: number, vMul: number): number {
  const r = (rgbInt >> 16) & 0xff;
  const g = (rgbInt >> 8) & 0xff;
  const b = rgbInt & 0xff;
  const hsv = rgbToHsv(r, g, b);
  const out = hsvToRgb((hsv[0] * hMul) % 360, Math.min(1, hsv[1] * sMul), Math.min(1, hsv[2] * vMul));
  return (out[0] << 16) | (out[1] << 8) | out[2];
}

export function darkBubbleColorsFromHex(accentHex: string): [string, string] {
  const accentInt = intFromHex(accentHex);
  const bottom = withMulRgb(accentInt, 1.019, 0.731, 0.59);
  const top = withMulRgb(bottom, 0.966, 0.61, 0.98);
  return [hexFromInt(top), hexFromInt(bottom)];
}

export function deriveTintedPalette(accentHex: string) {
  const [r, g, b] = hexToRgbTuple(accentHex);
  const accHsv = rgbToHsv(r, g, b);
  const clampedV = Math.max(accHsv[2], 0.18);
  const clampedAccent = hsvToRgb(accHsv[0], accHsv[1], clampedV);
  const mul = (h: number, s: number, v: number) => {
    const out = hsvToRgb((accHsv[0] * h) % 360, Math.min(1, accHsv[1] * s), Math.min(1, clampedV * v));
    return rgbToHexString(out[0], out[1], out[2]);
  };
  return {
    accent: rgbToHexString(clampedAccent[0], clampedAccent[1], clampedAccent[2]),
    surfaceColor: mul(1.024, 0.585, 0.25),
    backgroundColor: mul(1.024, 0.573, 0.18),
    inputBackgroundColor: mul(1.02, 0.609, 0.15),
    borderColor: mul(1.033, 0.426, 0.34),
    secondaryColor: mul(1.019, 0.109, 0.59),
    secondaryTextColor: mul(0.956, 0.17, 1.0),
  };
}

export function lightenHex(hex: string, amount: number): string {
  const [r, g, b] = hexToRgbTuple(hex);
  return rgbToHexString(
    r + (255 - r) * amount,
    g + (255 - g) * amount,
    b + (255 - b) * amount
  );
}

export function darkenHex(hex: string, amount: number): string {
  const [r, g, b] = hexToRgbTuple(hex);
  return rgbToHexString(r * (1 - amount), g * (1 - amount), b * (1 - amount));
}

export function blendHexColors(baseHex: string, tintHex: string, baseWeight = 0.85): string {
  const [dr, dg, db] = hexToRgbTuple(baseHex);
  const [pr, pg, pb] = hexToRgbTuple(tintHex);
  return rgbToHexString(
    dr * baseWeight + pr * (1 - baseWeight),
    dg * baseWeight + pg * (1 - baseWeight),
    db * baseWeight + pb * (1 - baseWeight)
  );
}

export function nearestTintedBaseColor(accentHex: string): BaseColorName {
  const [ar, ag, ab] = hexToRgbTuple(accentHex);
  let best: BaseColorName = 'blue';
  let bestDist = Infinity;
  (Object.keys(BASE_COLOR_RGB) as BaseColorName[]).forEach((name) => {
    const c = BASE_COLOR_RGB[name];
    const cr = (c >> 16) & 0xff;
    const cg = (c >> 8) & 0xff;
    const cb = c & 0xff;
    const d = (cr - ar) ** 2 + (cg - ag) ** 2 + (cb - ab) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = name;
    }
  });
  return best;
}

export function getTintedWallpaperColorsForAccent(accentHex: string): string[] {
  return TINTED_BASE_WALLPAPERS[nearestTintedBaseColor(accentHex)];
}

const DAY_CLASSIC_COMBO_PRESETS: TgAccentPreset[] = [
  { id: 'preset:106', accentColor: '#f55783', messageColors: ['#d6f5ff', '#c9fdfe'], wallpaper: { colors: ['#8dc0eb', '#b9d1ea', '#c6b1ef', '#ebd7ef'], intensity: 50 } },
  { id: 'preset:102', accentColor: '#ff5fa9', messageColors: ['#fff4d7'], wallpaper: { colors: ['#eaa36e', '#f0e486', '#f29ebf', '#e8c06e'], intensity: 50 } },
  { id: 'preset:104', accentColor: '#5a9e29', messageColors: ['#fff8df'], wallpaper: { colors: ['#7fc289', '#e4d573', '#afd677', '#f0c07a'], intensity: 50 } },
  { id: 'preset:101', accentColor: '#7e5fe5', messageColors: ['#f5e2ff'], wallpaper: { colors: ['#e4b2ea', '#8376c2', '#eab9d9', '#b493e6'], intensity: 50 } },
  { id: 'preset:107', accentColor: '#2cb9ed', messageColors: ['#adf7b5', '#fcff8b'], wallpaper: { colors: ['#1a2e1a', '#47623c', '#222e24', '#314429'], intensity: 50 } },
  { id: 'preset:103', accentColor: '#199972', messageColors: ['#fffec7'], wallpaper: { colors: ['#dceb92', '#8fe1d6', '#67a3f2', '#85d685'], intensity: 50 } },
  { id: 'preset:105', accentColor: '#da90d9', messageColors: ['#94fff9', '#ccffc7'], wallpaper: { colors: ['#ffc3b2', '#e2c0ff', '#ffe7b2'], intensity: 50 } },
];

const DAY_COMBO_PRESETS: TgAccentPreset[] = [
  { id: 'preset:101', accentColor: '#0088ff', messageColors: ['#0088ff', '#ff53f4'] },
  { id: 'preset:102', accentColor: '#00b09b', messageColors: ['#aee946', '#00b09b'] },
  { id: 'preset:103', accentColor: '#d33213', messageColors: ['#f9db00', '#d33213'] },
  { id: 'preset:104', accentColor: '#ea8ced', messageColors: ['#ea8ced', '#00c2ed'] },
];

const NIGHT_COMBO_PRESETS: TgAccentPreset[] = [
  { id: 'preset:102', accentColor: '#00b09b', messageColors: ['#aee946', '#00b09b'], wallpaper: { colors: ['#e4b2ea', '#8376c2', '#eab9d9', '#b493e6'], dark: true, intensity: 35 } },
  { id: 'preset:103', accentColor: '#d33213', messageColors: ['#f9db00', '#d33213'], wallpaper: { colors: ['#fec496', '#dd6cb9', '#962fbf', '#4f5bd5'], dark: true, intensity: 40 } },
  { id: 'preset:104', accentColor: '#ea8ced', messageColors: ['#ea8ced', '#00c2ed'], wallpaper: { colors: ['#8adbf2', '#888dec', '#e39fea', '#679ced'], dark: true, intensity: 30 } },
];

const BASE_COLORS_DARK: BaseColorName[] = ['blue', 'cyan', 'green', 'pink', 'orange', 'purple', 'red', 'yellow', 'gray'];
const BASE_COLORS_NIGHT: BaseColorName[] = ['blue', 'cyan', 'green', 'pink', 'orange', 'purple', 'red', 'yellow'];
const BASE_COLORS_DAY: BaseColorName[] = ['blue', 'cyan', 'green', 'pink', 'orange', 'purple', 'red', 'yellow', 'gray'];

function makeBaseColorPreset(name: BaseColorName, base: TgBaseThemeName): TgAccentPreset {
  const accentInt = base === 'night' && name === 'blue' ? 0x3e88f7 : BASE_COLOR_RGB[name];
  const accentHex = hexFromInt(accentInt);
  const isDarkBase = base === 'night' || base === 'tinted';
  return {
    id: `preset:${BASE_COLOR_INDEX[name]}`,
    accentColor: accentHex,
    messageColors: isDarkBase ? darkBubbleColorsFromHex(accentHex) : [accentHex],
    wallpaper: base === 'tinted' ? { colors: TINTED_BASE_WALLPAPERS[name], dark: true, intensity: 40 } : undefined,
  };
}

export function getAccentPresetsForBase(base: TgBaseThemeName): TgAccentPreset[] {
  switch (base) {
    case 'day':
      return [...DAY_CLASSIC_COMBO_PRESETS, ...BASE_COLORS_DAY.map((c) => makeBaseColorPreset(c, base))];
    case 'light':
      return [...DAY_COMBO_PRESETS, ...BASE_COLORS_DAY.map((c) => makeBaseColorPreset(c, base))];
    case 'night':
      return [...NIGHT_COMBO_PRESETS, ...BASE_COLORS_NIGHT.map((c) => makeBaseColorPreset(c, base))];
    case 'tinted':
      return BASE_COLORS_DARK.map((c) => makeBaseColorPreset(c, base));
  }
}

export const TG_CHAT_THEMES: TgChatTheme[] = [
  {
    id: '',
    emoticon: '✕',
    nameRu: 'Обычная',
    nameEn: 'Default',
    patternUrl: './assets/tg-pattern.svg',
    day: {
      accentColor: '#3390ec',
      messageColors: ['#e3fee0'],
      wallpaperColors: ['#dbddbb', '#6ba587', '#d5d88d', '#88b884'],
      patternOpacity: 0.34,
    },
    night: {
      accentColor: '#8774E1',
      messageColors: ['#8774E1', '#6550c7'],
      wallpaperColors: ['#fec496', '#dd6cb9', '#962fbf', '#4f5bd5'],
      patternOpacity: 0.52,
    },
  },
  {
    id: 'theme:duck',
    emoticon: '🐥',
    nameRu: 'Утёнок',
    nameEn: 'Duck',
    patternUrl: './assets/tg-pattern-duck.svg',
    day: {
      accentColor: '#489836',
      messageColors: ['#dcf8c6'],
      wallpaperColors: ['#cce7b8', '#89c47f', '#e5f2b5', '#76b57c'],
      patternOpacity: 0.38,
    },
    night: {
      accentColor: '#46ab5e',
      messageColors: ['#5cc969', '#257a44'],
      wallpaperColors: ['#8fe06e', '#4aa865', '#b8eb7c', '#297549'],
      patternOpacity: 0.62,
    },
  },
  {
    id: 'theme:snow',
    emoticon: '☃️',
    nameRu: 'Зима',
    nameEn: 'Winter',
    patternUrl: './assets/tg-pattern-winter.svg',
    day: {
      accentColor: '#3c88d6',
      messageColors: ['#dff0ff'],
      wallpaperColors: ['#d5e6f5', '#a9cce9', '#e6f2fc', '#90bde0'],
      patternOpacity: 0.36,
    },
    night: {
      accentColor: '#42a3eb',
      messageColors: ['#57b2f5', '#2869b8'],
      wallpaperColors: ['#6bc7f5', '#4482d4', '#94e4ff', '#2d5ca8'],
      patternOpacity: 0.64,
    },
  },
  {
    id: 'theme:diamond',
    emoticon: '💎',
    nameRu: 'Кристалл',
    nameEn: 'Crystal',
    patternUrl: './assets/tg-pattern-diamond.svg',
    day: {
      accentColor: '#2476d6',
      messageColors: ['#d7eeff'],
      wallpaperColors: ['#a7d5f7', '#89b7e8', '#c6e5fc', '#7ba9df'],
      patternOpacity: 0.36,
    },
    night: {
      accentColor: '#5c8bf5',
      messageColors: ['#6191fa', '#464bb8'],
      wallpaperColors: ['#4d9ef5', '#6b63d9', '#77b8fc', '#41469c'],
      patternOpacity: 0.64,
    },
  },
  {
    id: 'theme:math',
    emoticon: '👨‍🏫',
    nameRu: 'Наука',
    nameEn: 'Science',
    patternUrl: './assets/tg-pattern-math.svg',
    day: {
      accentColor: '#2e9e75',
      messageColors: ['#ddf7ed'],
      wallpaperColors: ['#b6ebd6', '#7bc9ad', '#cef4e6', '#5eb396'],
      patternOpacity: 0.36,
    },
    night: {
      accentColor: '#38bd8a',
      messageColors: ['#4cc997', '#227a61'],
      wallpaperColors: ['#65d9a8', '#2c8a72', '#8ce8be', '#22695e'],
      patternOpacity: 0.64,
    },
  },
  {
    id: 'theme:rose',
    emoticon: '🌷',
    nameRu: 'Тюльпан',
    nameEn: 'Tulip',
    patternUrl: './assets/tg-pattern-love.svg',
    day: {
      accentColor: '#d94877',
      messageColors: ['#ffe4ee'],
      wallpaperColors: ['#f8c6d8', '#e8a2be', '#fcdce6', '#df93b4'],
      patternOpacity: 0.36,
    },
    night: {
      accentColor: '#e65b96',
      messageColors: ['#eb7f75', '#ab3f7d'],
      wallpaperColors: ['#f29682', '#c95092', '#f7b698', '#8a3573'],
      patternOpacity: 0.65,
    },
  },
  {
    id: 'theme:peach',
    emoticon: '🍑',
    nameRu: 'Персик',
    nameEn: 'Peach',
    patternUrl: './assets/tg-pattern-sweets.svg',
    day: {
      accentColor: '#e0642c',
      messageColors: ['#fff1dc'],
      wallpaperColors: ['#f5c59c', '#eaa36e', '#f8dbad', '#e6956f'],
      patternOpacity: 0.36,
    },
    night: {
      accentColor: '#f08224',
      messageColors: ['#f59e3d', '#ba4e20'],
      wallpaperColors: ['#f7b06d', '#d96c45', '#ffd085', '#9c3e26'],
      patternOpacity: 0.62,
    },
  },
  {
    id: 'theme:unicorn',
    emoticon: '🦄',
    nameRu: 'Космос',
    nameEn: 'Cosmos',
    patternUrl: './assets/tg-pattern-space.svg',
    day: {
      accentColor: '#7e5fe5',
      messageColors: ['#f2e4ff'],
      wallpaperColors: ['#dec0fa', '#b797ee', '#ebd2fc', '#9d82e3'],
      patternOpacity: 0.36,
    },
    night: {
      accentColor: '#9b6df7',
      messageColors: ['#9f75ff', '#5743bd'],
      wallpaperColors: ['#70b5f9', '#8a68eb', '#c68cf5', '#4b409c'],
      patternOpacity: 0.64,
    },
  },
];

export const TG_WALLPAPER_PRESETS: TgWallpaperPreset[] = [
  { id: 'wp-night-lime', colors: ['#549940', '#96c959', '#3f7332', '#6fa646'], patternUrl: './assets/tg-pattern-duck.svg', dark: true, patternOpacity: 0.72, angle: 135 },
  { id: 'wp-night-aurora', colors: ['#3eb5c9', '#8a6ce0', '#e377b4', '#4688d6'], patternUrl: './assets/tg-pattern-diamond.svg', dark: true, patternOpacity: 0.75, angle: 135 },
  { id: 'wp-night-amber', colors: ['#cf7c3c', '#8f5932', '#e09e55', '#6b3e24'], patternUrl: './assets/tg-pattern-sweets.svg', dark: true, patternOpacity: 0.72, angle: 135 },
  { id: 'wp-night-frost', colors: ['#b8c9d6', '#7f99ad', '#dce7f0', '#637a8c'], patternUrl: './assets/tg-pattern-love.svg', dark: true, patternOpacity: 0.72, angle: 135 },
  { id: 'wp-night-olive', colors: ['#a6b84b', '#5d8a42', '#d4cf63', '#496e38'], patternUrl: './assets/tg-pattern-winter.svg', dark: true, patternOpacity: 0.72, angle: 135 },
  { id: 'wp-night-space', colors: ['#6282b8', '#42598a', '#7da2db', '#344770'], patternUrl: './assets/tg-pattern-space.svg', dark: true, patternOpacity: 0.75, angle: 135 },
  { id: 'wp-night-math', colors: ['#65d9a8', '#2c8a72', '#8ce8be', '#22695e'], patternUrl: './assets/tg-pattern-math.svg', dark: true, patternOpacity: 0.75, angle: 135 },
  { id: 'wp-night-violet', colors: ['#fec496', '#dd6cb9', '#962fbf', '#4f5bd5'], patternUrl: './assets/tg-pattern.svg', dark: true, patternOpacity: 0.75, angle: 135 },
  { id: 'wp-night-flame', colors: ['#f2985c', '#cf4462', '#f7b96a', '#8c2848'], patternUrl: './assets/tg-pattern-love.svg', dark: true, patternOpacity: 0.75, angle: 135 },
  { id: 'wp-tinted-blue', colors: ['#1e3557', '#182036', '#1c4352', '#16263a'], patternUrl: './assets/tg-pattern.svg', dark: true, patternOpacity: 0.55, angle: 135 },
  { id: 'wp-dark-crimson', colors: ['#d6569b', '#752360', '#f07eb8', '#4a1444'], patternUrl: './assets/tg-pattern-sweets.svg', dark: true, patternOpacity: 0.72, angle: 135 },
  { id: 'wp-day-classic', colors: ['#dbddbb', '#6ba587', '#d5d88d', '#88b884'], patternUrl: './assets/tg-pattern.svg', dark: false, patternOpacity: 0.45, angle: 135 },
  { id: 'wp-day-sky', colors: ['#b1e0fa', '#82b0d8', '#a0d8e8', '#e5f0f8'], patternUrl: './assets/tg-pattern-winter.svg', dark: false, patternOpacity: 0.42, angle: 135 },
  { id: 'wp-pastel-peach', colors: ['#eaa36e', '#f0e486', '#f29ebf', '#e8c06e'], patternUrl: './assets/tg-pattern-duck.svg', dark: false, patternOpacity: 0.42, angle: 135 },
  { id: 'wp-pastel-lavender', colors: ['#e4b2ea', '#8376c2', '#eab9d9', '#b493e6'], patternUrl: './assets/tg-pattern-space.svg', dark: false, patternOpacity: 0.45, angle: 135 },
];
