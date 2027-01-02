import { describe, expect, test } from 'bun:test';
import {
  READING_RHYTHMS,
  applyReadingRhythm,
  detectReadingRhythm,
  getActiveTypography,
  getReadingRhythm,
  scaledHeadingSizes,
} from '../typography';

const baseSettings = {
  fontSize: 31,
  chromeFontSize: 22,
  template: 'letter',
  theme: { textColor: '#ffffff', backgroundColor: '#000000', spacing: 30 },
} as any;

describe('getActiveTypography', () => {
  test('design templates keep their own palette but follow spacing', () => {
    for (const template of ['data-brief', 'letter', 'dossier']) {
      const active = getActiveTypography({ ...baseSettings, template });
      expect(active.theme.textColor).toBeUndefined();
      expect(active.theme.backgroundColor).toBeUndefined();
      expect(active.theme.spacing).toBe(30);
      expect(active.fontSize).toBe(31);
    }
  });

  test('brand templates still take the global theme', () => {
    const active = getActiveTypography({ ...baseSettings, template: 'claude' });
    expect(active.theme.textColor).toBe('#ffffff');
    expect(active.theme.backgroundColor).toBe('#000000');
  });

  test('a chosen palette applies to design templates too', () => {
    const active = getActiveTypography({
      ...baseSettings,
      template: 'data-brief',
      paletteId: 'tokyo-night',
    });
    expect(active.theme.textColor).toBe('#ffffff');
    expect(active.theme.backgroundColor).toBe('#000000');
    expect(active.theme.spacing).toBe(30);
  });
});

describe('scaledHeadingSizes', () => {
  test('keeps every heading level distinct and ordered', () => {
    for (const fontSize of [28, 36, 40, 48, 52]) {
      const sizes = scaledHeadingSizes(fontSize);
      for (let index = 1; index < sizes.length; index += 1) {
        expect(sizes[index]).toBeLessThan(sizes[index - 1]);
      }
      expect(sizes[0]).toBeGreaterThan(fontSize);
    }
  });
});

describe('READING_RHYTHMS', () => {
  test('defines the 3 calibrated 1080x1440 CJK editorial reading rhythms', () => {
    expect(READING_RHYTHMS.map((r) => r.id)).toEqual([
      'longform',
      'editorial',
      'airy',
    ]);
    expect(getReadingRhythm('longform')).toEqual({
      id: 'longform',
      label: '长文精读',
      desc: '26 字/行 · 干货表格',
      fontSize: 35,
      lineHeight: 1.65,
      letterSpacing: 0.01,
      paragraphGap: 26,
      sidePadding: 84,
    });
    expect(getReadingRhythm('editorial')).toEqual({
      id: 'editorial',
      label: '观点海报',
      desc: '23 字/行 · 推荐默认',
      fontSize: 38,
      lineHeight: 1.62,
      letterSpacing: 0.015,
      paragraphGap: 34,
      sidePadding: 92,
    });
    expect(getReadingRhythm('airy')).toEqual({
      id: 'airy',
      label: '极简留白',
      desc: '高行距 · 刊物呼吸感',
      fontSize: 36,
      lineHeight: 1.8,
      letterSpacing: 0.025,
      paragraphGap: 40,
      sidePadding: 112,
    });
  });

  test('applyReadingRhythm updates rhythm fields, clones settings, and clears activePresetId', () => {
    const original = {
      ...baseSettings,
      activePresetId: 'custom-preset',
      sidePadding: 76,
      theme: { ...baseSettings.theme },
    };
    const next = applyReadingRhythm(original, 'editorial');
    expect(next).not.toBe(original);
    expect(next.theme).not.toBe(original.theme);
    expect(next.fontSize).toBe(38);
    expect(next.sidePadding).toBe(92);
    expect(next.theme.spacing).toBe(34);
    expect(next.theme.lineHeight).toBe(1.62);
    expect(next.theme.letterSpacing).toBe(0.015);
    expect(next.activePresetId).toBeUndefined();
    expect(original.activePresetId).toBe('custom-preset');
  });

  test('detectReadingRhythm matches applied rhythms within tolerance and returns null when modified', () => {
    for (const preset of READING_RHYTHMS) {
      const applied = applyReadingRhythm(
        { ...baseSettings, sidePadding: 0 },
        preset.id,
      );
      expect(detectReadingRhythm(applied)).toBe(preset.id);
    }

    const airy = applyReadingRhythm(
      { ...baseSettings, sidePadding: 0 },
      'airy',
    );
    expect(
      detectReadingRhythm({
        ...airy,
        theme: { ...airy.theme, lineHeight: 1.8005, letterSpacing: 0.0255 },
      }),
    ).toBe('airy');

    expect(detectReadingRhythm({ ...airy, fontSize: 37 })).toBeNull();
    expect(detectReadingRhythm({ ...airy, sidePadding: 100 })).toBeNull();
    expect(
      detectReadingRhythm({ ...airy, theme: { ...airy.theme, spacing: 30 } }),
    ).toBeNull();
    expect(
      detectReadingRhythm({
        ...airy,
        theme: { ...airy.theme, lineHeight: 1.75 },
      }),
    ).toBeNull();
    expect(
      detectReadingRhythm({
        ...airy,
        theme: { ...airy.theme, letterSpacing: 0.01 },
      }),
    ).toBeNull();
  });

  test('getActiveTypography preserves lineHeight and letterSpacing on flagship templates', () => {
    for (const template of [
      'swiss-gallery',
      'chromatic-poster',
      'ink-editorial',
    ]) {
      const active = getActiveTypography({
        ...baseSettings,
        template,
        theme: {
          ...baseSettings.theme,
          lineHeight: 1.62,
          letterSpacing: 0.015,
        },
      });
      expect(active.theme.textColor).toBeUndefined();
      expect(active.theme.backgroundColor).toBeUndefined();
      expect(active.theme.spacing).toBe(30);
      expect(active.theme.lineHeight).toBe(1.62);
      expect(active.theme.letterSpacing).toBe(0.015);
    }
  });
});
