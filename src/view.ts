import { ItemView, WorkspaceLeaf, TFile, type TAbstractFile, debounce, Notice, sanitizeHTMLToDom } from 'obsidian';

function getMarkdownViewFile(view: unknown): TFile | null {
  if (!view || typeof view !== 'object' || !('file' in view)) return null;
  const candidate = (view as { file?: unknown }).file;
  return candidate instanceof TFile ? candidate : null;
}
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
import {
  ExportPipeline,
  ExportPageError,
  coverFileName,
  pageFileName,
  sanitizeFileName,
  type ExportErrorReason,
  type ExportProgressEvent,
} from './export-pipeline';
import { copyPngBlobToClipboard, copyRichHtmlToClipboard } from './clipboard';
import { getTemplate, templates } from './templates/gallery';
import { stripInlineMarkdown } from './templates/utils';
import { buildRenderSegments } from './section-splitter';
import type { SmartRedSettings } from './settings';
import {
  DEFAULT_PALETTE,
  THEME_PRESETS,
  applyThemePreset,
  getPalette,
  templateTone,
  resolveTemplateSemanticTokens,
} from './palettes';
import { PaletteModal } from './palette-modal';
import { TemplateModal } from './template-modal';
import type {
  CoverLayout,
  CoverRenderContext,
  Template,
  TemplateRenderContext,
} from './templates/types';
import { BlockType, type FrontmatterMeta, type SemanticBlock } from './types';
import {
  applyBrandPreset,
  captureBrandPreset,
  deleteBrandPreset,
  findPresetByName,
  formatPresetRecipe,
  getPresetAccentColor,
  upsertBrandPreset,
  type BrandPreset,
} from './presets';
import { compileWeChatArticle, type WeChatCompileResult } from './wechat-compiler';
import { WeChatInspectorModal } from './wechat-inspector-modal';

import {
  READING_RHYTHMS,
  applyReadingRhythm,
  detectReadingRhythm,
  getActiveTypography,
  scaledHeadingSizes,
  usesOwnPalette,
  type ReadingRhythmId,
} from './typography';

export const VIEW_TYPE_SMART_RED = 'smart-red-preview';

const MIN_FONT_SIZE = 24;
const MAX_FONT_SIZE = 42;
const MIN_CHROME_FONT_SIZE = 14;
const MAX_CHROME_FONT_SIZE = 32;
const MIN_SIDE_PADDING = 40;
const MAX_SIDE_PADDING = 140;
const MIN_WECHAT_FONT_SIZE = 14;
const MAX_WECHAT_FONT_SIZE = 18;
const PAGE_SAFETY_PX = 0;
const IMAGE_MAX_HEIGHT = 960;
const IMAGE_ERROR_PLACEHOLDER_HEIGHT = 240;
const IMAGE_LOAD_TIMEOUT_MS = 1600;

export type ImageLoadErrorReason = 'timeout' | 'load_error' | 'invalid_dimensions';
export type ImageDimensionsResult =
  | { ok: true; width: number; height: number }
  | { ok: false; reason: ImageLoadErrorReason };

type ExportActionKind = 'copy' | 'png' | 'zip';
const FLAGSHIP_TEMPLATE_IDS = ['swiss-gallery', 'chromatic-poster', 'ink-editorial'] as const;
const COVER_LAYOUT_OPTIONS: Array<{ id: CoverLayout; label: string }> = [
  { id: 'classic', label: '经典居中' },
  { id: 'poster', label: '满幅海报' },
  { id: 'split', label: '上下分割' },
];
const WECHAT_DIVIDER_OPTIONS: Array<{ id: 'ignore' | 'hairline'; label: string }> = [
  { id: 'ignore', label: '忽略分页符' },
  { id: 'hairline', label: '转为细分割线' },
];

function templateAccentHex(template: Template): string {
  const match = template.styles.match(/--accent\s*:\s*(#[0-9a-fA-F]{6})/);
  return match ? match[1] : template.backgroundColor;
}

export function absolutePathToFileUrl(raw: string): string | null {
  const winAbs = /^[a-zA-Z]:[\\/]/.test(raw);
  const uncAbs = raw.startsWith('\\\\');
  const posixAbs = raw.startsWith('/');
  if (!winAbs && !uncAbs && !posixAbs) return null;
  const slashed = raw.replace(/\\/g, '/');
  const encoded = encodeURI(slashed).replace(/#/g, '%23').replace(/\?/g, '%3F');
  return winAbs ? `file:///${encoded}` : `file://${encoded}`;
}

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

// Remove the cover H1 before measurement so pagination does not budget it twice.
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
  private stageEl: HTMLElement | null = null;
  private navIndicator: HTMLElement | null = null;
  private exportSplitEl: HTMLElement | null = null;
  private exportCaretBtn: HTMLButtonElement | null = null;
  private exportMenuEl: HTMLElement | null = null;
  private lockBtn: HTMLElement | null = null;
  private copyBtn: HTMLButtonElement | null = null;
  private pngBtn: HTMLButtonElement | null = null;
  private zipBtn: HTMLButtonElement | null = null;
  private wechatCopyBtn: HTMLButtonElement | null = null;
  private templateBtn: HTMLButtonElement | null = null;
  private templateDot: HTMLElement | null = null;
  private templateLabel: HTMLElement | null = null;
  private presetBtn: HTMLButtonElement | null = null;
  private presetDot: HTMLElement | null = null;
  private presetLabel: HTMLElement | null = null;
  private presetPopoverEl: HTMLElement | null = null;
  private presetListEl: HTMLElement | null = null;
  private presetInputEl: HTMLInputElement | null = null;
  private stylePopoverEl: HTMLElement | null = null;
  private flagshipGridEl: HTMLElement | null = null;
  private paletteToneHintEl: HTMLElement | null = null;
  private paletteGridEl: HTMLElement | null = null;
  private xhsOnlyEls: HTMLElement[] = [];
  private wechatOnlyEls: HTMLElement[] = [];
  private coverEnabledSwitch: HTMLButtonElement | null = null;
  private coverLayoutSegEl: HTMLElement | null = null;
  private rhythmSegEl: HTMLElement | null = null;
  private fontSizeLabel: HTMLElement | null = null;
  private fontSizeSlider: HTMLInputElement | null = null;
  private chromeSizeLabel: HTMLElement | null = null;
  private sidePaddingLabel: HTMLElement | null = null;
  private sidePaddingSlider: HTMLInputElement | null = null;
  private showHeaderSwitch: HTMLButtonElement | null = null;
  private showFooterSwitch: HTMLButtonElement | null = null;
  private fontFamilySelect: HTMLSelectElement | null = null;
  private wechatFsLabel: HTMLElement | null = null;
  private wechatFsSlider: HTMLInputElement | null = null;
  private wechatDividerSegEl: HTMLElement | null = null;
  private wechatRefsSwitch: HTMLButtonElement | null = null;
  private emptyStateEl: HTMLElement | null = null;
  private currentPageEl: HTMLElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private documentTitle = 'Smart RED';
  private documentMeta: FrontmatterMeta = {};
  private resolvedCoverImage = '';
  private renderSeq = 0;
  private lastRenderKey: string | null = null;
  private resolvedAvatar = '';
  private coverRawTitle = '';
  private lastWeChatResult: WeChatCompileResult | null = null;
  private frontmatterMatchedPreset: BrandPreset | null = null;
  private openPopover: 'preset' | 'style' | 'export' | null = null;
  private documentMouseDownHandler: ((event: MouseEvent) => void) | null = null;
  private documentKeyDownHandler: ((event: KeyboardEvent) => void) | null = null;
  private filmstripExpanded = false;
  private filmstripDockEl: HTMLElement | null = null;
  private modeSwitch: HTMLElement | null = null;
  private wechatBarEl: HTMLElement | null = null;
  private wechatDarkBtn: HTMLButtonElement | null = null;
  private wechatDividerBtn: HTMLButtonElement | null = null;
  private prevBtn: HTMLButtonElement | null = null;
  private nextBtn: HTMLButtonElement | null = null;
  private wechatNotice: HTMLElement | null = null;
  private exportStatusEl: HTMLElement | null = null;
  private exportStatus: {
    kind: 'progress' | 'error';
    action: ExportActionKind;
    message: string;
  } | null = null;
  private lastExportRetry: (() => Promise<void>) | null = null;
  private exportInFlight = false;
  private lastAvatarError: { raw: string; reason: ImageLoadErrorReason } | null = null;
  private lastCoverImageError: { raw: string; reason: ImageLoadErrorReason } | null = null;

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
    if (!container?.instanceOf(HTMLElement)) return;
    container.empty();
    container.addClass('smart-red-view');
    this.rootContainer = container;

    this.xhsOnlyEls = [];
    this.wechatOnlyEls = [];
    this.openPopover = null;

    const toolbar = container.createDiv({ cls: 'smart-red-toolbar' });
    const primaryRow = toolbar.createDiv({
      cls: 'smart-red-toolbar-row smart-red-toolbar-row-primary',
    });

    this.modeSwitch = primaryRow.createDiv({
      cls: 'smart-red-mode-switch',
      attr: { role: 'group', 'aria-label': '输出模式' },
    });
    for (const mode of [{ id: 'xhs', label: '小红书' }, { id: 'wechat', label: '公众号' }] as const) {
      const button = this.modeSwitch.createEl('button', {
        text: mode.label,
        attr: { type: 'button', 'data-mode': mode.id },
      });
      button.addEventListener('click', () => { void this.changeOutputMode(mode.id); });
    }

    const centerGroup = primaryRow.createDiv({
      cls: 'smart-red-toolbar-group smart-red-center-group',
    });
    this.presetBtn = centerGroup.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-preset-btn',
      attr: { type: 'button', title: '品牌预设', 'aria-label': '品牌预设' },
    });
    this.presetDot = this.presetBtn.createSpan({ cls: 'smart-red-preset-dot' });
    this.presetLabel = this.presetBtn.createSpan({
      cls: 'smart-red-preset-label',
      text: '自定义组合',
    });
    this.presetBtn.createSpan({
      cls: 'smart-red-template-caret',
      text: '▾',
      attr: { 'aria-hidden': 'true' },
    });
    this.presetBtn.addEventListener('click', () => this.togglePopover('preset'));

    this.templateBtn = centerGroup.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-template-btn',
      attr: { type: 'button', title: '选择模板与样式', 'aria-label': '选择模板' },
    });
    this.templateDot = this.templateBtn.createSpan({ cls: 'smart-red-template-dot' });
    this.templateLabel = this.templateBtn.createSpan({ cls: 'smart-red-template-label' });
    this.templateBtn.createSpan({
      cls: 'smart-red-template-caret',
      text: '▾',
      attr: { 'aria-hidden': 'true' },
    });
    this.templateBtn.addEventListener('click', () => this.togglePopover('style'));

    const rightGroup = primaryRow.createDiv({
      cls: 'smart-red-toolbar-group smart-red-right-group',
    });
    this.lockBtn = rightGroup.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-lock-btn',
      text: '锁定',
      attr: { type: 'button', title: '锁定预览，编辑时不再刷新' },
    });
    this.lockBtn.addEventListener('click', () => this.toggleLock());

    this.exportSplitEl = rightGroup.createDiv({ cls: 'smart-red-export-split' });
    this.copyBtn = this.exportSplitEl.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-export-btn smart-red-primary-btn smart-red-split-main',
      text: '复制',
      attr: { type: 'button', title: '复制当前页为图片' },
    });
    this.copyBtn.addEventListener('click', () => {
      this.closePopovers();
      void this.copyCurrentPage();
    });
    this.exportCaretBtn = this.exportSplitEl.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-primary-btn smart-red-split-caret',
      text: '▾',
      attr: { type: 'button', title: '更多导出选项', 'aria-label': '更多导出选项' },
    });
    this.exportCaretBtn.addEventListener('click', () => this.togglePopover('export'));

    this.wechatCopyBtn = rightGroup.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-primary-btn smart-red-wechat-copy-btn',
      text: '复制富文本',
      attr: { type: 'button', title: '复制内联富文本，直接粘贴到公众号后台' },
    });
    this.wechatCopyBtn.addEventListener('click', () => { void this.copyWeChatHtml(); });

    this.exportMenuEl = container.createDiv({
      cls: 'smart-red-popover smart-red-export-menu',
      attr: { hidden: '', role: 'menu', 'aria-label': '导出选项' },
    });
    this.pngBtn = this.exportMenuEl.createEl('button', {
      cls: 'smart-red-menu-item smart-red-export-btn',
      attr: { type: 'button', role: 'menuitem', title: '导出当前页为 PNG' },
    });
    this.pngBtn.createSpan({ cls: 'smart-red-menu-item-title', text: 'PNG' });
    this.pngBtn.createSpan({ cls: 'smart-red-menu-item-sub', text: '导出当前页' });
    this.pngBtn.addEventListener('click', () => {
      this.closePopovers();
      void this.exportCurrentPage();
    });

    this.zipBtn = this.exportMenuEl.createEl('button', {
      cls: 'smart-red-menu-item smart-red-export-btn',
      attr: { type: 'button', role: 'menuitem', title: '导出全部页面为 ZIP' },
    });
    this.zipBtn.createSpan({ cls: 'smart-red-menu-item-title', text: 'ZIP' });
    this.zipBtn.createSpan({ cls: 'smart-red-menu-item-sub', text: '导出全部页' });
    this.zipBtn.addEventListener('click', () => {
      this.closePopovers();
      void this.exportAllPages();
    });

    this.buildPresetPopover(container);

    this.buildStylePopover(container);

    this.stageEl = container.createDiv({ cls: 'smart-red-stage' });
    this.wechatBarEl = this.stageEl.createDiv({ cls: 'smart-red-wechat-bar' });
    this.wechatDarkBtn = this.wechatBarEl.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-wechat-dark-btn',
      text: '暗色模拟',
      attr: { type: 'button', title: '预览微信深色模式下的显示效果' },
    });
    this.wechatDarkBtn.addEventListener('click', () => { void this.toggleWechatSetting('darkPreview'); });

    this.wechatDividerBtn = this.wechatBarEl.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-wechat-divider-btn',
      text: '分页符 · 忽略',
      attr: { type: 'button', title: '切换 --- 分页符的处理方式' },
    });
    this.wechatDividerBtn.addEventListener('click', () => { void this.toggleWechatDivider(); });

    const inspectBtn = this.wechatBarEl.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-wechat-inspect-btn',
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

    this.exportStatusEl = this.stageEl.createDiv({
      cls: 'smart-red-export-status',
      attr: { hidden: '', role: 'status', 'aria-live': 'polite' },
    });

    this.previewContainer = this.stageEl.createDiv({
      cls: 'smart-red-preview-container',
    });

    this.prevBtn = this.stageEl.createEl('button', {
      cls: 'smart-red-canvas-arrow is-prev',
      text: '‹',
      attr: { type: 'button', title: '上一页', 'aria-label': '上一页' },
    });
    this.prevBtn.addEventListener('click', () => this.prevPage());

    this.nextBtn = this.stageEl.createEl('button', {
      cls: 'smart-red-canvas-arrow is-next',
      text: '›',
      attr: { type: 'button', title: '下一页', 'aria-label': '下一页' },
    });
    this.nextBtn.addEventListener('click', () => this.nextPage());

    this.filmstripDockEl = this.stageEl.createDiv({ cls: 'smart-red-filmstrip-dock' });
    this.observePreviewResize();

    this.emptyStateEl = this.previewContainer.createDiv({
      cls: 'smart-red-empty',
      text: '打开一篇 Markdown 笔记开始预览；单独一行 --- 可手动分页。',
    });

    this.updatePresetButton();
    this.updateTemplateButton();
    this.updateStylePopover();
    this.updateTypographyControls();
    this.updateModeControls();
    this.updatePopoverVisibility();
    this.updateCanvasArrows();

    this.documentMouseDownHandler = (event: MouseEvent) => {
      if (!this.openPopover) return;
      const target = event.target as Node | null;
      if (!target) return;
      if (
        this.presetPopoverEl?.contains(target) ||
        this.presetBtn?.contains(target) ||
        this.stylePopoverEl?.contains(target) ||
        this.templateBtn?.contains(target) ||
        this.exportMenuEl?.contains(target) ||
        this.exportCaretBtn?.contains(target)
      ) {
        return;
      }
      this.closePopovers();
    };
    this.documentKeyDownHandler = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && this.openPopover) {
        this.closePopovers();
      }
    };
    document.addEventListener('mousedown', this.documentMouseDownHandler);
    document.addEventListener('keydown', this.documentKeyDownHandler);

    const vaultModifyRef = (file: TAbstractFile) => {
      if (this.isLocked) return;
      let activeFile = this.app.workspace.getActiveFile();
      if (!activeFile || !(activeFile instanceof TFile) || activeFile.extension !== 'md') {
        const markdownLeaves = this.app.workspace.getLeavesOfType('markdown');
        if (markdownLeaves.length > 0) {
          const leafFile = getMarkdownViewFile(markdownLeaves[0].view);
          if (leafFile) {
            activeFile = leafFile;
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

    this.registerEvent(this.app.workspace.on('file-open', (file: TFile | null) => {
      if (this.isLocked) return;
      if (file && file.extension === 'md') {
        if (!this.exportInFlight) this.clearExportStatus();
        this.refreshPreview();
      }
    }));

    this.updateCurrentFile();
    this.updateModeControls();
  }

  async onClose(): Promise<void> {
    if (this.documentMouseDownHandler) {
      document.removeEventListener('mousedown', this.documentMouseDownHandler);
      this.documentMouseDownHandler = null;
    }
    if (this.documentKeyDownHandler) {
      document.removeEventListener('keydown', this.documentKeyDownHandler);
      this.documentKeyDownHandler = null;
    }
    this.openPopover = null;
    if (this.pendingRaf !== null) {
      window.cancelAnimationFrame(this.pendingRaf);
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
    this.frontmatterMatchedPreset = null;
    this.exporter = new ExportPipeline({ pixelRatio: this.pluginSettings.exportPixelRatio });
    this.updatePresetButton();
    this.updateTemplateButton();
    this.updateStylePopover();
    this.updateTypographyControls();
    this.updateModeControls();
    this.renderPresetList();
    this.lastRenderKey = null;
    if (!this.exportInFlight) this.clearExportStatus();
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

  private clampSidePadding(sidePadding: number): number {
    if (!Number.isFinite(sidePadding)) return 76;
    return Math.min(MAX_SIDE_PADDING, Math.max(MIN_SIDE_PADDING, Math.round(sidePadding)));
  }

  private clampWechatFontSize(fontSize: number): number {
    if (!Number.isFinite(fontSize)) return 15;
    return Math.min(MAX_WECHAT_FONT_SIZE, Math.max(MIN_WECHAT_FONT_SIZE, Math.round(fontSize)));
  }

  private getResolvedTokens(active: SmartRedSettings = this.getRenderSettings()) {
    const template = getTemplate(active.template);
    return resolveTemplateSemanticTokens(template, {
      ...(getPalette(active.paletteId)?.theme ?? {}),
      ...active.theme,
    });
  }

  private getActivePreset(): BrandPreset | null {
    if (this.frontmatterMatchedPreset) return this.frontmatterMatchedPreset;
    const id = this.pluginSettings.activePresetId;
    if (!id) return null;
    return this.pluginSettings.brandPresets.find((item) => item.id === id) ?? null;
  }

  private buildPresetPopover(container: HTMLElement): void {
    this.presetPopoverEl = container.createDiv({
      cls: 'smart-red-popover smart-red-preset-popover',
      attr: { hidden: '', role: 'dialog', 'aria-label': '品牌预设' },
    });
    const head = this.presetPopoverEl.createDiv({ cls: 'smart-red-popover-head' });
    head.createSpan({ cls: 'smart-red-popover-title', text: '品牌预设' });
    head.createSpan({ cls: 'smart-red-popover-hint', text: '自动存本地' });

    this.presetListEl = this.presetPopoverEl.createDiv({ cls: 'smart-red-preset-list' });
    this.renderPresetList();

    this.presetPopoverEl.createDiv({ cls: 'smart-red-popover-divider' });

    const saveBlock = this.presetPopoverEl.createDiv({ cls: 'smart-red-preset-save-block' });
    saveBlock.createDiv({ cls: 'smart-red-popover-section-label', text: '保存当前组合' });
    const saveRow = saveBlock.createDiv({ cls: 'smart-red-preset-save-row' });
    this.presetInputEl = saveRow.createEl('input', {
      cls: 'smart-red-preset-input',
      attr: {
        type: 'text',
        placeholder: '输入预设名，如：HR 周刊',
        'aria-label': '预设名称',
      },
    });
    this.presetInputEl.addEventListener('keydown', (event: KeyboardEvent) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        void this.saveCurrentPreset();
      }
    });
    const saveBtn = saveRow.createEl('button', {
      cls: 'smart-red-preset-save-btn',
      text: '保存',
      attr: { type: 'button' },
    });
    saveBtn.addEventListener('click', () => {
      void this.saveCurrentPreset();
    });
  }

  private renderPresetList(): void {
    if (!this.presetListEl) return;
    this.presetListEl.empty();
    const activePreset = this.getActivePreset();
    const activeId = activePreset?.id;

    for (const preset of this.pluginSettings.brandPresets) {
      const card = this.presetListEl.createDiv({
        cls: `smart-red-preset-card${preset.id === activeId ? ' is-active' : ''}`,
        attr: {
          'data-preset-id': preset.id,
          role: 'button',
          tabindex: '0',
        },
      });
      const dot = card.createSpan({ cls: 'smart-red-preset-card-dot' });
      dot.style.backgroundColor = getPresetAccentColor(preset);

      const body = card.createDiv({ cls: 'smart-red-preset-card-body' });
      body.createDiv({ cls: 'smart-red-preset-card-name', text: preset.name });
      body.createDiv({ cls: 'smart-red-preset-card-recipe', text: formatPresetRecipe(preset) });

      const delBtn = card.createEl('button', {
        cls: 'smart-red-preset-card-del',
        text: '×',
        attr: {
          type: 'button',
          title: `删除预设 ${preset.name}`,
          'aria-label': `删除 ${preset.name}`,
        },
      });
      delBtn.addEventListener('click', (event: MouseEvent) => {
        event.stopPropagation();
        this.pluginSettings = {
          ...this.pluginSettings,
          brandPresets: deleteBrandPreset(this.pluginSettings.brandPresets, preset.id),
          activePresetId:
            this.pluginSettings.activePresetId === preset.id
              ? undefined
              : this.pluginSettings.activePresetId,
        };
        if (this.frontmatterMatchedPreset?.id === preset.id) {
          this.frontmatterMatchedPreset = null;
        }
        void this.persistSettings().then(() => {
          this.renderPresetList();
          this.updatePresetButton();
        });
      });

      const apply = async () => {
        await this.applyPreset(preset);
      };
      card.addEventListener('click', () => {
        void apply();
      });
      card.addEventListener('keydown', (event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          void apply();
        }
      });
    }
  }

  private async applyPreset(preset: BrandPreset): Promise<void> {
    this.frontmatterMatchedPreset = null;
    this.effectiveSettings = null;
    this.pluginSettings = {
      ...applyBrandPreset(this.pluginSettings, preset),
      activePresetId: preset.id,
    };
    this.lastRenderKey = null;
    this.closePopovers();
    this.updatePresetButton();
    this.updateTemplateButton();
    this.updateStylePopover();
    this.updateTypographyControls();
    this.updateModeControls();
    this.renderPresetList();
    await this.persistSettings();
    if (!this.isLocked) {
      this.refreshPreview();
    }
  }

  private async saveCurrentPreset(): Promise<void> {
    const name = this.presetInputEl?.value.trim() ?? '';
    if (!name) return;
    const preset = captureBrandPreset(name, this.getRenderSettings());
    this.pluginSettings = {
      ...this.pluginSettings,
      brandPresets: upsertBrandPreset(this.pluginSettings.brandPresets, preset),
      activePresetId: preset.id,
    };
    this.frontmatterMatchedPreset = null;
    if (this.presetInputEl) this.presetInputEl.value = '';
    await this.persistSettings();
    this.renderPresetList();
    this.updatePresetButton();
  }

  private buildStylePopover(container: HTMLElement): void {
    this.stylePopoverEl = container.createDiv({
      cls: 'smart-red-popover smart-red-style-popover',
      attr: { hidden: '', role: 'dialog', 'aria-label': '模板与样式工作台' },
    });

    const templateSection = this.stylePopoverEl.createDiv({ cls: 'smart-red-style-section' });
    const templateHead = templateSection.createDiv({ cls: 'smart-red-style-section-head' });
    templateHead.createSpan({ cls: 'smart-red-popover-section-label', text: '旗舰模板' });
    const allTemplatesLink = templateHead.createEl('button', {
      cls: 'smart-red-popover-link',
      text: `全部 ${templates.length} 套 ▸`,
      attr: { type: 'button' },
    });
    allTemplatesLink.addEventListener('click', () => {
      this.closePopovers();
      this.openTemplateModal();
    });
    this.flagshipGridEl = templateSection.createDiv({ cls: 'smart-red-flagship-grid' });

    const paletteSection = this.stylePopoverEl.createDiv({ cls: 'smart-red-style-section' });
    const paletteHead = paletteSection.createDiv({ cls: 'smart-red-style-section-head' });
    paletteHead.createSpan({ cls: 'smart-red-popover-section-label', text: '语义配色' });
    const paletteHeadRight = paletteHead.createDiv({ cls: 'smart-red-style-head-right' });
    this.paletteToneHintEl = paletteHeadRight.createSpan({
      cls: 'smart-red-popover-hint',
      text: '推荐浅色系',
    });
    const allPalettesLink = paletteHeadRight.createEl('button', {
      cls: 'smart-red-popover-link',
      text: '全部 ▸',
      attr: { type: 'button' },
    });
    allPalettesLink.addEventListener('click', () => {
      this.closePopovers();
      this.openPaletteModal();
    });
    this.paletteGridEl = paletteSection.createDiv({ cls: 'smart-red-palette-grid' });

    const coverSection = this.stylePopoverEl.createDiv({
      cls: 'smart-red-style-section smart-red-xhs-only',
    });
    this.xhsOnlyEls.push(coverSection);
    const coverHead = coverSection.createDiv({ cls: 'smart-red-style-section-head' });
    coverHead.createSpan({ cls: 'smart-red-popover-section-label', text: '封面布局' });
    const coverSwitchWrap = coverHead.createEl('label', { cls: 'smart-red-inline-switch-wrap' });
    coverSwitchWrap.createSpan({ text: '显示封面' });
    this.coverEnabledSwitch = coverSwitchWrap.createEl('button', {
      cls: 'smart-red-switch',
      attr: { type: 'button', role: 'switch', 'aria-checked': 'true', 'aria-label': '显示封面' },
    });
    this.coverEnabledSwitch.addEventListener('click', () => {
      void this.toggleCover();
    });

    this.coverLayoutSegEl = coverSection.createDiv({ cls: 'smart-red-segmented' });
    for (const option of COVER_LAYOUT_OPTIONS) {
      const btn = this.coverLayoutSegEl.createEl('button', {
        cls: 'smart-red-seg-btn',
        text: option.label,
        attr: { type: 'button', 'data-cover-layout': option.id },
      });
      btn.addEventListener('click', () => {
        void this.changeCoverLayout(option.id);
      });
    }

    const xhsTypoSection = this.stylePopoverEl.createDiv({
      cls: 'smart-red-style-section smart-red-xhs-only',
    });
    this.xhsOnlyEls.push(xhsTypoSection);

    const rhythmHead = xhsTypoSection.createDiv({ cls: 'smart-red-style-section-head' });
    rhythmHead.createSpan({ cls: 'smart-red-popover-section-label', text: '阅读节奏' });
    this.rhythmSegEl = xhsTypoSection.createDiv({
      cls: 'smart-red-segmented smart-red-rhythm-seg',
      attr: { role: 'group', 'aria-label': '阅读节奏' },
    });
    for (const rhythm of READING_RHYTHMS) {
      const btn = this.rhythmSegEl.createEl('button', {
        cls: 'smart-red-seg-btn',
        text: rhythm.label,
        attr: {
          type: 'button',
          'data-rhythm-id': rhythm.id,
          title: `${rhythm.desc}（${rhythm.fontSize}px · 行高${rhythm.lineHeight} · 边距${rhythm.sidePadding}px）`,
        },
      });
      btn.addEventListener('click', () => {
        void this.applyRhythm(rhythm.id);
      });
    }

    const fontSliderRow = xhsTypoSection.createDiv({ cls: 'smart-red-slider-row' });
    const fontSliderHead = fontSliderRow.createDiv({ cls: 'smart-red-slider-head' });
    fontSliderHead.createSpan({ cls: 'smart-red-popover-section-label', text: '正文字号' });
    this.fontSizeLabel = fontSliderHead.createSpan({
      cls: 'smart-red-slider-val smart-red-font-size-label',
      text: `${this.getRenderSettings().fontSize}px`,
    });
    this.fontSizeSlider = fontSliderRow.createEl('input', {
      cls: 'smart-red-range smart-red-font-slider',
      attr: {
        type: 'range',
        min: String(MIN_FONT_SIZE),
        max: String(MAX_FONT_SIZE),
        step: '1',
        'aria-label': '正文字号',
      },
    });
    const onFontSliderChange = () => {
      const val = Number(this.fontSizeSlider!.value);
      void this.setFontSize(val);
    };
    this.fontSizeSlider.addEventListener('input', onFontSliderChange);
    this.fontSizeSlider.addEventListener('change', onFontSliderChange);

    const sideSliderRow = xhsTypoSection.createDiv({ cls: 'smart-red-slider-row' });
    const sideSliderHead = sideSliderRow.createDiv({ cls: 'smart-red-slider-head' });
    sideSliderHead.createSpan({ cls: 'smart-red-popover-section-label', text: '左右留白' });
    this.sidePaddingLabel = sideSliderHead.createSpan({
      cls: 'smart-red-slider-val smart-red-side-size-label',
      text: `${this.effectiveSidePadding(getTemplate(this.getRenderSettings().template))}px`,
    });
    this.sidePaddingSlider = sideSliderRow.createEl('input', {
      cls: 'smart-red-range smart-red-side-slider',
      attr: {
        type: 'range',
        min: String(MIN_SIDE_PADDING),
        max: String(MAX_SIDE_PADDING),
        step: '2',
        'aria-label': '左右留白',
      },
    });
    const onSideSliderChange = () => {
      const val = Number(this.sidePaddingSlider!.value);
      void this.setSidePadding(val);
    };
    this.sidePaddingSlider.addEventListener('input', onSideSliderChange);
    this.sidePaddingSlider.addEventListener('change', onSideSliderChange);

    const chromeSwitchGrid = xhsTypoSection.createDiv({ cls: 'smart-red-switch-grid' });

    const showHeaderCell = chromeSwitchGrid.createDiv({ cls: 'smart-red-switch-cell' });
    showHeaderCell.createSpan({ cls: 'smart-red-switch-label', text: '显示页眉' });
    this.showHeaderSwitch = showHeaderCell.createEl('button', {
      cls: 'smart-red-switch smart-red-show-header-switch',
      attr: { type: 'button', role: 'switch', 'aria-checked': 'true', 'aria-label': '显示页眉' },
    });
    this.showHeaderSwitch.addEventListener('click', () => {
      void this.toggleShowHeader();
    });

    const showFooterCell = chromeSwitchGrid.createDiv({
      cls: 'smart-red-switch-cell',
      attr: { title: '控制底部分隔线、「未完 · 接下页」与页码' },
    });
    showFooterCell.createSpan({ cls: 'smart-red-switch-label', text: '显示页脚' });
    this.showFooterSwitch = showFooterCell.createEl('button', {
      cls: 'smart-red-switch smart-red-show-footer-switch',
      attr: {
        type: 'button',
        role: 'switch',
        'aria-checked': 'true',
        'aria-label': '显示页脚',
        title: '控制底部分隔线、「未完 · 接下页」与页码',
      },
    });
    this.showFooterSwitch.addEventListener('click', () => {
      void this.toggleShowFooter();
    });

    const extraRow = xhsTypoSection.createDiv({ cls: 'smart-red-style-extra-row' });
    const chromeCluster = extraRow.createDiv({ cls: 'smart-red-typo-cluster' });
    chromeCluster.createSpan({ cls: 'smart-red-typo-tag', text: '页眉' });
    const chromeDownBtn = chromeCluster.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-chrome-step-btn',
      text: 'H-',
      attr: { type: 'button', title: '缩小页眉页脚字号' },
    });
    chromeDownBtn.addEventListener('click', () => { void this.changeChromeFontSize(-1); });
    this.chromeSizeLabel = chromeCluster.createSpan({
      cls: 'smart-red-chrome-size-label',
      text: `${this.getRenderSettings().chromeFontSize}px`,
    });
    const chromeUpBtn = chromeCluster.createEl('button', {
      cls: 'smart-red-tool-btn smart-red-chrome-step-btn',
      text: 'H+',
      attr: { type: 'button', title: '放大页眉页脚字号' },
    });
    chromeUpBtn.addEventListener('click', () => { void this.changeChromeFontSize(1); });

    this.fontFamilySelect = extraRow.createEl('select', {
      cls: 'smart-red-font-select',
      attr: { title: '正文字体' },
    });
    for (const font of FONT_OPTIONS) {
      const option = createEl('option');
      option.value = font.value;
      option.textContent = font.label;
      this.fontFamilySelect.appendChild(option);
    }
    this.fontFamilySelect.addEventListener('change', () => {
      void this.changeFontFamily(this.fontFamilySelect!.value);
    });

    const wechatSection = this.stylePopoverEl.createDiv({
      cls: 'smart-red-style-section smart-red-wechat-only',
    });
    this.wechatOnlyEls.push(wechatSection);

    const wechatFsRow = wechatSection.createDiv({ cls: 'smart-red-slider-row' });
    const wechatFsHead = wechatFsRow.createDiv({ cls: 'smart-red-slider-head' });
    wechatFsHead.createSpan({ cls: 'smart-red-popover-section-label', text: '公众号正文字号' });
    this.wechatFsLabel = wechatFsHead.createSpan({
      cls: 'smart-red-slider-val smart-red-wechat-fs-label',
      text: `${this.pluginSettings.wechat.baseFontSize}px`,
    });
    this.wechatFsSlider = wechatFsRow.createEl('input', {
      cls: 'smart-red-range smart-red-wechat-fs-slider',
      attr: {
        type: 'range',
        min: String(MIN_WECHAT_FONT_SIZE),
        max: String(MAX_WECHAT_FONT_SIZE),
        step: '1',
        'aria-label': '公众号正文字号',
      },
    });
    const onWechatFsChange = () => {
      const val = Number(this.wechatFsSlider!.value);
      void this.setWechatFontSize(val);
    };
    this.wechatFsSlider.addEventListener('input', onWechatFsChange);
    this.wechatFsSlider.addEventListener('change', onWechatFsChange);

    const dividerSubhead = wechatSection.createDiv({ cls: 'smart-red-style-subhead' });
    dividerSubhead.createSpan({
      cls: 'smart-red-popover-section-label',
      text: '--- 分页符处理',
    });
    this.wechatDividerSegEl = wechatSection.createDiv({ cls: 'smart-red-segmented' });
    for (const option of WECHAT_DIVIDER_OPTIONS) {
      const btn = this.wechatDividerSegEl.createEl('button', {
        cls: 'smart-red-seg-btn',
        text: option.label,
        attr: { type: 'button', 'data-divider-mode': option.id },
      });
      btn.addEventListener('click', () => {
        void this.setWechatDividerMode(option.id);
      });
    }

    const refsRow = wechatSection.createDiv({ cls: 'smart-red-switch-row' });
    refsRow.createSpan({
      cls: 'smart-red-switch-label',
      text: '文末自动附「参考链接」',
    });
    this.wechatRefsSwitch = refsRow.createEl('button', {
      cls: 'smart-red-switch smart-red-wechat-refs-switch',
      attr: {
        type: 'button',
        role: 'switch',
        'aria-checked': 'true',
        'aria-label': '文末自动附参考链接',
      },
    });
    this.wechatRefsSwitch.addEventListener('click', () => {
      void this.toggleWechatRefs();
    });
  }

  private updateStylePopover(): void {
    const active = this.getRenderSettings();
    const activeTemplate = getTemplate(active.template);
    const tone = templateTone(activeTemplate.backgroundColor);

    if (this.flagshipGridEl) {
      this.flagshipGridEl.empty();
      for (const id of FLAGSHIP_TEMPLATE_IDS) {
        const tpl = getTemplate(id);
        const card = this.flagshipGridEl.createEl('button', {
          cls: `smart-red-flagship-card${active.template === id ? ' is-active' : ''}`,
          attr: { type: 'button', 'data-template-id': id },
        });
        const swatch = card.createDiv({ cls: 'smart-red-flagship-swatch' });
        swatch.style.backgroundColor = tpl.backgroundColor;
        const line = swatch.createSpan({ cls: 'smart-red-flagship-line' });
        line.style.backgroundColor = templateAccentHex(tpl);
        card.createSpan({ cls: 'smart-red-flagship-name', text: tpl.displayName });
        card.addEventListener('click', () => {
          void this.changeTemplate(id);
        });
      }
    }

    if (this.paletteToneHintEl) {
      this.paletteToneHintEl.textContent = tone === 'dark' ? '推荐深色系' : '推荐浅色系';
    }

    if (this.paletteGridEl) {
      this.paletteGridEl.empty();
      const curated = THEME_PRESETS.filter((preset) => preset.group === 'curated');
      curated.sort((a, b) => {
        const aMatch = a.tone === tone ? 0 : 1;
        const bMatch = b.tone === tone ? 0 : 1;
        return aMatch - bMatch;
      });
      const paletteList = [DEFAULT_PALETTE, ...curated];
      const activePaletteId = active.paletteId || 'template';
      const defaultPaper = activeTemplate.backgroundColor;
      const defaultAccent = templateAccentHex(activeTemplate);

      for (const preset of paletteList) {
        const pill = this.paletteGridEl.createEl('button', {
          cls: `smart-red-palette-pill${activePaletteId === preset.id ? ' is-active' : ''}`,
          attr: { type: 'button', 'data-palette-id': preset.id },
        });
        const dots = pill.createSpan({ cls: 'smart-red-palette-dots' });
        const paperDot = dots.createSpan({ cls: 'smart-red-palette-dot-item' });
        paperDot.style.backgroundColor =
          preset.id === 'template' ? defaultPaper : (preset.theme.backgroundColor || defaultPaper);
        const accentDot = dots.createSpan({ cls: 'smart-red-palette-dot-item' });
        accentDot.style.backgroundColor =
          preset.id === 'template' ? defaultAccent : (preset.theme.accentColor || defaultAccent);
        pill.createSpan({ cls: 'smart-red-palette-pill-name', text: preset.label });
        pill.addEventListener('click', () => {
          void this.applyPalette(preset);
        });
      }
    }

    const coverEnabled = active.cover.enabled !== false;
    this.setSwitchState(this.coverEnabledSwitch, coverEnabled);
    if (this.coverLayoutSegEl) {
      this.coverLayoutSegEl.hidden = !coverEnabled;
      const effectiveLayout: CoverLayout =
        !active.cover.layout || active.cover.layout === 'auto'
          ? (activeTemplate.defaultCoverLayout ?? 'classic')
          : active.cover.layout;
      this.coverLayoutSegEl.querySelectorAll<HTMLButtonElement>('[data-cover-layout]').forEach((btn) => {
        btn.toggleClass('is-active', btn.dataset.coverLayout === effectiveLayout);
      });
    }

    this.updateRhythmHighlight(active);
    this.setSwitchState(this.showHeaderSwitch, active.user.showHeader !== false);
    this.setSwitchState(this.showFooterSwitch, active.user.showFooter !== false);

    const wechatFs = this.clampWechatFontSize(this.pluginSettings.wechat.baseFontSize);
    if (this.wechatFsLabel) {
      this.wechatFsLabel.textContent = `${wechatFs}px`;
    }
    if (this.wechatFsSlider) {
      this.wechatFsSlider.value = String(wechatFs);
    }
    if (this.wechatDividerSegEl) {
      const dividerMode = this.pluginSettings.wechat.dividerMode === 'hairline' ? 'hairline' : 'ignore';
      this.wechatDividerSegEl.querySelectorAll<HTMLButtonElement>('[data-divider-mode]').forEach((btn) => {
        btn.toggleClass('is-active', btn.dataset.dividerMode === dividerMode);
      });
    }
    this.setSwitchState(
      this.wechatRefsSwitch,
      this.pluginSettings.wechat.appendReferences !== false
    );
  }

  private setSwitchState(button: HTMLButtonElement | null, isOn: boolean): void {
    if (!button) return;
    button.setAttribute('aria-checked', String(isOn));
    button.toggleClass('is-on', isOn);
  }

  private togglePopover(target: 'preset' | 'style' | 'export'): void {
    this.openPopover = this.openPopover === target ? null : target;
    if (this.openPopover === 'preset') {
      this.renderPresetList();
    } else if (this.openPopover === 'style') {
      this.updateStylePopover();
      this.updateTypographyControls();
    }
    this.updatePopoverVisibility();
  }

  private closePopovers(): void {
    if (!this.openPopover) return;
    this.openPopover = null;
    this.updatePopoverVisibility();
  }

  private updatePopoverVisibility(): void {
    const presetOpen = this.openPopover === 'preset';
    const styleOpen = this.openPopover === 'style';
    const exportOpen = this.openPopover === 'export';

    if (this.presetPopoverEl) this.presetPopoverEl.hidden = !presetOpen;
    if (this.stylePopoverEl) this.stylePopoverEl.hidden = !styleOpen;
    if (this.exportMenuEl) this.exportMenuEl.hidden = !exportOpen;

    this.presetBtn?.toggleClass('is-open', presetOpen);
    this.templateBtn?.toggleClass('is-open', styleOpen);
    this.exportCaretBtn?.toggleClass('is-open', exportOpen);
  }

  private updatePresetButton(): void {
    const activePreset = this.getActivePreset();
    if (this.presetLabel) {
      this.presetLabel.textContent = activePreset ? activePreset.name : '自定义组合';
    }
    if (this.presetDot) {
      this.presetDot.hidden = !activePreset;
      if (activePreset) {
        const accent = getPresetAccentColor(activePreset);
        this.presetDot.style.setProperty('--smart-red-preset-dot', accent);
        this.presetDot.style.backgroundColor = accent;
      }
    }
    if (this.presetBtn) {
      this.presetBtn.setAttribute(
        'title',
        this.frontmatterMatchedPreset
          ? `预设：${this.frontmatterMatchedPreset.name}（仅本篇）`
          : activePreset
            ? `品牌预设：${activePreset.name}`
            : '品牌预设'
      );
    }
  }

  private updateRhythmHighlight(active: SmartRedSettings = this.getRenderSettings()): void {
    if (!this.rhythmSegEl) return;
    const activeRhythm = detectReadingRhythm(active);
    this.rhythmSegEl.querySelectorAll<HTMLButtonElement>('[data-rhythm-id]').forEach((btn) => {
      btn.toggleClass('is-active', btn.dataset.rhythmId === activeRhythm);
    });
  }

  private updateTypographyControls(): void {
    const active = this.getRenderSettings();
    const typography = getActiveTypography(active);
    const sidePadding = this.effectiveSidePadding(getTemplate(active.template));
    this.updateRhythmHighlight(active);
    if (this.fontSizeLabel) {
      this.fontSizeLabel.textContent = `${typography.fontSize}px`;
    }
    if (this.fontSizeSlider) {
      this.fontSizeSlider.value = String(typography.fontSize);
    }
    if (this.chromeSizeLabel) {
      this.chromeSizeLabel.textContent = `${typography.chromeFontSize}px`;
    }
    if (this.sidePaddingLabel) {
      this.sidePaddingLabel.textContent = `${sidePadding}px`;
    }
    if (this.sidePaddingSlider) {
      this.sidePaddingSlider.value = String(this.clampSidePadding(sidePadding));
    }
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
    if (mode === 'wechat' && this.openPopover === 'export') {
      this.openPopover = null;
    }
    this.pluginSettings = { ...this.pluginSettings, outputMode: mode };
    this.lastRenderKey = null;
    this.updateModeControls();
    this.updateStylePopover();
    this.updatePopoverVisibility();
    await this.persistSettings();
    this.refreshPreview();
  }

  private updateModeControls(): void {
    const active = this.getRenderSettings();
    const wechat = active.outputMode === 'wechat';
    this.rootContainer?.toggleClass('is-wechat-mode', wechat);
    this.modeSwitch?.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((button) => {
      button.toggleClass('is-active', button.dataset.mode === active.outputMode);
    });
    if (this.exportSplitEl) this.exportSplitEl.hidden = wechat;
    if (this.wechatCopyBtn) this.wechatCopyBtn.hidden = !wechat;
    if (this.wechatBarEl) this.wechatBarEl.hidden = !wechat;
    for (const el of this.xhsOnlyEls) {
      el.hidden = wechat;
    }
    for (const el of this.wechatOnlyEls) {
      el.hidden = !wechat;
    }

    const tokens = this.getResolvedTokens(active);
    const isDarkPaper = templateTone(tokens.paper) === 'dark';
    if (this.wechatDarkBtn) {
      this.wechatDarkBtn.hidden = isDarkPaper;
      this.wechatDarkBtn.toggleClass(
        'is-active',
        !isDarkPaper && Boolean(this.pluginSettings.wechat.darkPreview)
      );
    }
    if (this.wechatDividerBtn) {
      const isHairline = this.pluginSettings.wechat.dividerMode === 'hairline';
      this.wechatDividerBtn.textContent = isHairline ? '分页符 · 细线' : '分页符 · 忽略';
      this.wechatDividerBtn.toggleClass('is-active', isHairline);
    }
    this.updateCanvasArrows();
    this.updateFilmstrip();
  }

  private async toggleWechatSetting(key: 'darkPreview'): Promise<void> {
    this.pluginSettings = {
      ...this.pluginSettings,
      wechat: { ...this.pluginSettings.wechat, [key]: !this.pluginSettings.wechat[key] },
    };
    this.updateModeControls();
    await this.persistSettings();
    this.lastRenderKey = null;
    this.refreshPreview();
  }

  private async toggleWechatDivider(): Promise<void> {
    await this.setWechatDividerMode(
      this.pluginSettings.wechat.dividerMode === 'hairline' ? 'ignore' : 'hairline'
    );
  }

  private async setWechatDividerMode(mode: 'ignore' | 'hairline'): Promise<void> {
    if (this.pluginSettings.wechat.dividerMode === mode) return;
    this.pluginSettings = {
      ...this.pluginSettings,
      wechat: { ...this.pluginSettings.wechat, dividerMode: mode },
    };
    this.updateModeControls();
    this.updateStylePopover();
    await this.persistSettings();
    this.lastRenderKey = null;
    this.refreshPreview();
  }

  private async setWechatFontSize(value: number): Promise<void> {
    const baseFontSize = this.clampWechatFontSize(value);
    if (this.wechatFsLabel) {
      this.wechatFsLabel.textContent = `${baseFontSize}px`;
    }
    if (baseFontSize === this.pluginSettings.wechat.baseFontSize) return;
    this.pluginSettings = {
      ...this.pluginSettings,
      wechat: { ...this.pluginSettings.wechat, baseFontSize },
    };
    this.lastRenderKey = null;
    this.updateStylePopover();
    await this.persistSettings();
    this.refreshPreview();
  }

  private async toggleWechatRefs(): Promise<void> {
    const next = !(this.pluginSettings.wechat.appendReferences !== false);
    this.pluginSettings = {
      ...this.pluginSettings,
      wechat: { ...this.pluginSettings.wechat, appendReferences: next },
    };
    this.updateStylePopover();
    await this.persistSettings();
    this.lastRenderKey = null;
    this.refreshPreview();
  }

  private async setFontSize(value: number): Promise<void> {
    const current = getActiveTypography(this.pluginSettings).fontSize;
    const fontSize = this.clampFontSize(value);
    if (this.fontSizeLabel) {
      this.fontSizeLabel.textContent = `${fontSize}px`;
    }
    if (fontSize === current) return;
    this.frontmatterMatchedPreset = null;
    this.pluginSettings = {
      ...this.pluginSettings,
      fontSize,
      activePresetId: undefined,
    };
    this.lastRenderKey = null;
    this.updateTypographyControls();
    this.updatePresetButton();
    await this.persistSettings();
    this.refreshPreview();
  }

  private async changeChromeFontSize(delta: number): Promise<void> {
    const current = getActiveTypography(this.pluginSettings).chromeFontSize;
    const chromeFontSize = this.clampChromeFontSize(current + delta);
    if (chromeFontSize === current) return;
    this.frontmatterMatchedPreset = null;
    this.pluginSettings = {
      ...this.pluginSettings,
      chromeFontSize,
      activePresetId: undefined,
    };
    this.lastRenderKey = null;
    this.updateTypographyControls();
    this.updatePresetButton();
    await this.persistSettings();
    this.refreshPreview();
  }

  private async setSidePadding(value: number): Promise<void> {
    const template = getTemplate(this.pluginSettings.template);
    const current = this.effectiveSidePadding(template);
    const sidePadding = this.clampSidePadding(value);
    if (this.sidePaddingLabel) {
      this.sidePaddingLabel.textContent = `${sidePadding}px`;
    }
    if (sidePadding === current) return;
    this.frontmatterMatchedPreset = null;
    this.pluginSettings = {
      ...this.pluginSettings,
      sidePadding,
      activePresetId: undefined,
    };
    this.lastRenderKey = null;
    this.updateTypographyControls();
    this.updatePresetButton();
    await this.persistSettings();
    this.refreshPreview();
  }

  private async applyRhythm(id: ReadingRhythmId): Promise<void> {
    this.frontmatterMatchedPreset = null;
    this.pluginSettings = applyReadingRhythm(this.pluginSettings, id);
    this.lastRenderKey = null;
    this.updateTypographyControls();
    this.updatePresetButton();
    this.updateStylePopover();
    await this.persistSettings();
    this.refreshPreview();
  }

  private async toggleShowHeader(): Promise<void> {
    this.frontmatterMatchedPreset = null;
    this.pluginSettings = {
      ...this.pluginSettings,
      activePresetId: undefined,
      user: {
        ...this.pluginSettings.user,
        showHeader: !(this.pluginSettings.user.showHeader !== false),
      },
    };
    this.lastRenderKey = null;
    this.updateStylePopover();
    this.updatePresetButton();
    await this.persistSettings();
    this.refreshPreview();
  }

  private async toggleShowFooter(): Promise<void> {
    this.frontmatterMatchedPreset = null;
    this.pluginSettings = {
      ...this.pluginSettings,
      activePresetId: undefined,
      user: {
        ...this.pluginSettings.user,
        showFooter: !(this.pluginSettings.user.showFooter !== false),
      },
    };
    this.lastRenderKey = null;
    this.updateStylePopover();
    this.updatePresetButton();
    await this.persistSettings();
    this.refreshPreview();
  }

  private async applyPalette(preset: (typeof THEME_PRESETS)[number]): Promise<void> {
    this.frontmatterMatchedPreset = null;
    const next: SmartRedSettings = {
      ...this.pluginSettings,
      activePresetId: undefined,
      theme: { ...this.pluginSettings.theme },
    };
    applyThemePreset(next, preset);
    this.pluginSettings = next;
    this.lastRenderKey = null;
    this.updateTemplateButton();
    this.updatePresetButton();
    this.updateStylePopover();
    this.updateTypographyControls();
    this.updateModeControls();
    await this.persistSettings();
    this.refreshPreview();
  }

  private updateTemplateButton(): void {
    if (!this.templateBtn) return;
    const active = this.getRenderSettings();
    const template = getTemplate(active.template);
    const palette = getPalette(active.paletteId);
    const paletteLabel =
      palette && palette.id !== 'template'
        ? palette.label
        : active.paletteId === 'custom'
          ? '自定义'
          : '默认配色';
    const tokens = this.getResolvedTokens(active);
    if (this.templateLabel) {
      this.templateLabel.textContent = `${template.displayName} · ${paletteLabel}`;
    }
    this.templateBtn.style.setProperty('--smart-red-template-dot', tokens.accent);
    if (this.templateDot) {
      this.templateDot.style.backgroundColor = tokens.accent;
    }
    this.templateBtn.setAttribute('title', `选择模板：${template.displayName} · ${paletteLabel}`);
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
        await this.applyPalette(preset);
      }
    ).open();
  }

  private async changeFontFamily(fontFamily: string): Promise<void> {
    this.frontmatterMatchedPreset = null;
    this.pluginSettings = {
      ...this.pluginSettings,
      activePresetId: undefined,
      theme: { ...this.pluginSettings.theme, fontFamily },
    };
    this.lastRenderKey = null;
    this.updateTypographyControls();
    this.updatePresetButton();
    await this.persistSettings();
    this.refreshPreview();
  }

  private async toggleCover(): Promise<void> {
    this.frontmatterMatchedPreset = null;
    this.pluginSettings = {
      ...this.pluginSettings,
      activePresetId: undefined,
      cover: {
        ...this.pluginSettings.cover,
        enabled: !this.pluginSettings.cover.enabled,
      },
    };
    this.lastRenderKey = null;
    this.updateStylePopover();
    this.updatePresetButton();
    await this.persistSettings();
    this.refreshPreview();
  }

  private async changeCoverLayout(layout: CoverLayout): Promise<void> {
    this.frontmatterMatchedPreset = null;
    this.pluginSettings = {
      ...this.pluginSettings,
      activePresetId: undefined,
      cover: {
        ...this.pluginSettings.cover,
        layout,
      },
    };
    this.lastRenderKey = null;
    this.updateStylePopover();
    this.updatePresetButton();
    await this.persistSettings();
    this.refreshPreview();
  }

  private toggleLock(): void {
    this.isLocked = !this.isLocked;
    if (this.lockBtn) {
      this.lockBtn.textContent = this.isLocked ? '已锁' : '锁定';
      this.lockBtn.toggleClass('is-active', this.isLocked);
      this.lockBtn.setAttribute(
        'title',
        this.isLocked ? '已锁定预览' : '锁定预览，编辑时不再刷新'
      );
    }
  }

  private async changeTemplate(template: string): Promise<void> {
    const nextTemplate = getTemplate(template);
    this.frontmatterMatchedPreset = null;
    const next: SmartRedSettings = {
      ...this.pluginSettings,
      activePresetId: undefined,
      template: nextTemplate.name as SmartRedSettings['template'],
      theme: { ...this.pluginSettings.theme },
    };
    const palette = getPalette(next.paletteId);
    if (palette?.tone && palette.tone !== templateTone(nextTemplate.backgroundColor)) {
      applyThemePreset(next, DEFAULT_PALETTE);
    }
    this.pluginSettings = next;
    this.lastRenderKey = null;
    this.updateTemplateButton();
    this.updatePresetButton();
    this.updateStylePopover();
    this.updateTypographyControls();
    this.updateModeControls();
    await this.persistSettings();
    if (!this.isLocked) {
      this.refreshPreview();
    }
  }

  private updateCurrentFile(): void {
    let activeFile = this.app.workspace.getActiveFile();
    if (!activeFile || !(activeFile instanceof TFile) || activeFile.extension !== 'md') {
      const markdownLeaves = this.app.workspace.getLeavesOfType('markdown');
      if (markdownLeaves.length > 0) {
        const leafFile = getMarkdownViewFile(markdownLeaves[0].view);
        if (leafFile) {
          activeFile = leafFile;
        }
      }
    }
    if (activeFile && activeFile instanceof TFile && activeFile.extension === 'md') {
      if (!this.exportInFlight) this.clearExportStatus();
      this.refreshPreview();
    } else {
      if (!this.exportInFlight) this.clearExportStatus();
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
      window.cancelAnimationFrame(this.pendingRaf);
    }
    this.pendingRaf = window.requestAnimationFrame(() => {
      this.pendingRaf = null;
      void this.doRefresh();
    });
  }

  private async doRefresh(): Promise<void> {
    const seq = ++this.renderSeq;
    // Reapply note overrides from plugin settings to prevent bleed between notes.
    this.pluginSettings = this.sourceSettings;
    this.effectiveSettings = null;
    this.frontmatterMatchedPreset = null;
    this.updateModeControls();
    let activeFile = this.app.workspace.getActiveFile();
    if (!activeFile || !(activeFile instanceof TFile) || activeFile.extension !== 'md') {
      const markdownLeaves = this.app.workspace.getLeavesOfType('markdown');
      if (markdownLeaves.length > 0) {
        const leafFile = getMarkdownViewFile(markdownLeaves[0].view);
        if (leafFile) {
          activeFile = leafFile;
        }
      }
    }
    if (!activeFile || !(activeFile instanceof TFile) || activeFile.extension !== 'md') {
      this.showEmptyState('打开一篇 Markdown 笔记开始预览');
      return;
    }
    const currentFile = activeFile;

    if (!this.previewContainer) return;

    try {
      const content = await this.app.vault.read(currentFile);
      if (seq !== this.renderSeq) return;
      if (!content.trim()) {
        this.showEmptyState('笔记为空');
        return;
      }

      this.documentMeta = extractFrontmatterMeta(content);
      const matchedPreset = findPresetByName(this.pluginSettings.brandPresets, this.documentMeta.preset);
      this.frontmatterMatchedPreset = matchedPreset ?? null;
      this.effectiveSettings = matchedPreset ? applyBrandPreset(this.pluginSettings, matchedPreset) : null;
      const active = this.getRenderSettings();
      let template = getTemplate(active.template);
      const renderKey = `${currentFile.path}\0${JSON.stringify(this.pluginSettings)}\0${content}`;
      if (renderKey === this.lastRenderKey) return;

      if (!this.exportInFlight) this.clearExportStatus();
      this.lastAvatarError = null;
      this.lastCoverImageError = null;

      await this.waitForFonts();
      this.resolvedAvatar = await this.resolveAvatar(currentFile);
      this.updatePresetButton();
      this.updateTemplateButton();
      this.updateStylePopover();
      this.updateTypographyControls();
      this.updateModeControls();
      this.resolvedCoverImage = await this.resolveCoverImage(this.documentMeta.cover, currentFile);
      if (seq !== this.renderSeq) return;
      const rawBlocks = this.parser.parse(content, { softLineBreaks: active.softLineBreaks !== false });
      this.documentTitle = this.extractDocumentTitle(rawBlocks, currentFile);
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
          resolvePreviewImageSrc: (rawSrc) => this.resolveImageSource(rawSrc, currentFile),
        });
        this.decisions = [];
        this.currentPageIndex = 0;
        this.lastRenderKey = renderKey;
        this.renderCurrentPage();
        return;
      }
      this.lastWeChatResult = null;
      const blocks = await this.prepareBlocksForRender(rawBlocks, currentFile);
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

  private formatImageLoadErrorReason(reason: ImageLoadErrorReason): string {
    switch (reason) {
      case 'timeout':
        return '加载超时（>1.6s）';
      case 'invalid_dimensions':
        return '图片尺寸无效';
      case 'load_error':
      default:
        return '图片加载失败';
    }
  }

  private showNotice(message: string): void {
    new Notice(message);
  }

  private async resolveAvatar(activeFile: TFile): Promise<string> {
    const raw = (this.getRenderSettings().user.avatar || '').trim();
    if (!raw) return '';
    const resolved = this.resolveImageSource(raw, activeFile);
    const result = await this.loadImageDimensions(resolved);
    if (!result.ok) {
      this.lastAvatarError = { raw, reason: result.reason };
      this.showNotice(`头像图片加载失败（${this.formatImageLoadErrorReason(result.reason)}）：${raw}`);
      return '';
    }
    this.lastAvatarError = null;
    return resolved;
  }

  private async resolveCoverImage(rawPath: string | undefined, activeFile: TFile): Promise<string> {
    const raw = (rawPath || '').trim();
    if (!raw) return '';
    const resolved = this.resolveImageSource(raw, activeFile);
    const result = await this.loadImageDimensions(resolved);
    if (!result.ok) {
      this.lastCoverImageError = { raw, reason: result.reason };
      this.showNotice(`封面图片加载失败（${this.formatImageLoadErrorReason(result.reason)}）：${raw}`);
      return '';
    }
    this.lastCoverImageError = null;
    return resolved;
  }

  private getAvailableContentHeight(template: Template): number {
    const active = this.getRenderSettings();
    const user = { ...active.user, avatar: this.resolvedAvatar };
    const topInset = template.paddingTop ?? template.cardPadding;
    const bottomInset = template.paddingBottom ?? template.cardPadding;
    const topSafe = Math.max(0, active.topSafeArea ?? 0);
    const showFooter = user.showFooter !== false;
    const headerReserve = computeHeaderReserve(
      user,
      getActiveTypography(active).chromeFontSize,
      template.headerReserveMinPx ?? 0
    );
    const headerGap = headerReserve > 0 ? (template.chromeGapTop ?? 0) : 0;
    const footerGap = showFooter ? (template.chromeGapBottom ?? 0) : 0;
    const topPadding = topInset + topSafe + headerReserve + headerGap;
    const bottomPadding = bottomInset + footerReservePx(showFooter) + footerGap;
    return Math.max(0, CARD_HEIGHT - topPadding - bottomPadding - PAGE_SAFETY_PX);
  }

  private async prepareBlocksForRender(
    blocks: SemanticBlock[],
    activeFile: TFile
  ): Promise<SemanticBlock[]> {
    return Promise.all(
      blocks.map(async (block) => {
        if (block.type !== BlockType.Image) return block;
        return this.prepareImageBlock(block, activeFile);
      })
    );
  }

  private async prepareImageBlock(
    block: SemanticBlock,
    activeFile: TFile
  ): Promise<SemanticBlock> {
    const resolvedSrc = this.resolveImageSource(block.content, activeFile);
    const result = await this.loadImageDimensions(resolvedSrc);
    if (!result.ok) {
      return {
        ...block,
        content: resolvedSrc,
        metadata: {
          ...block.metadata,
          loadError: result.reason,
          rawSrc: block.content,
        },
      };
    }

    return {
      ...block,
      content: resolvedSrc,
      metadata: {
        ...block.metadata,
        naturalWidth: result.width,
        naturalHeight: result.height,
      },
    };
  }

  private resolveImageSource(src: string, activeFile: TFile): string {
    const raw = src.trim();
    if (/^(https?:|data:|blob:|file:|app:)/i.test(raw)) return raw;

    const fileUrl = absolutePathToFileUrl(raw);
    if (fileUrl) return fileUrl;

    const vault = this.app?.vault;
    const metadataCache = this.app?.metadataCache;

    const linkDest = metadataCache?.getFirstLinkpathDest?.(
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
      if (file instanceof TFile && vault?.getResourcePath) {
        return vault.getResourcePath(file);
      }
    }

    return raw;
  }

  private async loadImageDimensions(src: string): Promise<ImageDimensionsResult> {
    const ImageCtor = (window as Window & { Image?: typeof Image }).Image;
    if (!ImageCtor || !src.trim()) {
      return { ok: false, reason: 'load_error' };
    }

    return new Promise((resolve) => {
      const img = new ImageCtor();
      let timer = 0;
      const cleanup = () => {
        window.clearTimeout(timer);
        img.onload = null;
        img.onerror = null;
      };
      timer = window.setTimeout(() => {
        cleanup();
        resolve({ ok: false, reason: 'timeout' });
      }, IMAGE_LOAD_TIMEOUT_MS);

      img.onload = () => {
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;
        cleanup();
        resolve(
          width > 0 && height > 0
            ? { ok: true, width, height }
            : { ok: false, reason: 'invalid_dimensions' }
        );
      };
      img.onerror = () => {
        cleanup();
        resolve({ ok: false, reason: 'load_error' });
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
      const card = root.querySelector<HTMLElement>(`.${template.cardClassName}`);
      const flow = root.querySelector<HTMLElement>('.article-flow');
      if (!card || !flow) return estimate(normalized);

      root.setCssStyles({ height: 'auto' });
      card.setCssStyles({ height: 'auto', minHeight: '0', overflow: 'visible' });
      for (const chrome of Array.from(card.querySelectorAll<HTMLElement>('.card-chrome'))) {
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
    const captionReserve = block.metadata?.alt ? 38 : 0;
    if (typeof block.metadata?.loadError === 'string' && block.metadata.loadError) {
      return IMAGE_ERROR_PLACEHOLDER_HEIGHT + 54 + captionReserve;
    }
    const naturalWidth = typeof block.metadata?.naturalWidth === 'number'
      ? block.metadata.naturalWidth
      : 0;
    const naturalHeight = typeof block.metadata?.naturalHeight === 'number'
      ? block.metadata.naturalHeight
      : 0;
    const imageHeight = naturalWidth > 0 && naturalHeight > 0
      ? Math.min(IMAGE_MAX_HEIGHT, Math.round((contentWidth / naturalWidth) * naturalHeight))
      : IMAGE_MAX_HEIGHT;
    return imageHeight + 54 + captionReserve;
  }

  private createMeasurementRoot(templateBackgroundColor: string): HTMLElement {
    const root = createDiv();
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
      const shell = this.previewContainer.createDiv({ cls: shellCls });
      if (isDarkPaper) {
        shell.style.backgroundColor = tokens.paper;
      }
      shell.appendChild(sanitizeHTMLToDom(this.lastWeChatResult.previewHtml));
      if (this.lastWeChatResult.audit.localImages.length > 0) {
        const names = this.lastWeChatResult.audit.localImages.map((image) => image.fileName).join('、');
        this.wechatNotice = this.previewContainer.createDiv({
          cls: 'smart-red-wechat-notice',
          attr: { title: names },
        });
        this.wechatNotice.createSpan({ cls: 'smart-red-wechat-notice-icon', text: 'ⓘ' });
        this.wechatNotice.createSpan({
          cls: 'smart-red-wechat-notice-text',
          text: `含 ${this.lastWeChatResult.audit.localImages.length} 张本地图片，复制后请在公众号后台补传：${names}`,
        });
      }
      this.updateFilmstrip();
      this.updateCanvasArrows();
      this.updateNavIndicator();
      return;
    }

    const page = this.currentPage();
    if (!page) {
      this.emptyStateEl = this.previewContainer.createDiv({
        cls: 'smart-red-empty',
        text: '没有可预览的内容',
      });
      this.updateFilmstrip();
      this.updateCanvasArrows();
      this.updateNavIndicator();
      return;
    }

    const template = getTemplate(active.template);
    const wrapper = this.previewContainer.createDiv({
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
    this.updateFilmstrip();
    this.updateCanvasArrows();
    this.updateNavIndicator();
  }

  private updateCanvasArrows(): void {
    const isWechat = this.getRenderSettings().outputMode === 'wechat';
    const pages = this.getPages();
    const shouldHide = isWechat || pages.length <= 1;
    if (this.prevBtn) {
      this.prevBtn.hidden = shouldHide;
      this.prevBtn.disabled = shouldHide || this.currentPageIndex <= 0;
    }
    if (this.nextBtn) {
      this.nextBtn.hidden = shouldHide;
      this.nextBtn.disabled = shouldHide || this.currentPageIndex >= pages.length - 1;
    }
  }

  private pageHasImageError(page: PageModel): boolean {
    return (
      page.kind === 'content' &&
      page.decision.blocks.some(
        (block) => block.type === BlockType.Image && typeof block.metadata?.loadError === 'string' && block.metadata.loadError.length > 0
      )
    );
  }

  private updateFilmstrip(): void {
    if (!this.filmstripDockEl) return;
    this.filmstripDockEl.empty();
    const active = this.getRenderSettings();
    const pages = this.getPages();
    this.filmstripDockEl.hidden = active.outputMode !== 'xhs' || pages.length === 0;
    if (this.filmstripDockEl.hidden) {
      this.navIndicator = null;
      return;
    }

    const overflow = pages.findIndex((page) => page.kind === 'content' && page.decision.isOverflow);
    const firstImageError = pages.findIndex((page) => this.pageHasImageError(page));

    if (this.filmstripExpanded) {
      const tokens = this.getResolvedTokens(active);
      const tray = this.filmstripDockEl.createDiv({ cls: 'smart-red-filmstrip-tray' });
      const track = tray.createDiv({ cls: 'smart-red-filmstrip-track' });
      track.style.setProperty('--thumb-paper', tokens.paper);
      track.style.setProperty('--thumb-ink', tokens.body);
      track.style.setProperty('--thumb-muted', tokens.muted);
      track.style.setProperty('--thumb-accent', tokens.accent);
      track.style.setProperty('--thumb-rule', tokens.rule);

      pages.forEach((page, index) => {
        const isOverflow = page.kind === 'content' && Boolean(page.decision.isOverflow);
        const hasImageError = this.pageHasImageError(page);
        const item = track.createEl('button', {
          cls: `smart-red-thumb-item${index === this.currentPageIndex ? ' is-active' : ''}${isOverflow ? ' is-overflow' : ''}${hasImageError ? ' is-image-error' : ''}`,
          attr: { type: 'button', 'data-page-index': String(index) },
        });
        const card = item.createDiv({
          cls: `smart-red-thumb-card${page.kind === 'cover' ? ' is-cover-thumb' : ''}`,
        });
        const snippetRaw =
          page.kind === 'cover'
            ? this.coverRawTitle || this.documentTitle
            : page.decision.blocks.map((block) => block.content).join(' ');
        const cleanSnippet = stripInlineMarkdown(snippetRaw).replace(/\s+/g, ' ').trim();
        card.createSpan({
          cls: 'smart-red-thumb-snippet',
          text: cleanSnippet.slice(0, 36),
        });
        if (hasImageError) {
          card.createSpan({
            cls: 'smart-red-thumb-image-error-badge',
            text: '!',
            attr: { title: '该页包含加载失败的图片', 'aria-label': '图片加载失败' },
          });
        }
        if (isOverflow) {
          card.createSpan({
            cls: 'smart-red-thumb-overflow-dot',
            attr: { 'aria-hidden': 'true' },
          });
        }

        let captionLabel = '封面';
        if (page.kind === 'content') {
          const firstHeading = page.decision.blocks.find(
            (block) => block.type === BlockType.Heading && block.content.trim()
          );
          const captionSource = stripInlineMarkdown((firstHeading?.content || cleanSnippet).trim())
            .replace(/\s+/g, ' ');
          captionLabel = captionSource
            ? (captionSource.length > 7 ? `${captionSource.slice(0, 7)}…` : captionSource)
            : '正文';
        }
        item.createSpan({
          cls: 'smart-red-thumb-caption',
          text: `${index + 1} · ${captionLabel}`,
        });
        item.addEventListener('click', () => {
          this.currentPageIndex = index;
          this.renderCurrentPage();
        });
      });
    }

    const pillRow = this.filmstripDockEl.createDiv({ cls: 'smart-red-filmstrip-pill-row' });
    const pill = pillRow.createEl('button', {
      cls: 'smart-red-filmstrip-pill',
      attr: { type: 'button', 'aria-expanded': String(this.filmstripExpanded) },
    });
    this.navIndicator = pill.createSpan({
      cls: 'smart-red-page-indicator',
      text: `第 ${this.currentPageIndex + 1} / ${pages.length} 页`,
    });
    const pillDot = pill.createSpan({
      cls: 'smart-red-pill-dot',
      attr: { 'aria-hidden': 'true' },
    });
    pillDot.hidden = overflow < 0 && firstImageError < 0;
    pill.createSpan({
      cls: 'smart-red-pill-sep',
      text: '·',
      attr: { 'aria-hidden': 'true' },
    });
    pill.createSpan({
      cls: 'smart-red-filmstrip-toggle-label',
      text: this.filmstripExpanded ? '收起缩略图' : '展开缩略图',
    });
    pill.addEventListener('click', () => {
      this.filmstripExpanded = !this.filmstripExpanded;
      this.updateFilmstrip();
    });

    if (overflow >= 0) {
      const chip = pillRow.createEl('button', {
        cls: 'smart-red-filmstrip-overflow',
        text: `第 ${overflow + 1} 页溢出`,
        attr: { type: 'button', title: '点击跳转到溢出页' },
      });
      chip.addEventListener('click', () => {
        this.currentPageIndex = overflow;
        this.renderCurrentPage();
      });
    }
    if (firstImageError >= 0) {
      const imgChip = pillRow.createEl('button', {
        cls: 'smart-red-filmstrip-image-error',
        text: `第 ${firstImageError + 1} 页图片失败`,
        attr: { type: 'button', title: '点击跳转到图片加载失败页' },
      });
      imgChip.addEventListener('click', () => {
        this.currentPageIndex = firstImageError;
        this.renderCurrentPage();
      });
    }
    if (pages.length > 18) {
      pillRow.createSpan({
        cls: 'smart-red-page-limit-warn',
        text: '超出 18 图上限',
      });
    }
  }

  private observePreviewResize(): void {
    if (!this.previewContainer) return;
    const ResizeObserverCtor = (window as Window & {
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
    // Capture the card itself. Its offscreen parent has zero opacity.
    const wrapper = createDiv();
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
    const exportRoot = createDiv();
    exportRoot.className = `smart-red-offscreen-root ${className}`;
    exportRoot.setCssStyles({
      width: `${CARD_WIDTH}px`,
      minHeight: `${CARD_HEIGHT}px`,
      backgroundColor: getActiveTypography(this.getRenderSettings()).theme.backgroundColor || templateBackgroundColor,
    });
    document.body.appendChild(exportRoot);
    return exportRoot;
  }

  private setButtonLabel(button: HTMLButtonElement | null, text: string): void {
    if (!button) return;
    const labelEl = button.querySelector('.smart-red-menu-item-title') as HTMLElement | null;
    if (labelEl) {
      labelEl.textContent = text;
    } else {
      button.textContent = text;
    }
  }

  private async withButtonState(
    button: HTMLButtonElement | null,
    loadingText: string,
    task: () => Promise<void>
  ): Promise<void> {
    const labelEl = button?.querySelector('.smart-red-menu-item-title') as HTMLElement | null;
    const originalText = (labelEl ?? button)?.textContent ?? '';
    this.exportInFlight = true;
    if (button) {
      button.disabled = true;
      button.addClass('is-loading');
      this.setButtonLabel(button, loadingText);
    }
    try {
      await task();
    } finally {
      this.exportInFlight = false;
      if (button) {
        button.disabled = false;
        button.removeClass('is-loading');
        this.setButtonLabel(button, originalText);
      }
    }
  }

  private formatExportPageLabel(pageIndex: number, hasCover: boolean): string {
    if (pageIndex < 0) return 'ZIP 打包';
    if (hasCover) {
      return pageIndex === 0 ? '封面' : `第 ${pageIndex} 页`;
    }
    return `第 ${pageIndex + 1} 页`;
  }

  private formatExportErrorReason(reason: ExportErrorReason): string {
    switch (reason) {
      case 'renderer_null':
        return '渲染器未能生成图片';
      case 'empty_png':
        return '生成的 PNG 为空';
      case 'invalid_mime':
        return '输出格式不是 PNG';
      case 'blank_png':
        return '生成的图片为空白';
      case 'zip_failed':
        return 'ZIP 打包失败';
    }
  }

  private formatExportErrorMessage(
    action: ExportActionKind,
    err: unknown,
    hasCover: boolean,
    fallbackPageIndex: number
  ): string {
    const actionLabel =
      action === 'copy' ? '复制失败' : action === 'zip' ? 'ZIP 导出失败' : 'PNG 导出失败';
    if (err instanceof ExportPageError) {
      const reasonText = this.formatExportErrorReason(err.reason);
      if (err.reason === 'zip_failed') {
        return `${actionLabel}：${reasonText}`;
      }
      const pageLabel = this.formatExportPageLabel(err.pageIndex, hasCover);
      return `${actionLabel}（${pageLabel}）：${reasonText}`;
    }
    const pageLabel = this.formatExportPageLabel(fallbackPageIndex, hasCover);
    const detail = err instanceof Error && err.message ? err.message : '未知错误';
    return action === 'copy'
      ? `${actionLabel}（${pageLabel}）：${detail}，可重试或改用 PNG 导出`
      : `${actionLabel}（${pageLabel}）：${detail}`;
  }

  private setExportProgress(action: ExportActionKind, message: string): void {
    this.exportStatus = { kind: 'progress', action, message };
    this.lastExportRetry = null;
    this.renderExportStatus();
  }

  private setExportError(
    action: ExportActionKind,
    message: string,
    retry: () => Promise<void>
  ): void {
    this.exportStatus = { kind: 'error', action, message };
    this.lastExportRetry = retry;
    this.renderExportStatus();
  }

  private clearExportStatus(): void {
    this.exportStatus = null;
    this.lastExportRetry = null;
    this.renderExportStatus();
  }

  private async retryLastExport(): Promise<void> {
    if (this.exportInFlight || !this.lastExportRetry) return;
    const retry = this.lastExportRetry;
    await retry();
  }

  private renderExportStatus(): void {
    if (!this.exportStatusEl) return;
    this.exportStatusEl.empty();
    if (!this.exportStatus) {
      this.exportStatusEl.hidden = true;
      this.exportStatusEl.removeClass('is-progress');
      this.exportStatusEl.removeClass('is-error');
      return;
    }

    this.exportStatusEl.hidden = false;
    this.exportStatusEl.toggleClass('is-progress', this.exportStatus.kind === 'progress');
    this.exportStatusEl.toggleClass('is-error', this.exportStatus.kind === 'error');
    this.exportStatusEl.createSpan({
      cls: 'smart-red-export-status-text',
      text: this.exportStatus.message,
      attr: { title: this.exportStatus.message },
    });

    if (this.exportStatus.kind === 'error') {
      const actions = this.exportStatusEl.createDiv({ cls: 'smart-red-export-status-actions' });
      if (this.lastExportRetry) {
        const retryBtn = actions.createEl('button', {
          cls: 'smart-red-export-retry-btn',
          text: '重试',
          attr: { type: 'button' },
        });
        retryBtn.addEventListener('click', () => {
          void this.retryLastExport();
        });
      }
      const dismissBtn = actions.createEl('button', {
        cls: 'smart-red-export-dismiss-btn',
        text: '×',
        attr: { type: 'button', 'aria-label': '关闭提示', title: '关闭提示' },
      });
      dismissBtn.addEventListener('click', () => this.clearExportStatus());
    }
  }

  private currentPageFileName(page: PageModel): string {
    return page.kind === 'cover'
      ? coverFileName(this.documentTitle)
      : pageFileName(page.decision.pageIndex, this.documentTitle);
  }

  private async copyCurrentPage(): Promise<void> {
    await this.withButtonState(this.copyBtn, '复制中', async () => {
      const pages = this.getPages();
      const page = this.currentPage();
      if (!page) {
        this.showNotice('没有可复制的页面');
        return;
      }

      const hasCover = pages[0]?.kind === 'cover';
      const pageIndex = this.currentPageIndex;
      const pageLabel = this.formatExportPageLabel(pageIndex, hasCover);
      this.setExportProgress('copy', `复制中（${pageLabel}）...`);

      const template = getTemplate(this.getRenderSettings().template);
      const exportRoot = this.createExportRoot('smart-red-export-root', template.backgroundColor);

      try {
        const card = this.createExportCard(exportRoot, page, template);
        const blob = await this.exporter.renderToBlob(card, pageIndex);
        await copyPngBlobToClipboard(blob);
        this.clearExportStatus();
        this.showNotice('已复制当前页图片');
      } catch (err) {
        console.error('Smart RED: copy failed', err);
        const message = this.formatExportErrorMessage('copy', err, hasCover, pageIndex);
        this.setExportError('copy', message, () => this.copyCurrentPage());
        this.showNotice(message);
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
    await this.withButtonState(this.pngBtn, '导出中', async () => {
      const pages = this.getPages();
      const page = this.currentPage();
      if (!page) {
        this.showNotice('没有可导出的页面');
        return;
      }

      const hasCover = pages[0]?.kind === 'cover';
      const pageIndex = this.currentPageIndex;
      const pageLabel = this.formatExportPageLabel(pageIndex, hasCover);
      this.setExportProgress('png', `导出中（${pageLabel}）...`);

      const template = getTemplate(this.getRenderSettings().template);
      const exportRoot = this.createExportRoot('smart-red-export-root', template.backgroundColor);

      try {
        const card = this.createExportCard(exportRoot, page, template);
        const blob = await this.exporter.renderToBlob(card, pageIndex);
        this.downloadBlob(blob, this.currentPageFileName(page));
        this.clearExportStatus();
        this.showNotice('PNG 已导出');
      } catch (err) {
        console.error('Smart RED: export failed', err);
        const message = this.formatExportErrorMessage('png', err, hasCover, pageIndex);
        this.setExportError('png', message, () => this.exportCurrentPage());
        this.showNotice(message);
      } finally {
        exportRoot.remove();
      }
    });
  }

  private async exportAllPages(): Promise<void> {
    await this.withButtonState(this.zipBtn, '导出中', async () => {
      const pages = this.getPages();
      if (pages.length === 0) {
        this.showNotice('没有可导出的页面');
        return;
      }

      const template = getTemplate(this.getRenderSettings().template);
      const exportRoot = this.createExportRoot('smart-red-export-batch', template.backgroundColor);
      const hasCover = pages[0]?.kind === 'cover';

      try {
        const containers = pages.map((page) => this.createExportCard(exportRoot, page, template));
        const onProgress = (progress: ExportProgressEvent) => {
          if (progress.stage === 'zipping') {
            const label = `打包中 ${progress.total}/${progress.total}`;
            this.setButtonLabel(this.zipBtn, label);
            this.setExportProgress('zip', `${label}...`);
            return;
          }
          const step = progress.stage === 'rendering' ? progress.pageIndex + 1 : progress.completed;
          const label = `导出中 ${step}/${progress.total}`;
          const pageLabel = this.formatExportPageLabel(progress.pageIndex, hasCover);
          this.setButtonLabel(this.zipBtn, label);
          this.setExportProgress('zip', `${label}（${pageLabel}）`);
        };

        const blob = await this.exporter.exportAllPages(
          containers,
          this.documentTitle,
          hasCover,
          onProgress
        );
        this.downloadBlob(blob, `${sanitizeFileName(this.documentTitle)}.zip`);
        this.clearExportStatus();
        this.showNotice('ZIP 已导出');
      } catch (err) {
        console.error('Smart RED: export failed', err);
        const message = this.formatExportErrorMessage('zip', err, hasCover, 0);
        this.setExportError('zip', message, () => this.exportAllPages());
        this.showNotice(message);
      } finally {
        exportRoot.remove();
      }
    });
  }

  private downloadBlob(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const link = createEl('a');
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
      this.navIndicator.textContent = `第 ${current} / ${total} 页`;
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
    this.frontmatterMatchedPreset = null;
    this.currentPageIndex = 0;
    this.currentPageEl = null;
    if (this.previewContainer) {
      this.previewContainer.empty();
      this.emptyStateEl = this.previewContainer.createDiv({
        cls: 'smart-red-empty',
        text: message,
      });
    }
    this.updateFilmstrip();
    this.updateCanvasArrows();
    this.updateNavIndicator();
  }
}
