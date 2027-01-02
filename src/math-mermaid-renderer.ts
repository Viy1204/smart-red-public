import { finishRenderMath, loadMathJax, loadMermaid, renderMath } from 'obsidian';
import { BlockType, type SemanticBlock } from './types';
import { templateTone, type SemanticPaletteTokens } from './palettes';
import { extractInlineMathExpressions } from './inline-math';

export interface PreRenderedInlineMath {
  svg?: string;
  width?: number;
  height?: number;
  verticalAlign?: string;
  error?: string;
}

export type InlineMathMap = Record<string, PreRenderedInlineMath>;

export interface RenderedSvgResult {
  svg: string;
  width: number;
  height: number;
  verticalAlign?: string;
}

export interface RasterizedPngResult {
  dataUri: string;
  naturalWidth: number;
  naturalHeight: number;
}

export interface HostRenderAdapter {
  renderMathSvg(
    tex: string,
    display: boolean,
    color: string,
    fontSize: number
  ): Promise<RenderedSvgResult>;
  renderMermaidSvg(
    source: string,
    tokens: SemanticPaletteTokens
  ): Promise<RenderedSvgResult>;
  rasterizeSvgToPng(
    svg: string,
    width: number,
    height: number,
    pixelRatio: number,
    backgroundColor?: string
  ): Promise<RasterizedPngResult>;
}

export interface MathMermaidRenderOptions {
  tokens: SemanticPaletteTokens;
  pixelRatio: number;
  fontSize: number;
  mode: 'xhs' | 'wechat';
  timeoutMs?: number;
}

interface CachedBlockAsset {
  pngDataUri?: string;
  svg?: string;
  naturalWidth?: number;
  naturalHeight?: number;
  error?: string;
}

const DEFAULT_TIMEOUT_MS = 5000;
const MAX_CACHE_ENTRIES = 256;
const EX_TO_PX_RATIO = 0.5;

let mermaidRenderCounter = 0;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  if (timeoutMs <= 0) return promise;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function parseSvgLengthPx(raw: string | null | undefined, fontSize: number): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^([0-9]+(?:\.[0-9]+)?)(px|ex|em|pt)?$/i);
  if (!match) return null;
  const value = parseFloat(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = (match[2] || 'px').toLowerCase();
  if (unit === 'ex') return value * fontSize * EX_TO_PX_RATIO;
  if (unit === 'em') return value * fontSize;
  if (unit === 'pt') return value * (96 / 72);
  return value;
}

function extractSvgDimensions(
  svgEl: SVGElement | Element,
  fontSize: number
): { width: number; height: number } {
  const rawW = svgEl.getAttribute('width');
  const rawH = svgEl.getAttribute('height');
  const parsedW = parseSvgLengthPx(rawW, fontSize);
  const parsedH = parseSvgLengthPx(rawH, fontSize);
  if (parsedW && parsedH) {
    return { width: Math.max(1, Math.round(parsedW)), height: Math.max(1, Math.round(parsedH)) };
  }

  const viewBox = svgEl.getAttribute('viewBox');
  if (viewBox) {
    const parts = viewBox
      .trim()
      .split(/[\s,]+/)
      .map((n) => parseFloat(n));
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      const vbW = parts[2];
      const vbH = parts[3];
      if (parsedW) {
        return { width: Math.max(1, Math.round(parsedW)), height: Math.max(1, Math.round((parsedW * vbH) / vbW)) };
      }
      if (parsedH) {
        return { width: Math.max(1, Math.round((parsedH * vbW) / vbH)), height: Math.max(1, Math.round(parsedH)) };
      }
      if (vbW > 2000 && vbH > 400 && svgEl.querySelector('[data-mml-node]')) {
        const scale = fontSize / 1000;
        return {
          width: Math.max(1, Math.round(vbW * scale)),
          height: Math.max(1, Math.round(vbH * scale)),
        };
      }
      return { width: Math.max(1, Math.round(vbW)), height: Math.max(1, Math.round(vbH)) };
    }
  }

  return { width: Math.max(1, Math.round(parsedW || 320)), height: Math.max(1, Math.round(parsedH || 120)) };
}

function extractVerticalAlign(svgEl: Element): string | undefined {
  const style = svgEl.getAttribute('style') || '';
  const match = style.match(/vertical-align\s*:\s*([^;]+)/i);
  return match ? match[1].trim() : undefined;
}

export function sanitizeSvgForWeChat(svg: string, inkColor: string, verticalAlign?: string): string {
  let clean = svg
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/\s+class\s*=\s*"[^"]*"/gi, '')
    .replace(/\s+class\s*=\s*'[^']*'/gi, '')
    .replace(/var\(--[^)]+\)/gi, inkColor)
    .replace(/currentColor/gi, inkColor);

  if (/<svg\b(?![^>]*\bxmlns=)/i.test(clean)) {
    clean = clean.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  clean = clean.replace(/<svg\b([^>]*)>/i, (_match, attrs: string) => {
    const vaRule = verticalAlign ? `vertical-align:${verticalAlign};` : '';
    const extraStyle = `color:${inkColor};fill:${inkColor};display:inline-block;max-width:100%;${vaRule}`;
    if (/\bstyle\s*=\s*"([^"]*)"/i.test(attrs)) {
      const updatedAttrs = attrs.replace(/\bstyle\s*=\s*"([^"]*)"/i, (_m, existing: string) => {
        const cleanedExisting = existing
          .replace(/vertical-align\s*:[^;]*;?/gi, '')
          .replace(/color\s*:[^;]*;?/gi, '')
          .trim();
        const prefix = cleanedExisting ? (cleanedExisting.endsWith(';') ? cleanedExisting : `${cleanedExisting};`) : '';
        return `style="${prefix}${extraStyle}"`;
      });
      return `<svg${updatedAttrs}>`;
    }
    return `<svg${attrs} style="${extraStyle}">`;
  });

  return clean;
}

function getSvgMarkupWithDimensions(
  svgEl: Element,
  width: number,
  height: number,
  inkColor?: string,
  verticalAlign?: string
): string {
  const clone = svgEl.cloneNode(true) as Element;
  if (!clone.getAttribute('xmlns')) {
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  }
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  const raw = typeof XMLSerializer !== 'undefined'
    ? new XMLSerializer().serializeToString(clone)
    : clone.outerHTML;
  return inkColor ? sanitizeSvgForWeChat(raw, inkColor, verticalAlign) : raw;
}

interface ObsidianMathJaxGlobal {
  tex2svg?: (tex: string, options?: { display?: boolean }) => HTMLElement;
  tex2svgPromise?: (tex: string, options?: { display?: boolean }) => Promise<HTMLElement>;
}

function checkMathJaxErrors(container: Element): string | null {
  const merror =
    container.querySelector('[data-mml-node="merror"]') ||
    container.querySelector('mjx-merror') ||
    container.querySelector('.mjx-merror');
  if (merror) {
    const msg = (merror.textContent || 'Invalid LaTeX syntax').trim();
    return msg || 'Invalid LaTeX syntax';
  }
  return null;
}

async function defaultRenderMathSvg(
  tex: string,
  display: boolean,
  color: string,
  fontSize: number
): Promise<RenderedSvgResult> {
  const trimmed = tex.trim();
  if (!trimmed) {
    throw new Error('Empty LaTeX expression');
  }

  if (typeof loadMathJax === 'function') {
    await loadMathJax();
  }

  const mathJax = (globalThis as typeof globalThis & { MathJax?: ObsidianMathJaxGlobal }).MathJax;
  let container: Element | null = null;

  if (mathJax?.tex2svgPromise) {
    container = await mathJax.tex2svgPromise(trimmed, { display });
  } else if (mathJax?.tex2svg) {
    container = mathJax.tex2svg(trimmed, { display });
  } else if (typeof renderMath === 'function') {
    container = renderMath(trimmed, display);
    if (typeof finishRenderMath === 'function') {
      await finishRenderMath();
    }
  } else {
    throw new Error('Obsidian MathJax API is unavailable');
  }

  if (!container) {
    throw new Error('MathJax returned empty output');
  }

  const errorText = checkMathJaxErrors(container);
  if (errorText) {
    throw new Error(errorText);
  }

  const svgEl = container.tagName?.toLowerCase() === 'svg'
    ? container
    : container.querySelector('svg');
  if (!svgEl) {
    throw new Error('MathJax did not produce an SVG element');
  }

  const { width, height } = extractSvgDimensions(svgEl, fontSize);
  const verticalAlign = extractVerticalAlign(svgEl);
  const svg = getSvgMarkupWithDimensions(svgEl, width, height, color, verticalAlign);
  return { svg, width, height, verticalAlign };
}

async function defaultRenderMermaidSvg(
  source: string,
  tokens: SemanticPaletteTokens
): Promise<RenderedSvgResult> {
  const trimmed = source.trim();
  if (!trimmed) {
    throw new Error('Empty Mermaid diagram');
  }

  if (typeof loadMermaid !== 'function') {
    throw new Error('Obsidian Mermaid API is unavailable');
  }

  const mermaid = await loadMermaid();
  if (!mermaid || typeof mermaid.render !== 'function') {
    throw new Error('Obsidian Mermaid renderer is unavailable');
  }

  const isDark = templateTone(tokens.paper) === 'dark';
  if (typeof mermaid.initialize === 'function') {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      themeVariables: {
        darkMode: isDark,
        background: tokens.paper,
        primaryColor: tokens.surface,
        primaryTextColor: tokens.body,
        primaryBorderColor: tokens.accent,
        secondaryColor: tokens.paper,
        secondaryTextColor: tokens.body,
        secondaryBorderColor: tokens.rule,
        tertiaryColor: tokens.surface,
        tertiaryTextColor: tokens.body,
        lineColor: tokens.muted,
        textColor: tokens.body,
        mainBkg: tokens.surface,
        nodeBorder: tokens.accent,
        clusterBkg: tokens.paper,
        clusterBorder: tokens.rule,
        fontFamily: "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif",
      },
    });
  }

  mermaidRenderCounter += 1;
  const renderId = `smart-red-mermaid-${mermaidRenderCounter}`;
  let rawSvg = '';
  try {
    const out = await mermaid.render(renderId, trimmed);
    rawSvg = typeof out === 'string' ? out : (out?.svg || '');
  } finally {
    if (typeof document !== 'undefined') {
      document.getElementById(`d${renderId}`)?.remove();
    }
  }

  if (!rawSvg || /aria-roledescription\s*=\s*"error"/i.test(rawSvg) || /Syntax error in text/i.test(rawSvg)) {
    throw new Error('Invalid Mermaid syntax');
  }

  let width = 640;
  let height = 360;
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(rawSvg, 'image/svg+xml');
    const svgEl = doc.querySelector('svg');
    if (svgEl) {
      const dims = extractSvgDimensions(svgEl, 16);
      width = dims.width;
      height = dims.height;
      rawSvg = getSvgMarkupWithDimensions(svgEl, width, height);
    }
  }

  return { svg: rawSvg, width, height };
}

async function defaultRasterizeSvgToPng(
  svg: string,
  width: number,
  height: number,
  pixelRatio: number,
  backgroundColor?: string
): Promise<RasterizedPngResult> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('Canvas rasterization requires a browser DOM');
  }

  const ratio = Math.max(1, Math.min(4, pixelRatio || 2));
  const logicalWidth = Math.max(1, Math.round(width));
  const logicalHeight = Math.max(1, Math.round(height));

  const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    const timer = setTimeout(() => reject(new Error('SVG image load timed out')), 4000);
    image.onload = () => {
      clearTimeout(timer);
      resolve(image);
    };
    image.onerror = () => {
      clearTimeout(timer);
      reject(new Error('Failed to load SVG into Image for PNG rasterization'));
    };
    image.src = encoded;
  });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(logicalWidth * ratio));
  canvas.height = Math.max(1, Math.round(logicalHeight * ratio));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to acquire 2D canvas context');
  }

  if (backgroundColor && backgroundColor !== 'transparent') {
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  ctx.scale(ratio, ratio);
  ctx.drawImage(img, 0, 0, logicalWidth, logicalHeight);
  const dataUri = canvas.toDataURL('image/png');
  if (!dataUri.startsWith('data:image/png')) {
    throw new Error('Canvas did not return a PNG data URI');
  }

  return {
    dataUri,
    naturalWidth: logicalWidth,
    naturalHeight: logicalHeight,
  };
}

export const defaultHostRenderAdapter: HostRenderAdapter = {
  renderMathSvg: defaultRenderMathSvg,
  renderMermaidSvg: defaultRenderMermaidSvg,
  rasterizeSvgToPng: defaultRasterizeSvgToPng,
};

function buildThemeSignature(tokens: SemanticPaletteTokens): string {
  return [
    tokens.paper,
    tokens.body,
    tokens.heading,
    tokens.accent,
    tokens.surface,
    tokens.muted,
    tokens.rule,
  ].join('|');
}

function collectBlockInlineSources(block: SemanticBlock): string[] {
  const sources: string[] = [];
  switch (block.type) {
    case BlockType.Paragraph:
    case BlockType.Heading:
    case BlockType.Blockquote:
    case BlockType.List:
    case BlockType.Table:
      sources.push(block.content);
      break;
    case BlockType.Callout:
      sources.push(block.content);
      if (typeof block.metadata?.title === 'string' && block.metadata.title) {
        sources.push(block.metadata.title);
      }
      if (typeof block.metadata?.calloutTitle === 'string' && block.metadata.calloutTitle) {
        sources.push(block.metadata.calloutTitle);
      }
      break;
    default:
      break;
  }
  return sources;
}

export class MathMermaidRenderer {
  private adapter: HostRenderAdapter;
  private blockCache = new Map<string, CachedBlockAsset>();
  private inlineCache = new Map<string, PreRenderedInlineMath>();

  constructor(adapter: HostRenderAdapter = defaultHostRenderAdapter) {
    this.adapter = adapter;
  }

  clearCache(): void {
    this.blockCache.clear();
    this.inlineCache.clear();
  }

  getCacheStats(): { blockEntries: number; inlineEntries: number } {
    return {
      blockEntries: this.blockCache.size,
      inlineEntries: this.inlineCache.size,
    };
  }

  private setBounded<V>(map: Map<string, V>, key: string, value: V): void {
    if (map.size >= MAX_CACHE_ENTRIES) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
    map.set(key, value);
  }

  async renderInlineExpression(
    expr: string,
    options: MathMermaidRenderOptions
  ): Promise<PreRenderedInlineMath> {
    const inkColor =
      options.mode === 'wechat' && options.tokens.body === '#000000'
        ? '#2c2c2c'
        : options.tokens.body;
    const key = `inline|${expr}|${inkColor}|${options.fontSize}`;
    const cached = this.inlineCache.get(key);
    if (cached) return cached;

    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    try {
      const rendered = await withTimeout(
        this.adapter.renderMathSvg(expr, false, inkColor, options.fontSize),
        timeoutMs,
        'Inline math render'
      );
      const entry: PreRenderedInlineMath = {
        svg: sanitizeSvgForWeChat(rendered.svg, inkColor, rendered.verticalAlign),
        width: rendered.width,
        height: rendered.height,
        verticalAlign: rendered.verticalAlign,
      };
      this.setBounded(this.inlineCache, key, entry);
      return entry;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const entry: PreRenderedInlineMath = { error: message };
      this.setBounded(this.inlineCache, key, entry);
      return entry;
    }
  }

  async renderDisplayMathBlock(
    block: SemanticBlock,
    options: MathMermaidRenderOptions
  ): Promise<SemanticBlock> {
    if (block.metadata?.unclosed === true) {
      return {
        ...block,
        metadata: {
          ...block.metadata,
          renderError: 'Unclosed $$ display math block',
        },
      };
    }

    const inkColor =
      options.mode === 'wechat' && options.tokens.body === '#000000'
        ? '#2c2c2c'
        : options.tokens.body;
    const themeSig = buildThemeSignature(options.tokens);
    const displayFontSize = Math.round(options.fontSize * 1.15);
    const key = `math|${block.content}|${themeSig}|${displayFontSize}|${options.pixelRatio}|${options.mode}`;
    const cached = this.blockCache.get(key);
    if (cached) {
      return this.applyBlockAsset(block, cached);
    }

    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    try {
      const rendered = await withTimeout(
        this.adapter.renderMathSvg(block.content, true, inkColor, displayFontSize),
        timeoutMs,
        'Display math render'
      );
      const sanitizedSvg = sanitizeSvgForWeChat(rendered.svg, inkColor);
      let asset: CachedBlockAsset = {
        svg: sanitizedSvg,
        naturalWidth: rendered.width,
        naturalHeight: rendered.height,
      };
      try {
        const png = await withTimeout(
          this.adapter.rasterizeSvgToPng(
            sanitizedSvg,
            rendered.width,
            rendered.height,
            options.pixelRatio
          ),
          timeoutMs,
          'Display math PNG rasterization'
        );
        asset = {
          pngDataUri: png.dataUri,
          svg: sanitizedSvg,
          naturalWidth: png.naturalWidth,
          naturalHeight: png.naturalHeight,
        };
      } catch {
      }
      this.setBounded(this.blockCache, key, asset);
      return this.applyBlockAsset(block, asset);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const asset: CachedBlockAsset = { error: message };
      this.setBounded(this.blockCache, key, asset);
      return this.applyBlockAsset(block, asset);
    }
  }

  async renderMermaidBlock(
    block: SemanticBlock,
    options: MathMermaidRenderOptions
  ): Promise<SemanticBlock> {
    const themeSig = buildThemeSignature(options.tokens);
    const key = `mermaid|${block.content}|${themeSig}|${options.pixelRatio}|${options.mode}`;
    const cached = this.blockCache.get(key);
    if (cached) {
      return this.applyBlockAsset(block, cached);
    }

    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    try {
      const rendered = await withTimeout(
        this.adapter.renderMermaidSvg(block.content, options.tokens),
        timeoutMs,
        'Mermaid render'
      );
      let asset: CachedBlockAsset = {
        svg: sanitizeSvgForWeChat(rendered.svg, options.tokens.body),
        naturalWidth: rendered.width,
        naturalHeight: rendered.height,
      };
      try {
        const bg =
          options.mode === 'wechat' && templateTone(options.tokens.paper) === 'light'
            ? '#ffffff'
            : options.tokens.paper;
        const png = await withTimeout(
          this.adapter.rasterizeSvgToPng(
            rendered.svg,
            rendered.width,
            rendered.height,
            options.pixelRatio,
            bg
          ),
          timeoutMs,
          'Mermaid PNG rasterization'
        );
        asset = {
          pngDataUri: png.dataUri,
          svg: asset.svg,
          naturalWidth: png.naturalWidth,
          naturalHeight: png.naturalHeight,
        };
      } catch {
      }
      this.setBounded(this.blockCache, key, asset);
      return this.applyBlockAsset(block, asset);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const asset: CachedBlockAsset = { error: message };
      this.setBounded(this.blockCache, key, asset);
      return this.applyBlockAsset(block, asset);
    }
  }

  private applyBlockAsset(block: SemanticBlock, asset: CachedBlockAsset): SemanticBlock {
    const metadata: Record<string, unknown> = { ...block.metadata };
    if (asset.error) {
      metadata.renderError = asset.error;
      delete metadata.renderedPng;
      delete metadata.renderedSvg;
    } else {
      delete metadata.renderError;
      if (asset.pngDataUri) metadata.renderedPng = asset.pngDataUri;
      if (asset.svg) metadata.renderedSvg = asset.svg;
      if (asset.naturalWidth) metadata.naturalWidth = asset.naturalWidth;
      if (asset.naturalHeight) metadata.naturalHeight = asset.naturalHeight;
    }
    return { ...block, metadata };
  }

  async prepareBlocks(
    blocks: SemanticBlock[],
    options: MathMermaidRenderOptions
  ): Promise<SemanticBlock[]> {
    const uniqueExprs = new Set<string>();
    for (const block of blocks) {
      for (const source of collectBlockInlineSources(block)) {
        for (const expr of extractInlineMathExpressions(source)) {
          uniqueExprs.add(expr);
        }
      }
    }

    const renderedInline = new Map<string, PreRenderedInlineMath>();
    if (uniqueExprs.size > 0) {
      await Promise.all(
        Array.from(uniqueExprs).map(async (expr) => {
          renderedInline.set(expr, await this.renderInlineExpression(expr, options));
        })
      );
    }

    return Promise.all(
      blocks.map(async (block) => {
        if (block.type === BlockType.MathBlock) {
          return this.renderDisplayMathBlock(block, options);
        }
        if (block.type === BlockType.Mermaid) {
          return this.renderMermaidBlock(block, options);
        }

        const sources = collectBlockInlineSources(block);
        if (sources.length === 0) return block;

        const blockExprs = new Set<string>();
        for (const source of sources) {
          for (const expr of extractInlineMathExpressions(source)) {
            blockExprs.add(expr);
          }
        }
        if (blockExprs.size === 0) return block;

        const inlineMath: InlineMathMap = {};
        for (const expr of blockExprs) {
          const entry = renderedInline.get(expr);
          if (entry) inlineMath[expr] = entry;
        }

        return {
          ...block,
          metadata: {
            ...block.metadata,
            inlineMath,
          },
        };
      })
    );
  }
}
