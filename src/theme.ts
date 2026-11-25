import { createTheme } from '@mui/material/styles';
import { applyMd3DynamicTokens } from './md3Dynamic';
import { DEFAULT_THEME_TINT_ID, getThemeTintById } from './themes';
import {
  type TgBaseThemeName,
  TG_CHAT_THEMES,
  getAccentPresetsForBase,
  deriveTintedPalette,
  darkBubbleColorsFromHex,
  lightenHex,
  darkenHex,
  hexToRgbTuple,
} from './themes/tgWebKPresets';

export type ThemeId = 'system' | 'light' | 'dark' | 'day' | 'night' | 'tinted';

export interface ThemePreview {
  bg: string;
  surface: string;
  accent: string;
  accentSecondary?: string;
  text: string;
}

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  preview: ThemePreview;
  vars: Record<string, string>;
  isLight: boolean;
}

export interface ChatColorPreset {
  id: string;
  name: string;
  type: 'solid' | 'gradient';
  value: string;
}

export const DEFAULT_CHAT_COLOR = '#8774E1';

export const CHAT_COLOR_PRESETS: ChatColorPreset[] = [
  { id: 'iris', name: 'Iris', type: 'solid', value: '#8774E1' },
  { id: 'ultramarine', name: 'Ultramarine', type: 'solid', value: '#3390ec' },
  { id: 'tinted-blue', name: 'Dark Blue', type: 'solid', value: '#3685FA' },
  { id: 'cyan', name: 'Cyan', type: 'solid', value: '#00c2ed' },
  { id: 'green', name: 'Green', type: 'solid', value: '#29b327' },
  { id: 'pink', name: 'Pink', type: 'solid', value: '#eb6ca4' },
  { id: 'orange', name: 'Orange', type: 'solid', value: '#f08200' },
  { id: 'purple', name: 'Purple', type: 'solid', value: '#9472ee' },
  { id: 'red', name: 'Red', type: 'solid', value: '#d33213' },
  { id: 'yellow', name: 'Yellow', type: 'solid', value: '#edb400' },
  { id: 'gray', name: 'Gray', type: 'solid', value: '#6d839e' },
  { id: 'ember', name: 'Ember', type: 'gradient', value: 'linear-gradient(135deg, #d33c2a 0%, #d87a20 100%)' },
  { id: 'midnight', name: 'Midnight', type: 'gradient', value: 'linear-gradient(135deg, #2b395d 0%, #584f7b 100%)' },
  { id: 'lagoon', name: 'Lagoon', type: 'gradient', value: 'linear-gradient(135deg, #aee946 0%, #00b09b 100%)' },
  { id: 'fluorescent', name: 'Fluorescent', type: 'gradient', value: 'linear-gradient(135deg, #ea8ced 0%, #00c2ed 100%)' },
  { id: 'sunset', name: 'Sunset', type: 'gradient', value: 'linear-gradient(135deg, #f9db00 0%, #d33213 100%)' },
];

export const AVAILABLE_FONTS = {
  telegram: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  segoeUi: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif",
};

export const DEFAULT_FONT = "var(--main-font), 'Apple Color Emoji', sans-serif";

const BASE_COLOR_MAP: Record<TgBaseThemeName, {
  isLight: boolean;
  primaryColor: string;
  messageOutPrimaryColor: string;
  messageBackgroundColor: string;
  surfaceColor: string;
  backgroundColor: string;
  borderColor: string;
  primaryTextColor: string;
  secondaryTextColor: string;
  secondaryColor: string;
  inputSearchBackgroundColor: string;
  dangerColor: string;
  greenColor: string;
  bubbleOutDefaultBg: string;
}> = {
  night: {
    isLight: false,
    primaryColor: '#8774E1',
    messageOutPrimaryColor: '#8774E1',
    messageBackgroundColor: '#212121',
    surfaceColor: '#212121',
    backgroundColor: '#181818',
    borderColor: '#0f0f0f',
    primaryTextColor: '#ffffff',
    secondaryTextColor: '#aaaaaa',
    secondaryColor: '#707579',
    inputSearchBackgroundColor: '#181818',
    dangerColor: '#ff595a',
    greenColor: '#5CC85E',
    bubbleOutDefaultBg: '#8774E1',
  },
  tinted: {
    isLight: false,
    primaryColor: '#3685FA',
    messageOutPrimaryColor: '#3685FA',
    messageBackgroundColor: '#232E3B',
    surfaceColor: '#1D2733',
    backgroundColor: '#151E27',
    borderColor: '#0F151B',
    primaryTextColor: '#FFFFFF',
    secondaryTextColor: '#7D8B99',
    secondaryColor: '#7D8B99',
    inputSearchBackgroundColor: '#212D3B',
    dangerColor: '#FF595A',
    greenColor: '#61D36B',
    bubbleOutDefaultBg: 'linear-gradient(135deg, #2d558e 0%, #20406d 100%)',
  },
  day: {
    isLight: true,
    primaryColor: '#3390ec',
    messageOutPrimaryColor: '#5CA853',
    messageBackgroundColor: '#ffffff',
    surfaceColor: '#ffffff',
    backgroundColor: '#f4f4f5',
    borderColor: '#dfe1e5',
    primaryTextColor: '#000000',
    secondaryTextColor: '#707579',
    secondaryColor: '#c4c9cc',
    inputSearchBackgroundColor: '#ffffff',
    dangerColor: '#df3f40',
    greenColor: '#70b768',
    bubbleOutDefaultBg: '#EEFFDE',
  },
  light: {
    isLight: true,
    primaryColor: '#2D7ED5',
    messageOutPrimaryColor: '#2D7ED5',
    messageBackgroundColor: '#F0F0F0',
    surfaceColor: '#FFFFFF',
    backgroundColor: '#F4F4F5',
    borderColor: '#DFE1E5',
    primaryTextColor: '#333333',
    secondaryTextColor: '#8C8E91',
    secondaryColor: '#C4C9CC',
    inputSearchBackgroundColor: '#FFFFFF',
    dangerColor: '#DF3F40',
    greenColor: '#04AC35',
    bubbleOutDefaultBg: '#2D7ED5',
  },
};

function buildBaseThemeVars(base: TgBaseThemeName): Record<string, string> {
  const c = BASE_COLOR_MAP[base];
  const isLight = c.isLight;
  return {
    '--bg-primary': c.backgroundColor,
    '--bg-secondary': c.surfaceColor,
    '--chat-list-bg': c.surfaceColor,
    '--surface-container': c.surfaceColor,
    '--surface-container-strong': isLight ? '#ebedf0' : lightenHex(c.surfaceColor, 0.06),
    '--surface-container-soft': isLight ? 'rgba(0, 0, 0, 0.04)' : 'rgba(255, 255, 255, 0.05)',
    '--surface-muted': isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.06)',
    '--surface-muted-strong': isLight ? 'rgba(0, 0, 0, 0.09)' : 'rgba(255, 255, 255, 0.12)',
    '--surface-subtle': isLight ? 'rgba(0, 0, 0, 0.03)' : 'rgba(255, 255, 255, 0.03)',
    '--border-color': isLight ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.08)',
    '--surface-border': isLight ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.08)',
    '--text-main': c.primaryTextColor,
    '--text-dim': c.secondaryTextColor,
    '--text-offline': c.secondaryTextColor,
    '--text-heading': c.primaryTextColor,
    '--accent-color': c.primaryColor,
    '--accent-light': lightenHex(c.primaryColor, 0.18),
    '--accent-dark': darkenHex(c.primaryColor, 0.14),
    '--accent-gradient': `linear-gradient(135deg, ${lightenHex(c.primaryColor, 0.14)} 0%, ${darkenHex(c.primaryColor, 0.12)} 100%)`,
    '--online-color': c.primaryColor,
    '--offline-color': c.secondaryTextColor,
    '--title-bar-bg': c.surfaceColor,
    '--settings-bg': c.backgroundColor,
    '--settings-surface': c.surfaceColor,
    '--settings-surface-var': isLight ? '#ebedf0' : lightenHex(c.surfaceColor, 0.06),
    '--settings-outline': isLight ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.08)',
    '--settings-outline-med': isLight ? 'rgba(0, 0, 0, 0.16)' : 'rgba(255, 255, 255, 0.16)',
    '--settings-on-surface': c.primaryTextColor,
    '--settings-on-surface-var': c.secondaryTextColor,
    '--settings-primary': c.primaryColor,
    '--settings-on-primary': '#ffffff',
    '--settings-primary-cont': isLight ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.1)',
    '--settings-error': c.dangerColor,
    '--settings-error-cont': 'rgba(255, 89, 90, 0.12)',
    '--chat-bubble-incoming-bg': c.messageBackgroundColor,
    '--chat-bubble-incoming-text': c.primaryTextColor,
  };
}

export const themePalettes: Record<ThemeId, ThemeDefinition> = {
  system: {
    id: 'system',
    name: 'System',
    isLight: false,
    preview: { bg: '#181818', surface: '#212121', accent: '#8774E1', text: '#ffffff' },
    vars: buildBaseThemeVars('night'),
  },
  night: {
    id: 'night',
    name: 'Night',
    isLight: false,
    preview: { bg: '#181818', surface: '#212121', accent: '#8774E1', text: '#ffffff' },
    vars: buildBaseThemeVars('night'),
  },
  dark: {
    id: 'dark',
    name: 'Night',
    isLight: false,
    preview: { bg: '#181818', surface: '#212121', accent: '#8774E1', text: '#ffffff' },
    vars: buildBaseThemeVars('night'),
  },
  tinted: {
    id: 'tinted',
    name: 'Tinted',
    isLight: false,
    preview: { bg: '#151E27', surface: '#1D2733', accent: '#3685FA', text: '#ffffff' },
    vars: buildBaseThemeVars('tinted'),
  },
  day: {
    id: 'day',
    name: 'Day',
    isLight: true,
    preview: { bg: '#f4f4f5', surface: '#ffffff', accent: '#3390ec', text: '#000000' },
    vars: buildBaseThemeVars('day'),
  },
  light: {
    id: 'light',
    name: 'Light',
    isLight: true,
    preview: { bg: '#F4F4F5', surface: '#FFFFFF', accent: '#2D7ED5', text: '#333333' },
    vars: buildBaseThemeVars('light'),
  },
};

export const availableThemes = Object.fromEntries(
  Object.values(themePalettes).map(({ id, name, preview }) => [id, { id, name, preview }])
) as Record<ThemeId, { id: ThemeId; name: string; preview: ThemePreview }>;

let systemThemeListenerAttached = false;
let activeThemeTintId = DEFAULT_THEME_TINT_ID;
let activeChatColor: string | undefined;
let activeTgPresetId: string | undefined;
let activeIncreaseContrast = false;

const parseFirstHexRgb = (color: string): [number, number, number] | null => {
  const match = color.match(/#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/);
  if (!match) return null;
  let hex = match[1];
  if (hex.length === 3) {
    hex = hex.split('').map((ch) => ch + ch).join('');
  }
  const n = parseInt(hex, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export const getHexBrightness = (color: string): number => {
  const rgb = parseFirstHexRgb(color);
  if (!rgb) return 0;
  return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
};

export const getContrastTextColor = (color: string): string => {
  const rgb = parseFirstHexRgb(color);
  if (!rgb) return '#ffffff';
  const brightness = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  return brightness > 0.62 ? '#111318' : '#ffffff';
};

export const resolveTgBaseTheme = (themeId: ThemeId): TgBaseThemeName => {
  if (themeId === 'day' || themeId === 'night' || themeId === 'light' || themeId === 'tinted') {
    return themeId;
  }
  if (themeId === 'dark') {
    return 'night';
  }
  const isDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  return isDark ? 'night' : 'day';
};

export const resolveThemeMode = (themeId: ThemeId): 'light' | 'dark' => {
  const base = resolveTgBaseTheme(themeId);
  return base === 'day' || base === 'light' ? 'light' : 'dark';
};

export const resolveThemeVars = (
  themeId: ThemeId,
  chatColor?: string,
  themeTintId?: string,
  tgThemePresetId?: string,
  increaseContrast?: boolean
) => {
  const baseName = resolveTgBaseTheme(themeId);
  const resolvedMode: 'light' | 'dark' = baseName === 'day' || baseName === 'light' ? 'light' : 'dark';
  const isLight = resolvedMode === 'light';
  const base = BASE_COLOR_MAP[baseName];
  const tint = getThemeTintById(themeTintId || DEFAULT_THEME_TINT_ID);

  let accentColor = base.primaryColor;
  let surfaceColor = base.surfaceColor;
  let backgroundColor = base.backgroundColor;
  let incomingBubbleBg = base.messageBackgroundColor;
  let borderColor = isLight ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.08)';
  let textMain = base.primaryTextColor;
  let textDim = base.secondaryTextColor;
  let effectiveChatColor = base.bubbleOutDefaultBg;

  const presetId = tgThemePresetId || '';
  const matchedThemeTile = presetId ? TG_CHAT_THEMES.find((t) => t.id === presetId) : undefined;
  const matchedAccentPreset = presetId && !matchedThemeTile
    ? getAccentPresetsForBase(baseName).find((p) => p.id === presetId)
    : undefined;

  if (matchedThemeTile) {
    const entry = isLight ? matchedThemeTile.day : matchedThemeTile.night;
    accentColor = entry.accentColor;
    effectiveChatColor = entry.messageColors.length > 1
      ? `linear-gradient(135deg, ${entry.messageColors[0]} 0%, ${entry.messageColors[1]} 100%)`
      : entry.messageColors[0];
  } else if (matchedAccentPreset) {
    accentColor = matchedAccentPreset.accentColor;
    effectiveChatColor = matchedAccentPreset.messageColors.length > 1
      ? `linear-gradient(135deg, ${matchedAccentPreset.messageColors[0]} 0%, ${matchedAccentPreset.messageColors[1]} 100%)`
      : matchedAccentPreset.messageColors[0];
  } else if (chatColor && !presetId) {
    if (chatColor.startsWith('#')) {
      const legacyDefaultColors = ['#222226', '#5c54e5', '#383a40'];
      if (!legacyDefaultColors.includes(chatColor.toLowerCase())) {
        effectiveChatColor = chatColor;
        accentColor = chatColor;
      }
    } else if (chatColor.includes('gradient')) {
      effectiveChatColor = chatColor;
      const firstHex = parseFirstHexRgb(chatColor);
      if (firstHex) {
        accentColor = `#${((firstHex[0] << 16) | (firstHex[1] << 8) | firstHex[2]).toString(16).padStart(6, '0')}`;
      }
    }
  }

  if (baseName === 'tinted') {
    const derived = deriveTintedPalette(accentColor);
    accentColor = derived.accent;
    surfaceColor = derived.surfaceColor;
    backgroundColor = derived.backgroundColor;
    incomingBubbleBg = derived.surfaceColor;
    textDim = derived.secondaryTextColor;
    borderColor = increaseContrast ? 'rgba(255, 255, 255, 0.18)' : 'rgba(255, 255, 255, 0.08)';
    if (!matchedThemeTile && !matchedAccentPreset && !chatColor) {
      const pair = darkBubbleColorsFromHex(accentColor);
      effectiveChatColor = `linear-gradient(135deg, ${pair[0]} 0%, ${pair[1]} 100%)`;
    }
  }

  if (increaseContrast) {
    borderColor = isLight ? 'rgba(0, 0, 0, 0.22)' : 'rgba(255, 255, 255, 0.22)';
    if (effectiveChatColor.includes('gradient')) {
      effectiveChatColor = isLight ? darkenHex(accentColor, 0.12) : darkenHex(accentColor, 0.25);
    }
  }

  const [sR, sG, sB] = hexToRgbTuple(surfaceColor);
  const [aR, aG, aB] = hexToRgbTuple(accentColor);
  const accentOnColor = getContrastTextColor(accentColor);
  const bubbleOwnText = getContrastTextColor(effectiveChatColor);
  const accentText = isLight ? darkenHex(accentColor, 0.08) : lightenHex(accentColor, 0.14);

  const surfaceHover = isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.06)';
  const surfaceActive = isLight ? 'rgba(0, 0, 0, 0.09)' : 'rgba(255, 255, 255, 0.10)';
  const surfaceSoft = isLight ? 'rgba(0, 0, 0, 0.04)' : 'rgba(255, 255, 255, 0.05)';
  const surfaceStrong = isLight ? darkenHex(surfaceColor, 0.06) : lightenHex(surfaceColor, 0.07);
  const scrollThumbColor = isLight ? 'rgba(0, 0, 0, 0.28)' : 'rgba(255, 255, 255, 0.28)';
  const mdOutlineMed = isLight ? 'rgba(0, 0, 0, 0.18)' : 'rgba(255, 255, 255, 0.16)';

  const menuBg = isLight
    ? `rgba(${sR}, ${sG}, ${sB}, 0.76)`
    : `rgba(${sR}, ${sG}, ${sB}, 0.72)`;
  const menuBorder = 'none';
  const menuShadow = isLight
    ? '0 6px 24px rgba(0, 0, 0, 0.14)'
    : '0 8px 28px rgba(0, 0, 0, 0.44)';

  const vars: Record<string, string> = {
    ...buildBaseThemeVars(baseName),
    '--bg-primary': backgroundColor,
    '--bg-secondary': surfaceColor,
    '--chat-list-bg': surfaceColor,
    '--surface-container': surfaceColor,
    '--surface-container-strong': surfaceStrong,
    '--surface-container-soft': surfaceSoft,
    '--surface-muted': surfaceSoft,
    '--surface-muted-strong': surfaceActive,
    '--surface-subtle': isLight ? 'rgba(0, 0, 0, 0.02)' : 'rgba(255, 255, 255, 0.03)',
    '--surface-hover': surfaceHover,
    '--surface-active': surfaceActive,
    '--border-color': borderColor,
    '--surface-border': borderColor,
    '--online-color': accentColor,
    '--offline-color': textDim,
    '--title-bar-bg': surfaceColor,
    '--titlebar-fg': isLight ? '#525252' : '#b0b0b0',
    '--titlebar-hover-fg': isLight ? '#111111' : '#ffffff',
    '--titlebar-hover-bg': surfaceHover,
    '--titlebar-active-bg': surfaceActive,
    '--scroll-thumb-color': scrollThumbColor,
    '--text-main': textMain,
    '--text-heading': textMain,
    '--text-dim': textDim,
    '--text-offline': textDim,
    '--settings-bg': backgroundColor,
    '--settings-surface': surfaceColor,
    '--settings-surface-var': surfaceStrong,
    '--settings-outline': borderColor,
    '--settings-outline-med': mdOutlineMed,
    '--settings-on-surface': textMain,
    '--settings-on-surface-var': textDim,
    '--chat-bubble-own-bg': effectiveChatColor,
    '--bubble-own-text': bubbleOwnText,
    '--chat-bubble-incoming-bg': incomingBubbleBg,
    '--chat-bubble-incoming-text': textMain,
    '--accent-color': accentColor,
    '--accent-light': lightenHex(accentColor, 0.16),
    '--accent-dark': darkenHex(accentColor, 0.14),
    '--accent-hover': darkenHex(accentColor, 0.08),
    '--accent-gradient': `linear-gradient(135deg, ${lightenHex(accentColor, 0.12)} 0%, ${darkenHex(accentColor, 0.12)} 100%)`,
    '--accent-on-color': accentOnColor,
    '--accent-text': accentText,
    '--accent-glow': `rgba(${aR}, ${aG}, ${aB}, 0.25)`,
    '--accent-glow-light': `rgba(${aR}, ${aG}, ${aB}, 0.12)`,
    '--selection-bg': `rgba(${aR}, ${aG}, ${aB}, 0.22)`,
    '--md-sys-color-primary': accentColor,
    '--settings-primary': accentColor,
    '--settings-on-primary': accentOnColor,
    '--settings-primary-cont': surfaceStrong,
    '--tg-menu-bg': menuBg,
    '--tg-menu-backdrop-filter': 'blur(50px)',
    '--tg-menu-shadow': menuShadow,
    '--tg-menu-border': menuBorder,
    '--tg-menu-item-hover': surfaceHover,
    '--emoji-shadow-color': isLight ? 'rgba(0, 0, 0, 0.14)' : 'rgba(255, 255, 255, 0.16)',
    '--emoji-shadow-filter': isLight ? 'brightness(0) opacity(0.14)' : 'brightness(0) invert(1) opacity(0.16)',
  };

  const mdVars: Record<string, string> = {
    '--md-bg': backgroundColor,
    '--md-surface': surfaceColor,
    '--md-surface-var': surfaceStrong,
    '--md-outline': borderColor,
    '--md-outline-med': mdOutlineMed,
    '--md-on-surface': textMain,
    '--md-on-surface-var': textDim,
    '--md-primary': accentColor,
    '--md-on-primary': accentOnColor,
    '--md-primary-cont': accentColor,
    '--md-error': base.dangerColor,
    '--md-error-cont': 'rgba(255, 89, 90, 0.12)',
  };

  return {
    resolvedMode,
    baseName,
    isLight,
    tintId: tint.id,
    accentColor,
    effectiveChatColor,
    vars: { ...vars, ...mdVars },
  };
};

export const applyThemeToRoot = (
  themeId: ThemeId,
  chatColor?: string,
  themeTintId?: string,
  tgThemePresetId?: string,
  increaseContrast?: boolean
) => {
  if (themeId === 'system' && !systemThemeListenerAttached && typeof window !== 'undefined' && window.matchMedia) {
    systemThemeListenerAttached = true;
    try {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      mql.addEventListener('change', () => {
        const activeThemeSetting = document.documentElement.getAttribute('data-theme-setting');
        if (activeThemeSetting === 'system' || !activeThemeSetting) {
          const storedTintId = document.documentElement.getAttribute('data-theme-tint') || activeThemeTintId;
          applyThemeToRoot('system', activeChatColor, storedTintId, activeTgPresetId, activeIncreaseContrast);
        }
      });
    } catch {}
  }

  const root = document.documentElement;
  const resolved = resolveThemeVars(themeId, chatColor, themeTintId, tgThemePresetId, increaseContrast);
  activeThemeTintId = resolved.tintId;
  activeChatColor = chatColor;
  activeTgPresetId = tgThemePresetId;
  activeIncreaseContrast = Boolean(increaseContrast);

  root.setAttribute('data-theme-setting', themeId);
  root.setAttribute('data-theme', resolved.resolvedMode);
  root.setAttribute('data-theme-base', resolved.baseName);
  root.setAttribute('data-theme-light', resolved.isLight ? 'true' : 'false');
  root.setAttribute('data-theme-tint', resolved.tintId);
  root.setAttribute('data-high-contrast', activeIncreaseContrast ? 'true' : 'false');
  root.style.setProperty('--theme-id', themeId);
  root.style.setProperty('--theme-tint-id', resolved.tintId);

  Object.entries(resolved.vars).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });

  try {
    applyMd3DynamicTokens(
      root,
      resolved.accentColor,
      resolved.vars['--bg-secondary'] || '#212121',
      resolved.isLight
    );
  } catch {}

  try {
    if (typeof window !== 'undefined' && (window as any).orbita?.setThemeForElectron) {
      (window as any).orbita.setThemeForElectron(resolved.resolvedMode, resolved.vars);
    }
  } catch {}
};

const defaultFontFamily = DEFAULT_FONT;

const md3Theme = createTheme({
  cssVariables: false,
  shape: { borderRadius: 12 },
  palette: {
    mode: 'dark',
    primary: {
      main: themePalettes.night.vars['--accent-color'],
      light: themePalettes.night.vars['--accent-light'],
      dark: themePalettes.night.vars['--accent-dark'],
    },
    background: {
      default: themePalettes.night.vars['--bg-primary'],
      paper: themePalettes.night.vars['--bg-secondary'],
    },
    text: {
      primary: themePalettes.night.vars['--text-main'],
      secondary: themePalettes.night.vars['--text-dim'],
    },
  },
  typography: {
    fontFamily: defaultFontFamily,
    fontWeightRegular: 400,
    fontWeightMedium: 500,
    fontWeightBold: 600,
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        html: { fontSize: '16px' },
        body: { fontFamily: defaultFontFamily, fontSize: 'calc(14px * var(--text-scale, 1))' },
        '*, *::before, *::after': { fontFamily: defaultFontFamily },
      },
    },
    MuiButtonBase: {
      styleOverrides: { root: { fontSize: '14px', lineHeight: '20px' } },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: '20px',
          padding: '10px 24px',
          minHeight: '40px',
          maxHeight: '40px',
          boxSizing: 'border-box',
          fontSize: '14px',
          lineHeight: '20px',
          fontFamily: defaultFontFamily,
          textTransform: 'none',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          maxWidth: '100%',
        },
        sizeSmall: { padding: '8px 16px', minHeight: '32px', maxHeight: '32px', fontSize: '13px', lineHeight: '18px' },
        sizeLarge: { padding: '12px 28px', minHeight: '44px', maxHeight: '44px', fontSize: '15px', lineHeight: '22px' },
        text: { padding: '10px 16px', minHeight: '40px', maxHeight: 'none', whiteSpace: 'normal' },
        contained: {
          background: 'linear-gradient(135deg, var(--md-sys-color-primary, var(--accent-color)) 0%, var(--accent-dark) 100%)',
          boxShadow: 'var(--md-sys-elevation-2, 0 2px 6px rgba(0,0,0,0.22))',
          '&:hover': {
            background: 'linear-gradient(135deg, var(--accent-light) 0%, var(--accent-dark) 100%)',
            boxShadow: 'var(--md-sys-elevation-3, 0 4px 8px rgba(0,0,0,0.28))',
          },
        },
        outlined: {
          border: 'none',
          backgroundColor: 'color-mix(in srgb, var(--accent-color, #8774E1) 10%, transparent)',
          color: 'var(--text-main, #fff)',
          '&:hover': {
            border: 'none',
            backgroundColor: 'color-mix(in srgb, var(--accent-color, #8774E1) 16%, transparent)',
          },
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: { padding: '8px', fontSize: '18px', width: '40px', height: '40px', minWidth: '40px', minHeight: '40px', maxWidth: '40px', maxHeight: '40px', boxSizing: 'border-box', overflow: 'hidden', borderRadius: '12px' },
        sizeSmall: { padding: '4px', fontSize: '16px', width: '32px', height: '32px', minWidth: '32px', minHeight: '32px', maxWidth: '32px', maxHeight: '32px' },
        sizeLarge: { padding: '10px', fontSize: '22px', width: '48px', height: '48px', minWidth: '48px', minHeight: '48px', maxWidth: '48px', maxHeight: '48px' },
      },
    },
    MuiTextField: {
      styleOverrides: {
        root: {
          backgroundColor: 'var(--surface-container, rgba(255,255,255,0.05))',
          borderRadius: 'var(--md-sys-shape-corner-medium, 12px)',
          '& .MuiOutlinedInput-root': {
            fontFamily: defaultFontFamily,
            '& fieldset': { borderColor: 'var(--surface-border, rgba(255,255,255,0.15))' },
            '&:hover fieldset': { borderColor: 'var(--accent-color)' },
            '&.Mui-focused fieldset': { borderColor: 'var(--accent-color)' },
          },
          '& .MuiInputLabel-root': { fontFamily: defaultFontFamily },
          '& .MuiTypography-root': { fontFamily: defaultFontFamily },
        },
      },
    },
    MuiTypography: {
      styleOverrides: { root: { fontFamily: defaultFontFamily, fontWeight: 400 } },
    },
    MuiInputBase: {
      styleOverrides: { root: { fontFamily: defaultFontFamily } },
    },
    MuiSwitch: {
      styleOverrides: {
        root: {
          width: 52,
          height: 32,
          padding: 0,
          '& .MuiSwitch-switchBase': {
            padding: 4,
            '&.Mui-checked': {
              transform: 'translateX(20px)',
              color: '#fff',
              '& + .MuiSwitch-track': { backgroundColor: 'var(--accent-color)', opacity: 1 },
            },
          },
          '& .MuiSwitch-thumb': { width: 24, height: 24, boxShadow: 'var(--md-sys-elevation-1, 0 1px 3px rgba(0,0,0,0.35))' },
          '& .MuiSwitch-track': {
            borderRadius: 'var(--md-sys-shape-corner-full, 9999px)',
            backgroundColor: 'var(--switch-bg, rgba(255,255,255,0.14))',
            opacity: 1,
          },
        },
      },
    },
  },
});

export default md3Theme;
