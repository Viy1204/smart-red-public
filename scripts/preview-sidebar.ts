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
//   bun scripts/preview-sidebar.ts --rhythm-compare docs/images/editorial-rhythm-compare.png

import '../src/__tests__/dom-setup';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { basename, dirname, resolve } from 'path';
import { spawnSync } from 'child_process';
import { App, TFile, WorkspaceLeaf } from '../src/__tests__/obsidian-mock';
import { RedView } from '../src/view';
import { DEFAULT_SETTINGS, type SmartRedSettings } from '../src/settings';
import { TemplateRenderer } from '../src/template-renderer';
import { getTemplate } from '../src/templates/gallery';
import { applyReadingRhythm } from '../src/typography';
import { BlockType, type SemanticBlock } from '../src/types';
import type { PaginationDecision } from '../src/pagination-engine';

interface CliOptions {
  screenshot: boolean;
  theme: 'dark' | 'light' | 'both';
  width: number;
  compareBefore: string | null;
  rhythmCompareOut: string | null;
  outDir: string;
}

function parseArgs(argv: string[]): CliOptions {
  let screenshot = false;
  let theme: 'dark' | 'light' | 'both' = 'both';
  let width = 520;
  let compareBefore: string | null = null;
  let rhythmCompareOut: string | null = null;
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
    } else if (arg === '--rhythm-compare' && argv[i + 1]) {
      rhythmCompareOut = resolve(argv[++i]);
    } else if (arg === '--out-dir' && argv[i + 1]) {
      outDir = resolve(argv[++i]);
    }
  }

  return { screenshot, theme, width, compareBefore, rhythmCompareOut, outDir };
}

const SAMPLE_MARKDOWN = `---
series: 经典重读 · 01
subtitle: 1927 年夏夜清华园里，朱自清写给成年人的独处与喘息
---
# 《荷塘月色》：成年人深夜里的 ==片刻自由==

这几天心里颇不宁静。今晚在院子里坐着乘凉，忽然想起日日走过的荷塘，在这满月的光里，总该另有一番样子吧。

沿着荷塘，是一条曲折的小煤屑路。白天里一定要做的事，一定要说的话，现在都可不理。**他要的不是逃离世界，而是把情绪暂时从白昼的责任里抽离出来。** 夜色替我们留了一道门缝，正好==替自己偷来半小时安静==。

![月色下的荷塘意象](lotus-pond.png)

> [!tip] 精读切口
> 留意全文反复出现的「淡淡的」「薄薄的」「渺茫的」，正是微暗与节制，才接得住一颗焦灼的心。

---

> 我爱热闹，也爱冷静；爱群居，也爱独处。像今晚上，一个人在这苍茫的月下，什么都可以想，什么都可以不想，便觉是个自由的人。

---

## 月下荷塘：朱自清写景的四个层次

参考[维基文库《荷塘月色》原文](https://zh.wikisource.org/wiki/荷塘月色)与[微信公众号示例](https://mp.weixin.qq.com/s/demo)，他写月色从不铺陈强光，而是保持着 ==既在场又不打扰的温柔距离==。

| 段落意象 | 核心原句 | 情绪留白 |
| :--- | :--- | :--- |
| 荷叶与白花 | 曲曲折折的荷塘上面，弥望的是田田的叶子 | 舒展与沉静 |
| 月光如流水 | 静静地泻在这一片叶子和花上 | 柔暗与缓冲 |
| 蝉声与蛙声 | 热闹是它们的，我什么也没有 | 抽离与清醒 |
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
  const safeLabel = escapeHtml(label);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="220" viewBox="0 0 640 220">
    <defs>
      <linearGradient id="pond-bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#172026"/>
        <stop offset="100%" stop-color="#1f2d2c"/>
      </linearGradient>
      <radialGradient id="moon-glow" cx="76%" cy="28%" r="42%">
        <stop offset="0%" stop-color="#efe3c8" stop-opacity="0.34"/>
        <stop offset="55%" stop-color="#d7c9a8" stop-opacity="0.09"/>
        <stop offset="100%" stop-color="#172026" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="640" height="220" rx="10" fill="url(#pond-bg)"/>
    <rect width="640" height="220" rx="10" fill="url(#moon-glow)"/>
    <circle cx="486" cy="58" r="26" fill="#f3e8cf" opacity="0.9"/>
    <circle cx="486" cy="58" r="38" fill="#f3e8cf" opacity="0.12"/>
    <ellipse cx="486" cy="148" rx="44" ry="5" fill="#f3e8cf" opacity="0.14"/>
    <ellipse cx="486" cy="162" rx="28" ry="3.5" fill="#f3e8cf" opacity="0.1"/>
    <ellipse cx="486" cy="174" rx="16" ry="2.5" fill="#f3e8cf" opacity="0.07"/>
    <g stroke="#8aa399" stroke-opacity="0.22" fill="none" stroke-width="1">
      <path d="M 48 156 Q 170 148 310 156 T 592 152"/>
      <path d="M 76 178 Q 220 172 390 180 T 566 176"/>
    </g>
    <g>
      <path d="M 150 146 A 54 19 0 1 1 258 146 A 54 19 0 1 1 150 146 Z" fill="#3a554c" opacity="0.92"/>
      <path d="M 204 146 L 236 135 L 246 144 Z" fill="#1d2b2a"/>
      <path d="M 232 162 A 64 21 0 1 1 360 162 A 64 21 0 1 1 232 162 Z" fill="#4c6b5f" opacity="0.94"/>
      <path d="M 296 162 L 260 150 L 248 160 Z" fill="#1e2c2b"/>
      <path d="M 96 168 A 40 13 0 1 1 176 168 A 40 13 0 1 1 96 168 Z" fill="#2f473f" opacity="0.88"/>
      <path d="M 358 176 A 48 15 0 1 1 454 176 A 48 15 0 1 1 358 176 Z" fill="#344f46" opacity="0.86"/>
      <g transform="translate(274 142)">
        <path d="M 0 0 C -14 -8 -16 -24 0 -30 C 16 -24 14 -8 0 0 Z" fill="#f6efe2" opacity="0.95"/>
        <path d="M 0 0 C -22 -4 -26 -18 -14 -25 C -6 -18 -4 -8 0 0 Z" fill="#e9decb" opacity="0.86"/>
        <path d="M 0 0 C 22 -4 26 -18 14 -25 C 6 -18 4 -8 0 0 Z" fill="#e9decb" opacity="0.86"/>
      </g>
      <g transform="translate(184 128) scale(0.72)">
        <path d="M 0 0 C -12 -7 -13 -22 0 -28 C 13 -22 12 -7 0 0 Z" fill="#f2e8d7" opacity="0.9"/>
      </g>
    </g>
    <text x="36" y="46" fill="#f2ece0" font-family="Georgia, 'Songti SC', serif" font-size="22" font-weight="600" letter-spacing="2">荷塘月色</text>
    <text x="36" y="70" fill="#a7b7b0" font-family="-apple-system, 'PingFang SC', sans-serif" font-size="11.5" letter-spacing="1.5">1927 · 清华园夏夜</text>
    <text x="36" y="198" fill="#889b94" font-family="-apple-system, 'PingFang SC', sans-serif" font-size="11">${safeLabel}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function makeLotusTableSvg(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="896" height="390" viewBox="0 0 896 390">
    <rect width="896" height="390" fill="#f6f7f6"/>
    <text x="34" y="54" fill="#181b1a" font-family="'PingFang SC', 'Microsoft YaHei', sans-serif" font-size="30" font-weight="800">月下荷塘的四个层次</text>
    <text x="862" y="52" text-anchor="end" fill="#6f7a76" font-family="'SF Mono', monospace" font-size="20">1927 · 清华园</text>
    <line x1="34" y1="80" x2="862" y2="80" stroke="#222726" stroke-width="2"/>
    <rect x="34" y="81" width="828" height="58" fill="#eef1f0"/>
    <text x="52" y="118" fill="#56625e" font-family="'PingFang SC', 'Microsoft YaHei', sans-serif" font-size="22" font-weight="700">意象</text>
    <text x="202" y="118" fill="#56625e" font-family="'PingFang SC', 'Microsoft YaHei', sans-serif" font-size="22" font-weight="700">核心原句</text>
    <text x="646" y="118" fill="#2a3532" font-family="'PingFang SC', 'Microsoft YaHei', sans-serif" font-size="22" font-weight="700">情绪留白</text>
    <line x1="34" y1="139" x2="862" y2="139" stroke="#d5dcda" stroke-width="1"/>
    <rect x="628" y="140" width="234" height="222" fill="#e9f1ed" opacity="0.65"/>
    <text x="52" y="190" fill="#181b1a" font-family="'PingFang SC', 'Microsoft YaHei', sans-serif" font-size="24" font-weight="700">荷叶</text>
    <text x="202" y="190" fill="#46504d" font-family="'PingFang SC', 'Microsoft YaHei', sans-serif" font-size="23">弥望的是田田的叶子</text>
    <text x="646" y="190" fill="#18221f" font-family="'PingFang SC', 'Microsoft YaHei', sans-serif" font-size="23" font-weight="700">舒展、沉静</text>
    <line x1="34" y1="214" x2="862" y2="214" stroke="#dde3e1" stroke-width="1"/>
    <text x="52" y="264" fill="#181b1a" font-family="'PingFang SC', 'Microsoft YaHei', sans-serif" font-size="24" font-weight="700">月光</text>
    <text x="202" y="264" fill="#46504d" font-family="'PingFang SC', 'Microsoft YaHei', sans-serif" font-size="23">静静地泻在这一片叶子和花上</text>
    <text x="646" y="264" fill="#18221f" font-family="'PingFang SC', 'Microsoft YaHei', sans-serif" font-size="23" font-weight="700">微暗、缓冲</text>
    <line x1="34" y1="288" x2="862" y2="288" stroke="#dde3e1" stroke-width="1"/>
    <text x="52" y="338" fill="#181b1a" font-family="'PingFang SC', 'Microsoft YaHei', sans-serif" font-size="24" font-weight="700">蛙声</text>
    <text x="202" y="338" fill="#46504d" font-family="'PingFang SC', 'Microsoft YaHei', sans-serif" font-size="23">热闹是它们的，我什么也没有</text>
    <text x="646" y="338" fill="#18221f" font-family="'PingFang SC', 'Microsoft YaHei', sans-serif" font-size="23" font-weight="700">抽离、清醒</text>
    <line x1="34" y1="362" x2="862" y2="362" stroke="#cfd8d5" stroke-width="1.5"/>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function makeMockApp(markdown: string): App {
  const app = new App();
  const file = new TFile('lotus-pond-moonlight.md', 'lotus-pond-moonlight.md', 'md');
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
      nickname: '经典精读',
      handle: '@classics',
      verifiedBadge: true,
      avatar: '',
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

function buildRhythmCompareHtml(outputHint: string): string {
  const template = getTemplate('swiss-gallery');
  const renderer = new TemplateRenderer();
  const tableSvgUri = makeLotusTableSvg();

  const blocks: SemanticBlock[] = [
    {
      type: BlockType.Paragraph,
      content:
        '沿着荷塘，是一条曲折的小煤屑路。白天里一定要做的事，一定要说的话，现在都可不理。**他要的不是逃离世界，而是把情绪暂时从白昼的责任里抽离出来。** 夜色留了道门缝，替自己偷半小时安静。',
    },
    {
      type: BlockType.Paragraph,
      content:
        '==我爱热闹，也爱冷静；爱群居，也爱独处。像今晚上，一个人在苍茫月下，什么都可以想，什么都可以不想，便觉是个自由的人。==',
    },
    {
      type: BlockType.Image,
      content: tableSvgUri,
      attributes: { src: tableSvgUri, alt: '月下荷塘的四个层次' },
    },
    {
      type: BlockType.Paragraph,
      content:
        '真正安顿人心的，从来不是喧嚣的答案，而是月下这片刻的留白。',
    },
  ];

  const page: PaginationDecision = {
    pageIndex: 1,
    blocks,
    totalHeight: 0,
    fillRatio: 0.86,
    hasContinuation: true,
    decision: 'keep',
    reasons: [],
  };

  const sectionTitle = '《荷塘月色》：成年人深夜里的片刻自由';

  const beforeContainer = document.createElement('div');
  renderer.renderExportCard(beforeContainer, blocks, page, template, {
    fontSize: 31,
    chromeFontSize: 22,
    sidePadding: 76,
    sectionTitle,
    user: {
      avatar: '',
      nickname: '经典精读',
      handle: '@classics',
      subtitle: '',
      footer: '',
      showHeader: true,
      showFooter: true,
      roundAvatar: true,
      verifiedBadge: true,
    },
    theme: {
      spacing: 22,
    },
  });

  const editorialSettings = applyReadingRhythm(
    {
      ...structuredClone(DEFAULT_SETTINGS),
      template: 'swiss-gallery',
    },
    'editorial'
  );
  const afterContainer = document.createElement('div');
  renderer.renderExportCard(afterContainer, blocks, page, template, {
    fontSize: editorialSettings.fontSize,
    chromeFontSize: editorialSettings.chromeFontSize,
    sidePadding: editorialSettings.sidePadding,
    sectionTitle,
    user: {
      avatar: '',
      nickname: '经典精读',
      handle: '@classics',
      subtitle: '',
      footer: '',
      showHeader: true,
      showFooter: false,
      roundAvatar: true,
      verifiedBadge: true,
    },
    theme: {
      spacing: editorialSettings.theme.spacing,
      lineHeight: editorialSettings.theme.lineHeight,
      letterSpacing: editorialSettings.theme.letterSpacing,
    },
  });

  const beforeCardHtml = serializeWithShadowDom(beforeContainer.firstElementChild!);
  const afterCardHtml = serializeWithShadowDom(afterContainer.firstElementChild!);

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>Smart RED · Editorial Rhythm Compare (${escapeHtml(basename(outputHint))})</title>
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: 1180px;
    height: 930px;
    background: #141416;
    color: #f3f4f6;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    overflow: hidden;
  }
  .canvas {
    width: 1180px;
    height: 930px;
    padding: 26px 34px 24px;
    display: flex;
    flex-direction: column;
  }
  .header h1 {
    margin: 0;
    font-size: 21px;
    font-weight: 800;
    letter-spacing: 0.01em;
    color: #f8fafc;
  }
  .header p {
    margin: 6px 0 0;
    font-size: 12.5px;
    color: #9ca3af;
  }
  .columns {
    display: flex;
    gap: 32px;
    margin-top: 18px;
    justify-content: space-between;
  }
  .col {
    width: 540px;
    display: flex;
    flex-direction: column;
  }
  .col-label {
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.02em;
    margin-bottom: 10px;
  }
  .col-label.before { color: #f59e0b; }
  .col-label.after { color: #10b981; }
  .card-viewport {
    width: 540px;
    height: 720px;
    border-radius: 10px;
    overflow: hidden;
    background: #ffffff;
    box-shadow: 0 18px 40px rgba(0, 0, 0, 0.36);
    position: relative;
  }
  .card-scale {
    width: 1080px;
    height: 1440px;
    transform: scale(0.5);
    transform-origin: top left;
  }
  .notes {
    margin: 12px 0 0;
    padding: 0 0 0 16px;
    font-size: 11.5px;
    line-height: 1.55;
    color: #cbd5e1;
  }
  .notes li { margin: 2px 0; }

  ${template.styles}

  /* Left card faithfully illustrates the previous compact/footer/blue-badge defaults */
  .before-slot .sr-swiss-gallery-card mark {
    background: rgba(235, 198, 192, 0.62);
    padding: 0.08em 0.14em;
    margin: 0 -0.14em;
    border-radius: 0;
  }
  .before-slot .sr-swiss-gallery-card .verified-badge circle {
    fill: #1d9bf0;
  }
  .before-slot .sr-swiss-gallery-card .image-block img {
    border: 2px solid #d4d8d6;
    border-radius: 6px;
    padding: 2px;
  }
  .after-slot .sr-swiss-gallery-card .image-block img {
    border: 0;
    border-radius: 6px;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="header">
      <h1>Smart RED · 实图排版改前 vs 改后左右对比</h1>
      <p>左图：默认紧凑参数 + 开启页脚 ｜ 右图：真实 renderExportCard 渲染（观点海报 38px/1.62/0.015em/段距34px/边距92px + 关闭页脚 + 荧光下衬高亮 + 强调色认证徽标 + 无框图片）</p>
    </div>
    <div class="columns">
      <div class="col">
        <div class="col-label before">BEFORE · 默认紧凑参数 + 开启页脚（含粉块高亮 + 蓝勾 + 框中框）</div>
        <div class="card-viewport before-slot">
          <div class="card-scale">${beforeCardHtml}</div>
        </div>
        <ul class="notes">
          <li>底部「未完 · 接下页 02」占去约 60px，紧凑字号 31px / 边距 76px</li>
          <li>多行 ==高亮== 呈实心块状、左边缘外凸，认证蓝勾 #1d9bf0 与朱红体系撞色</li>
        </ul>
      </div>
      <div class="col">
        <div class="col-label after">AFTER · 「观点海报」节奏 + 关闭页脚 + 荧光下衬高亮 + 强调色朱红徽标</div>
        <div class="card-viewport after-slot">
          <div class="card-scale">${afterCardHtml}</div>
        </div>
        <ul class="notes">
          <li>一键关闭「显示页脚」，底部彻底清爽并多回收 60px 呼吸空间</li>
          <li>「观点海报」38px / 0.015em 字距 / 92px 边距，下衬高亮零左轴外凸，表格无框</li>
        </ul>
      </div>
    </div>
  </div>
</body>
</html>`;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.rhythmCompareOut) {
    const browser = findHeadlessBrowser();
    if (!browser) {
      throw new Error('Headless Edge/Chrome not found for --rhythm-compare.');
    }
    mkdirSync(dirname(opts.rhythmCompareOut), { recursive: true });
    const tmpHtml = resolve(dirname(opts.rhythmCompareOut), '.rhythm-compare.tmp.html');
    try {
      writeFileSync(tmpHtml, buildRhythmCompareHtml(opts.rhythmCompareOut));
      captureScreenshot(browser, tmpHtml, opts.rhythmCompareOut, 1180, 930);
    } finally {
      rmSync(tmpHtml, { force: true });
    }
    console.log(`Captured rhythm comparison ${opts.rhythmCompareOut}`);
    return;
  }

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
