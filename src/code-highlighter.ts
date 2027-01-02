import { loadPrism } from 'obsidian';
import { BlockType, type SemanticBlock } from './types';

export type SyntaxTokenRole =
  | 'keyword'
  | 'string'
  | 'comment'
  | 'number'
  | 'function'
  | 'operator';

export interface CodeTokenSegment {
  text: string;
  role?: SyntaxTokenRole;
}

export type CodeLineTokens = CodeTokenSegment[];
export type CodeTokenizer = (code: string, language?: string) => CodeLineTokens[] | null;

export interface PrismTokenLike {
  type: string;
  content: string | PrismTokenLike | Array<string | PrismTokenLike>;
  alias?: string | string[];
}

export interface PrismLike {
  languages?: Record<string, unknown>;
  tokenize?: (text: string, grammar: unknown) => Array<string | PrismTokenLike>;
}

const LANGUAGE_ALIASES: Record<string, string> = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  py: 'python',
  python3: 'python',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  shellscript: 'bash',
  console: 'bash',
  yml: 'yaml',
  md: 'markdown',
  rb: 'ruby',
  rs: 'rust',
  cs: 'csharp',
  'c#': 'csharp',
  'c++': 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  h: 'c',
  kt: 'kotlin',
  kts: 'kotlin',
  objc: 'objectivec',
  'objective-c': 'objectivec',
  html: 'markup',
  htm: 'markup',
  xml: 'markup',
  svg: 'markup',
  ps1: 'powershell',
  pwsh: 'powershell',
  dockerfile: 'docker',
  jsonc: 'json',
  json5: 'json',
  golang: 'go',
  tf: 'hcl',
};

const LANGUAGE_FALLBACKS: Record<string, string[]> = {
  tsx: ['typescript', 'jsx', 'javascript'],
  jsx: ['javascript'],
  typescript: ['javascript'],
};

const PLAIN_LANGUAGES = new Set(['', 'text', 'plaintext', 'plain', 'txt', 'none']);

const TOKEN_ROLE_MAP: Record<string, SyntaxTokenRole> = {
  comment: 'comment',
  prolog: 'comment',
  doctype: 'comment',
  cdata: 'comment',
  string: 'string',
  char: 'string',
  'template-string': 'string',
  'attr-value': 'string',
  regex: 'string',
  keyword: 'keyword',
  atrule: 'keyword',
  important: 'keyword',
  tag: 'keyword',
  builtin: 'keyword',
  boolean: 'keyword',
  selector: 'keyword',
  number: 'number',
  constant: 'number',
  symbol: 'number',
  unit: 'number',
  function: 'function',
  'class-name': 'function',
  'maybe-class-name': 'function',
  'attr-name': 'function',
  property: 'function',
  method: 'function',
  operator: 'operator',
  arrow: 'operator',
  combinator: 'operator',
};

let cachedPrism: PrismLike | null = null;
let cachedPrismPromise: Promise<PrismLike | null> | null = null;

export function resetPrismCache(): void {
  cachedPrism = null;
  cachedPrismPromise = null;
}

export async function getPrismInstance(): Promise<PrismLike | null> {
  if (cachedPrism) return cachedPrism;
  if (cachedPrismPromise) return cachedPrismPromise;
  cachedPrismPromise = Promise.resolve()
    .then(() => (typeof loadPrism === 'function' ? loadPrism() : null))
    .then((instance) => {
      if (instance && typeof instance === 'object' && typeof instance.tokenize === 'function') {
        cachedPrism = instance as PrismLike;
        return cachedPrism;
      }
      cachedPrismPromise = null;
      return null;
    })
    .catch(() => {
      cachedPrismPromise = null;
      return null;
    });
  return cachedPrismPromise;
}

export function normalizePrismLanguage(raw?: string): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().split(/[\s{]/)[0]?.toLowerCase() ?? '';
  if (PLAIN_LANGUAGES.has(cleaned)) return null;
  return LANGUAGE_ALIASES[cleaned] ?? cleaned;
}

function resolvePrismGrammar(prism: PrismLike, normalized: string): unknown {
  const languages = prism.languages;
  if (!languages) return null;
  if (languages[normalized]) return languages[normalized];
  const fallbacks = LANGUAGE_FALLBACKS[normalized];
  if (fallbacks) {
    for (const candidate of fallbacks) {
      if (languages[candidate]) return languages[candidate];
    }
  }
  return null;
}

function resolveTokenRole(token: PrismTokenLike): SyntaxTokenRole | undefined {
  if (TOKEN_ROLE_MAP[token.type]) return TOKEN_ROLE_MAP[token.type];
  if (typeof token.alias === 'string' && TOKEN_ROLE_MAP[token.alias]) {
    return TOKEN_ROLE_MAP[token.alias];
  }
  if (Array.isArray(token.alias)) {
    for (const alias of token.alias) {
      if (TOKEN_ROLE_MAP[alias]) return TOKEN_ROLE_MAP[alias];
    }
  }
  return undefined;
}

function appendFlattenedSegments(
  input: string | PrismTokenLike | Array<string | PrismTokenLike>,
  inheritedRole: SyntaxTokenRole | undefined,
  out: CodeTokenSegment[]
): void {
  if (typeof input === 'string') {
    if (input.length > 0) {
      const prev = out[out.length - 1];
      if (prev && prev.role === inheritedRole) {
        prev.text += input;
      } else {
        out.push(inheritedRole ? { text: input, role: inheritedRole } : { text: input });
      }
    }
    return;
  }
  if (Array.isArray(input)) {
    for (const item of input) {
      appendFlattenedSegments(item, inheritedRole, out);
    }
    return;
  }
  if (input && typeof input === 'object' && 'content' in input) {
    const role = resolveTokenRole(input) ?? inheritedRole;
    appendFlattenedSegments(input.content, role, out);
  }
}

export function splitSegmentsIntoLines(segments: CodeTokenSegment[]): CodeLineTokens[] {
  const lines: CodeLineTokens[] = [[]];
  for (const segment of segments) {
    const parts = segment.text.split('\n');
    for (let i = 0; i < parts.length; i++) {
      if (i > 0) lines.push([]);
      const piece = parts[i];
      if (piece.length > 0) {
        const line = lines[lines.length - 1];
        const prev = line[line.length - 1];
        if (prev && prev.role === segment.role) {
          prev.text += piece;
        } else {
          line.push(segment.role ? { text: piece, role: segment.role } : { text: piece });
        }
      }
    }
  }
  return lines;
}

export function createPrismTokenizer(prism: PrismLike | null | undefined): CodeTokenizer {
  return (code: string, language?: string): CodeLineTokens[] | null => {
    if (!prism || typeof prism.tokenize !== 'function') return null;
    const normalized = normalizePrismLanguage(language);
    if (!normalized) return null;
    const grammar = resolvePrismGrammar(prism, normalized);
    if (!grammar) return null;
    try {
      const tokens = prism.tokenize(code, grammar);
      const flat: CodeTokenSegment[] = [];
      appendFlattenedSegments(tokens, undefined, flat);
      return splitSegmentsIntoLines(flat);
    } catch {
      return null;
    }
  };
}

export function isHighlightedLines(value: unknown, expectedLength: number): value is CodeLineTokens[] {
  return Array.isArray(value) && value.length === expectedLength;
}

export function tokenizeCodeBlock(block: SemanticBlock, tokenizeCode?: CodeTokenizer): SemanticBlock {
  if (block.type !== BlockType.CodeBlock || !tokenizeCode) return block;
  const lineCount = block.content.split('\n').length;
  if (isHighlightedLines(block.metadata?.highlightedLines, lineCount)) return block;
  const language = typeof block.metadata?.language === 'string' ? block.metadata.language : undefined;
  const highlightedLines = tokenizeCode(block.content, language);
  if (!highlightedLines || highlightedLines.length !== lineCount) return block;
  return {
    ...block,
    metadata: {
      ...block.metadata,
      highlightedLines,
    },
  };
}
