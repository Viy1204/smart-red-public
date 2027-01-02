import { deriveSemanticTokens } from '../src/palettes';
import { cardColorProperties } from '../src/template-renderer';
import type { TemplateThemeOverrides } from '../src/templates/types';

function parseHex(hex: string | undefined): [number, number, number] | null {
  const clean = (hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

function relativeLuminance(rgb: [number, number, number]): number {
  const lin = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function mixHex(
  baseHex: string,
  targetHex: string,
  weightTarget: number,
): string {
  const a = parseHex(baseHex) ?? [250, 251, 253];
  const b = parseHex(targetHex) ?? [20, 23, 29];
  const w = Math.max(0, Math.min(1, weightTarget));
  const r = Math.round(a[0] * (1 - w) + b[0] * w);
  const gVal = Math.round(a[1] * (1 - w) + b[1] * w);
  const bl = Math.round(a[2] * (1 - w) + b[2] * w);
  return (
    '#' + [r, gVal, bl].map((v) => v.toString(16).padStart(2, '0')).join('')
  );
}

function deriveSemanticTokensInline(
  theme: Partial<TemplateThemeOverrides>,
  fallbackBg = '#FAFBFD',
): Record<string, string> {
  const paper = theme.backgroundColor || fallbackBg;
  const paperRgb = parseHex(paper) ?? [250, 251, 253];
  const isDark = relativeLuminance(paperRgb) < 0.22;
  const body = theme.textColor || (isDark ? '#F0ECE4' : '#181C24');
  const accent = theme.accentColor || (isDark ? '#DDA15E' : '#C83E2B');
  const strong =
    theme.boldColor ||
    (isDark ? mixHex(body, accent, 0.35) : mixHex(body, accent, 0.28));
  const highlight =
    theme.highlightColor || mixHex(paper, accent, isDark ? 0.24 : 0.16);
  const heading = theme.h1Color || body;

  return {
    '--paper': paper,
    '--cover-paper': isDark
      ? mixHex(paper, accent, 0.1)
      : mixHex(paper, accent, 0.08),
    '--body': body,
    '--heading': heading,
    '--quote': mixHex(body, accent, 0.18),
    '--quote-bg': isDark
      ? mixHex(paper, body, 0.065)
      : mixHex(paper, accent, 0.055),
    '--rule': isDark ? mixHex(paper, body, 0.22) : mixHex(paper, body, 0.18),
    '--hairline': isDark
      ? mixHex(paper, body, 0.14)
      : mixHex(paper, body, 0.12),
    '--muted': mixHex(body, paper, isDark ? 0.32 : 0.36),
    '--chrome': mixHex(body, paper, isDark ? 0.28 : 0.34),
    '--accent': accent,
    '--accent-soft': mixHex(paper, accent, isDark ? 0.26 : 0.18),
    '--strong-color': strong,
    '--highlight-color': highlight,
    '--table-head': isDark
      ? mixHex(paper, accent, 0.14)
      : mixHex(paper, accent, 0.09),
    '--inline-code-bg': isDark
      ? mixHex(paper, body, 0.09)
      : mixHex(paper, accent, 0.08),
    '--code-bg': isDark
      ? mixHex(paper, '#000000', 0.35)
      : mixHex(body, paper, 0.06),
    '--code': isDark ? body : paper,
    '--image-bg': isDark
      ? mixHex(paper, body, 0.08)
      : mixHex(paper, body, 0.06),
    '--h1-color': theme.h1Color || heading,
    '--h2-color': theme.h2Color || heading,
    '--h3-color': theme.h3Color || heading,
  };
}

export function resolveSemanticTokens(
  theme: Partial<TemplateThemeOverrides>,
  fallbackBg: string | undefined,
  onFallback: () => void,
  derive = deriveSemanticTokens,
): Record<string, string> {
  try {
    const tokens = cardColorProperties(derive(theme, fallbackBg));
    if (
      Object.values(tokens).every(
        (value) => typeof value === 'string' && value.trim(),
      )
    )
      return tokens;
  } catch {
    onFallback();
    return deriveSemanticTokensInline(theme, fallbackBg);
  }
  onFallback();
  return deriveSemanticTokensInline(theme, fallbackBg);
}
