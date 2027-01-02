import './dom-setup';
import { describe, test, expect, beforeEach, afterEach, spyOn } from 'bun:test';
import { RedView } from '../view';
import { DEFAULT_SETTINGS, type SmartRedSettings } from '../settings';
import { DEFAULT_BRAND_PRESETS } from '../presets';
import { getTemplate } from '../templates/gallery';
import { TemplateRenderer } from '../template-renderer';
import { paginateMeasured, normalizeParagraphFragments, type PaginationDecision } from '../pagination-engine';
import { MarkdownParser } from '../markdown-parser';
import { WorkspaceLeaf, App, TFile } from './obsidian-mock';
import { BlockType, type SemanticBlock } from '../types';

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

function computeSyntheticGeometry(el: HTMLElement): { height: number; marginTop: number; marginBottom: number } {
  const tag = el.tagName.toLowerCase();
  const card = el.closest('.sr-card');
  const isQuoteCard = !!card?.classList.contains('is-quote-card');
  const isFirstChild = el.parentElement?.firstElementChild === el;
  const textLen = (el.textContent || '').trim().length;

  let height = 40;
  let marginTop = 0;
  let marginBottom = 24;

  if (tag === 'h1') {
    height = Math.max(1, Math.ceil(textLen / 16)) * 64;
    marginTop = 52;
    marginBottom = 30;
  } else if (tag === 'h2') {
    height = Math.max(1, Math.ceil(textLen / 20)) * 52;
    marginTop = 46;
    marginBottom = 24;
  } else if (tag === 'h3') {
    height = Math.max(1, Math.ceil(textLen / 24)) * 44;
    marginTop = 36;
    marginBottom = 20;
  } else if (tag === 'p') {
    height = Math.max(1, Math.ceil(textLen / 26)) * 48;
    marginTop = 0;
    marginBottom = 28;
  } else if (tag === 'blockquote') {
    if (isQuoteCard) {
      height = Math.max(1, Math.ceil(textLen / 14)) * 84 + 28;
      marginTop = 0;
      marginBottom = 0;
    } else {
      height = Math.max(1, Math.ceil(textLen / 22)) * 54 + 48;
      marginTop = 30;
      marginBottom = 30;
    }
  } else if (tag === 'ul' || tag === 'ol') {
    const items = el.querySelectorAll('li').length || 1;
    height = items * 62;
    marginTop = 0;
    marginBottom = 28;
  } else if (tag === 'figure' && el.classList.contains('code-block')) {
    const lines = el.querySelectorAll('.code-line').length || 1;
    height = 56 + lines * 36;
    marginTop = 28;
    marginBottom = 30;
  } else if (tag === 'div' && el.classList.contains('md-spacer')) {
    height = 30;
    marginTop = 0;
    marginBottom = 0;
  }

  if (isFirstChild) {
    marginTop = 0;
  }

  return { height, marginTop, marginBottom };
}

function withSyntheticLayout<T>(fn: () => T): T {
  const originalGetComputedStyle = globalThis.getComputedStyle;
  const originalGetBCR = HTMLElement.prototype.getBoundingClientRect;

  (globalThis as any).getComputedStyle = (el: Element) => {
    const base = originalGetComputedStyle(el);
    if (el instanceof HTMLElement && el.closest('.article-flow') && el.parentElement?.classList.contains('article-flow')) {
      const geo = computeSyntheticGeometry(el);
      return new Proxy(base, {
        get(target, prop) {
          if (prop === 'marginTop') return `${geo.marginTop}px`;
          if (prop === 'marginBottom') return `${geo.marginBottom}px`;
          const value = Reflect.get(target, prop, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    }
    return base;
  };

  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this.closest('.article-flow') && this.parentElement?.classList.contains('article-flow')) {
      const geo = computeSyntheticGeometry(this);
      return {
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 928,
        bottom: geo.height,
        width: 928,
        height: geo.height,
        toJSON: () => ({}),
      } as DOMRect;
    }
    return originalGetBCR.call(this);
  };

  try {
    return fn();
  } finally {
    (globalThis as any).getComputedStyle = originalGetComputedStyle;
    HTMLElement.prototype.getBoundingClientRect = originalGetBCR;
  }
}

function measureDirectly(view: RedView, blocks: SemanticBlock[]): number {
  if (blocks.length === 0) return 0;
  const normalized = normalizeParagraphFragments(blocks);
  const active = (view as any).getRenderSettings();
  const template = getTemplate(active.template);
  const root = (view as any).createMeasurementRoot(template.backgroundColor) as HTMLElement;
  try {
    const page: PaginationDecision = {
      pageIndex: 0,
      blocks: normalized,
      hasContinuation: false,
    };
    (view as any).renderer.renderExportCard(root, normalized, page, template, (view as any).getRenderContext());
    const card = root.querySelector(`.${template.cardClassName}`) as HTMLElement | null;
    const flow = root.querySelector('.article-flow') as HTMLElement | null;
    if (!card || !flow) return 0;
    root.setCssStyles({ height: 'auto' });
    card.setCssStyles({ height: 'auto', minHeight: '0', overflow: 'visible' });
    for (const chrome of Array.from(card.querySelectorAll('.card-chrome')) as HTMLElement[]) {
      chrome.setCssStyles({ display: 'none' });
    }
    flow.setCssStyles({ height: 'auto', overflow: 'visible', flex: 'none' });
    return (view as any).measureElementHeight(flow, false);
  } finally {
    root.remove();
  }
}

describe('persistent page measurer and per-block cache', () => {
  let view: RedView;
  let app: App;

  beforeEach(() => {
    app = makeAppWithFile('# Title\n\nParagraph content.');
    const leaf = new WorkspaceLeaf(app);
    view = new RedView(leaf as any, makeFreshSettings());
    (view as any).app = app;
  });

  afterEach(async () => {
    await view.onClose();
  });

  test('creates offscreen measurement card once and never invokes renderExportCard during pagination probes', () => {
    const renderExportSpy = spyOn(TemplateRenderer.prototype, 'renderExportCard');
    const createMeasurementSpy = spyOn(TemplateRenderer.prototype, 'createMeasurementCard');

    try {
      withSyntheticLayout(() => {
        const md = [
          '## 第一节',
          '',
          '这是一段较长的测试正文，用来触发多页分页与段落切分二分查找。'.repeat(10),
          '',
          '- 列表条目一：测试列表分页行为',
          '- 列表条目二：测试列表分页行为',
          '- 列表条目三：测试列表分页行为',
          '- 列表条目四：测试列表分页行为',
          '- 列表条目五：测试列表分页行为',
          '',
          '```ts',
          ...Array.from({ length: 14 }, (_, i) => `const line${i} = ${i};`),
          '```',
          '',
          '## 第二节',
          '',
          '另一段测试正文内容，用于验证后续页缓存复用。'.repeat(8),
        ].join('\n');

        const parser = new MarkdownParser();
        const blocks = parser.parse(md).map((block, index) => (view as any).withStableBlockMetadata(block, index));
        const template = getTemplate(DEFAULT_SETTINGS.template);
        const availableHeight = (view as any).getAvailableContentHeight(template);
        const measurer = (view as any).createPageMeasurer();

        try {
          const decisions = paginateMeasured(blocks, {
            availableHeight,
            measure: measurer.measure,
            breakWidthFor: (block) => (view as any).getParagraphBreakWidth(block),
            avoidWidows: true,
          });
          expect(decisions.length).toBeGreaterThan(1);
          expect(renderExportSpy).toHaveBeenCalledTimes(0);
          expect(createMeasurementSpy).toHaveBeenCalledTimes(1);
          expect(document.body.querySelectorAll('.smart-red-measurement-root')).toHaveLength(1);
        } finally {
          measurer.dispose();
        }
        expect(document.body.querySelectorAll('.smart-red-measurement-root')).toHaveLength(0);
      });
    } finally {
      renderExportSpy.mockRestore();
      createMeasurementSpy.mockRestore();
    }
  });

  test('matches direct DOM measurement across block sequences, non-first marginTop, merged fragments, and quote cards', () => {
    withSyntheticLayout(() => {
      const h2: SemanticBlock = { type: BlockType.Heading, content: '章节标题', metadata: { level: 2 } };
      const p1: SemanticBlock = {
        type: BlockType.Paragraph,
        content: '第一段前半部分，',
        metadata: { sourceBlockId: 'p-1', fragmentStart: 0, fragmentEnd: 8 },
      };
      const p1Cont: SemanticBlock = {
        type: BlockType.Paragraph,
        content: '第一段后半部分内容用来测试合并后的高度测量。',
        metadata: { sourceBlockId: 'p-1', fragmentStart: 8, fragmentEnd: 30 },
      };
      const p2: SemanticBlock = { type: BlockType.Paragraph, content: '第二段普通正文内容。' };
      const quote: SemanticBlock = { type: BlockType.Blockquote, content: '少即是多，留白让重点呼吸。' };
      const code: SemanticBlock = {
        type: BlockType.CodeBlock,
        content: 'const a = 1;\nconst b = 2;\nconst c = a + b;',
        metadata: { language: 'ts', startLineNumber: 1 },
      };
      const list: SemanticBlock = {
        type: BlockType.List,
        content: '- 第一项\n- 第二项\n- 第三项',
      };

      const measurer = (view as any).createPageMeasurer();
      try {
        const sequences: SemanticBlock[][] = [
          [h2],
          [p2, h2],
          [h2, p2],
          [p1, p1Cont, h2, list, code],
          [quote],
          [quote, p2],
          [p2, quote],
        ];

        for (const seq of sequences) {
          const cachedHeight = measurer.measure(seq);
          const directHeight = measureDirectly(view, seq);
          expect(cachedHeight).toBe(directHeight);
        }

        const quoteCardOnly = measurer.measure([quote]);
        const quoteWithParagraph = measurer.measure([quote, p2]);
        const directQuoteOnly = measureDirectly(view, [quote]);
        const directQuoteWithParagraph = measureDirectly(view, [quote, p2]);
        expect(quoteCardOnly).toBe(directQuoteOnly);
        expect(quoteWithParagraph).toBe(directQuoteWithParagraph);
        expect(measurer.measure([p2, h2])).toBeGreaterThan(measurer.measure([h2]) + measurer.measure([p2]));
      } finally {
        measurer.dispose();
      }
    });
  });

  test('produces identical PaginationDecision output compared to direct DOM measurement', () => {
    withSyntheticLayout(() => {
      const md = [
        '# 长文分页等价性测试',
        '',
        '第一段包含足够多的中文内容，用来确保在单页高度限制下需要触发段落切分以及精细化行尾调整。'.repeat(12),
        '',
        '## 核心清单',
        '',
        ...Array.from({ length: 12 }, (_, i) => `- 清单项 ${i + 1}：保持分页决策、非首块上边距折叠与列表拆分点完全一致`),
        '',
        '> 这是一段简短金句引用。',
        '',
        '```ts',
        ...Array.from({ length: 28 }, (_, i) => `export const step${i} = ${i} * 2;`),
        '```',
        '',
        '## 结语',
        '',
        '结尾段落用于验证最后几页的切分结果与直接测量一致。'.repeat(10),
      ].join('\n');

      const parser = new MarkdownParser();
      const blocks = parser.parse(md).map((block, index) => (view as any).withStableBlockMetadata(block, index));
      const template = getTemplate(DEFAULT_SETTINGS.template);
      const availableHeight = (view as any).getAvailableContentHeight(template);
      const breakWidthFor = (block: SemanticBlock) => (view as any).getParagraphBreakWidth(block);

      const measurer = (view as any).createPageMeasurer();
      try {
        const cachedDecisions = paginateMeasured(blocks, {
          availableHeight,
          measure: measurer.measure,
          breakWidthFor,
          avoidWidows: true,
        });
        const directDecisions = paginateMeasured(blocks, {
          availableHeight,
          measure: (candidate) => measureDirectly(view, candidate),
          breakWidthFor,
          avoidWidows: true,
        });

        expect(cachedDecisions).toEqual(directDecisions);
        expect(cachedDecisions.length).toBeGreaterThan(2);
      } finally {
        measurer.dispose();
      }
    });
  });

  test('measureElementHeight calls getComputedStyle once per child element', () => {
    const root = document.createElement('main');
    const children = [0, 1, 2, 3].map((i) => {
      const p = document.createElement('p');
      p.style.marginTop = i === 0 ? '0px' : '12px';
      p.style.marginBottom = '20px';
      (p as any).getBoundingClientRect = () => ({ height: 50 });
      root.appendChild(p);
      return p;
    });
    document.body.appendChild(root);

    const originalGetComputedStyle = globalThis.getComputedStyle;
    let calls = 0;
    (globalThis as any).getComputedStyle = (el: Element) => {
      calls += 1;
      return originalGetComputedStyle(el);
    };

    try {
      const height = (view as any).measureElementHeight(root, false);
      expect(height).toBe(50 + (20 + 50) * 3);
      expect(calls).toBe(children.length);
    } finally {
      (globalThis as any).getComputedStyle = originalGetComputedStyle;
      root.remove();
    }
  });
});

describe('debounced typography sliders', () => {
  let view: RedView;
  let app: App;
  let persistCalls: SmartRedSettings[];

  beforeEach(async () => {
    persistCalls = [];
    app = makeAppWithFile('# Hello\n\nBody paragraph.');
    const leaf = new WorkspaceLeaf(app);
    view = new RedView(leaf as any, makeFreshSettings(), async (settings) => {
      persistCalls.push(settings);
    });
    (view as any).app = app;
    await view.onOpen();
    await new Promise((r) => setTimeout(r, 20));
    persistCalls = [];
  });

  afterEach(async () => {
    await view.onClose();
  });

  test('fontSizeSlider and sidePaddingSlider update labels immediately on input, debounce persist/refresh, and flush on change', async () => {
    const refreshSpy = spyOn(view as any, 'refreshPreview').mockImplementation(async () => {});
    try {
      const stylePopover = view.containerEl.querySelector('.smart-red-style-popover') as HTMLElement;
      const fontSlider = stylePopover.querySelector('.smart-red-font-slider') as HTMLInputElement;
      const fontLabel = stylePopover.querySelector('.smart-red-font-size-label') as HTMLElement;

      for (const next of ['31', '33', '35', '37']) {
        fontSlider.value = next;
        dispatchInputEvent(fontSlider, 'input');
        expect(fontLabel.textContent).toBe(`${next}px`);
      }

      expect(persistCalls).toHaveLength(0);
      expect(refreshSpy).toHaveBeenCalledTimes(0);

      dispatchInputEvent(fontSlider, 'change');
      await new Promise((r) => setTimeout(r, 0));

      expect(persistCalls).toHaveLength(1);
      expect(persistCalls[0].fontSize).toBe(37);
      expect(refreshSpy).toHaveBeenCalledTimes(1);

      const sideSlider = stylePopover.querySelector('.smart-red-side-slider') as HTMLInputElement;
      const sideLabel = stylePopover.querySelector('.smart-red-side-size-label') as HTMLElement;

      for (const next of ['84', '90', '96']) {
        sideSlider.value = next;
        dispatchInputEvent(sideSlider, 'input');
        expect(sideLabel.textContent).toBe(`${next}px`);
      }

      expect(persistCalls).toHaveLength(1);
      expect(refreshSpy).toHaveBeenCalledTimes(1);

      await new Promise((r) => setTimeout(r, 200));

      expect(persistCalls).toHaveLength(2);
      expect(persistCalls[1].sidePadding).toBe(96);
      expect(refreshSpy).toHaveBeenCalledTimes(2);

      dispatchInputEvent(sideSlider, 'change');
      await new Promise((r) => setTimeout(r, 0));
      expect(persistCalls).toHaveLength(2);
      expect(refreshSpy).toHaveBeenCalledTimes(2);
    } finally {
      refreshSpy.mockRestore();
    }
  });

  test('wechatFsSlider debounces input and flushes on change', async () => {
    const refreshSpy = spyOn(view as any, 'refreshPreview').mockImplementation(async () => {});
    try {
      const stylePopover = view.containerEl.querySelector('.smart-red-style-popover') as HTMLElement;
      const wechatSlider = stylePopover.querySelector('.smart-red-wechat-fs-slider') as HTMLInputElement;
      const wechatLabel = stylePopover.querySelector('.smart-red-wechat-fs-label') as HTMLElement;

      wechatSlider.value = '16';
      dispatchInputEvent(wechatSlider, 'input');
      expect(wechatLabel.textContent).toBe('16px');
      wechatSlider.value = '18';
      dispatchInputEvent(wechatSlider, 'input');
      expect(wechatLabel.textContent).toBe('18px');

      expect(persistCalls).toHaveLength(0);
      expect(refreshSpy).toHaveBeenCalledTimes(0);

      dispatchInputEvent(wechatSlider, 'change');
      await new Promise((r) => setTimeout(r, 0));

      expect(persistCalls).toHaveLength(1);
      expect(persistCalls[0].wechat.baseFontSize).toBe(18);
      expect(refreshSpy).toHaveBeenCalledTimes(1);
    } finally {
      refreshSpy.mockRestore();
    }
  });

  test('onClose clears pending slider debounce timers to prevent post-close writes', async () => {
    const refreshSpy = spyOn(view as any, 'refreshPreview').mockImplementation(async () => {});
    try {
      const stylePopover = view.containerEl.querySelector('.smart-red-style-popover') as HTMLElement;
      const fontSlider = stylePopover.querySelector('.smart-red-font-slider') as HTMLInputElement;

      fontSlider.value = '40';
      dispatchInputEvent(fontSlider, 'input');
      expect(persistCalls).toHaveLength(0);

      await view.onClose();
      await new Promise((r) => setTimeout(r, 200));

      expect(persistCalls).toHaveLength(0);
      expect(refreshSpy).toHaveBeenCalledTimes(0);
    } finally {
      refreshSpy.mockRestore();
    }
  });
});
