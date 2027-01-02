import './dom-setup';
import { describe, expect, test } from 'bun:test';
import SmartRedPlugin from '../main';
import { DEFAULT_SETTINGS, SmartRedSettingTab } from '../settings';
import { TemplateRenderer } from '../template-renderer';
import { getTemplate } from '../templates/gallery';
import { compileWeChatArticle } from '../wechat-compiler';
import { resolveTemplateSemanticTokens } from '../palettes';
import { extractFrontmatterMeta } from '../markdown-parser';
import { BlockType, type SemanticBlock } from '../types';
import {
  extractCssFromVaultContent,
  extractWeChatStyleRules,
  loadVaultStylesheet,
  mergeInlineStyles,
  prepareShadowDomCss,
  resolveEffectiveCustomCss,
  sanitizeCustomCss,
  scopeCssForLightDom,
} from '../custom-css';
import { RedView } from '../view';
import { App, TFile, WorkspaceLeaf } from './obsidian-mock';

const FLAGSHIP_TEMPLATES = [
  'swiss-gallery',
  'chromatic-poster',
  'ink-editorial',
  'data-brief',
  'letter',
  'dossier',
] as const;

describe('custom CSS sanitization and syntax validation', () => {
  test('strips @import, javascript URLs, expression(), and legacy bindings', () => {
    const raw = [
      '@import url("https://evil.example/a.css");',
      'h1 {',
      '  color: #112233;',
      '  background-image: url(javascript:alert(1));',
      '  width: expression(alert(1));',
      '  behavior: url(xss.htc);',
      '  -moz-binding: url("http://evil.example/xbl.xml");',
      '}',
      'p { line-height: 1.9; }',
    ].join('\n');
    const result = sanitizeCustomCss(raw);
    expect(result.hasSyntaxError).toBe(false);
    expect(result.css).toContain('color: #112233;');
    expect(result.css).toContain('line-height: 1.9;');
    expect(result.css).not.toMatch(/@import|javascript:|expression\(|behavior|-moz-binding/i);
    expect(result.blockedRules.length).toBeGreaterThanOrEqual(4);
  });

  test('strips remote URLs and CSS variables in WeChat mode', () => {
    const raw = `
      p {
        color: #223344;
        background-image: url("https://cdn.example.com/bg.png");
        border-color: var(--accent);
      }
      h1 { --custom-token: #ff0000; font-size: 26px; }
    `;
    const result = sanitizeCustomCss(raw, { forWeChat: true });
    expect(result.hasSyntaxError).toBe(false);
    expect(result.css).toContain('color: #223344;');
    expect(result.css).toContain('font-size: 26px;');
    expect(result.css).not.toContain('https://cdn.example.com');
    expect(result.css).not.toContain('var(--');
    expect(result.css).not.toContain('--custom-token');
    expect(result.blockedRules.length).toBeGreaterThanOrEqual(2);
  });

  test('detects syntax errors and falls back to empty CSS', () => {
    const unclosedBrace = sanitizeCustomCss('h1 { color: red;');
    expect(unclosedBrace.hasSyntaxError).toBe(true);
    expect(unclosedBrace.css).toBe('');
    expect(unclosedBrace.errors.length).toBeGreaterThan(0);

    const extraBrace = sanitizeCustomCss('h1 { color: red; }}');
    expect(extraBrace.hasSyntaxError).toBe(true);
    expect(extraBrace.css).toBe('');

    const unclosedComment = sanitizeCustomCss('/* broken comment h1 { color: red; }');
    expect(unclosedComment.hasSyntaxError).toBe(true);
    expect(unclosedComment.css).toBe('');
  });
});

describe('selector scoping for Shadow DOM and Light DOM', () => {
  test('scopes light-DOM selectors under .sr-card and prevents UI leakage', () => {
    const raw = `
      :root { --accent: #c83e2b; }
      :host { border: 1px solid #000; }
      body { font-family: Georgia, serif; }
      h1, h2 { color: #123456; }
      .sr-card .article-flow p { line-height: 2; }
      .smart-red-export-card blockquote { padding: 12px; }
      @media screen { p { letter-spacing: 0.04em; } }
    `;
    const scoped = scopeCssForLightDom(raw, '.sr-card');
    expect(scoped.hasSyntaxError).toBe(false);
    expect(scoped.css).toContain('.sr-card { --accent: #c83e2b; }');
    expect(scoped.css).toContain('.sr-card { border: 1px solid #000; }');
    expect(scoped.css).toContain('.sr-card { font-family: Georgia, serif; }');
    expect(scoped.css).toContain('.sr-card h1, .sr-card h2 { color: #123456; }');
    expect(scoped.css).toContain('.sr-card .article-flow p { line-height: 2; }');
    expect(scoped.css).toContain('.smart-red-export-card blockquote { padding: 12px; }');
    expect(scoped.css).toContain('@media screen { .sr-card p { letter-spacing: 0.04em; } }');
    expect(scoped.css).not.toMatch(/(^|\s)(:root|:host|body|html)(\s|\{)/);
  });

  test('rewrites :root and body for Shadow DOM while keeping :host', () => {
    const prepared = prepareShadowDomCss(':host { opacity: 1; } :root { --accent: #0055ff; } body { color: #111; }');
    expect(prepared.hasSyntaxError).toBe(false);
    expect(prepared.css).toContain(':host { opacity: 1; }');
    expect(prepared.css).toContain('.sr-card { --accent: #0055ff; }');
    expect(prepared.css).toContain('.sr-card { color: #111; }');
  });
});

describe('Vault stylesheet extraction and loading', () => {
  test('extracts raw CSS from .css files and first css code block from .md notes', () => {
    const cssFile = extractCssFromVaultContent('h1 { color: #333; }', 'styles/brand.css');
    expect(cssFile.hasCodeBlock).toBe(true);
    expect(cssFile.css).toBe('h1 { color: #333; }');

    const mdNote = [
      '# Brand Stylesheet',
      '',
      '```css',
      'h1 { color: #c83e2b; }',
      '```',
      '',
      '```css',
      'h1 { color: #000000; }',
      '```',
    ].join('\n');
    const extracted = extractCssFromVaultContent(mdNote, 'themes/brand.md');
    expect(extracted.hasCodeBlock).toBe(true);
    expect(extracted.css).toBe('h1 { color: #c83e2b; }');

    const missingBlock = extractCssFromVaultContent('# Notes without CSS', 'themes/empty.md');
    expect(missingBlock.hasCodeBlock).toBe(false);
    expect(missingBlock.css).toBe('');
  });

  test('loads Vault files safely and reports missing files without throwing', async () => {
    const cssTFile = new TFile('styles/brand.css', 'brand.css', 'css');
    const mdTFile = new TFile('themes/note.md', 'note.md', 'md');
    const app = new App();
    app.vault.getAbstractFileByPath = (path: string) => {
      if (path === 'styles/brand.css') return cssTFile;
      if (path === 'themes/note.md') return mdTFile;
      return null;
    };
    app.vault.read = async (file: TFile) => {
      if (file.path === 'styles/brand.css') return 'p { color: #123456; }';
      if (file.path === 'themes/note.md') return '```css\nh2 { border-left: 4px solid #c83e2b; }\n```';
      return '';
    };

    const loadedCss = await loadVaultStylesheet(app as any, 'styles/brand.css');
    expect(loadedCss.found).toBe(true);
    expect(loadedCss.css).toBe('p { color: #123456; }');
    expect(loadedCss.error).toBeUndefined();

    const loadedMd = await loadVaultStylesheet(app as any, '[[themes/note.md]]');
    expect(loadedMd.found).toBe(true);
    expect(loadedMd.css).toBe('h2 { border-left: 4px solid #c83e2b; }');

    const missing = await loadVaultStylesheet(app as any, 'styles/does-not-exist.css');
    expect(missing.found).toBe(false);
    expect(missing.css).toBe('');
    expect(missing.error).toContain('styles/does-not-exist.css');
  });

  test('parses frontmatter stylesheet path including wikilinks', () => {
    const meta1 = extractFrontmatterMeta('---\nstylesheet: styles/column-a.css\n---\n# Title');
    expect(meta1.stylesheet).toBe('styles/column-a.css');

    const meta2 = extractFrontmatterMeta('---\nstylesheet: "[[themes/column-b.md]]"\n---\n# Title');
    expect(meta2.stylesheet).toBe('themes/column-b.md');
  });

  test('resolveEffectiveCustomCss respects enabled toggle and scope', () => {
    const base = {
      enabled: true,
      scope: 'xhs' as const,
      inlineCss: 'p { color: red; }',
      vaultStylesheetPath: 'brand.css',
    };
    expect(resolveEffectiveCustomCss(base, 'h1 { color: blue; }', 'xhs')).toBe(
      'h1 { color: blue; }\n\np { color: red; }'
    );
    expect(resolveEffectiveCustomCss(base, 'h1 { color: blue; }', 'wechat')).toBe('');
    expect(resolveEffectiveCustomCss({ ...base, scope: 'wechat' }, 'h1 { color: blue; }', 'wechat')).toContain(
      'h1 { color: blue; }'
    );
    expect(resolveEffectiveCustomCss({ ...base, enabled: false }, 'h1 { color: blue; }', 'xhs')).toBe('');
  });
});

describe('TemplateRenderer custom CSS attachment in Shadow DOM and Light DOM', () => {
  const blocks: SemanticBlock[] = [
    { type: BlockType.Heading, content: 'Custom Heading', metadata: { level: 1 } },
    { type: BlockType.Paragraph, content: 'Custom body text.' },
  ];
  const page = { pageIndex: 0, blocks, hasContinuation: false };

  test('renderCard and renderCoverCard attach a second cached CSSStyleSheet', () => {
    const renderer = new TemplateRenderer();
    const template = getTemplate('swiss-gallery');
    const css = 'h1 { border-bottom: 3px solid #c83e2b; }';

    const hostA = document.createElement('div');
    const shadowA = renderer.renderCard(hostA, blocks, page, template, { customCss: css }) as any;
    expect(shadowA.adoptedStyleSheets).toHaveLength(2);
    expect(shadowA.adoptedStyleSheets[1].toString()).toContain('border-bottom: 3px solid #c83e2b;');

    const hostB = document.createElement('div');
    const shadowB = renderer.renderCoverCard(hostB, template, {
      title: 'Cover Title',
      customCss: css,
    }) as any;
    expect(shadowB.adoptedStyleSheets).toHaveLength(2);
    expect(shadowB.adoptedStyleSheets[1]).toBe(shadowA.adoptedStyleSheets[1]);

    const hostBase = document.createElement('div');
    const shadowBase = renderer.renderCard(hostBase, blocks, page, template) as any;
    expect(shadowBase.adoptedStyleSheets).toHaveLength(1);
  });

  test('renderExportCard and renderExportCoverCard inject scoped light-DOM style and fall back on syntax errors', () => {
    const renderer = new TemplateRenderer();
    const template = getTemplate('swiss-gallery');
    const css = 'h1 { color: #0044aa; } blockquote { background: #fff0f0; }';

    const exportContainer = document.createElement('div');
    renderer.renderExportCard(exportContainer, blocks, page, template, { customCss: css });
    const styleEl = exportContainer.querySelector('style[data-smart-red-custom-css="true"]');
    expect(styleEl).not.toBeNull();
    expect(styleEl?.textContent).toContain('.sr-card h1 { color: #0044aa; }');
    expect(styleEl?.textContent).toContain('.sr-card blockquote { background: #fff0f0; }');

    const coverContainer = document.createElement('div');
    renderer.renderExportCoverCard(coverContainer, template, {
      title: 'Cover',
      customCss: css,
    });
    const coverStyle = coverContainer.querySelector('style[data-smart-red-custom-css="true"]');
    expect(coverStyle).not.toBeNull();
    expect(coverStyle?.textContent).toContain('.sr-card h1 { color: #0044aa; }');

    const brokenContainer = document.createElement('div');
    renderer.renderExportCard(brokenContainer, blocks, page, template, {
      customCss: 'h1 { color: red;',
    });
    expect(brokenContainer.querySelector('style[data-smart-red-custom-css="true"]')).toBeNull();
  });
});

describe('WeChat compiler custom CSS inlining', () => {
  test('merges supported element selectors into inline styles for html and previewHtml while passing audit', () => {
    const template = getTemplate('swiss-gallery');
    const customCss = `
      @import url("https://evil.example/a.css");
      @media (max-width: 600px) { p { font-size: 10px; } }
      h1 { color: #114488; letter-spacing: 0.05em; }
      h2 { border-left: 4px solid #aa2233; }
      h3 { color: #556677; }
      p { line-height: 2.1; }
      blockquote { background-color: #fff7ed; border-left: 4px solid #ea580c; }
      pre { border-radius: 10px; }
      code { color: #be123c; }
      strong { color: #0f766e; }
      em { color: #7c3aed; }
      a { text-decoration: none; }
      a:hover { color: #ff00ff; }
      table { border: 2px solid #cbd5e1; }
      th { background-color: #f8fafc; }
      td { padding: 12px; }
      img { border-radius: 12px; }
      section { word-break: normal; }
    `;
    const blocks: SemanticBlock[] = [
      { type: BlockType.Heading, content: 'Article Title', metadata: { level: 1 } },
      { type: BlockType.Heading, content: 'Section Two', metadata: { level: 2 } },
      { type: BlockType.Heading, content: 'Section Three', metadata: { level: 3 } },
      {
        type: BlockType.Paragraph,
        content: 'Body with **bold**, *italic*, `inline`, and [WeChat](https://mp.weixin.qq.com/s/test).',
      },
      { type: BlockType.Blockquote, content: 'Quoted insight' },
      { type: BlockType.CodeBlock, content: 'const x = 1;' },
      { type: BlockType.Table, content: '| Col |\n|---|\n| Val |' },
      { type: BlockType.Image, content: 'https://cdn.example.com/photo.png', metadata: { alt: 'Photo' } },
    ];

    const result = compileWeChatArticle({
      title: 'Article Title',
      blocks,
      template,
      tokens: resolveTemplateSemanticTokens(template, DEFAULT_SETTINGS.theme),
      options: DEFAULT_SETTINGS.wechat,
      customCss,
    });

    expect(result.audit.hasStyleTag).toBe(false);
    expect(result.audit.hasClassAttr).toBe(false);
    expect(result.audit.hasCssVar).toBe(false);
    for (const output of [result.html, result.previewHtml]) {
      expect(output).toContain('color:#114488;');
      expect(output).toContain('letter-spacing:0.05em;');
      expect(output).toContain('border-left:4px solid #aa2233;');
      expect(output).toContain('color:#556677;');
      expect(output).toContain('line-height:2.1;');
      expect(output).toContain('background-color:#fff7ed;');
      expect(output).toContain('border-left:4px solid #ea580c;');
      expect(output).toContain('border-radius:10px;');
      expect(output).toContain('color:#be123c;');
      expect(output).toContain('color:#0f766e;');
      expect(output).toContain('color:#7c3aed;');
      expect(output).toContain('text-decoration:none;');
      expect(output).toContain('border:2px solid #cbd5e1;');
      expect(output).toContain('background-color:#f8fafc;');
      expect(output).toContain('padding:12px;');
      expect(output).toContain('border-radius:12px;');
      expect(output).toContain('word-break:normal;');
      expect(output).not.toContain('#ff00ff');
      expect(output).not.toContain('font-size:10px');
    }
  });

  test('mergeInlineStyles strips !important, double quotes, and var() values', () => {
    const merged = mergeInlineStyles('color:#111;font-size:15px;', [
      { property: 'font-family', value: '"Songti SC", serif !important' },
      { property: 'color', value: 'var(--accent)' },
    ]);
    expect(merged).toContain("font-family:'Songti SC', serif;");
    expect(merged).toContain('color:#111;');
    expect(merged).not.toContain('!important');
    expect(merged).not.toContain('var(--');
    expect(extractWeChatStyleRules('h1 { color: red;').hasSyntaxError).toBe(true);
  });
});

describe('SmartRedSettingTab custom CSS controls', () => {
  test('remains visible for all 6 flagship templates and validates syntax & missing Vault files', async () => {
    for (const template of FLAGSHIP_TEMPLATES) {
      const app = new App();
      app.vault.getAbstractFileByPath = () => null;
      const plugin = new SmartRedPlugin(app as any);
      plugin.settings = structuredClone({ ...DEFAULT_SETTINGS, template });
      plugin.saveSettings = async () => {};
      plugin.refreshView = () => {};

      const tab = new SmartRedSettingTab(app as any, plugin);
      tab.display();

      const section = tab.containerEl.querySelector('.smart-red-custom-css-section') as HTMLElement;
      expect(section).not.toBeNull();
      expect(section.hidden).toBe(false);
      expect(section.querySelector('[aria-label="内联自定义 CSS"] textarea')).not.toBeNull();
      expect(section.querySelector('[aria-label="笔记库样式表"] input[type="text"]')).not.toBeNull();
      expect(section.querySelector('[aria-label="生效范围"] select')).not.toBeNull();
    }

    const app = new App();
    app.vault.getAbstractFileByPath = () => null;
    const plugin = new SmartRedPlugin(app as any);
    plugin.settings = structuredClone({
      ...DEFAULT_SETTINGS,
      template: 'swiss-gallery',
      customCss: {
        enabled: true,
        scope: 'both',
        inlineCss: 'h1 { color: red;',
        vaultStylesheetPath: 'styles/missing.css',
      },
    });
    plugin.saveSettings = async () => {};
    plugin.refreshView = () => {};

    const tab = new SmartRedSettingTab(app as any, plugin);
    tab.display();
    await new Promise((resolve) => setTimeout(resolve, 10));

    const feedback = tab.containerEl.querySelector('.smart-red-custom-css-feedback') as HTMLElement;
    expect(feedback.hidden).toBe(false);
    expect(feedback.textContent).toContain('未闭合');
    expect(feedback.textContent).toContain('styles/missing.css');

    const resetBtn = tab.containerEl.querySelector(
      '[aria-label="重置自定义 CSS"] button'
    ) as HTMLButtonElement;
    resetBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(plugin.settings.customCss.inlineCss).toBe('');
    expect(plugin.settings.customCss.vaultStylesheetPath).toBe('');
    expect(plugin.settings.customCss.enabled).toBe(true);
    expect(plugin.settings.customCss.scope).toBe('both');
  });
});

describe('RedView custom CSS and frontmatter stylesheet integration', () => {
  test('applies frontmatter stylesheet override to XHS preview, export card, and WeChat output', async () => {
    const noteFile = new TFile('notes/post.md', 'post.md', 'md');
    const globalCss = new TFile('styles/global.css', 'global.css', 'css');
    const noteCss = new TFile('styles/column.md', 'column.md', 'md');

    const app = new App();
    app.workspace.getActiveFile = () => noteFile;
    app.workspace.getLeavesOfType = () => [];
    app.vault.getAbstractFileByPath = (path: string) => {
      if (path === 'styles/global.css') return globalCss;
      if (path === 'styles/column.md') return noteCss;
      return null;
    };
    app.vault.read = async (file: TFile) => {
      if (file.path === 'notes/post.md') {
        return '---\nstylesheet: styles/column.md\n---\n# Post Title\n\nParagraph text.';
      }
      if (file.path === 'styles/global.css') {
        return 'p { color: #0000ff; }';
      }
      if (file.path === 'styles/column.md') {
        return '# Column Theme\n\n```css\np { color: #00aa55; }\n```';
      }
      return '';
    };

    const leaf = new WorkspaceLeaf(app);
    const settings = structuredClone({
      ...DEFAULT_SETTINGS,
      template: 'swiss-gallery' as const,
      cover: { ...DEFAULT_SETTINGS.cover, enabled: false },
      customCss: {
        enabled: true,
        scope: 'both' as const,
        inlineCss: 'h1 { letter-spacing: 0.08em; }',
        vaultStylesheetPath: 'styles/global.css',
      },
    });
    const view = new RedView(leaf as any, settings);
    (view as any).app = app;
    await view.onOpen();
    (view as any).lastRenderKey = null;
    await (view as any).doRefresh();

    const wrapper = (view as any).currentPageEl as HTMLElement;
    const shadow = wrapper.shadowRoot as any;
    expect(shadow.adoptedStyleSheets).toHaveLength(2);
    const sheetText = shadow.adoptedStyleSheets[1].toString();
    expect(sheetText).toContain('#00aa55');
    expect(sheetText).toContain('letter-spacing: 0.08em;');
    expect(sheetText).not.toContain('#0000ff');

    const exportRoot = document.createElement('div');
    const page = (view as any).currentPage();
    const exportCard = (view as any).createExportCard(
      exportRoot,
      page,
      getTemplate('swiss-gallery')
    ) as HTMLElement;
    const exportStyle = exportCard.querySelector('style[data-smart-red-custom-css="true"]');
    expect(exportStyle).not.toBeNull();
    expect(exportStyle?.textContent).toContain('.sr-card p { color: #00aa55; }');

    view.setSettings({ ...settings, outputMode: 'wechat' });
    await (view as any).doRefresh();
    const wechatResult = (view as any).lastWeChatResult;
    expect(wechatResult).not.toBeNull();
    expect(wechatResult.html).toContain('color:#00aa55;');
    expect(wechatResult.html).toContain('letter-spacing:0.08em;');
    expect(wechatResult.audit.hasStyleTag).toBe(false);
    expect(wechatResult.audit.hasClassAttr).toBe(false);
    expect(wechatResult.audit.hasCssVar).toBe(false);

    await view.onClose();
  });
});
