import './dom-setup';
import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach, spyOn, mock } from 'bun:test';
import { readFileSync } from 'node:fs';
import { toSvg } from 'html-to-image';
import { unzipSync } from 'fflate';
import { RedView, formatExportErrorMessage } from '../view';
import { ExportError } from '../export-pipeline';
import { DEFAULT_SETTINGS } from '../settings';
import { App, Notice, TFile, WorkspaceLeaf } from './obsidian-mock';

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
    Notice.history.length = 0;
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

  test('clicking pngBtn or zipBtn closes export menu, disables toolbar controls, and displays Chinese progress on copyBtn', async () => {
    const app = new App();
    const leaf = new WorkspaceLeaf(app);
    const fullView = new RedView(leaf as any, {
      ...DEFAULT_SETTINGS,
      template: 'notion',
      cover: { ...DEFAULT_SETTINGS.cover, enabled: false },
    });
    (fullView as any).app = app;
    await fullView.onOpen();
    (fullView as any).documentTitle = '进度测试';
    (fullView as any).decisions = [
      { pageIndex: 0, blocks: [{ type: 'paragraph', content: '第一页' }], hasContinuation: true },
      { pageIndex: 1, blocks: [{ type: 'paragraph', content: '第二页' }], hasContinuation: false },
    ];

    const copyBtn = fullView.containerEl.querySelector('.smart-red-split-main') as HTMLButtonElement;
    const caretBtn = fullView.containerEl.querySelector('.smart-red-split-caret') as HTMLButtonElement;
    const exportMenu = fullView.containerEl.querySelector('.smart-red-export-menu') as HTMLElement;
    const pngBtn = (fullView as any).pngBtn as HTMLButtonElement;
    const zipBtn = (fullView as any).zipBtn as HTMLButtonElement;

    const observedLabels: string[] = [];
    const deferredPages = [Promise.withResolvers<Blob>(), Promise.withResolvers<Blob>()];
    const renderSpy = spyOn((fullView as any).exporter, 'renderToBlob').mockImplementation(
      async (_el: HTMLElement, pageIndex: number) => {
        observedLabels.push(copyBtn.textContent ?? '');
        expect(copyBtn.disabled).toBe(true);
        expect(caretBtn.disabled).toBe(true);
        expect(pngBtn.disabled).toBe(true);
        expect(zipBtn.disabled).toBe(true);
        return deferredPages[pageIndex].promise;
      }
    );
    const dlSpy = spyOn(fullView as any, 'downloadBlob').mockImplementation(() => {});

    try {
      caretBtn.click();
      expect(exportMenu.hidden).toBe(false);

      zipBtn.click();
      await Promise.resolve();

      expect(exportMenu.hidden).toBe(true);
      expect(copyBtn.disabled).toBe(true);
      expect(caretBtn.disabled).toBe(true);
      expect(copyBtn.textContent).toBe('导出 1/2');

      deferredPages[0].resolve(new Blob(['page1'], { type: 'image/png' }));
      await Bun.sleep(0);
      expect(copyBtn.textContent).toBe('导出 2/2');

      deferredPages[1].resolve(new Blob(['page2'], { type: 'image/png' }));
      await Bun.sleep(20);

      expect(observedLabels).toEqual(['导出 1/2', '导出 2/2']);
      expect(dlSpy).toHaveBeenCalledTimes(1);
      expect(copyBtn.disabled).toBe(false);
      expect(caretBtn.disabled).toBe(false);
      expect(pngBtn.disabled).toBe(false);
      expect(zipBtn.disabled).toBe(false);
      expect(copyBtn.textContent).toBe('复制');
    } finally {
      renderSpy.mockRestore();
      dlSpy.mockRestore();
      await fullView.onClose();
    }
  });

  test('concurrency lock blocks overlapping exports while an export is active', async () => {
    const gate = Promise.withResolvers<Blob>();
    render.mockImplementationOnce(() => gate.promise);

    const caretBtn = document.createElement('button');
    (view as any).exportCaretBtn = caretBtn;

    const firstExport = (view as any).exportCurrentPage();
    await Promise.resolve();

    expect((view as any).copyBtn.disabled).toBe(true);
    expect((view as any).copyBtn.textContent).toBe('导出中');
    expect(caretBtn.disabled).toBe(true);

    (view as any).togglePopover('export');
    expect((view as any).openPopover).toBeNull();

    await (view as any).copyCurrentPage();
    await (view as any).exportAllPages();
    expect(render).toHaveBeenCalledTimes(1);

    gate.resolve(new Blob(['png'], { type: 'image/png' }));
    await firstExport;

    expect((view as any).copyBtn.disabled).toBe(false);
    expect((view as any).copyBtn.textContent).toBe('Copy');
    expect(caretBtn.disabled).toBe(false);
  });

  test('surfaces actionable Chinese Notice messages with 1-based page numbers for ExportError', async () => {
    render.mockRejectedValueOnce(
      new ExportError('BLANK_IMAGE', 'Export failed for page 2: renderer returned a blank PNG', {
        pageNumber: 3,
      })
    );
    await (view as any).exportAllPages();

    const lastNotice = Notice.history[Notice.history.length - 1];
    expect(lastNotice).toContain('第 3 页');
    expect(lastNotice).toContain('空白');
    expect(lastNotice).toContain('切换模板');

    expect(
      formatExportErrorMessage(new ExportError('EMPTY_BLOB', 'empty', { pageNumber: 2 }), 'png')
    ).toContain('第 2 页');
    expect(
      formatExportErrorMessage(
        new ExportError('INVALID_MIME', 'bad mime', { pageNumber: 1, detail: 'image/jpeg' }),
        'copy'
      )
    ).toContain('image/jpeg');
    expect(
      formatExportErrorMessage(new ExportError('ZIP_FAILED', 'zip failed'), 'zip')
    ).toContain('PNG');
  });

  test('doRefresh error renders summary, hint, and 重新渲染 retry button that triggers a fresh render', async () => {
    const app = new App();
    const file = new TFile('broken.md', 'broken.md', 'md');
    app.workspace.getActiveFile = () => file;
    let shouldFail = true;
    app.vault.read = async () => {
      if (shouldFail) {
        throw new Error('文档解析异常');
      }
      return '# 恢复成功\n\n重新渲染后的正文内容。';
    };

    const leaf = new WorkspaceLeaf(app);
    const previewView = new RedView(leaf as any, {
      ...DEFAULT_SETTINGS,
      template: 'notion',
      cover: { ...DEFAULT_SETTINGS.cover, enabled: false },
    });
    (previewView as any).app = app;
    await previewView.onOpen();
    await (previewView as any).doRefresh();

    const emptyEl = previewView.containerEl.querySelector('.smart-red-empty') as HTMLElement;
    expect(emptyEl).not.toBeNull();
    expect(emptyEl.querySelector('.smart-red-empty-title')?.textContent).toBe('预览渲染失败');
    expect(emptyEl.querySelector('.smart-red-empty-hint')?.textContent).toContain('文档解析异常');

    const retryBtn = emptyEl.querySelector('.smart-red-empty-retry-btn') as HTMLButtonElement;
    expect(retryBtn).not.toBeNull();
    expect(retryBtn.textContent).toBe('重新渲染');

    shouldFail = false;
    const refreshSpy = spyOn(previewView as any, 'refreshPreview');
    retryBtn.click();
    expect(refreshSpy).toHaveBeenCalledTimes(1);

    await (previewView as any).doRefresh();
    expect(previewView.containerEl.querySelector('.smart-red-empty')).toBeNull();
    expect((previewView as any).decisions.length).toBeGreaterThan(0);

    refreshSpy.mockRestore();
    await previewView.onClose();
  });
});
