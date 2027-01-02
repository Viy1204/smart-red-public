import { BlockType, FrontmatterMeta, SemanticBlock } from './types';
import { deriveSemanticTokens, SemanticPaletteTokens, templateTone } from './palettes';
import { Template } from './templates/types';
import { escapeHtml, resolveCalloutMeta, stripInlineMarkdown } from './templates/blocks';
import { tokenizeInlineMath, unescapeDollarSigns } from './inline-math';
import { sanitizeSvgForWeChat, type InlineMathMap } from './math-mermaid-renderer';

export type WeChatDividerMode = 'ignore' | 'hairline';
export interface WeChatSettings { dividerMode: WeChatDividerMode; darkPreview: boolean; baseFontSize: number; appendReferences: boolean; }
export interface WeChatReference { index: number; label: string; url: string; }
export interface WeChatLocalImageNotice { rawSrc: string; fileName: string; alt: string; }
export interface WeChatRenderedDiagramNotice { kind: 'math' | 'mermaid'; index: number; fileName: string; width?: number; height?: number; }
export interface WeChatRenderErrorNotice { kind: 'math' | 'mermaid' | 'inline-math'; source: string; message: string; }
export interface WeChatAuditReport { hasStyleTag: boolean; hasClassAttr: boolean; hasCssVar: boolean; hasUnsafeLocalSrc: boolean; dividerCount: number; references: WeChatReference[]; localImages: WeChatLocalImageNotice[]; renderedDiagrams: WeChatRenderedDiagramNotice[]; renderErrors: WeChatRenderErrorNotice[]; codeSpaceProtectedCount: number; }
export interface WeChatCompileInput { title: string; blocks: SemanticBlock[]; meta?: FrontmatterMeta; template: Template; tokens: SemanticPaletteTokens; options: WeChatSettings; resolvePreviewImageSrc?: (rawSrc: string) => string; }
export interface WeChatCompileResult { html: string; previewHtml: string; plainText: string; audit: WeChatAuditReport; }

type RenderedPart = string | { html: string; preview: string };

function isWeChatHost(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 'mp.weixin.qq.com' || host.endsWith('.mp.weixin.qq.com');
  } catch {
    return false;
  }
}

const decodeAmp = (value: string): string => value.replace(/&amp;/g, '&');

export function compileWeChatArticle(input: WeChatCompileInput): WeChatCompileResult {
  let t = input.tokens;
  let bodyColor = t.body === '#000000' ? '#2c2c2c' : t.body;
  let headingColor = t.heading === '#000000' ? '#2c2c2c' : t.heading;
  const fs = Math.min(18, Math.max(14, input.options.baseFontSize || 15));
  const refs: WeChatReference[] = [];
  const localImages: WeChatLocalImageNotice[] = [];
  const renderedDiagrams: WeChatRenderedDiagramNotice[] = [];
  const renderErrors: WeChatRenderErrorNotice[] = [];
  let dividerCount = 0;
  let codeSpaceProtectedCount = 0;
  let trackMetrics = true;

  const link = (label: string, url: string): string => {
    const rawLabel = decodeAmp(label);
    const rawUrl = decodeAmp(url);
    if (isWeChatHost(rawUrl)) {
      return `<a href="${escapeHtml(rawUrl)}" style="color:${t.accent};text-decoration:underline;">${escapeHtml(rawLabel)}</a>`;
    }
    let ref = refs.find((item) => item.url === rawUrl);
    if (!ref && trackMetrics) {
      ref = { index: refs.length + 1, label: rawLabel, url: rawUrl };
      refs.push(ref);
    }
    if (!ref) return escapeHtml(rawLabel);
    return `<span style="color:${t.accent};border-bottom:1px solid ${t.accentSoft};">${escapeHtml(rawLabel)}</span><sup style="color:${t.accent};font-size:11px;line-height:0;">[${ref.index}]</sup>`;
  };

  const inline = (source: string, inlineMath?: InlineMathMap): string => {
    const placeholders: string[] = [];
    const sentinel = String.fromCharCode(0);
    const hold = (value: string) => { const token = `${sentinel}T${placeholders.length}${sentinel}`; placeholders.push(value); return token; };
    let value = '';
    for (const part of tokenizeInlineMath(source)) {
      if (part.type === 'code') {
        const inner = part.value.replace(/^`+|`+$/g, '');
        value += hold(`<code style="font-family:Menlo,Monaco,Consolas,monospace;font-size:0.88em;padding:2px 5px;background-color:${t.surface};color:${t.accent};border-radius:3px;">${escapeHtml(inner)}</code>`);
      } else if (part.type === 'math') {
        const pre = inlineMath?.[part.value];
        if (pre?.svg) {
          const cleanSvg = sanitizeSvgForWeChat(pre.svg, bodyColor, pre.verticalAlign);
          const va = pre.verticalAlign ? `vertical-align:${escapeHtml(pre.verticalAlign)};` : 'vertical-align:middle;';
          value += hold(`<span style="display:inline-block;${va}margin:0 2px;line-height:1;">${cleanSvg}</span>`);
        } else if (pre?.error) {
          if (trackMetrics) {
            renderErrors.push({ kind: 'inline-math', source: part.value, message: pre.error });
          }
          value += hold(`<code style="font-family:Menlo,Monaco,Consolas,monospace;font-size:0.88em;padding:2px 5px;background-color:${t.surface};color:${t.accent};border:1px dashed ${t.accent};border-radius:3px;">$${escapeHtml(part.value)}$</code>`);
        } else {
          value += hold(`<span style="font-family:Georgia,serif;font-style:italic;color:${bodyColor};">${escapeHtml(part.value)}</span>`);
        }
      } else {
        value += escapeHtml(unescapeDollarSigns(part.value));
      }
    }
    value = value.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, (_m, label: string, url: string) => hold(link(label, url)));
    value = value.replace(/https?:\/\/[^\s<)]+/g, (url) => {
      const trailing = url.match(/[.,;:!?)]*$/)?.[0] || '';
      const clean = trailing ? url.slice(0, -trailing.length) : url;
      return hold(link(clean, clean)) + trailing;
    });
    value = value.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, target: string, alias?: string) => `<span style="color:${t.accent};border-bottom:1px dashed ${t.accentSoft};">${alias || target}</span>`);
    value = value.replace(/==([^=]+)==/g, `<span style="background-color:${t.highlight};color:inherit;padding:1px 4px;border-radius:3px;">$1</span>`);
    value = value.replace(/\*\*([^*]+)\*\*/g, (_m, text: string) => { const match = text.match(/^(.*?)([，。！？；：、])$/); return `<strong style="font-weight:700;color:${t.bold || bodyColor};">${match ? match[1] : text}</strong>${match ? match[2] : ''}`; });
    value = value.replace(/~~([^~]+)~~/g, `<del style="color:${t.muted};text-decoration:line-through;">$1</del>`);
    value = value.replace(/\*([^*]+)\*/g, `<em style="font-style:italic;color:${t.muted};">$1</em>`);
    const placeholderRe = new RegExp(`${sentinel}T(\\d+)${sentinel}`, 'g');
    return value.replace(placeholderRe, (_m, index: string) => placeholders[Number(index)]);
  };

  const renderMathOrMermaid = (block: SemanticBlock, kind: 'math' | 'mermaid'): string => {
    const renderedPng = typeof block.metadata?.renderedPng === 'string' ? block.metadata.renderedPng : '';
    const renderedSvg = typeof block.metadata?.renderedSvg === 'string' ? block.metadata.renderedSvg : '';
    const renderError = typeof block.metadata?.renderError === 'string' ? block.metadata.renderError : '';
    const naturalWidth = typeof block.metadata?.naturalWidth === 'number' ? block.metadata.naturalWidth : undefined;
    const naturalHeight = typeof block.metadata?.naturalHeight === 'number' ? block.metadata.naturalHeight : undefined;

    if (renderedPng && !renderError) {
      const idx = renderedDiagrams.length + 1;
      const fileName = `${kind === 'math' ? 'formula' : 'mermaid'}-${String(idx).padStart(2, '0')}.png`;
      if (trackMetrics) {
        renderedDiagrams.push({ kind, index: idx, fileName, width: naturalWidth, height: naturalHeight });
      }
      const widthStyle = kind === 'math' && naturalWidth ? `width:${Math.min(naturalWidth, 600)}px;max-width:100%;` : 'max-width:100%;';
      const alt = kind === 'math' ? '数学公式' : 'Mermaid 图表';
      return `<section style="margin:18px 0;text-align:center;"><img src="${escapeHtml(renderedPng)}" alt="${alt}" style="${widthStyle}height:auto;display:block;margin:0 auto;border-radius:4px;" /></section>`;
    }

    if (renderedSvg && !renderError) {
      const cleanSvg = sanitizeSvgForWeChat(renderedSvg, bodyColor);
      return `<section style="margin:18px 0;text-align:center;overflow-x:auto;">${cleanSvg}</section>`;
    }

    const message = renderError || (kind === 'math' ? '公式未能渲染' : 'Mermaid 图表未能渲染');
    if (trackMetrics) {
      renderErrors.push({ kind, source: block.content, message });
    }
    const badge = kind === 'math' ? '数学公式渲染失败' : 'Mermaid 图表渲染失败';
    return `<section style="margin:18px 0;padding:12px 14px;border:1px dashed ${t.accent};border-radius:6px;background-color:${t.surface};color:${bodyColor};"><p style="margin:0 0 6px 0;font-size:12px;font-weight:700;color:${t.accent};">${badge}：${escapeHtml(message)}</p><pre style="margin:0;overflow-x:auto;white-space:pre-wrap;font-family:Menlo,Monaco,Consolas,monospace;font-size:13px;line-height:1.5;color:${bodyColor};"><code>${escapeHtml(block.content)}</code></pre></section>`;
  };

  const render = (block: SemanticBlock): RenderedPart => {
    const content = block.content;
    const inlineMath = block.metadata?.inlineMath as InlineMathMap | undefined;
    switch (block.type) {
      case BlockType.Heading: { const level = Math.min(6, Math.max(1, Number(block.metadata?.level) || 2)); const size = fs + (level === 1 ? 7 : level === 2 ? 4 : level === 3 ? 2 : 1); const extra = level === 2 ? `border-left:3px solid ${t.accent};padding-left:10px;` : level === 3 ? `border-bottom:2px solid ${t.accentSoft};padding-bottom:4px;` : ''; return `<h${level} style="font-size:${size}px;line-height:1.4;color:${level === 1 ? t.h1 : level === 2 ? t.h2 : level === 3 ? t.h3 : headingColor};${extra}margin:20px 0 12px 0;">${inline(content, inlineMath)}</h${level}>`; }
      case BlockType.Paragraph: return `<p style="font-size:${fs}px;line-height:1.8;color:${bodyColor};margin:0 0 16px 0;letter-spacing:0.02em;">${inline(content, inlineMath).replace(/\n/g, '<br />')}</p>`;
      case BlockType.Blockquote: return `<section style="margin:16px 0;padding:14px 16px;border-left:3px solid ${t.accent};background-color:${t.surface};color:${t.muted};">${inline(content, inlineMath)}</section>`;
      case BlockType.CodeBlock: { const lines = escapeHtml(content).replace(/\t/g, '    ').split('\n').map((line) => line.replace(/^ +/g, (spaces) => { if (trackMetrics) codeSpaceProtectedCount += spaces.length; return '&nbsp;'.repeat(spaces.length); }).replace(/ {2,}/g, (spaces) => { if (trackMetrics) codeSpaceProtectedCount += spaces.length; return '&nbsp;'.repeat(spaces.length); })); return `<section style="margin:16px 0;"><pre style="margin:0;padding:14px 16px;overflow-x:auto;white-space:pre;font-family:Menlo,Monaco,Consolas,monospace;font-size:13px;line-height:1.6;background-color:${t.codeBg};color:${t.codeText};border-radius:6px;"><code>${lines.join('<br />')}</code></pre></section>`; }
      case BlockType.MathBlock: return renderMathOrMermaid(block, 'math');
      case BlockType.Mermaid: return renderMathOrMermaid(block, 'mermaid');
      case BlockType.List: { const ordered = /^\s*\d+\./m.test(content); const items = content.split('\n').filter(Boolean).map((item) => item.replace(/^\s*([-*+]\s+|\d+\.\s+)/, '')); return `<section style="margin:12px 0 16px 0;">${items.map((item, index) => `<p style="margin:0 0 6px 0;color:${bodyColor};line-height:1.75;"><span style="color:${t.accent};font-weight:700;">${ordered ? `${index + 1}.` : '•'}</span> ${inline(item, inlineMath)}</p>`).join('')}</section>`; }
      case BlockType.Table: { const rows = content.split('\n').filter((line) => !/^\s*\|?[\s:-]+\|[\s|:-]*$/.test(line)); const cells = (row: string) => row.split('|').filter(Boolean).map((cell) => cell.trim()); return `<section style="overflow-x:auto;margin:16px 0;"><table style="width:100%;border-collapse:collapse;"><thead><tr>${(cells(rows[0] || '')).map((cell) => `<th style="border:1px solid ${t.rule};padding:8px;text-align:left;background-color:${t.surface};color:${headingColor};font-weight:700;">${inline(cell, inlineMath)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map((row) => `<tr>${cells(row).map((cell) => `<td style="border:1px solid ${t.rule};padding:8px;color:${bodyColor};">${inline(cell, inlineMath)}</td>`).join('')}</tr>`).join('')}</tbody></table></section>`; }
      case BlockType.HorizontalRule: if (trackMetrics) dividerCount += 1; return input.options.dividerMode === 'hairline' ? `<section style="border-top:1px solid ${t.rule};margin:24px 0;height:0;font-size:0;line-height:0;">&nbsp;</section>` : '';
      case BlockType.Spacer: return `<section style="height:${(Number(block.metadata?.gaps) || 1) * 12}px;font-size:0;line-height:0;">&nbsp;</section>`;
      case BlockType.Image: { const alt = String(block.metadata?.alt || ''); const src = content; const fileName = src.split(/[\\/]/).pop() || src; if (/^https?:\/\//i.test(src)) return `<section style="margin:18px 0;text-align:center;"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" style="max-width:100%;height:auto;display:block;margin:0 auto;border-radius:6px;" /></section>`; if (trackMetrics) localImages.push({ rawSrc: src, fileName, alt }); const placeholder = `<section style="margin:18px 0;padding:16px;border:1px dashed ${t.rule};border-radius:6px;background-color:${t.surface};color:${t.muted};font-size:13px;line-height:1.6;text-align:center;">[本地图片待补传：${escapeHtml(fileName)}]${alt ? `<br /><span style="font-size:12px;">${escapeHtml(alt)}</span>` : ''}</section>`; const resolved = input.resolvePreviewImageSrc?.(src) || ''; return { html: placeholder, preview: resolved ? `<section style="margin:18px 0;text-align:center;"><img src="${escapeHtml(resolved)}" alt="${escapeHtml(alt)}" style="max-width:100%;height:auto;display:block;margin:0 auto;border-radius:6px;" /><p style="margin:6px 0 0 0;font-size:12px;color:${t.muted};">本地图片 · 复制后需补传：${escapeHtml(fileName)}</p></section>` : placeholder }; }
      case BlockType.Callout: { const type = String(block.metadata?.calloutType || ''); const meta = resolveCalloutMeta(type); const title = block.metadata?.calloutTitle ? String(block.metadata.calloutTitle) : block.metadata?.title ? String(block.metadata.title) : meta.defaultTitle; const colors: Record<string, string> = { tip: '#2f9e44', warning: '#e67700', quote: '#7950f2', note: t.accent }; const color = colors[meta.kind] || t.accent; return `<section style="margin:18px 0;padding:14px 16px;border-left:4px solid ${color};background-color:${t.surface};color:${bodyColor};"><p style="margin:0 0 6px 0;font-weight:700;color:${color};">${inline(title, inlineMath)}</p><p style="margin:0;">${inline(content, inlineMath)}</p></section>`; }
      default: return `<p style="color:${bodyColor};">${inline(content, inlineMath)}</p>`;
    }
  };

  const headerNeeded = Boolean(input.meta?.series || input.meta?.subtitle || (input.title.trim() && input.blocks.find((b) => b.type !== BlockType.Spacer)?.type !== BlockType.Heading));
  const blocks = headerNeeded
    ? input.blocks.filter((block, index) => !(index === input.blocks.findIndex((candidate) => candidate.type === BlockType.Heading && Number(candidate.metadata?.level) === 1 && candidate.content.trim().length > 0) && block.type === BlockType.Heading && Number(block.metadata?.level) === 1 && block.content.trim().length > 0))
    : input.blocks;
  const rendered = blocks.map(render);
  const header = headerNeeded ? `<section style="margin:0 0 24px 0;padding:0 0 14px 0;border-bottom:1px solid ${t.rule};">${input.meta?.series ? `<p style="margin:0 0 6px 0;color:${t.accent};font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;">${escapeHtml(input.meta.series)}</p>` : ''}<h1 style="margin:0;color:${t.h1};font-size:${fs + 7}px;line-height:1.3;">${inline(input.title)}</h1>${input.meta?.subtitle ? `<p style="margin:6px 0 0 0;color:${t.muted};">${inline(input.meta.subtitle)}</p>` : ''}</section>` : '';
  const renderReferences = () => input.options.appendReferences !== false && refs.length ? `<section style="margin:24px 0 0 0;border-top:1px solid ${t.rule};padding-top:12px;color:${bodyColor};"><p style="font-weight:700;color:${headingColor};">参考链接</p>${refs.map((r) => `<p style="margin:4px 0;">[${r.index}] ${escapeHtml(r.label)}: ${escapeHtml(r.url)}</p>`).join('')}</section>` : '';
  const partHtml = (part: RenderedPart, preview: boolean): string => typeof part === 'string' ? part : (preview ? part.preview : part.html);
  const body = header + rendered.map((part) => partHtml(part, false)).join('') + renderReferences();
  const rootStyle = (tokens: SemanticPaletteTokens, forceTransparent = false) => `background-color:${forceTransparent || templateTone(tokens.paper) === 'light' ? 'transparent' : tokens.paper};color:${tokens.body === '#000000' ? '#2c2c2c' : tokens.body};font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;font-size:${fs}px;line-height:1.8;padding:18px 16px;word-break:break-word;`;
  const html = `<section style="${rootStyle(input.tokens)}">${body}</section>`;

  const useDarkPreview = input.options.darkPreview && templateTone(input.tokens.paper) === 'light';
  let previewHtml = html;
  {
    t = useDarkPreview
      ? deriveSemanticTokens({ backgroundColor: '#191919', textColor: '#e6e6e6', h1Color: '#f5f5f5', accentColor: input.tokens.accent, boldColor: '#ffffff', highlightColor: '#4a3228' }, '#191919')
      : input.tokens;
    bodyColor = t.body;
    headingColor = t.heading;
    trackMetrics = false;
    const previewRendered = blocks.map(render);
    const previewHeader = headerNeeded ? `<section style="margin:0 0 24px 0;padding:0 0 14px 0;border-bottom:1px solid ${t.rule};">${input.meta?.series ? `<p style="margin:0 0 6px 0;color:${t.accent};font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;">${escapeHtml(input.meta.series)}</p>` : ''}<h1 style="margin:0;color:${t.h1};font-size:${fs + 7}px;line-height:1.3;">${inline(input.title)}</h1>${input.meta?.subtitle ? `<p style="margin:6px 0 0 0;color:${t.muted};">${inline(input.meta.subtitle)}</p>` : ''}</section>` : '';
    previewHtml = `<section style="${rootStyle(t, useDarkPreview)}">${previewHeader}${previewRendered.map((part) => partHtml(part, true)).join('')}${renderReferences()}</section>`;
  }
  const plainText = [input.title, ...input.blocks.map((block) => stripInlineMarkdown(block.content)), ...refs.map((r) => `[${r.index}] ${r.label}: ${r.url}`)].filter(Boolean).join('\n');
  return { html, previewHtml, plainText, audit: { hasStyleTag: /<style\b/i.test(html), hasClassAttr: /\bclass=/i.test(html), hasCssVar: /var\(--/i.test(html), hasUnsafeLocalSrc: /(?:app|file):\/\//i.test(html), dividerCount, references: refs, localImages, renderedDiagrams, renderErrors, codeSpaceProtectedCount } };
}
