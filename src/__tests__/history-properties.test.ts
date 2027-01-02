import './dom-setup';
import { expect, test } from 'bun:test';
import { unzipSync } from 'fflate';
import { buildTemplateCss } from '../../scripts/build-template-css.mjs';
import SmartRedPlugin from '../main';
import { DEFAULT_SETTINGS } from '../settings';
import { applyBrandPreset, DEFAULT_BRAND_PRESETS } from '../presets';
import { MarkdownParser } from '../markdown-parser';
import { BlockType } from '../types';
import { stripTitleHeading, absolutePathToFileUrl } from '../view';
import { paginateMeasured } from '../pagination-engine';
import { makeContext, paragraph, LINE_HEIGHT } from './pagination-helpers';
import { templates } from '../templates/gallery';
import { TemplateRenderer } from '../template-renderer';
import {
  contrastRatio,
  deriveSemanticTokens,
  THEME_PRESETS,
} from '../palettes';
import { compileWeChatArticle } from '../wechat-compiler';
import {
  ExportPipeline,
  isLikelyBlankImageData,
  sanitizeFileName,
} from '../export-pipeline';

function random(seed: number) {
  return (bound: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 0x100000000) * bound);
  };
}

test('seed 25: cover highlights retain text, contrast and colors in both DOMs', () => {
  const next = random(25);
  const renderer = new TemplateRenderer();
  for (const template of templates) {
    for (const coverLayout of ['classic', 'poster', 'split'] as const) {
      const theme = THEME_PRESETS[next(THEME_PRESETS.length)].theme;
      const word = '关键' + '字'.repeat(1 + next(5));
      const context = {
        title: '前'.repeat(next(13)) + '==' + word + '==后',
        coverLayout,
        theme,
      };
      const shadow = renderer.renderCoverCard(
        document.createElement('div'),
        template,
        context,
      );
      const preview = shadow.querySelector<HTMLElement>('.sr-card')!;
      const card = renderer.renderExportCoverCard(
        document.createElement('div'),
        template,
        context,
      );
      for (const el of [preview, card]) {
        const marks = [...el.querySelectorAll('mark.cover-highlight')];
        expect(marks.map((m) => m.textContent).join('')).toBe(word);
        const fill = el.style.getPropertyValue('--cover-highlight-bg');
        const ink = el.style.getPropertyValue('--cover-highlight-ink');
        expect(contrastRatio(ink, fill)).toBeGreaterThanOrEqual(4.5);
        expect(fill).toBe(
          preview.style.getPropertyValue('--cover-highlight-bg'),
        );
        expect(ink).toBe(
          preview.style.getPropertyValue('--cover-highlight-ink'),
        );
        for (const [, rule, body] of template.styles.matchAll(
          /([^{}]*\bmark\b[^{}]*)\{([^{}]*)\}/g,
        )) {
          if (marks[0].matches(rule.trim()))
            expect(body).not.toContain('gradient');
        }
      }
    }
  }
});

test('seed 23: first install and old profiles normalize without mutating saved settings', async () => {
  const next = random(23);
  const defaults = structuredClone(DEFAULT_SETTINGS);
  for (let i = 0; i < 72; i++) {
    const legacy =
      i % 3 === 0
        ? null
        : {
            template: i % 2 ? 'fresh-editorial' : 'missing-' + i,
            wechat: { baseFontSize: next(60) - 20 },
            sidePadding: next(400) - 200,
            brandPresets: [null, {}, { snapshot: null }],
          };
    const original = structuredClone(legacy);
    const plugin = new SmartRedPlugin({} as any);
    plugin.loadData = async () => legacy;
    await plugin.loadSettings();
    expect(plugin.settings.template).toBe('swiss-gallery');
    expect(plugin.settings.wechat.baseFontSize).toBe(
      Math.min(18, Math.max(14, legacy?.wechat.baseFontSize ?? 15)),
    );
    expect(plugin.settings.sidePadding).toBe(
      Math.min(160, Math.max(0, legacy?.sidePadding ?? 0)),
    );
    const snapshot = structuredClone(plugin.settings);
    const preset = DEFAULT_BRAND_PRESETS[next(DEFAULT_BRAND_PRESETS.length)];
    const applied = applyBrandPreset(plugin.settings, preset);
    expect(applied.template).toBe(preset.snapshot.template);
    applied.user.nickname = 'local';
    expect(plugin.settings).toEqual(snapshot);
    expect(legacy).toEqual(original);
  }
  expect(DEFAULT_SETTINGS).toEqual(defaults);
});

test('seed 42: pagination preserves nested spans and ordered paragraph offsets', () => {
  const next = random(42);
  const spans = [
    '**重点**',
    '==高亮==',
    '~~删去~~',
    '==前**重点**后==',
    '**前==高亮==后**',
  ];
  for (let i = 0; i < 144; i++) {
    const span = spans[next(spans.length)];
    const content =
      '前'.repeat(2 + next(60)) + span + '后'.repeat(21 + next(70));
    const pages = paginateMeasured([paragraph(content)], {
      ...makeContext((4 + next(6)) * LINE_HEIGHT),
      avoidWidows: !!next(2),
    });
    const blocks = pages.flatMap((p) => p.blocks);
    expect(blocks.map((b) => b.content).join('')).toBe(content);
    expect(blocks.filter((b) => b.content.includes(span))).toHaveLength(1);
    let offset = 0;
    for (const b of blocks) {
      expect(b.metadata?.fragmentStart).toBe(offset);
      offset += b.content.length;
      expect(b.metadata?.fragmentEnd).toBe(offset);
    }
  }
});

test('seed 6: a cover consumes only the first H1 and manual breaks create no blank cards', () => {
  const next = random(6);
  const parser = new MarkdownParser();
  for (let i = 0; i < 80; i++) {
    const gap = '\n'.repeat(2 + next(6));
    const rule = gap + ('---' + gap).repeat(1 + next(3));
    const md =
      [
        '---',
        'kicker: 栏目' + i,
        'tags: private',
        '---',
        '前言',
        '',
        '# 标题',
        '',
        '开头',
      ].join('\n') +
      rule +
      '# 第二节' +
      gap +
      '结尾' +
      gap;
    expect(parser.parseFrontmatter(md)).toEqual({ series: '栏目' + i });
    const pages = paginateMeasured(
      stripTitleHeading(parser.parse(md)),
      makeContext(12 * LINE_HEIGHT),
    );
    expect(
      pages.map((page) =>
        page.blocks
          .filter((b) => b.type !== BlockType.Spacer)
          .map((b) => b.content),
      ),
    ).toEqual([
      ['前言', '开头'],
      ['第二节', '结尾'],
    ]);
    for (const page of pages) {
      expect(page.blocks[0].type).not.toBe(BlockType.Spacer);
      expect(page.blocks.at(-1)?.type).not.toBe(BlockType.Spacer);
    }
  }
});

test('seed 15: reordered CSS keeps shared rules scoped and each template isolated', () => {
  const next = random(15);
  for (let i = 0; i < 32; i++) {
    const list = [...templates];
    for (let j = list.length - 1; j > 0; j--) {
      const k = next(j + 1);
      [list[j], list[k]] = [list[k], list[j]];
    }
    const selected = list.slice(0, 1 + next(list.length));
    const css = buildTemplateCss(selected);
    expect(css.match(/^\.sr-card \{/gm)).toHaveLength(1);
    expect(css).not.toContain(':host');
    const split = css.indexOf('.sr-card.cover-layout-split .cover-split-hero');
    expect(split).toBeGreaterThan(0);
    const prefix = css.slice(0, split);
    expect(prefix.split('{').length).toBe(prefix.split('}').length);
    let last = split;
    for (const t of list) {
      const index = css.indexOf('.' + t.cardClassName + ' {');
      if (selected.includes(t)) {
        expect(index).toBeGreaterThan(last);
        last = index;
      } else expect(index).toBe(-1);
    }
  }
});

test('seed 16: WeChat references deduplicate and local image URLs stay in preview', () => {
  const next = random(16);
  for (let i = 0; i < 72; i++) {
    const template = templates[next(templates.length)];
    const url =
      'https://mp.weixin.qq.com.example.invalid/' + next(500) + '?a=1&b=2';
    const path = 'fixture' + i + '/图.png';
    const result = compileWeChatArticle({
      template,
      title: '==标题==',
      tokens: deriveSemanticTokens(
        THEME_PRESETS[next(THEME_PRESETS.length)].theme,
      ),
      options: {
        ...DEFAULT_SETTINGS.wechat,
        darkPreview: !!next(2),
        appendReferences: !!next(2),
      },
      resolvePreviewImageSrc: () => 'app://local/' + path,
      blocks: [
        {
          type: BlockType.Paragraph,
          content:
            '[甲](' +
            url +
            ') [乙](' +
            url +
            ') [丙](https://mp.weixin.qq.com/x)',
        },
        { type: BlockType.Image, content: path },
      ],
    });
    expect(result.audit.references.map((r) => r.url)).toEqual([url]);
    expect(result.html.match(/<a href=/g)).toHaveLength(1);
    expect(result.html).toContain('href="https://mp.weixin.qq.com/x"');
    expect(result.previewHtml).toContain('app://local/');
    expect(result.html).not.toMatch(
      /app:\/\/|file:\/\/|fixture\d+\/|<style\b|class=|var\(--|<mark\b|&amp;amp;/i,
    );
    expect(result.html).toContain('[本地图片待补传：图.png]');
  }
});

test('seed 9: flat PNG guard, path encoding and ZIP page numbering preserve order and bytes', async () => {
  const next = random(9);
  for (let i = 0; i < 20; i++) {
    const pixels = new Uint8ClampedArray(8 * 8 * 4).fill(16 + next(200));
    expect(isLikelyBlankImageData(pixels, 8, 8)).toBe(true);
    pixels[next(64) * 4] = 255;
    expect(isLikelyBlankImageData(pixels, 8, 8)).toBe(false);
    const leaf = '图 ' + next(50) + '#题?.png';
    expect(absolutePathToFileUrl(leaf)).toBeNull();
    expect(absolutePathToFileUrl('C:\\fixture\\' + leaf)).toBe(
      'file:///C:/fixture/' + encodeURIComponent(leaf),
    );
    const title = ('../报告\\:*?"<>| ' + i).repeat(1 + next(18));
    const base = sanitizeFileName(title);
    expect(base.length).toBeLessThanOrEqual(60);
    expect(base).not.toMatch(/[\\/:*?"<>|]/);
    const pipeline = new ExportPipeline();
    pipeline.renderToBlob = async (_, page) =>
      new Blob([new Uint8Array([i, page])], { type: 'image/png' });
    const cards = Array.from({ length: 2 + next(10) }, () =>
      document.createElement('div'),
    );
    const cover = !!next(2);
    const zip = await pipeline.exportAllPages(cards, title, cover);
    const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
    expect(Object.keys(files)).toHaveLength(cards.length);
    for (const n of cards.keys()) {
      const expected =
        base + '-' + String(n + (cover ? 0 : 1)).padStart(2, '0') + '.png';
      expect([...files[expected]]).toEqual([i, n]);
    }
  }
});
