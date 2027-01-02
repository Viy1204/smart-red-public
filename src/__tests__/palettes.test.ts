import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_PALETTE,
  THEME_PRESETS,
  applyThemePreset,
  contrastRatio,
  deriveSemanticTokens,
  getPalette,
  relativeLuminance,
  templateTone,
  type SemanticPaletteTokens,
} from '../palettes';

const CURATED_IDS = [
  'swiss-vermilion',
  'gallery-cobalt',
  'stone-mist',
  'lichen-paper',
  'apricot-sun',
  'espresso-ink',
  'pine-shadow',
  'prussian-deep',
  'charcoal-amber',
] as const;

const CLASSIC_PRESET_SNAPSHOT: ReadonlyArray<{
  id: string;
  label: string;
  tone: 'light' | 'dark';
  backgroundColor: string;
  textColor: string;
  accentColor: string;
}> = [
  {
    id: 'fresh-cool',
    label: '清爽青灰',
    tone: 'light',
    backgroundColor: '#f6f7f9',
    textColor: '#23262b',
    accentColor: '#315c67',
  },
  {
    id: 'warm-paper',
    label: '暖纸棕',
    tone: 'light',
    backgroundColor: '#fbf7ef',
    textColor: '#3c362e',
    accentColor: '#a6532f',
  },
  {
    id: 'jade-brief',
    label: '松绿简报',
    tone: 'light',
    backgroundColor: '#f2f5f4',
    textColor: '#263a36',
    accentColor: '#2e6b5f',
  },
  {
    id: 'claude-cream',
    label: '奶油珊瑚',
    tone: 'light',
    backgroundColor: '#faf9f5',
    textColor: '#3d3d3a',
    accentColor: '#cc785c',
  },
  {
    id: 'solarized-light',
    label: '日光纸',
    tone: 'light',
    backgroundColor: '#fdf6e3',
    textColor: '#586e75',
    accentColor: '#268bd2',
  },
  {
    id: 'rose-pine-dawn',
    label: '玫瑰晨光',
    tone: 'light',
    backgroundColor: '#faf4ed',
    textColor: '#575279',
    accentColor: '#d7827e',
  },
  {
    id: 'catppuccin-latte',
    label: '拿铁',
    tone: 'light',
    backgroundColor: '#eff1f5',
    textColor: '#4c4f69',
    accentColor: '#7287fd',
  },
  {
    id: 'midnight-ink',
    label: '午夜墨',
    tone: 'dark',
    backgroundColor: '#0d1117',
    textColor: '#e6edf3',
    accentColor: '#58a6ff',
  },
  {
    id: 'tokyo-night',
    label: '东京夜',
    tone: 'dark',
    backgroundColor: '#1a1b26',
    textColor: '#c0caf5',
    accentColor: '#7aa2f7',
  },
  {
    id: 'gruvbox-dark',
    label: '复古夜',
    tone: 'dark',
    backgroundColor: '#282828',
    textColor: '#ebdbb2',
    accentColor: '#fabd2f',
  },
  {
    id: 'catppuccin-mocha',
    label: '摩卡',
    tone: 'dark',
    backgroundColor: '#1e1e2e',
    textColor: '#cdd6f4',
    accentColor: '#cba6f7',
  },
  {
    id: 'nord-night',
    label: '北境夜',
    tone: 'dark',
    backgroundColor: '#2e3440',
    textColor: '#eceff4',
    accentColor: '#88c0d0',
  },
  {
    id: 'solarized-dark',
    label: '深日光',
    tone: 'dark',
    backgroundColor: '#002b36',
    textColor: '#93a1a1',
    accentColor: '#2aa198',
  },
  {
    id: 'ntr-default',
    label: '深夜备忘 (深)',
    tone: 'dark',
    backgroundColor: '#1c1c1e',
    textColor: '#f2f2f7',
    accentColor: '#0a84ff',
  },
  {
    id: 'ntr-minimal',
    label: '极简白',
    tone: 'light',
    backgroundColor: '#ffffff',
    textColor: '#333333',
    accentColor: '#6c9eb8',
  },
  {
    id: 'ntr-elegant',
    label: '优雅紫黑 (深)',
    tone: 'dark',
    backgroundColor: '#1a1721',
    textColor: '#c4b8dd',
    accentColor: '#b490ff',
  },
  {
    id: 'ntr-cyber',
    label: '赛博朋克',
    tone: 'light',
    backgroundColor: '#ffffff',
    textColor: '#333333',
    accentColor: '#00ffaa',
  },
  {
    id: 'ntr-forest',
    label: '森林清晨 (深)',
    tone: 'dark',
    backgroundColor: '#1a2420',
    textColor: '#e8f5e9',
    accentColor: '#2ecc71',
  },
  {
    id: 'ntr-ocean',
    label: '深海之境 (深)',
    tone: 'dark',
    backgroundColor: '#0a192f',
    textColor: '#e6f7ff',
    accentColor: '#40a9ff',
  },
  {
    id: 'ntr-sakura',
    label: '樱花飞舞 (深)',
    tone: 'dark',
    backgroundColor: '#1f1a1d',
    textColor: '#fff5f7',
    accentColor: '#ff69b4',
  },
  {
    id: 'ntr-starry',
    label: '星空梦境 (深)',
    tone: 'dark',
    backgroundColor: '#0d0f1a',
    textColor: '#f0e6ff',
    accentColor: '#9b59b6',
  },
  {
    id: 'ntr-yueling',
    label: '悦灵雅棕 (深)',
    tone: 'dark',
    backgroundColor: '#1c1c1e',
    textColor: '#ffffff',
    accentColor: '#c57512',
  },
];

const CONCRETE_COLOR_RE =
  /^(#[0-9a-f]{6}|rgba?\(\d+,\s*\d+,\s*\d+(?:,\s*[\d.]+)?\))$/i;

describe('palettes', () => {
  test('default palette clears every color but keeps font and spacing', () => {
    const settings = {
      paletteId: 'tokyo-night',
      theme: {
        fontFamily: 'PingFang SC',
        spacing: 30,
        textColor: '#ffffff',
        backgroundColor: '#000000',
        accentColor: '#ff0000',
        boldColor: '#ff0000',
        highlightColor: '#333333',
        h1Color: '#ffffff',
        h2Color: '#ffffff',
        h3Color: '#ffffff',
      },
    };

    applyThemePreset(settings, DEFAULT_PALETTE);

    expect(settings.paletteId).toBe('template');
    expect(settings.theme.textColor).toBe('');
    expect(settings.theme.backgroundColor).toBe('');
    expect(settings.theme.highlightColor).toBe('');
    expect(settings.theme.fontFamily).toBe('PingFang SC');
    expect(settings.theme.spacing).toBe(30);
  });

  test('a chosen palette replaces stale colors', () => {
    const settings = {
      paletteId: 'template',
      theme: {
        fontFamily: '',
        spacing: 28,
        textColor: '#111111',
        backgroundColor: '#ffffff',
        accentColor: '#111111',
        boldColor: '#111111',
        highlightColor: '#eeeeee',
        h1Color: '#111111',
        h2Color: '#111111',
        h3Color: '#111111',
      },
    };
    const preset = getPalette('tokyo-night');
    expect(preset).toBeDefined();

    applyThemePreset(settings, preset!);

    expect(settings.paletteId).toBe('tokyo-night');
    expect(settings.theme.backgroundColor).toBe('#1a1b26');
    expect(settings.theme.accentColor).toBe('#7aa2f7');
  });

  test('template tone follows background luminance', () => {
    expect(templateTone('#f6f7f9')).toBe('light');
    expect(templateTone('#0d1117')).toBe('dark');
    expect(templateTone('#2e3440')).toBe('dark');
  });

  test('every palette is discoverable by id', () => {
    for (const preset of THEME_PRESETS) {
      expect(getPalette(preset.id)).toBe(preset);
    }
  });

  test('relativeLuminance and contrastRatio match WCAG 2.1 reference values', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#ffffff')).toBe(1);
    expect(relativeLuminance('#777777')).toBeCloseTo(0.1842, 3);
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#336699', '#336699')).toBe(1);
    expect(contrastRatio('#000', '#FFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });

  test('all 9 curated palettes appear first and pass strict WCAG contrast gates', () => {
    const curated = THEME_PRESETS.filter((p) => p.group === 'curated');
    expect(curated.map((p) => p.id)).toEqual([...CURATED_IDS]);
    expect(curated.filter((p) => p.tone === 'light')).toHaveLength(5);
    expect(curated.filter((p) => p.tone === 'dark')).toHaveLength(4);

    for (const tone of ['light', 'dark'] as const) {
      const ofTone = THEME_PRESETS.filter((p) => p.tone === tone);
      const firstClassic = ofTone.findIndex((p) => p.group === 'classic');
      const lastCurated = ofTone.map((p) => p.group).lastIndexOf('curated');
      expect(lastCurated).toBeGreaterThanOrEqual(0);
      expect(firstClassic).toBeGreaterThan(lastCurated);
    }

    for (const preset of curated) {
      const {
        backgroundColor,
        textColor,
        accentColor,
        boldColor,
        highlightColor,
      } = preset.theme;
      expect(backgroundColor).toBeDefined();
      expect(textColor).toBeDefined();
      expect(accentColor).toBeDefined();
      expect(boldColor).toBeDefined();
      expect(highlightColor).toBeDefined();

      expect(templateTone(backgroundColor!)).toBe(preset.tone);
      expect(
        contrastRatio(textColor!, backgroundColor!),
      ).toBeGreaterThanOrEqual(7.0);
      expect(
        contrastRatio(accentColor!, backgroundColor!),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(boldColor!, backgroundColor!),
      ).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(textColor!, highlightColor!)).toBeGreaterThanOrEqual(
        7.0,
      );
    }
  });

  test('deriveSemanticTokens outputs concrete colors (no color-mix) and readable tokens for light and dark palettes', () => {
    const requiredKeys: Array<keyof SemanticPaletteTokens> = [
      'paper',
      'coverPaper',
      'surface',
      'rule',
      'hairline',
      'muted',
      'chrome',
      'heading',
      'body',
      'accent',
      'accentSoft',
      'bold',
      'highlight',
      'h1',
      'h2',
      'h3',
      'codeBg',
      'codeText',
      'imageBg',
    ];

    for (const preset of THEME_PRESETS) {
      if (preset.id === 'template') continue;
      const tokens = deriveSemanticTokens(preset.theme);

      expect(Object.keys(tokens).sort()).toEqual([...requiredKeys].sort());
      for (const value of Object.values(tokens)) {
        expect(value).not.toContain('color-mix');
        expect(value).not.toContain('var(');
        expect(value).toMatch(CONCRETE_COLOR_RE);
      }

      expect(tokens.accentSoft).not.toBe(tokens.accent);
      expect(tokens.accentSoft).not.toBe(tokens.paper);

      expect(contrastRatio(tokens.muted, tokens.paper)).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrastRatio(tokens.chrome, tokens.paper)).toBeGreaterThanOrEqual(
        4.5,
      );

      expect(templateTone(tokens.surface)).toBe(preset.tone);
      expect(templateTone(tokens.codeBg)).toBe(preset.tone);
      expect(
        contrastRatio(tokens.codeText, tokens.codeBg),
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('deriveSemanticTokens handles partial overrides and empty strings without dark-on-dark or light-on-light breakage', () => {
    const darkOnly = deriveSemanticTokens({
      backgroundColor: '#0e1726',
      textColor: '',
    });
    expect(templateTone(darkOnly.paper)).toBe('dark');
    expect(contrastRatio(darkOnly.body, darkOnly.paper)).toBeGreaterThanOrEqual(
      7.0,
    );
    expect(
      contrastRatio(darkOnly.muted, darkOnly.paper),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(darkOnly.chrome, darkOnly.paper),
    ).toBeGreaterThanOrEqual(4.5);

    const lightInkOnly = deriveSemanticTokens({ textColor: '#f2ebe3' });
    expect(templateTone(lightInkOnly.paper)).toBe('dark');
    expect(
      contrastRatio(lightInkOnly.body, lightInkOnly.paper),
    ).toBeGreaterThanOrEqual(7.0);

    const fallbackDark = deriveSemanticTokens({}, '#171311');
    expect(fallbackDark.paper).toBe('#171311');
    expect(
      contrastRatio(fallbackDark.body, fallbackDark.paper),
    ).toBeGreaterThanOrEqual(7.0);

    const fallbackLight = deriveSemanticTokens({}, '#fafbfd');
    expect(fallbackLight.paper).toBe('#fafbfd');
    expect(
      contrastRatio(fallbackLight.body, fallbackLight.paper),
    ).toBeGreaterThanOrEqual(7.0);

    const sameAccent = deriveSemanticTokens({
      backgroundColor: '#fafbfd',
      textColor: '#171a1f',
      accentColor: '#fafbfd',
    });
    expect(sameAccent.accentSoft).not.toBe(sameAccent.accent);
  });

  test('all 22 classic presets keep their original id, label, tone, and colors intact', () => {
    expect(CLASSIC_PRESET_SNAPSHOT).toHaveLength(22);
    for (const expected of CLASSIC_PRESET_SNAPSHOT) {
      const actual = getPalette(expected.id);
      expect(actual).toBeDefined();
      expect(actual!.label).toBe(expected.label);
      expect(actual!.tone).toBe(expected.tone);
      expect(actual!.group).toBe('classic');
      expect(actual!.theme.backgroundColor).toBe(expected.backgroundColor);
      expect(actual!.theme.textColor).toBe(expected.textColor);
      expect(actual!.theme.accentColor).toBe(expected.accentColor);
    }
  });
});
