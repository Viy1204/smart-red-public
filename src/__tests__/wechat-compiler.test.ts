import { describe, expect, test } from 'bun:test';
import { BlockType } from '../types';
import { DEFAULT_SETTINGS } from '../settings';
import { getTemplate } from '../templates/gallery';
import { compileWeChatArticle } from '../wechat-compiler';
import { contrastRatio, resolveTemplateSemanticTokens } from '../palettes';

const compile = (blocks: any[], extra: Partial<any> = {}) => {
  const template = getTemplate('swiss-gallery');
  const { resolvePreviewImageSrc, ...options } = extra;
  return compileWeChatArticle({ title: 'Title', blocks, template, tokens: resolveTemplateSemanticTokens(template, DEFAULT_SETTINGS.theme), options: { dividerMode: 'ignore', darkPreview: false, baseFontSize: 15, appendReferences: true, ...options }, resolvePreviewImageSrc });
};

describe('wechat compiler boundary cases', () => {
  test('semantic tokens and export hygiene', () => {
    const template = getTemplate('swiss-gallery');
    const result = compileWeChatArticle({ title: 'Title', blocks: [{ type: BlockType.Paragraph, content: 'body https://example.com' }], template, tokens: resolveTemplateSemanticTokens(template, DEFAULT_SETTINGS.theme), options: DEFAULT_SETTINGS.wechat });
    expect(result.audit.hasStyleTag).toBe(false);
    expect(result.html).toContain('#c83e2b');
    expect(result.html).not.toMatch(/class=|var\(--|<mark>|#fn|"undefined"/);
    expect(result.html).toContain("font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei'");
  });
  test('strong punctuation stays outside strong', () => expect(compile([{ type: BlockType.Paragraph, content: '**重点。**' }]).html).toContain('</strong>。'));
  test('links deduplicate and escape once with strict WeChat host check', () => {
    const r = compile([{ type: BlockType.Paragraph, content: 'https://example.com/?a=1&b=2 https://example.com/?a=1&b=2 https://mp.weixin.qq.com/s/abc?a=1&b=2 https://evil.com/?mp.weixin.qq.com' }]);
    expect(r.audit.references).toHaveLength(2);
    expect(r.html).not.toContain('&amp;amp;');
    expect(r.html).toContain('<a href="https://mp.weixin.qq.com/s/abc?a=1&amp;b=2"');
    expect(r.html).toContain('evil.com/?mp.weixin.qq.com</span>');
  });
  test('local and remote images separate clipboard and preview sources', () => {
    const r = compile([{ type: BlockType.Image, content: 'diagram.png' }, { type: BlockType.Image, content: 'https://cdn.example.com/a.png' }], { resolvePreviewImageSrc: (src: string) => `app://local/${src}` });
    expect(r.html).toContain('[本地图片待补传：diagram.png]');
    expect(r.html).not.toContain('app://');
    expect(r.previewHtml).toContain('<img src="app://local/diagram.png"');
    expect(r.previewHtml).toContain('https://cdn.example.com/a.png');
  });
  test('code blocks escape markup and protect spaces', () => {
    const r = compile([{ type: BlockType.CodeBlock, content: '  <script>\na  <  b' }]);
    expect(r.html).toContain('&lt;script&gt;');
    expect(r.html).toContain('a&nbsp;&nbsp;&lt;&nbsp;&nbsp;b');
    expect(r.audit.codeSpaceProtectedCount).toBeGreaterThan(0);
    expect(r.html).toContain('&nbsp;');
  });
  test('divider modes count dividers and remove duplicate synthesized h1', () => {
    const blocks = [{ type: BlockType.HorizontalRule, content: '---' }, { type: BlockType.Heading, content: 'Title', metadata: { level: 1 } }];
    const ignored = compile(blocks, { dividerMode: 'ignore' });
    const hairline = compile(blocks, { dividerMode: 'hairline' });
    expect(ignored.audit.dividerCount).toBe(1);
    expect(ignored.html).not.toContain('border-top:1px solid');
    expect(hairline.html).toContain('border-top:1px solid');
    expect(hairline.html.match(/<h1\b/g)?.length).toBe(1);
  });
  test('light clipboard and dark preview use appropriate papers', () => {
    const light = compile([{ type: BlockType.Paragraph, content: 'text' }], { darkPreview: true });
    expect(light.html).toContain('background-color:transparent');
    expect(light.previewHtml).toContain('background-color:transparent');
    expect(light.previewHtml).toContain('#e6e6e6');
    const darkTemplate = getTemplate('ink-editorial');
    const dark = compileWeChatArticle({ title: 'Title', blocks: [], template: darkTemplate, tokens: resolveTemplateSemanticTokens(darkTemplate, DEFAULT_SETTINGS.theme), options: DEFAULT_SETTINGS.wechat });
    expect(dark.html).toContain('#161210');
  });
  test('tables omit separator rows and callouts resolve aliases', () => {
    const r = compile([{ type: BlockType.Table, content: '| A | B |\n|---|---|\n| 1 | 2 |' }, { type: BlockType.Callout, content: 'careful', metadata: { calloutType: 'caution', calloutTitle: 'Custom' } }]);
    expect(r.html).toContain('<thead>');
    expect(r.html).toContain('<th');
    expect(r.html).not.toContain('<th style="border:1px solid #c8cacc;padding:8px;text-align:left;background-color:#f0eeef;color:#171a1f;font-weight:700;">---</th>');
    expect(r.html).toContain('Custom');
    expect(r.html).toContain('#a65400');
  });
  test('callouts and dark-simulated eyebrow meet 4.5:1 WCAG contrast without breaking inline hygiene', () => {
    const calloutBlocks = [
      { type: BlockType.Callout, content: 'tip body', metadata: { calloutType: 'tip', calloutTitle: 'TipTitle' } },
      { type: BlockType.Callout, content: 'warn body', metadata: { calloutType: 'warning', calloutTitle: 'WarnTitle' } },
      { type: BlockType.Callout, content: 'quote body', metadata: { calloutType: 'quote', calloutTitle: 'QuoteTitle' } },
    ];
    const lightTemplate = getTemplate('swiss-gallery');
    const lightTokens = resolveTemplateSemanticTokens(lightTemplate, DEFAULT_SETTINGS.theme);
    const lightRes = compileWeChatArticle({
      title: 'Title',
      meta: { series: '经典重读 · 01' },
      blocks: calloutBlocks,
      template: lightTemplate,
      tokens: lightTokens,
      options: { ...DEFAULT_SETTINGS.wechat, darkPreview: true },
    });
    expect(lightRes.audit.hasStyleTag).toBe(false);
    expect(lightRes.audit.hasClassAttr).toBe(false);
    expect(lightRes.audit.hasCssVar).toBe(false);

    const lightTitleColors = [...lightRes.html.matchAll(/font-weight:700;color:(#[0-9a-fA-F]{6})/g)].map((m) => m[1]);
    expect(lightTitleColors).toHaveLength(3);
    for (const color of lightTitleColors) {
      expect(contrastRatio(color, lightTokens.surface)).toBeGreaterThanOrEqual(4.5);
    }

    const darkPreviewEyebrow = lightRes.previewHtml.match(/color:(#[0-9a-fA-F]{6});font-size:12px;font-weight:700;letter-spacing:0\.12em;text-transform:uppercase;">经典重读/)?.[1];
    expect(darkPreviewEyebrow).toBeTruthy();
    expect(contrastRatio(darkPreviewEyebrow!, '#191919')).toBeGreaterThanOrEqual(4.5);

    const darkTemplate = getTemplate('ink-editorial');
    const darkTokens = resolveTemplateSemanticTokens(darkTemplate, DEFAULT_SETTINGS.theme);
    const darkRes = compileWeChatArticle({
      title: 'Title',
      blocks: calloutBlocks,
      template: darkTemplate,
      tokens: darkTokens,
      options: DEFAULT_SETTINGS.wechat,
    });
    const darkTitleColors = [...darkRes.html.matchAll(/font-weight:700;color:(#[0-9a-fA-F]{6})/g)].map((m) => m[1]);
    expect(darkTitleColors).toHaveLength(3);
    for (const color of darkTitleColors) {
      expect(contrastRatio(color, darkTokens.surface)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
