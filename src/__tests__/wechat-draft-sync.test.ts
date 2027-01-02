import './dom-setup';
import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { BlockType, type FrontmatterMeta, type SemanticBlock } from '../types';
import { DEFAULT_SETTINGS, SmartRedSettingTab, type SmartRedSettings } from '../settings';
import { getTemplate } from '../templates/gallery';
import { resolveTemplateSemanticTokens } from '../palettes';
import { compileWeChatArticle } from '../wechat-compiler';
import {
  WeChatApiClient,
  WeChatApiError,
  normalizeWeChatDraftSyncSettings,
  resolveVaultImageFile,
  sanitizeSecrets,
  syncArticleToWeChatDraft,
  type WeChatAccountProfile,
  type WeChatDraftSyncSettings,
} from '../wechat-api';
import { WeChatInspectorModal } from '../wechat-inspector-modal';
import { RedView } from '../view';
import SmartRedPlugin from '../main';
import { App, Notice, TFile, WorkspaceLeaf, setMockRequestUrlHandler } from './obsidian-mock';

function makeBytes(text: string): ArrayBuffer {
  const bytes = new TextEncoder().encode(text);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

function makeAccount(overrides: Partial<WeChatAccountProfile> = {}): WeChatAccountProfile {
  return {
    id: 'acc-1',
    name: '测试公众号',
    appId: 'wx1234567890abcdef',
    appSecret: 'super-secret-value-999',
    ...overrides,
  };
}

function makeSettings(overrides: Partial<SmartRedSettings> = {}): SmartRedSettings {
  return {
    ...DEFAULT_SETTINGS,
    theme: { ...DEFAULT_SETTINGS.theme },
    cover: { ...DEFAULT_SETTINGS.cover },
    user: { ...DEFAULT_SETTINGS.user },
    wechat: { ...DEFAULT_SETTINGS.wechat },
    wechatDraftSync: {
      enabled: false,
      accounts: [],
      activeAccountId: undefined,
      proxyUrl: '',
    },
    ...overrides,
  };
}

describe('wechat compiler uploadedImageUrls rewriting', () => {
  test('replaces local images with uploaded URLs and clears localImages audit', () => {
    const template = getTemplate('swiss-gallery');
    const tokens = resolveTemplateSemanticTokens(template, DEFAULT_SETTINGS.theme);
    const blocks: SemanticBlock[] = [
      { type: BlockType.Paragraph, content: '正文段落' },
      { type: BlockType.Image, content: 'assets/chart.png', metadata: { alt: '架构图' } },
      { type: BlockType.Image, content: 'unmapped.png', metadata: { alt: '未上传图' } },
    ];

    const result = compileWeChatArticle({
      title: '测试文章',
      blocks,
      template,
      tokens,
      options: DEFAULT_SETTINGS.wechat,
      uploadedImageUrls: {
        'assets/chart.png': 'https://mmbiz.qpic.cn/mmbiz_png/uploaded-chart/0',
      },
    });

    expect(result.html).toContain('<img src="https://mmbiz.qpic.cn/mmbiz_png/uploaded-chart/0" alt="架构图"');
    expect(result.html).not.toContain('[本地图片待补传：chart.png]');
    expect(result.html).toContain('[本地图片待补传：unmapped.png]');
    expect(result.audit.hasStyleTag).toBe(false);
    expect(result.audit.hasClassAttr).toBe(false);
    expect(result.audit.hasCssVar).toBe(false);
    expect(result.audit.hasUnsafeLocalSrc).toBe(false);
    expect(result.audit.localImages).toHaveLength(1);
    expect(result.audit.localImages[0].fileName).toBe('unmapped.png');
  });

  test('ignores unsafe uploaded URLs and keeps placeholder fallback', () => {
    const template = getTemplate('swiss-gallery');
    const tokens = resolveTemplateSemanticTokens(template, DEFAULT_SETTINGS.theme);
    const result = compileWeChatArticle({
      title: '安全校验',
      blocks: [{ type: BlockType.Image, content: 'local.png' }],
      template,
      tokens,
      options: DEFAULT_SETTINGS.wechat,
      uploadedImageUrls: {
        'local.png': 'file:///etc/passwd',
      },
    });

    expect(result.html).toContain('[本地图片待补传：local.png]');
    expect(result.audit.hasUnsafeLocalSrc).toBe(false);
    expect(result.audit.localImages).toHaveLength(1);
  });
});

describe('resolveVaultImageFile', () => {
  test('resolves wikilinks, relative paths, encoded paths, and frontmatter covers', () => {
    const wikiFile = new TFile('attachments/diagram.png', 'diagram.png', 'png');
    const relFile = new TFile('posts/assets/photo.jpg', 'photo.jpg', 'jpg');
    const encodedFile = new TFile('posts/my image.png', 'my image.png', 'png');
    const percentFile = new TFile('posts/100%chart.png', '100%chart.png', 'png');
    const coverFile = new TFile('covers/hero.png', 'hero.png', 'png');

    const filesByPath = new Map<string, TFile>([
      [wikiFile.path, wikiFile],
      [relFile.path, relFile],
      [encodedFile.path, encodedFile],
      [percentFile.path, percentFile],
      [coverFile.path, coverFile],
    ]);

    const app = new App();
    app.vault.getAbstractFileByPath = (path: string) => filesByPath.get(path) ?? null;
    (app as any).metadataCache = {
      getFirstLinkpathDest: (link: string) => {
        if (link === 'diagram.png') return wikiFile;
        if (link === 'hero.png') return coverFile;
        return null;
      },
    };

    expect(resolveVaultImageFile(app as any, '![[diagram.png|说明]]', 'posts/note.md')).toBe(wikiFile);
    expect(resolveVaultImageFile(app as any, '[[hero.png]]', 'posts/note.md')).toBe(coverFile);
    expect(resolveVaultImageFile(app as any, './assets/photo.jpg', 'posts/note.md')).toBe(relFile);
    expect(resolveVaultImageFile(app as any, 'my%20image.png', 'posts/note.md')).toBe(encodedFile);
    expect(resolveVaultImageFile(app as any, '100%chart.png', 'posts/note.md')).toBe(percentFile);
    expect(resolveVaultImageFile(app as any, 'https://example.com/a.png', 'posts/note.md')).toBeNull();
    expect(resolveVaultImageFile(app as any, '/abs/local/a.png', 'posts/note.md')).toBeNull();
  });
});

describe('WeChatApiClient token caching, proxy routing, deduplication, and errors', () => {
  test('caches access token until expiry and routes through custom proxy URL', async () => {
    let now = 1_000_000;
    const calls: string[] = [];
    const client = new WeChatApiClient({
      now: () => now,
      requestUrl: async (req: any) => {
        calls.push(req.url);
        return {
          status: 200,
          json: { access_token: `tok-${calls.length}`, expires_in: 7200 },
          text: '',
          headers: {},
          arrayBuffer: new ArrayBuffer(0),
        };
      },
    });

    const account = makeAccount();
    const proxy = 'https://my-proxy.workers.dev///';

    const t1 = await client.getAccessToken(account, proxy);
    const t2 = await client.getAccessToken(account, proxy);
    expect(t1).toBe('tok-1');
    expect(t2).toBe('tok-1');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toStartWith('https://my-proxy.workers.dev/cgi-bin/token?');

    now += 7000 * 1000;
    const t3 = await client.getAccessToken(account, proxy);
    expect(t3).toBe('tok-2');
    expect(calls).toHaveLength(2);
  });

  test('retries once when access token expires mid-flight (errcode 42001)', async () => {
    let tokenCalls = 0;
    let uploadCalls = 0;
    const client = new WeChatApiClient({
      requestUrl: async (req: any) => {
        if (req.url.includes('/cgi-bin/token')) {
          tokenCalls += 1;
          return {
            status: 200,
            json: { access_token: `tok-${tokenCalls}`, expires_in: 7200 },
            text: '',
            headers: {},
            arrayBuffer: new ArrayBuffer(0),
          };
        }
        uploadCalls += 1;
        if (uploadCalls === 1) {
          return {
            status: 200,
            json: { errcode: 42001, errmsg: 'access_token expired' },
            text: '',
            headers: {},
            arrayBuffer: new ArrayBuffer(0),
          };
        }
        return {
          status: 200,
          json: { url: 'https://mmbiz.qpic.cn/retried.png' },
          text: '',
          headers: {},
          arrayBuffer: new ArrayBuffer(0),
        };
      },
    });

    const uploaded = await client.uploadInlineImage(makeAccount(), '', 'a.png', makeBytes('png-1'));
    expect(uploaded.url).toBe('https://mmbiz.qpic.cn/retried.png');
    expect(tokenCalls).toBe(2);
    expect(uploadCalls).toBe(2);
  });

  test('deduplicates inline and cover uploads by binary content hash', async () => {
    let inlineUploadCount = 0;
    let coverUploadCount = 0;
    const client = new WeChatApiClient({
      requestUrl: async (req: any) => {
        if (req.url.includes('/cgi-bin/token')) {
          return { status: 200, json: { access_token: 'tok-dedup', expires_in: 7200 }, text: '', headers: {}, arrayBuffer: new ArrayBuffer(0) };
        }
        if (req.url.includes('/cgi-bin/media/uploadimg')) {
          inlineUploadCount += 1;
          return { status: 200, json: { url: `https://mmbiz.qpic.cn/img-${inlineUploadCount}.png` }, text: '', headers: {}, arrayBuffer: new ArrayBuffer(0) };
        }
        if (req.url.includes('/cgi-bin/material/add_material')) {
          coverUploadCount += 1;
          return { status: 200, json: { media_id: `thumb-${coverUploadCount}` }, text: '', headers: {}, arrayBuffer: new ArrayBuffer(0) };
        }
        throw new Error(`Unexpected URL: ${req.url}`);
      },
    });

    const account = makeAccount();
    const sameBytes = makeBytes('identical-image-payload');
    const first = await client.uploadInlineImage(account, '', 'a.png', sameBytes);
    const second = await client.uploadInlineImage(account, '', 'copy-of-a.png', makeBytes('identical-image-payload'));
    expect(first).toEqual({ url: 'https://mmbiz.qpic.cn/img-1.png', reused: false });
    expect(second).toEqual({ url: 'https://mmbiz.qpic.cn/img-1.png', reused: true });
    expect(inlineUploadCount).toBe(1);

    const c1 = await client.uploadCoverImage(account, '', 'cover.png', sameBytes);
    const c2 = await client.uploadCoverImage(account, '', 'cover2.png', makeBytes('identical-image-payload'));
    expect(c1).toEqual({ mediaId: 'thumb-1', reused: false });
    expect(c2).toEqual({ mediaId: 'thumb-1', reused: true });
    expect(coverUploadCount).toBe(1);
  });

  test('maps WeChat API errors to actionable messages and scrubs secrets', async () => {
    const account = makeAccount({ appSecret: 'TOP_SECRET_12345' });

    const runWithError = async (errcode: number, errmsg: string) => {
      const client = new WeChatApiClient({
        requestUrl: async () => ({
          status: 200,
          json: { errcode, errmsg },
          text: '',
          headers: {},
          arrayBuffer: new ArrayBuffer(0),
        }),
      });
      try {
        await client.getAccessToken(account, '');
        throw new Error('Expected WeChatApiError');
      } catch (error) {
        expect(error).toBeInstanceOf(WeChatApiError);
        return error as WeChatApiError;
      }
    };

    const ipErr = await runWithError(40164, 'invalid ip 1.2.3.4 not in whitelist');
    expect(ipErr.errcode).toBe(40164);
    expect(ipErr.userMessage).toContain('IP 白名单');
    expect(ipErr.userMessage).toContain('代理地址');

    const secretErr = await runWithError(40125, 'invalid appsecret TOP_SECRET_12345');
    expect(secretErr.errcode).toBe(40125);
    expect(secretErr.userMessage).toContain('AppID 或 AppSecret 无效');
    expect(secretErr.userMessage).not.toContain('TOP_SECRET_12345');

    const sizeErr = await runWithError(45001, 'media size out of limit');
    expect(sizeErr.errcode).toBe(45001);
    expect(sizeErr.userMessage).toContain('过大');

    const sanitized = sanitizeSecrets(
      'failed GET https://api.weixin.qq.com/cgi-bin/token?secret=TOP_SECRET_12345&access_token=abc999',
      ['TOP_SECRET_12345']
    );
    expect(sanitized).not.toContain('TOP_SECRET_12345');
    expect(sanitized).not.toContain('abc999');
  });
});

describe('syncArticleToWeChatDraft end-to-end and local-first guardrails', () => {
  afterEach(() => {
    setMockRequestUrlHandler(null);
    Notice.history = [];
  });

  test('uploads local images + frontmatter cover, pushes draft, and reuses cache on second push', async () => {
    const noteFile = new TFile('notes/article.md', 'article.md', 'md');
    const inlineFile = new TFile('notes/diagram.png', 'diagram.png', 'png');
    const coverFile = new TFile('covers/cover.jpg', 'cover.jpg', 'jpg');

    const app = new App();
    app.vault.getAbstractFileByPath = (path: string) => {
      if (path === inlineFile.path) return inlineFile;
      if (path === coverFile.path) return coverFile;
      return null;
    };
    app.vault.readBinary = async (file: TFile) => {
      if (file.path === inlineFile.path) return makeBytes('inline-png-bytes');
      if (file.path === coverFile.path) return makeBytes('cover-jpg-bytes');
      throw new Error(`Missing file ${file.path}`);
    };
    (app as any).metadataCache = {
      getFirstLinkpathDest: (link: string) => (link === 'diagram.png' ? inlineFile : null),
    };

    const requests: Array<{ url: string; body?: any }> = [];
    const client = new WeChatApiClient({
      requestUrl: async (req: any) => {
        requests.push({ url: req.url, body: req.body });
        if (req.url.includes('/cgi-bin/token')) {
          return { status: 200, json: { access_token: 'tok-e2e', expires_in: 7200 }, text: '', headers: {}, arrayBuffer: new ArrayBuffer(0) };
        }
        if (req.url.includes('/cgi-bin/media/uploadimg')) {
          return { status: 200, json: { url: 'https://mmbiz.qpic.cn/mmbiz_png/inline-1/0' }, text: '', headers: {}, arrayBuffer: new ArrayBuffer(0) };
        }
        if (req.url.includes('/cgi-bin/material/add_material')) {
          return { status: 200, json: { media_id: 'cover-media-001' }, text: '', headers: {}, arrayBuffer: new ArrayBuffer(0) };
        }
        if (req.url.includes('/cgi-bin/draft/add')) {
          return { status: 200, json: { media_id: 'draft-media-777' }, text: '', headers: {}, arrayBuffer: new ArrayBuffer(0) };
        }
        throw new Error(`Unexpected URL ${req.url}`);
      },
    });

    const draftSync: WeChatDraftSyncSettings = {
      enabled: true,
      accounts: [makeAccount()],
      activeAccountId: 'acc-1',
      proxyUrl: '',
    };
    const template = getTemplate('swiss-gallery');
    const tokens = resolveTemplateSemanticTokens(template, DEFAULT_SETTINGS.theme);
    const blocks: SemanticBlock[] = [
      { type: BlockType.Paragraph, content: '第一段' },
      { type: BlockType.Image, content: 'diagram.png', metadata: { alt: '示意图' } },
    ];
    const meta: FrontmatterMeta = {
      subtitle: '这是文章摘要',
      cover: 'covers/cover.jpg',
    };

    const progressMessages: string[] = [];
    const first = await syncArticleToWeChatDraft({
      app: app as any,
      client,
      draftSync,
      sourceFile: noteFile,
      title: '我的公众号文章',
      author: '作者名',
      blocks,
      meta,
      template,
      tokens,
      wechatOptions: DEFAULT_SETTINGS.wechat,
      onProgress: (msg) => progressMessages.push(msg),
    });

    expect(first.mediaId).toBe('draft-media-777');
    expect(first.uploadedImages).toBe(1);
    expect(first.reusedImages).toBe(0);
    expect(first.compiled.audit.localImages).toHaveLength(0);
    expect(first.compiled.audit.hasUnsafeLocalSrc).toBe(false);
    expect(first.compiled.html).toContain('https://mmbiz.qpic.cn/mmbiz_png/inline-1/0');
    expect(first.compiled.html).not.toContain('[本地图片待补传');
    expect(first.compiled.html).not.toContain('super-secret-value-999');
    expect(progressMessages.length).toBeGreaterThanOrEqual(3);

    const draftCall = requests.find((r) => r.url.includes('/cgi-bin/draft/add'))!;
    const draftPayload = JSON.parse(draftCall.body);
    expect(draftPayload.articles[0].title).toBe('我的公众号文章');
    expect(draftPayload.articles[0].author).toBe('作者名');
    expect(draftPayload.articles[0].digest).toBe('这是文章摘要');
    expect(draftPayload.articles[0].thumb_media_id).toBe('cover-media-001');
    expect(draftPayload.articles[0].content).toContain('https://mmbiz.qpic.cn/mmbiz_png/inline-1/0');

    const second = await syncArticleToWeChatDraft({
      app: app as any,
      client,
      draftSync,
      sourceFile: noteFile,
      title: '我的公众号文章',
      author: '作者名',
      blocks,
      meta,
      template,
      tokens,
      wechatOptions: DEFAULT_SETTINGS.wechat,
    });

    expect(second.uploadedImages).toBe(0);
    expect(second.reusedImages).toBe(1);
    expect(requests.filter((r) => r.url.includes('/cgi-bin/media/uploadimg'))).toHaveLength(1);
    expect(requests.filter((r) => r.url.includes('/cgi-bin/material/add_material'))).toHaveLength(1);
    expect(requests.filter((r) => r.url.includes('/cgi-bin/draft/add'))).toHaveLength(2);
  });

  test('makes zero network requests when Draft Box sync is disabled by default', async () => {
    let networkCalls = 0;
    setMockRequestUrlHandler(async () => {
      networkCalls += 1;
      throw new Error('Should not be called');
    });

    expect(DEFAULT_SETTINGS.wechatDraftSync.enabled).toBe(false);

    const app = new App();
    const noteFile = new TFile('post.md', 'post.md', 'md');
    app.workspace.getActiveFile = () => noteFile;
    app.vault.read = async () => '# 标题\n\n![[local.png]]';

    const leaf = new WorkspaceLeaf(app);
    const view = new RedView(leaf as any, makeSettings({ outputMode: 'wechat' }));
    (view as any).app = app;
    await view.onOpen();
    await (view as any).doRefresh();

    const syncBtn = view.containerEl.querySelector('.smart-red-wechat-sync-btn') as HTMLButtonElement;
    expect(syncBtn.hidden).toBe(true);
    expect((view as any).lastWeChatResult).not.toBeNull();
    expect(networkCalls).toBe(0);

    await view.onClose();
  });

  test('shows Draft Box sync button in toolbar and inspector modal when enabled', async () => {
    let syncCalled = false;
    setMockRequestUrlHandler(async (req: any) => {
      if (req.url.includes('/cgi-bin/token')) {
        return { status: 200, json: { access_token: 'tok-ui', expires_in: 7200 }, text: '', headers: {}, arrayBuffer: new ArrayBuffer(0) };
      }
      if (req.url.includes('/cgi-bin/media/uploadimg')) {
        return { status: 200, json: { url: 'https://mmbiz.qpic.cn/ui.png' }, text: '', headers: {}, arrayBuffer: new ArrayBuffer(0) };
      }
      if (req.url.includes('/cgi-bin/material/add_material')) {
        return { status: 200, json: { media_id: 'thumb-ui' }, text: '', headers: {}, arrayBuffer: new ArrayBuffer(0) };
      }
      if (req.url.includes('/cgi-bin/draft/add')) {
        syncCalled = true;
        return { status: 200, json: { media_id: 'draft-ui' }, text: '', headers: {}, arrayBuffer: new ArrayBuffer(0) };
      }
      throw new Error(`Unexpected URL ${req.url}`);
    });

    const app = new App();
    const noteFile = new TFile('post.md', 'post.md', 'md');
    const imgFile = new TFile('local.png', 'local.png', 'png');
    app.workspace.getActiveFile = () => noteFile;
    app.vault.read = async () => '# 标题\n\n![[local.png]]';
    app.vault.getAbstractFileByPath = (p: string) => (p === 'local.png' ? imgFile : null);
    app.vault.readBinary = async () => makeBytes('img-bytes');

    const leaf = new WorkspaceLeaf(app);
    const view = new RedView(
      leaf as any,
      makeSettings({
        outputMode: 'wechat',
        wechatDraftSync: {
          enabled: true,
          accounts: [makeAccount()],
          activeAccountId: 'acc-1',
          proxyUrl: '',
        },
      })
    );
    (view as any).app = app;
    await view.onOpen();
    await (view as any).doRefresh();

    const syncBtn = view.containerEl.querySelector('.smart-red-wechat-sync-btn') as HTMLButtonElement;
    expect(syncBtn.hidden).toBe(false);

    const modal = new WeChatInspectorModal(
      app as any,
      (view as any).lastWeChatResult,
      'ignore',
      () => {},
      () => (view as any).syncWeChatDraft()
    );
    modal.open();
    const modalSyncBtn = modal.contentEl.querySelector('.smart-red-inspector-sync-btn') as HTMLButtonElement;
    expect(modalSyncBtn).not.toBeNull();
    expect(modalSyncBtn.textContent).toBe('同步草稿箱');

    await (view as any).syncWeChatDraft();
    expect(syncCalled).toBe(true);
    expect(Notice.history.some((m) => m.includes('已同步到「测试公众号」草稿箱'))).toBe(true);

    modal.close();
    await view.onClose();
  });

  test('normalizes settings and renders opt-in Draft Box sync controls in SmartRedSettingTab', async () => {
    Notice.history = [];
    let tokenRequested = false;
    setMockRequestUrlHandler(async (req: any) => {
      if (req.url.includes('/cgi-bin/token')) {
        tokenRequested = true;
        return { status: 200, json: { access_token: 'tok-test', expires_in: 7200 }, text: '', headers: {}, arrayBuffer: new ArrayBuffer(0) };
      }
      throw new Error(`Unexpected URL ${req.url}`);
    });

    const normalized = normalizeWeChatDraftSyncSettings({
      enabled: true,
      accounts: [{ id: 'a1', name: '主号', appId: 'wx1', appSecret: 'sec1' }],
      proxyUrl: ' https://worker.example.dev ',
    });
    expect(normalized.enabled).toBe(true);
    expect(normalized.activeAccountId).toBe('a1');
    expect(normalized.proxyUrl).toBe('https://worker.example.dev');

    const app = new App();
    const plugin = new SmartRedPlugin(app as any, {} as any);
    plugin.settings = makeSettings({
      wechatDraftSync: {
        enabled: true,
        accounts: [makeAccount()],
        activeAccountId: 'acc-1',
        proxyUrl: 'https://worker.example.dev',
      },
    });
    plugin.saveSettings = async () => {};
    plugin.refreshView = () => {};

    const tab = new SmartRedSettingTab(app as any, plugin);
    tab.display();

    const secretInput = Array.from(tab.containerEl.querySelectorAll('input')).find(
      (el) => el.type === 'password'
    );
    expect(secretInput).not.toBeUndefined();

    const testBtn = Array.from(tab.containerEl.querySelectorAll('button')).find(
      (btn) => btn.textContent === '测试连接'
    );
    expect(testBtn).not.toBeUndefined();
    testBtn!.click();
    await new Promise((r) => setTimeout(r, 10));

    expect(tokenRequested).toBe(true);
    expect(Notice.history.some((m) => m.includes('连接成功：测试公众号'))).toBe(true);
  });
});
