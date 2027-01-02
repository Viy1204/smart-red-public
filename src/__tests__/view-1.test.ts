import './dom-setup';
import { describe, test, expect, beforeEach, afterEach, spyOn } from 'bun:test';
import { RedView, VIEW_TYPE_SMART_RED } from '../view';
import { DEFAULT_SETTINGS, type SmartRedSettings } from '../settings';
import { getTemplate } from '../templates/gallery';
import { THEME_PRESETS, resolveTemplateSemanticTokens } from '../palettes';
import { DEFAULT_BRAND_PRESETS, formatPresetRecipe } from '../presets';
import { TemplateModal } from '../template-modal';
import { WorkspaceLeaf, App, TFile } from './obsidian-mock';
import { BlockType } from '../types';

function makeAppWithFile(content: string) {
  const app = new App();
  const file = new TFile('test.md', 'test.md', 'md');
  app.workspace.getActiveFile = () => file;
  app.vault.read = async () => content;
  return app;
}

function makeFreshSettings(overrides: Partial<SmartRedSettings> = {}): SmartRedSettings {
  return {
    ...DEFAULT_SETTINGS,
    brandPresets: DEFAULT_BRAND_PRESETS.map((preset) => ({
      id: preset.id,
      name: preset.name,
      snapshot: { ...preset.snapshot },
    })),
    theme: { ...DEFAULT_SETTINGS.theme },
    cover: { ...DEFAULT_SETTINGS.cover },
    user: { ...DEFAULT_SETTINGS.user },
    wechat: { ...DEFAULT_SETTINGS.wechat },
    ...overrides,
  };
}

function dispatchInputEvent(el: HTMLElement, type: 'input' | 'change'): void {
  const EventCtor = (el.ownerDocument.defaultView as any).Event;
  el.dispatchEvent(new EventCtor(type, { bubbles: true }));
}

function dispatchKeyEvent(target: EventTarget, key: string): void {
  const KeyboardEventCtor = (document.defaultView as any).KeyboardEvent;
  target.dispatchEvent(new KeyboardEventCtor('keydown', { key, bubbles: true }));
}

function dispatchMouseDown(target: EventTarget): void {
  const MouseEventCtor = (document.defaultView as any).MouseEvent;
  target.dispatchEvent(new MouseEventCtor('mousedown', { bubbles: true }));
}

describe('RedView', () => {
  let view: RedView;
  let app: App;
  const originalImage = (window as any).Image;
  const originalFonts = (document as any).fonts;

  beforeEach(() => {
    (window as any).Image = originalImage;
    (document as any).fonts = originalFonts;
    app = makeAppWithFile('# Hello\n\nThis is a test note with some content.');
    const leaf = new WorkspaceLeaf(app);
    view = new RedView(leaf as any, makeFreshSettings());
    (view as any).app = app;
  });

  afterEach(async () => {
    await view.onClose();
  });

  test('has correct view type', () => {
    expect(view.getViewType()).toBe(VIEW_TYPE_SMART_RED);
    expect(view.getDisplayText()).toBe('Smart RED');
    expect(view.getIcon()).toBe('image');
  });

  test('setSettings updates template preference', () => {
    view.setSettings(makeFreshSettings({ template: 'noir-magazine' }));
    expect((view as any).pluginSettings.template).toBe('noir-magazine');
  });

  test('single-row studio top bar renders exact contract structure and export split menu', async () => {
    await view.onOpen();

    expect(view.containerEl.querySelectorAll('.smart-red-toolbar-row-primary')).toHaveLength(1);
    expect(view.containerEl.querySelectorAll('.smart-red-toolbar-row-secondary')).toHaveLength(0);
    expect(view.containerEl.querySelector('.smart-red-mode-switch [data-mode="xhs"]')?.classList.contains('is-active')).toBe(true);
    expect(view.containerEl.querySelector('.smart-red-preset-label')?.textContent).toBe('自定义组合');
    expect(view.containerEl.querySelector('.smart-red-lock-btn')?.textContent).toBe('锁定');

    const exportSplit = view.containerEl.querySelector('.smart-red-export-split') as HTMLElement;
    expect(exportSplit.hidden).toBe(false);
    expect(view.containerEl.querySelector('.smart-red-wechat-copy-btn')?.hasAttribute('hidden')).toBe(true);

    const exportMenu = view.containerEl.querySelector('.smart-red-export-menu') as HTMLElement;
    expect(exportMenu.hidden).toBe(true);

    const exportTitles = Array.from(
      view.containerEl.querySelectorAll('.smart-red-export-btn')
    ).map((btn) => btn.querySelector('.smart-red-menu-item-title')?.textContent ?? btn.textContent);
    expect(exportTitles).toEqual(['复制', 'PNG', 'ZIP']);

    const caret = view.containerEl.querySelector('.smart-red-split-caret') as HTMLButtonElement;
    caret.click();
    expect(exportMenu.hidden).toBe(false);
    expect(caret.classList.contains('is-open')).toBe(true);
    expect(exportMenu.textContent).toContain('导出当前页');
    expect(exportMenu.textContent).toContain('导出全部页');

    dispatchKeyEvent(document, 'Escape');
    expect(exportMenu.hidden).toBe(true);
    expect(caret.classList.contains('is-open')).toBe(false);
  });

  test('brand preset popover shows 3 built-in starter presets, applies in 1 click, deletes, and saves', async () => {
    let savedSettings = makeFreshSettings();
    const leaf = new WorkspaceLeaf(app);
    view = new RedView(leaf as any, makeFreshSettings(), async (settings) => {
      savedSettings = settings;
    });
    (view as any).app = app;
    await view.onOpen();

    const presetBtn = view.containerEl.querySelector('.smart-red-preset-btn') as HTMLButtonElement;
    const popover = view.containerEl.querySelector('.smart-red-preset-popover') as HTMLElement;
    expect(popover.hidden).toBe(true);

    presetBtn.click();
    expect(popover.hidden).toBe(false);
    expect(presetBtn.classList.contains('is-open')).toBe(true);

    const cards = Array.from(popover.querySelectorAll('.smart-red-preset-card')) as HTMLElement[];
    expect(cards).toHaveLength(3);
    expect(cards.map((c) => c.querySelector('.smart-red-preset-card-name')?.textContent)).toEqual([
      'AI 深度专栏',
      '森绿周刊',
      '深墨随笔',
    ]);
    expect(cards[0].querySelector('.smart-red-preset-card-recipe')?.textContent).toBe(
      formatPresetRecipe(DEFAULT_BRAND_PRESETS[0])
    );

    cards[1].click();
    await new Promise((r) => setTimeout(r, 0));

    expect(popover.hidden).toBe(true);
    expect((view as any).pluginSettings.activePresetId).toBe('forest-weekly');
    expect((view as any).pluginSettings.template).toBe('chromatic-poster');
    expect(savedSettings.activePresetId).toBe('forest-weekly');
    expect(presetBtn.querySelector('.smart-red-preset-label')?.textContent).toBe('森绿周刊');
    expect((presetBtn.querySelector('.smart-red-preset-dot') as HTMLElement).hidden).toBe(false);

    presetBtn.click();
    expect(popover.querySelector('[data-preset-id="forest-weekly"]')?.classList.contains('is-active')).toBe(true);

    const input = popover.querySelector('.smart-red-preset-input') as HTMLInputElement;
    input.value = 'HR 周刊';
    dispatchKeyEvent(input, 'Enter');
    await new Promise((r) => setTimeout(r, 0));

    expect(savedSettings.brandPresets).toHaveLength(4);
    expect(presetBtn.querySelector('.smart-red-preset-label')?.textContent).toBe('HR 周刊');
    const createdId = savedSettings.activePresetId!;

    const delBtn = popover.querySelector(
      `[data-preset-id="${createdId}"] .smart-red-preset-card-del`
    ) as HTMLButtonElement;
    delBtn.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(savedSettings.brandPresets).toHaveLength(3);
    expect(savedSettings.activePresetId).toBeUndefined();
    expect(presetBtn.querySelector('.smart-red-preset-label')?.textContent).toBe('自定义组合');
  });

  test('style popover renders flagship templates, sorted curated palettes, opens TemplateModal, and clears activePresetId on manual edit', async () => {
    let savedSettings = makeFreshSettings();
    const leaf = new WorkspaceLeaf(app);
    view = new RedView(leaf as any, makeFreshSettings(), async (settings) => {
      savedSettings = settings;
    });
    (view as any).app = app;
    await view.onOpen();

    const styleBtn = view.containerEl.querySelector('.smart-red-template-btn') as HTMLButtonElement;
    const stylePopover = view.containerEl.querySelector('.smart-red-style-popover') as HTMLElement;
    const initialTemplate = getTemplate(DEFAULT_SETTINGS.template);
    const initialTokens = resolveTemplateSemanticTokens(initialTemplate, DEFAULT_SETTINGS.theme);

    expect(styleBtn.getAttribute('aria-label')).toBe('选择模板');
    expect(styleBtn.querySelector('.smart-red-template-label')?.textContent).toBe(
      `${initialTemplate.displayName} · 默认配色`
    );
    expect(styleBtn.style.getPropertyValue('--smart-red-template-dot')).toBe(initialTokens.accent);
    expect(styleBtn.querySelector('.smart-red-template-caret')?.getAttribute('aria-hidden')).toBe('true');
    expect(stylePopover.hidden).toBe(true);

    styleBtn.click();
    expect(stylePopover.hidden).toBe(false);
    expect(styleBtn.classList.contains('is-open')).toBe(true);

    const flagshipCards = Array.from(
      stylePopover.querySelectorAll('.smart-red-flagship-card')
    ) as HTMLButtonElement[];
    expect(flagshipCards.map((c) => c.dataset.templateId)).toEqual([
      'swiss-gallery',
      'chromatic-poster',
      'ink-editorial',
    ]);
    expect(stylePopover.textContent).toContain('全部 27 套 ▸');

    const palettePills = Array.from(
      stylePopover.querySelectorAll('.smart-red-palette-pill')
    ) as HTMLButtonElement[];
    const curatedCount = THEME_PRESETS.filter((p) => p.group === 'curated').length;
    expect(palettePills).toHaveLength(1 + curatedCount);
    expect(palettePills[0].dataset.paletteId).toBe('template');
    expect(stylePopover.textContent).toContain('推荐浅色系');

    stylePopover.querySelectorAll('.smart-red-xhs-only').forEach((el) => {
      expect((el as HTMLElement).hidden).toBe(false);
    });
    stylePopover.querySelectorAll('.smart-red-wechat-only').forEach((el) => {
      expect((el as HTMLElement).hidden).toBe(true);
    });

    const presetCard = view.containerEl.querySelector(
      '[data-preset-id="ai-deep-column"]'
    ) as HTMLElement;
    presetCard.click();
    await new Promise((r) => setTimeout(r, 0));
    expect((view as any).pluginSettings.activePresetId).toBe('ai-deep-column');

    styleBtn.click();
    const inkCard = stylePopover.querySelector(
      '.smart-red-flagship-card[data-template-id="ink-editorial"]'
    ) as HTMLButtonElement;
    inkCard.click();
    await new Promise((r) => setTimeout(r, 0));

    expect((view as any).pluginSettings.template).toBe('ink-editorial');
    expect((view as any).pluginSettings.activePresetId).toBeUndefined();
    expect(view.containerEl.querySelector('.smart-red-preset-label')?.textContent).toBe('自定义组合');
    expect(stylePopover.textContent).toContain('推荐深色系');
    const firstCuratedId = (stylePopover.querySelectorAll('.smart-red-palette-pill')[1] as HTMLButtonElement)
      .dataset.paletteId;
    const firstCurated = THEME_PRESETS.find((p) => p.id === firstCuratedId);
    expect(firstCurated?.tone).toBe('dark');

    const allTemplatesLink = Array.from(
      stylePopover.querySelectorAll('.smart-red-popover-link')
    ).find((el) => el.textContent?.includes('全部 27 套')) as HTMLButtonElement;

    let openedModal: TemplateModal | null = null;
    const originalOpen = TemplateModal.prototype.open;
    const openSpy = spyOn(TemplateModal.prototype, 'open').mockImplementation(function (this: TemplateModal) {
      openedModal = this;
      return originalOpen.call(this);
    });

    try {
      allTemplatesLink.click();
      expect(stylePopover.hidden).toBe(true);
      expect(openedModal).not.toBeNull();

      let targetCard = openedModal!.contentEl.querySelector(
        '[data-template-id="warm-zine"]'
      ) as HTMLButtonElement | null;
      if (!targetCard) {
        const allTab = openedModal!.contentEl.querySelector(
          '.smart-red-template-segments button[data-category="all"]'
        ) as HTMLButtonElement | null;
        allTab?.click();
        targetCard = openedModal!.contentEl.querySelector(
          '[data-template-id="warm-zine"]'
        ) as HTMLButtonElement | null;
      }
      expect(targetCard).not.toBeNull();
      targetCard!.click();
      await new Promise((r) => setTimeout(r, 0));

      const nextTemplate = getTemplate('warm-zine');
      const nextTokens = resolveTemplateSemanticTokens(nextTemplate, savedSettings.theme);
      expect(savedSettings.template).toBe('warm-zine');
      expect(styleBtn.querySelector('.smart-red-template-label')?.textContent).toBe(
        `${nextTemplate.displayName} · 默认配色`
      );
      expect(styleBtn.style.getPropertyValue('--smart-red-template-dot')).toBe(nextTokens.accent);
    } finally {
      openSpy.mockRestore();
    }
  });

  test('XHS style controls update cover, reading rhythm, sliders, header/footer switches, chrome size, and font family', async () => {
    let savedSettings = makeFreshSettings({ activePresetId: 'ai-deep-column' });
    const leaf = new WorkspaceLeaf(app);
    view = new RedView(leaf as any, savedSettings, async (settings) => {
      savedSettings = settings;
    });
    (view as any).app = app;
    await view.onOpen();

    const styleBtn = view.containerEl.querySelector('.smart-red-template-btn') as HTMLButtonElement;
    styleBtn.click();
    const stylePopover = view.containerEl.querySelector('.smart-red-style-popover') as HTMLElement;

    const segRow = stylePopover.querySelector('[data-cover-layout="poster"]')?.parentElement as HTMLElement;
    expect(segRow.hidden).toBe(false);
    (stylePopover.querySelector('[data-cover-layout="poster"]') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 0));
    expect(savedSettings.cover.layout).toBe('poster');
    expect(savedSettings.activePresetId).toBeUndefined();

    const coverSwitch = stylePopover.querySelector(
      '.smart-red-inline-switch-wrap .smart-red-switch'
    ) as HTMLButtonElement;
    coverSwitch.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(savedSettings.cover.enabled).toBe(false);
    expect(coverSwitch.getAttribute('aria-checked')).toBe('false');
    expect(segRow.hidden).toBe(true);

    const rhythmSeg = stylePopover.querySelector('.smart-red-rhythm-seg') as HTMLElement;
    expect(rhythmSeg).not.toBeNull();
    expect(
      Array.from(rhythmSeg.querySelectorAll('[data-rhythm-id]')).map((el) => (el as HTMLElement).dataset.rhythmId)
    ).toEqual(['longform', 'editorial', 'airy']);
    const editorialBtn = rhythmSeg.querySelector('[data-rhythm-id="editorial"]') as HTMLButtonElement;
    editorialBtn.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(savedSettings.fontSize).toBe(38);
    expect(savedSettings.sidePadding).toBe(92);
    expect(savedSettings.theme.spacing).toBe(34);
    expect(savedSettings.theme.lineHeight).toBe(1.62);
    expect(savedSettings.theme.letterSpacing).toBe(0.015);
    expect(savedSettings.activePresetId).toBeUndefined();
    expect(editorialBtn.classList.contains('is-active')).toBe(true);

    const fontSlider = stylePopover.querySelector('.smart-red-font-slider') as HTMLInputElement;
    expect(fontSlider.min).toBe('24');
    expect(fontSlider.max).toBe('42');
    fontSlider.value = '35';
    dispatchInputEvent(fontSlider, 'input');
    await new Promise((r) => setTimeout(r, 0));
    expect(savedSettings.fontSize).toBe(35);
    expect(stylePopover.querySelector('.smart-red-font-size-label')?.textContent).toBe('35px');
    expect(editorialBtn.classList.contains('is-active')).toBe(false);

    const sideSlider = stylePopover.querySelector('.smart-red-side-slider') as HTMLInputElement;
    expect(sideSlider.min).toBe('40');
    expect(sideSlider.max).toBe('140');
    sideSlider.value = '92';
    dispatchInputEvent(sideSlider, 'change');
    await new Promise((r) => setTimeout(r, 0));
    expect(savedSettings.sidePadding).toBe(92);
    expect(stylePopover.querySelector('.smart-red-side-size-label')?.textContent).toBe('92px');

    const showHeaderSwitch = stylePopover.querySelector('.smart-red-show-header-switch') as HTMLButtonElement;
    expect(showHeaderSwitch.getAttribute('aria-checked')).toBe('true');
    showHeaderSwitch.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(savedSettings.user.showHeader).toBe(false);
    expect(showHeaderSwitch.getAttribute('aria-checked')).toBe('false');

    const showFooterSwitch = stylePopover.querySelector('.smart-red-show-footer-switch') as HTMLButtonElement;
    expect(showFooterSwitch.getAttribute('aria-checked')).toBe('true');
    showFooterSwitch.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(savedSettings.user.showFooter).toBe(false);
    expect(showFooterSwitch.getAttribute('aria-checked')).toBe('false');

    const chromeButtons = Array.from(
      stylePopover.querySelectorAll('.smart-red-chrome-step-btn')
    ) as HTMLButtonElement[];
    chromeButtons[1].click();
    await new Promise((r) => setTimeout(r, 0));
    expect(savedSettings.chromeFontSize).toBe(DEFAULT_SETTINGS.chromeFontSize + 1);
    expect(stylePopover.querySelector('.smart-red-chrome-size-label')?.textContent).toBe('23px');

    const select = stylePopover.querySelector('.smart-red-font-select') as HTMLSelectElement;
    expect(select.options.length).toBeGreaterThanOrEqual(9);
    expect(Array.from(select.options).map((option) => option.textContent)).toContain('霞鹜文楷');
    select.value = select.options[1].value;
    dispatchInputEvent(select, 'change');
    await new Promise((r) => setTimeout(r, 0));
    expect(savedSettings.theme.fontFamily).toBe(select.options[1].value);

    document.body.appendChild(view.containerEl);
    try {
      const stage = view.containerEl.querySelector('.smart-red-preview-container') as HTMLElement;
      dispatchMouseDown(stage);
      expect(stylePopover.hidden).toBe(true);
    } finally {
      view.containerEl.remove();
    }
  });

  test('WeChat mode hides all XHS-only controls and hides 暗色模拟 on dark templates', async () => {
    await view.onOpen();

    const wechatModeBtn = view.containerEl.querySelector(
      '.smart-red-mode-switch [data-mode="wechat"]'
    ) as HTMLButtonElement;
    wechatModeBtn.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(view.containerEl.querySelector('.smart-red-view')?.classList.contains('is-wechat-mode')).toBe(true);
    expect((view.containerEl.querySelector('.smart-red-export-split') as HTMLElement).hidden).toBe(true);
    expect((view.containerEl.querySelector('.smart-red-wechat-copy-btn') as HTMLElement).hidden).toBe(false);
    expect((view.containerEl.querySelector('.smart-red-wechat-bar') as HTMLElement).hidden).toBe(false);
    expect((view.containerEl.querySelector('.smart-red-canvas-arrow.is-prev') as HTMLElement).hidden).toBe(true);
    expect((view.containerEl.querySelector('.smart-red-canvas-arrow.is-next') as HTMLElement).hidden).toBe(true);
    expect((view.containerEl.querySelector('.smart-red-filmstrip-dock') as HTMLElement).hidden).toBe(true);

    const darkBtn = view.containerEl.querySelector('.smart-red-wechat-dark-btn') as HTMLButtonElement;
    expect(darkBtn.hidden).toBe(false);

    (view.containerEl.querySelector('.smart-red-template-btn') as HTMLButtonElement).click();
    const stylePopover = view.containerEl.querySelector('.smart-red-style-popover') as HTMLElement;
    stylePopover.querySelectorAll('.smart-red-xhs-only').forEach((el) => {
      expect((el as HTMLElement).hidden).toBe(true);
    });
    expect(stylePopover.querySelector('.smart-red-rhythm-seg')?.closest('.smart-red-xhs-only')).not.toBeNull();
    expect(stylePopover.querySelector('.smart-red-show-header-switch')?.closest('.smart-red-xhs-only')).not.toBeNull();
    expect(stylePopover.querySelector('.smart-red-show-footer-switch')?.closest('.smart-red-xhs-only')).not.toBeNull();
    expect((stylePopover.querySelector('.smart-red-rhythm-seg')?.closest('.smart-red-xhs-only') as HTMLElement).hidden).toBe(true);
    expect((stylePopover.querySelector('.smart-red-show-header-switch')?.closest('.smart-red-xhs-only') as HTMLElement).hidden).toBe(true);
    expect((stylePopover.querySelector('.smart-red-show-footer-switch')?.closest('.smart-red-xhs-only') as HTMLElement).hidden).toBe(true);
    stylePopover.querySelectorAll('.smart-red-wechat-only').forEach((el) => {
      expect((el as HTMLElement).hidden).toBe(false);
    });

    const wechatFsSlider = stylePopover.querySelector('.smart-red-wechat-fs-slider') as HTMLInputElement;
    expect(wechatFsSlider.min).toBe('14');
    expect(wechatFsSlider.max).toBe('18');
    wechatFsSlider.value = '17';
    dispatchInputEvent(wechatFsSlider, 'input');
    await new Promise((r) => setTimeout(r, 0));
    expect((view as any).pluginSettings.wechat.baseFontSize).toBe(17);
    expect(stylePopover.querySelector('.smart-red-wechat-fs-label')?.textContent).toBe('17px');

    (stylePopover.querySelector('[data-divider-mode="hairline"]') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 0));
    expect((view as any).pluginSettings.wechat.dividerMode).toBe('hairline');
    expect(view.containerEl.querySelector('.smart-red-wechat-divider-btn')?.textContent).toBe('分页符 · 细线');

    const refsSwitch = stylePopover.querySelector('.smart-red-wechat-refs-switch') as HTMLButtonElement;
    refsSwitch.click();
    await new Promise((r) => setTimeout(r, 0));
    expect((view as any).pluginSettings.wechat.appendReferences).toBe(false);
    expect(refsSwitch.getAttribute('aria-checked')).toBe('false');

    (stylePopover.querySelector('.smart-red-flagship-card[data-template-id="ink-editorial"]') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 0));
    expect(darkBtn.hidden).toBe(true);
  });

  test('floating canvas arrows and 3:4 filmstrip dock render and navigate pages', async () => {
    await view.onOpen();
    (view as any).documentTitle = '测试标题';
    (view as any).coverRawTitle = '测试标题';
    (view as any).decisions = [
      {
        pageIndex: 0,
        blocks: [{ type: BlockType.Heading, content: '荷塘月色节选', metadata: { level: 2 } }],
        hasContinuation: true,
      },
      {
        pageIndex: 1,
        blocks: [{ type: BlockType.Paragraph, content: '第二页内容溢出测试' }],
        hasContinuation: false,
        isOverflow: true,
      },
    ];
    (view as any).renderCurrentPage();

    const prevArrow = view.containerEl.querySelector('.smart-red-canvas-arrow.is-prev') as HTMLButtonElement;
    const nextArrow = view.containerEl.querySelector('.smart-red-canvas-arrow.is-next') as HTMLButtonElement;
    expect(prevArrow.hidden).toBe(false);
    expect(nextArrow.hidden).toBe(false);
    expect(prevArrow.disabled).toBe(true);
    expect(nextArrow.disabled).toBe(false);

    const dock = view.containerEl.querySelector('.smart-red-filmstrip-dock') as HTMLElement;
    expect(dock.hidden).toBe(false);
    expect(dock.querySelector('.smart-red-page-indicator')?.textContent).toBe('第 1 / 3 页');
    expect((dock.querySelector('.smart-red-pill-dot') as HTMLElement).hidden).toBe(false);
    expect(dock.querySelector('.smart-red-filmstrip-overflow')?.textContent).toBe('第 3 页溢出');
    expect(dock.querySelector('.smart-red-filmstrip-tray')).toBeNull();

    (dock.querySelector('.smart-red-filmstrip-pill') as HTMLButtonElement).click();
    const tray = dock.querySelector('.smart-red-filmstrip-tray') as HTMLElement;
    expect(tray).not.toBeNull();
    const items = Array.from(tray.querySelectorAll('.smart-red-thumb-item')) as HTMLButtonElement[];
    expect(items).toHaveLength(3);
    expect(items[0].querySelector('.smart-red-thumb-caption')?.textContent).toBe('1 · 封面');
    expect(items[1].querySelector('.smart-red-thumb-caption')?.textContent).toBe('2 · 荷塘月色节选');
    expect(items[2].classList.contains('is-overflow')).toBe(true);

    items[1].click();
    expect((view as any).currentPageIndex).toBe(1);
    expect(prevArrow.disabled).toBe(false);
    expect(nextArrow.disabled).toBe(false);
  });

  test('extracts H1 as document title and falls back to file name', () => {
    const h1Title = (view as any).extractDocumentTitle(
      [
        { type: 'heading', content: '**真正的文章标题**', metadata: { level: 1 } },
        { type: 'paragraph', content: '正文' },
      ],
      new TFile('fallback.md', 'fallback.md', 'md')
    );
    const fallbackTitle = (view as any).extractDocumentTitle(
      [{ type: 'paragraph', content: '正文' }],
      new TFile('fallback.md', 'fallback.md', 'md')
    );

    expect(h1Title).toBe('真正的文章标题');
    expect(fallbackTitle).toBe('fallback');
  });

  test('waits for document fonts before measuring pages', async () => {
    let resolved = false;
    (document as any).fonts = {
      ready: new Promise<void>((resolve) => {
        setTimeout(() => {
          resolved = true;
          resolve();
        }, 0);
      }),
    };

    await (view as any).waitForFonts();

    expect(resolved).toBe(true);
  });

  test('skips broken images before pagination', async () => {
    class BrokenImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 0;
      naturalHeight = 0;
      width = 0;
      height = 0;
      set src(_value: string) {
        setTimeout(() => this.onerror?.(), 0);
      }
    }
    (window as any).Image = BrokenImage;

    const blocks = await (view as any).prepareBlocksForRender(
      [
        { type: BlockType.Paragraph, content: '前文' },
        { type: BlockType.Image, content: 'missing.png', metadata: { alt: '图片' } },
        { type: BlockType.Paragraph, content: '后文' },
      ],
      new TFile('folder/test.md', 'test.md', 'md')
    );

    expect(blocks.map((block: any) => block.type)).toEqual([
      BlockType.Paragraph,
      BlockType.Paragraph,
    ]);
  });

  test('keeps valid images with natural dimensions and resolved vault path', async () => {
    class LoadedImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 1200;
      naturalHeight = 800;
      width = 1200;
      height = 800;
      set src(_value: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    }
    (window as any).Image = LoadedImage;
    app.vault.getAbstractFileByPath = (path: string) =>
      path === 'folder/image.png' ? new TFile(path, 'image.png', 'png') : null;
    app.vault.getResourcePath = (file: any) => `app://resource/${file.path}`;

    const blocks = await (view as any).prepareBlocksForRender(
      [{ type: BlockType.Image, content: './image.png', metadata: { alt: '图片' } }],
      new TFile('folder/test.md', 'test.md', 'md')
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0].content).toBe('app://resource/folder/image.png');
    expect(blocks[0].metadata.naturalWidth).toBe(1200);
    expect(blocks[0].metadata.naturalHeight).toBe(800);
  });

  test('measures valid images from natural dimensions instead of fixed height', () => {
    const height = (view as any).measureImageBlockHeight(
      {
        type: BlockType.Image,
        content: 'ok.png',
        metadata: { naturalWidth: 1200, naturalHeight: 600 },
      },
      900
    );

    expect(height).toBe(504);
  });

  test('available content height uses a tighter footer reserve', () => {
    const template = getTemplate('editorial');
    const cardPadding = template.cardPadding;
    const available = (view as any).getAvailableContentHeight(template);
    const oldConservativeAvailable = 1440 - (cardPadding + 36) - (cardPadding + 96) - 12;
    const withoutFooterAvailable = 1440 - (cardPadding + 36) - cardPadding;

    expect(available).toBeGreaterThan(oldConservativeAvailable);
    expect(available).toBeLessThan(withoutFooterAvailable);
  });

  test('flagship available content height uses vertical padding and chrome gaps and reclaims 60px without footer', () => {
    for (const id of ['swiss-gallery', 'chromatic-poster', 'ink-editorial'] as const) {
      const template = getTemplate(id);
      view.setSettings(makeFreshSettings({ template: id, user: { ...DEFAULT_SETTINGS.user, showHeader: true, showFooter: true } }));
      const withFooter = (view as any).getAvailableContentHeight(template);
      expect(withFooter).toBe(1160);

      view.setSettings(makeFreshSettings({ template: id, user: { ...DEFAULT_SETTINGS.user, showHeader: true, showFooter: false } }));
      const withoutFooter = (view as any).getAvailableContentHeight(template);
      expect(withoutFooter).toBe(1220);
      expect(withoutFooter - withFooter).toBe(60);
    }
  });

  test('page fit measurement can ignore the final block trailing margin', () => {
    const root = document.createElement('main');
    const first = document.createElement('p');
    const second = document.createElement('p');
    first.style.marginBottom = '20px';
    second.style.marginTop = '8px';
    second.style.marginBottom = '30px';
    (first as any).getBoundingClientRect = () => ({ height: 100 });
    (second as any).getBoundingClientRect = () => ({ height: 50 });
    root.appendChild(first);
    root.appendChild(second);
    document.body.appendChild(root);

    try {
      expect((view as any).measureElementHeight(root)).toBe(200);
      expect((view as any).measureElementHeight(root, false)).toBe(170);
    } finally {
      root.remove();
    }
  });

  test('page fit measurement handles negative collapsed margins', () => {
    const root = document.createElement('main');
    const first = document.createElement('p');
    const second = document.createElement('p');
    first.style.marginBottom = '24px';
    second.style.marginTop = '-24px';
    (first as any).getBoundingClientRect = () => ({ height: 100 });
    (second as any).getBoundingClientRect = () => ({ height: 50 });
    root.appendChild(first);
    root.appendChild(second);
    document.body.appendChild(root);

    try {
      expect((view as any).measureElementHeight(root, false)).toBe(150);
    } finally {
      root.remove();
    }
  });

  test('page fit measurement prefers measurable children over fixed flow height', () => {
    const root = document.createElement('main');
    const child = document.createElement('p');
    child.style.marginBottom = '24px';
    (root as any).getBoundingClientRect = () => ({ height: 1222 });
    Object.defineProperty(root, 'scrollHeight', { configurable: true, value: 1222 });
    (child as any).getBoundingClientRect = () => ({ height: 120 });
    root.appendChild(child);
    document.body.appendChild(root);

    try {
      expect((view as any).measureElementHeight(root, false)).toBe(120);
      expect((view as any).measureElementHeight(root, true)).toBe(144);
    } finally {
      root.remove();
    }
  });

  test('toggleLock switches lock state', () => {
    expect((view as any).isLocked).toBe(false);
    (view as any).toggleLock();
    expect((view as any).isLocked).toBe(true);
    (view as any).toggleLock();
    expect((view as any).isLocked).toBe(false);
  });

  test('navigation updates page index', async () => {
    await view.onOpen();
    await new Promise((r) => setTimeout(r, 50));
    const decisions = (view as any).decisions;
    if (decisions.length > 1) {
      (view as any).nextPage();
      expect((view as any).currentPageIndex).toBe(1);
      (view as any).prevPage();
      expect((view as any).currentPageIndex).toBe(0);
    }
  });

  test('renders preview container on open', async () => {
    await view.onOpen();
    const container = (view as any).previewContainer;
    expect(container).not.toBeNull();
    expect(container.classList.contains('smart-red-preview-container')).toBe(true);
  });

  test('shows empty state for non-markdown file', async () => {
    app.workspace.getActiveFile = () => new TFile('test.txt', 'test.txt', 'txt');
    await view.onOpen();
    expect((view as any).decisions.length).toBe(0);
  });

  test('onOpen registers workspace and vault events', async () => {
    await view.onOpen();
    expect((view as any).registeredEvents.length).toBeGreaterThanOrEqual(3);
  });

  test('onClose cancels pending work, listeners, and observers', async () => {
    await view.onOpen();
    await view.onClose();
    expect((view as any).pendingRaf).toBeNull();
    expect((view as any).resizeObserver).toBeNull();
    expect((view as any).documentMouseDownHandler).toBeNull();
    expect((view as any).documentKeyDownHandler).toBeNull();
  });

  test('WeChat mode doRefresh skips waitForFonts, resolveAvatar, resolveCoverImage, prepareBlocksForRender, and loadImageDimensions', async () => {
    app.vault.read = async () => '---\ncover: https://example.com/cover.png\n---\n# 公众号标题\n\n正文段落\n\n![图](https://example.com/body.png)';
    view.setSettings(makeFreshSettings({
      outputMode: 'wechat',
      user: { ...DEFAULT_SETTINGS.user, avatar: 'https://example.com/avatar.png' },
    }));
    await view.onOpen();
    if ((view as any).pendingRaf !== null) {
      window.cancelAnimationFrame((view as any).pendingRaf);
      (view as any).pendingRaf = null;
    }
    (view as any).lastRenderKey = null;

    const waitForFontsSpy = spyOn(view as any, 'waitForFonts');
    const resolveAvatarSpy = spyOn(view as any, 'resolveAvatar');
    const resolveCoverSpy = spyOn(view as any, 'resolveCoverImage');
    const prepareBlocksSpy = spyOn(view as any, 'prepareBlocksForRender');
    const loadDimsSpy = spyOn(view as any, 'loadImageDimensions');

    await (view as any).doRefresh();

    expect((view as any).lastWeChatResult).not.toBeNull();
    expect((view as any).decisions).toEqual([]);
    expect((view as any).currentPageIndex).toBe(0);
    expect(waitForFontsSpy).not.toHaveBeenCalled();
    expect(resolveAvatarSpy).not.toHaveBeenCalled();
    expect(resolveCoverSpy).not.toHaveBeenCalled();
    expect(prepareBlocksSpy).not.toHaveBeenCalled();
    expect(loadDimsSpy).not.toHaveBeenCalled();
  });

  test('Xiaohongshu mode doRefresh launches waitForFonts, resolveAvatar, resolveCoverImage, and prepareBlocksForRender concurrently', async () => {
    app.vault.read = async () => '---\ncover: https://example.com/cover.png\n---\n# 标题\n\n正文\n\n![图](https://example.com/body.png)';
    view.setSettings(makeFreshSettings({
      outputMode: 'xhs',
      user: { ...DEFAULT_SETTINGS.user, avatar: 'https://example.com/avatar.png' },
    }));
    await view.onOpen();
    if ((view as any).pendingRaf !== null) {
      window.cancelAnimationFrame((view as any).pendingRaf);
      (view as any).pendingRaf = null;
    }
    (view as any).lastRenderKey = null;

    const started: string[] = [];
    const resolvers: Array<() => void> = [];
    const defer = <T>(name: string, value: T) =>
      new Promise<T>((resolve) => {
        started.push(name);
        resolvers.push(() => resolve(value));
      });

    spyOn(view as any, 'waitForFonts').mockImplementation(() => defer('fonts', undefined));
    spyOn(view as any, 'resolveAvatar').mockImplementation(() => defer('avatar', 'https://example.com/avatar.png'));
    spyOn(view as any, 'resolveCoverImage').mockImplementation(() => defer('cover', 'https://example.com/cover.png'));
    spyOn(view as any, 'prepareBlocksForRender').mockImplementation(() =>
      defer('blocks', [{ type: BlockType.Paragraph, content: '正文' }])
    );

    const refreshPromise = (view as any).doRefresh();
    await new Promise((r) => setTimeout(r, 0));

    expect(started).toEqual(['fonts', 'avatar', 'cover', 'blocks']);
    expect(resolvers).toHaveLength(4);

    for (const resolve of resolvers) resolve();
    await refreshPromise;

    expect((view as any).resolvedAvatar).toBe('https://example.com/avatar.png');
    expect((view as any).resolvedCoverImage).toBe('https://example.com/cover.png');
    expect((view as any).lastWeChatResult).toBeNull();
  });

  test('stale Xiaohongshu doRefresh does not overwrite state after a newer refresh resolves', async () => {
    app.vault.read = async () => '# 标题\n\n正文';
    await view.onOpen();
    if ((view as any).pendingRaf !== null) {
      window.cancelAnimationFrame((view as any).pendingRaf);
      (view as any).pendingRaf = null;
    }
    (view as any).lastRenderKey = null;

    let releaseFirst!: () => void;
    let callCount = 0;
    spyOn(view as any, 'waitForFonts').mockImplementation(() => {
      callCount++;
      if (callCount === 1) {
        return new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      }
      return Promise.resolve();
    });
    spyOn(view as any, 'resolveAvatar').mockImplementation(async () =>
      callCount === 1 ? 'https://example.com/stale-avatar.png' : 'https://example.com/fresh-avatar.png'
    );
    spyOn(view as any, 'resolveCoverImage').mockImplementation(async () =>
      callCount === 1 ? 'https://example.com/stale-cover.png' : 'https://example.com/fresh-cover.png'
    );
    spyOn(view as any, 'prepareBlocksForRender').mockImplementation(async () => [
      { type: BlockType.Paragraph, content: '正文' },
    ]);

    const first = (view as any).doRefresh();
    await new Promise((r) => setTimeout(r, 0));
    const second = (view as any).doRefresh();
    await second;

    expect((view as any).resolvedAvatar).toBe('https://example.com/fresh-avatar.png');
    expect((view as any).resolvedCoverImage).toBe('https://example.com/fresh-cover.png');

    releaseFirst();
    await first;

    expect((view as any).resolvedAvatar).toBe('https://example.com/fresh-avatar.png');
    expect((view as any).resolvedCoverImage).toBe('https://example.com/fresh-cover.png');
  });

  test('repeated Xiaohongshu refreshes reuse cached image dimensions without new Image probes', async () => {
    let imageProbes = 0;
    class CountingImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 800;
      naturalHeight = 600;
      width = 800;
      height = 600;
      constructor() {
        imageProbes++;
      }
      set src(_value: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    }
    (window as any).Image = CountingImage;
    (document as any).fonts = { ready: Promise.resolve() };
    app.vault.read = async () => '---\ncover: https://example.com/cover.png\n---\n# 标题\n\n![图](https://example.com/body.png)';
    view.setSettings(makeFreshSettings({
      outputMode: 'xhs',
      user: { ...DEFAULT_SETTINGS.user, avatar: 'https://example.com/avatar.png' },
    }));
    await view.onOpen();
    if ((view as any).pendingRaf !== null) {
      window.cancelAnimationFrame((view as any).pendingRaf);
      (view as any).pendingRaf = null;
    }
    (view as any).lastRenderKey = null;
    imageProbes = 0;

    await (view as any).doRefresh();
    expect(imageProbes).toBe(3);

    (view as any).lastRenderKey = null;
    await (view as any).doRefresh();
    expect(imageProbes).toBe(3);
  });

  test('concurrent loadImageDimensions calls share one probe and failures are not cached', async () => {
    let probes = 0;
    let shouldFail = true;
    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 640;
      naturalHeight = 480;
      width = 640;
      height = 480;
      constructor() {
        probes++;
      }
      set src(_value: string) {
        setTimeout(() => {
          if (shouldFail) {
            this.onerror?.();
          } else {
            this.onload?.();
          }
        }, 5);
      }
    }
    (window as any).Image = MockImage;

    const [failA, failB] = await Promise.all([
      (view as any).loadImageDimensions('https://example.com/flaky.png'),
      (view as any).loadImageDimensions('https://example.com/flaky.png'),
    ]);
    expect(failA).toBeNull();
    expect(failB).toBeNull();
    expect(probes).toBe(1);
    expect((view as any).imageDimensionsCache.size).toBe(0);
    expect((view as any).imageDimensionsInFlight.size).toBe(0);

    shouldFail = false;
    const [okA, okB] = await Promise.all([
      (view as any).loadImageDimensions('https://example.com/flaky.png'),
      (view as any).loadImageDimensions('https://example.com/flaky.png'),
    ]);
    expect(okA).toEqual({ width: 640, height: 480 });
    expect(okB).toEqual({ width: 640, height: 480 });
    expect(probes).toBe(2);
    expect((view as any).imageDimensionsCache.size).toBe(1);
    expect((view as any).imageDimensionsInFlight.size).toBe(0);
  });

  test('image dimension cache is bounded at 128 entries and cleared in onClose', async () => {
    class InstantImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 100;
      naturalHeight = 100;
      width = 100;
      height = 100;
      set src(_value: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    }
    (window as any).Image = InstantImage;

    for (let i = 0; i < 130; i++) {
      await (view as any).loadImageDimensions(`https://example.com/img-${i}.png`);
    }

    expect((view as any).imageDimensionsCache.size).toBe(128);
    expect((view as any).imageDimensionsCache.has('https://example.com/img-0.png')).toBe(false);
    expect((view as any).imageDimensionsCache.has('https://example.com/img-1.png')).toBe(false);
    expect((view as any).imageDimensionsCache.has('https://example.com/img-2.png')).toBe(true);
    expect((view as any).imageDimensionsCache.has('https://example.com/img-129.png')).toBe(true);

    (view as any).imageDimensionsInFlight.set('https://example.com/pending.png', new Promise(() => {}));
    await view.onClose();

    expect((view as any).imageDimensionsCache.size).toBe(0);
    expect((view as any).imageDimensionsInFlight.size).toBe(0);
  });

  test('vault modify event on an image file invalidates its cached dimensions', async () => {
    let vaultModifyHandler: ((file: any) => void) | null = null;
    app.vault.on = (event: string, cb: (file: any) => void) => {
      if (event === 'modify') vaultModifyHandler = cb;
      return { event, cb };
    };
    app.vault.getResourcePath = (file: any) => `app://resource/${file.path}?1`;

    let width = 400;
    let probes = 0;
    class DynamicImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = width;
      naturalHeight = 300;
      width = width;
      height = 300;
      constructor() {
        probes++;
      }
      set src(_value: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    }
    (window as any).Image = DynamicImage;

    await view.onOpen();
    const imgFile = new TFile('assets/photo.png', 'photo.png', 'png');
    const url = app.vault.getResourcePath(imgFile);

    const first = await (view as any).loadImageDimensions(url);
    expect(first).toEqual({ width: 400, height: 300 });
    expect(probes).toBe(1);

    const cached = await (view as any).loadImageDimensions(url);
    expect(cached).toEqual({ width: 400, height: 300 });
    expect(probes).toBe(1);

    width = 900;
    vaultModifyHandler?.(imgFile);

    const reloaded = await (view as any).loadImageDimensions(url);
    expect(reloaded).toEqual({ width: 900, height: 300 });
    expect(probes).toBe(2);
  });
});
