import { App, TFile, requestUrl, type RequestUrlParam, type RequestUrlResponse } from 'obsidian';
import { BlockType, type FrontmatterMeta, type SemanticBlock } from './types';
import {
  compileWeChatArticle,
  type WeChatCompileResult,
  type WeChatSettings,
} from './wechat-compiler';
import type { Template } from './templates/types';
import type { SemanticPaletteTokens } from './palettes';

export const WECHAT_API_BASE_URL = 'https://api.weixin.qq.com';

export interface WeChatAccountProfile {
  id: string;
  name: string;
  appId: string;
  appSecret: string;
}

export interface WeChatDraftSyncSettings {
  enabled: boolean;
  accounts: WeChatAccountProfile[];
  activeAccountId?: string;
  proxyUrl: string;
}

export const DEFAULT_WECHAT_DRAFT_SYNC_SETTINGS: WeChatDraftSyncSettings = {
  enabled: false,
  accounts: [],
  activeAccountId: undefined,
  proxyUrl: '',
};

export function cloneDefaultWeChatDraftSyncSettings(): WeChatDraftSyncSettings {
  return {
    enabled: false,
    accounts: [],
    activeAccountId: undefined,
    proxyUrl: '',
  };
}

export function normalizeWeChatDraftSyncSettings(
  raw?: Partial<WeChatDraftSyncSettings> | null
): WeChatDraftSyncSettings {
  const accounts: WeChatAccountProfile[] = Array.isArray(raw?.accounts)
    ? (raw!.accounts as unknown[])
        .filter((item): item is Partial<WeChatAccountProfile> => Boolean(item && typeof item === 'object'))
        .map((item, index) => ({
          id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `account-${index + 1}`,
          name: typeof item.name === 'string' ? item.name.trim() : '',
          appId: typeof item.appId === 'string' ? item.appId.trim() : '',
          appSecret: typeof item.appSecret === 'string' ? item.appSecret.trim() : '',
        }))
    : [];

  const activeAccountId =
    typeof raw?.activeAccountId === 'string' && accounts.some((a) => a.id === raw.activeAccountId)
      ? raw.activeAccountId
      : accounts[0]?.id;

  return {
    enabled: raw?.enabled === true,
    accounts,
    activeAccountId,
    proxyUrl: typeof raw?.proxyUrl === 'string' ? raw.proxyUrl.trim() : '',
  };
}

export function getActiveWeChatAccount(
  settings: WeChatDraftSyncSettings
): WeChatAccountProfile | null {
  if (!settings.accounts.length) return null;
  if (settings.activeAccountId) {
    const matched = settings.accounts.find((a) => a.id === settings.activeAccountId);
    if (matched) return matched;
  }
  return settings.accounts[0] ?? null;
}

export class WeChatApiError extends Error {
  readonly errcode?: number;
  readonly userMessage: string;

  constructor(userMessage: string, errcode?: number) {
    super(userMessage);
    this.name = 'WeChatApiError';
    this.errcode = errcode;
    this.userMessage = userMessage;
  }
}

export function sanitizeSecrets(text: string, secrets: Array<string | undefined>): string {
  let sanitized = text;
  for (const secret of secrets) {
    if (secret && secret.trim()) {
      sanitized = sanitized.split(secret.trim()).join('[REDACTED]');
    }
  }
  sanitized = sanitized.replace(/([?&](?:secret|access_token)=)[^&\s]+/gi, '$1[REDACTED]');
  return sanitized;
}

export function formatWeChatErrorMessage(
  errcode: number,
  errmsg: string,
  secrets: Array<string | undefined> = []
): string {
  const safeMsg = sanitizeSecrets(errmsg || '', secrets);
  switch (errcode) {
    case 40164:
      return '当前公网 IP 未加入公众号 IP 白名单（errcode 40164）。请在微信公众平台「设置与开发 → 基本配置 → IP白名单」添加当前 IP，或在 Smart RED 设置中配置自定义代理地址（如 Cloudflare Worker）。';
    case 40001:
    case 40125:
    case 40013:
      return `公众号 AppID 或 AppSecret 无效（errcode ${errcode}）。请检查 Smart RED 设置中的凭据是否填写正确。`;
    case 40006:
    case 45001:
      return `图片文件过大，超出微信接口限制（errcode ${errcode}）。请压缩图片体积后重试。`;
    case 40005:
      return '微信不支持该图片格式（errcode 40005），请转换为 JPG 或 PNG 后重试。';
    case 40007:
      return '封面图素材无效（errcode 40007），请检查 frontmatter 中的 cover 图片是否有效。';
    case 45009:
      return '微信 API 今日调用次数已达上限（errcode 45009），请稍后再试。';
    case 48001:
      return '当前公众号无权调用草稿箱或素材接口（errcode 48001），请确认账号类型与接口权限。';
    default:
      return `微信接口返回错误（errcode ${errcode}${safeMsg ? `：${safeMsg}` : ''}）。请检查配置后重试。`;
  }
}

export function resolveApiBaseUrl(proxyUrl?: string): string {
  const trimmed = (proxyUrl || '').trim();
  if (!trimmed) return WECHAT_API_BASE_URL;
  if (!/^https?:\/\/[^/\s]+/i.test(trimmed)) {
    throw new WeChatApiError('自定义代理地址格式无效，请填写以 http:// 或 https:// 开头的完整地址。');
  }
  return trimmed.replace(/\/+$/, '');
}

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function stripWikiLinkWrapper(raw: string): string {
  let value = raw.trim();
  if (/^!\[\[[\s\S]*\]\]$/.test(value)) {
    value = value.slice(3, -2).trim();
  } else if (/^\[\[[\s\S]*\]\]$/.test(value)) {
    value = value.slice(2, -2).trim();
  }
  const pipeIndex = value.indexOf('|');
  if (pipeIndex !== -1) {
    value = value.slice(0, pipeIndex).trim();
  }
  return value;
}

function isAbsoluteOsPath(raw: string): boolean {
  return /^(?:[A-Za-z]:[\\/]|\/(?!\/))/.test(raw);
}

export function resolveVaultImageFile(
  app: Pick<App, 'vault' | 'metadataCache'> | undefined,
  rawSrc: string,
  sourcePath: string
): TFile | null {
  const raw = stripWikiLinkWrapper(rawSrc);
  if (!raw) return null;
  if (/^(https?:|data:|blob:|file:|app:)/i.test(raw)) return null;
  if (isAbsoluteOsPath(raw)) return null;

  const vault = app?.vault;
  const metadataCache = app?.metadataCache;

  const normalizedSlashes = raw.replace(/\\/g, '/');
  const linkDest = metadataCache?.getFirstLinkpathDest?.(
    safeDecodeURIComponent(normalizedSlashes),
    sourcePath
  );
  if (linkDest instanceof TFile) {
    return linkDest;
  }

  const baseDir = sourcePath.includes('/')
    ? sourcePath.slice(0, sourcePath.lastIndexOf('/'))
    : '';
  const normalizedRaw = normalizedSlashes.replace(/^\.\/+/, '');
  const decodedRaw = safeDecodeURIComponent(normalizedRaw);
  const candidates = [
    normalizedRaw,
    decodedRaw,
    baseDir ? `${baseDir}/${normalizedRaw}` : normalizedRaw,
    baseDir ? `${baseDir}/${decodedRaw}` : decodedRaw,
  ];

  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (!candidate || seen.has(candidate)) continue;
    seen.add(candidate);
    const file = vault?.getAbstractFileByPath?.(candidate);
    if (file instanceof TFile) {
      return file;
    }
  }

  return null;
}

export function inferImageMimeType(fileNameOrExt: string): string {
  const ext = fileNameOrExt.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    case 'bmp':
      return 'image/bmp';
    case 'svg':
      return 'image/svg+xml';
    default:
      return 'application/octet-stream';
  }
}

export async function hashBinaryContent(data: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(data);
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[bytes.length - 1 - i];
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${bytes.length.toString(16)}-${(h1 >>> 0).toString(16)}-${(h2 >>> 0).toString(16)}`;
}

async function fingerprintSecret(secret: string): Promise<string> {
  const encoded = new TextEncoder().encode(secret);
  return hashBinaryContent(encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength));
}

export function buildMultipartFormData(
  fieldName: string,
  fileName: string,
  mimeType: string,
  data: ArrayBuffer
): { body: ArrayBuffer; contentType: string } {
  const boundary = `----SmartRedBoundary${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`;
  const safeFileName = fileName.replace(/["\r\n\\]/g, '_') || 'image.png';
  const encoder = new TextEncoder();
  const header = encoder.encode(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${fieldName}"; filename="${safeFileName}"\r\n` +
      `Content-Type: ${mimeType}\r\n\r\n`
  );
  const footer = encoder.encode(`\r\n--${boundary}--\r\n`);
  const fileBytes = new Uint8Array(data);
  const combined = new Uint8Array(header.length + fileBytes.length + footer.length);
  combined.set(header, 0);
  combined.set(fileBytes, header.length);
  combined.set(footer, header.length + fileBytes.length);

  return {
    body: combined.buffer,
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

export type RequestUrlFn = (request: RequestUrlParam | string) => Promise<RequestUrlResponse>;

interface TokenCacheEntry {
  token: string;
  expiresAt: number;
}

export interface WeChatDraftArticlePayload {
  title: string;
  author?: string;
  digest?: string;
  content: string;
  thumbMediaId: string;
}

export interface WeChatUploadResult {
  url: string;
  reused: boolean;
}

export interface WeChatCoverUploadResult {
  mediaId: string;
  reused: boolean;
}

function truncateText(value: string, maxChars: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return trimmed.slice(0, maxChars);
}

export class WeChatApiClient {
  private requestFn: RequestUrlFn;
  private nowFn: () => number;
  private tokenCache = new Map<string, TokenCacheEntry>();
  private inlineImageCache = new Map<string, string>();
  private coverMaterialCache = new Map<string, string>();

  constructor(options?: { requestUrl?: RequestUrlFn; now?: () => number }) {
    this.requestFn = options?.requestUrl ?? requestUrl;
    this.nowFn = options?.now ?? (() => Date.now());
  }

  clearCaches(): void {
    this.tokenCache.clear();
    this.inlineImageCache.clear();
    this.coverMaterialCache.clear();
  }

  private async tokenCacheKey(baseUrl: string, account: WeChatAccountProfile): Promise<string> {
    const secretFp = await fingerprintSecret(account.appSecret);
    return `${baseUrl}\0${account.appId}\0${secretFp}`;
  }

  private parseJsonResponse(
    response: RequestUrlResponse,
    secrets: Array<string | undefined>
  ): Record<string, unknown> {
    if (response.status >= 400) {
      let errcode: number | undefined;
      let errmsg = '';
      try {
        const parsed = (response.json ?? JSON.parse(response.text || '{}')) as Record<string, unknown>;
        if (typeof parsed.errcode === 'number') errcode = parsed.errcode;
        if (typeof parsed.errmsg === 'string') errmsg = parsed.errmsg;
      } catch {
        errcode = undefined;
      }
      if (errcode) {
        throw new WeChatApiError(formatWeChatErrorMessage(errcode, errmsg, secrets), errcode);
      }
      throw new WeChatApiError(
        sanitizeSecrets(`微信接口请求失败（HTTP ${response.status}），请检查网络或代理地址配置。`, secrets)
      );
    }

    let data: Record<string, unknown>;
    try {
      data = (response.json ?? JSON.parse(response.text || '{}')) as Record<string, unknown>;
    } catch {
      throw new WeChatApiError('微信接口返回了无法解析的响应内容，请检查代理地址是否正确。');
    }

    const errcode = typeof data.errcode === 'number' ? data.errcode : 0;
    if (errcode !== 0) {
      const errmsg = typeof data.errmsg === 'string' ? data.errmsg : '';
      throw new WeChatApiError(formatWeChatErrorMessage(errcode, errmsg, secrets), errcode);
    }

    return data;
  }

  private async sendRequest(
    param: RequestUrlParam,
    secrets: Array<string | undefined>
  ): Promise<RequestUrlResponse> {
    try {
      return await this.requestFn({ ...param, throw: false });
    } catch (error) {
      const rawMsg = error instanceof Error ? error.message : String(error);
      throw new WeChatApiError(
        sanitizeSecrets(`网络请求失败：${rawMsg}。请检查网络连接或代理地址配置。`, secrets)
      );
    }
  }

  async getAccessToken(
    account: WeChatAccountProfile,
    proxyUrl?: string,
    forceRefresh = false
  ): Promise<string> {
    if (!account.appId.trim() || !account.appSecret.trim()) {
      throw new WeChatApiError('请先在 Smart RED 设置中填写公众号 AppID 和 AppSecret。');
    }

    const baseUrl = resolveApiBaseUrl(proxyUrl);
    const cacheKey = await this.tokenCacheKey(baseUrl, account);
    const now = this.nowFn();

    if (!forceRefresh) {
      const cached = this.tokenCache.get(cacheKey);
      if (cached && cached.expiresAt > now) {
        return cached.token;
      }
    }

    const url =
      `${baseUrl}/cgi-bin/token?grant_type=client_credential` +
      `&appid=${encodeURIComponent(account.appId.trim())}` +
      `&secret=${encodeURIComponent(account.appSecret.trim())}`;

    const response = await this.sendRequest({ url, method: 'GET' }, [account.appSecret]);
    const data = this.parseJsonResponse(response, [account.appSecret]);
    const token = typeof data.access_token === 'string' ? data.access_token : '';
    const expiresIn = typeof data.expires_in === 'number' && data.expires_in > 0 ? data.expires_in : 7200;
    if (!token) {
      throw new WeChatApiError('获取微信 access_token 失败，接口未返回有效凭据。');
    }

    const ttlMs = Math.max(60, expiresIn - 300) * 1000;
    this.tokenCache.set(cacheKey, { token, expiresAt: now + ttlMs });
    return token;
  }

  private async withTokenRetry<T>(
    account: WeChatAccountProfile,
    proxyUrl: string | undefined,
    fn: (token: string, baseUrl: string) => Promise<T>
  ): Promise<T> {
    const baseUrl = resolveApiBaseUrl(proxyUrl);
    const token = await this.getAccessToken(account, proxyUrl, false);
    try {
      return await fn(token, baseUrl);
    } catch (error) {
      if (error instanceof WeChatApiError && (error.errcode === 40001 || error.errcode === 42001)) {
        const refreshed = await this.getAccessToken(account, proxyUrl, true);
        return await fn(refreshed, baseUrl);
      }
      throw error;
    }
  }

  async testConnection(account: WeChatAccountProfile, proxyUrl?: string): Promise<void> {
    await this.getAccessToken(account, proxyUrl, true);
  }

  async uploadInlineImage(
    account: WeChatAccountProfile,
    proxyUrl: string | undefined,
    fileName: string,
    data: ArrayBuffer
  ): Promise<WeChatUploadResult> {
    const hash = await hashBinaryContent(data);
    const cacheKey = `${account.appId.trim()}\0uploadimg\0${hash}`;
    const cachedUrl = this.inlineImageCache.get(cacheKey);
    if (cachedUrl) {
      return { url: cachedUrl, reused: true };
    }

    const mimeType = inferImageMimeType(fileName);
    const url = await this.withTokenRetry(account, proxyUrl, async (token, baseUrl) => {
      const form = buildMultipartFormData('media', fileName, mimeType, data);
      const response = await this.sendRequest(
        {
          url: `${baseUrl}/cgi-bin/media/uploadimg?access_token=${encodeURIComponent(token)}`,
          method: 'POST',
          contentType: form.contentType,
          body: form.body,
        },
        [account.appSecret, token]
      );
      const parsed = this.parseJsonResponse(response, [account.appSecret, token]);
      const uploadedUrl = typeof parsed.url === 'string' ? parsed.url : '';
      if (!uploadedUrl || !/^https?:\/\//i.test(uploadedUrl)) {
        throw new WeChatApiError(`图片「${fileName}」上传失败：微信未返回有效图片 URL。`);
      }
      return uploadedUrl;
    });

    this.inlineImageCache.set(cacheKey, url);
    return { url, reused: false };
  }

  async uploadCoverImage(
    account: WeChatAccountProfile,
    proxyUrl: string | undefined,
    fileName: string,
    data: ArrayBuffer
  ): Promise<WeChatCoverUploadResult> {
    const hash = await hashBinaryContent(data);
    const cacheKey = `${account.appId.trim()}\0thumb\0${hash}`;
    const cachedMediaId = this.coverMaterialCache.get(cacheKey);
    if (cachedMediaId) {
      return { mediaId: cachedMediaId, reused: true };
    }

    const mimeType = inferImageMimeType(fileName);
    const mediaId = await this.withTokenRetry(account, proxyUrl, async (token, baseUrl) => {
      const form = buildMultipartFormData('media', fileName, mimeType, data);
      const response = await this.sendRequest(
        {
          url: `${baseUrl}/cgi-bin/material/add_material?access_token=${encodeURIComponent(token)}&type=image`,
          method: 'POST',
          contentType: form.contentType,
          body: form.body,
        },
        [account.appSecret, token]
      );
      const parsed = this.parseJsonResponse(response, [account.appSecret, token]);
      const returnedId = typeof parsed.media_id === 'string' ? parsed.media_id : '';
      if (!returnedId) {
        throw new WeChatApiError(`封面图「${fileName}」上传失败：微信未返回 media_id。`);
      }
      return returnedId;
    });

    this.coverMaterialCache.set(cacheKey, mediaId);
    return { mediaId, reused: false };
  }

  async fetchRemoteImage(url: string): Promise<{ fileName: string; data: ArrayBuffer }> {
    const response = await this.sendRequest({ url, method: 'GET' }, []);
    if (response.status >= 400 || !response.arrayBuffer) {
      throw new WeChatApiError(`无法下载封面图片（HTTP ${response.status}），请改用本地图片。`);
    }
    const pathName = url.split('?')[0];
    const fileName = pathName.split('/').pop() || 'cover.jpg';
    return { fileName, data: response.arrayBuffer };
  }

  async createDraft(
    account: WeChatAccountProfile,
    proxyUrl: string | undefined,
    payload: WeChatDraftArticlePayload
  ): Promise<string> {
    return this.withTokenRetry(account, proxyUrl, async (token, baseUrl) => {
      const article: Record<string, unknown> = {
        title: truncateText(payload.title || '未命名文章', 64),
        content: payload.content,
        thumb_media_id: payload.thumbMediaId,
        need_open_comment: 0,
        only_fans_can_comment: 0,
      };
      if (payload.author && payload.author.trim()) {
        article.author = truncateText(payload.author, 8);
      }
      if (payload.digest && payload.digest.trim()) {
        article.digest = truncateText(payload.digest, 120);
      }

      const response = await this.sendRequest(
        {
          url: `${baseUrl}/cgi-bin/draft/add?access_token=${encodeURIComponent(token)}`,
          method: 'POST',
          contentType: 'application/json',
          body: JSON.stringify({ articles: [article] }),
        },
        [account.appSecret, token]
      );
      const parsed = this.parseJsonResponse(response, [account.appSecret, token]);
      const mediaId = typeof parsed.media_id === 'string' ? parsed.media_id : '';
      if (!mediaId) {
        throw new WeChatApiError('创建公众号草稿失败：微信未返回草稿 media_id。');
      }
      return mediaId;
    });
  }
}

export interface SyncArticleToWeChatDraftInput {
  app: Pick<App, 'vault' | 'metadataCache'>;
  client: WeChatApiClient;
  draftSync: WeChatDraftSyncSettings;
  sourceFile: TFile;
  title: string;
  author?: string;
  blocks: SemanticBlock[];
  meta?: FrontmatterMeta;
  template: Template;
  tokens: SemanticPaletteTokens;
  wechatOptions: WeChatSettings;
  resolvePreviewImageSrc?: (rawSrc: string) => string;
  onProgress?: (message: string) => void;
}

export interface SyncArticleToWeChatDraftResult {
  mediaId: string;
  compiled: WeChatCompileResult;
  uploadedImages: number;
  reusedImages: number;
  accountName: string;
}

export async function syncArticleToWeChatDraft(
  input: SyncArticleToWeChatDraftInput
): Promise<SyncArticleToWeChatDraftResult> {
  if (!input.draftSync.enabled) {
    throw new WeChatApiError('公众号草稿箱同步尚未启用，请先在 Smart RED 设置中开启并配置账号。');
  }

  const account = getActiveWeChatAccount(input.draftSync);
  if (!account || !account.appId.trim() || !account.appSecret.trim()) {
    throw new WeChatApiError('尚未配置有效的公众号 AppID 与 AppSecret，请在 Smart RED 设置中添加账号。');
  }

  const proxyUrl = input.draftSync.proxyUrl;
  const localImageBlocks = input.blocks.filter(
    (block) => block.type === BlockType.Image && !/^https?:\/\//i.test(block.content.trim())
  );

  const uniqueLocalSources: string[] = [];
  const seenSources = new Set<string>();
  for (const block of localImageBlocks) {
    if (!seenSources.has(block.content)) {
      seenSources.add(block.content);
      uniqueLocalSources.push(block.content);
    }
  }

  const uploadedImageUrls: Record<string, string> = {};
  const loadedLocalBinaries = new Map<string, { fileName: string; data: ArrayBuffer }>();
  let uploadedImages = 0;
  let reusedImages = 0;

  for (let i = 0; i < uniqueLocalSources.length; i++) {
    const rawSrc = uniqueLocalSources[i];
    const file = resolveVaultImageFile(input.app, rawSrc, input.sourceFile.path);
    if (!file) {
      throw new WeChatApiError(`找不到本地图片「${rawSrc}」，请确认图片位于当前笔记库中。`);
    }
    input.onProgress?.(`正在上传正文图片 (${i + 1}/${uniqueLocalSources.length})：${file.name}`);
    const binary = await input.app.vault.readBinary(file);
    loadedLocalBinaries.set(rawSrc, { fileName: file.name, data: binary });
    const uploaded = await input.client.uploadInlineImage(account, proxyUrl, file.name, binary);
    uploadedImageUrls[rawSrc] = uploaded.url;
    if (uploaded.reused) {
      reusedImages += 1;
    } else {
      uploadedImages += 1;
    }
  }

  let coverFileName = '';
  let coverBinary: ArrayBuffer | null = null;
  const rawCover = (input.meta?.cover || '').trim();

  if (rawCover) {
    if (/^https?:\/\//i.test(rawCover)) {
      input.onProgress?.('正在获取远程封面图...');
      const remote = await input.client.fetchRemoteImage(rawCover);
      coverFileName = remote.fileName;
      coverBinary = remote.data;
    } else {
      const coverFile = resolveVaultImageFile(input.app, rawCover, input.sourceFile.path);
      if (!coverFile) {
        throw new WeChatApiError(`找不到 frontmatter 中指定的封面图「${rawCover}」，请检查路径是否正确。`);
      }
      coverFileName = coverFile.name;
      coverBinary = await input.app.vault.readBinary(coverFile);
    }
  } else if (uniqueLocalSources.length > 0) {
    const firstLoaded = loadedLocalBinaries.get(uniqueLocalSources[0]);
    if (firstLoaded) {
      coverFileName = firstLoaded.fileName;
      coverBinary = firstLoaded.data;
    }
  }

  if (!coverBinary) {
    throw new WeChatApiError(
      '微信公众号草稿必须包含封面图。请在笔记 frontmatter 中设置 cover: 封面图片路径，或在正文中插入至少一张本地图片。'
    );
  }

  input.onProgress?.(`正在上传封面图：${coverFileName}`);
  const coverUpload = await input.client.uploadCoverImage(
    account,
    proxyUrl,
    coverFileName,
    coverBinary
  );

  const compiled = compileWeChatArticle({
    title: input.title,
    blocks: input.blocks,
    meta: input.meta,
    template: input.template,
    tokens: input.tokens,
    options: input.wechatOptions,
    resolvePreviewImageSrc: input.resolvePreviewImageSrc,
    uploadedImageUrls,
  });

  input.onProgress?.('正在写入公众号草稿箱...');
  const mediaId = await input.client.createDraft(account, proxyUrl, {
    title: input.title,
    author: input.author,
    digest: input.meta?.subtitle,
    content: compiled.html,
    thumbMediaId: coverUpload.mediaId,
  });

  return {
    mediaId,
    compiled,
    uploadedImages,
    reusedImages,
    accountName: account.name || account.appId,
  };
}
