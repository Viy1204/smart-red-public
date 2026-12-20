import type { SmartRedSettings } from './settings';
import type { TemplateThemeOverrides } from './templates/types';
import { THEME_COLOR_KEYS } from './palettes';

// These templates carry a complete palette and type pairing. The global
// custom theme is ignored for them so the design stays recognizable; font
// size, chrome size and paragraph spacing still follow the shared controls.
const OWN_PALETTE_TEMPLATES = new Set([
  'swiss-gallery',
  'chromatic-poster',
  'ink-editorial',
  'data-brief',
  'letter',
  'dossier',
]);

export function usesOwnPalette(templateId: string | undefined): boolean {
  return !!templateId && OWN_PALETTE_TEMPLATES.has(templateId);
}

function paletteColors(theme: Partial<TemplateThemeOverrides>): Partial<TemplateThemeOverrides> {
  const colors: Partial<TemplateThemeOverrides> = {};
  for (const key of THEME_COLOR_KEYS) {
    const value = theme[key];
    if (value) (colors as unknown as Record<string, string>)[key] = value;
  }
  return colors;
}

export type ReadingRhythmId = 'longform' | 'editorial' | 'airy';

export interface ReadingRhythmPreset {
  id: ReadingRhythmId;
  label: string;
  desc: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number; // em
  paragraphGap: number;  // px
  sidePadding: number;   // px
}

export const READING_RHYTHMS: ReadingRhythmPreset[] = [
  {
    id: 'longform',
    label: '长文精读',
    desc: '26 字/行 · 干货表格',
    fontSize: 35,
    lineHeight: 1.65,
    letterSpacing: 0.01,
    paragraphGap: 26,
    sidePadding: 84,
  },
  {
    id: 'editorial',
    label: '观点海报',
    desc: '23 字/行 · 推荐默认',
    fontSize: 38,
    lineHeight: 1.62,
    letterSpacing: 0.015,
    paragraphGap: 34,
    sidePadding: 92,
  },
  {
    id: 'airy',
    label: '极简留白',
    desc: '高行距 · 刊物呼吸感',
    fontSize: 36,
    lineHeight: 1.8,
    letterSpacing: 0.025,
    paragraphGap: 40,
    sidePadding: 112,
  },
];

export function getReadingRhythm(id: ReadingRhythmId): ReadingRhythmPreset {
  return READING_RHYTHMS.find((preset) => preset.id === id) ?? READING_RHYTHMS[1];
}

export function applyReadingRhythm(
  settings: SmartRedSettings,
  id: ReadingRhythmId
): SmartRedSettings {
  const preset = getReadingRhythm(id);
  return {
    ...settings,
    fontSize: preset.fontSize,
    sidePadding: preset.sidePadding,
    activePresetId: undefined,
    theme: {
      ...settings.theme,
      spacing: preset.paragraphGap,
      lineHeight: preset.lineHeight,
      letterSpacing: preset.letterSpacing,
    },
  };
}

const approxEqual = (a: number | undefined, b: number): boolean =>
  typeof a === 'number' && Number.isFinite(a) && Math.abs(a - b) <= 0.001;

export function detectReadingRhythm(settings: SmartRedSettings): ReadingRhythmId | null {
  const theme = settings.theme;
  for (const preset of READING_RHYTHMS) {
    if (
      approxEqual(settings.fontSize, preset.fontSize) &&
      approxEqual(settings.sidePadding, preset.sidePadding) &&
      approxEqual(theme?.spacing, preset.paragraphGap) &&
      approxEqual(theme?.lineHeight, preset.lineHeight) &&
      approxEqual(theme?.letterSpacing, preset.letterSpacing)
    ) {
      return preset.id;
    }
  }
  return null;
}

export function getActiveTypography(settings: SmartRedSettings): {
  fontSize: number;
  chromeFontSize: number;
  theme: Partial<TemplateThemeOverrides>;
} {
  const paletteChosen = !!settings.paletteId && settings.paletteId !== 'template';
  if (usesOwnPalette(settings.template)) {
    const theme: Partial<TemplateThemeOverrides> = {
      spacing: settings.theme.spacing,
      ...(paletteChosen ? paletteColors(settings.theme) : {}),
    };
    if (settings.theme.lineHeight !== undefined) {
      theme.lineHeight = settings.theme.lineHeight;
    }
    if (settings.theme.letterSpacing !== undefined) {
      theme.letterSpacing = settings.theme.letterSpacing;
    }
    return {
      fontSize: settings.fontSize,
      chromeFontSize: settings.chromeFontSize,
      theme,
    };
  }
  return { fontSize: settings.fontSize, chromeFontSize: settings.chromeFontSize, theme: settings.theme };
}

export function scaledHeadingSizes(fontSize: number): number[] {
  const round = (size: number) => Math.round(size / 2) * 2;
  const sizes = [
    round(fontSize * 1.55),
    round(fontSize * 1.3),
    round(fontSize * 1.15),
    round(fontSize * 1.05),
  ];
  for (let index = 1; index < sizes.length; index += 1) {
    sizes[index] = Math.min(sizes[index], sizes[index - 1] - 4);
  }
  return sizes;
}
