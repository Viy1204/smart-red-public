import { TFile, type App } from 'obsidian';

export type CustomCssScope = 'both' | 'xhs' | 'wechat';

export interface CustomCssSettings {
  enabled: boolean;
  scope: CustomCssScope;
  inlineCss: string;
  vaultStylesheetPath: string;
}

export const DEFAULT_CUSTOM_CSS_SETTINGS: CustomCssSettings = {
  enabled: true,
  scope: 'both',
  inlineCss: '',
  vaultStylesheetPath: '',
};

export interface CssDeclaration {
  property: string;
  value: string;
}

export interface ParsedCssRule {
  selectors: string[];
  declarations: CssDeclaration[];
}

export interface SanitizedCssResult {
  css: string;
  rules: ParsedCssRule[];
  errors: string[];
  warnings: string[];
  blockedRules: string[];
  hasSyntaxError: boolean;
}

export interface VaultStylesheetLoadResult {
  css: string;
  resolvedPath: string | null;
  found: boolean;
  missingCodeBlock?: boolean;
  error?: string;
}

export const WECHAT_SUPPORTED_TAGS = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'blockquote',
  'pre',
  'code',
  'strong',
  'em',
  'a',
  'table',
  'th',
  'td',
  'img',
  'section',
]);

interface AstStyleRule {
  kind: 'rule';
  selectors: string[];
  declarations: CssDeclaration[];
}

interface AstAtRule {
  kind: 'at-rule';
  name: string;
  prelude: string;
  children?: AstNode[];
  rawBody?: string;
}

type AstNode = AstStyleRule | AstAtRule;

export function normalizeCustomCssSettings(
  raw?: Partial<CustomCssSettings> | null
): CustomCssSettings {
  const scope: CustomCssScope =
    raw?.scope === 'xhs' || raw?.scope === 'wechat' ? raw.scope : 'both';
  return {
    enabled: raw?.enabled !== false,
    scope,
    inlineCss: typeof raw?.inlineCss === 'string' ? raw.inlineCss : '',
    vaultStylesheetPath:
      typeof raw?.vaultStylesheetPath === 'string' ? raw.vaultStylesheetPath.trim() : '',
  };
}

export function normalizeVaultStylesheetPath(raw: string): string {
  let value = raw.trim();
  if (!value) return '';
  const wikiMatch = value.match(/^!\[\[([^\]]+)\]\]$/) ?? value.match(/^\[\[([^\]]+)\]\]$/);
  if (wikiMatch) {
    value = wikiMatch[1].split('|')[0].trim();
  }
  return value.replace(/\\/g, '/').replace(/^\.\/+/, '').trim();
}

export function extractCssFromVaultContent(
  content: string,
  filePath: string
): { css: string; hasCodeBlock: boolean } {
  const lower = filePath.toLowerCase();
  if (!lower.endsWith('.md')) {
    return { css: content, hasCodeBlock: true };
  }
  const fenceMatch = content.match(/(^|\r?\n)(`{3,}|~{3,})[ \t]*css\b[^\r\n]*\r?\n([\s\S]*?)\r?\n\2[ \t]*(?=\r?\n|$)/i);
  if (!fenceMatch) {
    return { css: '', hasCodeBlock: false };
  }
  return { css: fenceMatch[3].trim(), hasCodeBlock: true };
}

function resolveCandidatePaths(rawPath: string, sourceFile?: TFile | null): string[] {
  const normalized = normalizeVaultStylesheetPath(rawPath);
  if (!normalized) return [];
  const baseDir =
    sourceFile && sourceFile.path.includes('/')
      ? sourceFile.path.slice(0, sourceFile.path.lastIndexOf('/'))
      : '';
  const decoded = (() => {
    try {
      return decodeURIComponent(normalized);
    } catch {
      return normalized;
    }
  })();

  const baseCandidates = [normalized, decoded];
  if (baseDir) {
    baseCandidates.push(`${baseDir}/${normalized}`, `${baseDir}/${decoded}`);
  }

  const expanded: string[] = [];
  const seen = new Set<string>();
  const add = (candidate: string) => {
    const clean = candidate.replace(/\/+/g, '/').replace(/^\/+/, '');
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      expanded.push(clean);
    }
  };

  for (const candidate of baseCandidates) {
    add(candidate);
    if (!/\.(css|md)$/i.test(candidate)) {
      add(`${candidate}.css`);
      add(`${candidate}.md`);
    }
  }
  return expanded;
}

export async function loadVaultStylesheet(
  app: App | undefined,
  rawPath: string,
  sourceFile?: TFile | null
): Promise<VaultStylesheetLoadResult> {
  const normalized = normalizeVaultStylesheetPath(rawPath);
  if (!normalized) {
    return { css: '', resolvedPath: null, found: false };
  }
  const vault = app?.vault as
    | {
        getAbstractFileByPath?: (path: string) => unknown;
        read?: (file: TFile) => Promise<string>;
      }
    | undefined;
  if (!vault?.getAbstractFileByPath || !vault?.read) {
    return {
      css: '',
      resolvedPath: null,
      found: false,
      error: `无法读取样式表文件：${normalized}`,
    };
  }

  const candidates = resolveCandidatePaths(normalized, sourceFile);
  let targetFile: TFile | null = null;
  for (const candidate of candidates) {
    const abstract = vault.getAbstractFileByPath(candidate);
    if (abstract instanceof TFile) {
      targetFile = abstract;
      break;
    }
  }

  if (!targetFile) {
    return {
      css: '',
      resolvedPath: null,
      found: false,
      error: `未找到样式表文件：${normalized}`,
    };
  }

  try {
    const content = await vault.read(targetFile);
    const extracted = extractCssFromVaultContent(content, targetFile.path);
    if (!extracted.hasCodeBlock) {
      return {
        css: '',
        resolvedPath: targetFile.path,
        found: true,
        missingCodeBlock: true,
        error: `Markdown 文件 ${targetFile.path} 中未找到 \`\`\`css 代码块`,
      };
    }
    return {
      css: extracted.css,
      resolvedPath: targetFile.path,
      found: true,
    };
  } catch {
    return {
      css: '',
      resolvedPath: targetFile.path,
      found: false,
      error: `无法读取样式表文件：${targetFile.path}`,
    };
  }
}

export function resolveEffectiveCustomCss(
  settings: CustomCssSettings | undefined,
  vaultCss: string,
  target: 'xhs' | 'wechat'
): string {
  const normalized = normalizeCustomCssSettings(settings);
  if (!normalized.enabled) return '';
  if (normalized.scope !== 'both' && normalized.scope !== target) return '';
  const parts = [vaultCss.trim(), normalized.inlineCss.trim()].filter(Boolean);
  return parts.join('\n\n');
}

function stripCommentsAndValidateSyntax(raw: string): { cleaned: string; errors: string[] } {
  const errors: string[] = [];
  let out = '';
  let i = 0;
  let quote: string | null = null;
  let braceDepth = 0;

  while (i < raw.length) {
    const ch = raw[i];
    const next = raw[i + 1];

    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < raw.length) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = null;
      } else if (ch === '\n' || ch === '\r') {
        errors.push('CSS 中存在未闭合的字符串引号');
        quote = null;
      }
      i += 1;
      continue;
    }

    if (ch === '/' && next === '*') {
      const end = raw.indexOf('*/', i + 2);
      if (end === -1) {
        errors.push('CSS 中存在未闭合的注释 /* ... */');
        return { cleaned: '', errors };
      }
      out += ' ';
      i = end + 2;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '{') {
      braceDepth += 1;
    } else if (ch === '}') {
      braceDepth -= 1;
      if (braceDepth < 0) {
        errors.push('CSS 中存在多余的右花括号 }');
        return { cleaned: '', errors };
      }
    }

    out += ch;
    i += 1;
  }

  if (quote) {
    errors.push('CSS 中存在未闭合的字符串引号');
  }
  if (braceDepth > 0) {
    errors.push('CSS 中存在未闭合的左花括号 {');
  }

  return { cleaned: errors.length > 0 ? '' : out, errors };
}

function splitTopLevel(input: string, delimiter: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quote: string | null = null;
  let parenDepth = 0;
  let bracketDepth = 0;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quote) {
      current += ch;
      if (ch === '\\' && i + 1 < input.length) {
        current += input[i + 1];
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '(') parenDepth += 1;
    else if (ch === ')' && parenDepth > 0) parenDepth -= 1;
    else if (ch === '[') bracketDepth += 1;
    else if (ch === ']' && bracketDepth > 0) bracketDepth -= 1;

    if (ch === delimiter && parenDepth === 0 && bracketDepth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current) parts.push(current);
  return parts;
}

function findMatchingBrace(input: string, openIndex: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = openIndex; i < input.length; i += 1) {
    const ch = input[i];
    if (quote) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findStatementEnd(input: string, startIndex: number): number {
  let quote: string | null = null;
  let parenDepth = 0;
  for (let i = startIndex; i < input.length; i += 1) {
    const ch = input[i];
    if (quote) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')' && parenDepth > 0) {
      parenDepth -= 1;
    } else if (ch === ';' && parenDepth === 0) {
      return i;
    }
  }
  return input.length;
}

function isUnsafeDeclaration(
  property: string,
  value: string,
  forWeChat: boolean
): string | null {
  const propLower = property.toLowerCase();
  if (propLower === 'behavior' || propLower === '-moz-binding') {
    return `已阻止不安全属性：${property}`;
  }
  if (/expression\s*\(/i.test(value)) {
    return `已阻止 expression()：${property}`;
  }
  if (/url\s*\(\s*(['"]?)\s*(?:javascript|vbscript|data\s*:\s*text\/html)/i.test(value)) {
    return `已阻止不安全 URL：${property}`;
  }
  if (/@import/i.test(value)) {
    return `已阻止 @import：${property}`;
  }
  if (forWeChat) {
    if (/url\s*\(\s*(['"]?)\s*(?:https?:)?\/\//i.test(value)) {
      return `公众号模式已忽略远程 URL：${property}`;
    }
    if (/var\s*\(\s*--/i.test(value)) {
      return `公众号模式已忽略 CSS 变量：${property}`;
    }
  }
  return null;
}

function parseDeclarations(
  body: string,
  forWeChat: boolean,
  blockedRules: string[],
  warnings: string[]
): CssDeclaration[] {
  const declarations: CssDeclaration[] = [];
  const entries = splitTopLevel(body, ';');
  for (const entry of entries) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx <= 0) {
      warnings.push(`已忽略无效声明：${trimmed}`);
      continue;
    }
    const property = trimmed.slice(0, colonIdx).trim();
    const value = trimmed.slice(colonIdx + 1).trim();
    if (!property || !value) {
      warnings.push(`已忽略不完整声明：${trimmed}`);
      continue;
    }
    if (!/^--?[a-zA-Z0-9_-]+$|^[a-zA-Z][a-zA-Z0-9-]*$/.test(property)) {
      warnings.push(`已忽略非法属性名：${property}`);
      continue;
    }
    if (forWeChat && property.startsWith('--')) {
      warnings.push(`公众号模式已忽略自定义属性：${property}`);
      continue;
    }
    const unsafeReason = isUnsafeDeclaration(property, value, forWeChat);
    if (unsafeReason) {
      blockedRules.push(unsafeReason);
      continue;
    }
    declarations.push({ property: property.toLowerCase(), value });
  }
  return declarations;
}

function parseNodes(
  css: string,
  forWeChat: boolean,
  blockedRules: string[],
  warnings: string[],
  errors: string[]
): AstNode[] {
  const nodes: AstNode[] = [];
  let i = 0;

  while (i < css.length) {
    while (i < css.length && /\s/.test(css[i])) i += 1;
    if (i >= css.length) break;

    if (css[i] === '@') {
      const nameMatch = css.slice(i + 1).match(/^([a-zA-Z0-9_-]+)/);
      const name = (nameMatch?.[1] || '').toLowerCase();
      let cursor = i;
      let braceIdx = -1;
      let semiIdx = -1;
      let quote: string | null = null;
      let parenDepth = 0;
      while (cursor < css.length) {
        const ch = css[cursor];
        if (quote) {
          if (ch === '\\') cursor += 1;
          else if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === '(') {
          parenDepth += 1;
        } else if (ch === ')' && parenDepth > 0) {
          parenDepth -= 1;
        } else if (parenDepth === 0 && ch === '{') {
          braceIdx = cursor;
          break;
        } else if (parenDepth === 0 && ch === ';') {
          semiIdx = cursor;
          break;
        }
        cursor += 1;
      }

      if (semiIdx !== -1 && (braceIdx === -1 || semiIdx < braceIdx)) {
        const statement = css.slice(i, semiIdx + 1).trim();
        if (name === 'import') {
          blockedRules.push('已阻止 @import 规则');
        } else if (name === 'charset' || name === 'namespace') {
          blockedRules.push(`已阻止 @${name} 规则`);
        } else {
          warnings.push(`已忽略不支持的 @${name || 'unknown'} 语句`);
        }
        i = semiIdx + 1;
        continue;
      }

      if (braceIdx === -1) {
        const end = findStatementEnd(css, i);
        if (name === 'import') {
          blockedRules.push('已阻止 @import 规则');
        } else {
          errors.push(`@${name || 'rule'} 语法不完整`);
        }
        i = end + 1;
        continue;
      }

      const closeIdx = findMatchingBrace(css, braceIdx);
      if (closeIdx === -1) {
        errors.push(`@${name || 'rule'} 缺少闭合花括号`);
        break;
      }

      const prelude = css.slice(i + 1 + name.length, braceIdx).trim();
      const body = css.slice(braceIdx + 1, closeIdx);
      i = closeIdx + 1;

      if (name === 'import') {
        blockedRules.push('已阻止 @import 规则');
        continue;
      }
      if (name === 'media' || name === 'supports' || name === 'layer' || name === 'container') {
        const children = parseNodes(body, forWeChat, blockedRules, warnings, errors);
        if (children.length > 0) {
          nodes.push({ kind: 'at-rule', name, prelude, children });
        }
        continue;
      }
      if (name === 'keyframes' || name === '-webkit-keyframes') {
        if (!/expression\s*\(|javascript:|vbscript:/i.test(body)) {
          nodes.push({ kind: 'at-rule', name, prelude, rawBody: body.trim() });
        } else {
          blockedRules.push(`已阻止不安全的 @${name} 规则`);
        }
        continue;
      }
      if (name === 'font-face') {
        const decls = parseDeclarations(body, forWeChat, blockedRules, warnings);
        if (decls.length > 0 && !forWeChat) {
          nodes.push({
            kind: 'at-rule',
            name,
            prelude,
            rawBody: decls.map((d) => `${d.property}: ${d.value};`).join(' '),
          });
        }
        continue;
      }
      warnings.push(`已忽略不支持的 @${name} 规则`);
      continue;
    }

    const openIdx = css.indexOf('{', i);
    if (openIdx === -1) {
      const trailing = css.slice(i).trim();
      if (trailing) {
        errors.push(`缺少规则块花括号：${trailing.slice(0, 40)}`);
      }
      break;
    }
    const closeIdx = findMatchingBrace(css, openIdx);
    if (closeIdx === -1) {
      errors.push('规则块缺少闭合花括号 }');
      break;
    }

    const selectorText = css.slice(i, openIdx).trim();
    const body = css.slice(openIdx + 1, closeIdx);
    i = closeIdx + 1;

    if (!selectorText) {
      errors.push('CSS 规则缺少选择器');
      continue;
    }

    const selectors = splitTopLevel(selectorText, ',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (selectors.length === 0) {
      errors.push('CSS 规则缺少有效选择器');
      continue;
    }

    const declarations = parseDeclarations(body, forWeChat, blockedRules, warnings);
    if (declarations.length > 0) {
      nodes.push({ kind: 'rule', selectors, declarations });
    }
  }

  return nodes;
}

function serializeNodes(
  nodes: AstNode[],
  transformSelector: (selector: string) => string
): string {
  const blocks: string[] = [];
  for (const node of nodes) {
    if (node.kind === 'rule') {
      const scopedSelectors = node.selectors.map(transformSelector).filter(Boolean);
      if (scopedSelectors.length === 0 || node.declarations.length === 0) continue;
      const body = node.declarations.map((d) => `${d.property}: ${d.value};`).join(' ');
      blocks.push(`${scopedSelectors.join(', ')} { ${body} }`);
    } else if (node.children) {
      const inner = serializeNodes(node.children, transformSelector);
      if (inner) {
        blocks.push(`@${node.name}${node.prelude ? ` ${node.prelude}` : ''} { ${inner} }`);
      }
    } else if (node.rawBody) {
      blocks.push(`@${node.name}${node.prelude ? ` ${node.prelude}` : ''} { ${node.rawBody} }`);
    }
  }
  return blocks.join('\n');
}

function collectTopLevelRules(nodes: AstNode[]): ParsedCssRule[] {
  const rules: ParsedCssRule[] = [];
  for (const node of nodes) {
    if (node.kind === 'rule') {
      rules.push({ selectors: node.selectors, declarations: node.declarations });
    }
  }
  return rules;
}

export function sanitizeCustomCss(
  rawCss: string,
  options?: { forWeChat?: boolean }
): SanitizedCssResult {
  const forWeChat = options?.forWeChat === true;
  if (!rawCss || !rawCss.trim()) {
    return {
      css: '',
      rules: [],
      errors: [],
      warnings: [],
      blockedRules: [],
      hasSyntaxError: false,
    };
  }

  const { cleaned, errors } = stripCommentsAndValidateSyntax(rawCss);
  if (errors.length > 0) {
    return {
      css: '',
      rules: [],
      errors,
      warnings: [],
      blockedRules: [],
      hasSyntaxError: true,
    };
  }

  const blockedRules: string[] = [];
  const warnings: string[] = [];
  const nodes = parseNodes(cleaned, forWeChat, blockedRules, warnings, errors);
  if (errors.length > 0) {
    return {
      css: '',
      rules: [],
      errors,
      warnings,
      blockedRules,
      hasSyntaxError: true,
    };
  }

  return {
    css: serializeNodes(nodes, (selector) => selector),
    rules: collectTopLevelRules(nodes),
    errors,
    warnings,
    blockedRules,
    hasSyntaxError: false,
  };
}

function rewriteShadowSelector(selector: string): string {
  const trimmed = selector.trim();
  if (!trimmed) return '';
  if (/^(?::root|html|body)$/i.test(trimmed)) {
    return '.sr-card';
  }
  if (/^(?::root|html|body)(?=[\s>+~.:[#])/i.test(trimmed)) {
    return trimmed.replace(/^(?::root|html|body)/i, '.sr-card');
  }
  return trimmed;
}

function rewriteLightDomSelector(selector: string, scope: string): string {
  const trimmed = selector.trim();
  if (!trimmed) return '';
  if (/^(?::host(?:\([^)]*\))?|:root|html|body)$/i.test(trimmed)) {
    return scope;
  }
  if (/^(?::host(?:\([^)]*\))?|:root|html|body)(?=[\s>+~.:[#])/i.test(trimmed)) {
    return trimmed.replace(/^(?::host(?:\([^)]*\))?|:root|html|body)/i, scope);
  }
  if (
    trimmed === '.sr-card' ||
    trimmed.startsWith('.sr-card ') ||
    trimmed.startsWith('.sr-card.') ||
    trimmed.startsWith('.sr-card:') ||
    trimmed.startsWith('.sr-card>') ||
    trimmed.startsWith('.sr-card+') ||
    trimmed.startsWith('.sr-card~') ||
    trimmed === '.smart-red-export-card' ||
    trimmed.startsWith('.smart-red-export-card ') ||
    trimmed.startsWith('.smart-red-export-card.') ||
    trimmed.startsWith('.smart-red-export-card>')
  ) {
    return trimmed;
  }
  return `${scope} ${trimmed}`;
}

export function prepareShadowDomCss(rawCss: string): SanitizedCssResult {
  if (!rawCss || !rawCss.trim()) {
    return {
      css: '',
      rules: [],
      errors: [],
      warnings: [],
      blockedRules: [],
      hasSyntaxError: false,
    };
  }
  const { cleaned, errors } = stripCommentsAndValidateSyntax(rawCss);
  if (errors.length > 0) {
    return {
      css: '',
      rules: [],
      errors,
      warnings: [],
      blockedRules: [],
      hasSyntaxError: true,
    };
  }
  const blockedRules: string[] = [];
  const warnings: string[] = [];
  const nodes = parseNodes(cleaned, false, blockedRules, warnings, errors);
  if (errors.length > 0) {
    return {
      css: '',
      rules: [],
      errors,
      warnings,
      blockedRules,
      hasSyntaxError: true,
    };
  }
  return {
    css: serializeNodes(nodes, rewriteShadowSelector),
    rules: collectTopLevelRules(nodes),
    errors,
    warnings,
    blockedRules,
    hasSyntaxError: false,
  };
}

export function scopeCssForLightDom(rawCss: string, scope = '.sr-card'): SanitizedCssResult {
  if (!rawCss || !rawCss.trim()) {
    return {
      css: '',
      rules: [],
      errors: [],
      warnings: [],
      blockedRules: [],
      hasSyntaxError: false,
    };
  }
  const { cleaned, errors } = stripCommentsAndValidateSyntax(rawCss);
  if (errors.length > 0) {
    return {
      css: '',
      rules: [],
      errors,
      warnings: [],
      blockedRules: [],
      hasSyntaxError: true,
    };
  }
  const blockedRules: string[] = [];
  const warnings: string[] = [];
  const nodes = parseNodes(cleaned, false, blockedRules, warnings, errors);
  if (errors.length > 0) {
    return {
      css: '',
      rules: [],
      errors,
      warnings,
      blockedRules,
      hasSyntaxError: true,
    };
  }
  return {
    css: serializeNodes(nodes, (selector) => rewriteLightDomSelector(selector, scope)),
    rules: collectTopLevelRules(nodes),
    errors,
    warnings,
    blockedRules,
    hasSyntaxError: false,
  };
}

function normalizeWeChatSelectorKey(selector: string): string | null {
  let candidate = selector.trim();
  if (!candidate) return null;
  candidate = candidate.replace(/^(?:\.smart-red-export-card|\.sr-card)\s+/i, '').trim();
  if (/[:#.\[\]*>+~]/.test(candidate)) {
    return null;
  }
  const parts = candidate.toLowerCase().split(/\s+/).filter(Boolean);
  if (parts.length === 1 && WECHAT_SUPPORTED_TAGS.has(parts[0])) {
    return parts[0];
  }
  if (parts.length === 2 && parts[0] === 'pre' && parts[1] === 'code') {
    return 'pre code';
  }
  return null;
}

export interface WeChatCustomStyleMap {
  byTag: Map<string, CssDeclaration[]>;
  errors: string[];
  warnings: string[];
  blockedRules: string[];
  hasSyntaxError: boolean;
}

export function extractWeChatStyleRules(rawCss: string | undefined): WeChatCustomStyleMap {
  const byTag = new Map<string, CssDeclaration[]>();
  if (!rawCss || !rawCss.trim()) {
    return { byTag, errors: [], warnings: [], blockedRules: [], hasSyntaxError: false };
  }
  const sanitized = sanitizeCustomCss(rawCss, { forWeChat: true });
  if (sanitized.hasSyntaxError) {
    return {
      byTag,
      errors: sanitized.errors,
      warnings: sanitized.warnings,
      blockedRules: sanitized.blockedRules,
      hasSyntaxError: true,
    };
  }

  for (const rule of sanitized.rules) {
    for (const selector of rule.selectors) {
      const key = normalizeWeChatSelectorKey(selector);
      if (!key) continue;
      const existing = byTag.get(key) ?? [];
      existing.push(...rule.declarations);
      byTag.set(key, existing);
    }
  }

  return {
    byTag,
    errors: sanitized.errors,
    warnings: sanitized.warnings,
    blockedRules: sanitized.blockedRules,
    hasSyntaxError: false,
  };
}

function sanitizeInlineStyleValue(value: string): string {
  return value
    .replace(/\s*!important\s*$/i, '')
    .replace(/"/g, "'")
    .replace(/[<>]/g, '')
    .trim();
}

export function mergeInlineStyles(
  baseStyle: string,
  declarations: CssDeclaration[]
): string {
  if (declarations.length === 0) return baseStyle;
  const styleMap = new Map<string, string>();
  for (const part of splitTopLevel(baseStyle, ';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = trimmed.slice(0, colonIdx).trim().toLowerCase();
    const val = trimmed.slice(colonIdx + 1).trim();
    if (prop && val) {
      styleMap.set(prop, val);
    }
  }
  for (const decl of declarations) {
    const prop = decl.property.trim().toLowerCase();
    const val = sanitizeInlineStyleValue(decl.value);
    if (!prop || !val) continue;
    if (prop.startsWith('--') || /var\s*\(\s*--/i.test(val)) continue;
    styleMap.set(prop, val);
  }
  const serialized: string[] = [];
  for (const [prop, val] of styleMap.entries()) {
    serialized.push(`${prop}:${val};`);
  }
  return serialized.join('');
}
