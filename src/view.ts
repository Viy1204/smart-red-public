import { ItemView, WorkspaceLeaf, TFile, debounce, Notice, Modal, sanitizeHTMLToDom } from 'obsidian';
import { MarkdownParser, extractFrontmatterMeta } from './markdown-parser';
import {
  paginateMeasured,
  normalizeParagraphFragments,
  type PaginationDecision,
} from './pagination-engine';
import {
  TemplateRenderer,
  CARD_WIDTH,
  CARD_HEIGHT,
  computeHeaderReserve,
  footerReservePx,
} from './template-renderer';
import { ExportPipeline, coverFileName, pageFileName, sanitizeFileName } from './export-pipeline';
import { copyPngBlobToClipboard, copyRichHtmlToClipboard } from './clipboard';
import { getTemplate } from './templates/gallery';
import { stripInlineMarkdown } from './templates/utils';
import { buildRenderSegments } from './section-splitter';
import type { SmartRedSettings } from './settings';
import { DEFAULT_PALETTE, applyThemePreset, getPalette, templateTone, resolveTemplateSemanticTokens } from './palettes';
import { PaletteModal } from './palette-modal';
import { TemplateModal } from './template-modal';
import type { CoverRenderContext, Template, TemplateRenderContext } from './templates/types';
import { BlockType, type FrontmatterMeta, type SemanticBlock } from './types';
import { applyBrandPreset, captureBrandPreset, deleteBrandPreset, findPresetByName, upsertBrandPreset } from './presets';
import { compileWeChatArticle, type WeChatCompileResult } from './wechat-compiler';
import { WeChatInspectorModal } from './wechat-inspector-modal';

import {
  getActiveTypography,
  scaledHeadingSizes,
  usesOwnPalette,
} from './typography';

export const VIEW_TYPE_SMART_RED = 'smart-red-preview';

const MIN_FONT_SIZE = 24;
const MAX_FONT_SIZE = 42;
const MIN_CHROME_FONT_SIZE = 14;
const MAX_CHROME_FONT_SIZE = 32;
const PAGE_SAFETY_PX = 0;
const IMAGE_MAX_HEIGHT = 960;
const IMAGE_LOAD_TIMEOUT_MS = 1600;

// Brand display fonts are loaded from styles.css so Obsidian can manage them.

// Convert an absolute filesystem path (Windows drive, UNC, or POSIX) to a
// file:// URL the renderer can load. Returns null for anything else (URLs,
// vault-relative paths, wiki links) so the caller can keep its own resolution.
export function absolutePathToFileUrl(raw: string): string | null {
  const winAbs = /^[a-zA-Z]:[\\/]/.test(raw);
  const uncAbs = raw.startsWith('\\\\');
  const posixAbs = raw.startsWith('/');
  if (!winAbs && !uncAbs && !posixAbs) return null;
  const slashed = raw.replace(/\\/g, '/');
  const encoded = encodeURI(slashed).replace(/#/g, '%23').replace(/\?/g, '%3F');
  return winAbs ? `file:///${encoded}` : `file://${encoded}`;
}

// probe lists the aliases of the intended typeface (macOS/Windows names);
// availability means any alias is installed, so e.g. 楷体 counts as available
// on Windows via "KaiTi" even though "Kaiti SC" is macOS-only.
const FONT_OPTIONS = [
  { label: 'Default', value: '', probe: [] as string[] },
  { label: '系统黑体', value: '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif', probe: ['PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC'] },
  { label: '苹方雅黑', value: '"PingFang SC", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif', probe: ['PingFang SC', 'Microsoft YaHei'] },
  { label: '思源黑体', value: '"Source Han Sans SC", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif', probe: ['Source Han Sans SC', 'Noto Sans CJK SC'] },
  { label: '思源宋体', value: '"Source Han Serif SC", "Noto Serif CJK SC", "Songti SC", serif', probe: ['Source Han Serif SC', 'Noto Serif CJK SC'] },
  { label: '霞鹜文楷', value: '"LXGW WenKai", "LXGW WenKai Screen", "Kaiti SC", "KaiTi", serif', probe: ['LXGW WenKai', 'LXGW WenKai Screen'] },
  { label: '楷体', value: '"Kaiti SC", "STKaiti", "KaiTi", "楷体", serif', probe: ['Kaiti SC', 'STKaiti', 'KaiTi'] },
  { label: '圆体', value: '"Yuanti SC", "YouYuan", "幼圆", "Yuanti", sans-serif', probe: ['Yuanti SC', 'YouYuan', '幼圆'] },
  { label: '隶书', value: '"Libian SC", "Baoli SC", "LiSu", "隶书", serif', probe: ['Libian SC', 'Baoli SC', 'LiSu', '隶书'] },
  { label: 'HarmonyOS', value: '"HarmonyOS Sans SC", "HarmonyOS Sans", "PingFang SC", sans-serif', probe: ['HarmonyOS Sans SC', 'HarmonyOS Sans'] },
  { label: '阿里普惠', value: '"Alibaba PuHuiTi", "Alibaba PuHuiTi 2.0", "Microsoft YaHei", sans-serif', probe: ['Alibaba PuHuiTi', 'Alibaba PuHuiTi 2.0'] },
  { label: '宋体仿宋', value: '"Songti SC", "STSong", "FangSong", "FangSong_GB2312", serif', probe: ['Songti SC', 'STSong', 'FangSong', 'SimSun'] },
  { label: '等宽', value: '"SF Mono", Menlo, Monaco, Consolas, "Noto Sans Mono CJK SC", monospace', probe: ['SF Mono', 'Menlo', 'Consolas'] },
];

type PageModel =
  | { kind: 'cover' }
  | { kind: 'content'; decision: PaginationDecision };

// The title H1 is what the cover renders as its headline, so leaving it in the
// flow prints the title twice. It has to leave the block list *before*
// pagination — hiding it in CSS would make measurement and rendering disagree,
// which is exactly how stray whitespace and early page breaks creep back in.
// Matches extractDocumentTitle: the first level-1 heading with real content.
export function stripTitleHeading(blocks: SemanticBlock[]): SemanticBlock[] {
  const index = blocks.findIndex(
    (block) =>
      block.type === BlockType.Heading &&
      block.metadata?.level === 1 &&
      block.content.trim().length > 0
  );
  if (index < 0) return blocks;
  return [...blocks.slice(0, index), ...blocks.slice(index + 1)];
}

export class RedView extends ItemView {
  private pluginSettings: SmartRedSettings;
  private sourceSettings: SmartRedSettings;
  private effectiveSettings: SmartRedSettings | null = null;
  private onSettingsChange: ((settings: SmartRedSettings) => Promise<void> | void) | null;
  private parser: MarkdownParser;
  private renderer: TemplateRenderer;
  private exporter: ExportPipeline;
  private decisions: PaginationDecision[] = [];
  private currentPageIndex = 0;
  private isLocked = false;
  private debouncedRefresh: () => void;
  private pendingRaf: number | null = null;
  private rootContainer: HTMLElement | null = null;
  private previewContainer: HTMLElement | null = null;
  private navIndicator: HTMLElement | null = null;
  private navGroup: HTMLElement | null = null;
  private typographyGroup: HTMLElement | null = null;
  private typographyToggleBtn: HTMLButtonElement | null = null;
  private typographyExpanded = false;
  private exportGroup: HTMLElement | null = null;
  private lockBtn: HTMLElement | null = null;
  private coverBtn: HTMLElement | null = null;
  private copyBtn: HTMLButtonElement | null = null;
  private pngBtn: HTMLButtonElement | null = null;
  private zipBtn: HTMLButtonElement | null = null;
  private templateBtn: HTMLButtonElement | null = null;
  private templateLabel: HTMLElement | null = null;
  private fontSizeLabel: HTMLElement | null = null;
  private chromeSizeLabel: HTMLElement | null = null;
  private sidePaddingLabel: HTMLElement | null = null;
  private paletteBtn: HTMLButtonElement | null = null;
  private presetBtn: HTMLButtonElement | null = null;
  private fontFamilySelect: HTMLSelectElement | null = null;
  private emptyStateEl: HTMLElement | null = null;
  private currentPageEl: HTMLElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private documentTitle = 'Smart RED';
  private documentMeta: FrontmatterMeta = {};
  private resolvedCoverImage = '';
  private renderSeq = 0;
  private lastRenderKey: string | null = null;
  // Avatar source resolved against the active note and pre-validated to load;
  // empty string when unset or the image failed (so we never ship a broken icon).
  private resolvedAvatar = '';
  private coverRawTitle = '';
  private lastWeChatResult: WeChatCompileResult | null = null;
  private filmstripExpanded = false;
  private filmstripEl: HTMLElement | null = null;
  private modeSwitch: HTMLElement | null = null;
  private wechatActions: HTMLElement | null = null;
  private wechatDarkBtn: HTMLButtonElement | null = null;
  private wechatDividerBtn: HTMLButtonElement | null = null;
  private prevBtn: HTMLButtonElement | null = null;
  private nextBtn: HTMLButtonElement | null = null;
  private wechatNotice: HTMLElement | null = null;

  constructor(
    leaf: WorkspaceLeaf,
    settings: SmartRedSettings,
    onSettingsChange?: (settings: SmartRedSettings) => Promise<void> | void
  ) {
    super(leaf);
    this.pluginSettings = this.normalizeSettings(settings);
    this.sourceSettings = this.pluginSettings;
    this.onSettingsChange = onSettingsChange ?? null;
    this.parser = new MarkdownParser();
    this.renderer = new TemplateRenderer();
    this.exporter = new ExportPipeline({ pixelRatio: this.pluginSettings.exportPixelRatio });
    this.debouncedRefresh = debounce(() => this.refreshPreview(), 300, true);
  }

  getViewType(): string {
    return VIEW_TYPE_SMART_RED;
  }

  getDisplayText(): string {
    return 'Smart RED';
  }

  getIcon(): string {
    return 'image';
  }

  async onOpen(): Promise<void> {
    const container = this.containerEl.children[1];
    container.empty();
    container.addClass('smart-red-view');
    this.rootContainer = container as HTMLElement;

    const toolbar = container.createEl('div', { cls: 'smart-red-toolbar' });
    const navRow = toolbar.createEl('div', {
      cls: 'smart-red-toolbar-row smart-red-toolbar-row-primary',
    });
    const toolRow = toolbar.createEl('div', {
      cls: 'smart-red-toolbar-row smart-red-toolbar-row-secondary',
    });

    this.modeSwitch = navRow.createEl('div', {
      cls: 'smart-red-mode-switch',
      attr: { role: 'group', 'aria-label': '输出模式' },
    });
    for (const mode of [{ id: 'xhs', label: '小红书' }, { id: 'wechat', label: '公众号' }] as const) {
      const button = this.modeSwitch.createEl('button', {
        text: mode.label,
        attr: { type: 'button', 'data-mode': mode.id },
      });
      button.addEventListener('click', () => this.changeOutputMode(mode.id));
    }

    const templateGroup = navRow.createEl('div', { cls: 'smart-red-toolbar-group smart-red-template-group' });
    this.templateBtn = templateGroup.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-template-btn',
      attr: { type: 'button', title: '选择模板', 'aria-label': '选择模板' },
    });
    this.templateBtn.createEl('span', { cls: 'smart-red-template-dot' });
    this.templateLabel = this.templateBtn.createEl('span', { cls: 'smart-red-template-label' });
    this.templateBtn.createEl('span', {
      cls: 'smart-red-template-caret',
      text: '▾',
      attr: { 'aria-hidden': 'true' },
    });
    this.templateBtn.addEventListener('click', () => this.openTemplateModal());
    this.updateTemplateButton();

    this.paletteBtn = templateGroup.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-palette-btn',
      attr: { type: 'button', title: '选择配色方案' },
    });
    this.paletteBtn.createEl('span', { cls: 'smart-red-palette-dot' });
    this.paletteBtn.createEl('span', { text: '配色' });
    this.paletteBtn.addEventListener('click', () => this.openPaletteModal());

    const presetBtn = templateGroup.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-preset-btn',
      text: '预设',
      attr: { type: 'button', title: '品牌预设' },
    }) as HTMLButtonElement;
    this.presetBtn = presetBtn;
    presetBtn.addEventListener('click', () => this.openBrandPresetModal());

    this.lockBtn = templateGroup.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-lock-btn',
      text: '锁定',
      attr: { type: 'button', title: '锁定预览，编辑时不再刷新' },
    });
    this.lockBtn.addEventListener('click', () => this.toggleLock());

    this.navGroup = toolRow.createEl('div', { cls: 'smart-red-toolbar-group smart-red-nav-group' });
    const navGroup = this.navGroup;

    this.coverBtn = navGroup.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-cover-btn',
      text: '封面',
      attr: { type: 'button', title: '添加标题封面' },
    });
    this.coverBtn.addEventListener('click', () => this.toggleCover());
    this.updateCoverButton();

    const pager = navGroup.createEl('div', { cls: 'smart-red-pager' });
    const prevBtn = pager.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-pager-btn',
      text: '‹',
      attr: { type: 'button', title: '上一页' },
    });
    this.prevBtn = prevBtn as HTMLButtonElement;
    prevBtn.addEventListener('click', () => this.prevPage());

    this.navIndicator = pager.createEl('span', {
      cls: 'smart-red-page-indicator',
      text: '0/0',
    });

    const nextBtn = pager.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-pager-btn',
      text: '›',
      attr: { type: 'button', title: '下一页' },
    });
    this.nextBtn = nextBtn as HTMLButtonElement;
    nextBtn.addEventListener('click', () => this.nextPage());

    this.typographyToggleBtn = navGroup.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-typo-toggle-btn',
      text: '排版 ▾',
      attr: { type: 'button', title: '展开或收起字号、边距与字体微调' },
    }) as HTMLButtonElement;
    this.typographyToggleBtn.addEventListener('click', () => {
      this.typographyExpanded = !this.typographyExpanded;
      this.updateModeControls();
    });

    this.exportGroup = toolRow.createEl('div', { cls: 'smart-red-toolbar-group smart-red-export-group' });
    const exportGroup = this.exportGroup;
    this.copyBtn = exportGroup.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-export-btn smart-red-primary-btn',
      text: '复制',
      attr: { type: 'button', title: '复制当前页为图片' },
    });
    this.copyBtn.addEventListener('click', () => this.copyCurrentPage());

    this.pngBtn = exportGroup.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-export-btn',
      text: 'PNG',
      attr: { type: 'button', title: '导出当前页为 PNG' },
    });
    this.pngBtn.addEventListener('click', () => this.exportCurrentPage());

    this.zipBtn = exportGroup.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-export-btn',
      text: 'ZIP',
      attr: { type: 'button', title: '导出全部页面为 ZIP' },
    });
    this.zipBtn.addEventListener('click', () => this.exportAllPages());

    this.wechatActions = toolRow.createEl('div', { cls: 'smart-red-toolbar-group smart-red-wechat-actions' });
    const wechatLeft = this.wechatActions.createEl('div', { cls: 'smart-red-toolbar-group smart-red-wechat-left' });
    this.wechatDarkBtn = wechatLeft.createEl('button', {
      cls: 'smart-red-tool-btn',
      text: '暗色模拟',
      attr: { type: 'button', title: '预览微信深色模式下的显示效果' },
    }) as HTMLButtonElement;
    this.wechatDarkBtn.addEventListener('click', () => this.toggleWechatSetting('darkPreview'));
    this.wechatDividerBtn = wechatLeft.createEl('button', {
      cls: 'smart-red-tool-btn',
      text: '分页符 · 忽略',
      attr: { type: 'button', title: '切换 --- 分页符的处理方式' },
    }) as HTMLButtonElement;
    this.wechatDividerBtn.addEventListener('click', () => this.toggleWechatDivider());

    const wechatRight = this.wechatActions.createEl('div', { cls: 'smart-red-toolbar-group smart-red-wechat-right' });
    const inspectBtn = wechatRight.createEl('button', {
      cls: 'smart-red-tool-btn',
      text: '发布自检',
      attr: { type: 'button', title: '查看外链、本地图与 HTML 卫生自检' },
    });
    inspectBtn.addEventListener('click', () => {
      if (this.lastWeChatResult) {
        const inspector = new WeChatInspectorModal(
          this.app,
          this.lastWeChatResult,
          this.pluginSettings.wechat.dividerMode,
          () => this.copyWeChatHtml()
        );
        inspector.contentEl.addClass('smart-red-wechat-inspector');
        inspector.open();
      }
    });
    const richCopyBtn = wechatRight.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-primary-btn',
      text: '复制富文本',
      attr: { type: 'button', title: '复制内联富文本，直接粘贴到公众号后台' },
    });
    richCopyBtn.addEventListener('click', () => this.copyWeChatHtml());

    this.typographyGroup = toolRow.createEl('div', {
      cls: 'smart-red-toolbar-group smart-red-typography-group smart-red-typography-drawer',
    });
    const typographyGroup = this.typographyGroup;

    const fontCluster = typographyGroup.createEl('div', { cls: 'smart-red-typo-cluster' });
    fontCluster.createEl('span', { cls: 'smart-red-typo-tag', text: '正文' });
    const fontDownBtn = fontCluster.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-font-step-btn',
      text: 'A-',
      attr: { type: 'button', title: '缩小正文字号' },
    });
    fontDownBtn.addEventListener('click', () => this.changeFontSize(-1));
    this.fontSizeLabel = fontCluster.createEl('span', {
      cls: 'smart-red-font-size-label',
      text: `${this.getRenderSettings().fontSize}px`,
    });
    const fontUpBtn = fontCluster.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-font-step-btn',
      text: 'A+',
      attr: { type: 'button', title: '放大正文字号' },
    });
    fontUpBtn.addEventListener('click', () => this.changeFontSize(1));

    const chromeCluster = typographyGroup.createEl('div', { cls: 'smart-red-typo-cluster' });
    chromeCluster.createEl('span', { cls: 'smart-red-typo-tag', text: '页眉' });
    const chromeDownBtn = chromeCluster.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-chrome-step-btn',
      text: 'H-',
      attr: { type: 'button', title: '缩小页眉页脚字号' },
    });
    chromeDownBtn.addEventListener('click', () => this.changeChromeFontSize(-1));
    this.chromeSizeLabel = chromeCluster.createEl('span', {
      cls: 'smart-red-chrome-size-label',
      text: `${this.getRenderSettings().chromeFontSize}px`,
    });
    const chromeUpBtn = chromeCluster.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-chrome-step-btn',
      text: 'H+',
      attr: { type: 'button', title: '放大页眉页脚字号' },
    });
    chromeUpBtn.addEventListener('click', () => this.changeChromeFontSize(1));

    const sideCluster = typographyGroup.createEl('div', { cls: 'smart-red-typo-cluster' });
    sideCluster.createEl('span', { cls: 'smart-red-typo-tag', text: '边距' });
    const sideDownBtn = sideCluster.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-side-step-btn',
      text: '边-',
      attr: { type: 'button', title: '缩小左右边距' },
    });
    sideDownBtn.addEventListener('click', () => this.changeSidePadding(-2));
    this.sidePaddingLabel = sideCluster.createEl('span', {
      cls: 'smart-red-side-size-label',
      text: `${this.effectiveSidePadding(getTemplate(this.getRenderSettings().template))}px`,
    });
    const sideUpBtn = sideCluster.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-side-step-btn',
      text: '边+',
      attr: { type: 'button', title: '放大左右边距' },
    });
    sideUpBtn.addEventListener('click', () => this.changeSidePadding(2));

    this.fontFamilySelect = typographyGroup.createEl('select', {
      cls: 'smart-red-font-select',
      attr: { title: '正文字体' },
    }) as HTMLSelectElement;
    for (const font of FONT_OPTIONS) {
      const option = document.createElement('option');
      option.value = font.value;
      option.textContent = font.label;
      this.fontFamilySelect.appendChild(option);
    }
    this.fontFamilySelect.addEventListener('change', () => this.changeFontFamily(this.fontFamilySelect!.value));
    this.updateTypographyControls();
    this.updateModeControls();

    this.previewContainer = container.createEl('div', {
      cls: 'smart-red-preview-container',
    });
    this.filmstripEl = container.createEl('div', { cls: 'smart-red-filmstrip' });
    this.observePreviewResize();

    this.emptyStateEl = this.previewContainer.createEl('div', {
      cls: 'smart-red-empty',
      text: '打开一篇 Markdown 笔记开始预览；单独一行 --- 可手动分页。',
    });

    const vaultModifyRef = (file: TFile) => {
      if (this.isLocked) return;
      let activeFile = this.app.workspace.getActiveFile();
      if (!activeFile || !(activeFile instanceof TFile) || activeFile.extension !== 'md') {
        const markdownLeaves = this.app.workspace.getLeavesOfType('markdown');
        if (markdownLeaves.length > 0) {
          const markdownView = markdownLeaves[0].view as any;
          if (markdownView.file) {
            activeFile = markdownView.file;
          }
        }
      }
      if (activeFile && file.path === activeFile.path) {
        this.debouncedRefresh();
      }
    };
    this.registerEvent(this.app.vault.on('modify', vaultModifyRef));

    this.registerEvent(this.app.workspace.on('active-leaf-change', () => {
      if (this.isLocked) return;
      this.updateCurrentFile();
    }));

    this.registerEvent(this.app.workspace.on('file-open', (file: TFile) => {
      if (this.isLocked) return;
      if (file && file.extension === 'md') {
        this.refreshPreview();
      }
    }));

    this.updateCurrentFile();
    this.updateModeControls();
  }

  async onClose(): Promise<void> {
    if (this.pendingRaf !== null) {
      cancelAnimationFrame(this.pendingRaf);
      this.pendingRaf = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  }

  setSettings(settings: SmartRedSettings): void {
    this.sourceSettings = this.normalizeSettings(settings);
    this.pluginSettings = this.sourceSettings;
    this.effectiveSettings = null;
    this.exporter = new ExportPipeline({ pixelRatio: this.pluginSettings.exportPixelRatio });
    this.updateTemplateButton();
    this.updateTypographyControls();
    this.updateCoverButton();
    this.updateModeControls();
    this.lastRenderKey = null;
    if (!this.isLocked) {
      this.refreshPreview();
    }
  }

  refreshNow(): void {
    if (!this.isLocked) {
      this.refreshPreview();
    }
  }

  private normalizeSettings(settings: SmartRedSettings): SmartRedSettings {
    return {
      ...settings,
      template: getTemplate(settings.template).name as SmartRedSettings['template'],
      paletteId: settings.paletteId || 'template',
      sidePadding: Math.min(160, Math.max(0, Math.round(settings.sidePadding || 0))),
      avoidWidows: settings.avoidWidows !== false,
      fontSize: this.clampFontSize(settings.fontSize),
      chromeFontSize: this.clampChromeFontSize(settings.chromeFontSize),
    };
  }

  private getRenderSettings(): SmartRedSettings {
    return this.effectiveSettings ?? this.pluginSettings;
  }

  private effectiveSidePadding(template: Template): number {
    const value = Math.round(this.getRenderSettings().sidePadding || 0);
    return value > 0 ? value : template.cardPadding;
  }

  private getRenderContext(): TemplateRenderContext {
    const active = this.getRenderSettings();
    return {
      ...getActiveTypography(active),
      user: { ...active.user, avatar: this.resolvedAvatar },
      sectionTitle: this.documentTitle,
      topSafeArea: active.topSafeArea,
      sidePadding: this.effectiveSidePadding(getTemplate(active.template)),
    };
  }

  private getCoverContext(): CoverRenderContext {
    const active = this.getRenderSettings();
    return {
      ...this.getRenderContext(),
      title: this.coverRawTitle || this.documentTitle,
      showAuthor: active.cover.showAuthor,
      coverLayout: active.cover.layout ?? 'auto',
      subtitle: this.documentMeta.subtitle,
      series: this.documentMeta.series,
      coverImage: this.resolvedCoverImage || undefined,
    };
  }

  // The cover is presentation-only page composition: it has no blocks and
  // never enters paginateMeasured, so content decisions keep their pageIndex
  // and footer numbering untouched.
  private getPages(): PageModel[] {
    if (this.decisions.length === 0) return [];
    const pages: PageModel[] = this.decisions.map((decision) => ({
      kind: 'content' as const,
      decision,
    }));
    if (this.getRenderSettings().cover.enabled) {
      pages.unshift({ kind: 'cover' });
    }
    return pages;
  }

  private currentPage(): PageModel | null {
    return this.getPages()[this.currentPageIndex] ?? null;
  }

  private clampFontSize(fontSize: number): number {
    if (!Number.isFinite(fontSize)) return 31;
    return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(fontSize)));
  }

  private clampChromeFontSize(fontSize: number): number {
    if (!Number.isFinite(fontSize)) return 22;
    return Math.min(MAX_CHROME_FONT_SIZE, Math.max(MIN_CHROME_FONT_SIZE, Math.round(fontSize)));
  }

  private updateTypographyControls(): void {
    const active = this.getRenderSettings();
    const typography = getActiveTypography(active);
    if (this.fontSizeLabel) {
      this.fontSizeLabel.textContent = `${typography.fontSize}px`;
    }
    if (this.chromeSizeLabel) {
      this.chromeSizeLabel.textContent = `${typography.chromeFontSize}px`;
    }
    if (this.sidePaddingLabel) {
      this.sidePaddingLabel.textContent = `${this.effectiveSidePadding(getTemplate(active.template))}px`;
    }
    this.updatePaletteButton();
    if (this.fontFamilySelect) {
      this.fontFamilySelect.hidden = usesOwnPalette(active.template);
      const fontFamily = active.theme.fontFamily;
      const custom = this.fontFamilySelect.querySelector('option[data-custom]');
      custom?.remove();
      if (fontFamily && !FONT_OPTIONS.some((font) => font.value === fontFamily)) {
        this.fontFamilySelect.createEl('option', {
          value: fontFamily,
          text: '自定义字体',
          attr: { 'data-custom': '' },
        });
      }
      this.fontFamilySelect.value = fontFamily || '';
      this.fontFamilySelect.setAttribute('aria-label', '字体');
      this.updateFontAvailability();
    }
  }

  private updateFontAvailability(): void {
    if (!this.fontFamilySelect) return;
    const selected = FONT_OPTIONS.find((font) => font.value === this.fontFamilySelect!.value);
    const probe = selected?.probe ?? [];
    const fontApi = document.fonts as FontFaceSet | undefined;
    const available =
      probe.length === 0 ||
      !fontApi?.check ||
      probe.some((name) => fontApi.check(`16px "${name}"`));
    this.fontFamilySelect.toggleClass('is-fallback', !available);
    this.fontFamilySelect.setAttribute(
      'title',
      available ? '正文字体' : `${selected?.label || 'Selected font'} not installed, fallback is used`
    );
  }

  private async persistSettings(): Promise<void> {
    this.sourceSettings = this.pluginSettings;
    if (this.onSettingsChange) {
      await this.onSettingsChange(this.pluginSettings);
    }
  }

  private async changeOutputMode(mode: 'xhs' | 'wechat'): Promise<void> {
    if (this.pluginSettings.outputMode === mode) return;
    this.pluginSettings = { ...this.pluginSettings, outputMode: mode };
    this.lastRenderKey = null;
    this.updateModeControls();
    await this.persistSettings();
    this.refreshPreview();
  }

  private updateModeControls(): void {
    const wechat = this.pluginSettings.outputMode === 'wechat';
    this.rootContainer?.toggleClass('is-wechat-mode', wechat);
    this.modeSwitch?.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((button) => {
      button.toggleClass('is-active', button.dataset.mode === this.pluginSettings.outputMode);
    });
    this.wechatActions?.toggleAttribute('hidden', !wechat);
    this.navGroup?.toggleAttribute('hidden', wechat);
    this.exportGroup?.toggleAttribute('hidden', wechat);
    this.typographyGroup?.toggleAttribute('hidden', wechat || !this.typographyExpanded);
    if (this.typographyToggleBtn) {
      this.typographyToggleBtn.toggleClass('is-active', this.typographyExpanded);
      this.typographyToggleBtn.textContent = this.typographyExpanded ? '排版 ▴' : '排版 ▾';
    }
    if (this.wechatDarkBtn) {
      this.wechatDarkBtn.toggleClass('is-active', Boolean(this.pluginSettings.wechat.darkPreview));
    }
    if (this.wechatDividerBtn) {
      const isHairline = this.pluginSettings.wechat.dividerMode === 'hairline';
      this.wechatDividerBtn.textContent = isHairline ? '分页符 · 细线' : '分页符 · 忽略';
      this.wechatDividerBtn.toggleClass('is-active', isHairline);
    }
  }

  private async toggleWechatSetting(key: 'darkPreview'): Promise<void> {
    this.pluginSettings = { ...this.pluginSettings, wechat: { ...this.pluginSettings.wechat, [key]: !this.pluginSettings.wechat[key] } };
    this.updateModeControls();
    await this.persistSettings();
    this.lastRenderKey = null;
    this.refreshPreview();
  }

  private async toggleWechatDivider(): Promise<void> {
    this.pluginSettings = { ...this.pluginSettings, wechat: { ...this.pluginSettings.wechat, dividerMode: this.pluginSettings.wechat.dividerMode === 'hairline' ? 'ignore' : 'hairline' } };
    this.updateModeControls();
    await this.persistSettings();
    this.lastRenderKey = null;
    this.refreshPreview();
  }

  private openBrandPresetModal(): void {
    const view = this;
    const modal = new (class extends Modal {
      onOpen() {
        this.titleEl.setText('品牌预设');
        const root = this.contentEl;
        root.empty();
        for (const preset of view.pluginSettings.brandPresets) {
          const row = root.createDiv({ cls: 'smart-red-preset-row' });
          row.createSpan({ text: preset.name });
          const apply = row.createEl('button', { text: '应用', attr: { type: 'button' } });
          apply.onclick = async () => { view.pluginSettings = { ...applyBrandPreset(view.pluginSettings, preset), activePresetId: preset.id }; await view.persistSettings(); view.lastRenderKey = null; view.updateTypographyControls(); view.updateTemplateButton(); view.refreshPreview(); this.close(); };
          const remove = row.createEl('button', { text: '删除', attr: { type: 'button' } });
          remove.onclick = async () => { view.pluginSettings = { ...view.pluginSettings, brandPresets: deleteBrandPreset(view.pluginSettings.brandPresets, preset.id), activePresetId: view.pluginSettings.activePresetId === preset.id ? undefined : view.pluginSettings.activePresetId }; await view.persistSettings(); this.close(); };
        }
        const input = root.createEl('input', { attr: { type: 'text', placeholder: '预设名称' } });
        const save = root.createEl('button', { text: '保存当前样式', attr: { type: 'button' } });
        save.onclick = async () => { const name = input.value.trim(); if (!name) return; const preset = captureBrandPreset(name, view.pluginSettings); view.pluginSettings = { ...view.pluginSettings, brandPresets: upsertBrandPreset(view.pluginSettings.brandPresets, preset), activePresetId: preset.id }; await view.persistSettings(); this.close(); };
      }
    })(this.app);
    modal.open();
  }

  private async changeFontSize(delta: number): Promise<void> {
    const current = getActiveTypography(this.pluginSettings).fontSize;
    const fontSize = this.clampFontSize(current + delta);
    if (fontSize === current) return;
    this.pluginSettings = { ...this.pluginSettings, fontSize };
    this.lastRenderKey = null;
    this.updateTypographyControls();
    await this.persistSettings();
    this.refreshPreview();
  }

  private async changeChromeFontSize(delta: number): Promise<void> {
    const current = getActiveTypography(this.pluginSettings).chromeFontSize;
    const chromeFontSize = this.clampChromeFontSize(current + delta);
    if (chromeFontSize === current) return;
    this.pluginSettings = { ...this.pluginSettings, chromeFontSize };
    this.lastRenderKey = null;
    this.updateTypographyControls();
    await this.persistSettings();
    this.refreshPreview();
  }

  private async changeSidePadding(delta: number): Promise<void> {
    const template = getTemplate(this.pluginSettings.template);
    const current = this.effectiveSidePadding(template);
    const sidePadding = Math.min(140, Math.max(40, current + delta));
    if (sidePadding === current) return;
    this.pluginSettings = { ...this.pluginSettings, sidePadding };
    this.lastRenderKey = null;
    this.updateTypographyControls();
    await this.persistSettings();
    this.refreshPreview();
  }

  private updateTemplateButton(): void {
    if (!this.templateBtn) return;
    const template = getTemplate(this.getRenderSettings().template);
    if (this.templateLabel) {
      this.templateLabel.textContent = template.displayName;
    }
    this.templateBtn.style.setProperty('--smart-red-template-dot', template.backgroundColor);
    this.templateBtn.setAttribute('title', `选择模板：${template.displayName}`);
  }

  private updatePaletteButton(): void {
    if (!this.paletteBtn) return;
    const active = this.getRenderSettings();
    const preset = getPalette(active.paletteId);
    const accent = preset?.theme.accentColor;
    const fallback = getTemplate(active.template).backgroundColor;
    this.paletteBtn.style.setProperty('--smart-red-palette-dot', accent || fallback);
    this.paletteBtn.setAttribute(
      'title',
      preset && preset.id !== 'template' ? `配色：${preset.label}` : '选择配色方案'
    );
  }

  private openTemplateModal(): void {
    new TemplateModal(
      this.app,
      this.pluginSettings.template,
      async (template) => {
        await this.changeTemplate(template.name);
      }
    ).open();
  }

  private openPaletteModal(): void {
    const template = getTemplate(this.pluginSettings.template);
    new PaletteModal(
      this.app,
      template.backgroundColor,
      template.displayName,
      this.pluginSettings.paletteId ?? 'template',
      async (preset) => {
        applyThemePreset(this.pluginSettings, preset);
        this.lastRenderKey = null;
        await this.persistSettings();
        this.updateTypographyControls();
        this.refreshPreview();
      }
    ).open();
  }

  private async changeFontFamily(fontFamily: string): Promise<void> {
    this.pluginSettings = { ...this.pluginSettings, theme: { ...this.pluginSettings.theme, fontFamily } };
    this.lastRenderKey = null;
    this.updateTypographyControls();
    await this.persistSettings();
    this.refreshPreview();
  }

  private async toggleCover(): Promise<void> {
    this.pluginSettings = {
      ...this.pluginSettings,
      cover: {
        ...this.pluginSettings.cover,
        enabled: !this.pluginSettings.cover.enabled,
      },
    };
    this.updateCoverButton();
    this.lastRenderKey = null;
    await this.persistSettings();
    this.refreshPreview();
  }

  private updateCoverButton(): void {
    if (!this.coverBtn) return;
    const enabled = this.getRenderSettings().cover.enabled;
    this.coverBtn.toggleClass('is-active', enabled);
    this.coverBtn.setAttribute(
      'title',
      enabled ? '已启用封面' : '添加标题封面'
    );
  }

  private toggleLock(): void {
    this.isLocked = !this.isLocked;
    if (this.lockBtn) {
      this.lockBtn.textContent = this.isLocked ? '已锁定' : '锁定';
      this.lockBtn.toggleClass('is-active', this.isLocked);
      this.lockBtn.setAttribute(
        'title',
        this.isLocked ? 'Preview locked' : '锁定预览，编辑时不再刷新'
      );
    }
  }

  private async changeTemplate(template: string): Promise<void> {
    const nextTemplate = getTemplate(template);
    this.pluginSettings = {
      ...this.pluginSettings,
      template: nextTemplate.name as SmartRedSettings['template'],
    };
    const palette = getPalette(this.pluginSettings.paletteId);
    if (palette?.tone && palette.tone !== templateTone(nextTemplate.backgroundColor)) {
      applyThemePreset(this.pluginSettings, DEFAULT_PALETTE);
    }
    this.lastRenderKey = null;
    this.updateTemplateButton();
    this.updateTypographyControls();
    await this.persistSettings();
    if (!this.isLocked) {
      this.refreshPreview();
    }
  }

  private updateCurrentFile(): void {
    // 优先取活动文件，如果当前活动的是 Smart RED 视图本身，就从左侧编辑器取
    let activeFile = this.app.workspace.getActiveFile();
    if (!activeFile || !(activeFile instanceof TFile) || activeFile.extension !== 'md') {
      // 尝试从左侧编辑器获取文件
      const markdownLeaves = this.app.workspace.getLeavesOfType('markdown');
      if (markdownLeaves.length > 0) {
        const markdownView = markdownLeaves[0].view as any;
        if (markdownView.file) {
          activeFile = markdownView.file;
        }
      }
    }
    if (activeFile && activeFile instanceof TFile && activeFile.extension === 'md') {
      this.refreshPreview();
    } else {
      this.showEmptyState('打开一篇 Markdown 笔记开始预览');
    }
  }

  private prevPage(): void {
    if (this.currentPageIndex > 0) {
      this.currentPageIndex--;
      this.renderCurrentPage();
    }
  }

  private nextPage(): void {
    if (this.currentPageIndex < this.getPages().length - 1) {
      this.currentPageIndex++;
      this.renderCurrentPage();
    }
  }

  private refreshPreview(): void {
    if (this.pendingRaf !== null) {
      cancelAnimationFrame(this.pendingRaf);
    }
    this.pendingRaf = requestAnimationFrame(() => {
      this.pendingRaf = null;
      this.doRefresh();
    });
  }

  private async doRefresh(): Promise<void> {
    const seq = ++this.renderSeq;
    // Frontmatter presets are render-only overrides. Start each refresh from
    // the settings supplied by the plugin so switching notes cannot leak one.
    this.pluginSettings = this.sourceSettings;
    this.effectiveSettings = null;
    this.updateModeControls();
    let activeFile = this.app.workspace.getActiveFile();
    if (!activeFile || !(activeFile instanceof TFile) || activeFile.extension !== 'md') {
      const markdownLeaves = this.app.workspace.getLeavesOfType('markdown');
      if (markdownLeaves.length > 0) {
        const markdownView = markdownLeaves[0].view as any;
        if (markdownView.file) {
          activeFile = markdownView.file;
        }
      }
    }
    if (!activeFile || !(activeFile instanceof TFile) || activeFile.extension !== 'md') {
      this.showEmptyState('打开一篇 Markdown 笔记开始预览');
      return;
    }

    if (!this.previewContainer) return;

    try {
      const content = await this.app.vault.read(activeFile);
      if (seq !== this.renderSeq) return;
      if (!content.trim()) {
        this.showEmptyState('笔记为空');
        return;
      }

      this.documentMeta = extractFrontmatterMeta(content);
      const matchedPreset = findPresetByName(this.pluginSettings.brandPresets, this.documentMeta.preset);
      this.effectiveSettings = matchedPreset ? applyBrandPreset(this.pluginSettings, matchedPreset) : null;
      const active = this.getRenderSettings();
      let template = getTemplate(active.template);
      const renderKey = `${activeFile.path}\0${JSON.stringify(this.pluginSettings)}\0${content}`;
      if (renderKey === this.lastRenderKey) return;

      await this.waitForFonts();
      this.resolvedAvatar = await this.resolveAvatar(activeFile);
      if (matchedPreset) {
        this.presetBtn?.setAttribute('title', `预设：${matchedPreset.name}（仅本篇）`);
      } else {
        this.presetBtn?.setAttribute('title', '品牌预设');
      }
      this.updateTemplateButton();
      this.updateTypographyControls();
      this.updateCoverButton();
      this.resolvedCoverImage = await this.resolveCoverImage(this.documentMeta.cover, activeFile);
      if (seq !== this.renderSeq) return;
      const rawBlocks = this.parser.parse(content, { softLineBreaks: active.softLineBreaks !== false });
      this.documentTitle = this.extractDocumentTitle(rawBlocks, activeFile);
      const rawTitleBlock = rawBlocks.find((block) => block.type === BlockType.Heading && block.metadata?.level === 1 && block.content.trim());
      this.coverRawTitle = rawTitleBlock?.content.trim() || this.documentTitle;
      if (active.outputMode === 'wechat') {
        this.lastWeChatResult = compileWeChatArticle({
          title: this.coverRawTitle || this.documentTitle,
          blocks: rawBlocks,
          meta: this.documentMeta,
          template,
          tokens: resolveTemplateSemanticTokens(template, {
            ...(getPalette(active.paletteId)?.theme ?? {}),
            ...active.theme,
          }),
          options: active.wechat,
          resolvePreviewImageSrc: (rawSrc) => this.resolveImageSource(rawSrc, activeFile as TFile),
        });
        this.decisions = [];
        this.currentPageIndex = 0;
        this.lastRenderKey = renderKey;
        this.renderCurrentPage();
        return;
      }
      this.lastWeChatResult = null;
      const blocks = await this.prepareBlocksForRender(rawBlocks, activeFile);
      if (blocks.length === 0) {
        this.showEmptyState('没有可渲染的内容');
        return;
      }
      const flow =
        active.cover.enabled && active.cover.hideFirstHeading !== false
          ? stripTitleHeading(blocks)
          : blocks;
      const segments = buildRenderSegments(flow);
      this.decisions = [];
      const availableHeight = this.getAvailableContentHeight(template);
      const measurer = this.createPageMeasurer();
      try {
        for (const segment of segments) {
          const prepared = segment.map((block, index) =>
            this.withStableBlockMetadata(block, index)
          );
          const segmentDecisions = paginateMeasured(prepared, {
            availableHeight,
            measure: measurer.measure,
            breakWidthFor: (block) => this.getParagraphBreakWidth(block),
            avoidWidows: active.avoidWidows !== false,
          });
          for (const decision of segmentDecisions) {
            this.decisions.push({
              ...decision,
              pageIndex: this.decisions.length,
            });
          }
        }
      } finally {
        measurer.dispose();
      }
      this.currentPageIndex = Math.min(
        this.currentPageIndex,
        Math.max(0, this.getPages().length - 1)
      );
      if (seq !== this.renderSeq) return;

      this.lastRenderKey = renderKey;
      this.renderCurrentPage();
    } catch (err) {
      console.error('Smart RED: preview render failed', err);
      this.showEmptyState('预览渲染失败');
    }
  }

  private async waitForFonts(): Promise<void> {
    const fontApi = document.fonts as FontFaceSet | undefined;
    if (fontApi?.ready) {
      await fontApi.ready;
    }
  }

  private async resolveAvatar(activeFile: TFile): Promise<string> {
    const raw = (this.getRenderSettings().user.avatar || '').trim();
    if (!raw) return '';
    const resolved = this.resolveImageSource(raw, activeFile);
    const dims = await this.loadImageDimensions(resolved);
    return dims ? resolved : '';
  }

  private async resolveCoverImage(rawPath: string | undefined, activeFile: TFile): Promise<string> {
    const raw = (rawPath || '').trim();
    if (!raw) return '';
    const resolved = this.resolveImageSource(raw, activeFile);
    const dims = await this.loadImageDimensions(resolved);
    return dims ? resolved : '';
  }

  private getAvailableContentHeight(template: Template): number {
    const active = this.getRenderSettings();
    const cardPadding = template.cardPadding;
    const user = { ...active.user, avatar: this.resolvedAvatar };
    const topSafe = Math.max(0, active.topSafeArea ?? 0);
    const topPadding =
      cardPadding +
      topSafe +
      computeHeaderReserve(user, getActiveTypography(active).chromeFontSize, template.headerReserveMinPx ?? 0);
    const bottomPadding = cardPadding + footerReservePx(user.showFooter !== false);
    return Math.max(0, CARD_HEIGHT - topPadding - bottomPadding - PAGE_SAFETY_PX);
  }

  private async prepareBlocksForRender(
    blocks: SemanticBlock[],
    activeFile: TFile
  ): Promise<SemanticBlock[]> {
    const prepared = await Promise.all(
      blocks.map(async (block) => {
        if (block.type !== BlockType.Image) return block;
        return this.prepareImageBlock(block, activeFile);
      })
    );
    return prepared.filter((block): block is SemanticBlock => block !== null);
  }

  private async prepareImageBlock(
    block: SemanticBlock,
    activeFile: TFile
  ): Promise<SemanticBlock | null> {
    const resolvedSrc = this.resolveImageSource(block.content, activeFile);
    const dimensions = await this.loadImageDimensions(resolvedSrc);
    if (!dimensions) return null;

    return {
      ...block,
      content: resolvedSrc,
      metadata: {
        ...block.metadata,
        naturalWidth: dimensions.width,
        naturalHeight: dimensions.height,
      },
    };
  }

  private resolveImageSource(src: string, activeFile: TFile): string {
    const raw = src.trim();
    if (/^(https?:|data:|blob:|file:|app:)/i.test(raw)) return raw;

    const fileUrl = absolutePathToFileUrl(raw);
    if (fileUrl) return fileUrl;

    const app = this.app as any;
    const vault = app?.vault;

    // Obsidian's own wiki-link resolution finds attachments in any folder.
    const linkDest = app?.metadataCache?.getFirstLinkpathDest?.(
      decodeURIComponent(raw.replace(/\\/g, '/')),
      activeFile.path
    );
    if (linkDest && vault?.getResourcePath) {
      return vault.getResourcePath(linkDest);
    }

    const baseDir = activeFile.path.includes('/')
      ? activeFile.path.slice(0, activeFile.path.lastIndexOf('/'))
      : '';
    const normalizedRaw = raw.replace(/\\/g, '/').replace(/^\.\/+/, '');
    const candidates = [
      normalizedRaw,
      decodeURIComponent(normalizedRaw),
      baseDir ? `${baseDir}/${normalizedRaw}` : normalizedRaw,
      baseDir ? `${baseDir}/${decodeURIComponent(normalizedRaw)}` : decodeURIComponent(normalizedRaw),
    ];

    for (const candidate of candidates) {
      const file = vault?.getAbstractFileByPath?.(candidate);
      if (file && vault?.getResourcePath) {
        return vault.getResourcePath(file);
      }
    }

    return raw;
  }

  private async loadImageDimensions(src: string): Promise<{ width: number; height: number } | null> {
    const ImageCtor = (window as typeof window & { Image?: typeof Image }).Image;
    if (!ImageCtor) return null;

    return new Promise((resolve) => {
      const img = new ImageCtor();
      const timer = window.setTimeout(() => {
        cleanup();
        resolve(null);
      }, IMAGE_LOAD_TIMEOUT_MS);
      const cleanup = () => {
        window.clearTimeout(timer);
        img.onload = null;
        img.onerror = null;
      };

      img.onload = () => {
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;
        cleanup();
        resolve(width > 0 && height > 0 ? { width, height } : null);
      };
      img.onerror = () => {
        cleanup();
        resolve(null);
      };
      img.src = src;
    });
  }

  private extractDocumentTitle(blocks: SemanticBlock[], activeFile: TFile): string {
    const h1 = blocks.find(
      (block) => block.type === BlockType.Heading && block.metadata?.level === 1
    );
    if (h1?.content.trim()) {
      return stripInlineMarkdown(h1.content.trim()) || 'Smart RED';
    }
    return stripInlineMarkdown(activeFile.name.replace(/\.md$/i, '')) || 'Smart RED';
  }

  // Renders candidate pages into one reused offscreen root and reports their
  // real height; falls back to estimation when DOM measurement yields nothing
  // (e.g. detached or headless environments).
  private createPageMeasurer(): {
    measure: (blocks: SemanticBlock[]) => number;
    dispose: () => void;
  } {
    const active = this.getRenderSettings();
    const template = getTemplate(active.template);
    const fontSize = getActiveTypography(active).fontSize || template.baseFontSize;
    const paragraphGap = getActiveTypography(active).theme.spacing || 24;
    const lineHeightPx = fontSize * template.lineHeightRatio;
    const contentWidth = CARD_WIDTH - 2 * this.effectiveSidePadding(template);
    const cjkCharsPerLine = Math.max(8, Math.floor(contentWidth / (fontSize * (template.typographyMode === 'scaled' ? 1 : 0.86))));

    let root: HTMLElement | null = null;

    const estimate = (blocks: SemanticBlock[]): number =>
      blocks.reduce(
        (sum, block) =>
          sum +
          this.estimateBlockMeasurement(
            block,
            fontSize,
            paragraphGap,
            lineHeightPx,
            contentWidth,
            cjkCharsPerLine
          ).height,
        0
      );

    const measure = (blocks: SemanticBlock[]): number => {
      if (blocks.length === 0) return 0;
      const normalized = normalizeParagraphFragments(blocks);
      if (!root) {
        root = this.createMeasurementRoot(template.backgroundColor);
      }
      const page: PaginationDecision = {
        pageIndex: 0,
        blocks: normalized,
        hasContinuation: false,
      };
      this.renderer.renderExportCard(root, normalized, page, template, this.getRenderContext());
      const card = root.querySelector(`.${template.cardClassName}`) as HTMLElement | null;
      const flow = root.querySelector('.article-flow') as HTMLElement | null;
      if (!card || !flow) return estimate(normalized);

      root.setCssStyles({ height: 'auto' });
      card.setCssStyles({ height: 'auto', minHeight: '0', overflow: 'visible' });
      for (const chrome of Array.from(card.querySelectorAll('.card-chrome')) as HTMLElement[]) {
        chrome.setCssStyles({ display: 'none' });
      }
      flow.setCssStyles({ height: 'auto', overflow: 'visible', flex: 'none' });

      const measured = this.measureElementHeight(flow, false);
      return measured > 0 ? measured : estimate(normalized);
    };

    return {
      measure,
      dispose: () => {
        root?.remove();
        root = null;
      },
    };
  }

  private getParagraphBreakWidth(block: SemanticBlock): number {
    const splitWidthUnits = block.metadata?.splitWidthUnits;
    if (typeof splitWidthUnits === 'number' && splitWidthUnits > 0) {
      return Math.floor(splitWidthUnits);
    }

    const active = this.getRenderSettings();
    const template = getTemplate(active.template);
    const fontSize = getActiveTypography(active).fontSize || template.baseFontSize;
    const contentWidth = CARD_WIDTH - 2 * this.effectiveSidePadding(template);
    // One CJK char is 1em wide (2 width units); no widening fudge so estimated
    // lines track rendered lines and splits can fill the page bottom tightly.
    return Math.max(16, Math.floor(contentWidth / fontSize) * 2);
  }

  private withStableBlockMetadata(block: SemanticBlock, index: number): SemanticBlock {
    const active = this.getRenderSettings();
    const template = getTemplate(active.template);
    const fontSize = getActiveTypography(active).fontSize || template.baseFontSize;
    const contentWidth = CARD_WIDTH - 2 * this.effectiveSidePadding(template);
    const splitCharsPerLine = Math.max(8, Math.floor(contentWidth / fontSize));
    const metadata = {
      ...block.metadata,
      splitWidthUnits: splitCharsPerLine * 2,
      splitCharsPerLine,
    };

    if (block.type !== BlockType.Paragraph) {
      return { ...block, metadata };
    }

    const sourceBlockId = typeof block.metadata?.sourceBlockId === 'string'
      ? block.metadata.sourceBlockId
      : `paragraph-${index}`;
    const fragmentStart = typeof block.metadata?.fragmentStart === 'number'
      ? block.metadata.fragmentStart
      : 0;
    const fragmentEnd = typeof block.metadata?.fragmentEnd === 'number'
      ? block.metadata.fragmentEnd
      : block.content.length;

    return {
      ...block,
      metadata: {
        ...metadata,
        sourceBlockId,
        fragmentStart,
        fragmentEnd,
      },
    };
  }

  private estimateBlockMeasurement(
    block: SemanticBlock,
    fontSize: number,
    paragraphGap: number,
    lineHeightPx: number,
    contentWidth: number,
    charsPerLine: number
  ): { height: number; lines: number } {
      const scaled = getTemplate(this.getRenderSettings().template).typographyMode === 'scaled';
      const lines = this.estimateLines(block.content, charsPerLine);
      let height = Math.ceil(lines * lineHeightPx + paragraphGap);
      let measuredLines = lines;

      switch (block.type) {
        case BlockType.Heading: {
          const level = typeof block.metadata?.level === 'number' ? block.metadata.level : 2;
          const headingScale = scaled
            ? scaledHeadingSizes(fontSize)[Math.min(3, Math.max(0, level - 1))] / fontSize
            : level <= 1 ? 1.78 : level === 2 ? 1.48 : 1.24;
          const headingLineHeight = fontSize * headingScale * (scaled ? 1.28 : level <= 2 ? 1.14 : 1.22);
          const headingChars = Math.max(6, Math.floor(charsPerLine / headingScale));
          measuredLines = this.estimateLines(block.content, headingChars);
          // Include the same heading margins used by the active template.
          height = Math.ceil(measuredLines * headingLineHeight + (scaled ? (level <= 2 ? 72 : 56) : level <= 2 ? 50 : 32));
          break;
        }
        case BlockType.CodeBlock: {
          measuredLines = Math.max(1, block.content.split('\n').length);
          height = Math.ceil(measuredLines * fontSize * 0.84 * 1.55 + 58);
          break;
        }
        case BlockType.Image: {
          measuredLines = 1;
          height = this.measureImageBlockHeight(block, contentWidth);
          break;
        }
        case BlockType.Table: {
          measuredLines = Math.max(2, block.content.split('\n').filter((line) => line.trim()).length);
          height = Math.ceil(measuredLines * (fontSize * 1.42 + 28) + 30);
          break;
        }
        case BlockType.List: {
          const items = block.content.split('\n').filter((line) => line.trim()).length || 1;
          measuredLines = Math.max(items, lines);
          height = Math.ceil(measuredLines * lineHeightPx + items * (scaled ? 16 : 14) + paragraphGap);
          break;
        }
        case BlockType.Blockquote:
          height = Math.ceil(lines * fontSize * (scaled ? 1.6 : 1.42) + (scaled ? 116 : 78));
          break;
        case BlockType.Callout:
          height = Math.ceil((lines + 1) * lineHeightPx + 96);
          break;
        case BlockType.HorizontalRule:
          measuredLines = 1;
          height = 70;
          break;
        case BlockType.Spacer: {
          const gaps = typeof block.metadata?.gaps === 'number' ? Math.max(1, block.metadata.gaps) : 1;
          measuredLines = 1;
          height = Math.ceil(gaps * paragraphGap);
          break;
        }
      }

      return { height, lines: measuredLines };
  }

  private measureImageBlockHeight(block: SemanticBlock, contentWidth: number): number {
    const naturalWidth = typeof block.metadata?.naturalWidth === 'number'
      ? block.metadata.naturalWidth
      : 0;
    const naturalHeight = typeof block.metadata?.naturalHeight === 'number'
      ? block.metadata.naturalHeight
      : 0;
    const imageHeight = naturalWidth > 0 && naturalHeight > 0
      ? Math.min(IMAGE_MAX_HEIGHT, Math.round((contentWidth / naturalWidth) * naturalHeight))
      : IMAGE_MAX_HEIGHT;
    const captionReserve = block.metadata?.alt ? 38 : 0;
    return imageHeight + 54 + captionReserve;
  }

  private createMeasurementRoot(templateBackgroundColor: string): HTMLElement {
    const root = document.createElement('div');
    root.className = 'smart-red-offscreen-root smart-red-measurement-root';
    root.setCssStyles({
      width: `${CARD_WIDTH}px`,
      height: 'auto',
      backgroundColor: getActiveTypography(this.getRenderSettings()).theme.backgroundColor || templateBackgroundColor,
    });
    document.body.appendChild(root);
    return root;
  }

  private measureElementHeight(el: HTMLElement, includeTrailingMargin = true): number {
    const rectHeight = el.getBoundingClientRect().height;
    const scrollHeight = el.scrollHeight;
    const children = Array.from(el.children) as HTMLElement[];
    const childHeight = children.reduce((sum, childEl, index) => {
      const styles = getComputedStyle(childEl);
      const marginTop = parseFloat(styles.marginTop || '0') || 0;
      const marginBottom = parseFloat(styles.marginBottom || '0') || 0;
      const previous = index > 0 ? children[index - 1] : null;
      const previousMarginBottom = previous
        ? parseFloat(getComputedStyle(previous).marginBottom || '0') || 0
        : 0;
      const collapsedGap = index === 0
        ? marginTop
        : this.collapseVerticalMargins(previousMarginBottom, marginTop);
      const tailMargin = includeTrailingMargin && index === children.length - 1
        ? marginBottom
        : 0;
      return sum + childEl.getBoundingClientRect().height + collapsedGap + tailMargin;
    }, 0);
    if (children.length > 0 && childHeight > 0) {
      return childHeight;
    }
    return Math.max(rectHeight, scrollHeight, childHeight);
  }

  private collapseVerticalMargins(previousBottom: number, currentTop: number): number {
    if (previousBottom >= 0 && currentTop >= 0) {
      return Math.max(previousBottom, currentTop);
    }
    if (previousBottom <= 0 && currentTop <= 0) {
      return Math.min(previousBottom, currentTop);
    }
    return previousBottom + currentTop;
  }

  private estimateLines(content: string, charsPerLine: number): number {
    const lines = content.split('\n');
    return Math.max(
      1,
      lines.reduce((sum, line) => {
        const length = Math.max(1, line.trim().length);
        return sum + Math.max(1, Math.ceil(length / charsPerLine));
      }, 0)
    );
  }

  private renderCurrentPage(): void {
    if (!this.previewContainer) return;

    if (this.emptyStateEl && this.emptyStateEl.parentNode === this.previewContainer) {
      this.previewContainer.removeChild(this.emptyStateEl);
    }

    this.previewContainer.empty();
    this.currentPageEl = null;

    const active = this.getRenderSettings();
    if (active.outputMode === 'wechat' && this.lastWeChatResult) {
      const template = getTemplate(active.template);
      const tokens = resolveTemplateSemanticTokens(template, {
        ...(getPalette(active.paletteId)?.theme ?? {}),
        ...active.theme,
      });
      const isDarkPaper = templateTone(tokens.paper) === 'dark';
      const shellCls = [
        'smart-red-wechat-shell',
        isDarkPaper ? 'is-dark-paper' : active.wechat.darkPreview ? 'is-dark-sim' : 'is-light-paper',
      ].join(' ');
      const shell = this.previewContainer.createEl('div', { cls: shellCls });
      if (isDarkPaper) {
        shell.style.backgroundColor = tokens.paper;
      }
      shell.appendChild(sanitizeHTMLToDom(this.lastWeChatResult.previewHtml));
      if (this.lastWeChatResult.audit.localImages.length > 0) {
        const names = this.lastWeChatResult.audit.localImages.map((image) => image.fileName).join('、');
        this.wechatNotice = this.previewContainer.createEl('div', {
          cls: 'smart-red-wechat-notice',
          attr: { title: names },
        });
        this.wechatNotice.createEl('span', { cls: 'smart-red-wechat-notice-icon', text: 'ⓘ' });
        this.wechatNotice.createEl('span', {
          cls: 'smart-red-wechat-notice-text',
          text: `含 ${this.lastWeChatResult.audit.localImages.length} 张本地图片，复制后请在公众号后台补传：${names}`,
        });
      }
      this.updateFilmstrip();
      this.updateNavIndicator();
      return;
    }

    const page = this.currentPage();
    if (!page) {
      this.emptyStateEl = this.previewContainer.createEl('div', {
        cls: 'smart-red-empty',
        text: '没有可预览的内容',
      });
      this.updateNavIndicator();
      return;
    }

    const template = getTemplate(active.template);
    const wrapper = this.previewContainer.createEl('div', {
      cls: 'smart-red-card-wrapper',
    });
    this.currentPageEl = wrapper;

    if (page.kind === 'cover') {
      this.renderer.renderCoverCard(wrapper, template, this.getCoverContext());
    } else {
      const pageBlocks = normalizeParagraphFragments(page.decision.blocks);
      this.renderer.renderCard(wrapper, pageBlocks, page.decision, template, this.getRenderContext());
    }
    this.updatePreviewScale();
    this.updateNavIndicator();
    this.updateFilmstrip();
  }

  private updateFilmstrip(): void {
    if (!this.filmstripEl) return;
    this.filmstripEl.empty();
    const active = this.getRenderSettings();
    const pages = this.getPages();
    this.filmstripEl.hidden = active.outputMode !== 'xhs' || pages.length === 0;
    if (this.filmstripEl.hidden) return;

    const bar = this.filmstripEl.createEl('div', { cls: 'smart-red-filmstrip-bar' });
    const meta = bar.createEl('div', { cls: 'smart-red-filmstrip-meta' });
    meta.createEl('span', {
      cls: 'smart-red-filmstrip-count',
      text: `第 ${this.currentPageIndex + 1} / ${pages.length} 页`,
    });
    const overflow = pages.findIndex((page) => page.kind === 'content' && page.decision.isOverflow);
    if (overflow >= 0) {
      const chip = meta.createEl('button', {
        cls: 'smart-red-filmstrip-overflow',
        text: `第 ${overflow + 1} 页溢出`,
        attr: { type: 'button', title: '点击跳转到溢出页' },
      });
      chip.onclick = () => { this.currentPageIndex = overflow; this.renderCurrentPage(); };
    }
    if (pages.length > 18) {
      meta.createEl('span', {
        cls: 'smart-red-page-limit-warn',
        text: `超出 18 图上限`,
      });
    }

    const toggle = bar.createEl('button', {
      cls: 'smart-red-filmstrip-toggle',
      attr: { type: 'button' },
      text: this.filmstripExpanded ? '收起缩略图 ▾' : '全页缩略图 ▴',
    });
    toggle.onclick = () => { this.filmstripExpanded = !this.filmstripExpanded; this.updateFilmstrip(); };

    if (!this.filmstripExpanded) return;

    const template = getTemplate(active.template);
    const tokens = resolveTemplateSemanticTokens(template, {
      ...(getPalette(active.paletteId)?.theme ?? {}),
      ...active.theme,
    });
    const track = this.filmstripEl.createEl('div', { cls: 'smart-red-filmstrip-track' });
    track.style.setProperty('--thumb-paper', tokens.paper);
    track.style.setProperty('--thumb-ink', tokens.body);
    track.style.setProperty('--thumb-muted', tokens.muted);
    track.style.setProperty('--thumb-accent', tokens.accent);
    track.style.setProperty('--thumb-rule', tokens.rule);

    pages.forEach((page, index) => {
      const card = track.createEl('button', {
        cls: `smart-red-thumb-card${index === this.currentPageIndex ? ' is-active' : ''}${page.kind === 'cover' ? ' is-cover-thumb' : ''}`,
        attr: { type: 'button', 'data-page-index': String(index) },
      });
      if (page.kind === 'content' && page.decision.isOverflow) card.addClass('is-overflow');
      const head = card.createEl('div', { cls: 'smart-red-thumb-head' });
      head.createEl('span', {
        cls: 'smart-red-thumb-label',
        text: page.kind === 'cover' ? '封面' : String(page.decision.pageIndex + 1).padStart(2, '0'),
      });
      const snippet = page.kind === 'cover'
        ? this.coverRawTitle
        : page.decision.blocks.map((block) => block.content).join(' ');
      card.createEl('span', {
        cls: 'smart-red-thumb-snippet',
        text: stripInlineMarkdown(snippet).slice(0, 48),
      });
      card.onclick = () => { this.currentPageIndex = index; this.renderCurrentPage(); };
    });
  }

  private observePreviewResize(): void {
    if (!this.previewContainer) return;
    const ResizeObserverCtor = (window as typeof window & {
      ResizeObserver?: typeof ResizeObserver;
    }).ResizeObserver;
    if (!ResizeObserverCtor) return;

    this.resizeObserver = new ResizeObserverCtor(() => this.updatePreviewScale());
    this.resizeObserver.observe(this.previewContainer);
  }

  private updatePreviewScale(): void {
    if (!this.previewContainer || !this.currentPageEl) return;

    const rect = this.previewContainer.getBoundingClientRect();
    const width = this.previewContainer.clientWidth || rect.width;
    const height = this.previewContainer.clientHeight || rect.height;
    if (!width || !height) return;

    const availableWidth = Math.max(240, width - 36);
    const availableHeight = Math.max(320, height - 36);
    const scale = Math.min(
      1,
      Math.max(0.18, Math.min(availableWidth / CARD_WIDTH, availableHeight / CARD_HEIGHT))
    );
    this.currentPageEl.style.setProperty('--smart-red-scale', scale.toFixed(4));
  }

  private createExportCard(
    exportRoot: HTMLElement,
    page: PageModel,
    template: Template
  ): HTMLElement {
    // Capture this card, not the opacity: 0 root that hides it from the workspace.
    const wrapper = document.createElement('div');
    wrapper.className = 'smart-red-export-card';
    exportRoot.appendChild(wrapper);
    if (page.kind === 'cover') {
      this.renderer.renderExportCoverCard(wrapper, template, this.getCoverContext());
    } else {
      const pageBlocks = normalizeParagraphFragments(page.decision.blocks);
      this.renderer.renderExportCard(wrapper, pageBlocks, page.decision, template, this.getRenderContext());
    }
    return wrapper;
  }

  private createExportRoot(className: string, templateBackgroundColor: string): HTMLElement {
    const exportRoot = document.createElement('div');
    exportRoot.className = `smart-red-offscreen-root ${className}`;
    exportRoot.setCssStyles({
      width: `${CARD_WIDTH}px`,
      minHeight: `${CARD_HEIGHT}px`,
      backgroundColor: getActiveTypography(this.getRenderSettings()).theme.backgroundColor || templateBackgroundColor,
    });
    document.body.appendChild(exportRoot);
    return exportRoot;
  }

  private async withButtonState(
    button: HTMLButtonElement | null,
    loadingText: string,
    task: () => Promise<void>
  ): Promise<void> {
    const originalText = button?.textContent ?? '';
    if (button) {
      button.disabled = true;
      button.textContent = loadingText;
      button.addClass('is-loading');
    }
    try {
      await task();
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = originalText;
        button.removeClass('is-loading');
      }
    }
  }

  private currentPageFileName(page: PageModel): string {
    return page.kind === 'cover'
      ? coverFileName(this.documentTitle)
      : pageFileName(page.decision.pageIndex, this.documentTitle);
  }

  private async copyCurrentPage(): Promise<void> {
    await this.withButtonState(this.copyBtn, 'Copying', async () => {
      const page = this.currentPage();
      if (!page) {
        new Notice('没有可复制的页面');
        return;
      }

      const template = getTemplate(this.getRenderSettings().template);
      const exportRoot = this.createExportRoot('smart-red-export-root', template.backgroundColor);

      try {
        const card = this.createExportCard(exportRoot, page, template);
        const blob = await this.exporter.renderToBlob(card, this.currentPageIndex);
        await copyPngBlobToClipboard(blob);
        new Notice('已复制当前页图片');
      } catch (err) {
        console.error('Smart RED: copy failed', err);
        new Notice('复制失败，可改用 PNG 导出。');
      } finally {
        exportRoot.remove();
      }
    });
  }

  private async copyWeChatHtml(): Promise<void> {
    if (!this.lastWeChatResult) {
      new Notice('没有可复制的公众号内容');
      return;
    }
    try {
      await copyRichHtmlToClipboard(this.lastWeChatResult.html, this.lastWeChatResult.plainText);
      const localImages = this.lastWeChatResult.audit.localImages;
      if (localImages.length > 0) {
        new Notice(`已复制公众号富文本（含 ${localImages.length} 张本地图片待补传：${localImages.map((image) => image.fileName).join(', ')}）`);
      } else {
        new Notice('已复制公众号富文本，可直接粘贴到公众号编辑器');
      }
    } catch (error) {
      console.error('Smart RED: WeChat copy failed', error);
      new Notice('复制公众号富文本失败');
    }
  }

  private async exportCurrentPage(): Promise<void> {
    await this.withButtonState(this.pngBtn, 'Exporting', async () => {
      const page = this.currentPage();
      if (!page) {
        new Notice('没有可导出的页面');
        return;
      }

      const template = getTemplate(this.getRenderSettings().template);
      const exportRoot = this.createExportRoot('smart-red-export-root', template.backgroundColor);

      try {
        const card = this.createExportCard(exportRoot, page, template);
        const blob = await this.exporter.renderToBlob(card, this.currentPageIndex);
        this.downloadBlob(blob, this.currentPageFileName(page));
        new Notice('PNG 已导出');
      } catch (err) {
        console.error('Smart RED: export failed', err);
        new Notice('导出失败');
      } finally {
        exportRoot.remove();
      }
    });
  }

  private async exportAllPages(): Promise<void> {
    await this.withButtonState(this.zipBtn, 'Exporting', async () => {
      const pages = this.getPages();
      if (pages.length === 0) {
        new Notice('没有可导出的页面');
        return;
      }

      const template = getTemplate(this.getRenderSettings().template);
      const exportRoot = this.createExportRoot('smart-red-export-batch', template.backgroundColor);
      const hasCover = pages[0]?.kind === 'cover';

      try {
        const containers = pages.map((page) => this.createExportCard(exportRoot, page, template));

        const blob = await this.exporter.exportAllPages(containers, this.documentTitle, hasCover);
        this.downloadBlob(blob, `${sanitizeFileName(this.documentTitle)}.zip`);
        new Notice('ZIP 已导出');
      } catch (err) {
        console.error('Smart RED: export failed', err);
        new Notice('导出失败');
      } finally {
        exportRoot.remove();
      }
    });
  }

  private downloadBlob(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  private updateNavIndicator(): void {
    if (this.navIndicator) {
      const total = this.getPages().length;
      const current = total > 0 ? this.currentPageIndex + 1 : 0;
      this.navIndicator.textContent = `${current}/${total}`;
      this.navIndicator.setAttribute(
        'title',
        this.currentPage()?.kind === 'cover' ? 'Cover page' : ''
      );
    }
  }

  private showEmptyState(message: string): void {
    this.decisions = [];
    this.lastWeChatResult = null;
    this.effectiveSettings = null;
    this.currentPageIndex = 0;
    this.currentPageEl = null;
    if (this.previewContainer) {
      this.previewContainer.empty();
      this.emptyStateEl = this.previewContainer.createEl('div', {
        cls: 'smart-red-empty',
        text: message,
      });
    }
    this.updateNavIndicator();
    this.updateFilmstrip();
  }
}
