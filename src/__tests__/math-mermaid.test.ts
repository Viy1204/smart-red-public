import './dom-setup';
import { describe, expect, test } from 'bun:test';
import { App } from 'obsidian';
import { MarkdownParser } from '../markdown-parser';
import { BlockType, type SemanticBlock } from '../types';
import { tokenizeInlineMath, extractInlineMathExpressions } from '../inline-math';
import {
  MathMermaidRenderer,
  sanitizeSvgForWeChat,
  type HostRenderAdapter,
} from '../math-mermaid-renderer';
import { renderBlock, renderInlineMarkdown } from '../templates/blocks';
import { getTemplate } from '../templates/gallery';
import { getPalette, resolveTemplateSemanticTokens } from '../palettes';
import { compileWeChatArticle } from '../wechat-compiler';
import { WeChatInspectorModal } from '../wechat-inspector-modal';
import { DEFAULT_SETTINGS } from '../settings';
import { paginateMeasured } from '../pagination-engine';

const parser = new MarkdownParser();

function createMockAdapter(options?: {
  failMath?: boolean;
  failMermaid?: boolean;
  delayMs?: number;
}) {
  const calls = {
    math: 0,
    mermaid: 0,
    rasterize: 0,
    lastPixelRatio: 0,
    lastColor: '',
  };

  const adapter: HostRenderAdapter = {
    async renderMathSvg(tex, display, color, fontSize) {
      calls.math += 1;
      calls.lastColor = color;
      if (options?.delayMs) {
        await new Promise((r) => setTimeout(r, options.delayMs));
      }
      if (options?.failMath || tex.includes('\\invalid')) {
        throw new Error('Undefined control sequence \\invalid');
      }
      const w = display ? 260 : 64;
      const h = display ? 54 : Math.round(fontSize * 1.1);
      return {
        svg: `<svg xmlns="http://www.w3.org/2000/svg" class="mjx-svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><style>.mjx{fill:var(--body);}</style><g fill="currentColor"><rect width="${w}" height="${h}" /></g></svg>`,
        width: w,
        height: h,
        verticalAlign: display ? undefined : '-0.25ex',
      };
    },
    async renderMermaidSvg(source, tokens) {
      calls.mermaid += 1;
      calls.lastColor = tokens.body;
      if (options?.delayMs) {
        await new Promise((r) => setTimeout(r, options.delayMs));
      }
      if (options?.failMermaid || source.includes('BROKEN')) {
        throw new Error('Syntax error in Mermaid graph');
      }
      return {
        svg: `<svg xmlns="http://www.w3.org/2000/svg" class="mermaid-svg" width="520" height="240" viewBox="0 0 520 240"><style>.node{stroke:var(--accent);}</style><rect width="520" height="240" fill="${tokens.surface}" stroke="${tokens.accent}" /></svg>`,
        width: 520,
        height: 240,
      };
    },
    async rasterizeSvgToPng(_svg, width, height, pixelRatio) {
      calls.rasterize += 1;
      calls.lastPixelRatio = pixelRatio;
      return {
        dataUri: `data:image/png;base64,MOCKPNG_${width}x${height}_${pixelRatio}x`,
        naturalWidth: width,
        naturalHeight: height,
      };
    },
  };

  return { adapter, calls };
}

describe('MarkdownParser math and Mermaid block extraction', () => {
  test('extracts single-line and multi-line $$ display math blocks', () => {
    const md = [
      'Intro paragraph',
      '',
      '$$E = mc^2$$',
      '',
      '$$',
      '\\int_0^\\infty e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}',
      '$$',
    ].join('\n');

    const blocks = parser.parse(md);
    expect(blocks.map((b) => b.type)).toEqual([
      BlockType.Paragraph,
      BlockType.MathBlock,
      BlockType.MathBlock,
    ]);
    expect(blocks[1].content).toBe('E = mc^2');
    expect(blocks[2].content).toBe('\\int_0^\\infty e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}');
  });

  test('marks unclosed $$ display math block with unclosed metadata', () => {
    const md = '$$\n\\frac{1}{2}';
    const blocks = parser.parse(md);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe(BlockType.MathBlock);
    expect(blocks[0].metadata?.unclosed).toBe(true);
    expect(blocks[0].content).toBe('\\frac{1}{2}');
  });

  test('extracts mermaid fences into BlockType.Mermaid while preserving other code fences', () => {
    const md = [
      '```MERMAID',
      'flowchart LR',
      '  A[Start] --> B[End]',
      '```',
      '',
      '```ts',
      'const x = 1;',
      '```',
    ].join('\n');

    const blocks = parser.parse(md);
    expect(blocks.map((b) => b.type)).toEqual([BlockType.Mermaid, BlockType.CodeBlock]);
    expect(blocks[0].content).toBe('flowchart LR\n  A[Start] --> B[End]');
    expect(blocks[1].metadata?.language).toBe('ts');
  });

  test('does not absorb $$ display math into preceding paragraph', () => {
    const md = 'First line\n$$a^2 + b^2 = c^2$$\nNext line';
    const blocks = parser.parse(md);
    expect(blocks.map((b) => b.type)).toEqual([
      BlockType.Paragraph,
      BlockType.MathBlock,
      BlockType.Paragraph,
    ]);
  });
});

describe('Inline $...$ math tokenization', () => {
  test('parses valid inline formulas while ignoring currency strings, escaped $, and code spans', () => {
    const input = 'Energy is $E = mc^2$, cost is $10 to $20 or $10-$20, escaped \\$x\\$, code `$y = 1$`, and $\\alpha + \\beta$.';
    const exprs = extractInlineMathExpressions(input);
    expect(exprs).toEqual(['E = mc^2', '\\alpha + \\beta']);

    const tokens = tokenizeInlineMath(input);
    expect(tokens.filter((t) => t.type === 'code').map((t) => t.value)).toEqual(['`$y = 1$`']);
  });

  test('renders inline math in XHS blocks without corrupting emphasis inside formulas', () => {
    const html = renderInlineMarkdown('Formula $a * b * c$ and **bold** and $10 to $20 and \\$5 and `$x$`', {
      'a * b * c': { svg: '<svg width="40" height="16"></svg>', verticalAlign: '-0.2ex' },
    });
    expect(html).toContain('<span class="sr-inline-math" style="vertical-align:-0.2ex;"><svg width="40" height="16"></svg></span>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('$10 to $20');
    expect(html).toContain('$5');
    expect(html).toContain('<code>$x$</code>');
    expect(html).not.toContain('<em>');
  });
});

describe('MathMermaidRenderer host pre-render and caching', () => {
  const template = getTemplate('swiss-gallery');
  const lightTokens = resolveTemplateSemanticTokens(template, getPalette('swiss-vermilion')!.theme);
  const darkTokens = resolveTemplateSemanticTokens(template, getPalette('espresso-ink')!.theme);

  test('rasterizes display math and Mermaid to PNG with natural dimensions and caches by content + theme', async () => {
    const { adapter, calls } = createMockAdapter();
    const renderer = new MathMermaidRenderer(adapter);
    const md = [
      'Inline $E = mc^2$ here.',
      '',
      '$$\\sum_{i=1}^n i = \\frac{n(n+1)}{2}$$',
      '',
      '```mermaid',
      'graph TD',
      '  A-->B',
      '```',
    ].join('\n');
    const rawBlocks = parser.parse(md);

    const first = await renderer.prepareBlocks(rawBlocks, {
      tokens: lightTokens,
      pixelRatio: 2,
      fontSize: 34,
      mode: 'xhs',
    });

    expect(calls.math).toBe(2);
    expect(calls.mermaid).toBe(1);
    expect(calls.rasterize).toBe(2);
    expect(calls.lastPixelRatio).toBe(2);

    const mathBlock = first.find((b) => b.type === BlockType.MathBlock)!;
    const mermaidBlock = first.find((b) => b.type === BlockType.Mermaid)!;
    expect(mathBlock.metadata?.renderedPng).toBe('data:image/png;base64,MOCKPNG_260x54_2x');
    expect(mathBlock.metadata?.naturalWidth).toBe(260);
    expect(mathBlock.metadata?.naturalHeight).toBe(54);
    expect(mermaidBlock.metadata?.renderedPng).toBe('data:image/png;base64,MOCKPNG_520x240_2x');
    expect(mermaidBlock.metadata?.naturalWidth).toBe(520);
    expect(mermaidBlock.metadata?.naturalHeight).toBe(240);

    await renderer.prepareBlocks(rawBlocks, {
      tokens: lightTokens,
      pixelRatio: 2,
      fontSize: 34,
      mode: 'xhs',
    });
    expect(calls.math).toBe(2);
    expect(calls.mermaid).toBe(1);
    expect(calls.rasterize).toBe(2);

    await renderer.prepareBlocks(rawBlocks, {
      tokens: darkTokens,
      pixelRatio: 2,
      fontSize: 34,
      mode: 'xhs',
    });
    expect(calls.math).toBe(4);
    expect(calls.mermaid).toBe(2);
    expect(calls.rasterize).toBe(4);
  });

  test('degrades gracefully on invalid syntax, unclosed math, and timeouts', async () => {
    const { adapter } = createMockAdapter();
    const renderer = new MathMermaidRenderer(adapter);
    const blocks: SemanticBlock[] = [
      { type: BlockType.Paragraph, content: 'Bad inline $\\invalid$ here' },
      { type: BlockType.MathBlock, content: '\\frac{1}{2}', metadata: { unclosed: true } },
      { type: BlockType.Mermaid, content: 'graph TD\n BROKEN' },
    ];

    const prepared = await renderer.prepareBlocks(blocks, {
      tokens: lightTokens,
      pixelRatio: 2,
      fontSize: 34,
      mode: 'xhs',
    });

    expect(prepared[1].metadata?.renderError).toContain('Unclosed');
    expect(prepared[2].metadata?.renderError).toContain('Syntax error');

    const mathFallbackHtml = renderBlock(prepared[1]);
    const mermaidFallbackHtml = renderBlock(prepared[2]);
    expect(mathFallbackHtml).toContain('sr-render-fallback');
    expect(mathFallbackHtml).toContain('\\frac{1}{2}');
    expect(mermaidFallbackHtml).toContain('sr-render-fallback');
    expect(mermaidFallbackHtml).toContain('BROKEN');

    const slow = createMockAdapter({ delayMs: 80 });
    const slowRenderer = new MathMermaidRenderer(slow.adapter);
    const timedOut = await slowRenderer.prepareBlocks(
      [{ type: BlockType.Mermaid, content: 'graph TD\n A-->B' }],
      { tokens: lightTokens, pixelRatio: 2, fontSize: 34, mode: 'xhs', timeoutMs: 15 }
    );
    expect(String(timedOut[0].metadata?.renderError)).toContain('timed out');
  });

  test('pagination keeps inline math spans intact when splitting long paragraphs', () => {
    const text = '前面有很多文字内容用于触发分页切分，公式 $E = mc^2 + \\alpha + \\beta$ 不应该被从中间切断，后面还有更多说明文字。';
    const block: SemanticBlock = { type: BlockType.Paragraph, content: text };
    const decisions = paginateMeasured([block], {
      availableHeight: 80,
      measure: (bs) => bs.reduce((sum, b) => sum + Math.ceil(b.content.length / 18) * 36, 0),
      breakWidthFor: () => 24,
      avoidWidows: false,
    });
    expect(decisions.length).toBeGreaterThan(1);
    for (const d of decisions) {
      const content = d.blocks.map((b) => b.content).join('');
      const dollarCount = (content.match(/\$/g) || []).length;
      expect(dollarCount % 2).toBe(0);
    }
  });
});

describe('WeChat HTML hygiene, audit report, and inspector modal', () => {
  const template = getTemplate('swiss-gallery');
  const tokens = resolveTemplateSemanticTokens(template, DEFAULT_SETTINGS.theme);

  test('sanitizeSvgForWeChat strips <style>, class=, var(--, and replaces currentColor', () => {
    const dirty = '<svg class="mjx" width="40" height="20"><style>.a{fill:var(--body);}</style><path fill="currentColor" stroke="var(--accent)" /></svg>';
    const clean = sanitizeSvgForWeChat(dirty, '#2c2c2c', '-0.2ex');
    expect(clean).not.toMatch(/<style\b/i);
    expect(clean).not.toMatch(/\bclass=/i);
    expect(clean).not.toMatch(/var\(--/i);
    expect(clean).not.toContain('currentColor');
    expect(clean).toContain('#2c2c2c');
    expect(clean).toContain('vertical-align:-0.2ex');
  });

  test('compiles inline math across paragraphs, lists, tables, blockquotes, and callouts with 100% hygiene', async () => {
    const { adapter } = createMockAdapter();
    const renderer = new MathMermaidRenderer(adapter);
    const md = [
      'Paragraph with $E = mc^2$ and price $10 to $20.',
      '',
      '- List item with $a^2 + b^2 = c^2$',
      '',
      '| Metric | Formula |',
      '| --- | --- |',
      '| Energy | $E = mc^2$ |',
      '',
      '> Quote with $f(x) = x^2$',
      '',
      '> [!tip] Tip with $\\theta$',
      '> Callout body with $y = kx + b$',
      '',
      '$$\\nabla \\cdot E = \\frac{\\rho}{\\varepsilon_0}$$',
      '',
      '```mermaid',
      'graph LR',
      '  A-->B',
      '```',
    ].join('\n');

    const rawBlocks = parser.parse(md);
    const prepared = await renderer.prepareBlocks(rawBlocks, {
      tokens,
      pixelRatio: 2,
      fontSize: 15,
      mode: 'wechat',
    });

    const result = compileWeChatArticle({
      title: 'Technical Article',
      blocks: prepared,
      template,
      tokens,
      options: DEFAULT_SETTINGS.wechat,
    });

    expect(result.audit.hasStyleTag).toBe(false);
    expect(result.audit.hasClassAttr).toBe(false);
    expect(result.audit.hasCssVar).toBe(false);
    expect(result.audit.hasUnsafeLocalSrc).toBe(false);

    expect(result.audit.renderedDiagrams).toHaveLength(2);
    expect(result.audit.renderedDiagrams.map((d) => d.kind)).toEqual(['math', 'mermaid']);
    expect(result.audit.renderErrors).toHaveLength(0);

    expect(result.html).toContain('<svg ');
    expect(result.html).toContain('$10 to $20');
    expect(result.html).toContain('data:image/png;base64,MOCKPNG_260x54_2x');
    expect(result.html).toContain('data:image/png;base64,MOCKPNG_520x240_2x');

    const modal = new WeChatInspectorModal(new App(), result, 'ignore', () => {});
    modal.open();
    const modalText = modal.contentEl.textContent || '';
    expect(modalText).toContain('公式/图表 PNG 2 张');
    expect(modalText).toContain('formula-01.png');
    expect(modalText).toContain('mermaid-02.png');
  });

  test('reports syntax render errors in WeChatAuditReport and WeChatInspectorModal with clean fallback HTML', async () => {
    const { adapter } = createMockAdapter();
    const renderer = new MathMermaidRenderer(adapter);
    const blocks: SemanticBlock[] = [
      { type: BlockType.Paragraph, content: 'Broken inline $\\invalid$' },
      { type: BlockType.MathBlock, content: '\\invalid', metadata: { unclosed: true } },
      { type: BlockType.Mermaid, content: 'graph TD\n BROKEN' },
    ];

    const prepared = await renderer.prepareBlocks(blocks, {
      tokens,
      pixelRatio: 2,
      fontSize: 15,
      mode: 'wechat',
    });

    const result = compileWeChatArticle({
      title: 'Broken Draft',
      blocks: prepared,
      template,
      tokens,
      options: DEFAULT_SETTINGS.wechat,
    });

    expect(result.audit.hasStyleTag).toBe(false);
    expect(result.audit.hasClassAttr).toBe(false);
    expect(result.audit.hasCssVar).toBe(false);
    expect(result.audit.hasUnsafeLocalSrc).toBe(false);
    expect(result.audit.renderErrors).toHaveLength(3);
    expect(result.html).toContain('数学公式渲染失败');
    expect(result.html).toContain('Mermaid 图表渲染失败');

    const modal = new WeChatInspectorModal(new App(), result, 'ignore', () => {});
    modal.open();
    const modalText = modal.contentEl.textContent || '';
    expect(modalText).toContain('渲染异常 3 处');
    expect(modalText).toContain('BROKEN');
  });
});
