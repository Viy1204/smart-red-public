import './dom-setup';
import { describe, expect, test } from 'bun:test';
import { DEFAULT_SETTINGS } from '../settings';
import {
  captureBrandPreset,
  applyBrandPreset,
  normalizeBrandPresets,
  findPresetByName,
} from '../presets';
import { extractFrontmatterMeta } from '../markdown-parser';
import { BlockType } from '../types';
import { isQuoteCardPage } from '../templates/blocks';
import { TemplateRenderer } from '../template-renderer';
import { getTemplate } from '../templates/gallery';
import { buildSharedCardCss } from '../../scripts/build-template-css.mjs';
import { layoutTitleCover } from '../templates/cover';

describe('presets and quote cards', () => {
  test('brand preset capture and apply round trip', () => {
    const source = structuredClone(DEFAULT_SETTINGS);
    source.template = 'ink-editorial';
    source.paletteId = 'midnight-ink';
    source.fontSize = 34;
    source.chromeFontSize = 26;
    source.sidePadding = 88;
    source.theme.fontFamily = 'serif';
    source.cover.enabled = false;
    source.cover.layout = 'split';
    source.user.showHeader = false;
    source.user.showFooter = false;
    const preset = captureBrandPreset('Round trip', source, 'round-trip');
    const applied = applyBrandPreset(structuredClone(DEFAULT_SETTINGS), preset);
    expect({
      template: applied.template,
      paletteId: applied.paletteId,
      fontSize: applied.fontSize,
      chromeFontSize: applied.chromeFontSize,
      sidePadding: applied.sidePadding,
      fontFamily: applied.theme.fontFamily,
      cover: applied.cover,
      header: applied.user.showHeader,
      footer: applied.user.showFooter,
    }).toEqual({
      template: source.template,
      paletteId: source.paletteId,
      fontSize: source.fontSize,
      chromeFontSize: source.chromeFontSize,
      sidePadding: source.sidePadding,
      fontFamily: source.theme.fontFamily,
      cover: source.cover,
      header: source.user.showHeader,
      footer: source.user.showFooter,
    });
  });
  test('normalization keeps valid layouts and filters malformed items', () => {
    const list = normalizeBrandPresets([
      {
        id: 'a',
        name: 'A',
        snapshot: {
          template: 'swiss-gallery',
          paletteId: 'template',
          coverLayout: 'classic',
        },
      },
      {
        id: 'b',
        name: 'B',
        snapshot: {
          template: 'swiss-gallery',
          paletteId: 'template',
          coverLayout: 'poster',
        },
      },
      {
        id: 'c',
        name: 'C',
        snapshot: {
          template: 'swiss-gallery',
          paletteId: 'template',
          coverLayout: 'split',
        },
      },
      {
        id: 'd',
        name: 'D',
        snapshot: {
          template: 'swiss-gallery',
          paletteId: 'template',
          coverLayout: 'auto',
        },
      },
      null,
    ]);
    expect(list.map((p) => p.snapshot.coverLayout)).toEqual([
      'classic',
      'poster',
      'split',
      'auto',
    ]);
  });
  test('find by name and frontmatter preset', () => {
    const item = {
      id: 'a',
      name: 'Classic',
      snapshot: {
        template: 'swiss-gallery',
        paletteId: 'template',
        coverLayout: 'auto',
        fontSize: 1,
        chromeFontSize: 1,
        sidePadding: 1,
        fontFamily: '',
        coverEnabled: true,
        showHeader: true,
        showFooter: true,
      },
    } as any;
    expect(findPresetByName([item], ' classic ')).toBe(item);
    expect(
      extractFrontmatterMeta('---\npreset: classic\n---\nBody').preset,
    ).toBe('classic');
  });
  test('quote-card detection, rendering, and CSS scope', () => {
    const quote = [
      { type: BlockType.Blockquote, content: 'A short quote' },
      { type: BlockType.Spacer, content: '' },
    ];
    expect(isQuoteCardPage(quote)).toBe(true);
    expect(
      isQuoteCardPage([
        { type: BlockType.Blockquote, content: 'one' },
        { type: BlockType.Blockquote, content: 'two' },
      ]),
    ).toBe(false);
    expect(
      isQuoteCardPage([
        { type: BlockType.Blockquote, content: 'x'.repeat(181) },
      ]),
    ).toBe(false);
    const page: any = { pageIndex: 0, blocks: quote, hasContinuation: false };
    const renderer = new TemplateRenderer();
    expect(
      renderer
        .renderCard(
          document.createElement('div'),
          quote,
          page,
          getTemplate('swiss-gallery'),
        )
        .querySelector('.sr-card')?.className,
    ).toContain('is-quote-card');
    expect(
      renderer.renderExportCard(
        document.createElement('div'),
        quote,
        page,
        getTemplate('swiss-gallery'),
      ).className,
    ).toContain('is-quote-card');
    const css = buildSharedCardCss();
    expect(css).toContain('.sr-card.is-quote-card');
    expect(css).not.toContain('.sr-card .sr-card.is-quote-card');
  });
  test('cover highlighting stays aligned across wrapped repeated words', () => {
    for (const title of [
      '==片刻自由==',
      '重复词 ==月色== 和普通 月色 以及 ==月色==',
    ]) {
      const el = document.createElement('div');
      layoutTitleCover(el, { title, coverLayout: 'classic' });
      expect(el.innerHTML).not.toContain('==');
      expect(
        el.querySelectorAll('mark.cover-highlight').length,
      ).toBeGreaterThan(0);
    }
  });
});
