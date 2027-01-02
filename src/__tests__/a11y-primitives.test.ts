import './dom-setup';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { App, TFile, WorkspaceLeaf } from './obsidian-mock';
import { RedView } from '../view';
import { DEFAULT_SETTINGS } from '../settings';
import { WeChatInspectorModal } from '../wechat-inspector-modal';
import { compileWeChatArticle } from '../wechat-compiler';
import { getTemplate } from '../templates/gallery';
import { resolveTemplateSemanticTokens } from '../palettes';
import { BlockType } from '../types';

describe('accessibility primitives', () => {
  let app: App;
  let leaf: WorkspaceLeaf;
  let view: RedView;
  let originalFonts: FontFaceSet | undefined;

  beforeEach(async () => {
    app = new App();
    leaf = new WorkspaceLeaf();
    originalFonts = document.fonts;
    view = new RedView(leaf as any, { ...DEFAULT_SETTINGS }, () => {});
    (view as any).app = app;
    await view.onOpen();
  });

  afterEach(async () => {
    Object.defineProperty(document, 'fonts', { value: originalFonts, configurable: true });
    await view.onClose();
  });

  test('font fallback renders inline warning badge and links via aria-describedby', () => {
    Object.defineProperty(document, 'fonts', {
      value: { check: () => false },
      configurable: true,
    });
    const select = view.containerEl.querySelector('.smart-red-font-select') as HTMLSelectElement;
    const badge = view.containerEl.querySelector('.smart-red-font-fallback-badge') as HTMLSpanElement;
    expect(select).not.toBeNull();
    expect(badge).not.toBeNull();

    select.hidden = false;
    select.value = select.options[1]?.value || '';
    (view as any).updateFontAvailability();

    expect(select.classList.contains('is-fallback')).toBe(true);
    expect(badge.hidden).toBe(false);
    expect(badge.textContent).toContain('⚠ 回退');
    expect(select.getAttribute('aria-describedby')).toBe(badge.id);

    Object.defineProperty(document, 'fonts', {
      value: { check: () => true },
      configurable: true,
    });
    (view as any).updateFontAvailability();

    expect(select.classList.contains('is-fallback')).toBe(false);
    expect(badge.hidden).toBe(true);
    expect(select.getAttribute('aria-describedby')).toBeNull();
  });

  test('filmstrip overflow thumbnail renders triangular ! badge, caption marker, and accessible suffix', () => {
    (view as any).documentTitle = '测试文档';
    (view as any).coverRawTitle = '测试文档';
    (view as any).decisions = [
      {
        pageIndex: 0,
        blocks: [{ type: BlockType.Paragraph, content: '第一页' }],
        hasContinuation: false,
        isOverflow: false,
      },
      {
        pageIndex: 1,
        blocks: [{ type: BlockType.Heading, content: '溢出章节', metadata: { level: 2 } }],
        hasContinuation: false,
        isOverflow: true,
      },
    ];
    (view as any).renderCurrentPage();

    const pill = view.containerEl.querySelector('.smart-red-filmstrip-pill') as HTMLButtonElement;
    pill.click();

    const items = Array.from(view.containerEl.querySelectorAll('.smart-red-thumb-item')) as HTMLButtonElement[];
    expect(items).toHaveLength(3);
    expect(items[0].getAttribute('aria-label')).not.toContain('（内容溢出）');
    expect(items[0].querySelector('.smart-red-thumb-overflow-badge')).toBeNull();

    expect(items[2].classList.contains('is-overflow')).toBe(true);
    expect(items[2].getAttribute('aria-label')).toContain('（内容溢出）');
    expect(items[2].querySelector('.smart-red-thumb-overflow-dot')).toBeNull();
    expect(items[2].querySelector('.smart-red-thumb-overflow-badge')?.textContent).toBe('!');
    expect(items[2].querySelector('.smart-red-thumb-caption')?.textContent).toContain('⚠');
  });

  test('overflow preview and inspector containers are keyboard-focusable regions', async () => {
    const previewContainer = view.containerEl.querySelector('.smart-red-preview-container') as HTMLElement;
    expect(previewContainer.getAttribute('tabindex')).toBe('0');
    expect(previewContainer.getAttribute('role')).toBe('region');
    expect(previewContainer.getAttribute('aria-label')).toBeTruthy();

    const template = getTemplate('swiss-gallery');
    const result = compileWeChatArticle({
      title: 'WeChat Test',
      blocks: [{ type: BlockType.Paragraph, content: '正文内容' }],
      template,
      tokens: resolveTemplateSemanticTokens(template, DEFAULT_SETTINGS.theme),
      options: DEFAULT_SETTINGS.wechat,
    });
    (view as any).pluginSettings = { ...DEFAULT_SETTINGS, outputMode: 'wechat' };
    (view as any).lastWeChatResult = result;
    (view as any).renderCurrentPage();

    const wechatShell = view.containerEl.querySelector('.smart-red-wechat-shell') as HTMLElement;
    expect(wechatShell).not.toBeNull();
    expect(wechatShell.getAttribute('tabindex')).toBe('0');
    expect(wechatShell.getAttribute('role')).toBe('region');
    expect(wechatShell.getAttribute('aria-label')).toBeTruthy();

    const modal = new WeChatInspectorModal(app as any, result, 'ignore', () => {});
    modal.open();
    const pre = modal.contentEl.querySelector('.smart-red-inspector-code') as HTMLElement;
    expect(pre).not.toBeNull();
    expect(pre.getAttribute('tabindex')).toBe('0');
    expect(pre.getAttribute('role')).toBe('region');
    expect(pre.getAttribute('aria-label')).toBeTruthy();
    modal.close();
  });
});
