import './dom-setup';
import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach, spyOn, mock } from 'bun:test';
import { readFileSync } from 'node:fs';
import { toSvg } from 'html-to-image';
import { unzipSync } from 'fflate';
import { RedView } from '../view';
import { DEFAULT_SETTINGS } from '../settings';
import { ExportPageError } from '../export-pipeline';
import { renderBlock } from '../templates/blocks';
import { BlockType } from '../types';
import { TFile, WorkspaceLeaf } from './obsidian-mock';

const browserGlobals = [
  'Element', 'HTMLCanvasElement', 'HTMLVideoElement', 'HTMLIFrameElement',
  'HTMLTextAreaElement', 'HTMLInputElement', 'HTMLSelectElement',
  'HTMLImageElement', 'SVGImageElement', 'XMLSerializer',
];

class TestClipboardItem {
  constructor(public data: Record<string, Blob>) {}
}

describe('view exports', () => {
  const originalGlobals = new Map<string, PropertyDescriptor | undefined>();
  let style: HTMLStyleElement;
  let view: RedView;
  let originalNavigator: PropertyDescriptor | undefined;
  let originalClipboardItem: unknown;
  let render: ReturnType<typeof spyOn>;
  let download: ReturnType<typeof spyOn>;
  let logError: ReturnType<typeof spyOn>;
  let clipboardWrite: ReturnType<typeof mock>;
  let bodyChildCount: number;
  let captures: { root: HTMLElement; blob: Blob }[];

  beforeAll(() => {
    for (const name of browserGlobals) {
      originalGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
      Object.defineProperty(globalThis, name, { configurable: true, value: (window as any)[name] });
    }
    style = document.createElement('style');
    style.textContent = readFileSync(new URL('../../styles.css.base', import.meta.url), 'utf8');
    document.head.appendChild(style);
  });

  afterAll(() => {
    style.remove();
    for (const [name, descriptor] of originalGlobals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete (globalThis as any)[name];
    }
  });

  beforeEach(() => {
    originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    originalClipboardItem = (window as any).ClipboardItem;
    clipboardWrite = mock(async () => {});
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { clipboard: { write: clipboardWrite } },
    });
    (window as any).ClipboardItem = TestClipboardItem;

    view = new RedView(new WorkspaceLeaf() as any, {
      ...DEFAULT_SETTINGS,
      template: 'notion',
      cover: { ...DEFAULT_SETTINGS.cover, enabled: false },
    });
    (view as any).documentTitle = '导出测试';
    (view as any).decisions = [{
      pageIndex: 0,
      blocks: [{ type: 'paragraph', content: '需要导出的正文内容。' }],
      hasContinuation: false,
    }];
    for (const [field, text] of [['copyBtn', 'Copy'], ['pngBtn', 'PNG'], ['zipBtn', 'ZIP']]) {
      const button = document.createElement('button');
      button.textContent = text;
      (view as any)[field] = button;
    }
    captures = [];
    bodyChildCount = document.body.children.length;
    render = spyOn((view as any).exporter, 'renderToBlob').mockImplementation(async (element: HTMLElement) => {
      const svg = await toSvg(element, { width: 1080, height: 1440, skipFonts: true });
      const doc = new (window as any).DOMParser().parseFromString(
        decodeURIComponent(svg.split(',')[1]), 'text/html'
      );
      const root = doc.querySelector('foreignObject').firstElementChild as HTMLElement;
      const blob = new Blob([svg], { type: 'image/png' });
      captures.push({ root, blob });
      return blob;
    });
    download = spyOn(view as any, 'downloadBlob').mockImplementation(() => {});
    logError = spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    render.mockRestore();
    download.mockRestore();
    logError.mockRestore();
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete (globalThis as any).navigator;
    (window as any).ClipboardItem = originalClipboardItem;
  });

  for (const cover of [false, true]) {
    for (const action of ['copyCurrentPage', 'exportCurrentPage'] as const) {
      test(`${action} captures visible ${cover ? 'cover' : 'content'} and removes temporary DOM`, async () => {
        (view as any).pluginSettings.cover.enabled = cover;
        await (view as any)[action]();

        expect(captures).toHaveLength(1);
        const capture = captures[0];
        expect(capture.root.style.width).toBe('1080px');
        expect(capture.root.style.height).toBe('1440px');
        expect(capture.root.textContent).toContain(cover ? '导出测试' : '需要导出的正文内容。');
        expect(capture.root.style.opacity).not.toBe('0');
        expect(capture.root.style.visibility).not.toBe('hidden');
        expect(logError).not.toHaveBeenCalled();
        if (action === 'copyCurrentPage') {
          expect(clipboardWrite).toHaveBeenCalledTimes(1);
          expect(clipboardWrite.mock.calls[0][0][0].data['image/png']).toBe(capture.blob);
          expect((view as any).copyBtn.disabled).toBe(false);
          expect((view as any).copyBtn.textContent).toBe('Copy');
        } else {
          expect(download).toHaveBeenCalledWith(capture.blob, `导出测试-${cover ? '00' : '01'}.png`);
          expect((view as any).pngBtn.disabled).toBe(false);
          expect((view as any).pngBtn.textContent).toBe('PNG');
        }
        expect(document.body.children.length).toBe(bodyChildCount);
      });
    }
  }

  test('ZIP keeps visible cover and content with the original filenames', async () => {
    (view as any).pluginSettings.cover.enabled = true;
    await (view as any).exportAllPages();

    expect(captures).toHaveLength(2);
    for (const capture of captures) expect(capture.root.style.opacity).not.toBe('0');
    expect(captures[0].root.textContent).toContain('导出测试');
    expect(captures[1].root.textContent).toContain('需要导出的正文内容。');
    expect(download).toHaveBeenCalledTimes(1);
    const [blob, fileName] = download.mock.calls[0];
    expect(fileName).toBe('导出测试.zip');
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    expect(Object.keys(files)).toEqual(['导出测试-00.png', '导出测试-01.png']);
    expect(document.body.children.length).toBe(bodyChildCount);
  });

  for (const [action, field, text] of [
    ['copyCurrentPage', 'copyBtn', 'Copy'],
    ['exportCurrentPage', 'pngBtn', 'PNG'],
    ['exportAllPages', 'zipBtn', 'ZIP'],
  ]) {
    test(`${action} cleans up and restores its button after a render failure`, async () => {
      const error = new Error('render failed');
      render.mockRejectedValueOnce(error);
      await (view as any)[action]();

      expect(logError).toHaveBeenCalledWith(
        action === 'copyCurrentPage' ? 'Smart RED: copy failed' : 'Smart RED: export failed', error
      );
      expect(download).not.toHaveBeenCalled();
      expect(clipboardWrite).not.toHaveBeenCalled();
      expect((view as any)[field].disabled).toBe(false);
      expect((view as any)[field].textContent).toBe(text);
      expect(document.body.children.length).toBe(bodyChildCount);
    });
  }

  test('image timeout preserves block with placeholder metadata, renders .image-block-error, and uses deterministic height', async () => {
    const originalImage = (window as any).Image;
    const originalSetTimeout = window.setTimeout;
    class HangingImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {}
    }
    (window as any).Image = HangingImage;
    const timerSpy = spyOn(window, 'setTimeout').mockImplementation((fn: any, ms?: number) => {
      if (ms === 1600) {
        fn();
        return 1 as any;
      }
      return originalSetTimeout(fn, ms);
    });

    try {
      const blocks = await (view as any).prepareBlocksForRender(
        [{ type: BlockType.Image, content: 'assets/slow-chart.png', metadata: { alt: '图表说明' } }],
        new TFile('notes/demo.md', 'demo.md', 'md')
      );

      expect(blocks).toHaveLength(1);
      expect(blocks[0].type).toBe(BlockType.Image);
      expect(blocks[0].metadata.loadError).toBe('timeout');
      expect(blocks[0].metadata.rawSrc).toBe('assets/slow-chart.png');

      const html = renderBlock(blocks[0]);
      expect(html).toContain('class="image-block-error"');
      expect(html).toContain('data-load-error="timeout"');
      expect(html).toContain('slow-chart.png');
      expect(html).toContain('加载超时（&gt;1.6s）');
      expect(html).not.toContain('<img ');

      const measuredHeight = (view as any).measureImageBlockHeight(blocks[0], 900);
      expect(measuredHeight).toBe(240 + 54 + 38);
    } finally {
      timerSpy.mockRestore();
      (window as any).Image = originalImage;
    }
  });

  test('cover and avatar image failures show non-blocking notices naming the unresolved source', async () => {
    const originalImage = (window as any).Image;
    class BrokenImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    (window as any).Image = BrokenImage;
    const noticeSpy = spyOn(view as any, 'showNotice').mockImplementation(() => {});

    try {
      (view as any).pluginSettings.user.avatar = 'missing-avatar.png';
      const file = new TFile('notes/demo.md', 'demo.md', 'md');
      expect(await (view as any).resolveAvatar(file)).toBe('');
      expect(await (view as any).resolveCoverImage('missing-cover.jpg', file)).toBe('');

      const notices = noticeSpy.mock.calls.map((call) => call[0]);
      expect(notices.some((msg: string) => msg.includes('头像图片加载失败') && msg.includes('missing-avatar.png'))).toBe(true);
      expect(notices.some((msg: string) => msg.includes('封面图片加载失败') && msg.includes('missing-cover.jpg'))).toBe(true);
    } finally {
      noticeSpy.mockRestore();
      (window as any).Image = originalImage;
    }
  });

  test('updateFilmstrip shows thumbnail warning badge and jump chip for pages with failed images', () => {
    const dock = document.createElement('div');
    (view as any).filmstripDockEl = dock;
    (view as any).filmstripExpanded = true;
    (view as any).currentPageIndex = 0;
    (view as any).decisions = [
      {
        pageIndex: 0,
        blocks: [{ type: BlockType.Paragraph, content: '第一页正常正文' }],
        hasContinuation: true,
        isOverflow: true,
      },
      {
        pageIndex: 1,
        blocks: [
          {
            type: BlockType.Image,
            content: 'broken.png',
            metadata: { loadError: 'load_error', rawSrc: 'broken.png' },
          },
        ],
        hasContinuation: false,
      },
    ];
    const renderSpy = spyOn(view as any, 'renderCurrentPage').mockImplementation(() => {});
    try {
      (view as any).updateFilmstrip();

      const thumbs = dock.querySelectorAll('.smart-red-thumb-item');
      expect(thumbs).toHaveLength(2);
      expect(thumbs[0].querySelector('.smart-red-thumb-image-error-badge')).toBeNull();
      expect(thumbs[1].classList.contains('is-image-error')).toBe(true);
      expect(thumbs[1].querySelector('.smart-red-thumb-image-error-badge')).not.toBeNull();

      const overflowChip = dock.querySelector('.smart-red-filmstrip-overflow');
      const imgChip = dock.querySelector('.smart-red-filmstrip-image-error') as HTMLButtonElement | null;
      expect(overflowChip).not.toBeNull();
      expect(imgChip).not.toBeNull();
      expect(imgChip?.textContent).toBe('第 2 页图片失败');

      imgChip?.click();
      expect((view as any).currentPageIndex).toBe(1);
      expect(renderSpy).toHaveBeenCalledTimes(1);
    } finally {
      renderSpy.mockRestore();
    }
  });

  test('exportAllPages displays live per-page progress and clears status on completion', async () => {
    const statusEl = document.createElement('div');
    (view as any).exportStatusEl = statusEl;
    (view as any).pluginSettings.cover.enabled = true;
    const progressSnapshots: string[] = [];
    const origSetProgress = (view as any).setExportProgress.bind(view);
    const progressSpy = spyOn(view as any, 'setExportProgress').mockImplementation((action: any, msg: string) => {
      progressSnapshots.push(msg);
      origSetProgress(action, msg);
    });

    try {
      await (view as any).exportAllPages();
      expect(progressSnapshots.some((msg) => msg.includes('导出中 1/2（封面）'))).toBe(true);
      expect(progressSnapshots.some((msg) => msg.includes('导出中 2/2（第 1 页）'))).toBe(true);
      expect(statusEl.hidden).toBe(true);
      expect((view as any).zipBtn.textContent).toBe('ZIP');
    } finally {
      progressSpy.mockRestore();
    }
  });

  test('ExportPageError formats localized page label and reason, supports retry, and resets on clearExportStatus', async () => {
    const statusEl = document.createElement('div');
    (view as any).exportStatusEl = statusEl;
    (view as any).pluginSettings.cover.enabled = true;
    const noticeSpy = spyOn(view as any, 'showNotice').mockImplementation(() => {});

    try {
      render.mockRejectedValueOnce(
        new ExportPageError(0, 'blank_png', 'Export failed for page 0: renderer returned a blank PNG')
      );
      await (view as any).exportCurrentPage();

      expect(statusEl.hidden).toBe(false);
      expect(statusEl.classList.contains('is-error')).toBe(true);
      expect(statusEl.textContent).toContain('PNG 导出失败（封面）：生成的图片为空白');
      expect(noticeSpy).toHaveBeenCalledWith('PNG 导出失败（封面）：生成的图片为空白');

      const retryBtn = statusEl.querySelector('.smart-red-export-retry-btn') as HTMLButtonElement | null;
      expect(retryBtn).not.toBeNull();
      expect(download).not.toHaveBeenCalled();

      await (view as any).retryLastExport();
      expect(download).toHaveBeenCalledTimes(1);
      expect(statusEl.hidden).toBe(true);

      render.mockResolvedValueOnce(new Blob(['cover'], { type: 'image/png' }));
      render.mockRejectedValueOnce(
        new ExportPageError(1, 'empty_png', 'Export failed for page 1: renderer returned an empty PNG')
      );
      await (view as any).exportAllPages();
      expect(statusEl.hidden).toBe(false);
      expect(statusEl.textContent).toContain('ZIP 导出失败（第 1 页）：生成的 PNG 为空');

      (view as any).clearExportStatus();
      expect(statusEl.hidden).toBe(true);
      expect((view as any).lastExportRetry).toBeNull();
    } finally {
      noticeSpy.mockRestore();
    }
  });
});
