import { describe, expect, test } from 'bun:test';
import { MarkdownParser, extractFrontmatterMeta } from '../markdown-parser';
import { renderBlock } from '../templates/blocks';
import { CALLOUT_STYLES } from '../templates/callout-styles';
import { BlockType } from '../types';

const parser = new MarkdownParser();

describe('Obsidian callout parsing', () => {
  test('parses basic [!tip] callout with default empty title', () => {
    const blocks = parser.parse('> [!tip]\n> 合同里写清楚验收口径。');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toEqual({
      type: BlockType.Callout,
      content: '合同里写清楚验收口径。',
      metadata: { calloutType: 'tip', title: '' },
    });
  });

  test('parses [!warning] with custom title and upper-case type', () => {
    const blocks = parser.parse(
      '> [!WARNING] 避坑提示\n> 注意多轮上下文漂移。',
    );
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toEqual({
      type: BlockType.Callout,
      content: '注意多轮上下文漂移。',
      metadata: { calloutType: 'warning', title: '避坑提示' },
    });
  });

  test('parses [!note] with multi-line body, blank quote line, and inline markdown', () => {
    const md = [
      '> [!note] 复盘备忘',
      '> 第一行包含 **加粗** 和 `code`。',
      '> 第二行继续。',
      '>',
      '> 第三段包含 ==高亮==。',
    ].join('\n');
    const blocks = parser.parse(md);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe(BlockType.Callout);
    expect(blocks[0].metadata).toEqual({
      calloutType: 'note',
      title: '复盘备忘',
    });
    expect(blocks[0].content).toBe(
      '第一行包含 **加粗** 和 `code`。\n第二行继续。\n\n第三段包含 ==高亮==。',
    );
  });

  test('parses title-only callout with empty body', () => {
    const blocks = parser.parse('> [!important] 关键结论');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toEqual({
      type: BlockType.Callout,
      content: '',
      metadata: { calloutType: 'important', title: '关键结论' },
    });
  });

  test('parses collapsible [!tip]- callout without leaking fold marker into title', () => {
    const blocks = parser.parse('> [!tip]- 折叠标题\n> 折叠内容');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toEqual({
      type: BlockType.Callout,
      content: '折叠内容',
      metadata: { calloutType: 'tip', title: '折叠标题' },
    });
  });

  test('parses CRLF callouts cleanly without stray carriage returns', () => {
    const blocks = parser.parse(
      '> [!tip] 标题\r\n> 第一行\r\n> 第二行\r\n\r\n后文',
    );
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toEqual({
      type: BlockType.Callout,
      content: '第一行\n第二行',
      metadata: { calloutType: 'tip', title: '标题' },
    });
    expect(blocks[1].type).toBe(BlockType.Paragraph);
  });

  test('leaves ordinary blockquotes untouched', () => {
    const blocks = parser.parse('> normal quote\n> second line');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toEqual({
      type: BlockType.Blockquote,
      content: 'normal quote\nsecond line',
    });
  });
});

describe('Callout HTML rendering', () => {
  test('maps semantic kinds and Chinese default titles when custom title is empty', () => {
    const tip = renderBlock({
      type: BlockType.Callout,
      content: '正文',
      metadata: { calloutType: 'hint', title: '' },
    });
    expect(tip).toContain('class="sr-callout sr-callout-tip"');
    expect(tip).toContain('data-callout="hint"');
    expect(tip).toContain('<div class="sr-callout-title">提示</div>');

    const warning = renderBlock({
      type: BlockType.Callout,
      content: '正文',
      metadata: { calloutType: 'danger', title: '' },
    });
    expect(warning).toContain('class="sr-callout sr-callout-warning"');
    expect(warning).toContain('data-callout="danger"');
    expect(warning).toContain('<div class="sr-callout-title">注意</div>');

    const quote = renderBlock({
      type: BlockType.Callout,
      content: '正文',
      metadata: { calloutType: 'cite', title: '' },
    });
    expect(quote).toContain('class="sr-callout sr-callout-quote"');
    expect(quote).toContain('data-callout="cite"');
    expect(quote).toContain('<div class="sr-callout-title">引用</div>');

    const note = renderBlock({
      type: BlockType.Callout,
      content: '正文',
      metadata: { calloutType: 'abstract', title: '' },
    });
    expect(note).toContain('class="sr-callout sr-callout-note"');
    expect(note).toContain('data-callout="abstract"');
    expect(note).toContain('<div class="sr-callout-title">备忘</div>');
  });

  test('renders inline markdown, paragraphs, and escapes HTML/attributes', () => {
    const html = renderBlock({
      type: BlockType.Callout,
      content:
        '第一行 **加粗** <script>alert(1)</script>\n第二行\n\n新段落 ==重点==',
      metadata: { calloutType: 'tip"><img src=x>', title: '自定义 *标题* <b>' },
    });
    expect(html).toContain('data-callout="tip&quot;&gt;&lt;img src=x&gt;"');
    expect(html).toContain('自定义 <em>标题</em> &lt;b&gt;');
    expect(html).toContain(
      '<div class="sr-callout-body"><p>第一行 <strong>加粗</strong> &lt;script&gt;alert(1)&lt;/script&gt;<br />第二行</p><p>新段落 <mark>重点</mark></p></div>',
    );
    expect(html).not.toContain('<script>');
  });

  test('omits sr-callout-body container when body is empty', () => {
    const html = renderBlock({
      type: BlockType.Callout,
      content: '   ',
      metadata: { calloutType: 'warning', title: '只有标题' },
    });
    expect(html).toBe(
      '<aside class="sr-callout sr-callout-warning" data-callout="warning"><div class="sr-callout-title">只有标题</div></aside>',
    );
    expect(html).not.toContain('sr-callout-body');
  });

  test('exports CALLOUT_STYLES without color-mix()', () => {
    expect(CALLOUT_STYLES).toContain('.sr-callout');
    expect(CALLOUT_STYLES).toContain('.sr-callout-tip');
    expect(CALLOUT_STYLES).toContain('.sr-callout-warning');
    expect(CALLOUT_STYLES).toContain('.sr-callout-note');
    expect(CALLOUT_STYLES).toContain('.sr-callout-quote');
    expect(CALLOUT_STYLES).toContain('border-left: 4px solid');
    expect(CALLOUT_STYLES).not.toContain('color-mix(');
  });
});

describe('extractFrontmatterMeta', () => {
  test('extracts subtitle, series, and plain cover path', () => {
    const md = [
      '---',
      'title: 文章标题',
      'subtitle: 一句话副标题',
      'series: AI 选型观察',
      'cover: hero.png',
      '---',
      '',
      '正文内容',
    ].join('\n');
    expect(extractFrontmatterMeta(md)).toEqual({
      subtitle: '一句话副标题',
      series: 'AI 选型观察',
      cover: 'hero.png',
    });
    expect(parser.parseFrontmatter(md)).toEqual({
      subtitle: '一句话副标题',
      series: 'AI 选型观察',
      cover: 'hero.png',
    });
  });

  test('resolves quoted and wikilink cover paths', () => {
    expect(
      extractFrontmatterMeta('---\ncover: "assets/cover.png"\n---\n'),
    ).toEqual({
      cover: 'assets/cover.png',
    });
    expect(extractFrontmatterMeta('---\ncover: "[[hero.png]]"\n---\n')).toEqual(
      {
        cover: 'hero.png',
      },
    );
    expect(
      extractFrontmatterMeta("---\ncover: '[[folder/hero.png|alt]]'\n---\n"),
    ).toEqual({
      cover: 'folder/hero.png',
    });
    expect(extractFrontmatterMeta('---\ncover: [[plain.webp]]\n---\n')).toEqual(
      {
        cover: 'plain.webp',
      },
    );
    expect(
      extractFrontmatterMeta('---\ncover: "![[embed.png]]"\n---\n'),
    ).toEqual({
      cover: 'embed.png',
    });
  });

  test('supports fallback keys for subtitle and explicit kicker for series', () => {
    expect(
      extractFrontmatterMeta('---\nsummary: 摘要文案\nkicker: 深度观察\n---\n'),
    ).toEqual({
      subtitle: '摘要文案',
      series: '深度观察',
    });
    expect(extractFrontmatterMeta('---\ndescription: 描述文案\n---\n')).toEqual(
      {
        subtitle: '描述文案',
      },
    );
    expect(
      extractFrontmatterMeta(
        '---\nsubtitle: 主副标\nsummary: 忽略\nseries: 主系列\nkicker: 忽略\n---\n',
      ),
    ).toEqual({
      subtitle: '主副标',
      series: '主系列',
    });
  });

  test('does not leak tag, tags, or category into series', () => {
    expect(
      extractFrontmatterMeta('---\ntags: "#经典阅读 #散文赏析 #笔记"\n---\n'),
    ).toEqual({});
    expect(extractFrontmatterMeta('---\ntags: [AI, 职场]\n---\n')).toEqual({});
    expect(extractFrontmatterMeta('---\ntags:\n  - 组织管理\n---\n')).toEqual(
      {},
    );
    expect(extractFrontmatterMeta('---\ntag: 随笔\n---\n')).toEqual({});
    expect(extractFrontmatterMeta('---\ncategory: 专栏\n---\n')).toEqual({});
    expect(
      extractFrontmatterMeta(
        '---\nsubtitle: 副标题\ntags: [AI, 职场]\ncategory: 专栏\n---\n',
      ),
    ).toEqual({
      subtitle: '副标题',
    });
  });

  test('preserves hashes inside quoted scalars and strips unquoted comments', () => {
    expect(
      extractFrontmatterMeta(
        '---\nsubtitle: "第 #1 期观察"\nseries: 专栏 # trailing comment\n---\n',
      ),
    ).toEqual({
      subtitle: '第 #1 期观察',
      series: '专栏',
    });
  });

  test('returns empty object when frontmatter is missing or empty', () => {
    expect(extractFrontmatterMeta('# No frontmatter\n\nBody')).toEqual({});
    expect(extractFrontmatterMeta('---\n\n---\n')).toEqual({});
    expect(extractFrontmatterMeta('')).toEqual({});
  });

  test('never throws on malformed YAML frontmatter', () => {
    const malformed = [
      '---',
      '::: broken yaml',
      'tags: [unclosed',
      'subtitle: 仍然可用',
      '---',
      'Body',
    ].join('\n');
    expect(() => extractFrontmatterMeta(malformed)).not.toThrow();
    expect(extractFrontmatterMeta(malformed)).toEqual({
      subtitle: '仍然可用',
    });

    const garbage = '---\n{{{[[[\n---\n';
    expect(extractFrontmatterMeta(garbage)).toEqual({});
  });
});
