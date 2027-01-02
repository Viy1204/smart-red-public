import './dom-setup';
import { describe, test, expect, beforeEach, afterEach, spyOn, mock } from 'bun:test';
import { RedView, IMAGE_LOAD_TIMEOUT_MS, extractMediaDisplayName } from '../view';
import { DEFAULT_SETTINGS, type SmartRedSettings } from '../settings';
import { DEFAULT_BRAND_PRESETS } from '../presets';
import { renderBlock } from '../templates/blocks';
import { ExportPipeline } from '../export-pipeline';
import { WorkspaceLeaf, App, TFile, Notice } from './obsidian-mock';
import { BlockType } from '../types';

function makeAppWithFile(content: string) {
  const app = new App();
  const file = new TFile('notes/demo.md', 'demo.md', 'md');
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
    cover: { ...DEFAULT_SETTINGS.cover, enabled: false },
    user: { ...DEFAULT_SETTINGS.user },
    wechat: { ...DEFAULT_SETTINGS.wechat },
    ...overrides,
  };
}

class TestClipboardItem {
  constructor(public data: Record<string, Blob>) {}
}

describe('resilient image loading, placeholders, and recovery banner', () => {
  let view: RedView;
  let app: App;
  const originalImage = (window as any).Image;
  const originalSetTimeout = window.setTimeout;
  const originalClearTimeout = window.clearTimeout;
  const originalFonts = (document as any).fonts;

  beforeEach(() => {
    Notice.messages = [];
    (window as any).Image = originalImage;
    window.setTimeout = originalSetTimeout;
    window.clearTimeout = originalClearTimeout;
    (document as any).fonts = { ready: Promise.resolve() };
    app = makeAppWithFile('# 标题\n\n正文内容。');
    const leaf = new WorkspaceLeaf(app);
    view = new RedView(leaf as any, makeFreshSettings());
    (view as any).app = app;
  });

  afterEach(async () => {
    await view.onClose();
    (window as any).Image = originalImage;
    window.setTimeout = originalSetTimeout;
    window.clearTimeout = originalClearTimeout;
    (document as any).fonts = originalFonts;
  });

  test('IMAGE_LOAD_TIMEOUT_MS is 5000 ms', () => {
    expect(IMAGE_LOAD_TIMEOUT_MS).toBe(5000);
  });

  test('extractMediaDisplayName handles URLs with query strings, vault paths, and encoded names', () => {
    expect(extractMediaDisplayName('https://cdn.example.com/a/photo.png?width=800#top')).toBe('photo.png');
    expect(extractMediaDisplayName('attachments/2026/%E5%B0%81%E9%9D%A2.jpg')).toBe('封面.jpg');
    expect(extractMediaDisplayName('C:\\Users\\demo\\avatar.webp')).toBe('avatar.webp');
  });

  test('loadImageDimensions returns typed results for ok, error, invalid_dimensions, and timeout', async () => {
    const timers: Array<() => void> = [];
    window.setTimeout = ((fn: () => void, ms?: number) => {
      if (ms === IMAGE_LOAD_TIMEOUT_MS) {
        timers.push(fn);
        return timers.length as unknown as number;
      }
      return originalSetTimeout(fn, ms);
    }) as typeof window.setTimeout;
    window.clearTimeout = ((id: number) => {
      if (id >= 1 && id <= timers.length) {
        timers[id - 1] = () => {};
        return;
      }
      originalClearTimeout(id);
    }) as typeof window.clearTimeout;

    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 0;
      naturalHeight = 0;
      width = 0;
      height = 0;
      set src(value: string) {
        if (value.includes('ok.png')) {
          this.naturalWidth = 800;
          this.naturalHeight = 600;
          originalSetTimeout(() => this.onload?.(), 0);
        } else if (value.includes('zero.png')) {
          this.naturalWidth = 0;
          this.naturalHeight = 0;
          originalSetTimeout(() => this.onload?.(), 0);
        } else if (value.includes('error.png')) {
          originalSetTimeout(() => this.onerror?.(), 0);
        }
      }
    }
    (window as any).Image = MockImage;

    expect(await (view as any).loadImageDimensions('ok.png')).toEqual({
      status: 'ok',
      width: 800,
      height: 600,
    });
    expect(await (view as any).loadImageDimensions('zero.png')).toEqual({
      status: 'invalid_dimensions',
    });
    expect(await (view as any).loadImageDimensions('error.png')).toEqual({
      status: 'error',
    });

    const timeoutPromise = (view as any).loadImageDimensions('local-timeout.png');
    expect(timers.length).toBe(4);
    timers[timers.length - 1]();
    expect(await timeoutPromise).toEqual({ status: 'timeout' });
  });

  test('loadImageDimensions retries remote image once on timeout and succeeds on second attempt', async () => {
    let attempts = 0;
    const timeoutCallbacks: Array<() => void> = [];
    window.setTimeout = ((fn: () => void, ms?: number) => {
      if (ms === IMAGE_LOAD_TIMEOUT_MS) {
        timeoutCallbacks.push(fn);
        return timeoutCallbacks.length as unknown as number;
      }
      return originalSetTimeout(fn, ms);
    }) as typeof window.setTimeout;
    window.clearTimeout = ((id: number) => {
      if (id >= 1 && id <= timeoutCallbacks.length) {
        timeoutCallbacks[id - 1] = () => {};
        return;
      }
      originalClearTimeout(id);
    }) as typeof window.clearTimeout;

    class RetryRemoteImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 0;
      naturalHeight = 0;
      width = 0;
      height = 0;
      set src(_value: string) {
        attempts += 1;
        if (attempts === 2) {
          this.naturalWidth = 1080;
          this.naturalHeight = 720;
          originalSetTimeout(() => this.onload?.(), 0);
        }
      }
    }
    (window as any).Image = RetryRemoteImage;

    const promise = (view as any).loadImageDimensions('https://example.com/slow-photo.png');
    expect(attempts).toBe(1);
    expect(timeoutCallbacks).toHaveLength(1);
    timeoutCallbacks[0]();
    const result = await promise;
    expect(attempts).toBe(2);
    expect(result).toEqual({ status: 'ok', width: 1080, height: 720 });
  });

  test('loadImageDimensions does not retry stale loads when renderSeq advances', async () => {
    let attempts = 0;
    const timeoutCallbacks: Array<() => void> = [];
    window.setTimeout = ((fn: () => void, ms?: number) => {
      if (ms === IMAGE_LOAD_TIMEOUT_MS) {
        timeoutCallbacks.push(fn);
        return timeoutCallbacks.length as unknown as number;
      }
      return originalSetTimeout(fn, ms);
    }) as typeof window.setTimeout;
    window.clearTimeout = ((id: number) => {
      if (id >= 1 && id <= timeoutCallbacks.length) {
        timeoutCallbacks[id - 1] = () => {};
        return;
      }
      originalClearTimeout(id);
    }) as typeof window.clearTimeout;

    class HangingImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 0;
      naturalHeight = 0;
      width = 0;
      height = 0;
      set src(_value: string) {
        attempts += 1;
      }
    }
    (window as any).Image = HangingImage;

    const seq = (view as any).renderSeq;
    const promise = (view as any).loadImageDimensions('https://example.com/stale.png', seq);
    expect(attempts).toBe(1);

    (view as any).renderSeq += 1;
    (view as any).cancelPendingImageLoads();

    const result = await promise;
    expect(attempts).toBe(1);
    expect(result.status).not.toBe('ok');
  });

  test('renderBlock renders dashed placeholder without <img> for failed body images', async () => {
    const html = renderBlock({
      type: BlockType.Image,
      content: 'missing.png',
      metadata: {
        alt: '示意图',
        imageFailed: true,
        failureReason: 'timeout',
        rawSrc: 'assets/missing.png',
        displayName: 'missing.png',
        naturalWidth: 920,
        naturalHeight: 280,
      },
    });

    expect(html).toContain('class="image-block is-failed"');
    expect(html).toContain('data-failure-reason="timeout"');
    expect(html).toContain('图片加载失败');
    expect(html).toContain('missing.png');
    expect(html).toContain('加载超时');
    expect(html).toContain('<figcaption>示意图</figcaption>');
    expect(html).not.toContain('<img');

    const host = document.createElement('div');
    host.innerHTML = html;
    const pipeline = new ExportPipeline();
    await (pipeline as any).waitForImages(host);
  });

  test('renders failed body placeholder, notice bar with cover/avatar/body roles, and recovers on retry click', async () => {
    let shouldFail = true;
    class ToggleImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 0;
      naturalHeight = 0;
      width = 0;
      height = 0;
      set src(_value: string) {
        originalSetTimeout(() => {
          if (shouldFail) {
            this.onerror?.();
          } else {
            this.naturalWidth = 800;
            this.naturalHeight = 500;
            this.onload?.();
          }
        }, 0);
      }
    }
    (window as any).Image = ToggleImage;

    app = makeAppWithFile(
      '---\ncover: broken-cover.png\n---\n# 测试标题\n\n正文段落。\n\n![说明文字](https://example.com/missing-body.png)'
    );
    const leaf = new WorkspaceLeaf(app);
    view = new RedView(
      leaf as any,
      makeFreshSettings({
        cover: { ...DEFAULT_SETTINGS.cover, enabled: false },
        user: { ...DEFAULT_SETTINGS.user, avatar: 'broken-avatar.png', nickname: '作者' },
      })
    );
    (view as any).app = app;

    await view.onOpen();
    await new Promise((r) => originalSetTimeout(r, 40));

    expect((view as any).resolvedAvatar).toBe('');
    expect((view as any).resolvedCoverImage).toBe('');

    expect((view as any).failedMedia).toEqual([
      { role: 'avatar', rawSrc: 'broken-avatar.png', displayName: 'broken-avatar.png', reason: 'error' },
      { role: 'cover', rawSrc: 'broken-cover.png', displayName: 'broken-cover.png', reason: 'error' },
      { role: 'body', rawSrc: 'https://example.com/missing-body.png', displayName: 'missing-body.png', reason: 'error' },
    ]);

    const wrapper = view.containerEl.querySelector('.smart-red-card-wrapper') as HTMLElement;
    expect(wrapper).not.toBeNull();
    const shadow = wrapper.shadowRoot!;
    expect(shadow.querySelector('.image-block.is-failed')).not.toBeNull();
    expect(shadow.querySelector('.image-block.is-failed img')).toBeNull();
    expect(shadow.querySelector('.image-placeholder-name')?.textContent).toBe('missing-body.png');

    const notice = view.containerEl.querySelector('.smart-red-media-notice') as HTMLElement;
    expect(notice).not.toBeNull();
    expect(notice.textContent).toContain('含 3 张图片加载失败');
    expect(notice.textContent).toContain('头像 broken-avatar.png');
    expect(notice.textContent).toContain('封面图 broken-cover.png');
    expect(notice.textContent).toContain('正文图 missing-body.png');

    shouldFail = false;
    const retryBtn = notice.querySelector('.smart-red-media-retry-btn') as HTMLButtonElement;
    expect(retryBtn).not.toBeNull();
    retryBtn.click();
    await new Promise((r) => originalSetTimeout(r, 40));

    expect((view as any).failedMedia).toEqual([]);
    expect(view.containerEl.querySelector('.smart-red-media-notice')).toBeNull();
    expect((view as any).resolvedAvatar).toBe('broken-avatar.png');
    expect((view as any).resolvedCoverImage).toBe('broken-cover.png');
    const updatedShadow = (view.containerEl.querySelector('.smart-red-card-wrapper') as HTMLElement).shadowRoot!;
    expect(updatedShadow.querySelector('.image-block.is-failed')).toBeNull();
    expect(updatedShadow.querySelector('.image-block img')).not.toBeNull();
  });

  test('copyCurrentPage, exportCurrentPage, and exportAllPages surface Notice naming unresolved images', async () => {
    const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const originalClipboardItem = (window as any).ClipboardItem;
    const clipboardWrite = mock(async () => {});
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { clipboard: { write: clipboardWrite } },
    });
    (window as any).ClipboardItem = TestClipboardItem;

    const renderSpy = spyOn((view as any).exporter, 'renderToBlob').mockResolvedValue(
      new Blob(['png'], { type: 'image/png' })
    );
    const downloadSpy = spyOn(view as any, 'downloadBlob').mockImplementation(() => {});

    try {
      (view as any).documentTitle = '故障排查';
      (view as any).decisions = [
        {
          pageIndex: 0,
          blocks: [
            {
              type: BlockType.Image,
              content: 'broken.png',
              metadata: {
                imageFailed: true,
                failureReason: 'timeout',
                rawSrc: 'broken.png',
                displayName: 'broken.png',
              },
            },
          ],
          hasContinuation: false,
        },
      ];
      (view as any).failedMedia = [
        { role: 'body', rawSrc: 'broken.png', displayName: 'broken.png', reason: 'timeout' },
        { role: 'cover', rawSrc: 'cover.jpg', displayName: 'cover.jpg', reason: 'error' },
      ];
      for (const [field, text] of [['copyBtn', '复制'], ['pngBtn', 'PNG'], ['zipBtn', 'ZIP']]) {
        const button = document.createElement('button');
        button.textContent = text;
        (view as any)[field] = button;
      }

      Notice.messages = [];
      await (view as any).copyCurrentPage();
      expect(Notice.messages.at(-1)).toContain('已复制当前页图片');
      expect(Notice.messages.at(-1)).toContain('含 2 张图片未加载');
      expect(Notice.messages.at(-1)).toContain('正文图 broken.png');
      expect(Notice.messages.at(-1)).toContain('封面图 cover.jpg');

      Notice.messages = [];
      await (view as any).exportCurrentPage();
      expect(Notice.messages.at(-1)).toContain('PNG 已导出');
      expect(Notice.messages.at(-1)).toContain('正文图 broken.png');

      Notice.messages = [];
      await (view as any).exportAllPages();
      expect(Notice.messages.at(-1)).toContain('ZIP 已导出');
      expect(Notice.messages.at(-1)).toContain('封面图 cover.jpg');
    } finally {
      renderSpy.mockRestore();
      downloadSpy.mockRestore();
      if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
      else delete (globalThis as any).navigator;
      (window as any).ClipboardItem = originalClipboardItem;
    }
  });
});
