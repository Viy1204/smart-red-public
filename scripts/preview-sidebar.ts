// Real Obsidian-host sidebar visual preview & Before/After comparison harness.
//
// Instantiates the ACTUAL RedView class (never hand-copied HTML), drives real
// clicks/mode switches, serializes Shadow DOM cards via Declarative Shadow DOM,
// wraps them in the built styles.css + Obsidian's real host CSS rules (including
// Obsidian's global `button { display: inline-flex }` rule and Dark/Light themes),
// and optionally captures headless Edge/Chrome screenshots and side-by-side
// Before vs. After comparison PNGs.
//
// Usage:
//   bun scripts/preview-sidebar.ts                         # build interactive HTML
//   bun scripts/preview-sidebar.ts --screenshot            # + render dark & light PNGs
//   bun scripts/preview-sidebar.ts --theme dark --width 520 --screenshot
//   bun scripts/preview-sidebar.ts --compare path/to/before.png

import '../src/__tests__/dom-setup';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { basename, resolve } from 'path';
import { spawnSync } from 'child_process';
import { App, TFile, WorkspaceLeaf } from '../src/__tests__/obsidian-mock';
import { RedView } from '../src/view';
import { DEFAULT_SETTINGS, type SmartRedSettings } from '../src/settings';

interface CliOptions {
  screenshot: boolean;
  theme: 'dark' | 'light' | 'both';
  width: number;
  compareBefore: string | null;
  outDir: string;
}

function parseArgs(argv: string[]): CliOptions {
  let screenshot = false;
  let theme: 'dark' | 'light' | 'both' = 'both';
  let width = 520;
  let compareBefore: string | null = null;
  let outDir = resolve('scripts');

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--screenshot' || arg === '--shot') {
      screenshot = true;
    } else if (arg === '--theme' && argv[i + 1]) {
      const next = argv[++i];
      if (next === 'dark' || next === 'light' || next === 'both') theme = next;
    } else if (arg === '--width' && argv[i + 1]) {
      const parsed = Number(argv[++i]);
      if (Number.isFinite(parsed) && parsed >= 360 && parsed <= 900) width = Math.round(parsed);
    } else if (arg === '--compare' && argv[i + 1]) {
      compareBefore = resolve(argv[++i]);
      screenshot = true;
    } else if (arg === '--out-dir' && argv[i + 1]) {
      outDir = resolve(argv[++i]);
    }
  }

  return { screenshot, theme, width, compareBefore, outDir };
}

const SAMPLE_MARKDOWN = `---
series: AI 组织观察
subtitle: 如何在不重写内容的前提下完成一鱼两吃
---
# AI 开始抹平岗位边界，HR 的下一个方向是 ==AI BP==

除了花名册，很快就没人在乎岗位边界了。

这是我上周末在一场小沙龙上丢出去的判断。这几天回头再看，变化比预想更快，也更严肃。**前沿模型加上能调用工具的 AI Agent，把单个人的产出上限成倍拉高了。**

![分工逻辑对比](2026-12-20-岗位边界-分工逻辑对比.png)

> [!tip] 核心结论
> 先把高频重复工作流拆成可复用模板，再让 AI 接管初稿与自检。

---

> 真正拉开差距的，从来不是谁先用上工具，而是谁先重构了判断标准。

---

## 为什么现在必须重新定义角色

社媒上早就能看到这种反差。参考[方法论文档](https://example.com/ai-bp?tab=1&lang=zh)与[公众号原文](https://mp.weixin.qq.com/s/demo)，你会发现关键动作是 ==重构判断标准==。

![内部HR对比外部顾问](2026-12-20-岗位边界-内部HR对比外部顾问.png)

| 维度 | 传统做法 | AI 协同 |
| :--- | :--- | :--- |
| 初稿 | 手动整理 | 一次生成 |
| 验收 | 人工肉眼 | 宿主实渲 |

往 2027 年看，很多岗位会要求更多。
`;

// Serialize an HTMLElement tree including Shadow DOM roots using standard
// Declarative Shadow DOM (<template shadowrootmode="open">) so real Chromium
// renders the exact Shadow DOM card inside the real RedView shell.
function serializeWithShadowDom(node: Node): string {
  if (node.nodeType === 3) {
    return escapeHtml(node.textContent || '');
  }
  if (node.nodeType !== 1) return '';

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  const attrs: string[] = [];
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    attrs.push(`${attr.name}="${escapeAttr(attr.value)}"`);
  }
  const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
  const voidTags = new Set(['br', 'hr', 'img', 'input', 'meta', 'link']);
  if (voidTags.has(tag)) {
    return `<${tag}${attrStr} />`;
  }

  let inner = '';
  const shadow = (el as any).shadowRoot as ShadowRoot | null;
  if (shadow) {
    const shadowParts: string[] = [];
    for (const child of Array.from(shadow.childNodes)) {
      shadowParts.push(serializeWithShadowDom(child));
    }
    inner += `<template shadowrootmode="open">${shadowParts.join('')}</template>`;
  }
  for (const child of Array.from(el.childNodes)) {
    inner += serializeWithShadowDom(child);
  }
  return `<${tag}${attrStr}>${inner}</${tag}>`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/"/g, '&quot;');
}

async function flushUi(ms = 40): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

function makeMockLocalSvg(label: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="220" viewBox="0 0 640 220"><rect width="640" height="220" rx="10" fill="#2a2420" stroke="#dda15e" stroke-dasharray="6 4" stroke-width="2"/><text x="320" y="104" text-anchor="middle" fill="#f2ebe3" font-family="sans-serif" font-size="18" font-weight="600">${label}</text><text x="320" y="134" text-anchor="middle" fill="#b8a898" font-family="sans-serif" font-size="13">Vault 本地图片预览（剪贴板自动替换为虚线补传占位符）</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function makeMockApp(markdown: string): App {
  const app = new App();
  const file = new TFile('ai-bp-note.md', 'ai-bp-note.md', 'md');
  app.workspace.getActiveFile = () => file;
  app.vault.read = async () => markdown;
  (app as any).metadataCache = {
    getFirstLinkpathDest: (raw: string) => ({ path: raw }),
  };
  (app.vault as any).getAbstractFileByPath = (p: string) => ({ path: p });
  (app.vault as any).getResourcePath = (f: { path: string }) => makeMockLocalSvg(basename(f.path));
  return app;
}

interface RenderedScenario {
  id: string;
  title: string;
  subtitle: string;
  html: string;
}

async function renderScenario(
  id: string,
  title: string,
  subtitle: string,
  settingsPatch: Partial<SmartRedSettings>,
  afterOpen?: (view: RedView) => Promise<void> | void
): Promise<RenderedScenario> {
  const app = makeMockApp(SAMPLE_MARKDOWN);
  const leaf = new WorkspaceLeaf(app);
  const settings: SmartRedSettings = {
    ...structuredClone(DEFAULT_SETTINGS),
    ...settingsPatch,
    user: {
      ...DEFAULT_SETTINGS.user,
      nickname: 'Viy',
      handle: '@viy_hr',
      verifiedBadge: true,
      ...(settingsPatch.user || {}),
    },
    wechat: {
      ...DEFAULT_SETTINGS.wechat,
      ...(settingsPatch.wechat || {}),
    },
  };

  const view = new RedView(leaf as any, settings);
  (view as any).app = app;

  // Deterministic scale for 520px sidebar width (happy-dom lacks real layout rect).
  (view as any).updatePreviewScale = function () {
    if (this.currentPageEl) {
      this.currentPageEl.style.setProperty('--smart-red-scale', '0.355');
    }
  };

  await view.onOpen();
  await flushUi(50);

  if (afterOpen) {
    await afterOpen(view);
    await flushUi(50);
  }

  const root = view.containerEl.children[1] as HTMLElement;
  const html = serializeWithShadowDom(root);
  await view.onClose();
  return { id, title, subtitle, html };
}

function buildHtmlDocument(
  scenarios: RenderedScenario[],
  stylesCss: string,
  initialTheme: 'dark' | 'light',
  initialWidth: number
): string {
  return `<!doctype html>
<html lang="zh-CN" data-theme="${initialTheme}" class="theme-${initialTheme}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Smart RED · Real Obsidian Sidebar Preview</title>
<style>
  /* Real Obsidian Dark & Light theme tokens */
  html[data-theme="dark"] {
    --host-page-bg: #121212;
    --host-card-border: #3a3a3a;
    --background-primary: #1e1e1e;
    --background-primary-alt: #181818;
    --background-secondary: #262626;
    --background-secondary-alt: #1a1a1a;
    --background-modifier-border: #383838;
    --background-modifier-border-hover: #525252;
    --background-modifier-hover: rgba(255, 255, 255, 0.08);
    --text-normal: #dcddde;
    --text-muted: #999999;
    --text-on-accent: #ffffff;
    --text-error: #fb7185;
    --text-warning: #f59e0b;
    --interactive-accent: #7f6df2;
    --interactive-accent-hover: #8e7ef7;
    --font-ui-small: 12px;
    --font-ui-smaller: 11px;
  }

  html[data-theme="light"] {
    --host-page-bg: #eceef2;
    --host-card-border: #d0d5dd;
    --background-primary: #ffffff;
    --background-primary-alt: #f5f6f8;
    --background-secondary: #f2f3f5;
    --background-secondary-alt: #e9ecf0;
    --background-modifier-border: #dcdfe6;
    --background-modifier-border-hover: #b8bec9;
    --background-modifier-hover: rgba(0, 0, 0, 0.06);
    --text-normal: #222222;
    --text-muted: #666666;
    --text-on-accent: #ffffff;
    --text-error: #dc2626;
    --text-warning: #d97706;
    --interactive-accent: #705dcf;
    --interactive-accent-hover: #624ec4;
    --font-ui-small: 12px;
    --font-ui-smaller: 11px;
  }

  /* Simulate Obsidian's real global button rule that previously defeated [hidden] and stacked thumbs! */
  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  }

  * { box-sizing: border-box; }

  body {
    margin: 0;
    padding: 18px 20px 28px;
    background: var(--host-page-bg);
    color: var(--text-normal);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  }

  .harness-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 16px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--background-modifier-border);
  }

  .harness-title h1 {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
  }

  .harness-title p {
    margin: 3px 0 0;
    font-size: 12px;
    color: var(--text-muted);
  }

  .harness-controls {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .harness-controls button {
    height: 28px;
    padding: 0 10px;
    border-radius: 6px;
    border: 1px solid var(--background-modifier-border);
    background: var(--background-primary);
    color: var(--text-normal);
    font-size: 12px;
    cursor: pointer;
  }

  .harness-controls button.is-on {
    border-color: var(--interactive-accent);
    background: var(--interactive-accent);
    color: #fff;
  }

  .harness-grid {
    display: grid;
    grid-template-columns: repeat(3, var(--pane-width, ${initialWidth}px));
    gap: 20px;
    justify-content: start;
  }

  .pane-wrap {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .pane-meta {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    padding: 0 2px;
  }

  .pane-meta strong {
    font-size: 13px;
  }

  .pane-meta span {
    font-size: 11px;
    color: var(--text-muted);
  }

  .obsidian-sidebar-frame {
    width: var(--pane-width, ${initialWidth}px);
    height: 760px;
    border: 1px solid var(--host-card-border);
    border-radius: 10px;
    overflow: hidden;
    box-shadow: 0 18px 46px rgba(0, 0, 0, 0.28);
    display: flex;
    flex-direction: column;
  }

  .audit-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 16px;
  }

  .audit-pill {
    font-size: 12px;
    font-weight: 600;
    padding: 5px 10px;
    border-radius: 999px;
    border: 1px solid rgba(16, 185, 129, 0.45);
    background: rgba(16, 185, 129, 0.14);
    color: #10b981;
  }

  .audit-pill.is-fail {
    border-color: rgba(239, 68, 68, 0.55);
    background: rgba(239, 68, 68, 0.16);
    color: #ef4444;
  }

  /* Disable entrance animations during static screenshot capture so popovers render at full opacity */
  .smart-red-popover {
    animation: none !important;
  }

  ${stylesCss}
</style>
</head>
<body style="--pane-width:${initialWidth}px;">
  <div class="harness-header">
    <div class="harness-title">
      <h1>Smart RED · Real Obsidian Sidebar Visual Harness</h1>
      <p>Instantiated directly from src/view.ts (RedView) + built styles.css + real Obsidian host CSS</p>
    </div>
    <div class="harness-controls">
      <button type="button" data-set-theme="dark" class="${initialTheme === 'dark' ? 'is-on' : ''}">Obsidian 暗色</button>
      <button type="button" data-set-theme="light" class="${initialTheme === 'light' ? 'is-on' : ''}">Obsidian 浅色</button>
      <button type="button" data-set-width="420" class="${initialWidth === 420 ? 'is-on' : ''}">420px 窄栏</button>
      <button type="button" data-set-width="520" class="${initialWidth === 520 ? 'is-on' : ''}">520px 标准</button>
      <button type="button" data-set-width="640" class="${initialWidth === 640 ? 'is-on' : ''}">640px 宽栏</button>
    </div>
  </div>

  <div class="harness-grid">
    ${scenarios
      .map(
        (s) => `
    <div class="pane-wrap" data-scenario="${s.id}">
      <div class="pane-meta">
        <strong>${escapeHtml(s.title)}</strong>
        <span>${escapeHtml(s.subtitle)}</span>
      </div>
      <div class="obsidian-sidebar-frame">
        ${s.html}
      </div>
    </div>`
      )
      .join('\n')}
  </div>

  <div class="audit-bar" id="audit-bar"></div>

  <script>
    function runGeometryAudit() {
      const bar = document.getElementById('audit-bar');
      if (!bar) return;
      let leakedHidden = 0;
      let toolbarOverflows = 0;
      let buttonOverlaps = 0;

      document.querySelectorAll('.obsidian-sidebar-frame').forEach((frame) => {
        frame.querySelectorAll('[hidden]').forEach((el) => {
          const style = getComputedStyle(el);
          if (style.display !== 'none') leakedHidden++;
        });

        frame.querySelectorAll('.smart-red-toolbar-row').forEach((row) => {
          if (row.scrollWidth > row.clientWidth + 2) toolbarOverflows++;
          const buttons = Array.from(row.querySelectorAll('button')).filter((b) => {
            const r = b.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && !b.closest('[hidden]');
          });
          for (let i = 0; i < buttons.length; i++) {
            const a = buttons[i].getBoundingClientRect();
            for (let j = i + 1; j < buttons.length; j++) {
              const b = buttons[j].getBoundingClientRect();
              const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
              const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
              if (overlapX > 2 && overlapY > 2) buttonOverlaps++;
            }
          }
        });
      });

      const items = [
        { ok: leakedHidden === 0, label: 'Hidden leak: ' + leakedHidden },
        { ok: toolbarOverflows === 0, label: 'Toolbar overflow: ' + toolbarOverflows },
        { ok: buttonOverlaps === 0, label: 'Button overlap: ' + buttonOverlaps },
      ];
      bar.innerHTML = '';
      for (const item of items) {
        const pill = document.createElement('span');
        pill.className = 'audit-pill' + (item.ok ? '' : ' is-fail');
        pill.textContent = (item.ok ? 'PASS · ' : 'FAIL · ') + item.label;
        bar.appendChild(pill);
      }
    }

    document.querySelectorAll('[data-set-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.getAttribute('data-set-theme');
        document.documentElement.setAttribute('data-theme', t);
        document.documentElement.classList.toggle('theme-dark', t === 'dark');
        document.documentElement.classList.toggle('theme-light', t === 'light');
        document.querySelectorAll('[data-set-theme]').forEach((b) => b.classList.toggle('is-on', b === btn));
        requestAnimationFrame(runGeometryAudit);
      });
    });

    document.querySelectorAll('[data-set-width]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = btn.getAttribute('data-set-width');
        document.body.style.setProperty('--pane-width', w + 'px');
        document.querySelectorAll('[data-set-width]').forEach((b) => b.classList.toggle('is-on', b === btn));
        requestAnimationFrame(runGeometryAudit);
      });
    });

    window.addEventListener('load', () => requestAnimationFrame(runGeometryAudit));
  </script>
</body>
</html>`;
}

function findHeadlessBrowser(): string | null {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    'chromium',
    'google-chrome',
  ];
  for (const candidate of candidates) {
    if (candidate.includes('\\') || candidate.startsWith('/')) {
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function captureScreenshot(browserPath: string, htmlPath: string, pngPath: string, width: number, height: number): void {
  const profileDir = resolve(pngPath + '.profile');
  const url = `file:///${htmlPath.replace(/\\/g, '/')}`;
  try {
    const res = spawnSync(
      browserPath,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        `--user-data-dir=${profileDir}`,
        `--window-size=${width},${height}`,
        `--screenshot=${pngPath}`,
        url,
      ],
      { stdio: 'pipe', timeout: 30000 }
    );
    if (res.status !== 0 || !existsSync(pngPath)) {
      throw new Error(`Screenshot failed (exit ${res.status}): ${res.stderr?.toString() || ''}`);
    }
  } finally {
    try {
      rmSync(profileDir, { recursive: true, force: true });
    } catch {
      // ignore locked temp cleanup on Windows
    }
  }
}

function buildCompareHtml(beforePng: string, afterPng: string): string {
  const beforeUrl = `file:///${beforePng.replace(/\\/g, '/')}`;
  const afterUrl = `file:///${afterPng.replace(/\\/g, '/')}`;
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  body { margin: 0; padding: 20px; background: #141414; color: #eee; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
  h1 { margin: 0 0 14px; font-size: 16px; }
  .split { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; align-items: start; }
  .col { background: #1e1e1e; border: 1px solid #333; border-radius: 10px; padding: 12px; }
  .label { font-size: 13px; font-weight: 700; margin-bottom: 10px; }
  .label.before { color: #f59e0b; }
  .label.after { color: #10b981; }
  img { width: 100%; height: auto; display: block; border-radius: 6px; border: 1px solid #2f2f2f; }
</style>
</head>
<body>
  <h1>Smart RED · Before vs After 左右对比</h1>
  <div class="split">
    <div class="col">
      <div class="label before">BEFORE（改前：${escapeHtml(basename(beforePng))}）</div>
      <img src="${beforeUrl}" />
    </div>
    <div class="col">
      <div class="label after">AFTER（改后：${escapeHtml(basename(afterPng))}）</div>
      <img src="${afterUrl}" />
    </div>
  </div>
</body>
</html>`;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const stylesPath = resolve('styles.css');
  if (!existsSync(stylesPath)) {
    throw new Error('styles.css not found. Run `bun run build` first.');
  }
  const stylesCss = readFileSync(stylesPath, 'utf-8');
  mkdirSync(opts.outDir, { recursive: true });

  const scenarios: RenderedScenario[] = [
    await renderScenario(
      'xhs-presets',
      '1. XHS · 品牌预设悬浮面板展开',
      '3 个内置预设卡 + 保存当前组合输入框',
      { template: 'ink-editorial', outputMode: 'xhs' },
      async (view) => {
        const presetBtn = view.containerEl.querySelector('.smart-red-preset-btn') as HTMLButtonElement | null;
        presetBtn?.click();
      }
    ),
    await renderScenario(
      'xhs-style',
      '2. XHS · 一体化样式悬浮面板展开',
      '旗舰 3 套 + 双色点配色 + 封面布局 + 滑块 + 极简页眉开关',
      { template: 'ink-editorial', outputMode: 'xhs' },
      async (view) => {
        const tplBtn = view.containerEl.querySelector('.smart-red-template-btn') as HTMLButtonElement | null;
        tplBtn?.click();
      }
    ),
    await renderScenario(
      'xhs-filmstrip',
      '3. XHS · 底部 3:4 浮层缩略图托盘 + 左右翻页箭头',
      '浮层圆角托盘 + 缩略卡下方居中图注',
      { template: 'ink-editorial', outputMode: 'xhs' },
      async (view) => {
        const pillBtn = view.containerEl.querySelector('.smart-red-filmstrip-pill') as HTMLButtonElement | null;
        pillBtn?.click();
      }
    ),
    await renderScenario(
      'wechat-dark-tpl',
      '4. 公众号 · 深色模板（深墨刊物）',
      '零白边 + 零小红书控件 + 深色模板隐藏「暗色模拟」',
      { template: 'ink-editorial', outputMode: 'wechat' }
    ),
    await renderScenario(
      'wechat-light-style',
      '5. 公众号 · 浅色模板 + 样式面板展开（瑞士画廊）',
      '仅显示公众号生效控件，彻底隐藏小红书专属项',
      {
        template: 'swiss-gallery',
        outputMode: 'wechat',
        wechat: { ...DEFAULT_SETTINGS.wechat, darkPreview: false, dividerMode: 'hairline' },
      },
      async (view) => {
        const tplBtn = view.containerEl.querySelector('.smart-red-template-btn') as HTMLButtonElement | null;
        tplBtn?.click();
      }
    ),
    await renderScenario(
      'wechat-light-darksim',
      '6. 公众号 · 浅色模板 + 暗色模拟开启（瑞士画廊）',
      '浅色模板显示「暗色模拟」+ 暗色可读 + 克制本地图提示条',
      {
        template: 'swiss-gallery',
        outputMode: 'wechat',
        wechat: { ...DEFAULT_SETTINGS.wechat, darkPreview: true, dividerMode: 'hairline' },
      }
    ),
  ];

  const initialTheme = opts.theme === 'light' ? 'light' : 'dark';
  const htmlPath = resolve(opts.outDir, 'preview-sidebar.html');
  writeFileSync(htmlPath, buildHtmlDocument(scenarios, stylesCss, initialTheme, opts.width));
  console.log(`Wrote ${htmlPath} (${scenarios.length} real RedView panels)`);

  if (!opts.screenshot) return;

  const browser = findHeadlessBrowser();
  if (!browser) {
    throw new Error('Headless Edge/Chrome not found for --screenshot.');
  }

  const themes: Array<'dark' | 'light'> = opts.theme === 'both' ? ['dark', 'light'] : [opts.theme];
  const shotWidth = opts.width * 3 + 100;
  const shotHeight = 1800;
  let lastShotPath = '';

  for (const theme of themes) {
    const themeHtmlPath = resolve(opts.outDir, `preview-sidebar-${theme}.html`);
    const themePngPath = resolve(opts.outDir, `preview-sidebar-${theme}.png`);
    writeFileSync(themeHtmlPath, buildHtmlDocument(scenarios, stylesCss, theme, opts.width));
    captureScreenshot(browser, themeHtmlPath, themePngPath, shotWidth, shotHeight);
    rmSync(themeHtmlPath, { force: true });
    console.log(`Captured ${themePngPath}`);
    lastShotPath = themePngPath;
  }

  if (opts.compareBefore && existsSync(opts.compareBefore) && lastShotPath) {
    const compareHtmlPath = resolve(opts.outDir, 'preview-sidebar-compare.html');
    const comparePngPath = resolve(opts.outDir, 'preview-sidebar-compare.png');
    writeFileSync(compareHtmlPath, buildCompareHtml(opts.compareBefore, lastShotPath));
    captureScreenshot(browser, compareHtmlPath, comparePngPath, 1920, 1280);
    rmSync(compareHtmlPath, { force: true });
    console.log(`Captured side-by-side comparison ${comparePngPath}`);
  }
}

await main();
