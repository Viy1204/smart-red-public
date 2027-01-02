import './dom-setup';
import { describe, expect, test } from 'bun:test';
import SmartRedPlugin from '../main';
import {
  DEFAULT_SETTINGS,
  SETTINGS_LIMITS,
  SmartRedSettingTab,
  normalizeSettings,
  type SmartRedSettings,
} from '../settings';
import { RedView } from '../view';
import { DEFAULT_BRAND_PRESETS } from '../presets';
import { App, TFile, WorkspaceLeaf } from './obsidian-mock';

function makeSettings(overrides: Partial<SmartRedSettings> = {}): SmartRedSettings {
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

function renderSettingTab(template: SmartRedSettings['template'] = 'swiss-gallery') {
  const app = new App();
  const plugin = new SmartRedPlugin(app as any);
  plugin.settings = makeSettings({ template });
  plugin.saveData = async () => {};
  const tab = new SmartRedSettingTab(app as any, plugin);
  tab.display();
  return { app, plugin, tab };
}

describe('shared SETTINGS_LIMITS and normalizeSettings', () => {
  test('clamps chromeFontSize > 32 to 32 and aligns main, settings, and view bounds', async () => {
    const normalized = normalizeSettings({
      fontSize: 99,
      chromeFontSize: 36,
      sidePadding: 220,
      wechat: {
        dividerMode: 'hairline',
        darkPreview: false,
        baseFontSize: 25,
        appendReferences: true,
      },
    });
    expect(normalized.fontSize).toBe(SETTINGS_LIMITS.fontSize.max);
    expect(normalized.chromeFontSize).toBe(SETTINGS_LIMITS.chromeFontSize.max);
    expect(normalized.chromeFontSize).toBe(32);
    expect(normalized.sidePadding).toBe(SETTINGS_LIMITS.sidePadding.storedMax);
    expect(normalized.wechat.baseFontSize).toBe(SETTINGS_LIMITS.wechatBaseFontSize.max);

    const low = normalizeSettings({
      fontSize: 10,
      chromeFontSize: 8,
      sidePadding: -5,
      wechat: {
        dividerMode: 'ignore',
        darkPreview: false,
        baseFontSize: 9,
        appendReferences: true,
      },
    });
    expect(low.fontSize).toBe(SETTINGS_LIMITS.fontSize.min);
    expect(low.chromeFontSize).toBe(SETTINGS_LIMITS.chromeFontSize.min);
    expect(low.sidePadding).toBe(SETTINGS_LIMITS.sidePadding.storedMin);
    expect(low.wechat.baseFontSize).toBe(SETTINGS_LIMITS.wechatBaseFontSize.min);

    const plugin = new SmartRedPlugin({} as any);
    plugin.loadData = async () => ({ chromeFontSize: 36 } as any);
    await plugin.loadSettings();
    expect(plugin.settings.chromeFontSize).toBe(32);

    const app = new App();
    const view = new RedView(new WorkspaceLeaf(app) as any, makeSettings({ chromeFontSize: 36 }));
    expect((view as any).pluginSettings.chromeFontSize).toBe(32);
    await view.onOpen();

    const fontSlider = view.containerEl.querySelector('.smart-red-font-slider') as HTMLInputElement;
    const sideSlider = view.containerEl.querySelector('.smart-red-side-slider') as HTMLInputElement;
    const wechatSlider = view.containerEl.querySelector('.smart-red-wechat-fs-slider') as HTMLInputElement;
    expect(fontSlider.min).toBe(String(SETTINGS_LIMITS.fontSize.min));
    expect(fontSlider.max).toBe(String(SETTINGS_LIMITS.fontSize.max));
    expect(sideSlider.min).toBe(String(SETTINGS_LIMITS.sidePadding.min));
    expect(sideSlider.max).toBe(String(SETTINGS_LIMITS.sidePadding.max));
    expect(wechatSlider.min).toBe(String(SETTINGS_LIMITS.wechatBaseFontSize.min));
    expect(wechatSlider.max).toBe(String(SETTINGS_LIMITS.wechatBaseFontSize.max));
    await view.onClose();
  });
});

describe('SmartRedSettingTab organization, copy, sliders, and color controls', () => {
  test('places XHS card settings under 模板与排版 and WeChat options under 公众号输出', () => {
    const { tab } = renderSettingTab('swiss-gallery');
    const items = Array.from(tab.containerEl.children)
      .filter((el) => el.hasAttribute('aria-label'))
      .map((el) => ({
        name: el.getAttribute('aria-label')!,
        heading: el.getAttribute('data-heading') === 'true',
      }));

    const templateHeadingIdx = items.findIndex((i) => i.heading && i.name === '模板与排版');
    const wechatHeadingIdx = items.findIndex((i) => i.heading && i.name === '公众号输出');
    const authorHeadingIdx = items.findIndex((i) => i.heading && i.name === '作者信息');

    expect(templateHeadingIdx).toBeGreaterThanOrEqual(0);
    expect(wechatHeadingIdx).toBeGreaterThan(templateHeadingIdx);
    expect(authorHeadingIdx).toBeGreaterThan(wechatHeadingIdx);

    const cardSectionNames = items.slice(templateHeadingIdx + 1, wechatHeadingIdx).map((i) => i.name);
    const wechatSectionNames = items.slice(wechatHeadingIdx + 1, authorHeadingIdx).map((i) => i.name);

    expect(cardSectionNames).toEqual(['模板', '正文字号', '页眉与页脚字号', '保留单行换行']);
    expect(wechatSectionNames).toEqual(['默认分页符', '附加参考链接']);
  });

  test('caps 页眉与页脚字号 slider at 32px and matches SETTINGS_LIMITS', () => {
    const { tab } = renderSettingTab('swiss-gallery');
    const chromeSlider = tab.containerEl.querySelector(
      '[aria-label="页眉与页脚字号"] input[type="range"]'
    ) as HTMLInputElement;
    expect(chromeSlider).not.toBeNull();
    expect(chromeSlider.min).toBe(String(SETTINGS_LIMITS.chromeFontSize.min));
    expect(chromeSlider.max).toBe(String(SETTINGS_LIMITS.chromeFontSize.max));
    expect(chromeSlider.max).toBe('32');
  });

  test('uses accurate cover copy and points ownPalette hint to 下方', () => {
    const { tab } = renderSettingTab('swiss-gallery');
    const coverSetting = tab.containerEl.querySelector('[aria-label="启用封面"]');
    const coverDesc = coverSetting?.getAttribute('data-desc') ?? '';
    expect(coverDesc).not.toContain('正文第一页仍保留标题');
    expect(coverDesc).toContain('封面下不重复标题');

    const paragraphs = Array.from(tab.containerEl.querySelectorAll('p')).map((p) => p.textContent ?? '');
    const paletteHint = paragraphs.find((text) => text.includes('默认保留该模板自带的配色与字体搭配'));
    expect(paletteHint).toBeDefined();
    expect(paletteHint).toContain('下方');
    expect(paletteHint).not.toContain('上方');
  });

  test('renders color pickers with rotate-ccw reset buttons for all eight theme color overrides', async () => {
    const { plugin, tab } = renderSettingTab('claude');
    const colorNames = [
      '文字颜色',
      '背景颜色',
      '强调色',
      '加粗颜色',
      '高亮颜色',
      '一级标题颜色',
      '二级标题颜色',
      '三级标题颜色',
    ];

    for (const name of colorNames) {
      const row = tab.containerEl.querySelector(`[aria-label="${name}"]`);
      expect(row).not.toBeNull();
      expect(row!.querySelector('input[type="text"]')).toBeNull();
      const picker = row!.querySelector('input[type="color"]') as HTMLInputElement | null;
      const resetBtn = row!.querySelector('button[data-icon="rotate-ccw"]') as HTMLButtonElement | null;
      expect(picker).not.toBeNull();
      expect(resetBtn).not.toBeNull();
    }

    const textRow = tab.containerEl.querySelector('[aria-label="文字颜色"]')!;
    const textPicker = textRow.querySelector('input[type="color"]') as HTMLInputElement;
    textPicker.value = '#123456';
    textPicker.dispatchEvent(new window.Event('input'));
    await Promise.resolve();
    expect(plugin.settings.theme.textColor).toBe('#123456');
    expect(plugin.settings.paletteId).toBe('custom');

    const textReset = textRow.querySelector('button[data-icon="rotate-ccw"]') as HTMLButtonElement;
    textReset.click();
    await Promise.resolve();
    expect(plugin.settings.theme.textColor).toBe('');
  });
});

describe('RedView document vs style lock policy and WeChat stage bar', () => {
  test('WeChat stage bar omits duplicate divider button while popover retains divider segmented control', async () => {
    const app = new App();
    const file = new TFile('note.md', 'note.md', 'md');
    app.workspace.getActiveFile = () => file;
    app.vault.read = async () => '# Title\n\nBody\n\n---\n\nNext';
    const view = new RedView(new WorkspaceLeaf(app) as any, makeSettings({ outputMode: 'wechat' }));
    (view as any).app = app;
    await view.onOpen();

    const wechatBar = view.containerEl.querySelector('.smart-red-wechat-bar') as HTMLElement;
    expect(wechatBar.querySelector('.smart-red-wechat-divider-btn')).toBeNull();
    expect(wechatBar.querySelector('.smart-red-wechat-dark-btn')).not.toBeNull();
    expect(wechatBar.querySelector('.smart-red-wechat-inspect-btn')).not.toBeNull();
    expect(view.containerEl.querySelectorAll('[data-divider-mode]')).toHaveLength(2);

    await view.onClose();
  });

  test('blocks document events while locked, allows style updates on pinned note, and syncs active note on unlock', async () => {
    const app = new App();
    const noteA = new TFile('note-a.md', 'note-a.md', 'md');
    const noteB = new TFile('note-b.md', 'note-b.md', 'md');
    const contents: Record<string, string> = {
      'note-a.md': '# Note A\n\nAlpha content.',
      'note-b.md': '# Note B\n\nBeta content.',
    };
    let activeFile: TFile = noteA;
    const vaultHandlers: Record<string, Array<(...args: any[]) => void>> = {};
    const workspaceHandlers: Record<string, Array<(...args: any[]) => void>> = {};

    app.workspace.getActiveFile = () => activeFile;
    app.workspace.on = (event: string, cb: (...args: any[]) => void) => {
      (workspaceHandlers[event] ||= []).push(cb);
      return { event, cb };
    };
    app.vault.on = (event: string, cb: (...args: any[]) => void) => {
      (vaultHandlers[event] ||= []).push(cb);
      return { event, cb };
    };
    app.vault.read = async (file: TFile) => contents[file.path] ?? '';

    const view = new RedView(new WorkspaceLeaf(app) as any, makeSettings());
    (view as any).app = app;
    await view.onOpen();
    await (view as any).doRefresh();
    expect((view as any).documentTitle).toBe('Note A');

    let refreshCalls = 0;
    const origRefresh = (view as any).refreshPreview.bind(view);
    (view as any).refreshPreview = () => {
      refreshCalls++;
      origRefresh();
    };

    (view as any).toggleLock();
    expect((view as any).isLocked).toBe(true);
    refreshCalls = 0;

    activeFile = noteB;
    for (const cb of workspaceHandlers['active-leaf-change'] ?? []) cb();
    for (const cb of workspaceHandlers['file-open'] ?? []) cb(noteB);
    for (const cb of vaultHandlers['modify'] ?? []) cb(noteB);
    view.refreshNow();
    expect(refreshCalls).toBe(0);

    view.setSettings(makeSettings({ fontSize: 34 }));
    expect(refreshCalls).toBe(1);
    await (view as any).doRefresh();
    expect((view as any).documentTitle).toBe('Note A');

    await (view as any).changeTemplate('ink-editorial');
    expect(refreshCalls).toBe(2);
    await (view as any).doRefresh();
    expect((view as any).documentTitle).toBe('Note A');
    expect((view as any).pluginSettings.template).toBe('ink-editorial');

    await (view as any).applyPreset(DEFAULT_BRAND_PRESETS[0]);
    expect(refreshCalls).toBe(3);

    await (view as any).setFontSize(36);
    expect(refreshCalls).toBe(4);

    await (view as any).toggleCover();
    expect(refreshCalls).toBe(5);

    (view as any).toggleLock();
    expect((view as any).isLocked).toBe(false);
    expect(refreshCalls).toBe(6);
    await (view as any).doRefresh();
    expect((view as any).documentTitle).toBe('Note B');

    await view.onClose();
  });
});
