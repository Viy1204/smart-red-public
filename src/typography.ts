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

export function getActiveTypography(settings: SmartRedSettings): {
  fontSize: number;
  chromeFontSize: number;
  theme: Partial<TemplateThemeOverrides>;
} {
  const paletteChosen = !!settings.paletteId && settings.paletteId !== 'template';
  if (usesOwnPalette(settings.template)) {
    return {
      fontSize: settings.fontSize,
      chromeFontSize: settings.chromeFontSize,
      theme: {
        spacing: settings.theme.spacing,
        ...(paletteChosen ? paletteColors(settings.theme) : {}),
      },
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
