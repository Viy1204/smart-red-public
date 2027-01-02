import type { TemplateThemeOverrides } from './templates/types';

export type PaletteTone = 'light' | 'dark';
export type PaletteGroup = 'curated' | 'classic';

export interface ThemePreset {
  id: string;
  label: string;
  tone?: PaletteTone;
  group?: PaletteGroup;
  theme: Partial<TemplateThemeOverrides>;
}

export interface SemanticPaletteTokens {
  paper: string;
  coverPaper: string;
  surface: string;
  rule: string;
  hairline: string;
  muted: string;
  chrome: string;
  heading: string;
  body: string;
  accent: string;
  accentSoft: string;
  bold: string;
  highlight: string;
  h1: string;
  h2: string;
  h3: string;
  codeBg: string;
  codeText: string;
  codeKeyword: string;
  codeString: string;
  codeComment: string;
  codeNumber: string;
  codeFunction: string;
  codeOperator: string;
  imageBg: string;
}

export interface CodeSyntaxTokens {
  codeKeyword: string;
  codeString: string;
  codeComment: string;
  codeNumber: string;
  codeFunction: string;
  codeOperator: string;
}

export const DEFAULT_PALETTE_ID = 'template';

export const THEME_COLOR_KEYS = [
  'textColor',
  'backgroundColor',
  'accentColor',
  'boldColor',
  'highlightColor',
  'h1Color',
  'h2Color',
  'h3Color',
] as const;

export const DEFAULT_PALETTE: ThemePreset = {
  id: DEFAULT_PALETTE_ID,
  label: '默认配色',
  theme: {},
};

export const THEME_PRESETS: ThemePreset[] = [
  DEFAULT_PALETTE,
  {
    id: 'swiss-vermilion',
    label: '瑞士朱红',
    tone: 'light',
    group: 'curated',
    theme: {
      textColor: '#171a1f',
      backgroundColor: '#fafbfd',
      accentColor: '#c83e2b',
      boldColor: '#a42e1e',
      highlightColor: '#f6ddd7',
      h1Color: '#171a1f',
      h2Color: '#171a1f',
      h3Color: '#171a1f',
    },
  },
  {
    id: 'gallery-cobalt',
    label: '画廊钴蓝',
    tone: 'light',
    group: 'curated',
    theme: {
      textColor: '#18202c',
      backgroundColor: '#f4f6fa',
      accentColor: '#1e4dd8',
      boldColor: '#163aa6',
      highlightColor: '#dce6fa',
      h1Color: '#18202c',
      h2Color: '#18202c',
      h3Color: '#18202c',
    },
  },
  {
    id: 'stone-mist',
    label: '冷雾青石',
    tone: 'light',
    group: 'curated',
    theme: {
      textColor: '#1e2626',
      backgroundColor: '#f2f4f3',
      accentColor: '#285e6b',
      boldColor: '#1d4954',
      highlightColor: '#d5e5e8',
      h1Color: '#1e2626',
      h2Color: '#1e2626',
      h3Color: '#1e2626',
    },
  },
  {
    id: 'lichen-paper',
    label: '苔原灰绿',
    tone: 'light',
    group: 'curated',
    theme: {
      textColor: '#1d2720',
      backgroundColor: '#f3f5f0',
      accentColor: '#386641',
      boldColor: '#284d30',
      highlightColor: '#dce8d8',
      h1Color: '#1d2720',
      h2Color: '#1d2720',
      h3Color: '#1d2720',
    },
  },
  {
    id: 'apricot-sun',
    label: '晴日杏粉',
    tone: 'light',
    group: 'curated',
    theme: {
      textColor: '#2b2320',
      backgroundColor: '#fcf8f4',
      accentColor: '#b84a39',
      boldColor: '#96382a',
      highlightColor: '#f6dfd5',
      h1Color: '#2b2320',
      h2Color: '#2b2320',
      h3Color: '#2b2320',
    },
  },
  {
    id: 'espresso-ink',
    label: '深焙黑咖',
    tone: 'dark',
    group: 'curated',
    theme: {
      textColor: '#f2ebe3',
      backgroundColor: '#171311',
      accentColor: '#e08e5a',
      boldColor: '#f0a978',
      highlightColor: '#33251d',
      h1Color: '#f2ebe3',
      h2Color: '#f2ebe3',
      h3Color: '#f2ebe3',
    },
  },
  {
    id: 'pine-shadow',
    label: '松林墨绿',
    tone: 'dark',
    group: 'curated',
    theme: {
      textColor: '#e6f0ec',
      backgroundColor: '#101c18',
      accentColor: '#63b995',
      boldColor: '#82cfaf',
      highlightColor: '#1c342b',
      h1Color: '#e6f0ec',
      h2Color: '#e6f0ec',
      h3Color: '#e6f0ec',
    },
  },
  {
    id: 'prussian-deep',
    label: '普鲁士深蓝',
    tone: 'dark',
    group: 'curated',
    theme: {
      textColor: '#e7eef8',
      backgroundColor: '#0e1726',
      accentColor: '#6ea8fe',
      boldColor: '#93bffe',
      highlightColor: '#1b2d4a',
      h1Color: '#e7eef8',
      h2Color: '#e7eef8',
      h3Color: '#e7eef8',
    },
  },
  {
    id: 'charcoal-amber',
    label: '炭墨琥珀',
    tone: 'dark',
    group: 'curated',
    theme: {
      textColor: '#eceae4',
      backgroundColor: '#18191c',
      accentColor: '#e3a03b',
      boldColor: '#f0b960',
      highlightColor: '#332a1c',
      h1Color: '#eceae4',
      h2Color: '#eceae4',
      h3Color: '#eceae4',
    },
  },
  {
    id: 'fresh-cool',
    label: '清爽青灰',
    tone: 'light',
    group: 'classic',
    theme: {
      textColor: '#23262b',
      backgroundColor: '#f6f7f9',
      accentColor: '#315c67',
      boldColor: '#284d57',
      highlightColor: '#d9e8e7',
      h1Color: '#23262b',
      h2Color: '#23262b',
      h3Color: '#23262b',
    },
  },
  {
    id: 'warm-paper',
    label: '暖纸棕',
    tone: 'light',
    group: 'classic',
    theme: {
      textColor: '#3c362e',
      backgroundColor: '#fbf7ef',
      accentColor: '#a6532f',
      boldColor: '#8c4326',
      highlightColor: '#f0dfc8',
      h1Color: '#2f2a24',
      h2Color: '#2f2a24',
      h3Color: '#2f2a24',
    },
  },
  {
    id: 'jade-brief',
    label: '松绿简报',
    tone: 'light',
    group: 'classic',
    theme: {
      textColor: '#263a36',
      backgroundColor: '#f2f5f4',
      accentColor: '#2e6b5f',
      boldColor: '#1f5a4f',
      highlightColor: '#cfe4da',
      h1Color: '#17322d',
      h2Color: '#17322d',
      h3Color: '#17322d',
    },
  },
  {
    id: 'claude-cream',
    label: '奶油珊瑚',
    tone: 'light',
    group: 'classic',
    theme: {
      textColor: '#3d3d3a',
      backgroundColor: '#faf9f5',
      accentColor: '#cc785c',
      boldColor: '#b0573f',
      highlightColor: '#f0e4d8',
      h1Color: '#141413',
      h2Color: '#141413',
      h3Color: '#141413',
    },
  },
  {
    id: 'solarized-light',
    label: '日光纸',
    tone: 'light',
    group: 'classic',
    theme: {
      textColor: '#586e75',
      backgroundColor: '#fdf6e3',
      accentColor: '#268bd2',
      boldColor: '#cb4b16',
      highlightColor: '#eee8d5',
      h1Color: '#073642',
      h2Color: '#073642',
      h3Color: '#073642',
    },
  },
  {
    id: 'rose-pine-dawn',
    label: '玫瑰晨光',
    tone: 'light',
    group: 'classic',
    theme: {
      textColor: '#575279',
      backgroundColor: '#faf4ed',
      accentColor: '#d7827e',
      boldColor: '#b4637a',
      highlightColor: '#f2e9e1',
      h1Color: '#575279',
      h2Color: '#575279',
      h3Color: '#575279',
    },
  },
  {
    id: 'catppuccin-latte',
    label: '拿铁',
    tone: 'light',
    group: 'classic',
    theme: {
      textColor: '#4c4f69',
      backgroundColor: '#eff1f5',
      accentColor: '#7287fd',
      boldColor: '#8839ef',
      highlightColor: '#dce0e8',
      h1Color: '#4c4f69',
      h2Color: '#4c4f69',
      h3Color: '#4c4f69',
    },
  },
  {
    id: 'midnight-ink',
    label: '午夜墨',
    tone: 'dark',
    group: 'classic',
    theme: {
      textColor: '#e6edf3',
      backgroundColor: '#0d1117',
      accentColor: '#58a6ff',
      boldColor: '#79c0ff',
      highlightColor: '#1f2a3a',
      h1Color: '#e6edf3',
      h2Color: '#e6edf3',
      h3Color: '#e6edf3',
    },
  },
  {
    id: 'tokyo-night',
    label: '东京夜',
    tone: 'dark',
    group: 'classic',
    theme: {
      textColor: '#c0caf5',
      backgroundColor: '#1a1b26',
      accentColor: '#7aa2f7',
      boldColor: '#bb9af7',
      highlightColor: '#283457',
      h1Color: '#c0caf5',
      h2Color: '#c0caf5',
      h3Color: '#c0caf5',
    },
  },
  {
    id: 'gruvbox-dark',
    label: '复古夜',
    tone: 'dark',
    group: 'classic',
    theme: {
      textColor: '#ebdbb2',
      backgroundColor: '#282828',
      accentColor: '#fabd2f',
      boldColor: '#fb4934',
      highlightColor: '#3c3836',
      h1Color: '#ebdbb2',
      h2Color: '#ebdbb2',
      h3Color: '#ebdbb2',
    },
  },
  {
    id: 'catppuccin-mocha',
    label: '摩卡',
    tone: 'dark',
    group: 'classic',
    theme: {
      textColor: '#cdd6f4',
      backgroundColor: '#1e1e2e',
      accentColor: '#cba6f7',
      boldColor: '#f38ba8',
      highlightColor: '#313244',
      h1Color: '#cdd6f4',
      h2Color: '#cdd6f4',
      h3Color: '#cdd6f4',
    },
  },
  {
    id: 'nord-night',
    label: '北境夜',
    tone: 'dark',
    group: 'classic',
    theme: {
      textColor: '#eceff4',
      backgroundColor: '#2e3440',
      accentColor: '#88c0d0',
      boldColor: '#81a1c1',
      highlightColor: '#3b4252',
      h1Color: '#eceff4',
      h2Color: '#eceff4',
      h3Color: '#eceff4',
    },
  },
  {
    id: 'solarized-dark',
    label: '深日光',
    tone: 'dark',
    group: 'classic',
    theme: {
      textColor: '#93a1a1',
      backgroundColor: '#002b36',
      accentColor: '#2aa198',
      boldColor: '#cb4b16',
      highlightColor: '#073642',
      h1Color: '#93a1a1',
      h2Color: '#93a1a1',
      h3Color: '#93a1a1',
    },
  },
  {
    id: 'ntr-default',
    label: '深夜备忘 (深)',
    tone: 'dark',
    group: 'classic',
    theme: { textColor: '#f2f2f7', backgroundColor: '#1c1c1e', accentColor: '#0a84ff', boldColor: '#0a84ff', highlightColor: '#183656', h1Color: '#f2f2f7', h2Color: '#f2f2f7', h3Color: '#f2f2f7' },
  },
  {
    id: 'ntr-minimal',
    label: '极简白',
    tone: 'light',
    group: 'classic',
    theme: { textColor: '#333333', backgroundColor: '#ffffff', accentColor: '#6c9eb8', boldColor: '#4a4a4a', highlightColor: '#dae7ed', h1Color: '#333333', h2Color: '#333333', h3Color: '#333333' },
  },
  {
    id: 'ntr-elegant',
    label: '优雅紫黑 (深)',
    tone: 'dark',
    group: 'classic',
    theme: { textColor: '#c4b8dd', backgroundColor: '#1a1721', accentColor: '#b490ff', boldColor: '#b490ff', highlightColor: '#413559', h1Color: '#e2d9f3', h2Color: '#e2d9f3', h3Color: '#e2d9f3' },
  },
  {
    id: 'ntr-cyber',
    label: '赛博朋克',
    tone: 'light',
    group: 'classic',
    theme: { textColor: '#333333', backgroundColor: '#ffffff', accentColor: '#00ffaa', boldColor: '#ff00ff', highlightColor: '#bfffea', h1Color: '#ff00ff', h2Color: '#ff00ff', h3Color: '#ff00ff' },
  },
  {
    id: 'ntr-forest',
    label: '森林清晨 (深)',
    tone: 'dark',
    group: 'classic',
    theme: { textColor: '#e8f5e9', backgroundColor: '#1a2420', accentColor: '#2ecc71', boldColor: '#2ecc71', highlightColor: '#1f4e34', h1Color: '#2ecc71', h2Color: '#2ecc71', h3Color: '#2ecc71' },
  },
  {
    id: 'ntr-ocean',
    label: '深海之境 (深)',
    tone: 'dark',
    group: 'classic',
    theme: { textColor: '#e6f7ff', backgroundColor: '#0a192f', accentColor: '#40a9ff', boldColor: '#40a9ff', highlightColor: '#183d63', h1Color: '#40a9ff', h2Color: '#40a9ff', h3Color: '#40a9ff' },
  },
  {
    id: 'ntr-sakura',
    label: '樱花飞舞 (深)',
    tone: 'dark',
    group: 'classic',
    theme: { textColor: '#fff5f7', backgroundColor: '#1f1a1d', accentColor: '#ff69b4', boldColor: '#ff69b4', highlightColor: '#572e43', h1Color: '#ffb6c1', h2Color: '#ffb6c1', h3Color: '#ffb6c1' },
  },
  {
    id: 'ntr-starry',
    label: '星空梦境 (深)',
    tone: 'dark',
    group: 'classic',
    theme: { textColor: '#f0e6ff', backgroundColor: '#0d0f1a', accentColor: '#9b59b6', boldColor: '#9b59b6', highlightColor: '#312241', h1Color: '#9370db', h2Color: '#9370db', h3Color: '#9370db' },
  },
  {
    id: 'ntr-yueling',
    label: '悦灵雅棕 (深)',
    tone: 'dark',
    group: 'classic',
    theme: { textColor: '#ffffff', backgroundColor: '#1c1c1e', accentColor: '#c57512', boldColor: '#c57512', highlightColor: '#46321b', h1Color: '#f2f2f7', h2Color: '#f2f2f7', h3Color: '#f2f2f7' },
  },
];

export function getPalette(id: string | undefined): ThemePreset | undefined {
  return THEME_PRESETS.find((preset) => preset.id === id);
}

export function applyThemePreset(
  settings: { paletteId?: string; theme: TemplateThemeOverrides },
  preset: ThemePreset
): void {
  for (const key of THEME_COLOR_KEYS) {
    (settings.theme as unknown as Record<string, string>)[key] = '';
  }
  Object.assign(settings.theme, preset.theme);
  settings.paletteId = preset.id;
}

type RgbTuple = [number, number, number];

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function parseColorToRgb(input: string | undefined): RgbTuple | null {
  if (!input) return null;
  const raw = input.trim();
  if (!raw) return null;

  const hexMatch = raw.match(/^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hexMatch) {
    const hex = hexMatch[1];
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
      ];
    }
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }

  const rgbMatch = raw.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*[\d.]+)?\s*\)$/i
  );
  if (rgbMatch) {
    return [
      clampChannel(Number(rgbMatch[1])),
      clampChannel(Number(rgbMatch[2])),
      clampChannel(Number(rgbMatch[3])),
    ];
  }

  return null;
}

function toHex(r: number, g: number, b: number): string {
  const part = (n: number) => clampChannel(n).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

function normalizeHex(color: string | undefined): string | null {
  const rgb = parseColorToRgb(color);
  return rgb ? toHex(rgb[0], rgb[1], rgb[2]) : null;
}

function mixHex(hexA: string, hexB: string, weightB: number): string {
  const a = parseColorToRgb(hexA);
  const b = parseColorToRgb(hexB);
  if (!a && !b) return '#000000';
  if (!a) return toHex(b![0], b![1], b![2]);
  if (!b) return toHex(a[0], a[1], a[2]);
  const t = Math.max(0, Math.min(1, weightB));
  return toHex(
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
  );
}

export function relativeLuminance(hex: string): number {
  const rgb = parseColorToRgb(hex);
  if (!rgb) return 0;
  const linearize = (channel: number): number => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * linearize(rgb[0]) +
    0.7152 * linearize(rgb[1]) +
    0.0722 * linearize(rgb[2])
  );
}

export function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function ensureContrast(
  candidateHex: string,
  bgHex: string,
  anchorHex: string,
  minRatio: number
): string {
  if (contrastRatio(candidateHex, bgHex) >= minRatio) {
    return candidateHex;
  }

  let start = candidateHex;
  let target = anchorHex;
  if (contrastRatio(target, bgHex) < minRatio) {
    const whiteRatio = contrastRatio('#ffffff', bgHex);
    const blackRatio = contrastRatio('#000000', bgHex);
    target = whiteRatio >= blackRatio ? '#ffffff' : '#000000';
    if (contrastRatio(anchorHex, bgHex) > contrastRatio(start, bgHex)) {
      start = anchorHex;
    }
  }

  let low = 0;
  let high = 1;
  let best = target;
  for (let i = 0; i < 14; i++) {
    const mid = (low + high) / 2;
    const mixed = mixHex(start, target, mid);
    if (contrastRatio(mixed, bgHex) >= minRatio) {
      best = mixed;
      high = mid;
    } else {
      low = mid;
    }
  }
  return best;
}

const DEFAULT_LIGHT_PAPER = '#fafbfd';
const DEFAULT_DARK_PAPER = '#16181d';
const DEFAULT_LIGHT_INK = '#171a1f';
const DEFAULT_DARK_INK = '#eceae4';

export function deriveCodeSyntaxTokens(
  codeBg: string,
  codeText: string,
  accent: string
): CodeSyntaxTokens {
  const darkSurface = templateTone(codeBg) === 'dark';
  const keywordBase = mixHex(accent, darkSurface ? '#c792ea' : '#7c3aed', 0.35);
  const stringBase = mixHex(darkSurface ? '#7ee787' : '#1b7f4b', accent, 0.14);
  const commentBase = mixHex(codeText, codeBg, darkSurface ? 0.38 : 0.36);
  const numberBase = mixHex(darkSurface ? '#f2a65a' : '#b45309', accent, 0.16);
  const functionBase = mixHex(darkSurface ? '#79c0ff' : '#1d5bbf', accent, 0.16);
  const operatorBase = mixHex(codeText, accent, 0.32);

  return {
    codeKeyword: ensureContrast(keywordBase, codeBg, codeText, 4.5),
    codeString: ensureContrast(stringBase, codeBg, codeText, 4.5),
    codeComment: ensureContrast(commentBase, codeBg, codeText, 4.5),
    codeNumber: ensureContrast(numberBase, codeBg, codeText, 4.5),
    codeFunction: ensureContrast(functionBase, codeBg, codeText, 4.5),
    codeOperator: ensureContrast(operatorBase, codeBg, codeText, 4.5),
  };
}

// Both rasterizers need concrete colors to match the Shadow DOM preview.
export function deriveSemanticTokens(
  theme: Partial<TemplateThemeOverrides>,
  fallbackPaper?: string
): SemanticPaletteTokens {
  const explicitPaper = normalizeHex(theme.backgroundColor);
  const fallback = normalizeHex(fallbackPaper);
  const explicitText = normalizeHex(theme.textColor);

  const paper =
    explicitPaper ??
    fallback ??
    (explicitText && templateTone(explicitText) === 'light'
      ? DEFAULT_DARK_PAPER
      : DEFAULT_LIGHT_PAPER);

  const isDark = templateTone(paper) === 'dark';
  const body = explicitText ?? (isDark ? DEFAULT_DARK_INK : DEFAULT_LIGHT_INK);
  const heading = normalizeHex(theme.h1Color) ?? body;
  const h1 = normalizeHex(theme.h1Color) ?? heading;
  const h2 = normalizeHex(theme.h2Color) ?? heading;
  const h3 = normalizeHex(theme.h3Color) ?? heading;
  const accent = normalizeHex(theme.accentColor) ?? body;
  const bold = normalizeHex(theme.boldColor) ?? accent;

  const accentSoft =
    accent === paper
      ? mixHex(paper, body, isDark ? 0.16 : 0.14)
      : mixHex(paper, accent, isDark ? 0.18 : 0.16);

  const highlight =
    normalizeHex(theme.highlightColor) ??
    (accent === paper
      ? mixHex(paper, body, isDark ? 0.22 : 0.16)
      : mixHex(paper, accent, isDark ? 0.22 : 0.18));

  const coverPaper = mixHex(paper, accent, isDark ? 0.05 : 0.035);
  const surface = mixHex(
    mixHex(paper, body, isDark ? 0.075 : 0.04),
    accent,
    isDark ? 0.03 : 0.025
  );
  const hairline = mixHex(paper, body, isDark ? 0.16 : 0.12);
  const rule = mixHex(paper, body, isDark ? 0.26 : 0.22);

  const mutedBase = mixHex(body, paper, isDark ? 0.32 : 0.34);
  const muted = ensureContrast(mutedBase, paper, body, 4.6);

  const chromeBase = mixHex(
    mixHex(body, paper, isDark ? 0.38 : 0.4),
    accent,
    0.08
  );
  const chrome = ensureContrast(chromeBase, paper, body, 4.5);

  const codeBg = mixHex(
    mixHex(paper, body, isDark ? 0.07 : 0.055),
    accent,
    isDark ? 0.02 : 0.02
  );
  const codeText = ensureContrast(
    mixHex(body, accent, 0.08),
    codeBg,
    body,
    7.0
  );
  const codeSyntax = deriveCodeSyntaxTokens(codeBg, codeText, accent);
  const imageBg = mixHex(paper, body, isDark ? 0.05 : 0.04);

  return {
    paper,
    coverPaper,
    surface,
    rule,
    hairline,
    muted,
    chrome,
    heading,
    body,
    accent,
    accentSoft,
    bold,
    highlight,
    h1,
    h2,
    h3,
    codeBg,
    codeText,
    ...codeSyntax,
    imageBg,
  };
}

export function resolveTemplateSemanticTokens(template: { styles: string; backgroundColor?: string }, theme: Partial<TemplateThemeOverrides> = {}): SemanticPaletteTokens {
  const parsed: Record<string, string> = {};
  for (const key of ['paper','body','heading','accent','strong-color','highlight-color']) {
    const m = template.styles.match(new RegExp(`--${key}\\s*:\\s*(#[0-9a-fA-F]{6})`));
    if (m) parsed[key] = m[1];
  }
  const filteredTheme: Partial<TemplateThemeOverrides> = {};
  for (const [key, value] of Object.entries(theme)) {
    if (key === 'spacing' && typeof value === 'number') {
      (filteredTheme as Record<string, unknown>)[key] = value;
    } else if (typeof value === 'string' && value.trim().length > 0) {
      (filteredTheme as Record<string, unknown>)[key] = value;
    }
  }
  return deriveSemanticTokens({ backgroundColor: parsed.paper || template.backgroundColor, textColor: parsed.body, h1Color: parsed.heading, accentColor: parsed.accent, boldColor: parsed['strong-color'], highlightColor: parsed['highlight-color'], ...filteredTheme });
}

export function templateTone(background: string): PaletteTone {
  const rgb = parseColorToRgb(background);
  if (!rgb) return 'light';
  const [r, g, b] = rgb;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.55 ? 'dark' : 'light';
}
