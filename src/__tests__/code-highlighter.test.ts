import './dom-setup';
import { describe, expect, test } from 'bun:test';
import {
  createPrismTokenizer,
  normalizePrismLanguage,
  tokenizeCodeBlock,
  type PrismLike,
  type PrismTokenLike,
} from '../code-highlighter';
import { BlockType, type SemanticBlock } from '../types';
import { renderCodeBlock } from '../templates/blocks';
import { paginateMeasured } from '../pagination-engine';
import { makeContext } from './pagination-helpers';
import { compileWeChatArticle } from '../wechat-compiler';
import { getTemplate } from '../templates/gallery';
import { contrastRatio, deriveSemanticTokens, resolveTemplateSemanticTokens } from '../palettes';
import { DEFAULT_SETTINGS } from '../settings';
import { cardColorProperties, TemplateRenderer } from '../template-renderer';

function createStubPrism(): PrismLike {
  return {
    languages: {
      javascript: { id: 'javascript' },
      typescript: { id: 'typescript' },
      python: { id: 'python' },
      bash: { id: 'bash' },
      yaml: { id: 'yaml' },
    },
    tokenize(code: string, grammar: unknown): Array<string | PrismTokenLike> {
      const lang = (grammar as { id?: string })?.id;
      const out: Array<string | PrismTokenLike> = [];
      let i = 0;
      while (i < code.length) {
        if (code.startsWith('/*', i)) {
          const end = code.indexOf('*/', i + 2);
          const sliceEnd = end === -1 ? code.length : end + 2;
          out.push({ type: 'comment', content: code.slice(i, sliceEnd) });
          i = sliceEnd;
          continue;
        }
        if (code.startsWith('//', i) || (lang === 'python' && code[i] === '#')) {
          const nl = code.indexOf('\n', i);
          const sliceEnd = nl === -1 ? code.length : nl;
          out.push({ type: 'comment', content: code.slice(i, sliceEnd) });
          i = sliceEnd;
          continue;
        }
        if (code[i] === '"' || code[i] === "'" || code[i] === '`') {
          const quote = code[i];
          let j = i + 1;
          while (j < code.length && code[j] !== quote) {
            if (code[j] === '\\') j++;
            j++;
          }
          const sliceEnd = j < code.length ? j + 1 : code.length;
          out.push({
            type: quote === '`' ? 'template-string' : 'string',
            content: code.slice(i, sliceEnd),
          });
          i = sliceEnd;
          continue;
        }
        const wordMatch = code.slice(i).match(/^[A-Za-z_]\w*/);
        if (wordMatch) {
          const word = wordMatch[0];
          const nextChar = code[i + word.length];
          if (/^(const|let|var|return|function|def|import|from|if|else|true|false)$/.test(word)) {
            out.push({ type: 'keyword', content: word });
          } else if (nextChar === '(') {
            out.push({ type: 'function', content: word });
          } else {
            out.push(word);
          }
          i += word.length;
          continue;
        }
        const numMatch = code.slice(i).match(/^\d+(?:\.\d+)?/);
        if (numMatch) {
          out.push({ type: 'number', content: numMatch[0] });
          i += numMatch[0].length;
          continue;
        }
        const opMatch = code.slice(i).match(/^(===|!==|=>|==|!=|<=|>=|[=+\-*/<>])/);
        if (opMatch) {
          out.push({ type: 'operator', content: opMatch[0] });
          i += opMatch[0].length;
          continue;
        }
        out.push(code[i]);
        i++;
      }
      return out;
    },
  };
}

describe('code highlighter language normalization and tokenization', () => {
  test('normalizes common language aliases and skips plain text tags', () => {
    expect(normalizePrismLanguage('js')).toBe('javascript');
    expect(normalizePrismLanguage('TS')).toBe('typescript');
    expect(normalizePrismLanguage('py')).toBe('python');
    expect(normalizePrismLanguage('sh')).toBe('bash');
    expect(normalizePrismLanguage('yml')).toBe('yaml');
    expect(normalizePrismLanguage('ts title="demo.ts"')).toBe('typescript');
    expect(normalizePrismLanguage('text')).toBeNull();
    expect(normalizePrismLanguage('plaintext')).toBeNull();
    expect(normalizePrismLanguage('')).toBeNull();
    expect(normalizePrismLanguage(undefined)).toBeNull();
  });

  test('renders Xiaohongshu code blocks with token spans and falls back safely for unknown languages', () => {
    const tokenizeCode = createPrismTokenizer(createStubPrism());
    const tsBlock: SemanticBlock = {
      type: BlockType.CodeBlock,
      content: 'const total = compute(42) // sum',
      metadata: { language: 'ts', startLineNumber: 1 },
    };
    const html = renderCodeBlock(tsBlock, tokenizeCode);
    expect(html).toContain('<figcaption>TS</figcaption>');
    expect(html).toContain('<span class="tok-keyword">const</span>');
    expect(html).toContain('<span class="tok-operator">=</span>');
    expect(html).toContain('<span class="tok-function">compute</span>');
    expect(html).toContain('<span class="tok-number">42</span>');
    expect(html).toContain('<span class="tok-comment">// sum</span>');

    const unknownBlock: SemanticBlock = {
      type: BlockType.CodeBlock,
      content: '  <tag> & plain',
      metadata: { language: 'unknownlang' },
    };
    const fallbackHtml = renderCodeBlock(unknownBlock, tokenizeCode);
    expect(fallbackHtml).toContain('&lt;tag&gt; &amp; plain');
    expect(fallbackHtml).not.toContain('tok-');
  });

  test('preserves multi-line comment and string token state across paginated code splits', () => {
    const tokenizeCode = createPrismTokenizer(createStubPrism());
    const lines = [
      '/* block comment start',
      '   still comment line 2',
      '   still comment line 3',
      '   still comment line 4',
      '   still comment line 5',
      '   still comment line 6',
      '   still comment line 7',
      '   still comment line 8',
      '   still comment line 9',
      '   still comment line 10',
      '   continuation comment line 11',
      '   continuation comment line 12 */',
      'const msg = `multi',
      'line string`;',
    ];
    const block = tokenizeCodeBlock(
      {
        type: BlockType.CodeBlock,
        content: lines.join('\n'),
        metadata: { language: 'ts' },
      },
      tokenizeCode
    );

    const pages = paginateMeasured([block], makeContext(100));
    expect(pages).toHaveLength(2);

    const page1Html = renderCodeBlock(pages[0].blocks[0]);
    const page2Html = renderCodeBlock(pages[1].blocks[0]);

    expect(page1Html).toContain('<span class="line-num">1</span>');
    expect(page1Html).toContain('<span class="tok-comment">/* block comment start</span>');
    expect(page2Html).toContain('<span class="line-num">11</span>');
    expect(page2Html).toContain('<span class="tok-comment">   continuation comment line 11</span>');
    expect(page2Html).toContain('<span class="tok-comment">   continuation comment line 12 */</span>');
    expect(page2Html).toContain('<span class="tok-string">line string`</span>');
  });
});

describe('palette CSS syntax properties', () => {
  test('cardColorProperties exposes all 6 --code-* syntax variables', () => {
    const tokens = deriveSemanticTokens({
      backgroundColor: '#fafbfd',
      textColor: '#171a1f',
      accentColor: '#c83e2b',
    });
    const props = cardColorProperties(tokens);
    expect(props['--code-keyword']).toBe(tokens.codeKeyword);
    expect(props['--code-string']).toBe(tokens.codeString);
    expect(props['--code-comment']).toBe(tokens.codeComment);
    expect(props['--code-number']).toBe(tokens.codeNumber);
    expect(props['--code-function']).toBe(tokens.codeFunction);
    expect(props['--code-operator']).toBe(tokens.codeOperator);
  });

  test('TemplateRenderer populates --code-* syntax properties on default templates without custom theme', () => {
    const renderer = new TemplateRenderer();
    const template = getTemplate('swiss-gallery');
    const host = document.createElement('div');
    const card = renderer.renderExportCard(
      host,
      [{ type: BlockType.CodeBlock, content: 'const x = 1;', metadata: { language: 'ts' } }],
      { pageIndex: 0, blocks: [], hasContinuation: false },
      template
    );
    expect(card.style.getPropertyValue('--code-keyword')).toMatch(/^#[0-9a-f]{6}$/);
    expect(card.style.getPropertyValue('--code-string')).toMatch(/^#[0-9a-f]{6}$/);
    expect(card.style.getPropertyValue('--code-comment')).toMatch(/^#[0-9a-f]{6}$/);
    expect(card.style.getPropertyValue('--code-number')).toMatch(/^#[0-9a-f]{6}$/);
    expect(card.style.getPropertyValue('--code-function')).toMatch(/^#[0-9a-f]{6}$/);
    expect(card.style.getPropertyValue('--code-operator')).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('WeChat compiler syntax highlighting', () => {
  test('emits inline token colors, language header, and text-only space protection', () => {
    const tokenizeCode = createPrismTokenizer(createStubPrism());
    const template = getTemplate('swiss-gallery');
    const tokens = resolveTemplateSemanticTokens(template, DEFAULT_SETTINGS.theme);
    const result = compileWeChatArticle({
      title: 'Tech Note',
      blocks: [
        {
          type: BlockType.CodeBlock,
          content: '\tconst  x = "<tag>" // note',
          metadata: { language: 'ts' },
        },
      ],
      template,
      tokens,
      options: { ...DEFAULT_SETTINGS.wechat, darkPreview: true },
      tokenizeCode,
    });

    expect(result.audit.hasStyleTag).toBe(false);
    expect(result.audit.hasClassAttr).toBe(false);
    expect(result.audit.hasCssVar).toBe(false);
    expect(result.html).toContain('>TS</p>');
    expect(result.html).toContain(`color:${tokens.codeKeyword}`);
    expect(result.html).toContain(`color:${tokens.codeString}`);
    expect(result.html).toContain(`color:${tokens.codeComment}`);
    expect(result.html).toContain('&lt;tag&gt;');
    expect(result.html).toContain('&nbsp;&nbsp;&nbsp;&nbsp;<span style="color:');
    expect(result.html).not.toContain('<span&nbsp;');
    expect(result.audit.codeSpaceProtectedCount).toBe(6);

    const darkTokens = deriveSemanticTokens(
      {
        backgroundColor: '#191919',
        textColor: '#e6e6e6',
        h1Color: '#f5f5f5',
        accentColor: tokens.accent,
        boldColor: '#ffffff',
        highlightColor: '#4a3228',
      },
      '#191919'
    );
    expect(result.previewHtml).toContain(`color:${darkTokens.codeKeyword}`);
    expect(result.previewHtml).toContain(`color:${darkTokens.codeString}`);
    expect(contrastRatio(darkTokens.codeKeyword, darkTokens.codeBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(darkTokens.codeString, darkTokens.codeBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(darkTokens.codeComment, darkTokens.codeBg)).toBeGreaterThanOrEqual(4.5);
  });

  test('omits language header when language is missing or text', () => {
    const tokenizeCode = createPrismTokenizer(createStubPrism());
    const template = getTemplate('swiss-gallery');
    const tokens = resolveTemplateSemanticTokens(template, DEFAULT_SETTINGS.theme);

    const unlabeled = compileWeChatArticle({
      title: 'Note',
      blocks: [{ type: BlockType.CodeBlock, content: 'plain text' }],
      template,
      tokens,
      options: DEFAULT_SETTINGS.wechat,
      tokenizeCode,
    });
    expect(unlabeled.html).not.toContain('border-radius:6px 6px 0 0');
    expect(unlabeled.html).toContain('border-radius:6px;');

    const explicitText = compileWeChatArticle({
      title: 'Note',
      blocks: [{ type: BlockType.CodeBlock, content: 'plain text', metadata: { language: 'text' } }],
      template,
      tokens,
      options: DEFAULT_SETTINGS.wechat,
      tokenizeCode,
    });
    expect(explicitText.html).not.toContain('>TEXT</p>');
    expect(explicitText.html).toContain('border-radius:6px;');
  });
});
