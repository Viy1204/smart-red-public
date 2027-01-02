import { BlockType, type FrontmatterMeta, type SemanticBlock } from './types';

function unquoteYamlScalar(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    const inner = trimmed.slice(1, -1);
    return trimmed.startsWith('"')
      ? inner.replace(/\\"/g, '"').replace(/\\\\/g, '\\')
      : inner.replace(/''/g, "'");
  }
  return trimmed.replace(/\s+#.*$/, '').trim();
}

function normalizeYamlValue(raw: string): string {
  const val = unquoteYamlScalar(raw).trim();
  if (!val || val === 'null' || val === '~') return '';
  return val;
}

function normalizeCoverValue(raw: string): string {
  let val = normalizeYamlValue(raw);
  if (!val) return '';
  const wikiMatch = val.match(/^!\[\[([^\]]+)\]\]$/) ?? val.match(/^\[\[([^\]]+)\]\]$/);
  if (wikiMatch) {
    val = wikiMatch[1].split('|')[0].trim();
  }
  return val;
}

export function extractFrontmatterMeta(markdown: string): FrontmatterMeta {
  try {
    const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
    if (!match) return {};

    const lines = match[1].split(/\r?\n/);
    const scalars = new Map<string, string>();

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim() || line.trim().startsWith('#')) continue;
      if (/^\s/.test(line)) continue;

      const kvMatch = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
      if (!kvMatch) continue;

      const key = kvMatch[1].toLowerCase();
      const rawValue = kvMatch[2] ?? '';

      if (!scalars.has(key)) {
        const val = key === 'cover' ? normalizeCoverValue(rawValue) : normalizeYamlValue(rawValue);
        if (val) scalars.set(key, val);
      }
    }

    const meta: FrontmatterMeta = {};
    const subtitle = scalars.get('subtitle') || scalars.get('summary') || scalars.get('description');
    const series = scalars.get('series') || scalars.get('kicker');
    const cover = scalars.get('cover');
    const preset = scalars.get('preset');

    if (subtitle) meta.subtitle = subtitle;
    if (series) meta.series = series;
    if (cover) meta.cover = cover;
    if (preset) meta.preset = preset;

    return meta;
  } catch {
    return {};
  }
}

export interface MarkdownRendererAPI {
  render(
    markdown: string,
    el: HTMLElement,
    sourcePath: string,
    component: unknown
  ): Promise<void>;
}

export class MarkdownParser {
  private renderer: MarkdownRendererAPI | null;

  constructor(renderer?: MarkdownRendererAPI) {
    this.renderer = renderer ?? null;
  }

  parse(markdown: string, options?: { softLineBreaks?: boolean }): SemanticBlock[] {
    const preprocessed = this.preprocess(markdown);
    return this.parseBlocks(preprocessed, options?.softLineBreaks === true);
  }

  parseFrontmatter(markdown: string): FrontmatterMeta {
    return extractFrontmatterMeta(markdown);
  }

  async renderToHTML(block: SemanticBlock): Promise<string | null> {
    if (!this.renderer) return null;
    const div = createDiv();
    await this.renderer.render(block.content, div, '', null);
    return div.innerHTML;
  }

  private preprocess(markdown: string): string {
    let text = markdown;
    text = this.stripFrontmatter(text);
    text = this.convertImageEmbeds(text);
    text = this.stripEmbeds(text);
    return text;
  }

  private stripFrontmatter(text: string): string {
    return text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
  }

  private convertImageEmbeds(text: string): string {
    return text.replace(
      /!\[\[([^\]|]+\.(?:png|jpe?g|gif|webp|svg|bmp|avif))(?:\|([^\]]*))?\]\]/gi,
      (_m, file: string, alt: string | undefined) => `![${alt ?? ''}](${file.trim()})`
    );
  }

  private stripEmbeds(text: string): string {
    // Leave no phantom spacer when dropping a whole-line embed.
    return text
      .replace(/^[ \t]*!\[\[[^\]]+\]\][ \t]*(?:\r?\n(?:[ \t]*\r?\n)?)?/gm, '')
      .replace(/!\[\[[^\]]+\]\]/g, '');
  }

  private parseBlocks(text: string, softLineBreaks = false): SemanticBlock[] {
    const blocks: SemanticBlock[] = [];
    const lines = text.split('\n');
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      if (line.trim() === '') {
        let blankCount = 0;
        while (i < lines.length && lines[i].trim() === '') {
          blankCount++;
          i++;
        }
        if (blankCount >= 2 && blocks.length > 0 && i < lines.length) {
          blocks.push({
            type: BlockType.Spacer,
            content: '',
            metadata: { gaps: blankCount - 1 },
          });
        }
        continue;
      }

      if (/^[-*_]{3,}\s*$/.test(line.trim())) {
        blocks.push({ type: BlockType.HorizontalRule, content: '' });
        i++;
        continue;
      }

      const headingMatch = line.match(/^(#{1,6})\s+(.+)/);
      if (headingMatch) {
        blocks.push({
          type: BlockType.Heading,
          content: headingMatch[2].trim(),
          metadata: { level: headingMatch[1].length },
        });
        i++;
        continue;
      }

      if (line.trimStart().startsWith('```')) {
        const lang = line.trimStart().slice(3).trim();
        const { content: codeContent, endLine } = this.collectCodeBlock(lines, i);
        if (lang.toLowerCase() === 'mermaid') {
          blocks.push({
            type: BlockType.Mermaid,
            content: codeContent,
            metadata: { language: 'mermaid' },
          });
        } else {
          blocks.push({
            type: BlockType.CodeBlock,
            content: codeContent,
            metadata: { language: lang || 'text' },
          });
        }
        i = endLine + 1;
        continue;
      }

      if (line.trimStart().startsWith('$$')) {
        const { content: mathContent, endLine, unclosed } = this.collectMathBlock(lines, i);
        blocks.push({
          type: BlockType.MathBlock,
          content: mathContent,
          ...(unclosed ? { metadata: { unclosed: true } } : {}),
        });
        i = endLine + 1;
        continue;
      }

      if (line.trimStart().startsWith('|')) {
        const { content: tableContent, endLine } = this.collectTable(lines, i);
        blocks.push({
          type: BlockType.Table,
          content: tableContent,
        });
        i = endLine + 1;
        continue;
      }

      if (line.trimStart().startsWith('>')) {
        const calloutMatch = line
          .trimStart()
          .replace(/\r$/, '')
          .match(/^>\s*\[!([a-zA-Z0-9_-]+)\]([+-])?\s*(.*)$/);
        if (calloutMatch) {
          const { content: body, endLine } = this.collectCalloutBody(lines, i);
          blocks.push({
            type: BlockType.Callout,
            content: body,
            metadata: {
              calloutType: calloutMatch[1].toLowerCase(),
              title: calloutMatch[3].trim(),
            },
          });
          i = endLine + 1;
          continue;
        }
        const { content: quoteContent, endLine } = this.collectBlockquote(lines, i);
        blocks.push({
          type: BlockType.Blockquote,
          content: quoteContent,
        });
        i = endLine + 1;
        continue;
      }

      if (/^[\s]*[-*+]\s/.test(line) || /^[\s]*\d+\.\s/.test(line)) {
        const { content: listContent, endLine } = this.collectList(lines, i);
        blocks.push({
          type: BlockType.List,
          content: listContent,
        });
        i = endLine + 1;
        continue;
      }

      if (/^!\[.*\]\(.*\)\s*$/.test(line.trim())) {
        const imgMatch = line.match(/!\[([^\]]*)\]\(([^)]+)\)/);
        if (imgMatch) {
          blocks.push({
            type: BlockType.Image,
            content: imgMatch[2],
            metadata: { alt: imgMatch[1] },
          });
          i++;
          continue;
        }
      }

      const { content: paraContent, endLine } = this.collectParagraph(lines, i);
      if (paraContent.trim()) {
        blocks.push({
          type: BlockType.Paragraph,
          content: this.normalizeParagraphSoftBreaks(paraContent, softLineBreaks),
        });
      }
      i = endLine + 1;
    }

    return blocks;
  }

  private collectCodeBlock(lines: string[], start: number): { content: string; endLine: number } {
    const content: string[] = [];
    let i = start + 1;
    while (i < lines.length && !lines[i].trimStart().startsWith('```')) {
      content.push(lines[i]);
      i++;
    }
    return { content: content.join('\n'), endLine: i };
  }

  private collectMathBlock(
    lines: string[],
    start: number
  ): { content: string; endLine: number; unclosed: boolean } {
    const firstTrimmed = lines[start].trim();
    if (firstTrimmed.length >= 4 && firstTrimmed.endsWith('$$')) {
      return {
        content: firstTrimmed.slice(2, -2).trim(),
        endLine: start,
        unclosed: false,
      };
    }

    const content: string[] = [];
    const firstRemainder = firstTrimmed.slice(2).trim();
    if (firstRemainder) {
      content.push(firstRemainder);
    }

    let i = start + 1;
    while (i < lines.length) {
      const trimmed = lines[i].trim();
      if (trimmed === '$$') {
        return { content: content.join('\n').trim(), endLine: i, unclosed: false };
      }
      if (trimmed.endsWith('$$')) {
        const beforeClose = trimmed.slice(0, -2).trim();
        if (beforeClose) {
          content.push(beforeClose);
        }
        return { content: content.join('\n').trim(), endLine: i, unclosed: false };
      }
      content.push(lines[i]);
      i++;
    }

    return { content: content.join('\n').trim(), endLine: lines.length - 1, unclosed: true };
  }

  private collectTable(lines: string[], start: number): { content: string; endLine: number } {
    const content: string[] = [];
    let i = start;
    while (i < lines.length && lines[i].trimStart().startsWith('|')) {
      content.push(lines[i]);
      i++;
    }
    return { content: content.join('\n'), endLine: i - 1 };
  }

  private collectBlockquote(lines: string[], start: number): { content: string; endLine: number } {
    const content: string[] = [];
    let i = start;
    while (i < lines.length && lines[i].trimStart().startsWith('>')) {
      content.push(lines[i].replace(/^>\s?/, ''));
      i++;
    }
    return { content: content.join('\n'), endLine: i - 1 };
  }

  private collectCalloutBody(lines: string[], start: number): { content: string; endLine: number } {
    const content: string[] = [];
    let i = start + 1;
    while (i < lines.length && lines[i].trimStart().startsWith('>')) {
      content.push(lines[i].trimStart().replace(/\r$/, '').replace(/^>\s?/, ''));
      i++;
    }
    return { content: content.join('\n').trim(), endLine: i - 1 };
  }

  private collectList(lines: string[], start: number): { content: string; endLine: number } {
    const content: string[] = [];
    let i = start;
    while (i < lines.length) {
      const line = lines[i];
      if (line.trim() === '') { i++; continue; }
      if (/^[\s]*[-*+]\s/.test(line) || /^[\s]*\d+\.\s/.test(line)) {
        content.push(line);
        i++;
      } else if (line.startsWith('  ') || line.startsWith('\t')) {
        content.push(line);
        i++;
      } else {
        break;
      }
    }
    return { content: content.join('\n'), endLine: i - 1 };
  }

  private collectParagraph(lines: string[], start: number): { content: string; endLine: number } {
    const content: string[] = [];
    let i = start;
    while (i < lines.length) {
      const line = lines[i];
      if (line.trim() === '') break;
      if (line.trimStart().startsWith('#')) break;
      if (line.trimStart().startsWith('```')) break;
      if (line.trimStart().startsWith('$$')) break;
      if (line.trimStart().startsWith('|')) break;
      if (line.trimStart().startsWith('>')) break;
      if (/^[\s]*[-*+]\s/.test(line)) break;
      if (/^[\s]*\d+\.\s/.test(line)) break;
      if (/^[-*_]{3,}\s*$/.test(line.trim())) break;
      if (/^!\[.*\]\(.*\)\s*$/.test(line.trim())) break;
      content.push(line);
      i++;
    }
    return { content: content.join('\n'), endLine: Math.max(start, i - 1) };
  }

  private normalizeParagraphSoftBreaks(content: string, softLineBreaks = false): string {
    const lines = content.split('\n');
    let result = '';

    for (const rawLine of lines) {
      const hardBreak = softLineBreaks || /(?: {2,}|\\)\s*$/.test(rawLine);
      const line = rawLine.replace(/(?: {2,}|\\)\s*$/, '').trim();
      if (!line) continue;

      if (!result) {
        result = line;
      } else {
        result += this.getSoftBreakJoiner(result, line) + line;
      }

      if (hardBreak) {
        result += '\n';
      }
    }

    return result.trim();
  }

  private getSoftBreakJoiner(previous: string, next: string): string {
    if (!previous || !next || previous.endsWith('\n')) return '';

    const prevChar = Array.from(previous).pop() ?? '';
    const nextChar = Array.from(next)[0] ?? '';
    if (!prevChar || !nextChar) return '';

    if (this.isNoSpaceBefore(nextChar) || this.isNoSpaceAfter(prevChar)) {
      return '';
    }

    if (this.isCjkLike(prevChar) && this.isCjkLike(nextChar)) {
      return '';
    }

    return ' ';
  }

  private isNoSpaceBefore(char: string): boolean {
    return '，。！？；：、,.!?;:)]}）】》〉」』”’'.includes(char);
  }

  private isNoSpaceAfter(char: string): boolean {
    return '([{（【《〈「『“‘'.includes(char);
  }

  private isCjkLike(char: string): boolean {
    const cp = char.codePointAt(0) ?? 0;
    return (
      (cp >= 0x4e00 && cp <= 0x9fff) ||
      (cp >= 0x3400 && cp <= 0x4dbf) ||
      (cp >= 0x20000 && cp <= 0x2a6df) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0x3000 && cp <= 0x303f) ||
      (cp >= 0xff00 && cp <= 0xffef) ||
      (cp >= 0x3040 && cp <= 0x30ff) ||
      (cp >= 0xac00 && cp <= 0xd7af)
    );
  }
}
