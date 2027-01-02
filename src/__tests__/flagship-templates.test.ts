import './dom-setup';
import { describe, expect, test } from 'bun:test';
import { TemplateRenderer } from '../template-renderer';
import {
  BASE_STYLES,
  chromaticPosterTemplate,
  getTemplate,
  inkEditorialTemplate,
  swissGalleryTemplate,
  templateMap,
  templates,
} from '../templates/gallery';
import {
  buildTemplateCss,
  extractTemplateStyles,
} from '../../scripts/build-template-css.mjs';
import { getActiveTypography, usesOwnPalette } from '../typography';
import { BlockType } from '../types';
import type { PaginationDecision } from '../pagination-engine';

const FLAGSHIP_IDS = [
  'swiss-gallery',
  'chromatic-poster',
  'ink-editorial',
] as const;
const FLAGSHIP_TEMPLATES = [
  swissGalleryTemplate,
  chromaticPosterTemplate,
  inkEditorialTemplate,
] as const;

describe('Flagship templates registration and metadata', () => {
  test('registers all 3 flagship templates at the front of templates and in templateMap', () => {
    expect(templates).toHaveLength(27);
    expect(templates.slice(0, 3).map((template) => template.name)).toEqual([
      ...FLAGSHIP_IDS,
    ]);

    for (const template of FLAGSHIP_TEMPLATES) {
      expect(templateMap[template.name as (typeof FLAGSHIP_IDS)[number]]).toBe(
        template,
      );
      expect(getTemplate(template.name)).toBe(template);
    }

    expect(getTemplate(undefined)).toBe(swissGalleryTemplate);
    expect(getTemplate('')).toBe(swissGalleryTemplate);
    expect(getTemplate('fresh-editorial')).toBe(swissGalleryTemplate);
    expect(getTemplate('non-existent-template')).toBe(swissGalleryTemplate);
  });

  test('declares featured, semantic, scaled capabilities and approved cover defaults', () => {
    expect(swissGalleryTemplate.displayName).toBe('瑞士画廊');
    expect(swissGalleryTemplate.cardClassName).toBe('sr-swiss-gallery-card');
    expect(swissGalleryTemplate.backgroundColor).toBe('#FAFBFD');
    expect(swissGalleryTemplate.defaultCoverLayout).toBe('classic');

    expect(chromaticPosterTemplate.displayName).toBe('海报色块');
    expect(chromaticPosterTemplate.cardClassName).toBe(
      'sr-chromatic-poster-card',
    );
    expect(chromaticPosterTemplate.backgroundColor).toBe('#FAFBF9');
    expect(chromaticPosterTemplate.defaultCoverLayout).toBe('poster');

    expect(inkEditorialTemplate.displayName).toBe('深墨刊物');
    expect(inkEditorialTemplate.cardClassName).toBe('sr-ink-editorial-card');
    expect(inkEditorialTemplate.backgroundColor).toBe('#161210');
    expect(inkEditorialTemplate.defaultCoverLayout).toBe('classic');

    for (const template of FLAGSHIP_TEMPLATES) {
      expect(template.category).toBe('featured');
      expect(template.paletteMode).toBe('semantic');
      expect(template.typographyMode).toBe('scaled');
    }
  });
});

describe('Flagship templates rendering (Shadow DOM and Light DOM)', () => {
  const renderer = new TemplateRenderer();
  const blocks = [
    { type: BlockType.Heading, content: '建筑级排版', metadata: { level: 1 } },
    { type: BlockType.Paragraph, content: '正文测试 **加粗** 与 ==高亮==。' },
    { type: BlockType.Blockquote, content: '克制留白是最好的装饰。' },
  ];
  const page: PaginationDecision = {
    pageIndex: 0,
    blocks,
    hasContinuation: true,
  };

  test('renders content and cover cards in both Shadow DOM and Light DOM', () => {
    for (const template of FLAGSHIP_TEMPLATES) {
      const shadowContent = renderer.renderCard(
        document.createElement('div'),
        blocks,
        page,
        template,
        {
          sectionTitle: '测试标题',
        },
      );
      const previewCard = shadowContent.querySelector(
        `.${template.cardClassName}`,
      ) as HTMLElement | null;
      expect(previewCard).not.toBeNull();
      expect(previewCard!.classList.contains('sr-card')).toBe(true);
      expect(previewCard!.classList.contains(template.cardClassName)).toBe(
        true,
      );

      const exportCard = renderer.renderExportCard(
        document.createElement('div'),
        blocks,
        page,
        template,
        {
          sectionTitle: '测试标题',
        },
      );
      expect(exportCard.classList.contains('sr-card')).toBe(true);
      expect(exportCard.classList.contains(template.cardClassName)).toBe(true);

      const shadowCover = renderer.renderCoverCard(
        document.createElement('div'),
        template,
        {
          title: '封面标题测试',
          showAuthor: true,
        },
      );
      const previewCover = shadowCover.querySelector(
        `.${template.cardClassName}`,
      ) as HTMLElement | null;
      expect(previewCover).not.toBeNull();
      expect(previewCover!.classList.contains('sr-card')).toBe(true);
      expect(previewCover!.classList.contains(template.cardClassName)).toBe(
        true,
      );
      expect(previewCover!.classList.contains('is-cover')).toBe(true);

      const exportCover = renderer.renderExportCoverCard(
        document.createElement('div'),
        template,
        {
          title: '封面标题测试',
          showAuthor: true,
        },
      );
      expect(exportCover.classList.contains('sr-card')).toBe(true);
      expect(exportCover.classList.contains(template.cardClassName)).toBe(true);
      expect(exportCover.classList.contains('is-cover')).toBe(true);
    }
  });

  test('chromatic-poster applies dark full-bleed cover paper and light cover typography', () => {
    const exportCover = renderer.renderExportCoverCard(
      document.createElement('div'),
      chromaticPosterTemplate,
      { title: '海报首图测试', showAuthor: true },
    );
    expect(exportCover.classList.contains('is-cover')).toBe(true);
    expect(exportCover.style.getPropertyValue('--cover-paper')).toBe('#143A2E');
    expect(['#143a2e', 'rgb(20, 58, 46)']).toContain(
      exportCover.style.backgroundColor.toLowerCase(),
    );
    expect(chromaticPosterTemplate.styles).toContain(
      '.sr-chromatic-poster-card.is-cover',
    );
    expect(chromaticPosterTemplate.styles).toContain('--cover-ink: #FAFBF9');
    expect(chromaticPosterTemplate.styles).toContain('--cover-accent: #E0B45A');
  });

  test('usesOwnPalette protects all 3 flagship templates unless a palette is chosen', () => {
    const baseSettings = {
      fontSize: 31,
      chromeFontSize: 22,
      paletteId: 'template',
      theme: { textColor: '#00ff00', backgroundColor: '#111111', spacing: 26 },
    } as any;

    for (const id of FLAGSHIP_IDS) {
      expect(usesOwnPalette(id)).toBe(true);

      const defaultActive = getActiveTypography({
        ...baseSettings,
        template: id,
      });
      expect(defaultActive.theme.textColor).toBeUndefined();
      expect(defaultActive.theme.backgroundColor).toBeUndefined();
      expect(defaultActive.theme.spacing).toBe(26);

      const overridden = getActiveTypography({
        ...baseSettings,
        template: id,
        paletteId: 'tokyo-night',
      });
      expect(overridden.theme.textColor).toBe('#00ff00');
      expect(overridden.theme.backgroundColor).toBe('#111111');
      expect(overridden.theme.spacing).toBe(26);
    }
  });
});

describe('build-template-css compatibility with all 27 templates', () => {
  test('extracts all 3 flagship templates and emits single .sr-card block', () => {
    const generated = buildTemplateCss(templates, BASE_STYLES);
    const srCardBlocks = generated.match(/^\.sr-card \{$/gm) ?? [];
    expect(srCardBlocks).toHaveLength(1);
    expect(generated).not.toContain(':host');

    for (const template of FLAGSHIP_TEMPLATES) {
      const extracted = extractTemplateStyles(template);
      expect(extracted.startsWith(`.${template.cardClassName} {`)).toBe(true);
      expect(extracted).not.toContain('* { box-sizing: border-box; }');
      expect(generated).toContain(`.${template.cardClassName} {`);
    }
  });
});
