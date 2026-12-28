import { removeBrowserProfile, stopBrowser } from '../../../scripts/browser-cleanup';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join, parse as parsePath, relative, resolve } from 'node:path';
import { spawn, spawnSync, type ChildProcess, type SpawnSyncReturns } from 'node:child_process';
import { crc32, deflateSync, inflateSync } from 'node:zlib';

type Mode = 'doctor' | 'build' | 'typecheck' | 'test' | 'drive' | 'fault-test' | 'all';

interface CheckResult {
  name: string;
  status: 'pass' | 'fail' | 'skip';
  detail: string;
}

interface CliOptions {
  mode: Mode;
  evidenceDirRaw: string | null;
  keepScratch: boolean;
  skipBrowser: boolean;
}

interface PngStats {
  validSignature: boolean;
  byteLength: number;
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  sampledPixels: number;
  distinctColors: number;
  nonBlank: boolean;
}

interface TscBaselineEntry {
  key: string;
  count: number;
  ref?: string;
}

interface TscBaselineFile {
  baseCommit: string;
  scope: string;
  expectedCount: number;
  diagnostics: TscBaselineEntry[];
}

interface TscDiagnostic {
  key: string;
  line: number;
  col: number;
  raw: string;
}

interface TscEvalResult {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  diagnostics: TscDiagnostic[];
  nonTsLines: string[];
  execError: string | null;
}

interface TscDiffResult extends TscEvalResult {
  totalErrors: number;
  baselineTotal: number;
  added: TscDiagnostic[];
  resolved: Array<{ key: string; delta: number }>;
}

interface RealBuildResult {
  ok: boolean;
  blocked: boolean;
  cssMatches: boolean;
  cssExit: number | null;
  esbuildExit: number | null;
  bundlePath: string;
  bundleSize: number;
  bundleSha256: string;
  syntaxOk: boolean;
  markersOk: boolean;
  templateCount: number;
  cssGenerated: string;
  detail: string;
}

interface ExportPipelineRunResult {
  ok: boolean;
  error: string | null;
  pngPath: string | null;
  zipPath: string | null;
  pngStats: PngStats | null;
  zipEntries: string[];
  zipEntryStats: Record<string, PngStats>;
  detail: string;
}

const VALID_MODES = new Set<Mode>(['doctor', 'build', 'typecheck', 'test', 'drive', 'fault-test', 'all']);
const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const REQUIRED_REPO_FILES = [
  'package.json',
  'manifest.json',
  'bunfig.toml',
  'src/main.ts',
  'src/__tests__/bun-preload.ts',
  'src/__tests__/obsidian-mock.ts',
  'styles.css',
  'styles.css.base',
  'scripts/build-template-css.mjs',
  'esbuild.config.mjs',
];

const fwd = (p: string): string => p.replace(/\\/g, '/');
const normCmp = (p: string): string => (process.platform === 'win32' ? fwd(p).toLowerCase() : fwd(p)).replace(/\/+$/, '');
const normalizeLf = (s: string): string => s.replace(/\r\n/g, '\n');

function parseArgs(argv: string[]): CliOptions {
  const modeArg = (argv[0] || 'all') as Mode;
  if (!VALID_MODES.has(modeArg)) {
    throw new Error(`Invalid mode "${argv[0]}". Expected one of: ${Array.from(VALID_MODES).join(', ')}`);
  }
  let evidenceDirRaw: string | null = null;
  let keepScratch = false;
  let skipBrowser = false;

  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--evidence-dir' && argv[i + 1]) {
      evidenceDirRaw = argv[++i];
    } else if (arg === '--keep-scratch') {
      keepScratch = true;
    } else if (arg === '--skip-browser') {
      skipBrowser = true;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return { mode: modeArg, evidenceDirRaw, keepScratch, skipBrowser };
}

function record(checks: CheckResult[], name: string, ok: boolean, detail: string): void {
  checks.push({ name, status: ok ? 'pass' : 'fail', detail });
}

function skip(checks: CheckResult[], name: string, detail: string): void {
  checks.push({ name, status: 'skip', detail });
}

function summarize(checks: CheckResult[]) {
  const passed = checks.filter((c) => c.status === 'pass').length;
  const failed = checks.filter((c) => c.status === 'fail').length;
  const skipped = checks.filter((c) => c.status === 'skip').length;
  return { passed, failed, skipped, total: checks.length };
}

function sha256Short(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex').slice(0, 12);
}

function buildIsolatedEnv(sandboxHome: string): NodeJS.ProcessEnv {
  const cfg = join(sandboxHome, 'config');
  const data = join(sandboxHome, 'data');
  const cache = join(sandboxHome, 'cache');
  const tmp = join(sandboxHome, 'tmp');
  const appData = join(sandboxHome, 'appdata');
  const localAppData = join(sandboxHome, 'localappdata');
  for (const dir of [sandboxHome, cfg, data, cache, tmp, appData, localAppData]) {
    mkdirSync(dir, { recursive: true });
  }
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH || process.env.Path || '',
    Path: process.env.Path || process.env.PATH || '',
    HOME: sandboxHome,
    USERPROFILE: sandboxHome,
    APPDATA: appData,
    LOCALAPPDATA: localAppData,
    XDG_CONFIG_HOME: cfg,
    XDG_DATA_HOME: data,
    XDG_CACHE_HOME: cache,
    TEMP: tmp,
    TMP: tmp,
    TMPDIR: tmp,
    NO_PROXY: '*',
    HTTP_PROXY: '',
    HTTPS_PROXY: '',
    ALL_PROXY: '',
    no_proxy: '*',
    http_proxy: '',
    https_proxy: '',
    all_proxy: '',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
  };
  for (const winKey of ['SystemRoot', 'WINDIR', 'COMSPEC', 'PATHEXT', 'OS']) {
    if (process.env[winKey]) env[winKey] = process.env[winKey];
  }
  return env;
}

function isInsideOrEqual(candidate: string, parent: string): boolean {
  const c = normCmp(candidate);
  const p = normCmp(parent);
  return c === p || c.startsWith(`${p}/`);
}

function collectProtectedRoots(repoRoot: string, env: NodeJS.ProcessEnv): string[] {
  const roots = new Set<string>();
  const add = (p: string | undefined) => {
    if (!p) return;
    try {
      roots.add(existsSync(p) ? realpathSync(p) : resolve(p));
    } catch {
      roots.add(resolve(p));
    }
  };
  add(repoRoot);
  for (const k of ['OneDrive', 'OneDriveConsumer', 'OneDriveCommercial']) {
    add(process.env[k]);
  }
  const wt = spawnSync('git', ['worktree', 'list', '--porcelain'], { cwd: repoRoot, stdio: 'pipe', encoding: 'utf-8', env });
  if (wt.status === 0) {
    for (const line of (wt.stdout || '').split(/\r?\n/)) {
      if (line.startsWith('worktree ')) add(line.slice('worktree '.length).trim());
    }
  }
  return Array.from(roots);
}

function assertNoSymlinkInChain(targetPath: string): void {
  const abs = resolve(targetPath);
  const root = parsePath(abs).root;
  const rel = abs.slice(root.length);
  const parts = rel.split(/[\\/]+/).filter(Boolean);
  let cur = root;
  for (const part of parts) {
    cur = join(cur, part);
    if (!existsSync(cur)) {
      try {
        const st = lstatSync(cur);
        if (st.isSymbolicLink()) {
          throw new Error(`evidence-dir rejected: dangling symlink/junction at ${cur}`);
        }
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
      }
      break;
    }
    const st = lstatSync(cur);
    if (st.isSymbolicLink()) {
      throw new Error(`evidence-dir rejected: symlink/junction in path at ${cur}`);
    }
  }
}

function resolveNearestRealPath(targetPath: string): string {
  const abs = resolve(targetPath);
  const trailing: string[] = [];
  let cur = abs;
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) break;
    trailing.unshift(basename(cur));
    cur = parent;
  }
  const baseReal = existsSync(cur) ? realpathSync(cur) : cur;
  return trailing.length > 0 ? join(baseReal, ...trailing) : baseReal;
}

function validateAndPrepareEvidenceDir(rawDir: string | null, repoRoot: string, env: NodeJS.ProcessEnv): string {
  const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${process.pid}`;
  const target = rawDir ? resolve(rawDir) : join(tmpdir(), `smart-red-verify-${runId}`);

  if (/[\\/]onedrive/i.test(target) || /^onedrive/i.test(basename(target))) {
    throw new Error(`evidence-dir rejected: OneDrive path is forbidden (${target})`);
  }

  assertNoSymlinkInChain(target);

  const protectedRoots = collectProtectedRoots(repoRoot, env);
  const candidateReal = resolveNearestRealPath(target);
  for (const root of protectedRoots) {
    if (isInsideOrEqual(candidateReal, root)) {
      throw new Error(`evidence-dir rejected: path resolves inside protected root ${root} (${candidateReal})`);
    }
  }

  if (existsSync(target)) {
    const st = lstatSync(target);
    if (st.isSymbolicLink() || !st.isDirectory()) {
      throw new Error(`evidence-dir rejected: target already exists and is not an empty directory (${target})`);
    }
    const entries = readdirSync(target);
    if (entries.length > 0) {
      throw new Error(`evidence-dir rejected: target directory is not empty (${entries.length} entries in ${target})`);
    }
  } else {
    mkdirSync(target, { recursive: true });
  }

  const finalReal = realpathSync(target);
  for (const root of protectedRoots) {
    if (isInsideOrEqual(finalReal, root)) {
      throw new Error(`evidence-dir rejected after creation: resolves inside protected root ${root}`);
    }
  }
  return target;
}

function createDirJunction(target: string, linkPath: string, trackedJunctions: string[]): void {
  symlinkSync(target, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
  trackedJunctions.push(linkPath);
}

function removeTrackedJunction(linkPath: string): void {
  if (!existsSync(linkPath)) {
    try {
      lstatSync(linkPath);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return;
      throw err;
    }
  }
  if (process.platform === 'win32') {
    // Windows junctions must be unlinked without recursing into the shared dependency tree.
    rmdirSync(linkPath);
  } else {
    unlinkSync(linkPath);
  }
  if (existsSync(linkPath)) {
    throw new Error(`Failed to remove junction/symlink: ${linkPath}`);
  }
}

function safeRemoveSandbox(sandboxRoot: string, trackedJunctions: string[]): { ok: boolean; error: string | null } {
  const errors: string[] = [];
  for (const link of [...trackedJunctions].reverse()) {
    try {
      removeTrackedJunction(link);
    } catch (err) {
      errors.push(`junction ${link}: ${String(err)}`);
    }
  }
  if (errors.length === 0) {
    try {
      rmSync(sandboxRoot, { recursive: true, force: true });
    } catch (err) {
      errors.push(`rmSync ${sandboxRoot}: ${String(err)}`);
    }
  }
  if (existsSync(sandboxRoot)) {
    errors.push(`sandboxRoot still exists after cleanup: ${sandboxRoot}`);
  }
  return { ok: errors.length === 0, error: errors.length > 0 ? errors.join('; ') : null };
}

function findHeadlessBrowser(): string | null {
  const candidates = [
    process.env.SMART_RED_BROWSER || '',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    'chromium',
    'google-chrome',
    'microsoft-edge',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (candidate.includes('\\') || candidate.startsWith('/')) {
      if (existsSync(candidate)) return candidate;
      continue;
    }
    const probe = spawnSync(process.platform === 'win32' ? 'where' : 'which', [candidate], {
      stdio: 'pipe',
      encoding: 'utf-8',
    });
    if (probe.status === 0 && probe.stdout.trim()) {
      return probe.stdout.trim().split(/\r?\n/)[0];
    }
  }
  return null;
}

function parsePngStats(pngPath: string): PngStats {
  return parsePngBufferStats(readFileSync(pngPath));
}

function parsePngBufferStats(buf: Buffer): PngStats {
  const empty: PngStats = {
    validSignature: false,
    byteLength: buf.length,
    width: 0,
    height: 0,
    bitDepth: 0,
    colorType: 0,
    sampledPixels: 0,
    distinctColors: 0,
    nonBlank: false,
  };
  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIG)) return empty;

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks: Buffer[] = [];

  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buf.length) return { ...empty, validSignature: false };
    const data = buf.subarray(dataStart, dataEnd);
    if (type === 'IHDR' && length >= 13) {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  if (width <= 0 || height <= 0 || idatChunks.length === 0) {
    return { ...empty, validSignature: true, width, height, bitDepth, colorType };
  }

  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : colorType === 0 ? 1 : 0;
  let sampledPixels = 0;
  let distinctColors = 0;
  let nonBlank = false;

  if (bitDepth === 8 && channels > 0) {
    try {
      const raw = inflateSync(Buffer.concat(idatChunks));
      const stride = width * channels;
      const rowLen = stride + 1;
      const colors = new Set<string>();
      const prevRow = Buffer.alloc(stride);
      const curRow = Buffer.alloc(stride);
      const yStep = Math.max(1, Math.floor(height / 120));
      const xStep = Math.max(1, Math.floor(width / 120));

      const paeth = (a: number, b: number, c: number): number => {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        if (pa <= pb && pa <= pc) return a;
        if (pb <= pc) return b;
        return c;
      };

      for (let y = 0; y < height && (y + 1) * rowLen <= raw.length; y++) {
        const filter = raw[y * rowLen];
        const srcOff = y * rowLen + 1;
        for (let i = 0; i < stride; i++) {
          const x = raw[srcOff + i];
          const a = i >= channels ? curRow[i - channels] : 0;
          const b = prevRow[i];
          const c = i >= channels ? prevRow[i - channels] : 0;
          let val = x;
          if (filter === 1) val = (x + a) & 0xff;
          else if (filter === 2) val = (x + b) & 0xff;
          else if (filter === 3) val = (x + ((a + b) >> 1)) & 0xff;
          else if (filter === 4) val = (x + paeth(a, b, c)) & 0xff;
          curRow[i] = val;
        }
        if (y % yStep === 0) {
          for (let px = 0; px < width; px += xStep) {
            const p = px * channels;
            const key =
              channels === 4
                ? `${curRow[p]},${curRow[p + 1]},${curRow[p + 2]},${curRow[p + 3]}`
                : channels === 3
                  ? `${curRow[p]},${curRow[p + 1]},${curRow[p + 2]}`
                  : `${curRow[p]}`;
            colors.add(key);
            sampledPixels++;
          }
        }
        curRow.copy(prevRow);
      }
      distinctColors = colors.size;
      nonBlank = distinctColors > 1;
    } catch {
      nonBlank = false;
    }
  }

  return {
    validSignature: true,
    byteLength: buf.length,
    width,
    height,
    bitDepth,
    colorType,
    sampledPixels,
    distinctColors,
    nonBlank,
  };
}

function makeSolidPng(width: number, height: number, r: number, g: number, b: number, a = 255): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])) >>> 0, 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const rowLen = 1 + width * 4;
  const raw = Buffer.alloc(rowLen * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * rowLen;
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const p = rowStart + 1 + x * 4;
      raw[p] = r;
      raw[p + 1] = g;
      raw[p + 2] = b;
      raw[p + 3] = a;
    }
  }
  return Buffer.concat([PNG_SIG, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function captureOfflineScreenshot(
  browserPath: string,
  htmlPath: string,
  pngPath: string,
  width: number,
  height: number,
  sandboxRoot: string,
  env: NodeJS.ProcessEnv
): { exitCode: number | null; stderr: string; profileDir: string; cleaned: boolean } {
  const profileDir = join(sandboxRoot, `browser-profile-${basename(pngPath, '.png')}-${Date.now()}`);
  mkdirSync(profileDir, { recursive: true });
  const fileUrl = `file:///${fwd(htmlPath)}`;
  const res = spawnSync(
    browserPath,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--disable-extensions',
      '--metrics-recording-only',
      '--mute-audio',
      '--host-resolver-rules=MAP * ~NOTFOUND',
      '--force-device-scale-factor=1',
      `--user-data-dir=${profileDir}`,
      `--window-size=${width},${height}`,
      `--screenshot=${pngPath}`,
      fileUrl,
    ],
    { stdio: 'pipe', timeout: 30000, env, encoding: 'utf-8' }
  );
  let cleaned = true;
  try {
    removeBrowserProfile(profileDir);
    cleaned = !existsSync(profileDir);
  } catch {
    cleaned = false;
  }
  return { exitCode: res.status, stderr: (res.stderr || '').slice(0, 400), profileDir, cleaned };
}

function validateWeChatHtmlHygiene(html: string): string[] {
  const issues: string[] = [];
  if (/<style\b/i.test(html)) issues.push('contains <style> tag');
  if (/\bclass\s*=/i.test(html)) issues.push('contains class= attribute');
  if (/var\(--/i.test(html)) issues.push('contains var(-- custom property');
  if (/<mark\b/i.test(html)) issues.push('contains <mark> tag');
  if (/#fn/i.test(html)) issues.push('contains #fn anchor');
  if (/(app|file):\/\//i.test(html)) issues.push('contains unsafe app:// or file:// URL');
  return issues;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/"/g, '&quot;');
}

function serializeWithShadowDom(node: Node): string {
  if (node.nodeType === 3) return escapeHtml(node.textContent || '');
  if (node.nodeType !== 1) return '';
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  const attrs: string[] = [];
  for (let i = 0; i < el.attributes.length; i++) {
    const a = el.attributes[i];
    attrs.push(`${a.name}="${escapeAttr(a.value)}"`);
  }
  const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
  if (new Set(['br', 'hr', 'img', 'input', 'meta', 'link']).has(tag)) {
    return `<${tag}${attrStr} />`;
  }
  let inner = '';
  const shadow = (el as unknown as { shadowRoot?: ShadowRoot | null }).shadowRoot;
  if (shadow) {
    inner += `<template shadowrootmode="open">${Array.from(shadow.childNodes).map(serializeWithShadowDom).join('')}</template>`;
  }
  for (const child of Array.from(el.childNodes)) {
    inner += serializeWithShadowDom(child);
  }
  return `<${tag}${attrStr}>${inner}</${tag}>`;
}

function makeFictionalSvgDataUri(label: string): string {
  const safe = escapeHtml(label);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="240" viewBox="0 0 640 240">
    <rect width="640" height="240" rx="12" fill="#1b2630"/>
    <circle cx="520" cy="70" r="34" fill="#e9dcc2" opacity="0.9"/>
    <rect x="36" y="42" width="180" height="12" rx="6" fill="#d97757"/>
    <text x="36" y="120" fill="#f5f1e8" font-family="sans-serif" font-size="28" font-weight="700">虚构验证插图</text>
    <text x="36" y="160" fill="#9fb0bd" font-family="sans-serif" font-size="16">${safe}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function auditBuildSafety(buildDir: string): { safe: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const pkg = JSON.parse(readFileSync(join(buildDir, 'package.json'), 'utf-8')) as {
    scripts?: Record<string, string>;
  };
  for (const hook of ['prebuild', 'postbuild', 'deploy', 'prepublish', 'publish']) {
    if (pkg.scripts?.[hook]) {
      reasons.push(`package.json contains lifecycle/deploy hook "${hook}"`);
    }
  }
  const forbiddenPatterns: Array<[RegExp, string]> = [
    [/\bfetch\s*\(/, 'fetch()'],
    [/\bhttps?\.request\b/, 'http(s).request'],
    [/\bchild_process\b/, 'child_process'],
    [/\b(?:exec|execSync|spawn|spawnSync)\s*\(/, 'process execution'],
    [/\bprocess\.env\b/, 'process.env read'],
    [/\.\.[/\\]\.\./, 'parent directory escape ../..'],
    [/https?:\/\//i, 'external URL'],
  ];
  for (const relScript of ['esbuild.config.mjs', 'scripts/build-template-css.mjs', 'src/__tests__/bun-preload.ts', 'src/__tests__/obsidian-mock.ts']) {
    const full = join(buildDir, relScript);
    if (!existsSync(full)) {
      reasons.push(`missing build/preload script ${relScript}`);
      continue;
    }
    const text = readFileSync(full, 'utf-8');
    for (const [re, label] of forbiddenPatterns) {
      if (re.test(text)) reasons.push(`${relScript} matches blocked pattern: ${label}`);
    }
  }
  const bunfigPath = join(buildDir, 'bunfig.toml');
  if (!existsSync(bunfigPath)) {
    reasons.push('missing bunfig.toml');
  } else {
    const bunfigText = readFileSync(bunfigPath, 'utf-8');
    for (const [re, label] of forbiddenPatterns) {
      if (re.test(bunfigText)) reasons.push(`bunfig.toml matches blocked pattern: ${label}`);
    }
    const preloadMatches = bunfigText.matchAll(/preload\s*=\s*\[([^\]]*)\]/g);
    for (const m of preloadMatches) {
      const items = Array.from(m[1].matchAll(/["']([^"']+)["']/g)).map((x) => x[1]);
      for (const item of items) {
        if (item !== './src/__tests__/bun-preload.ts') {
          reasons.push(`bunfig.toml contains unexpected preload target "${item}"`);
        }
      }
    }
  }
  const buildScript = pkg.scripts?.build || '';
  const EXPECTED_BUILD_STEPS = [
    'bun --no-env-file --no-install --preload ./src/__tests__/bun-preload.ts scripts/build-template-css.mjs',
    'node esbuild.config.mjs production',
  ];
  if (!buildScript) {
    reasons.push('package.json missing scripts.build');
  } else {
    for (const [re, label] of forbiddenPatterns) {
      if (re.test(buildScript)) reasons.push(`package.json scripts.build matches blocked pattern: ${label}`);
    }
    for (const m of buildScript.matchAll(/--preload\s+(\S+)/g)) {
      if (m[1] !== './src/__tests__/bun-preload.ts') {
        reasons.push(`package.json scripts.build contains unexpected --preload target "${m[1]}"`);
      }
    }
    if (/\b(?:curl|wget|powershell|pwsh|sh|bash|cmd)\b/i.test(buildScript)) {
      reasons.push('package.json scripts.build invokes disallowed shell/network command');
    }
    if (/[;|`<>]|\$\(|\r|\n/.test(buildScript)) {
      reasons.push('package.json scripts.build contains disallowed shell metacharacters');
    }
    const steps = buildScript.split('&&').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
    const matchesContract =
      steps.length === EXPECTED_BUILD_STEPS.length &&
      steps.every((step, i) => step === EXPECTED_BUILD_STEPS[i]);
    if (!matchesContract) {
      reasons.push(`package.json scripts.build does not match audited build pipeline (got: "${buildScript.slice(0, 140)}")`);
    }
  }
  return { safe: reasons.length === 0, reasons };
}

function copyBuildInputs(repoRoot: string, buildDir: string, trackedJunctions: string[]): void {
  mkdirSync(buildDir, { recursive: true });
  cpSync(join(repoRoot, 'src'), join(buildDir, 'src'), {
    recursive: true,
    filter: (p) => !p.includes('__tests__'),
  });
  mkdirSync(join(buildDir, 'src/__tests__'), { recursive: true });
  for (const testHelper of ['obsidian-mock.ts', 'bun-preload.ts']) {
    const srcHelper = join(repoRoot, 'src/__tests__', testHelper);
    if (existsSync(srcHelper)) {
      cpSync(srcHelper, join(buildDir, 'src/__tests__', testHelper));
    }
  }
  cpSync(join(repoRoot, 'scripts'), join(buildDir, 'scripts'), { recursive: true });
  for (const file of ['styles.css.base', 'esbuild.config.mjs', 'package.json', 'tsconfig.json', 'manifest.json', 'bunfig.toml']) {
    cpSync(join(repoRoot, file), join(buildDir, file));
  }
  const nmLink = join(buildDir, 'node_modules');
  if (!existsSync(nmLink)) {
    createDirJunction(join(repoRoot, 'node_modules'), nmLink, trackedJunctions);
  }
}

function snapshotRepoBuildOutputs(repoRoot: string): { mainExists: boolean; mainSha: string | null; cssSha: string } {
  const mainPath = join(repoRoot, 'main.js');
  const mainExists = existsSync(mainPath);
  const mainSha = mainExists ? sha256Short(readFileSync(mainPath)) : null;
  const cssSha = sha256Short(readFileSync(join(repoRoot, 'styles.css')));
  return { mainExists, mainSha, cssSha };
}

function runRealBuildInTemp(
  repoRoot: string,
  buildDir: string,
  env: NodeJS.ProcessEnv,
  trackedJunctions: string[],
  prepareCopy = true
): RealBuildResult {
  if (prepareCopy) {
    copyBuildInputs(repoRoot, buildDir, trackedJunctions);
  }
  const safety = auditBuildSafety(buildDir);
  if (!safety.safe) {
    return {
      ok: false,
      blocked: true,
      cssMatches: false,
      cssExit: null,
      esbuildExit: null,
      bundlePath: join(buildDir, 'main.js'),
      bundleSize: 0,
      bundleSha256: '',
      syntaxOk: false,
      markersOk: false,
      templateCount: 0,
      cssGenerated: '',
      detail: `BLOCKED unsafe build script: ${safety.reasons.join('; ')}`,
    };
  }

  const repoStyles = readFileSync(join(repoRoot, 'styles.css'), 'utf-8');
  const cssRes = spawnSync(
    'bun',
    ['--no-env-file', '--no-install', '--preload', './src/__tests__/bun-preload.ts', 'scripts/build-template-css.mjs'],
    {
      cwd: buildDir,
      env,
      stdio: 'pipe',
      encoding: 'utf-8',
      timeout: 30000,
    }
  );
  const cssGenerated = cssRes.status === 0 && existsSync(join(buildDir, 'styles.css'))
    ? readFileSync(join(buildDir, 'styles.css'), 'utf-8')
    : '';
  const cssMatches = cssRes.status === 0 && normalizeLf(cssGenerated) === normalizeLf(repoStyles);
  const tplMatch = (cssRes.stderr || '').match(/from (\d+) templates/);
  const templateCount = tplMatch ? Number(tplMatch[1]) : 0;

  const esRes = spawnSync('node', ['esbuild.config.mjs', 'production'], {
    cwd: buildDir,
    env,
    stdio: 'pipe',
    encoding: 'utf-8',
    timeout: 30000,
  });
  const bundlePath = join(buildDir, 'main.js');
  const bundleExists = existsSync(bundlePath);
  const bundleSize = bundleExists ? statSync(bundlePath).size : 0;
  const bundleText = bundleExists ? readFileSync(bundlePath, 'utf-8') : '';
  const bundleSha256 = bundleExists ? sha256Short(bundleText) : '';

  const syntaxRes = bundleExists && bundleSize > 0
    ? spawnSync('node', ['--check', bundlePath], { cwd: buildDir, env, stdio: 'pipe', encoding: 'utf-8' })
    : { status: 1 };
  const syntaxOk = syntaxRes.status === 0;
  const markersOk = bundleText.includes('SmartRedPlugin') && bundleText.includes('open-preview');

  const ok =
    cssRes.status === 0 &&
    cssMatches &&
    esRes.status === 0 &&
    bundleSize > 10000 &&
    syntaxOk &&
    markersOk;

  const errHint = esRes.status !== 0 ? ` esbuildStderr=${(esRes.stderr || '').trim().slice(0, 180)}` : '';
  const cssErrHint = cssRes.status !== 0 ? ` cssStderr=${(cssRes.stderr || '').trim().slice(0, 180)}` : '';
  return {
    ok,
    blocked: false,
    cssMatches,
    cssExit: cssRes.status,
    esbuildExit: esRes.status,
    bundlePath,
    bundleSize,
    bundleSha256,
    syntaxOk,
    markersOk,
    templateCount,
    cssGenerated,
    detail: `cssExit=${cssRes.status} cssMatch=${cssMatches} templates=${templateCount} esbuildExit=${esRes.status} size=${bundleSize}B sha=${bundleSha256} syntax=${syntaxOk} markers=${markersOk}${cssErrHint}${errHint}`,
  };
}

export async function waitForBrowserResult(child: ChildProcess, result: Promise<void>): Promise<void> {
  const { promise, reject: onSpawnError } = Promise.withResolvers<void>();
  const timeout = setTimeout(() => onSpawnError(new Error('ExportPipeline browser harness timed out after 25s')), 25000);
  child.once('error', onSpawnError);
  try {
    await Promise.race([result, promise]);
  } finally {
    clearTimeout(timeout);
    child.off('error', onSpawnError);
  }
}

async function runRealExportPipeline(
  repoRoot: string,
  harnessDir: string,
  evidenceDir: string,
  sandboxRoot: string,
  env: NodeJS.ProcessEnv,
  browserPath: string,
  options: { savePrefix: string; overrideExportPipelinePath?: string }
): Promise<ExportPipelineRunResult> {
  mkdirSync(harnessDir, { recursive: true });
  const esbuild = await import('esbuild');
  const exportImportPath = fwd(options.overrideExportPipelinePath || join(repoRoot, 'src/export-pipeline.ts'));
  const rendererImportPath = fwd(join(repoRoot, 'src/template-renderer.ts'));
  const galleryImportPath = fwd(join(repoRoot, 'src/templates/gallery.ts'));
  const typesImportPath = fwd(join(repoRoot, 'src/types.ts'));
  const svgUri = makeFictionalSvgDataUri('mock-export.png');

  const entryPath = join(harnessDir, 'entry.ts');
  writeFileSync(
    entryPath,
    `
const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
if (!proto.setCssStyles) {
  proto.setCssStyles = function (this: HTMLElement, styles: Record<string, string>) {
    for (const [k, v] of Object.entries(styles)) (this.style as unknown as Record<string, string>)[k] = v;
  };
}
if (!proto.setCssProps) {
  proto.setCssProps = function (this: HTMLElement, props: Record<string, string>) {
    for (const [k, v] of Object.entries(props)) this.style.setProperty(k, v);
  };
}
if (!proto.empty) {
  proto.empty = function (this: HTMLElement) { while (this.firstChild) this.removeChild(this.firstChild); };
}
if (!proto.addClass) {
  proto.addClass = function (this: HTMLElement, ...cls: string[]) { this.classList.add(...cls); };
}
if (!proto.removeClass) {
  proto.removeClass = function (this: HTMLElement, ...cls: string[]) { this.classList.remove(...cls); };
}
const elProto = Element.prototype as unknown as Record<string, unknown>;
if (!elProto.instanceOf) {
  elProto.instanceOf = function (this: Element, ctor: abstract new (...args: unknown[]) => unknown) {
    return this instanceof ctor;
  };
}
const g = globalThis as Record<string, unknown>;
if (!g.createEl) {
  const makeGlobalEl = (tag: string, attrs?: string | { cls?: string; text?: string; attr?: Record<string, string> }) => {
    const el = document.createElement(tag);
    if (typeof attrs === 'string') {
      el.className = attrs;
    } else if (attrs) {
      if (attrs.cls) el.className = attrs.cls;
      if (attrs.text) el.textContent = attrs.text;
      if (attrs.attr) {
        for (const [k, v] of Object.entries(attrs.attr)) el.setAttribute(k, String(v));
      }
    }
    return el;
  };
  g.createEl = makeGlobalEl;
  g.createDiv = (attrs?: string | { cls?: string; text?: string; attr?: Record<string, string> }) => makeGlobalEl('div', attrs);
  g.createSpan = (attrs?: string | { cls?: string; text?: string; attr?: Record<string, string> }) => makeGlobalEl('span', attrs);
}

import { ExportPipeline } from ${JSON.stringify(exportImportPath)};
import { TemplateRenderer } from ${JSON.stringify(rendererImportPath)};
import { getTemplate } from ${JSON.stringify(galleryImportPath)};
import { BlockType } from ${JSON.stringify(typesImportPath)};

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

async function run() {
  const renderer = new TemplateRenderer();
  const tpl = getTemplate('swiss-gallery');
  const coverHost = document.createElement('div');
  const cardHost = document.createElement('div');
  document.body.appendChild(coverHost);
  document.body.appendChild(cardHost);

  renderer.renderExportCoverCard(coverHost, tpl, {
    title: '虚构导出测试',
    subtitle: '离线真实 ExportPipeline 校验',
    series: 'VERIFY · 01',
    user: { showHeader: false, showFooter: false },
  });

  const blocks = [
    { type: BlockType.Heading, content: '真实导出链路验证', metadata: { level: 1 } },
    { type: BlockType.Paragraph, content: '验证 **ExportPipeline.renderToBlob** 与 ==exportAllPages== 输出真实可解码 PNG 与 ZIP。' },
    { type: BlockType.Image, content: ${JSON.stringify(svgUri)}, metadata: { alt: '虚构导出插图' } },
    { type: BlockType.Callout, content: '离线沙箱执行，零外部请求。', metadata: { calloutType: 'tip', title: '沙箱提示' } },
  ];
  renderer.renderExportCard(cardHost, blocks, { pageIndex: 0, blocks, hasContinuation: false }, tpl, {
    user: { showHeader: true, showFooter: false },
    fontSize: 36,
  });

  const pipeline = new ExportPipeline({ pixelRatio: 2, skipFonts: true, cacheBust: false });
  const pngBlob = await pipeline.renderToBlob(cardHost, 0);
  const zipBlob = await pipeline.exportAllPages([coverHost, cardHost], '虚构导出测试', true);
  return {
    ok: true,
    pngType: pngBlob.type,
    pngSize: pngBlob.size,
    pngBase64: await blobToBase64(pngBlob),
    zipType: zipBlob.type,
    zipSize: zipBlob.size,
    zipBase64: await blobToBase64(zipBlob),
  };
}

run()
  .then((payload) => fetch('/result', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }))
  .catch((err) => fetch('/result', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: false, error: String(err && err.stack ? err.stack : err) }) }));
`
  );

  const bundlePath = join(harnessDir, 'bundle.js');
  await esbuild.build({
    entryPoints: [entryPath],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'es2020',
    logLevel: 'silent',
    alias: { obsidian: join(repoRoot, 'src/__tests__/obsidian-mock.ts') },
    nodePaths: [join(repoRoot, 'node_modules')],
    outfile: bundlePath,
  });
  const stylesCss = readFileSync(join(repoRoot, 'styles.css'), 'utf-8');
  const bundleCode = readFileSync(bundlePath, 'utf-8');
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fff;}${stylesCss}</style></head><body><script>${bundleCode.replace(/<\/script>/gi, '<\\/script>')}</script></body></html>`;

  let received: Record<string, unknown> | null = null;
  let resolveDone!: () => void;
  const donePromise = new Promise<void>((r) => { resolveDone = r; });

  const server = createServer((req, res) => {
    if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    if (req.method === 'POST' && req.url === '/result') {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        try {
          received = JSON.parse(Buffer.concat(chunks).toString('utf-8')) as Record<string, unknown>;
        } catch (err) {
          received = { ok: false, error: `invalid JSON from browser harness: ${String(err)}` };
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"received":true}');
        resolveDone();
      });
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(0, '127.0.0.1', () => resolveListen());
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const profileDir = join(sandboxRoot, `export-profile-${options.savePrefix}-${Date.now()}`);
  mkdirSync(profileDir, { recursive: true });

  const child = spawn(
    browserPath,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--disable-extensions',
      '--metrics-recording-only',
      '--mute-audio',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      '--force-device-scale-factor=1',
      `--user-data-dir=${profileDir}`,
      `http://127.0.0.1:${port}/`,
    ],
    { stdio: 'pipe', env }
  );

  try {
    await waitForBrowserResult(child, donePromise);
  } catch (err) {
    return {
      ok: false,
      error: String(err),
      pngPath: null,
      zipPath: null,
      pngStats: null,
      zipEntries: [],
      zipEntryStats: {},
      detail: String(err),
    };
  } finally {
    try {
      await stopBrowser(child);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
      removeBrowserProfile(profileDir);
    }
  }

  if (!received || received.ok !== true) {
    const errMsg = String(received?.error || 'browser harness returned no result');
    return {
      ok: false,
      error: errMsg,
      pngPath: null,
      zipPath: null,
      pngStats: null,
      zipEntries: [],
      zipEntryStats: {},
      detail: `ExportPipeline failed: ${errMsg.slice(0, 240)}`,
    };
  }

  const pngBuf = Buffer.from(String(received.pngBase64 || ''), 'base64');
  const zipBuf = Buffer.from(String(received.zipBase64 || ''), 'base64');
  const pngPath = join(evidenceDir, `${options.savePrefix}-card-2x.png`);
  const zipPath = join(evidenceDir, `${options.savePrefix}-all.zip`);
  writeFileSync(pngPath, pngBuf);
  writeFileSync(zipPath, zipBuf);

  const pngStats = parsePngBufferStats(pngBuf);
  const { unzipSync } = await import('fflate');
  const unzipped = unzipSync(new Uint8Array(zipBuf));
  const zipEntries = Object.keys(unzipped).sort();
  const zipEntryStats: Record<string, PngStats> = {};
  for (const name of zipEntries) {
    zipEntryStats[name] = parsePngBufferStats(Buffer.from(unzipped[name]));
  }

  const expectedZip = ['虚构导出测试-00.png', '虚构导出测试-01.png'];
  const allZipValid =
    zipEntries.length === 2 &&
    zipEntries.every((n, i) => n === expectedZip[i]) &&
    zipEntries.every((n) => {
      const s = zipEntryStats[n];
      return s.validSignature && s.width === 2160 && s.height === 2880 && s.nonBlank && s.byteLength > 10000;
    });

  const ok =
    received.pngType === 'image/png' &&
    received.zipType === 'application/zip' &&
    pngStats.validSignature &&
    pngStats.width === 2160 &&
    pngStats.height === 2880 &&
    pngStats.nonBlank &&
    pngStats.byteLength > 10000 &&
    allZipValid;

  return {
    ok,
    error: ok ? null : 'ExportPipeline artifact validation failed',
    pngPath,
    zipPath,
    pngStats,
    zipEntries,
    zipEntryStats,
    detail: `png=${pngStats.width}x${pngStats.height}/${pngStats.byteLength}B/colors=${pngStats.distinctColors}/nonBlank=${pngStats.nonBlank} zip=${zipEntries.join(',')}(valid=${allZipValid})`,
  };
}

function loadTscBaseline(): TscBaselineFile {
  return JSON.parse(readFileSync(resolve('.claude/skills/verify/tsc-prod-baseline.json'), 'utf-8')) as TscBaselineFile;
}

function evaluateTscRun(res: SpawnSyncReturns<string>, rootDir: string): TscEvalResult {
  if (res.error) {
    return {
      exitCode: res.status,
      signal: res.signal,
      diagnostics: [],
      nonTsLines: [],
      execError: `tsc spawn error: ${res.error.message}`,
    };
  }
  if (res.signal !== null) {
    return {
      exitCode: res.status,
      signal: res.signal,
      diagnostics: [],
      nonTsLines: [],
      execError: `tsc terminated by signal ${res.signal}`,
    };
  }
  if (res.status === null) {
    return {
      exitCode: null,
      signal: null,
      diagnostics: [],
      nonTsLines: [],
      execError: 'tsc returned null exit status',
    };
  }

  const combined = `${res.stdout || ''}\n${res.stderr || ''}`;
  const diagnostics: TscDiagnostic[] = [];
  const nonTsLines: string[] = [];
  for (const line of combined.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const m = line.match(/^(.+?)\((\d+),(\d+)\): error (TS\d+): (.+)$/);
    if (m) {
      const rel = fwd(relative(rootDir, resolve(m[1])));
      diagnostics.push({
        key: `${rel}|${m[4]}|${m[5]}`,
        line: Number(m[2]),
        col: Number(m[3]),
        raw: `${rel}(${m[2]},${m[3]}): error ${m[4]}: ${m[5]}`,
      });
    } else if (/^error TS\d+:/.test(line)) {
      diagnostics.push({ key: `GLOBAL|${line.trim()}`, line: 0, col: 0, raw: line.trim() });
    } else if (diagnostics.length > 0 && /^\s{2,}/.test(line)) {
      diagnostics[diagnostics.length - 1].key += ` | ${line.trim()}`;
    } else {
      nonTsLines.push(line.trim());
    }
  }

  let execError: string | null = null;
  if (nonTsLines.length > 0) {
    execError = `unexpected non-TypeScript output (${nonTsLines.length}): ${nonTsLines[0].slice(0, 180)}`;
  } else if (res.status !== 0 && res.status !== 2) {
    execError = `abnormal tsc exit code ${res.status}`;
  } else if (res.status === 0 && diagnostics.length > 0) {
    execError = `exit code 0 inconsistent with ${diagnostics.length} diagnostics`;
  } else if (res.status === 2 && diagnostics.length === 0) {
    execError = 'exit code 2 with 0 parsed TS diagnostics';
  }

  return { exitCode: res.status, signal: res.signal, diagnostics, nonTsLines, execError };
}

function runProdTypecheck(
  targetRoot: string,
  sandboxCfgDir: string,
  baseline: TscBaselineFile,
  env: NodeJS.ProcessEnv,
  useExternalNodeModules: boolean,
  tscBinOverride?: string
): TscDiffResult {
  const repoRoot = resolve('.');
  const tscBin = tscBinOverride || join(repoRoot, 'node_modules/typescript/bin/tsc');
  if (!existsSync(tscBin)) {
    return {
      exitCode: null,
      signal: null,
      diagnostics: [],
      nonTsLines: [],
      execError: `tsc binary missing: ${tscBin}`,
      totalErrors: 0,
      baselineTotal: baseline.expectedCount,
      added: [],
      resolved: [],
    };
  }

  const origTsconfig = JSON.parse(readFileSync(join(repoRoot, 'tsconfig.json'), 'utf-8')) as {
    compilerOptions: Record<string, unknown>;
  };
  const co: Record<string, unknown> = {
    ...origTsconfig.compilerOptions,
    baseUrl: fwd(targetRoot),
    noEmit: true,
  };
  delete co.paths;
  if (useExternalNodeModules) {
    const nm = fwd(join(repoRoot, 'node_modules'));
    co.typeRoots = [`${nm}/@types`];
    co.paths = { '*': [`${nm}/*`] };
  }

  mkdirSync(sandboxCfgDir, { recursive: true });
  const cfgPath = join(sandboxCfgDir, 'tsconfig.prod.json');
  writeFileSync(
    cfgPath,
    JSON.stringify(
      {
        compilerOptions: co,
        include: [`${fwd(join(targetRoot, 'src'))}/**/*.ts`],
        exclude: [fwd(join(targetRoot, 'src/__tests__'))],
      },
      null,
      2
    )
  );

  const res = spawnSync('node', [tscBin, '-p', cfgPath, '--pretty', 'false'], {
    stdio: 'pipe',
    encoding: 'utf-8',
    env,
    timeout: 60000,
  });
  const evaluated = evaluateTscRun(res, targetRoot);

  const remaining = new Map<string, number>();
  for (const entry of baseline.diagnostics) {
    remaining.set(entry.key, (remaining.get(entry.key) ?? 0) + entry.count);
  }
  const added: TscDiagnostic[] = [];
  for (const d of evaluated.diagnostics) {
    const left = remaining.get(d.key) ?? 0;
    if (left > 0) remaining.set(d.key, left - 1);
    else added.push(d);
  }
  const resolved: Array<{ key: string; delta: number }> = [];
  for (const [key, left] of remaining.entries()) {
    if (left > 0) resolved.push({ key, delta: left });
  }

  return {
    ...evaluated,
    totalErrors: evaluated.diagnostics.length,
    baselineTotal: baseline.expectedCount,
    added,
    resolved,
  };
}

async function runDoctor(env: NodeJS.ProcessEnv): Promise<CheckResult[]> {
  const checks: CheckResult[] = [];
  const cwd = resolve('.');
  const missing = REQUIRED_REPO_FILES.filter((f) => !existsSync(join(cwd, f)));
  record(checks, 'repo-root-files', missing.length === 0, missing.length === 0 ? 'all required files present' : `missing: ${missing.join(', ')}`);

  const hasNodeModules = existsSync(join(cwd, 'node_modules'));
  record(checks, 'node-modules-local', hasNodeModules, hasNodeModules ? 'node_modules present (offline)' : 'node_modules missing');

  const manifest = JSON.parse(readFileSync(join(cwd, 'manifest.json'), 'utf-8')) as { id?: string; version?: string };
  record(checks, 'manifest-identity', manifest.id === 'smart-red', `id=${manifest.id} version=${manifest.version}`);

  const bunVer = typeof Bun !== 'undefined' ? Bun.version : 'missing';
  record(checks, 'runtime-bun', bunVer !== 'missing', `bun=${bunVer}`);

  const nodeRes = spawnSync('node', ['--version'], { stdio: 'pipe', encoding: 'utf-8', env });
  record(checks, 'runtime-node', nodeRes.status === 0, `node=${(nodeRes.stdout || '').trim() || 'missing'}`);

  const browser = findHeadlessBrowser();
  if (browser) {
    record(checks, 'headless-browser', true, `found: ${basename(browser)}`);
  } else {
    skip(checks, 'headless-browser', 'no local Edge/Chrome/Chromium found (note: `all` mode requires a real browser)');
  }

  const gitBranch = spawnSync('git', ['status', '--short', '--branch'], { stdio: 'pipe', encoding: 'utf-8', env });
  const gitHead = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { stdio: 'pipe', encoding: 'utf-8', env });
  const statusLines = (gitBranch.stdout || '').trim().split(/\r?\n/);
  record(
    checks,
    'git-readonly-probe',
    gitBranch.status === 0 && gitHead.status === 0,
    `${statusLines[0] || ''} head=${(gitHead.stdout || '').trim()} dirtyEntries=${Math.max(0, statusLines.length - 1)}`
  );

  return checks;
}

async function runBuild(
  evidenceDir: string,
  sandboxRoot: string,
  env: NodeJS.ProcessEnv,
  trackedJunctions: string[]
): Promise<{ checks: CheckResult[]; buildRes: RealBuildResult }> {
  const checks: CheckResult[] = [];
  const repoRoot = resolve('.');
  const before = snapshotRepoBuildOutputs(repoRoot);
  const buildDir = join(sandboxRoot, 'real-build');
  const buildRes = runRealBuildInTemp(repoRoot, buildDir, env, trackedJunctions, true);
  const after = snapshotRepoBuildOutputs(repoRoot);
  const repoUntouched = before.mainExists === after.mainExists && before.mainSha === after.mainSha && before.cssSha === after.cssSha;

  record(checks, 'build-safety-audit', !buildRes.blocked, buildRes.blocked ? buildRes.detail : 'passed static safety audit (no lifecycle/deploy/network ops)');
  record(checks, 'template-css-fresh', buildRes.cssExit === 0 && buildRes.cssMatches, `exit=${buildRes.cssExit} lfMatch=${buildRes.cssMatches} templates=${buildRes.templateCount}`);
  record(checks, 'real-esbuild-config-bundle', buildRes.esbuildExit === 0 && buildRes.bundleSize > 10000 && buildRes.syntaxOk && buildRes.markersOk, buildRes.detail);
  record(checks, 'repo-outputs-untouched', repoUntouched, repoUntouched ? 'repo main.js and styles.css unchanged' : 'ERROR: repo build outputs mutated');

  writeFileSync(
    join(evidenceDir, 'build-meta.json'),
    JSON.stringify({ ...buildRes, cssGenerated: undefined, repoUntouched }, null, 2)
  );
  return { checks, buildRes };
}

async function runTypecheck(
  evidenceDir: string,
  sandboxRoot: string,
  env: NodeJS.ProcessEnv
): Promise<CheckResult[]> {
  const checks: CheckResult[] = [];
  const repoRoot = resolve('.');
  const baseline = loadTscBaseline();
  const prod = runProdTypecheck(repoRoot, join(sandboxRoot, 'tsc-prod'), baseline, env, false);

  record(
    checks,
    'tsc-prod-baseline-diff',
    prod.execError === null && prod.added.length === 0,
    prod.execError !== null
      ? `EXEC ERROR: ${prod.execError}`
      : prod.added.length === 0
        ? `exit=${prod.exitCode} errors=${prod.totalErrors}/${prod.baselineTotal} added=0 resolved=${prod.resolved.length} (exact strict options, real obsidian.d.ts, src/__tests__ excluded)`
        : `NEW TYPE ERRORS (${prod.added.length}): ${prod.added.map((d) => d.raw).join(' || ')}`
  );

  const tscBin = join(repoRoot, 'node_modules/typescript/bin/tsc');
  let fullEval: TscEvalResult;
  if (!existsSync(tscBin)) {
    fullEval = { exitCode: null, signal: null, diagnostics: [], nonTsLines: [], execError: `tsc binary missing: ${tscBin}` };
  } else {
    const fullRes = spawnSync('node', [tscBin, '--noEmit', '--pretty', 'false'], {
      stdio: 'pipe',
      encoding: 'utf-8',
      env,
      timeout: 60000,
    });
    fullEval = evaluateTscRun(fullRes, repoRoot);
  }
  const fullInTests = fullEval.diagnostics.filter((d) => d.key.startsWith('src/__tests__/')).length;
  const fullOutsideTests = fullEval.diagnostics.length - fullInTests;
  record(
    checks,
    'tsc-full-repo-disclosure',
    fullEval.execError === null,
    fullEval.execError !== null
      ? `EXEC ERROR: ${fullEval.execError}`
      : fullEval.diagnostics.length === 0
        ? `informational full-repo tsc --noEmit: exit=${fullEval.exitCode} total=0 (tsconfig.json excludes src/__tests__)`
        : `informational baseline: exit=${fullEval.exitCode} total=${fullEval.diagnostics.length} inTests=${fullInTests} outsideTests=${fullOutsideTests} (tsconfig.json excludes src/__tests__)`
  );

  writeFileSync(
    join(evidenceDir, 'tsc-report.json'),
    JSON.stringify(
      {
        baselineScope: baseline.scope,
        baselineCommit: baseline.baseCommit,
        prodCheck: {
          exitCode: prod.exitCode,
          execError: prod.execError,
          totalErrors: prod.totalErrors,
          baselineTotal: prod.baselineTotal,
          added: prod.added,
          resolved: prod.resolved,
        },
        fullRepoBaselineDisclosure: {
          exitCode: fullEval.exitCode,
          execError: fullEval.execError,
          totalErrors: fullEval.diagnostics.length,
          inTests: fullInTests,
          outsideTests: fullOutsideTests,
        },
      },
      null,
      2
    )
  );

  return checks;
}

function commentInputs(dir = '.'): string[] {
  const inputs: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = fwd(join(dir, entry.name));
    if (entry.isDirectory()) {
      if (!/^(?:node_modules|vendor|\.git|\.obsidian|\.idea|\.vscode)$/.test(entry.name)) {
        inputs.push(...commentInputs(file));
      }
      continue;
    }
    if (entry.name === 'data.json' || file === 'main.js' || file === 'src/templates/brand-fonts.ts' ||
        /^scripts\/preview-(cards|sidebar)\.html$/.test(file)) continue;
    const source = /\.(?:[cm]?[tj]sx?|css(?:\.base)?|json|toml|html?|svg|xml|sh|bash|ya?ml)$/i;
    if (entry.name === 'Dockerfile' || source.test(file)) inputs.push(file);
  }
  return inputs;
}

export function verifyCommentProof(output: string) {
  const proof = output.match(/^SMART_RED_COMMENTS_PASS (\d+)\/(\d+) comments (\d+)\/(\d+) lines (\d+) files$/m);
  if (!proof) return { ok: false, detail: 'Missing comment proof' };
  const [count, maxCount, lines, maxLines, scanned] = proof.slice(1).map(Number);
  if (maxCount > 21 || maxLines > 21 || count > maxCount || lines > maxLines) {
    return { ok: false, detail: 'Comment budget exceeds approved limits: ' + proof[0] };
  }
  const files = commentInputs().sort();
  const digest = createHash('sha256').update(JSON.stringify(files)).digest('hex');
  const scope = output.match(/^SMART_RED_COMMENTS_SCOPE ([a-f0-9]{64})$/m);
  if (scanned !== files.length || scope?.[1] !== digest ||
      !['src/main.ts', 'scripts/check-comments.mjs', 'styles.css', 'styles.css.base'].every(file => files.includes(file))) {
    return { ok: false, detail: 'Comment scope mismatch, expected ' + files.length + ' files: ' + proof[0] };
  }
  return { ok: true, detail: proof[0] };
}

async function runTests(env: NodeJS.ProcessEnv): Promise<CheckResult[]> {
  const checks: CheckResult[] = [];
  const res = spawnSync('bun', ['--no-env-file', '--no-install', 'test'], {
    cwd: resolve('.'),
    env,
    stdio: 'pipe',
    encoding: 'utf-8',
    timeout: 60000,
  });
  const combined = `${res.stdout || ''}\n${res.stderr || ''}`;
  const docs = combined.match(/^SMART_RED_DOCS_PASS [1-9]\d* files$/m);
  record(checks, 'documentation-contract', res.status === 0 && !!docs, docs?.[0] ?? 'Missing docs proof');
  const proof = verifyCommentProof(combined);
  record(checks, 'comment-ratchet', res.status === 0 && proof.ok, proof.detail);
  const passM = combined.match(/\b(\d+)\s+pass\b/);
  const failM = combined.match(/\b(\d+)\s+fail\b/);
  const skipM = combined.match(/\b(\d+)\s+skip\b/);
  const filesM = combined.match(/across\s+(\d+)\s+files/);
  const passed = passM ? Number(passM[1]) : 0;
  const failed = failM ? Number(failM[1]) : -1;
  const skipped = skipM ? Number(skipM[1]) : 0;
  const files = filesM ? Number(filesM[1]) : 0;
  record(
    checks,
    'bun-test-suite',
    res.status === 0 && failed === 0 && skipped === 0 && passed > 0 && files > 0,
    `exit=${res.status} pass=${passed} fail=${failed} skip=${skipped} files=${files} (invoked with --no-env-file --no-install)`
  );
  return checks;
}

async function runDrive(
  evidenceDir: string,
  sandboxRoot: string,
  env: NodeJS.ProcessEnv,
  skipBrowser: boolean,
  requireBrowser: boolean
): Promise<{ checks: CheckResult[]; cleanWeChatHtml: string; cardPngPath: string | null; exportResult: ExportPipelineRunResult | null }> {
  const checks: CheckResult[] = [];
  const repoRoot = resolve('.');

  const { mock } = await import('bun:test');
  const obsidianMock = await import(resolve('src/__tests__/obsidian-mock.ts'));
  mock.module('obsidian', () => obsidianMock);
  await import(resolve('src/__tests__/dom-setup.ts'));
  const { MarkdownParser } = await import(resolve('src/markdown-parser.ts'));
  const { paginateMeasured } = await import(resolve('src/pagination-engine.ts'));
  const { TemplateRenderer, CARD_WIDTH, CARD_HEIGHT } = await import(resolve('src/template-renderer.ts'));
  const { getTemplate } = await import(resolve('src/templates/gallery.ts'));
  const { compileWeChatArticle } = await import(resolve('src/wechat-compiler.ts'));
  const { deriveSemanticTokens } = await import(resolve('src/palettes.ts'));
  const { coverFileName, pageFileName, sanitizeFileName, isLikelyBlankImageData } = await import(resolve('src/export-pipeline.ts'));
  const { App, TFile, WorkspaceLeaf } = await import(resolve('src/__tests__/obsidian-mock.ts'));
  const { RedView } = await import(resolve('src/view.ts'));
  const { DEFAULT_SETTINGS } = await import(resolve('src/settings.ts'));

  const parser = new MarkdownParser();
  const emptyBlocks = parser.parse('');
  const wsBlocks = parser.parse('   \n\n  ');
  record(checks, 'md-empty-input', emptyBlocks.length === 0 && wsBlocks.length === 0, `empty=${emptyBlocks.length} ws=${wsBlocks.length}`);

  const fictionalMd = [
    '---',
    'series: 虚构专栏 · 01',
    'subtitle: 仅用于离线验收的合成样本文本',
    '---',
    '# 离线验证样本：==排版主路径==',
    '',
    '这是一段完全虚构的正文，用于验证 **中文粗体边界。**、==行内高亮== 以及基础段落分页渲染。',
    '',
    '![虚构插图](mock-diagram.png)',
    '',
    '> [!tip] 验收提示',
    '> 所有数据均为本地虚构样本，不连接任何外部网络或真实账号。',
    '',
    '---',
    '',
    '> 真正可靠的验证，是在隔离沙箱中驱动真实入口并保留可复核的证据。',
    '',
    '---',
    '',
    '```ts',
    'function greet(name: string) {',
    '    return `hello  ${name}`;',
    '}',
    '```',
    '',
    '参考[虚构文档 A](https://example.invalid/doc-a)与[虚构文档 A 重复](https://example.invalid/doc-a)以及[示例平台](https://mp.weixin.qq.com/s/fictional)。',
    '',
    '| 项目 | 状态 | 备注 |',
    '| :--- | :--- | :--- |',
    '| 渲染 | 正常 | 本地 3:4 |',
    '| 编译 | 正常 | 内联 HTML |',
  ].join('\n');

  const meta = parser.parseFrontmatter(fictionalMd);
  const blocks = parser.parse(fictionalMd, { softLineBreaks: true });
  const decisions = paginateMeasured(blocks, { availableHeight: 1100, measure: (bs) => bs.length * 140, avoidWidows: true });
  record(checks, 'md-parse-and-paginate', meta.series === '虚构专栏 · 01' && blocks.length >= 7 && decisions.length >= 3, `series="${meta.series}" blocks=${blocks.length} pages=${decisions.length}`);

  const manySections = Array.from({ length: 20 }, (_, i) => `## 章节 ${i + 1}\n\n虚构长文段落 ${i + 1}。`).join('\n\n---\n\n');
  const longDecisions = paginateMeasured(parser.parse(manySections), { availableHeight: 1100, measure: (bs) => bs.length * 120 });
  record(checks, 'xhs-over-18-pages-boundary', longDecisions.length === 20, `pages=${longDecisions.length} (>18 guard scenario)`);

  const tpl = getTemplate('swiss-gallery');
  const tokens = deriveSemanticTokens({}, tpl.backgroundColor);
  const wechatRes = compileWeChatArticle({
    title: '离线验证样本',
    blocks,
    meta,
    template: tpl,
    tokens,
    options: { dividerMode: 'hairline', darkPreview: false, baseFontSize: 16, appendReferences: true },
    resolvePreviewImageSrc: (src) => makeFictionalSvgDataUri(basename(src)),
  });
  const hygieneIssues = validateWeChatHtmlHygiene(wechatRes.html);
  record(
    checks,
    'wechat-html-hygiene',
    hygieneIssues.length === 0 && wechatRes.audit.dividerCount >= 2 && wechatRes.audit.references.length === 1 && wechatRes.audit.localImages.length === 1 && wechatRes.audit.codeSpaceProtectedCount > 0,
    hygieneIssues.length === 0
      ? `dividers=${wechatRes.audit.dividerCount} refs=${wechatRes.audit.references.length} localImgs=${wechatRes.audit.localImages.length} codeSpaces=${wechatRes.audit.codeSpaceProtectedCount}`
      : `issues: ${hygieneIssues.join('; ')}`
  );

  const wechatEmpty = compileWeChatArticle({
    title: '',
    blocks: [],
    template: tpl,
    tokens,
    options: { dividerMode: 'ignore', darkPreview: false, baseFontSize: 16, appendReferences: false },
  });
  record(checks, 'wechat-empty-boundary', validateWeChatHtmlHygiene(wechatEmpty.html).length === 0, `emptyHtmlLen=${wechatEmpty.html.length}`);
  writeFileSync(join(evidenceDir, 'wechat-compiled.html'), wechatRes.html);

  const sanitized = sanitizeFileName('A'.repeat(80) + '/*?<>|');
  const solidBlack = new Uint8ClampedArray(16).fill(255);
  const varied = new Uint8ClampedArray([10, 10, 10, 255, 240, 240, 240, 255, 10, 10, 10, 255, 240, 240, 240, 255]);
  record(
    checks,
    'export-helper-invariants',
    sanitized.length === 60 &&
      coverFileName('虚构标题') === '虚构标题-00.png' &&
      pageFileName(0, '   ') === '小红书笔记-01.png' &&
      isLikelyBlankImageData(solidBlack, 2, 2) === true &&
      isLikelyBlankImageData(varied, 2, 2) === false,
    `sanitizedLen=${sanitized.length} blankGuard=ok`
  );

  const makeMockApp = () => {
    const app = new App();
    const mockFile = new TFile('fictional-verify.md', 'fictional-verify.md', 'md');
    app.workspace.getActiveFile = () => mockFile;
    app.vault.read = async () => fictionalMd;
    (app as unknown as Record<string, unknown>).metadataCache = { getFirstLinkpathDest: (raw: string) => ({ path: raw }) };
    (app.vault as unknown as Record<string, unknown>).getAbstractFileByPath = (p: string) => ({ path: p });
    (app.vault as unknown as Record<string, unknown>).getResourcePath = (f: { path: string }) => makeFictionalSvgDataUri(basename(f.path));
    return app;
  };
  const xhsView = new RedView(new WorkspaceLeaf(makeMockApp()) as unknown as ConstructorParameters<typeof RedView>[0], {
    ...structuredClone(DEFAULT_SETTINGS),
    template: 'swiss-gallery',
    outputMode: 'xhs',
  });
  await xhsView.onOpen();
  await new Promise((r) => setTimeout(r, 60));
  const hasPresetBtn = !!xhsView.containerEl.querySelector('.smart-red-preset-btn');
  const hasTplBtn = !!xhsView.containerEl.querySelector('.smart-red-template-btn');
  const hasFilmstrip = !!xhsView.containerEl.querySelector('.smart-red-filmstrip-pill');
  (xhsView.containerEl.querySelector('.smart-red-template-btn') as HTMLButtonElement | null)?.click();
  await new Promise((r) => setTimeout(r, 30));
  const popoverOpened = !!xhsView.containerEl.querySelector('.smart-red-popover:not([hidden])');
  (xhsView.containerEl.querySelector('.smart-red-template-btn') as HTMLButtonElement | null)?.click();
  await new Promise((r) => setTimeout(r, 30));
  const xhsHtml = serializeWithShadowDom(xhsView.containerEl);
  await xhsView.onClose();

  const wechatView = new RedView(new WorkspaceLeaf(makeMockApp()) as unknown as ConstructorParameters<typeof RedView>[0], {
    ...structuredClone(DEFAULT_SETTINGS),
    template: 'ink-editorial',
    outputMode: 'wechat',
  });
  await wechatView.onOpen();
  await new Promise((r) => setTimeout(r, 60));
  const wechatViewHtml = serializeWithShadowDom(wechatView.containerEl);
  await wechatView.onClose();

  record(
    checks,
    'redview-ui-interactions',
    hasPresetBtn && hasTplBtn && hasFilmstrip && popoverOpened && xhsHtml.length > 500 && wechatViewHtml.length > 500,
    `preset=${hasPresetBtn} tpl=${hasTplBtn} filmstrip=${hasFilmstrip} popover=${popoverOpened} xhsHtml=${xhsHtml.length}B wechatHtml=${wechatViewHtml.length}B`
  );

  const resolvedCardBlocks = decisions[0].blocks.map((b) =>
    b.type === 'image' ? { ...b, content: makeFictionalSvgDataUri(basename(b.content)) } : b
  );
  const renderer = new TemplateRenderer();
  const cardHost = document.createElement('div');
  renderer.renderExportCard(cardHost, resolvedCardBlocks, decisions[0], tpl, {
    user: { ...DEFAULT_SETTINGS.user, showFooter: false },
    theme: { ...DEFAULT_SETTINGS.theme },
    fontSize: 36,
  });
  const stylesCss = readFileSync(resolve('styles.css'), 'utf-8');
  const cardHtmlPath = join(evidenceDir, 'xhs-card-1080x1440.html');
  writeFileSync(
    cardHtmlPath,
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;width:${CARD_WIDTH}px;height:${CARD_HEIGHT}px;overflow:hidden;}${stylesCss}</style></head><body>${cardHost.innerHTML}</body></html>`
  );

  const sidebarHtmlPath = join(evidenceDir, 'redview-sidebar-offline.html');
  writeFileSync(
    sidebarHtmlPath,
    `<!doctype html><html lang="zh-CN" data-theme="dark"><head><meta charset="utf-8"><style>
      :root{--background-primary:#1e1e1e;--background-primary-alt:#181818;--background-secondary:#262626;--background-secondary-alt:#1a1a1a;--background-modifier-border:#383838;--background-modifier-border-hover:#525252;--background-modifier-hover:rgba(255,255,255,0.08);--text-normal:#dcddde;--text-muted:#999999;--text-on-accent:#ffffff;--text-error:#fb7185;--text-warning:#f59e0b;--interactive-accent:#7f6df2;--interactive-accent-hover:#8e7ef7;--font-ui-small:12px;--font-ui-smaller:11px;}
      *{box-sizing:border-box;}
      button{display:inline-flex;align-items:center;justify-content:center;}
      html,body{margin:0;padding:12px;background:#121212;color:var(--text-normal);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;}
      .grid{display:flex;gap:16px;align-items:flex-start;}
      .pane{width:460px;height:780px;border:1px solid #3a3a3a;border-radius:10px;overflow:hidden;display:flex;flex-direction:column;background:var(--background-primary);}
      .smart-red-popover{animation:none!important;}
      .pane .smart-red-stage{overflow:hidden;position:relative;flex:1;min-height:600px;}
      .pane .smart-red-preview-container{position:relative;width:100%;height:600px;min-height:600px;overflow:hidden;display:block;}
      .pane .smart-red-card-wrapper{position:absolute;top:24px;left:50%;width:1080px;height:1440px;transform:translateX(-50%) scale(0.37);transform-origin:top center;flex-shrink:0;}
      ${stylesCss}
    </style></head><body><div class="grid"><div class="pane">${xhsHtml}</div><div class="pane">${wechatViewHtml}</div></div></body></html>`
  );

  const browser = skipBrowser ? null : findHeadlessBrowser();
  let cardPngPath: string | null = null;
  let exportResult: ExportPipelineRunResult | null = null;

  if (!browser) {
    const msg = skipBrowser ? '--skip-browser specified (forbidden for full `all`)' : 'no local Chromium/Edge binary available';
    if (requireBrowser) {
      record(checks, 'chromium-offline-png-render', false, `REQUIRED browser missing: ${msg}`);
      record(checks, 'real-export-pipeline-png-zip', false, `REQUIRED browser missing: ${msg}`);
    } else {
      skip(checks, 'chromium-offline-png-render', msg);
      skip(checks, 'real-export-pipeline-png-zip', msg);
    }
    return { checks, cleanWeChatHtml: wechatRes.html, cardPngPath, exportResult };
  }

  const outCardPng = join(evidenceDir, 'xhs-card-1080x1440.png');
  const outSidebarPng = join(evidenceDir, 'redview-sidebar-offline.png');
  const cardCap = captureOfflineScreenshot(browser, cardHtmlPath, outCardPng, CARD_WIDTH, CARD_HEIGHT, sandboxRoot, env);
  const sideCap = captureOfflineScreenshot(browser, sidebarHtmlPath, outSidebarPng, 980, 900, sandboxRoot, env);

  const cardStats = cardCap.exitCode === 0 && existsSync(outCardPng) ? parsePngStats(outCardPng) : null;
  const sideStats = sideCap.exitCode === 0 && existsSync(outSidebarPng) ? parsePngStats(outSidebarPng) : null;
  record(
    checks,
    'chromium-xhs-card-png',
    !!cardStats && cardStats.validSignature && cardStats.width === CARD_WIDTH && cardStats.height === CARD_HEIGHT && cardStats.nonBlank && cardStats.byteLength > 5000 && cardCap.cleaned,
    cardStats
      ? `exit=${cardCap.exitCode} ${cardStats.width}x${cardStats.height} size=${cardStats.byteLength}B colors=${cardStats.distinctColors} nonBlank=${cardStats.nonBlank} profileCleaned=${cardCap.cleaned}`
      : `exit=${cardCap.exitCode} stderr=${cardCap.stderr}`
  );
  record(
    checks,
    'chromium-sidebar-png',
    !!sideStats && sideStats.validSignature && sideStats.nonBlank && sideStats.byteLength > 5000 && sideCap.cleaned,
    sideStats
      ? `exit=${sideCap.exitCode} ${sideStats.width}x${sideStats.height} size=${sideStats.byteLength}B colors=${sideStats.distinctColors} nonBlank=${sideStats.nonBlank} profileCleaned=${sideCap.cleaned}`
      : `exit=${sideCap.exitCode} stderr=${sideCap.stderr}`
  );
  if (cardStats && cardStats.validSignature && cardStats.nonBlank) cardPngPath = outCardPng;

  exportResult = await runRealExportPipeline(
    repoRoot,
    join(sandboxRoot, 'export-harness'),
    evidenceDir,
    sandboxRoot,
    env,
    browser,
    { savePrefix: 'export-pipeline' }
  );
  record(checks, 'real-export-pipeline-png-zip', exportResult.ok, exportResult.detail);

  return { checks, cleanWeChatHtml: wechatRes.html, cardPngPath, exportResult };
}

async function runFaultTests(
  evidenceDir: string,
  sandboxRoot: string,
  env: NodeJS.ProcessEnv,
  trackedJunctions: string[],
  cleanWeChatHtml: string,
  buildRes: RealBuildResult,
  realCardPngPath: string | null,
  realExportResult: ExportPipelineRunResult | null
): Promise<CheckResult[]> {
  const checks: CheckResult[] = [];
  const repoRoot = resolve('.');
  const faultDir = join(sandboxRoot, 'fault-injection');
  mkdirSync(faultDir, { recursive: true });

  const corruptedHtml = `${cleanWeChatHtml}<style>.leak{}</style><div class="bad" style="color:var(--x)">file:///secret.png</div>`;
  const fault1Issues = validateWeChatHtmlHygiene(corruptedHtml);
  const recover1Issues = validateWeChatHtmlHygiene(cleanWeChatHtml);
  record(
    checks,
    'fault-wechat-html-hygiene',
    fault1Issues.length >= 4 && recover1Issues.length === 0,
    `corruptedCaught=${fault1Issues.length} | cleanIssues=${recover1Issues.length}`
  );

  const blankPngPath = join(faultDir, 'blank-64x64.png');
  const brokenPngPath = join(faultDir, 'truncated.png');
  writeFileSync(blankPngPath, makeSolidPng(64, 64, 255, 255, 255));
  writeFileSync(brokenPngPath, Buffer.from([137, 80, 78, 71, 13, 10]));
  const blankStats = parsePngStats(blankPngPath);
  const brokenStats = parsePngStats(brokenPngPath);
  const realStats = realCardPngPath && existsSync(realCardPngPath) ? parsePngStats(realCardPngPath) : null;
  const realOk = !!realStats && realStats.validSignature && realStats.width === 1080 && realStats.height === 1440 && realStats.nonBlank;
  record(
    checks,
    'fault-blank-and-corrupt-png',
    blankStats.validSignature && !blankStats.nonBlank && !brokenStats.validSignature && realOk,
    realStats
      ? `blankNonBlank=${blankStats.nonBlank} colors=${blankStats.distinctColors} | brokenSig=${brokenStats.validSignature} | realRecovered=${realOk} (${realStats.width}x${realStats.height}/${realStats.distinctColors}colors)`
      : `blankNonBlank=${blankStats.nonBlank} | brokenSig=${brokenStats.validSignature} | realRecovered=false (missing real card PNG)`
  );

  const trackedCss = readFileSync(join(repoRoot, 'styles.css'), 'utf-8');
  const driftedCss = buildRes.cssGenerated.replace('.sr-card {', '.sr-card-broken {');
  const driftDetected = !!buildRes.cssGenerated && normalizeLf(driftedCss) !== normalizeLf(trackedCss);
  const recoveredCssMatch = !!buildRes.cssGenerated && normalizeLf(buildRes.cssGenerated) === normalizeLf(trackedCss);
  record(checks, 'fault-css-drift-detection', driftDetected && recoveredCssMatch, `driftDetected=${driftDetected} | recoveredMatch=${recoveredCssMatch}`);

  const faultBuildDir = join(faultDir, 'real-build-fault');
  copyBuildInputs(repoRoot, faultBuildDir, trackedJunctions);
  const faultEsbuildCfg = join(faultBuildDir, 'esbuild.config.mjs');
  const origEsbuildCfg = readFileSync(faultEsbuildCfg, 'utf-8');
  writeFileSync(faultEsbuildCfg, origEsbuildCfg.replace("entryPoints: ['src/main.ts']", "entryPoints: ['src/does-not-exist.ts']"));
  const badBuild = runRealBuildInTemp(repoRoot, faultBuildDir, env, trackedJunctions, false);
  writeFileSync(faultEsbuildCfg, origEsbuildCfg);
  const goodBuild = runRealBuildInTemp(repoRoot, faultBuildDir, env, trackedJunctions, false);
  record(
    checks,
    'fault-real-esbuild-config',
    !badBuild.ok && badBuild.esbuildExit !== 0 && goodBuild.ok,
    `badEsbuildExit=${badBuild.esbuildExit} badOk=${badBuild.ok} | recoveredOk=${goodBuild.ok} size=${goodBuild.bundleSize}B`
  );

  const faultPkgPath = join(faultBuildDir, 'package.json');
  const origPkgText = readFileSync(faultPkgPath, 'utf-8');
  const origPkgJson = JSON.parse(origPkgText) as { scripts: Record<string, string> };
  writeFileSync(faultPkgPath, JSON.stringify({ ...origPkgJson, scripts: { ...origPkgJson.scripts, build: 'node missing-build.mjs' } }));
  const badMissingScript = runRealBuildInTemp(repoRoot, faultBuildDir, env, trackedJunctions, false);
  writeFileSync(
    faultPkgPath,
    JSON.stringify({ ...origPkgJson, scripts: { ...origPkgJson.scripts, build: 'bun scripts/build-template-css.mjs && node esbuild.config.mjs production' } })
  );
  const badMissingPreload = runRealBuildInTemp(repoRoot, faultBuildDir, env, trackedJunctions, false);
  writeFileSync(faultPkgPath, origPkgText);
  const restoredPkgBuild = runRealBuildInTemp(repoRoot, faultBuildDir, env, trackedJunctions, false);
  record(
    checks,
    'fault-build-script-contract',
    !badMissingScript.ok && badMissingScript.blocked && !badMissingPreload.ok && badMissingPreload.blocked && restoredPkgBuild.ok && !restoredPkgBuild.blocked,
    `missingScriptBlocked=${badMissingScript.blocked} missingPreloadBlocked=${badMissingPreload.blocked} | recoveredOk=${restoredPkgBuild.ok}`
  );

  const baseline = loadTscBaseline();
  const tscFaultRoot = join(faultDir, 'tsc-fault');
  const tscFaultSrc = join(tscFaultRoot, 'src');
  cpSync(join(repoRoot, 'src'), tscFaultSrc, { recursive: true, filter: (p) => !p.includes('__tests__') });
  const faultMainPath = join(tscFaultSrc, 'main.ts');
  const originalMain = readFileSync(faultMainPath, 'utf-8');
  writeFileSync(faultMainPath, `${originalMain}\nexport const __verifyFaultTypeError: number = "not-a-number";\n`);
  const badTsc = runProdTypecheck(tscFaultRoot, join(faultDir, 'tsc-fault-cfg-bad'), baseline, env, true);
  writeFileSync(faultMainPath, originalMain);
  const cleanTsc = runProdTypecheck(tscFaultRoot, join(faultDir, 'tsc-fault-cfg-clean'), baseline, env, true);
  const caughtTs2322 = badTsc.added.some((d) => d.key.includes('TS2322') && d.key.startsWith('src/main.ts|'));
  record(
    checks,
    'fault-tsc-prod-new-error',
    badTsc.execError === null && badTsc.added.length === 1 && caughtTs2322 && cleanTsc.execError === null && cleanTsc.added.length === 0,
    `injectedAdded=${badTsc.added.length} | recoveredAdded=${cleanTsc.added.length} total=${cleanTsc.totalErrors}/${cleanTsc.baselineTotal}`
  );

  const fakeTscPath = join(faultDir, 'fake-tsc-crash.cjs');
  writeFileSync(fakeTscPath, 'console.error("FATAL: simulated tsc crash"); process.exit(1);\n');
  const missingTsc = runProdTypecheck(repoRoot, join(faultDir, 'tsc-missing-cfg'), baseline, env, false, join(faultDir, 'no-such-tsc'));
  const crashingTsc = runProdTypecheck(repoRoot, join(faultDir, 'tsc-crash-cfg'), baseline, env, false, fakeTscPath);
  const fakeExit2Empty = join(faultDir, 'fake-tsc-exit2-empty.cjs');
  writeFileSync(fakeExit2Empty, 'process.exit(2);\n');
  const exit2EmptyTsc = runProdTypecheck(repoRoot, join(faultDir, 'tsc-exit2-empty-cfg'), baseline, env, false, fakeExit2Empty);
  record(
    checks,
    'fault-tsc-abnormal-exit',
    missingTsc.execError !== null && crashingTsc.execError !== null && exit2EmptyTsc.execError !== null,
    `missingCaught=${!!missingTsc.execError} crashCaught=${!!crashingTsc.execError} exit2EmptyCaught=${!!exit2EmptyTsc.execError}`
  );

  const browser = findHeadlessBrowser();
  if (!browser) {
    record(checks, 'fault-real-export-pipeline', false, 'REQUIRED browser missing; cannot verify ExportPipeline fault/recovery');
  } else {
    const faultExportPath = join(faultDir, 'export-pipeline-fault.ts');
    const origExportSrc = readFileSync(join(repoRoot, 'src/export-pipeline.ts'), 'utf-8');
    const patchedExportSrc = origExportSrc.replace(
      'async renderToBlob(\n\t\tcontainer: HTMLElement,\n\t\tpageIndex: number,\n\t): Promise<Blob> {',
      'async renderToBlob(\n\t\tcontainer: HTMLElement,\n\t\tpageIndex: number,\n\t): Promise<Blob> {\n\t\tthrow new Error("injected export pipeline failure");'
    ).replace(
      'async renderToBlob(\r\n\t\tcontainer: HTMLElement,\r\n\t\tpageIndex: number,\r\n\t): Promise<Blob> {',
      'async renderToBlob(\r\n\t\tcontainer: HTMLElement,\r\n\t\tpageIndex: number,\r\n\t): Promise<Blob> {\r\n\t\tthrow new Error("injected export pipeline failure");'
    );
    const patchApplied = patchedExportSrc.includes('injected export pipeline failure');
    writeFileSync(faultExportPath, patchedExportSrc);
    const badExport = patchApplied
      ? await runRealExportPipeline(repoRoot, join(faultDir, 'export-harness-fault'), evidenceDir, sandboxRoot, env, browser, {
          savePrefix: 'fault-unused',
          overrideExportPipelinePath: faultExportPath,
        })
      : { ok: true, error: 'patch did not apply', detail: 'patch did not apply' };
    const recoveredOk = !!realExportResult && realExportResult.ok;
    const faultCaught = patchApplied && !badExport.ok && (badExport.error || '').includes('injected export pipeline failure');
    record(
      checks,
      'fault-real-export-pipeline',
      faultCaught && recoveredOk,
      `patchApplied=${patchApplied} faultCaught=${faultCaught} realRecovered=${recoveredOk} err=${(badExport.error || '').slice(0, 80)}`
    );
  }

  return checks;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const repoRoot = resolve('.');
  const sandboxRoot = join(tmpdir(), `smart-red-sandbox-${Date.now()}-${process.pid}`);
  const env = buildIsolatedEnv(join(sandboxRoot, 'sandbox-home'));
  const evidenceDir = validateAndPrepareEvidenceDir(opts.evidenceDirRaw, repoRoot, env);
  const trackedJunctions: string[] = [];

  const results: Record<string, CheckResult[]> = {};
  let exitCode = 0;

  try {
    let buildRes: RealBuildResult | null = null;
    let cleanWeChatHtml = '';
    let cardPngPath: string | null = null;
    let exportResult: ExportPipelineRunResult | null = null;

    if (opts.mode === 'all' && opts.skipBrowser) {
      results.guard = [{
        name: 'all-requires-real-browser',
        status: 'fail',
        detail: '--skip-browser is forbidden in `all` mode; full verification requires real local browser PNG/ZIP outputs',
      }];
    }

    if (opts.mode === 'doctor' || opts.mode === 'all') {
      results.doctor = await runDoctor(env);
    }
    if (opts.mode === 'build' || opts.mode === 'all') {
      const b = await runBuild(evidenceDir, sandboxRoot, env, trackedJunctions);
      results.build = b.checks;
      buildRes = b.buildRes;
    }
    if (opts.mode === 'typecheck' || opts.mode === 'all') {
      results.typecheck = await runTypecheck(evidenceDir, sandboxRoot, env);
    }
    if (opts.mode === 'test' || opts.mode === 'all') {
      results.test = await runTests(env);
    }
    if (opts.mode === 'drive' || opts.mode === 'all') {
      const requireBrowser = opts.mode === 'all';
      const d = await runDrive(evidenceDir, sandboxRoot, env, opts.skipBrowser, requireBrowser);
      results.drive = d.checks;
      cleanWeChatHtml = d.cleanWeChatHtml;
      cardPngPath = d.cardPngPath;
      exportResult = d.exportResult;
    }
    if (opts.mode === 'fault-test' || opts.mode === 'all') {
      if (!buildRes) {
        const b = await runBuild(evidenceDir, sandboxRoot, env, trackedJunctions);
        buildRes = b.buildRes;
      }
      if (!cleanWeChatHtml || !cardPngPath || !exportResult) {
        const d = await runDrive(evidenceDir, sandboxRoot, env, opts.skipBrowser, true);
        cleanWeChatHtml = d.cleanWeChatHtml;
        cardPngPath = d.cardPngPath;
        exportResult = d.exportResult;
      }
      results['fault-test'] = await runFaultTests(evidenceDir, sandboxRoot, env, trackedJunctions, cleanWeChatHtml, buildRes, cardPngPath, exportResult);
    }
  } finally {
    const cleanup = opts.keepScratch
      ? { ok: true, error: null }
      : safeRemoveSandbox(sandboxRoot, trackedJunctions);
    results.cleanup = [{
      name: 'sandbox-and-junction-cleanup',
      status: cleanup.ok ? 'pass' : 'fail',
      detail: opts.keepScratch
        ? `kept scratch by --keep-scratch (${sandboxRoot})`
        : cleanup.ok
          ? `removed ${trackedJunctions.length} junction(s) and verified sandbox deleted`
          : `CLEANUP FAILED: ${cleanup.error}`,
    }];

    const allChecks = Object.values(results).flat();
    const totals = summarize(allChecks);
    if (totals.failed > 0) exitCode = 1;

    const summary = {
      mode: opts.mode,
      timestamp: new Date().toISOString(),
      evidenceDir,
      totals,
      sections: Object.fromEntries(
        Object.entries(results).map(([k, list]) => [k, { ...summarize(list), checks: list }])
      ),
    };
    writeFileSync(join(evidenceDir, 'summary.json'), JSON.stringify(summary, null, 2));
    console.log(JSON.stringify(summary, null, 2));
  }

  if (!existsSync(join(evidenceDir, 'summary.json'))) {
    console.error(`ERROR: evidence summary missing after cleanup at ${evidenceDir}`);
    process.exit(1);
  }
  console.error(`Evidence preserved at: ${evidenceDir} (exit=${exitCode})`);
  process.exit(exitCode);
}

if (import.meta.main) main().catch((err) => {
  console.error(err);
  process.exit(1);
});
