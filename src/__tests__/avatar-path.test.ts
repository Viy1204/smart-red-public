import './dom-setup';
import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { absolutePathToFileUrl, RedView } from '../view';
import { DEFAULT_SETTINGS, type SmartRedSettings } from '../settings';
import { MarkdownParser, extractFrontmatterMeta } from '../markdown-parser';
import { compileWeChatArticle } from '../wechat-compiler';
import { getTemplate } from '../templates/gallery';
import { resolveTemplateSemanticTokens } from '../palettes';
import { App, TFile, WorkspaceLeaf } from './obsidian-mock';
import { BlockType } from '../types';

function makeSettings(overrides: Partial<SmartRedSettings> = {}): SmartRedSettings {
  return {
    ...DEFAULT_SETTINGS,
    theme: { ...DEFAULT_SETTINGS.theme },
    cover: { ...DEFAULT_SETTINGS.cover },
    user: { ...DEFAULT_SETTINGS.user },
    wechat: { ...DEFAULT_SETTINGS.wechat },
    ...overrides,
  };
}

describe('absolutePathToFileUrl', () => {
  test('converts a Windows absolute path to a file:// URL', () => {
    expect(absolutePathToFileUrl('C:\\Users\\x\\a b.png')).toBe('file:///C:/Users/x/a%20b.png');
  });

  test('percent-encodes non-ASCII filenames (e.g. CJK)', () => {
    const url = absolutePathToFileUrl('C:\\Users\\x\\Pictures\\头像图片_562.png');
    expect(url).not.toBeNull();
    expect(url!.startsWith('file:///C:/Users/x/Pictures/')).toBe(true);
    expect(/头像图片/.test(url!)).toBe(false);
    expect(url!.endsWith('_562.png')).toBe(true);
    expect(decodeURI(url!)).toBe('file:///C:/Users/x/Pictures/头像图片_562.png');
  });

  test('converts a POSIX absolute path', () => {
    expect(absolutePathToFileUrl('/Users/x/photo.png')).toBe('file:///Users/x/photo.png');
  });

  test('returns null for UNC and network-share path variants', () => {
    for (const unc of [
      '\\\\example.invalid\\share\\canary.png',
      '//example.invalid/share/canary.png',
      '/\\example.invalid/share/canary.png',
      '\\/example.invalid/share/canary.png',
      '%5C%5Cexample.invalid%5Cshare%5Ccanary.png',
      '%2F%2Fexample.invalid%2Fshare%2Fcanary.png',
    ]) {
      expect(absolutePathToFileUrl(unc)).toBeNull();
    }
  });

  test('returns null for URLs, vault-relative paths and bare file names', () => {
    expect(absolutePathToFileUrl('https://example.com/a.png')).toBeNull();
    expect(absolutePathToFileUrl('images/avatar.png')).toBeNull();
    expect(absolutePathToFileUrl('avatar.png')).toBeNull();
  });
});

describe('RedView note image vs avatar path restrictions', () => {
  const originalImage = (window as any).Image;
  let loadedSrcs: string[];
  let app: App;
  let view: RedView;
  let activeFile: TFile;

  beforeEach(() => {
    loadedSrcs = [];
    class RecordingImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 640;
      naturalHeight = 480;
      width = 640;
      height = 480;
      set src(value: string) {
        loadedSrcs.push(value);
        setTimeout(() => this.onload?.(), 0);
      }
    }
    (window as any).Image = RecordingImage;
    app = new App();
    activeFile = new TFile('notes/post.md', 'post.md', 'md');
    app.vault.getResourcePath = (file: any) => `app://resource/${file.path}`;
    const leaf = new WorkspaceLeaf(app);
    view = new RedView(leaf as any, makeSettings());
    (view as any).app = app;
  });

  afterEach(async () => {
    await view.onClose();
    (window as any).Image = originalImage;
  });

  test('rejects file://, absolute, UNC, and escaping traversal paths in note images and covers', async () => {
    const markdown = [
      '---',
      'cover: file:///tmp/outside-vault-canary.png',
      '---',
      '# Title',
      '![unc](\\\\example.invalid\\share\\canary.png)',
      '![unc-slash](//example.invalid/share/canary.png)',
      '![unc-mixed](/\\example.invalid/share/canary.png)',
      '![unc-encoded](%5C%5Cexample.invalid%5Cshare%5Ccanary.png)',
      '![posix](/tmp/outside-vault-canary.png)',
      '![win](C:\\Users\\x\\canary.png)',
      '![fileurl](file:///tmp/outside-vault-canary.png)',
      '![fileurl-upper](FILE:///tmp/outside-vault-canary.png)',
      '![fileurl-unc](file://example.invalid/share/canary.png)',
      '![traversal](../../outside-vault-canary.png)',
      '![encoded-traversal](%2e%2e/%2e%2e/outside-vault-canary.png)',
    ].join('\n');

    const meta = extractFrontmatterMeta(markdown);
    const parser = new MarkdownParser();
    const rawBlocks = parser.parse(markdown);

    const resolvedCover = await (view as any).resolveCoverImage(meta.cover, activeFile);
    const preparedBlocks = await (view as any).prepareBlocksForRender(rawBlocks, activeFile);

    expect(resolvedCover).toBe('');
    expect(preparedBlocks.filter((block: any) => block.type === BlockType.Image)).toHaveLength(0);
    expect(loadedSrcs).toEqual([]);
  });

  test('keeps vault-relative images, wikilinks, and https images working in note mode', async () => {
    const vaultFiles: Record<string, TFile> = {
      'images/pic.png': new TFile('images/pic.png', 'pic.png', 'png'),
      'notes/local.png': new TFile('notes/local.png', 'local.png', 'png'),
      'shared.png': new TFile('shared.png', 'shared.png', 'png'),
    };
    app.vault.getAbstractFileByPath = (path: string) => vaultFiles[path] ?? null;
    (app as any).metadataCache = {
      getFirstLinkpathDest: (linkpath: string) =>
        linkpath === 'wiki.png' ? new TFile('attachments/wiki.png', 'wiki.png', 'png') : null,
    };

    const preparedBlocks = await (view as any).prepareBlocksForRender(
      [
        { type: BlockType.Image, content: 'images/pic.png' },
        { type: BlockType.Image, content: './local.png' },
        { type: BlockType.Image, content: '../shared.png' },
        { type: BlockType.Image, content: 'wiki.png' },
        { type: BlockType.Image, content: 'https://example.com/remote.png' },
      ],
      activeFile
    );

    expect(preparedBlocks.map((block: any) => block.content)).toEqual([
      'app://resource/images/pic.png',
      'app://resource/notes/local.png',
      'app://resource/shared.png',
      'app://resource/attachments/wiki.png',
      'https://example.com/remote.png',
    ]);
  });

  test('allows local Windows and POSIX avatar paths in settings while blocking UNC avatars', async () => {
    (view as any).pluginSettings = makeSettings({
      user: { ...DEFAULT_SETTINGS.user, avatar: 'C:\\Users\\x\\avatar.png' },
    });
    expect(await (view as any).resolveAvatar(activeFile)).toBe('file:///C:/Users/x/avatar.png');

    (view as any).pluginSettings = makeSettings({
      user: { ...DEFAULT_SETTINGS.user, avatar: '/Users/x/avatar.png' },
    });
    expect(await (view as any).resolveAvatar(activeFile)).toBe('file:///Users/x/avatar.png');

    loadedSrcs = [];
    for (const unc of [
      '\\\\example.invalid\\share\\avatar.png',
      '//example.invalid/share/avatar.png',
      'file://example.invalid/share/avatar.png',
    ]) {
      (view as any).pluginSettings = makeSettings({
        user: { ...DEFAULT_SETTINGS.user, avatar: unc },
      });
      expect(await (view as any).resolveAvatar(activeFile)).toBe('');
    }
    expect(loadedSrcs).toEqual([]);
  });

  test('omits img tags in WeChat preview for rejected note image paths while keeping vault images', () => {
    app.vault.getAbstractFileByPath = (path: string) =>
      path === 'images/safe.png' ? new TFile(path, 'safe.png', 'png') : null;
    const template = getTemplate(DEFAULT_SETTINGS.template);
    const result = compileWeChatArticle({
      title: 'WeChat Security',
      blocks: [
        { type: BlockType.Image, content: 'file:///tmp/outside-vault-canary.png' },
        { type: BlockType.Image, content: '\\\\example.invalid\\share\\canary.png' },
        { type: BlockType.Image, content: '/tmp/outside-vault-canary.png' },
        { type: BlockType.Image, content: 'images/safe.png' },
      ],
      template,
      tokens: resolveTemplateSemanticTokens(template, DEFAULT_SETTINGS.theme),
      options: DEFAULT_SETTINGS.wechat,
      resolvePreviewImageSrc: (rawSrc) => (view as any).resolveImageSource(rawSrc, activeFile),
    });

    expect(result.previewHtml).not.toContain('file://');
    expect(result.previewHtml).not.toContain('example.invalid');
    expect(result.previewHtml).not.toContain('/tmp/outside-vault-canary.png');
    expect(result.previewHtml).toContain('<img src="app://resource/images/safe.png"');
  });
});
