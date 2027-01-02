import './dom-setup';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { App, TFile, WorkspaceLeaf } from './obsidian-mock';
import {
  SR_ONLY_CLASS,
  bindPopoverTrigger,
  buildLabelInName,
  createA11yId,
  createLiveRegion,
  setCurrentPageState,
  setGroupRole,
  setLabelInName,
  setPoliteStatusAttributes,
  setPopoverExpanded,
  setPressedState,
} from '../a11y';
import { RedView } from '../view';
import { TemplateModal } from '../template-modal';
import { DEFAULT_SETTINGS, type SmartRedSettings } from '../settings';
import { getTemplate } from '../templates/gallery';
import { BlockType } from '../types';

function makeFreshSettings(): SmartRedSettings {
  return {
    ...DEFAULT_SETTINGS,
    theme: { ...DEFAULT_SETTINGS.theme },
    user: { ...DEFAULT_SETTINGS.user },
    cover: { ...DEFAULT_SETTINGS.cover },
    wechat: { ...DEFAULT_SETTINGS.wechat },
    brandPresets: DEFAULT_SETTINGS.brandPresets.map((p) => ({
      ...p,
      theme: { ...p.theme },
    })),
  };
}

describe('a11y helper module', () => {
  test('buildLabelInName and setLabelInName start with visible text and include purpose', () => {
    expect(buildLabelInName('自定义组合', '品牌预设')).toBe('自定义组合，品牌预设');
    expect(buildLabelInName('H-', '缩小页眉页脚字号', ' ')).toBe('H- 缩小页眉页脚字号');
    expect(buildLabelInName('', '品牌预设')).toBe('品牌预设');
    expect(buildLabelInName('自定义组合', '')).toBe('自定义组合');

    const btn = document.createElement('button');
    const result = setLabelInName(btn, '画廊 · 默认配色', '选择模板');
    expect(result).toBe('画廊 · 默认配色，选择模板');
    expect(btn.getAttribute('aria-label')).toBe('画廊 · 默认配色，选择模板');
  });

  test('setPressedState and setCurrentPageState sync classes and ARIA states', () => {
    const toggle = document.createElement('button');
    setPressedState(toggle, true);
    expect(toggle.classList.contains('is-active')).toBe(true);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    setPressedState(toggle, false);
    expect(toggle.classList.contains('is-active')).toBe(false);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');

    const thumb = document.createElement('button');
    setCurrentPageState(thumb, true);
    expect(thumb.classList.contains('is-active')).toBe(true);
    expect(thumb.getAttribute('aria-current')).toBe('page');

    setCurrentPageState(thumb, false);
    expect(thumb.classList.contains('is-active')).toBe(false);
    expect(thumb.getAttribute('aria-current')).toBeNull();
  });

  test('bindPopoverTrigger and setPopoverExpanded manage popup attributes and visibility', () => {
    const trigger = document.createElement('button');
    const popup = document.createElement('div');
    const id = createA11yId('test-popover');

    bindPopoverTrigger(trigger, popup, 'dialog', id);
    expect(popup.id).toBe(id);
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(trigger.getAttribute('aria-controls')).toBe(id);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    setPopoverExpanded(trigger, popup, true);
    expect(popup.hidden).toBe(false);
    expect(trigger.classList.contains('is-open')).toBe(true);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    setPopoverExpanded(trigger, popup, false);
    expect(popup.hidden).toBe(true);
    expect(trigger.classList.contains('is-open')).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  test('setGroupRole and setPoliteStatusAttributes apply standard ARIA roles', () => {
    const group = document.createElement('div');
    setGroupRole(group, '封面布局');
    expect(group.getAttribute('role')).toBe('group');
    expect(group.getAttribute('aria-label')).toBe('封面布局');

    const status = document.createElement('div');
    setPoliteStatusAttributes(status, true);
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.getAttribute('aria-atomic')).toBe('true');
  });

  test('createLiveRegion mounts a persistent visually hidden region and deduplicates announcements', () => {
    const host = document.createElement('div');
    const live = createLiveRegion(host);

    expect(live.element.classList.contains(SR_ONLY_CLASS)).toBe(true);
    expect(live.element.getAttribute('role')).toBe('status');
    expect(live.element.getAttribute('aria-live')).toBe('polite');
    expect(live.element.getAttribute('aria-atomic')).toBe('true');
    expect(live.element.textContent).toBe('');

    live.announce('第 1 / 3 页');
    expect(live.element.textContent).toBe('第 1 / 3 页');

    // Duplicate announcement should be ignored (does not touch DOM)
    live.element.textContent = 'unchanged-sentinel';
    live.announce('第 1 / 3 页');
    expect(live.element.textContent).toBe('unchanged-sentinel');

    // Whitespace-only announcement should be ignored
    live.announce('   ');
    expect(live.element.textContent).toBe('unchanged-sentinel');

    // New message announces
    live.announce('第 2 / 3 页');
    expect(live.element.textContent).toBe('第 2 / 3 页');

    // Returning to an earlier message announces again
    live.announce('第 1 / 3 页');
    expect(live.element.textContent).toBe('第 1 / 3 页');

    live.clear();
    expect(live.element.textContent).toBe('');
  });
});

describe('RedView ARIA states, Label-in-Name, groups, and live regions', () => {
  let app: App;
  let view: RedView;

  beforeEach(async () => {
    app = new App();
    const leaf = new WorkspaceLeaf(app);
    view = new RedView(leaf as any, makeFreshSettings());
    (view as any).app = app;
    await view.onOpen();
  });

  afterEach(async () => {
    await view.onClose();
  });

  test('presetBtn, templateBtn, and exportCaretBtn expose Label-in-Name and popover ARIA states', async () => {
    const presetBtn = view.containerEl.querySelector('.smart-red-preset-btn') as HTMLButtonElement;
    const presetPopover = view.containerEl.querySelector('.smart-red-preset-popover') as HTMLElement;
    const templateBtn = view.containerEl.querySelector('.smart-red-template-btn') as HTMLButtonElement;
    const stylePopover = view.containerEl.querySelector('.smart-red-style-popover') as HTMLElement;
    const exportCaretBtn = view.containerEl.querySelector('.smart-red-split-caret') as HTMLButtonElement;
    const exportMenu = view.containerEl.querySelector('.smart-red-export-menu') as HTMLElement;

    // Label-in-Name starts with visible text
    const presetVisible = presetBtn.querySelector('.smart-red-preset-label')!.textContent!;
    expect(presetBtn.getAttribute('aria-label')).toBe(`${presetVisible}，品牌预设`);
    expect(presetBtn.getAttribute('aria-label')!.startsWith(presetVisible)).toBe(true);

    const templateVisible = templateBtn.querySelector('.smart-red-template-label')!.textContent!;
    expect(templateBtn.getAttribute('aria-label')).toBe(`${templateVisible}，选择模板`);
    expect(templateBtn.getAttribute('aria-label')!.startsWith(templateVisible)).toBe(true);

    // Popover triggers: aria-haspopup, aria-controls, aria-expanded
    expect(presetBtn.getAttribute('aria-haspopup')).toBe('dialog');
    expect(presetBtn.getAttribute('aria-controls')).toBe(presetPopover.id);
    expect(presetPopover.id).toBeTruthy();
    expect(presetBtn.getAttribute('aria-expanded')).toBe('false');

    expect(templateBtn.getAttribute('aria-haspopup')).toBe('dialog');
    expect(templateBtn.getAttribute('aria-controls')).toBe(stylePopover.id);
    expect(stylePopover.id).toBeTruthy();
    expect(templateBtn.getAttribute('aria-expanded')).toBe('false');

    expect(exportCaretBtn.getAttribute('aria-haspopup')).toBe('menu');
    expect(exportCaretBtn.getAttribute('aria-controls')).toBe(exportMenu.id);
    expect(exportMenu.id).toBeTruthy();
    expect(exportCaretBtn.getAttribute('aria-expanded')).toBe('false');

    // Opening preset popover updates aria-expanded
    presetBtn.click();
    expect(presetBtn.getAttribute('aria-expanded')).toBe('true');
    expect(templateBtn.getAttribute('aria-expanded')).toBe('false');
    expect(exportCaretBtn.getAttribute('aria-expanded')).toBe('false');

    // Selecting a preset updates presetBtn aria-label to start with new preset name
    const presetCard = presetPopover.querySelector('[data-preset-id="forest-weekly"]') as HTMLElement;
    presetCard.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(presetBtn.getAttribute('aria-expanded')).toBe('false');
    expect(presetBtn.getAttribute('aria-label')).toBe('森绿周刊，品牌预设');

    // Opening style popover and export menu
    templateBtn.click();
    expect(templateBtn.getAttribute('aria-expanded')).toBe('true');
    expect(presetBtn.getAttribute('aria-expanded')).toBe('false');

    exportCaretBtn.click();
    expect(exportCaretBtn.getAttribute('aria-expanded')).toBe('true');
    expect(templateBtn.getAttribute('aria-expanded')).toBe('false');

    // Clicking exportCaretBtn again closes it
    exportCaretBtn.click();
    expect(exportCaretBtn.getAttribute('aria-expanded')).toBe('false');
  });

  test('all 9 toggle/selection groups sync aria-pressed with .is-active, group roles exist, and H-/H+ have accessible names', async () => {
    // 1. Mode switch
    const xhsBtn = view.containerEl.querySelector('[data-mode="xhs"]') as HTMLButtonElement;
    const wechatBtn = view.containerEl.querySelector('[data-mode="wechat"]') as HTMLButtonElement;
    expect(xhsBtn.getAttribute('aria-pressed')).toBe('true');
    expect(xhsBtn.classList.contains('is-active')).toBe(true);
    expect(wechatBtn.getAttribute('aria-pressed')).toBe('false');
    expect(wechatBtn.classList.contains('is-active')).toBe(false);

    // 2. Lock button
    const lockBtn = view.containerEl.querySelector('.smart-red-lock-btn') as HTMLButtonElement;
    expect(lockBtn.getAttribute('aria-pressed')).toBe('false');
    lockBtn.click();
    expect(lockBtn.getAttribute('aria-pressed')).toBe('true');
    expect(lockBtn.classList.contains('is-active')).toBe(true);
    lockBtn.click();
    expect(lockBtn.getAttribute('aria-pressed')).toBe('false');
    expect(lockBtn.classList.contains('is-active')).toBe(false);

    // Open style popover to inspect flagship, palette, cover layout, rhythm, and H-/H+
    const stylePopover = view.containerEl.querySelector('.smart-red-style-popover') as HTMLElement;
    const flagshipGrid = stylePopover.querySelector('.smart-red-flagship-grid') as HTMLElement;
    const paletteGrid = stylePopover.querySelector('.smart-red-palette-grid') as HTMLElement;
    const coverLayoutSeg = stylePopover.querySelector('[data-cover-layout]')!.parentElement as HTMLElement;
    const wechatDividerSeg = stylePopover.querySelector('[data-divider-mode]')!.parentElement as HTMLElement;

    // Group roles & Chinese aria-labels
    expect(flagshipGrid.getAttribute('role')).toBe('group');
    expect(flagshipGrid.getAttribute('aria-label')).toBe('旗舰模板');
    expect(paletteGrid.getAttribute('role')).toBe('group');
    expect(paletteGrid.getAttribute('aria-label')).toBe('语义配色');
    expect(coverLayoutSeg.getAttribute('role')).toBe('group');
    expect(coverLayoutSeg.getAttribute('aria-label')).toBe('封面布局');
    expect(wechatDividerSeg.getAttribute('role')).toBe('group');
    expect(wechatDividerSeg.getAttribute('aria-label')).toBe('分页符处理');

    // H- and H+ accessible names
    const chromeBtns = Array.from(
      stylePopover.querySelectorAll('.smart-red-chrome-step-btn')
    ) as HTMLButtonElement[];
    expect(chromeBtns).toHaveLength(2);
    expect(chromeBtns[0].textContent).toBe('H-');
    expect(chromeBtns[0].getAttribute('aria-label')).toBe('H- 缩小页眉页脚字号');
    expect(chromeBtns[1].textContent).toBe('H+');
    expect(chromeBtns[1].getAttribute('aria-label')).toBe('H+ 放大页眉页脚字号');

    // 3. Flagship cards
    const flagshipCards = Array.from(
      flagshipGrid.querySelectorAll<HTMLButtonElement>('[data-template-id]')
    );
    expect(flagshipCards.some((c) => c.getAttribute('aria-pressed') === 'true')).toBe(true);
    for (const card of flagshipCards) {
      expect(card.getAttribute('aria-pressed')).toBe(String(card.classList.contains('is-active')));
    }

    // 4. Palette pills
    const palettePills = Array.from(
      paletteGrid.querySelectorAll<HTMLButtonElement>('[data-palette-id]')
    );
    expect(palettePills[0].getAttribute('aria-pressed')).toBe('true');
    for (const pill of palettePills) {
      expect(pill.getAttribute('aria-pressed')).toBe(String(pill.classList.contains('is-active')));
    }

    // 5. Cover layout buttons
    const coverBtns = Array.from(
      coverLayoutSeg.querySelectorAll<HTMLButtonElement>('[data-cover-layout]')
    );
    expect(coverBtns.some((b) => b.getAttribute('aria-pressed') === 'true')).toBe(true);
    for (const btn of coverBtns) {
      expect(btn.getAttribute('aria-pressed')).toBe(String(btn.classList.contains('is-active')));
    }

    // 6. Reading rhythm buttons
    const rhythmBtns = Array.from(
      stylePopover.querySelectorAll<HTMLButtonElement>('[data-rhythm-id]')
    );
    for (const btn of rhythmBtns) {
      expect(btn.getAttribute('aria-pressed')).toBe(String(btn.classList.contains('is-active')));
    }

    // Switch to WeChat mode for 7, 8, 9
    wechatBtn.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(wechatBtn.getAttribute('aria-pressed')).toBe('true');
    expect(xhsBtn.getAttribute('aria-pressed')).toBe('false');

    // 7. wechatDarkBtn
    const wechatDarkBtn = view.containerEl.querySelector('.smart-red-wechat-dark-btn') as HTMLButtonElement;
    expect(wechatDarkBtn.getAttribute('aria-pressed')).toBe('false');
    wechatDarkBtn.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(wechatDarkBtn.getAttribute('aria-pressed')).toBe('true');
    expect(wechatDarkBtn.classList.contains('is-active')).toBe(true);

    // 8 & 9. wechatDividerBtn and wechatDividerSegEl
    const wechatDividerBtn = view.containerEl.querySelector('.smart-red-wechat-divider-btn') as HTMLButtonElement;
    expect(wechatDividerBtn.getAttribute('aria-pressed')).toBe('false');
    const ignoreSeg = wechatDividerSeg.querySelector('[data-divider-mode="ignore"]') as HTMLButtonElement;
    const hairlineSeg = wechatDividerSeg.querySelector('[data-divider-mode="hairline"]') as HTMLButtonElement;
    expect(ignoreSeg.getAttribute('aria-pressed')).toBe('true');
    expect(hairlineSeg.getAttribute('aria-pressed')).toBe('false');

    wechatDividerBtn.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(wechatDividerBtn.getAttribute('aria-pressed')).toBe('true');
    expect(ignoreSeg.getAttribute('aria-pressed')).toBe('false');
    expect(hairlineSeg.getAttribute('aria-pressed')).toBe('true');
  });

  test('filmstrip thumbnails expose aria-current="page" and overflow sr-only text, and notices announce via polite live regions', () => {
    const liveRegion = view.containerEl.querySelector('.smart-red-live-region') as HTMLElement;
    expect(liveRegion).not.toBeNull();
    expect(liveRegion.classList.contains(SR_ONLY_CLASS)).toBe(true);
    expect(liveRegion.getAttribute('role')).toBe('status');
    expect(liveRegion.getAttribute('aria-live')).toBe('polite');
    expect(liveRegion.getAttribute('aria-atomic')).toBe('true');

    // Populate 19 pages with page 2 overflowing to test aria-current, overflow text, and 18-page limit warning
    (view as any).pluginSettings.cover.enabled = false;
    (view as any).decisions = Array.from({ length: 19 }, (_, idx) => ({
      pageIndex: idx,
      totalPages: 19,
      blocks: [{ type: BlockType.Paragraph, content: `第 ${idx + 1} 页内容` }],
      isOverflow: idx === 1,
    }));
    (view as any).filmstripExpanded = true;
    (view as any).currentPageIndex = 0;
    (view as any).renderCurrentPage();

    const thumbs = Array.from(
      view.containerEl.querySelectorAll<HTMLButtonElement>('.smart-red-thumb-item')
    );
    expect(thumbs).toHaveLength(19);
    expect(thumbs[0].getAttribute('aria-current')).toBe('page');
    expect(thumbs[1].getAttribute('aria-current')).toBeNull();

    // Overflow thumbnail includes visually hidden overflow text
    const overflowSr = thumbs[1].querySelector(`.${SR_ONLY_CLASS}`);
    expect(overflowSr).not.toBeNull();
    expect(overflowSr!.textContent).toContain('溢出');
    expect(thumbs[0].querySelector(`.${SR_ONLY_CLASS}`)).toBeNull();

    // navIndicator and 18-page limit warning have polite status roles
    const navIndicator = view.containerEl.querySelector('.smart-red-page-indicator') as HTMLElement;
    expect(navIndicator.getAttribute('role')).toBe('status');
    expect(navIndicator.getAttribute('aria-live')).toBe('polite');

    const limitWarn = view.containerEl.querySelector('.smart-red-page-limit-warn') as HTMLElement;
    expect(limitWarn).not.toBeNull();
    expect(limitWarn.getAttribute('role')).toBe('status');
    expect(limitWarn.getAttribute('aria-live')).toBe('polite');
    expect(liveRegion.textContent).toBe('第 1 / 19 页，超出 18 图上限');

    // Navigate to page 2 -> updates aria-current and live region
    thumbs[1].click();
    const updatedThumbs = Array.from(
      view.containerEl.querySelectorAll<HTMLButtonElement>('.smart-red-thumb-item')
    );
    expect(updatedThumbs[0].getAttribute('aria-current')).toBeNull();
    expect(updatedThumbs[1].getAttribute('aria-current')).toBe('page');
    expect(liveRegion.textContent).toBe('第 2 / 19 页，超出 18 图上限');
  });

  test('wechatNotice hides decorative info icon and announces local-image notice politely', () => {
    const liveRegion = view.containerEl.querySelector('.smart-red-live-region') as HTMLElement;
    (view as any).pluginSettings.outputMode = 'wechat';
    (view as any).lastWeChatResult = {
      html: '<section><p>hello</p></section>',
      previewHtml: '<section><p>hello</p></section>',
      plainText: 'hello',
      audit: {
        localImages: [{ fileName: 'lotus-pond.png', alt: '荷塘', src: 'lotus-pond.png' }],
        externalLinks: [],
        warnings: [],
      },
    };
    (view as any).renderCurrentPage();

    const notice = view.containerEl.querySelector('.smart-red-wechat-notice') as HTMLElement;
    expect(notice).not.toBeNull();
    expect(notice.getAttribute('role')).toBe('status');
    expect(notice.getAttribute('aria-live')).toBe('polite');

    const icon = notice.querySelector('.smart-red-wechat-notice-icon') as HTMLElement;
    expect(icon.getAttribute('aria-hidden')).toBe('true');

    expect(liveRegion.textContent).toContain('含 1 张本地图片');
    expect(liveRegion.textContent).toContain('lotus-pond.png');
  });
});

describe('TemplateModal ARIA descriptions', () => {
  test('links each template card button to its description via aria-describedby while preserving aria-label', () => {
    const modal = new TemplateModal({} as any, 'editorial', () => {});
    modal.open();

    const swiss = getTemplate('swiss-gallery');
    const card = modal.contentEl.querySelector<HTMLButtonElement>(
      `.smart-red-template-card[data-template-id="swiss-gallery"]`
    );
    expect(card).not.toBeNull();
    expect(card!.getAttribute('aria-label')).toBe(swiss.displayName);

    const descId = card!.getAttribute('aria-describedby');
    expect(descId).toBeTruthy();

    const descEl = modal.contentEl.querySelector<HTMLElement>(`#${descId}`);
    expect(descEl).not.toBeNull();
    expect(descEl!.classList.contains('smart-red-template-desc')).toBe(true);
    expect(descEl!.textContent).toBe(swiss.description);

    // Ensure all cards with descriptions have unique aria-describedby IDs
    const allCards = Array.from(
      modal.contentEl.querySelectorAll<HTMLButtonElement>('.smart-red-template-card')
    );
    const seenIds = new Set<string>();
    for (const c of allCards) {
      const id = c.getAttribute('aria-describedby');
      if (id) {
        expect(seenIds.has(id)).toBe(false);
        seenIds.add(id);
        expect(modal.contentEl.querySelector(`#${id}`)?.textContent).toBeTruthy();
      }
    }

    modal.close();
  });
});
