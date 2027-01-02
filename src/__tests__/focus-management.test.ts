import './dom-setup';
import { describe, test, expect, beforeEach, afterEach, spyOn } from 'bun:test';
import { RedView } from '../view';
import SmartRedPlugin from '../main';
import { DEFAULT_SETTINGS, SmartRedSettingTab, type SmartRedSettings } from '../settings';
import { DEFAULT_BRAND_PRESETS } from '../presets';
import { THEME_PRESETS } from '../palettes';
import { TemplateModal } from '../template-modal';
import { PaletteModal } from '../palette-modal';
import { BlockType } from '../types';
import { WorkspaceLeaf, App, TFile } from './obsidian-mock';
import {
  getFocusableElements,
  resolveRemovalFocusTarget,
  withPreservedFocus,
} from '../focus-manager';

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

function dispatchKeyEvent(
  target: EventTarget,
  key: string,
  init: { shiftKey?: boolean } = {}
): void {
  const KeyboardEventCtor = (document.defaultView as any).KeyboardEvent;
  target.dispatchEvent(
    new KeyboardEventCtor('keydown', {
      key,
      shiftKey: Boolean(init.shiftKey),
      bubbles: true,
      cancelable: true,
    })
  );
}

function dispatchMouseDown(target: EventTarget): void {
  const MouseEventCtor = (document.defaultView as any).MouseEvent;
  target.dispatchEvent(new MouseEventCtor('mousedown', { bubbles: true, cancelable: true }));
}

function dispatchChange(el: HTMLElement): void {
  const EventCtor = (el.ownerDocument.defaultView as any).Event;
  el.dispatchEvent(new EventCtor('change', { bubbles: true }));
}

describe('focus-manager utilities', () => {
  let root: HTMLElement;

  beforeEach(() => {
    root = document.createElement('div');
    document.body.appendChild(root);
  });

  afterEach(() => {
    root.remove();
  });

  test('getFocusableElements returns only visible, enabled focusable descendants', () => {
    const visibleBtn = document.createElement('button');
    const disabledBtn = document.createElement('button');
    disabledBtn.disabled = true;
    const hiddenWrap = document.createElement('div');
    hiddenWrap.hidden = true;
    const hiddenBtn = document.createElement('button');
    hiddenWrap.appendChild(hiddenBtn);
    const ariaHiddenBtn = document.createElement('button');
    ariaHiddenBtn.setAttribute('aria-hidden', 'true');
    const input = document.createElement('input');
    input.type = 'text';

    root.append(visibleBtn, disabledBtn, hiddenWrap, ariaHiddenBtn, input);
    expect(getFocusableElements(root)).toEqual([visibleBtn, input]);
  });

  test('withPreservedFocus restores focus inside container and never steals external focus', () => {
    const external = document.createElement('button');
    document.body.appendChild(external);
    try {
      const first = document.createElement('button');
      first.setAttribute('data-focus-key', 'alpha');
      root.appendChild(first);

      external.focus();
      expect(document.activeElement).toBe(external);
      withPreservedFocus(root, () => {
        root.innerHTML = '';
        const rebuilt = document.createElement('button');
        rebuilt.setAttribute('data-focus-key', 'alpha');
        root.appendChild(rebuilt);
      });
      expect(document.activeElement).toBe(external);

      const currentAlpha = root.querySelector('[data-focus-key="alpha"]') as HTMLButtonElement;
      currentAlpha.focus();
      expect(document.activeElement).toBe(currentAlpha);
      withPreservedFocus(root, () => {
        root.innerHTML = '';
        const rebuilt = document.createElement('button');
        rebuilt.setAttribute('data-focus-key', 'alpha');
        root.appendChild(rebuilt);
      });
      const restored = root.querySelector('[data-focus-key="alpha"]') as HTMLButtonElement;
      expect(restored).not.toBe(currentAlpha);
      expect(document.activeElement).toBe(restored);
    } finally {
      external.remove();
    }
  });

  test('resolveRemovalFocusTarget picks next, previous, or fallback', () => {
    const a = document.createElement('button');
    const b = document.createElement('button');
    const fallback = document.createElement('input');

    expect(resolveRemovalFocusTarget([a, b], 0, fallback)).toBe(a);
    expect(resolveRemovalFocusTarget([a, b], 1, fallback)).toBe(b);
    expect(resolveRemovalFocusTarget([a, b], 2, fallback)).toBe(b);
    expect(resolveRemovalFocusTarget([], 0, fallback)).toBe(fallback);
  });
});

describe('RedView focus management & in-place DOM updates', () => {
  let view: RedView;
  let app: App;

  beforeEach(async () => {
    app = makeAppWithFile('# Hello\n\nThis is a test note with some content.');
    const leaf = new WorkspaceLeaf(app);
    view = new RedView(leaf as any, makeFreshSettings());
    (view as any).app = app;
    document.body.appendChild(view.containerEl);
    await view.onOpen();
  });

  afterEach(async () => {
    await view.onClose();
    view.containerEl.remove();
  });

  test('popovers and export menu focus inside on open, sync aria-expanded, and restore trigger focus on Escape', () => {
    const presetBtn = view.containerEl.querySelector('.smart-red-preset-btn') as HTMLButtonElement;
    const presetPopover = view.containerEl.querySelector('.smart-red-preset-popover') as HTMLElement;
    const templateBtn = view.containerEl.querySelector('.smart-red-template-btn') as HTMLButtonElement;
    const stylePopover = view.containerEl.querySelector('.smart-red-style-popover') as HTMLElement;
    const exportCaretBtn = view.containerEl.querySelector('.smart-red-split-caret') as HTMLButtonElement;
    const exportMenu = view.containerEl.querySelector('.smart-red-export-menu') as HTMLElement;

    expect(presetBtn.getAttribute('aria-expanded')).toBe('false');
    expect(templateBtn.getAttribute('aria-expanded')).toBe('false');
    expect(exportCaretBtn.getAttribute('aria-expanded')).toBe('false');

    presetBtn.focus();
    presetBtn.click();
    expect(presetPopover.hidden).toBe(false);
    expect(presetBtn.getAttribute('aria-expanded')).toBe('true');
    expect(presetPopover.contains(document.activeElement)).toBe(true);

    dispatchKeyEvent(document, 'Escape');
    expect(presetPopover.hidden).toBe(true);
    expect(presetBtn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(presetBtn);

    templateBtn.focus();
    templateBtn.click();
    expect(stylePopover.hidden).toBe(false);
    expect(templateBtn.getAttribute('aria-expanded')).toBe('true');
    expect(stylePopover.contains(document.activeElement)).toBe(true);

    dispatchKeyEvent(document, 'Escape');
    expect(stylePopover.hidden).toBe(true);
    expect(templateBtn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(templateBtn);

    exportCaretBtn.focus();
    exportCaretBtn.click();
    expect(exportMenu.hidden).toBe(false);
    expect(exportCaretBtn.getAttribute('aria-expanded')).toBe('true');
    const items = Array.from(
      exportMenu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')
    );
    expect(items).toHaveLength(2);
    expect(document.activeElement).toBe(items[0]);

    dispatchKeyEvent(exportMenu, 'Escape');
    expect(exportMenu.hidden).toBe(true);
    expect(exportCaretBtn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(exportCaretBtn);
  });

  test('exportMenuEl supports ArrowDown, ArrowUp, Home, End, Shift+Tab, and Tab', () => {
    const exportCaretBtn = view.containerEl.querySelector('.smart-red-split-caret') as HTMLButtonElement;
    const exportMenu = view.containerEl.querySelector('.smart-red-export-menu') as HTMLElement;
    const [pngBtn, zipBtn] = Array.from(
      exportMenu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')
    );

    exportCaretBtn.focus();
    exportCaretBtn.click();
    expect(document.activeElement).toBe(pngBtn);

    dispatchKeyEvent(pngBtn, 'ArrowDown');
    expect(document.activeElement).toBe(zipBtn);

    dispatchKeyEvent(zipBtn, 'ArrowDown');
    expect(document.activeElement).toBe(pngBtn);

    dispatchKeyEvent(pngBtn, 'ArrowUp');
    expect(document.activeElement).toBe(zipBtn);

    dispatchKeyEvent(zipBtn, 'Home');
    expect(document.activeElement).toBe(pngBtn);

    dispatchKeyEvent(pngBtn, 'End');
    expect(document.activeElement).toBe(zipBtn);

    dispatchKeyEvent(zipBtn, 'Tab', { shiftKey: true });
    expect(exportMenu.hidden).toBe(true);
    expect(exportCaretBtn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(exportCaretBtn);

    exportCaretBtn.click();
    expect(document.activeElement).toBe(pngBtn);
    dispatchKeyEvent(pngBtn, 'Tab');
    expect(exportMenu.hidden).toBe(true);
    expect(document.activeElement).not.toBe(document.body);
  });

  test('outside mousedown and modal opens close popovers without stealing focus back to trigger', () => {
    const templateBtn = view.containerEl.querySelector('.smart-red-template-btn') as HTMLButtonElement;
    const stylePopover = view.containerEl.querySelector('.smart-red-style-popover') as HTMLElement;
    const outsideBtn = view.containerEl.querySelector('.smart-red-lock-btn') as HTMLButtonElement;

    templateBtn.click();
    expect(stylePopover.hidden).toBe(false);
    outsideBtn.focus();
    dispatchMouseDown(outsideBtn);
    expect(stylePopover.hidden).toBe(true);
    expect(document.activeElement).toBe(outsideBtn);

    const templateModalSpy = spyOn(TemplateModal.prototype, 'open').mockImplementation(function (this: TemplateModal) {
      const btn = document.createElement('button');
      this.contentEl.appendChild(btn);
      document.body.appendChild(this.modalEl);
      btn.focus();
    });
    const paletteModalSpy = spyOn(PaletteModal.prototype, 'open').mockImplementation(function (this: PaletteModal) {
      const btn = document.createElement('button');
      this.contentEl.appendChild(btn);
      document.body.appendChild(this.modalEl);
      btn.focus();
    });

    try {
      templateBtn.click();
      const allTemplatesLink = Array.from(
        stylePopover.querySelectorAll<HTMLButtonElement>('.smart-red-popover-link')
      ).find((el) => el.textContent?.includes('套'))!;
      allTemplatesLink.click();
      expect(stylePopover.hidden).toBe(true);
      expect(document.activeElement).not.toBe(templateBtn);

      templateBtn.click();
      const allPalettesLink = Array.from(
        stylePopover.querySelectorAll<HTMLButtonElement>('.smart-red-popover-link')
      ).find((el) => el.textContent?.trim() === '全部 ▸')!;
      allPalettesLink.click();
      expect(stylePopover.hidden).toBe(true);
      expect(document.activeElement).not.toBe(templateBtn);
    } finally {
      templateModalSpy.mockRestore();
      paletteModalSpy.mockRestore();
      document.querySelectorAll('body > div').forEach((el) => {
        if (el !== view.containerEl) el.remove();
      });
    }
  });

  test('Shift+Tab from first popover control returns to trigger and Tab from last advances logically', () => {
    const presetBtn = view.containerEl.querySelector('.smart-red-preset-btn') as HTMLButtonElement;
    const templateBtn = view.containerEl.querySelector('.smart-red-template-btn') as HTMLButtonElement;
    const presetPopover = view.containerEl.querySelector('.smart-red-preset-popover') as HTMLElement;

    presetBtn.click();
    const focusables = getFocusableElements(presetPopover);
    expect(focusables.length).toBeGreaterThan(1);
    expect(document.activeElement).toBe(focusables[0]);

    dispatchKeyEvent(focusables[0], 'Tab', { shiftKey: true });
    expect(presetPopover.hidden).toBe(true);
    expect(document.activeElement).toBe(presetBtn);

    presetBtn.click();
    const updatedFocusables = getFocusableElements(presetPopover);
    const last = updatedFocusables[updatedFocusables.length - 1];
    last.focus();
    dispatchKeyEvent(last, 'Tab');
    expect(presetPopover.hidden).toBe(true);
    expect(document.activeElement).toBe(templateBtn);
  });

  test('activating flagship template cards and palette pills updates DOM in place and preserves focus', async () => {
    const templateBtn = view.containerEl.querySelector('.smart-red-template-btn') as HTMLButtonElement;
    const stylePopover = view.containerEl.querySelector('.smart-red-style-popover') as HTMLElement;

    templateBtn.click();
    const inkCard = stylePopover.querySelector(
      '.smart-red-flagship-card[data-template-id="ink-editorial"]'
    ) as HTMLButtonElement;
    inkCard.focus();
    inkCard.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(
      stylePopover.querySelector('.smart-red-flagship-card[data-template-id="ink-editorial"]')
    ).toBe(inkCard);
    expect(inkCard.classList.contains('is-active')).toBe(true);
    expect(document.activeElement).toBe(inkCard);

    const palettePills = Array.from(
      stylePopover.querySelectorAll<HTMLButtonElement>('.smart-red-palette-pill')
    );
    const targetPill = palettePills[1];
    const targetId = targetPill.dataset.paletteId!;
    targetPill.focus();
    targetPill.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(
      stylePopover.querySelector(`.smart-red-palette-pill[data-palette-id="${targetId}"]`)
    ).toBe(targetPill);
    expect(targetPill.classList.contains('is-active')).toBe(true);
    expect(document.activeElement).toBe(targetPill);
  });

  test('filmstrip pill and thumbnails update in place without dropping focus and restore focus on metadata rebuild', () => {
    (view as any).documentTitle = '测试标题';
    (view as any).coverRawTitle = '测试标题';
    (view as any).decisions = [
      {
        pageIndex: 0,
        blocks: [{ type: BlockType.Heading, content: '第一页', metadata: { level: 2 } }],
        hasContinuation: true,
      },
      {
        pageIndex: 1,
        blocks: [{ type: BlockType.Paragraph, content: '第二页内容' }],
        hasContinuation: false,
      },
    ];
    (view as any).renderCurrentPage();

    const dock = view.containerEl.querySelector('.smart-red-filmstrip-dock') as HTMLElement;
    const pill = dock.querySelector('.smart-red-filmstrip-pill') as HTMLButtonElement;
    pill.focus();
    pill.click();

    expect(dock.querySelector('.smart-red-filmstrip-pill')).toBe(pill);
    expect(pill.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(pill);

    const thumb1 = dock.querySelector('.smart-red-thumb-item[data-page-index="1"]') as HTMLButtonElement;
    thumb1.focus();
    thumb1.click();
    expect(dock.querySelector('.smart-red-thumb-item[data-page-index="1"]')).toBe(thumb1);
    expect(thumb1.classList.contains('is-active')).toBe(true);
    expect(document.activeElement).toBe(thumb1);

    (view as any).decisions = [
      {
        pageIndex: 0,
        blocks: [{ type: BlockType.Heading, content: '更新后的标题', metadata: { level: 2 } }],
        hasContinuation: true,
      },
      {
        pageIndex: 1,
        blocks: [{ type: BlockType.Paragraph, content: '更新后的正文' }],
        hasContinuation: false,
      },
    ];
    (view as any).renderCurrentPage();
    const rebuiltThumb1 = dock.querySelector('.smart-red-thumb-item[data-page-index="1"]') as HTMLButtonElement;
    expect(document.activeElement).toBe(rebuiltThumb1);

    const lockBtn = view.containerEl.querySelector('.smart-red-lock-btn') as HTMLButtonElement;
    lockBtn.focus();
    (view as any).decisions = [
      {
        pageIndex: 0,
        blocks: [{ type: BlockType.Heading, content: '再次更新', metadata: { level: 2 } }],
        hasContinuation: false,
      },
    ];
    (view as any).renderCurrentPage();
    expect(document.activeElement).toBe(lockBtn);
  });

  test('deleting presets moves focus to next card, previous card, or presetInputEl when empty', async () => {
    const presetBtn = view.containerEl.querySelector('.smart-red-preset-btn') as HTMLButtonElement;
    const popover = view.containerEl.querySelector('.smart-red-preset-popover') as HTMLElement;
    const input = popover.querySelector('.smart-red-preset-input') as HTMLInputElement;

    presetBtn.click();
    expect(popover.querySelectorAll('.smart-red-preset-card')).toHaveLength(3);

    const [firstId, secondId, thirdId] = DEFAULT_BRAND_PRESETS.map((p) => p.id);
    const firstDel = popover.querySelector(
      `[data-preset-id="${firstId}"] .smart-red-preset-card-del`
    ) as HTMLButtonElement;
    firstDel.focus();
    firstDel.click();
    await new Promise((r) => setTimeout(r, 0));
    expect((document.activeElement as HTMLElement)?.dataset.presetId).toBe(secondId);

    const lastDel = popover.querySelector(
      `[data-preset-id="${thirdId}"] .smart-red-preset-card-del`
    ) as HTMLButtonElement;
    lastDel.focus();
    lastDel.click();
    await new Promise((r) => setTimeout(r, 0));
    expect((document.activeElement as HTMLElement)?.dataset.presetId).toBe(secondId);

    const finalDel = popover.querySelector(
      `[data-preset-id="${secondId}"] .smart-red-preset-card-del`
    ) as HTMLButtonElement;
    finalDel.focus();
    finalDel.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(popover.querySelectorAll('.smart-red-preset-card')).toHaveLength(0);
    expect(document.activeElement).toBe(input);
  });

  test('zero positive tabindex attributes exist in RedView DOM', () => {
    const allTabIndex = Array.from(view.containerEl.querySelectorAll<HTMLElement>('[tabindex]'));
    for (const el of allTabIndex) {
      expect(Number(el.getAttribute('tabindex'))).toBeLessThanOrEqual(0);
    }
  });
});

describe('SmartRedSettingTab focus preservation', () => {
  let tab: SmartRedSettingTab;
  let plugin: SmartRedPlugin;

  beforeEach(() => {
    const app = new App();
    plugin = new SmartRedPlugin(app as any);
    let stored = structuredClone({
      ...DEFAULT_SETTINGS,
      template: 'editorial' as SmartRedSettings['template'],
      sidePadding: 100,
      theme: { ...DEFAULT_SETTINGS.theme, boldColor: '#ff0000' },
    });
    plugin.settings = structuredClone(stored);
    plugin.loadData = async () => structuredClone(stored);
    plugin.saveData = async (settings) => {
      stored = structuredClone(settings);
    };
    tab = new SmartRedSettingTab(app as any, plugin);
    document.body.appendChild(tab.containerEl);
    tab.display();
  });

  afterEach(() => {
    tab.containerEl.remove();
  });

  test('resetting a color picker updates in place and keeps focus on the reset button', async () => {
    const resetBtn = tab.containerEl.querySelector(
      '[data-focus-key="color-reset-bold"]'
    ) as HTMLButtonElement;
    const colorInput = tab.containerEl.querySelector(
      '[aria-label="加粗颜色"] input[type="color"]'
    ) as HTMLInputElement;
    expect(resetBtn).not.toBeNull();
    expect(colorInput.value).toBe('#ff0000');

    resetBtn.focus();
    resetBtn.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(plugin.settings.theme.boldColor).toBe('');
    expect(colorInput.value).toBe('#888888');
    expect(tab.containerEl.querySelector('[data-focus-key="color-reset-bold"]')).toBe(resetBtn);
    expect(document.activeElement).toBe(resetBtn);
  });

  test('resetting side padding updates slider in place and keeps focus on the reset button', async () => {
    const resetBtn = tab.containerEl.querySelector(
      '[data-focus-key="side-padding-reset"]'
    ) as HTMLButtonElement;
    const slider = tab.containerEl.querySelector(
      '[data-focus-key="side-padding"]'
    ) as HTMLInputElement;
    expect(resetBtn).not.toBeNull();
    expect(slider.value).toBe('100');

    resetBtn.focus();
    resetBtn.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(plugin.settings.sidePadding).toBe(0);
    expect(Number(slider.value)).not.toBe(100);
    expect(tab.containerEl.querySelector('[data-focus-key="side-padding-reset"]')).toBe(resetBtn);
    expect(document.activeElement).toBe(resetBtn);
  });

  test('changing template and palette dropdowns preserves focus across display() rebuilds', async () => {
    const templateSelect = tab.containerEl.querySelector(
      '[data-focus-key="template"]'
    ) as HTMLSelectElement;
    templateSelect.focus();
    templateSelect.value = 'swiss-gallery';
    dispatchChange(templateSelect);
    await new Promise((r) => setTimeout(r, 0));

    const rebuiltTemplateSelect = tab.containerEl.querySelector(
      '[data-focus-key="template"]'
    ) as HTMLSelectElement;
    expect(plugin.settings.template).toBe('swiss-gallery');
    expect(document.activeElement).toBe(rebuiltTemplateSelect);

    const nextPalette = THEME_PRESETS.find((p) => p.id !== 'template')!;
    const paletteSelect = tab.containerEl.querySelector(
      '[data-focus-key="palette-preset"]'
    ) as HTMLSelectElement;
    paletteSelect.focus();
    paletteSelect.value = nextPalette.id;
    dispatchChange(paletteSelect);
    await new Promise((r) => setTimeout(r, 0));

    const rebuiltPaletteSelect = tab.containerEl.querySelector(
      '[data-focus-key="palette-preset"]'
    ) as HTMLSelectElement;
    expect(plugin.settings.paletteId).toBe(nextPalette.id);
    expect(document.activeElement).toBe(rebuiltPaletteSelect);
  });

  test('display() does not steal focus when document.activeElement is outside containerEl', () => {
    const external = document.createElement('button');
    document.body.appendChild(external);
    try {
      external.focus();
      expect(document.activeElement).toBe(external);
      tab.display();
      expect(document.activeElement).toBe(external);
    } finally {
      external.remove();
    }
  });
});
