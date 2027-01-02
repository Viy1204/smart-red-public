import type { SmartRedSettings } from './settings';
import type { TemplateId } from './templates/utils';
import type { CoverLayoutSetting } from './templates/types';
import { DEFAULT_PALETTE, getPalette, applyThemePreset } from './palettes';
import { getTemplate } from './templates/gallery';

export interface BrandPresetSnapshot {
  template: TemplateId;
  paletteId: string;
  fontSize: number;
  chromeFontSize: number;
  sidePadding: number;
  fontFamily: string;
  coverEnabled: boolean;
  coverLayout: CoverLayoutSetting;
  showHeader: boolean;
  showFooter: boolean;
  spacing?: number;
  lineHeight?: number;
  letterSpacing?: number;
}

export interface BrandPreset {
  id: string;
  name: string;
  snapshot: BrandPresetSnapshot;
}

export const DEFAULT_BRAND_PRESETS: BrandPreset[] = [
  {
    id: 'ai-deep-column',
    name: 'AI 深度专栏',
    snapshot: {
      template: 'swiss-gallery',
      paletteId: 'swiss-vermilion',
      fontSize: 30,
      chromeFontSize: 20,
      sidePadding: 76,
      fontFamily: '',
      coverEnabled: true,
      coverLayout: 'classic',
      showHeader: true,
      showFooter: true,
    },
  },
  {
    id: 'forest-weekly',
    name: '森绿周刊',
    snapshot: {
      template: 'chromatic-poster',
      paletteId: 'template',
      fontSize: 30,
      chromeFontSize: 20,
      sidePadding: 76,
      fontFamily: '',
      coverEnabled: true,
      coverLayout: 'poster',
      showHeader: true,
      showFooter: true,
    },
  },
  {
    id: 'ink-essays',
    name: '深墨随笔',
    snapshot: {
      template: 'ink-editorial',
      paletteId: 'charcoal-amber',
      fontSize: 29,
      chromeFontSize: 20,
      sidePadding: 80,
      fontFamily: '',
      coverEnabled: true,
      coverLayout: 'split',
      showHeader: true,
      showFooter: true,
    },
  },
];

const COVER_LAYOUT_LABELS: Record<CoverLayoutSetting, string> = {
  auto: '自动',
  classic: '居中',
  poster: '海报',
  split: '分割',
};

const slug = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'preset';

export function cloneDefaultBrandPresets(): BrandPreset[] {
  return DEFAULT_BRAND_PRESETS.map((preset) => ({
    id: preset.id,
    name: preset.name,
    snapshot: { ...preset.snapshot },
  }));
}

export function getPresetAccentColor(preset: BrandPreset): string {
  const palette = getPalette(preset.snapshot.paletteId);
  if (palette && palette.id !== 'template' && palette.theme.accentColor) {
    return palette.theme.accentColor;
  }
  const tpl = getTemplate(preset.snapshot.template);
  const accentMatch = tpl.styles.match(/--accent\s*:\s*(#[0-9a-fA-F]{6})/);
  return accentMatch ? accentMatch[1] : tpl.backgroundColor;
}

export function formatPresetRecipe(preset: BrandPreset): string {
  const tpl = getTemplate(preset.snapshot.template);
  const palette = getPalette(preset.snapshot.paletteId);
  const paletteLabel =
    palette && palette.id !== 'template' ? palette.label : '默认配色';
  const layoutLabel =
    COVER_LAYOUT_LABELS[preset.snapshot.coverLayout || 'auto'] || '居中';
  const size = preset.snapshot.fontSize || 30;
  return `${tpl.displayName} · ${paletteLabel} · ${layoutLabel} · ${size}px`;
}

export function captureBrandPreset(
  name: string,
  settings: SmartRedSettings,
  id?: string,
): BrandPreset {
  const snapshot: BrandPresetSnapshot = {
    template: settings.template,
    paletteId: settings.paletteId,
    fontSize: settings.fontSize,
    chromeFontSize: settings.chromeFontSize,
    sidePadding: settings.sidePadding,
    fontFamily: settings.theme.fontFamily,
    coverEnabled: settings.cover.enabled,
    coverLayout: settings.cover.layout || 'auto',
    showHeader: settings.user.showHeader,
    showFooter: settings.user.showFooter,
  };
  if (
    typeof settings.theme.spacing === 'number' &&
    Number.isFinite(settings.theme.spacing)
  ) {
    snapshot.spacing = settings.theme.spacing;
  }
  if (
    typeof settings.theme.lineHeight === 'number' &&
    Number.isFinite(settings.theme.lineHeight)
  ) {
    snapshot.lineHeight = settings.theme.lineHeight;
  }
  if (
    typeof settings.theme.letterSpacing === 'number' &&
    Number.isFinite(settings.theme.letterSpacing)
  ) {
    snapshot.letterSpacing = settings.theme.letterSpacing;
  }
  return {
    id: id?.trim() || `${slug(name)}-${Math.random().toString(36).slice(2, 8)}`,
    name: name.trim(),
    snapshot,
  };
}

export function applyBrandPreset(
  settings: SmartRedSettings,
  preset: BrandPreset,
): SmartRedSettings {
  const result = structuredClone(settings);
  const p = preset.snapshot;
  result.template = p.template;
  result.fontSize = p.fontSize;
  result.chromeFontSize = p.chromeFontSize;
  result.sidePadding = p.sidePadding;
  result.theme.fontFamily = p.fontFamily;
  if (typeof p.spacing === 'number' && Number.isFinite(p.spacing)) {
    result.theme.spacing = p.spacing;
  }
  if (typeof p.lineHeight === 'number' && Number.isFinite(p.lineHeight)) {
    result.theme.lineHeight = p.lineHeight;
  } else {
    delete result.theme.lineHeight;
  }
  if (typeof p.letterSpacing === 'number' && Number.isFinite(p.letterSpacing)) {
    result.theme.letterSpacing = p.letterSpacing;
  } else {
    delete result.theme.letterSpacing;
  }
  result.cover.enabled = p.coverEnabled;
  result.cover.layout = p.coverLayout;
  result.user.showHeader = p.showHeader;
  result.user.showFooter = p.showFooter;
  applyThemePreset(
    result,
    p.paletteId === 'template'
      ? DEFAULT_PALETTE
      : getPalette(p.paletteId) || DEFAULT_PALETTE,
  );
  return result;
}

export function upsertBrandPreset(
  list: BrandPreset[],
  preset: BrandPreset,
): BrandPreset[] {
  const index = list.findIndex((item) => item.id === preset.id);
  if (index < 0) return [...list, preset];
  const result = [...list];
  result[index] = preset;
  return result;
}

export function deleteBrandPreset(
  list: BrandPreset[],
  id: string,
): BrandPreset[] {
  return list.filter((item) => item.id !== id);
}

export function findPresetByName(
  list: BrandPreset[],
  name: string | undefined,
): BrandPreset | undefined {
  if (!name) return undefined;
  const normalized = name.trim().toLowerCase();
  return list.find((item) => item.name.trim().toLowerCase() === normalized);
}

export function normalizeBrandPresets(raw: unknown): BrandPreset[] {
  if (!Array.isArray(raw)) return [];
  const layouts: CoverLayoutSetting[] = ['classic', 'poster', 'split', 'auto'];
  return raw.flatMap((item: unknown) => {
    if (!item || typeof item !== 'object') return [];
    const rec = item as Record<string, unknown>;
    if (
      typeof rec.id !== 'string' ||
      typeof rec.name !== 'string' ||
      !rec.snapshot ||
      typeof rec.snapshot !== 'object'
    ) {
      return [];
    }
    const p = rec.snapshot as Record<string, unknown>;
    if (typeof p.template !== 'string' || typeof p.paletteId !== 'string')
      return [];
    const rawLayout = p.coverLayout;
    const layout: CoverLayoutSetting =
      typeof rawLayout === 'string' &&
      layouts.includes(rawLayout as CoverLayoutSetting)
        ? (rawLayout as CoverLayoutSetting)
        : 'auto';
    const snapshot: BrandPresetSnapshot = {
      template: p.template as TemplateId,
      paletteId: p.paletteId,
      fontSize: Number(p.fontSize) || 30,
      chromeFontSize: Number(p.chromeFontSize) || 20,
      sidePadding: Number(p.sidePadding) || 0,
      fontFamily: typeof p.fontFamily === 'string' ? p.fontFamily : '',
      coverEnabled: p.coverEnabled !== false,
      coverLayout: layout,
      showHeader: p.showHeader !== false,
      showFooter: p.showFooter !== false,
    };
    if (typeof p.spacing === 'number' && Number.isFinite(p.spacing)) {
      snapshot.spacing = p.spacing;
    }
    if (typeof p.lineHeight === 'number' && Number.isFinite(p.lineHeight)) {
      snapshot.lineHeight = p.lineHeight;
    }
    if (
      typeof p.letterSpacing === 'number' &&
      Number.isFinite(p.letterSpacing)
    ) {
      snapshot.letterSpacing = p.letterSpacing;
    }
    return [
      {
        id: rec.id.trim(),
        name: rec.name.trim(),
        snapshot,
      },
    ];
  });
}
