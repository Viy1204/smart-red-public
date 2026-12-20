// Dev-only interactive visual review & regression workbench generator.
// Renders v0.4 Phase 0 design candidates + all existing templates from gallery.ts
// into a standalone static HTML file that opens directly via file:// or HTTP.
//
// Run: bun scripts/preview-cards.ts -> writes scripts/preview-cards.html

import { Window } from "happy-dom";
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// --- Headless DOM & Obsidian prototype shim (mirrors src/__tests__/dom-setup.ts) ---
const win = new Window();
const doc = win.document;

const g = globalThis as unknown as Record<string, unknown>;
g.window = win;
g.document = doc;
g.HTMLElement = win.HTMLElement;
g.HTMLDivElement = win.HTMLDivElement;
g.HTMLStyleElement = win.HTMLStyleElement;
g.ShadowRoot = win.ShadowRoot;
g.getComputedStyle = win.getComputedStyle.bind(win);

const proto = win.HTMLElement.prototype as unknown as Record<string, unknown>;
proto.empty = function (this: HTMLElement) {
  while (this.firstChild) this.removeChild(this.firstChild);
};
proto.addClass = function (this: HTMLElement, ...cls: string[]) {
  this.classList.add(...cls);
};
proto.removeClass = function (this: HTMLElement, ...cls: string[]) {
  this.classList.remove(...cls);
};
proto.setCssStyles = function (this: HTMLElement, styles: Record<string, string>) {
  for (const [key, value] of Object.entries(styles)) {
    (this.style as unknown as Record<string, string>)[key] = value;
  }
};
proto.setCssProps = function (this: HTMLElement, props: Record<string, string>) {
  for (const [key, value] of Object.entries(props)) {
    this.style.setProperty(key, value);
  }
};

// --- Dynamic imports after DOM setup ---
const { templates } = await import("../src/templates/gallery");
const palettesMod = await import("../src/palettes");
const { THEME_PRESETS, templateTone } = palettesMod;
const { MarkdownParser } = await import("../src/markdown-parser");
const { renderBlocks, renderInlineMarkdown, coverTitleLines, escapeHtml } = await import(
  "../src/templates/utils"
);
const { computeHeaderReserve, CARD_WIDTH, CARD_HEIGHT } = await import("../src/template-renderer");
const { FRESH_DESIGN, FRESH_TEMPLATE_ID, DEFAULT_FRESH_READING, freshHeadingSizes } = await import(
  "../src/typography"
);
const { BlockType } = await import("../src/types");

import type { SemanticBlock } from "../src/types";
import type { Template, TemplateThemeOverrides, TemplateUserInfo } from "../src/templates/types";
import type { ThemePreset } from "../src/palettes";

// --- Feature-detect optional deriveSemanticTokens from src/palettes.ts (Wave 1 forward-compat) ---
type DeriveTokensFn = (
  theme: Partial<TemplateThemeOverrides>,
  fallbackBg?: string
) => Record<string, string>;

const exportedDeriveFn = (palettesMod as unknown as Record<string, unknown>).deriveSemanticTokens;
const hasNativeDeriveSemanticTokens = typeof exportedDeriveFn === "function";

// --- Color & WCAG utilities (shared logic also emitted to browser script) ---
function parseHex(hex: string | undefined): [number, number, number] | null {
  const clean = (hex || "").trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

function relativeLuminance(rgb: [number, number, number]): number {
  const lin = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function mixHex(baseHex: string, targetHex: string, weightTarget: number): string {
  const a = parseHex(baseHex) ?? [250, 251, 253];
  const b = parseHex(targetHex) ?? [20, 23, 29];
  const w = Math.max(0, Math.min(1, weightTarget));
  const r = Math.round(a[0] * (1 - w) + b[0] * w);
  const gVal = Math.round(a[1] * (1 - w) + b[1] * w);
  const bl = Math.round(a[2] * (1 - w) + b[2] * w);
  return "#" + [r, gVal, bl].map((v) => v.toString(16).padStart(2, "0")).join("");
}

function normalizeTokenKeys(raw: Record<string, unknown>): Record<string, string> {
  const map: Record<string, string> = {
    paper: "--paper",
    coverPaper: "--cover-paper",
    body: "--body",
    heading: "--heading",
    quote: "--quote",
    quoteBg: "--quote-bg",
    rule: "--rule",
    hairline: "--hairline",
    muted: "--muted",
    chrome: "--chrome",
    accent: "--accent",
    accentSoft: "--accent-soft",
    strongColor: "--strong-color",
    highlightColor: "--highlight-color",
    tableHead: "--table-head",
    inlineCodeBg: "--inline-code-bg",
    codeBg: "--code-bg",
    code: "--code",
    imageBg: "--image-bg",
    h1Color: "--h1-color",
    h2Color: "--h2-color",
    h3Color: "--h3-color",
  };
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v !== "string" || !v.trim()) continue;
    if (k.startsWith("--")) {
      out[k] = v.trim();
    } else if (map[k]) {
      out[map[k]] = v.trim();
    }
  }
  return out;
}

function deriveSemanticTokensInline(
  theme: Partial<TemplateThemeOverrides>,
  fallbackBg = "#FAFBFD"
): Record<string, string> {
  const paper = theme.backgroundColor || fallbackBg;
  const paperRgb = parseHex(paper) ?? [250, 251, 253];
  const isDark = relativeLuminance(paperRgb) < 0.22;
  const body = theme.textColor || (isDark ? "#F0ECE4" : "#181C24");
  const accent = theme.accentColor || (isDark ? "#DDA15E" : "#C83E2B");
  const strong = theme.boldColor || (isDark ? mixHex(body, accent, 0.35) : mixHex(body, accent, 0.28));
  const highlight = theme.highlightColor || mixHex(paper, accent, isDark ? 0.24 : 0.16);
  const heading = theme.h1Color || body;

  return {
    "--paper": paper,
    "--cover-paper": isDark ? mixHex(paper, accent, 0.1) : mixHex(paper, accent, 0.08),
    "--body": body,
    "--heading": heading,
    "--quote": mixHex(body, accent, 0.18),
    "--quote-bg": isDark ? mixHex(paper, body, 0.065) : mixHex(paper, accent, 0.055),
    "--rule": isDark ? mixHex(paper, body, 0.22) : mixHex(paper, body, 0.18),
    "--hairline": isDark ? mixHex(paper, body, 0.14) : mixHex(paper, body, 0.12),
    "--muted": mixHex(body, paper, isDark ? 0.32 : 0.36),
    "--chrome": mixHex(body, paper, isDark ? 0.28 : 0.34),
    "--accent": accent,
    "--accent-soft": mixHex(paper, accent, isDark ? 0.26 : 0.18),
    "--strong-color": strong,
    "--highlight-color": highlight,
    "--table-head": isDark ? mixHex(paper, accent, 0.14) : mixHex(paper, accent, 0.09),
    "--inline-code-bg": isDark ? mixHex(paper, body, 0.09) : mixHex(paper, accent, 0.08),
    "--code-bg": isDark ? mixHex(paper, "#000000", 0.35) : mixHex(body, paper, 0.06),
    "--code": isDark ? body : paper,
    "--image-bg": isDark ? mixHex(paper, body, 0.08) : mixHex(paper, body, 0.06),
    "--h1-color": theme.h1Color || heading,
    "--h2-color": theme.h2Color || heading,
    "--h3-color": theme.h3Color || heading,
  };
}

function resolveSemanticTokens(
  theme: Partial<TemplateThemeOverrides>,
  fallbackBg = "#FAFBFD"
): Record<string, string> {
  const inline = deriveSemanticTokensInline(theme, fallbackBg);
  if (!hasNativeDeriveSemanticTokens) return inline;
  try {
    const raw = (exportedDeriveFn as DeriveTokensFn)(theme, fallbackBg);
    if (raw && typeof raw === "object") {
      return { ...inline, ...normalizeTokenKeys(raw as Record<string, unknown>) };
    }
  } catch {
    // Graceful fallback if Wave 1 signature differs.
  }
  return inline;
}

function resolveV03LegacyTokens(
  theme: Partial<TemplateThemeOverrides>,
  fallbackBg = "#FAFBFD"
): Record<string, string> {
  if (!theme.textColor || !theme.backgroundColor) return {};
  const background = theme.backgroundColor || fallbackBg;
  const foreground = theme.textColor || "#23262b";
  const accent = theme.accentColor || foreground;
  const soft = theme.highlightColor || accent;
  return {
    "--paper": background,
    "--cover-paper": theme.highlightColor || background,
    "--body": foreground,
    "--heading": foreground,
    "--quote": foreground,
    "--accent": accent,
    "--accent-soft": soft,
    "--chrome": accent,
    "--muted": accent,
    "--quote-bg": soft,
    "--inline-code-bg": soft,
    "--table-head": soft,
    "--image-bg": soft,
    "--rule": soft,
    "--hairline": soft,
    "--code-bg": foreground,
    "--code": background,
    "--strong-color": theme.boldColor || foreground,
    "--highlight-color": soft,
    "--h1-color": theme.h1Color || foreground,
    "--h2-color": theme.h2Color || foreground,
    "--h3-color": theme.h3Color || foreground,
  };
}

function extractCssVar(css: string, varName: string, fallback: string): string {
  const escaped = varName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`${escaped}\\s*:\\s*(#[0-9a-fA-F]{3,6})\\b`);
  const m = css.match(re);
  return m ? m[1] : fallback;
}

// --- Rich Chinese Xiaohongshu essay sample ---
const COVER_TITLE = "负责企业 AI 选型采购的人，必须看懂这 9 件事";
const COVER_SUBTITLE = "避开参数崇拜，从灰度和止损边界重写验收表";

const SAMPLE_MARKDOWN = `# 别拿模型参数当验收标准

多数团队落地 AI 工具时，第一步就踩了坑：把**模型参数量**当成验收标准，却忽略了==真实业务里的吞吐稳定性==。真正决定上线成败的，往往是==**权限隔离与评测基线**==，而不是演示页里那一句 \`latency < 200ms\`。

## 先看交付边界，再看功能清单

- 业务流是否支持**可回滚的灰度开关**，而不是一把梭全量替换
- 知识库更新有没有 \`增量索引\` 机制，避免全量重建拖垮白天流量

> 选型不是买最炫的演示，而是买出故障时最容易止损的那套架构。

### 落地验收的三步核对

1. 用 30 条真实工单做盲测，记录**首次命中率**与人工复核耗时
2. 压测高峰并发，确认==超时降级文案==不会暴露内部报错栈

| 评估维度 | 常见误区 | 建议基准 |
| :--- | :--- | :--- |
| 成本核算 | 只看单次 \`token\` 单价 | 按**有效完结单**折算 |
| 稳定表现 | 拿 demo 顺手样本验收 | 覆盖 \`20%\` 长尾脏数据 |

> [!tip] 实操建议
> 合同里明确**数据不回流训练**与 \`P95\` 响应上限，把口头承诺写成可审计条款。

> [!warning] 避坑提示
> 警惕只演单轮问答的供应商，真正消耗算力和人力的往往是==多轮上下文漂移==。

> [!note] 复盘备忘
> 先跑通 1 个高频闭环场景，把**人工接管率**压到 \`15%\` 以下再横向扩部门。
`;

interface SimulatedCallout {
  type: "tip" | "warning" | "note";
  label: string;
  title: string;
  bodyHtml: string;
}

function extractSimulatedCallouts(markdown: string): SimulatedCallout[] {
  const results: SimulatedCallout[] = [];
  const labelMap: Record<SimulatedCallout["type"], string> = {
    tip: "Tip 建议",
    warning: "Warning 警示",
    note: "Note 备忘",
  };
  const regex = /^> \[!(tip|warning|note)\][ \t]*([^\n]*)\n((?:>.*\n?)*)/gim;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    const type = match[1].toLowerCase() as SimulatedCallout["type"];
    const title = match[2].trim() || labelMap[type];
    const bodyRaw = match[3]
      .split("\n")
      .map((line) => line.replace(/^>\s?/, "").trim())
      .filter(Boolean)
      .join("\n");
    results.push({
      type,
      label: labelMap[type],
      title,
      bodyHtml: renderInlineMarkdown(bodyRaw).replace(/\n/g, "<br />"),
    });
  }
  return results;
}

// Parse sample essay with real MarkdownParser
const parser = new MarkdownParser();
const parsedBlocks: SemanticBlock[] = parser.parse(SAMPLE_MARKDOWN);
const callouts: SimulatedCallout[] = extractSimulatedCallouts(SAMPLE_MARKDOWN);

// Split blocks for Tab 2 pagination view so tall 40px templates never clip
const h3Index = parsedBlocks.findIndex(
  (b) => b.type === BlockType.Heading && (b.metadata?.level as number) === 3
);
const page1Blocks = h3Index > 0 ? parsedBlocks.slice(0, h3Index) : parsedBlocks;
const page2Blocks =
  h3Index > 0
    ? [
        ...parsedBlocks.slice(h3Index),
        {
          type: BlockType.Paragraph,
          content:
            "把上面两栏填完，**真正能进复试的供应商**通常只剩两家。==**先定止损底线，再谈扩容节奏**==，比追新模型更有用。",
        },
      ]
    : parsedBlocks;

const SAMPLE_USER: Partial<TemplateUserInfo> = {
  nickname: "Viy",
  handle: "viy_notes",
  subtitle: "组织与 AI 落地观察",
  verifiedBadge: true,
  footer: "Smart RED",
  showHeader: true,
  showFooter: true,
  roundAvatar: true,
};

// --- Tab 1: v0.4 Phase 0 Flagship Design Candidates ---
interface CandidatePalettePreset {
  id: string;
  label: string;
  tone: "template" | "light" | "dark";
  swatch: string;
  accentSwatch: string;
  theme?: Partial<TemplateThemeOverrides>;
  posterCoverBg?: string;
}

const V04_PALETTES: CandidatePalettePreset[] = [
  {
    id: "native",
    label: "模板原色",
    tone: "template",
    swatch: "#FAFBFD",
    accentSwatch: "#C83E2B",
  },
  {
    id: "gallery-vermilion",
    label: "画廊朱砂",
    tone: "light",
    swatch: "#FAFBFD",
    accentSwatch: "#C83E2B",
    posterCoverBg: "#8F2217",
    theme: {
      backgroundColor: "#FAFBFD",
      textColor: "#14171D",
      accentColor: "#C83E2B",
      boldColor: "#9A281A",
      highlightColor: "#F9E2DE",
      h1Color: "#101217",
      h2Color: "#101217",
      h3Color: "#101217",
    },
  },
  {
    id: "cobalt-stone",
    label: "群青建筑",
    tone: "light",
    swatch: "#F5F7FA",
    accentSwatch: "#1D4ED8",
    posterCoverBg: "#15327A",
    theme: {
      backgroundColor: "#F5F7FA",
      textColor: "#131B2E",
      accentColor: "#1D4ED8",
      boldColor: "#173CA3",
      highlightColor: "#DEE8FA",
      h1Color: "#0F1626",
      h2Color: "#0F1626",
      h3Color: "#0F1626",
    },
  },
  {
    id: "forest-paper",
    label: "松烟墨绿",
    tone: "light",
    swatch: "#F4F7F5",
    accentSwatch: "#1B5E48",
    posterCoverBg: "#143A2E",
    theme: {
      backgroundColor: "#F4F7F5",
      textColor: "#16241E",
      accentColor: "#1B5E48",
      boldColor: "#144937",
      highlightColor: "#D9EAE2",
      h1Color: "#101D17",
      h2Color: "#101D17",
      h3Color: "#101D17",
    },
  },
  {
    id: "sienna-editorial",
    label: "暖纸赭石",
    tone: "light",
    swatch: "#F9F5EE",
    accentSwatch: "#A64B2A",
    posterCoverBg: "#5B2A18",
    theme: {
      backgroundColor: "#F9F5EE",
      textColor: "#241E1A",
      accentColor: "#A64B2A",
      boldColor: "#85381D",
      highlightColor: "#F1E0CE",
      h1Color: "#1D1713",
      h2Color: "#1D1713",
      h3Color: "#1D1713",
    },
  },
  {
    id: "roast-espresso",
    label: "深焙咖啡",
    tone: "dark",
    swatch: "#161210",
    accentSwatch: "#DDA15E",
    posterCoverBg: "#261B15",
    theme: {
      backgroundColor: "#161210",
      textColor: "#EAE1D6",
      accentColor: "#DDA15E",
      boldColor: "#F2C58A",
      highlightColor: "#3A2C1E",
      h1Color: "#F5EFE6",
      h2Color: "#F5EFE6",
      h3Color: "#F5EFE6",
    },
  },
  {
    id: "prussian-night",
    label: "普鲁士夜",
    tone: "dark",
    swatch: "#0F1722",
    accentSwatch: "#5BC0BE",
    posterCoverBg: "#12243A",
    theme: {
      backgroundColor: "#0F1722",
      textColor: "#E6EEF5",
      accentColor: "#5BC0BE",
      boldColor: "#89DAD8",
      highlightColor: "#1A3342",
      h1Color: "#F2F7FB",
      h2Color: "#F2F7FB",
      h3Color: "#F2F7FB",
    },
  },
  {
    id: "charcoal-jade",
    label: "松炭墨石",
    tone: "dark",
    swatch: "#141715",
    accentSwatch: "#5CB88A",
    posterCoverBg: "#162B22",
    theme: {
      backgroundColor: "#141715",
      textColor: "#ECECE6",
      accentColor: "#5CB88A",
      boldColor: "#8AD4AE",
      highlightColor: "#1E352A",
      h1Color: "#F5F5F0",
      h2Color: "#F5F5F0",
      h3Color: "#F5F5F0",
    },
  },
];

interface FlagshipCandidate {
  id: "swiss-gallery" | "chromatic-poster" | "ink-editorial";
  name: string;
  enName: string;
  summary: string;
  defaultTokens: Record<string, string>;
  styles: string;
}

const CANDIDATE_COMMON_CSS = `
:host { display: block; background: transparent; }
* { box-sizing: border-box; }
.v4-card {
  width: ${CARD_WIDTH}px;
  height: ${CARD_HEIGHT}px;
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background: var(--paper);
  color: var(--body);
  font-family: var(--body-font);
  font-size: var(--body-size, 30px);
  line-height: 1.62;
  font-variant-numeric: tabular-nums;
}
.v4-card strong { font-weight: 800; color: var(--strong-color, var(--heading)); }
.v4-card mark {
  background: var(--highlight-color);
  color: inherit;
  padding: 0.04em 0.14em;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}
.v4-card code {
  font-family: "SF Mono", Menlo, Consolas, monospace;
  font-size: 0.84em;
  padding: 0.08em 0.34em;
  background: var(--inline-code-bg);
  color: var(--accent);
  border: 1px solid var(--hairline);
}
.v4-chrome-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 24px;
  padding-bottom: 18px;
  margin-bottom: 24px;
  border-bottom: 1px solid var(--rule);
  font-size: 22px;
  line-height: 1.2;
  color: var(--chrome);
  flex: none;
}
.v4-author-line {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.v4-author-name {
  font-weight: 700;
  color: var(--heading);
}
.v4-author-sub {
  color: var(--muted);
}
.v4-section-title {
  max-width: 520px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: right;
  color: var(--muted);
}
.v4-flow {
  flex: 1 1 0;
  min-height: 0;
  overflow: hidden;
}
.v4-flow > *:first-child { margin-top: 0; }
.v4-flow h1 {
  font-family: var(--display);
  font-size: var(--h1-size, 48px);
  font-weight: 800;
  line-height: 1.16;
  letter-spacing: -0.025em;
  color: var(--h1-color, var(--heading));
  margin: 0 0 18px;
}
.v4-flow h2 {
  font-family: var(--display);
  font-size: var(--h2-size, 38px);
  font-weight: 700;
  line-height: 1.22;
  letter-spacing: -0.015em;
  color: var(--h2-color, var(--heading));
  margin: 26px 0 14px;
}
.v4-flow h3 {
  font-family: var(--display);
  font-size: var(--h3-size, 30px);
  font-weight: 700;
  line-height: 1.28;
  color: var(--accent);
  margin: 22px 0 10px;
}
.v4-flow p {
  margin: 0 0 18px;
  color: var(--body);
}
.v4-flow ul, .v4-flow ol {
  margin: 0 0 18px;
  padding: 0;
  list-style: none;
}
.v4-flow li {
  position: relative;
  margin: 0 0 10px;
  padding-left: 34px;
  color: var(--body);
}
.v4-flow ul li::before {
  content: "";
  position: absolute;
  left: 6px;
  top: 0.72em;
  width: 10px;
  height: 2px;
  background: var(--accent);
}
.v4-flow ol { counter-reset: v4-ol; }
.v4-flow ol li { counter-increment: v4-ol; }
.v4-flow ol li::before {
  content: counter(v4-ol, decimal-leading-zero);
  position: absolute;
  left: 0;
  top: 0.14em;
  font-size: 0.72em;
  font-weight: 700;
  color: var(--accent);
}
.v4-flow blockquote {
  margin: 18px 0 20px;
  padding: 16px 22px;
  background: var(--quote-bg);
  border-left: 4px solid var(--accent);
  color: var(--quote);
  font-family: var(--quote-font, var(--body-font));
  font-size: var(--body-size, 30px);
  line-height: 1.56;
}
.v4-flow table {
  width: 100%;
  border-collapse: collapse;
  margin: 14px 0 20px;
  font-size: 24px;
  line-height: 1.44;
}
.v4-flow th, .v4-flow td {
  padding: 11px 14px;
  text-align: left;
  border-bottom: 1px solid var(--hairline);
}
.v4-flow th {
  background: var(--table-head);
  color: var(--heading);
  font-weight: 700;
  border-bottom: 1px solid var(--rule);
}
.v4-callout {
  margin: 16px 0 0;
  padding: 16px 22px;
  border-left: 4px solid var(--callout-accent);
  background: var(--callout-bg);
}
.v4-callout-head {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 24px;
  font-weight: 700;
  line-height: 1.3;
  color: var(--callout-accent);
  margin-bottom: 6px;
}
.v4-callout-icon {
  width: 20px;
  height: 20px;
  flex: none;
}
.v4-callout-body {
  margin: 0;
  font-size: 26px;
  line-height: 1.54;
  color: var(--body);
}
.v4-chrome-bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 16px;
  margin-top: 18px;
  border-top: 1px solid var(--rule);
  font-size: 22px;
  color: var(--chrome);
  flex: none;
}
.v4-cont { color: var(--accent); font-weight: 600; }

/* --- Cover layout modes: classic / poster / split --- */
.v4-cover {
  background: var(--cover-paper);
  color: var(--cover-ink);
  padding: 84px 80px 96px;
}
.v4-cover-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-bottom: 20px;
  border-bottom: 1px solid var(--cover-rule);
  font-size: 24px;
  color: var(--cover-muted);
  flex: none;
}
.v4-cover-body {
  flex: 1 1 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: 0;
}
.v4-cover-title {
  margin: 0;
  font-family: var(--display);
  font-weight: 800;
  color: var(--cover-ink);
  letter-spacing: -0.03em;
  line-height: 1.14;
  font-size: 98px;
  text-wrap: balance;
}
.v4-cover-rule {
  width: 112px;
  height: 5px;
  background: var(--cover-accent);
  margin: 40px 0 28px;
}
.v4-cover-sub {
  margin: 0;
  font-size: 32px;
  line-height: 1.5;
  color: var(--cover-muted);
  max-width: 820px;
}
.v4-cover-foot {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  padding-top: 24px;
  border-top: 1px solid var(--cover-rule);
  font-size: 26px;
  color: var(--cover-muted);
  flex: none;
}
.v4-cover-author {
  font-weight: 700;
  color: var(--cover-ink);
  font-size: 30px;
}

/* Mode: classic (经典居中) */
.v4-cover[data-layout="classic"] .v4-cover-body {
  align-items: center;
  text-align: center;
}
.v4-cover[data-layout="classic"] .v4-cover-title {
  font-size: 92px;
  line-height: 1.2;
}
.v4-cover[data-layout="classic"] .v4-cover-rule {
  margin-left: auto;
  margin-right: auto;
}

/* Mode: poster (满幅海报大字) */
.v4-cover[data-layout="poster"] {
  padding: 76px 72px 88px;
}
.v4-cover[data-layout="poster"] .v4-cover-top {
  border-bottom-width: 2px;
}
.v4-cover[data-layout="poster"] .v4-cover-body {
  justify-content: flex-start;
  padding-top: 76px;
  align-items: flex-start;
  text-align: left;
}
.v4-cover[data-layout="poster"] .v4-cover-title {
  font-size: 116px;
  line-height: 1.06;
  letter-spacing: -0.04em;
  font-weight: 900;
}
.v4-cover[data-layout="poster"] .v4-cover-rule {
  width: 100%;
  height: 3px;
  margin: 48px 0 28px;
}
.v4-cover[data-layout="poster"] .v4-cover-sub {
  font-size: 34px;
}

/* Mode: split (上下色块分割) */
.v4-cover[data-layout="split"] {
  padding: 0;
}
.v4-cover[data-layout="split"] .v4-cover-top {
  padding: 64px 80px 22px;
  border-bottom: 1px solid var(--cover-rule);
}
.v4-cover[data-layout="split"] .v4-cover-body {
  padding: 56px 80px 64px;
  justify-content: flex-end;
  align-items: flex-start;
  text-align: left;
}
.v4-cover[data-layout="split"] .v4-cover-title {
  font-size: 98px;
  line-height: 1.12;
}
.v4-cover[data-layout="split"] .v4-cover-rule {
  display: none;
}
.v4-cover[data-layout="split"] .v4-cover-sub {
  display: none;
}
.v4-cover-split-band {
  display: none;
}
.v4-cover[data-layout="split"] .v4-cover-foot {
  display: none;
}
.v4-cover[data-layout="split"] .v4-cover-split-band {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  flex: 0 0 460px;
  padding: 52px 80px 88px;
  background: var(--split-bg);
  color: var(--split-ink);
  border-top: 2px solid var(--split-seam);
}
.v4-split-sub {
  margin: 0;
  font-size: 34px;
  line-height: 1.5;
  color: var(--split-ink);
  max-width: 820px;
}
.v4-split-meta {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  padding-top: 24px;
  border-top: 1px solid var(--split-rule);
  font-size: 26px;
  color: var(--split-muted);
}
.v4-split-author {
  font-weight: 700;
  font-size: 30px;
  color: var(--split-ink);
}
`;

const FLAGSHIP_CANDIDATES: FlagshipCandidate[] = [
  {
    id: "swiss-gallery",
    name: "瑞士画廊",
    enName: "Swiss Gallery",
    summary: "冷白画廊纸面、1px 建筑标线与三档正文字阶，单点朱砂强调，零装饰噪音。",
    defaultTokens: {
      "--paper": "#FAFBFD",
      "--cover-paper": "#F3F5F8",
      "--cover-ink": "#111318",
      "--cover-muted": "#525B68",
      "--cover-accent": "#C83E2B",
      "--cover-rule": "#D4DAE3",
      "--split-bg": "#14171D",
      "--split-ink": "#FAFBFD",
      "--split-muted": "#B5BDC9",
      "--split-rule": "#2F3642",
      "--split-seam": "#C83E2B",
      "--heading": "#111318",
      "--body": "#1C212A",
      "--muted": "#525B68",
      "--chrome": "#525B68",
      "--accent": "#C83E2B",
      "--accent-soft": "#F3CFC9",
      "--strong-color": "#111318",
      "--highlight-color": "#FBE5E1",
      "--rule": "#D4DAE3",
      "--hairline": "#E3E7EE",
      "--quote": "#1C212A",
      "--quote-bg": "#F2F4F8",
      "--inline-code-bg": "#F1F3F7",
      "--table-head": "#EEF1F6",
      "--code-bg": "#14171D",
      "--code": "#FAFBFD",
      "--h1-color": "#111318",
      "--h2-color": "#111318",
      "--h3-color": "#C83E2B",
    },
    styles: `
${CANDIDATE_COMMON_CSS}
.v4-card.is-swiss-gallery {
  --display: "Inter", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
  --body-font: "Inter", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
  --quote-font: var(--body-font);
  --h1-size: 46px;
  --h2-size: 38px;
  --h3-size: 30px;
  --body-size: 30px;
  padding: 68px 76px 56px;
}
.v4-card.is-swiss-gallery.v4-cover {
  padding: 84px 80px 96px;
}
.v4-card.is-swiss-gallery.v4-cover[data-layout="split"] {
  padding: 0;
}
.v4-card.is-swiss-gallery .v4-flow h1 {
  padding-bottom: 16px;
  border-bottom: 1px solid var(--rule);
}
`,
  },
  {
    id: "chromatic-poster",
    name: "海报色块",
    enName: "Chromatic Poster",
    summary: "满幅深森色块海报封面搭配高可读冷白内页，形成强入口与平静阅读的节奏反差。",
    defaultTokens: {
      "--paper": "#FAFBF9",
      "--cover-paper": "#143A2E",
      "--cover-ink": "#F7F5EE",
      "--cover-muted": "#BDD3C9",
      "--cover-accent": "#E8B86D",
      "--cover-rule": "#2D5B4B",
      "--split-bg": "#FAFBF9",
      "--split-ink": "#101D17",
      "--split-muted": "#4B5D54",
      "--split-rule": "#D5DFD9",
      "--split-seam": "#143A2E",
      "--heading": "#101D17",
      "--body": "#1C2923",
      "--muted": "#4D5F56",
      "--chrome": "#4D5F56",
      "--accent": "#14533E",
      "--accent-soft": "#C9E0D5",
      "--strong-color": "#103F2F",
      "--highlight-color": "#DCECE4",
      "--rule": "#CDD9D2",
      "--hairline": "#E0E8E3",
      "--quote": "#163026",
      "--quote-bg": "#EFF5F2",
      "--inline-code-bg": "#EDF3F0",
      "--table-head": "#E6F0EB",
      "--code-bg": "#101D17",
      "--code": "#FAFBF9",
      "--h1-color": "#101D17",
      "--h2-color": "#101D17",
      "--h3-color": "#14533E",
    },
    styles: `
${CANDIDATE_COMMON_CSS}
.v4-card.is-chromatic-poster {
  --display: "Inter", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
  --body-font: "Inter", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
  --quote-font: var(--body-font);
  --h1-size: 48px;
  --h2-size: 38px;
  --h3-size: 30px;
  --body-size: 30px;
  padding: 68px 76px 56px;
}
.v4-card.is-chromatic-poster:not(.v4-cover)::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 12px;
  background: var(--cover-paper);
}
.v4-card.is-chromatic-poster.v4-cover {
  padding: 84px 80px 96px;
}
.v4-card.is-chromatic-poster.v4-cover[data-layout="split"] {
  padding: 0;
}
.v4-card.is-chromatic-poster .v4-flow h2 {
  border-left: 5px solid var(--accent);
  padding-left: 18px;
}
`,
  },
  {
    id: "ink-editorial",
    name: "深墨刊物",
    enName: "Ink Editorial",
    summary: "深焙咖啡暗纸配暖象牙高对比正文与克制琥珀点缀，远离灰蓝霓虹紫暗黑套路。",
    defaultTokens: {
      "--paper": "#161210",
      "--cover-paper": "#100D0B",
      "--cover-ink": "#F4EDE3",
      "--cover-muted": "#B0A496",
      "--cover-accent": "#DDA15E",
      "--cover-rule": "#302822",
      "--split-bg": "#221B16",
      "--split-ink": "#F4EDE3",
      "--split-muted": "#B0A496",
      "--split-rule": "#3B3129",
      "--split-seam": "#DDA15E",
      "--heading": "#F4EDE3",
      "--body": "#E6DDD1",
      "--muted": "#A99D90",
      "--chrome": "#A99D90",
      "--accent": "#DDA15E",
      "--accent-soft": "#4A3723",
      "--strong-color": "#F5C68C",
      "--highlight-color": "#3B2D1E",
      "--rule": "#352C26",
      "--hairline": "#2A221D",
      "--quote": "#F0E6D8",
      "--quote-bg": "#201A16",
      "--inline-code-bg": "#241D18",
      "--table-head": "#251E19",
      "--code-bg": "#0B0908",
      "--code": "#F4EDE3",
      "--h1-color": "#F4EDE3",
      "--h2-color": "#F4EDE3",
      "--h3-color": "#DDA15E",
    },
    styles: `
${CANDIDATE_COMMON_CSS}
.v4-card.is-ink-editorial {
  --display: "Source Han Serif SC", "Noto Serif CJK SC", "Songti SC", Georgia, serif;
  --body-font: "Inter", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
  --quote-font: var(--display);
  --h1-size: 48px;
  --h2-size: 38px;
  --h3-size: 30px;
  --body-size: 30px;
  padding: 68px 76px 56px;
}
.v4-card.is-ink-editorial.v4-cover {
  padding: 84px 80px 96px;
}
.v4-card.is-ink-editorial.v4-cover[data-layout="split"] {
  padding: 0;
}
.v4-card.is-ink-editorial.v4-cover::after {
  content: "";
  position: absolute;
  inset: 28px;
  border: 1px solid var(--cover-rule);
  pointer-events: none;
}
.v4-card.is-ink-editorial.v4-cover[data-layout="split"]::after {
  display: none;
}
.v4-card.is-ink-editorial .v4-cover-title {
  font-weight: 700;
  letter-spacing: -0.01em;
}
.v4-card.is-ink-editorial .v4-flow h1,
.v4-card.is-ink-editorial .v4-flow h2 {
  font-weight: 700;
  letter-spacing: 0;
}
`,
  },
];

// --- Render Tab 1 candidate HTML snippets ---
const candidateArticleHtml = renderBlocks(parsedBlocks);
const candidateCoverTitleHtml = coverTitleLines(COVER_TITLE, 920)
  .map((line) => escapeHtml(line))
  .join("<br />");

// --- Render Tab 2 real cards from all 25 existing templates in gallery.ts ---
interface RegressionTemplatePayload {
  id: string;
  displayName: string;
  description: string;
  tone: "light" | "dark";
  baseFontSize: number;
  backgroundColor: string;
  defaultBodyColor: string;
  defaultAccentColor: string;
  className: string;
  styles: string;
  coverHtml: string;
  contentP1Html: string;
  contentP2Html: string;
  contentAllHtml: string;
}

function renderRealCard(
  template: Template,
  mode: "cover" | "content",
  blocks: SemanticBlock[],
  pageIndex: number,
  hasContinuation: boolean
): string {
  const el = doc.createElement("div") as unknown as HTMLElement;
  el.className = template.cardClassName;
  const isFresh = template.name === FRESH_TEMPLATE_ID;
  const fontSize = isFresh ? DEFAULT_FRESH_READING.fontSize : template.baseFontSize;
  const chromeFontSize = isFresh ? DEFAULT_FRESH_READING.chromeFontSize : 22;

  el.style.width = `${CARD_WIDTH}px`;
  el.style.height = `${CARD_HEIGHT}px`;
  el.style.boxSizing = "border-box";
  el.style.overflow = "hidden";
  el.style.position = "relative";

  if (isFresh) {
    const sizes = freshHeadingSizes(fontSize);
    el.style.setProperty("--h1", `${sizes[0]}px`);
    el.style.setProperty("--h2", `${sizes[1]}px`);
    el.style.setProperty("--h3", `${sizes[2]}px`);
    el.style.setProperty("--h4", `${sizes[3]}px`);
    el.style.setProperty("--chrome-size", `${chromeFontSize}px`);
    el.style.fontSize = `${fontSize}px`;
  }

  if (mode === "cover") {
    el.style.setProperty("--header-reserve", "24px");
    el.style.setProperty("--footer-reserve", "110px");
    if (isFresh) {
      el.classList.add("is-cover");
      el.style.backgroundColor = FRESH_DESIGN.coverPaper;
      el.style.setProperty("--paper", FRESH_DESIGN.coverPaper);
      el.style.setProperty("--cover-paper", FRESH_DESIGN.coverPaper);
    }
    template.layoutCover(el, {
      title: COVER_TITLE,
      showAuthor: true,
      user: SAMPLE_USER,
    });
  } else {
    const headerReserve = computeHeaderReserve(
      SAMPLE_USER,
      chromeFontSize,
      template.headerReserveMinPx ?? 0
    );
    el.style.setProperty("--header-reserve", `${headerReserve}px`);
    el.style.setProperty("--footer-reserve", "42px");
    template.layout(
      el,
      blocks,
      { pageIndex, blocks, hasContinuation },
      { user: SAMPLE_USER, sectionTitle: COVER_TITLE }
    );
  }
  return el.outerHTML;
}

function longestCommonPrefix(strings: string[]): string {
  if (strings.length === 0) return "";
  let prefix = strings[0];
  for (let i = 1; i < strings.length; i += 1) {
    let j = 0;
    const max = Math.min(prefix.length, strings[i].length);
    while (j < max && prefix.charCodeAt(j) === strings[i].charCodeAt(j)) {
      j += 1;
    }
    prefix = prefix.slice(0, j);
    if (!prefix) break;
  }
  return prefix;
}

const sharedTemplateCss = longestCommonPrefix(templates.map((t) => t.styles));

const regressionTemplates: RegressionTemplatePayload[] = templates.map((template) => {
  const tone = templateTone(template.backgroundColor);
  const defaultBodyColor = extractCssVar(
    template.styles,
    "--body",
    tone === "dark" ? "#F0ECE4" : "#23262B"
  );
  const defaultAccentColor = extractCssVar(
    template.styles,
    "--accent",
    tone === "dark" ? "#88C0D0" : "#315C67"
  );
  return {
    id: template.name,
    displayName: template.displayName,
    description: template.description || "",
    tone,
    baseFontSize: template.baseFontSize,
    backgroundColor: template.backgroundColor,
    defaultBodyColor,
    defaultAccentColor,
    className: template.cardClassName,
    styles: template.styles.slice(sharedTemplateCss.length),
    coverHtml: renderRealCard(template, "cover", [], 0, false),
    contentP1Html: renderRealCard(template, "content", page1Blocks, 0, true),
    contentP2Html: renderRealCard(template, "content", page2Blocks, 1, false),
    contentAllHtml: renderRealCard(template, "content", parsedBlocks, 0, false),
  };
});

// Pre-compute both v0.4 derived tokens and v0.3 legacy tokens for every THEME_PRESET
interface RegressionPalettePayload {
  id: string;
  label: string;
  tone: "template" | "light" | "dark";
  theme: Partial<TemplateThemeOverrides>;
  v04Tokens: Record<string, string>;
  v03Tokens: Record<string, string>;
}

const regressionPalettes: RegressionPalettePayload[] = THEME_PRESETS.map((preset: ThemePreset) => ({
  id: preset.id,
  label: preset.label,
  tone: preset.id === "template" ? "template" : preset.tone || "light",
  theme: preset.theme,
  v04Tokens:
    preset.id === "template" ? {} : resolveSemanticTokens(preset.theme, preset.theme.backgroundColor),
  v03Tokens:
    preset.id === "template" ? {} : resolveV03LegacyTokens(preset.theme, preset.theme.backgroundColor),
}));

// Pre-compute v0.4 candidate palettes with resolved semantic tokens
const v04PalettesPayload = V04_PALETTES.map((p) => ({
  ...p,
  tokens: p.theme ? resolveSemanticTokens(p.theme, p.theme.backgroundColor) : null,
}));

// --- Serialize payload safely for inline JSON ---
function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

const workbenchPayload = {
  meta: {
    templateCount: regressionTemplates.length,
    paletteCount: regressionPalettes.length,
    hasNativeDeriveSemanticTokens,
    sharedTemplateCss,
    cardWidth: CARD_WIDTH,
    cardHeight: CARD_HEIGHT,
    coverTitle: COVER_TITLE,
    coverSubtitle: COVER_SUBTITLE,
    coverTitleHtml: candidateCoverTitleHtml,
    articleHtml: candidateArticleHtml,
    authorName: SAMPLE_USER.nickname || "Viy",
    authorSubtitle: SAMPLE_USER.subtitle || "",
    authorHandle: SAMPLE_USER.handle || "",
    footerText: SAMPLE_USER.footer || "Smart RED",
  },
  callouts,
  v04Palettes: v04PalettesPayload,
  candidates: FLAGSHIP_CANDIDATES,
  regressionTemplates,
  regressionPalettes,
};

// --- Assemble standalone HTML workbench ---
const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Smart RED v0.4 视觉评审与回归工作台</title>
<style>
:root {
  --ui-bg: #f6f7fa;
  --ui-surface: #ffffff;
  --ui-track: #eceff4;
  --ui-ink: #14171d;
  --ui-muted: #525b68;
  --ui-line: #dfe3ea;
  --ui-line-strong: #c8d0dc;
  --ui-accent: #c83e2b;
  --ui-accent-soft: #faeae7;
  --ui-pass: #166534;
  --ui-warn: #92400e;
  --ui-fail: #b91c1c;
  --ui-font: "Inter", -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
  --text-h: 22px;
  --text-body: 15px;
  --text-sm: 13px;
  --card-scale: 0.4;
}

*, *::before, *::after { box-sizing: border-box; }

html, body {
  margin: 0;
  padding: 0;
  background: var(--ui-bg);
  color: var(--ui-ink);
  font-family: var(--ui-font);
  font-size: var(--text-body);
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
}

/* --- Top Header Bar (Single compact line) --- */
.topbar {
  position: sticky;
  top: 0;
  z-index: 40;
  background: var(--ui-surface);
  border-bottom: 1px solid var(--ui-line);
}
.topbar-inner {
  max-width: 1480px;
  margin: 0 auto;
  padding: 14px 28px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  flex-wrap: wrap;
}
.brand {
  display: flex;
  align-items: baseline;
  gap: 12px;
}
.brand-title {
  margin: 0;
  font-size: 20px;
  font-weight: 800;
  letter-spacing: -0.025em;
  color: var(--ui-ink);
}
.brand-sub {
  font-size: var(--text-sm);
  color: var(--ui-muted);
}

/* --- Connected Segmented Controls (zero button walls) --- */
.segmented {
  display: inline-flex;
  align-items: center;
  background: var(--ui-track);
  padding: 3px;
  border-radius: 7px;
  border: 1px solid var(--ui-line);
}
.segmented button {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--ui-muted);
  font-family: inherit;
  font-size: var(--text-sm);
  font-weight: 600;
  padding: 6px 14px;
  border-radius: 5px;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1);
}
.segmented button:hover {
  color: var(--ui-ink);
}
.segmented button[aria-selected="true"],
.segmented button[aria-pressed="true"] {
  background: var(--ui-surface);
  color: var(--ui-ink);
  box-shadow: 0 1px 2px rgba(20, 23, 29, 0.08);
}

.topbar-controls {
  display: flex;
  align-items: center;
  gap: 14px;
}
.control-caption {
  font-size: var(--text-sm);
  color: var(--ui-muted);
  font-weight: 500;
}

/* --- Main Stage --- */
.stage {
  max-width: 1480px;
  margin: 0 auto;
  padding: 24px 28px 80px;
}
.tab-panel[hidden] { display: none; }

/* --- Toolbar Strip inside each tab --- */
.control-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 20px 28px;
  padding: 18px 0 22px;
  border-bottom: 1px solid var(--ui-line);
  margin-bottom: 36px;
}
.control-group {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.control-label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--ui-muted);
  white-space: nowrap;
}

/* Palette swatch segmented list */
.palette-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  background: var(--ui-track);
  padding: 3px;
  border-radius: 7px;
  border: 1px solid var(--ui-line);
}
.palette-opt {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--ui-muted);
  font-family: inherit;
  font-size: var(--text-sm);
  font-weight: 500;
  padding: 5px 11px;
  border-radius: 5px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  transition: background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1);
}
.palette-opt:hover { color: var(--ui-ink); }
.palette-opt[aria-pressed="true"] {
  background: var(--ui-surface);
  color: var(--ui-ink);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(20, 23, 29, 0.08);
}
.swatch-pair {
  display: inline-flex;
  align-items: center;
  width: 18px;
  height: 12px;
  border-radius: 2px;
  overflow: hidden;
  border: 1px solid rgba(20, 23, 29, 0.18);
  flex: none;
}
.swatch-pair span {
  display: block;
  width: 50%;
  height: 100%;
}

/* Inputs & Selects */
.ui-input, .ui-select {
  appearance: none;
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--ui-line-strong);
  border-radius: 6px;
  background: var(--ui-surface);
  color: var(--ui-ink);
  font-family: inherit;
  font-size: var(--text-sm);
  line-height: 1;
  transition: border-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
}
.ui-select {
  padding-right: 30px;
  background-image: linear-gradient(45deg, transparent 50%, var(--ui-muted) 50%),
    linear-gradient(135deg, var(--ui-muted) 50%, transparent 50%);
  background-position: calc(100% - 14px) 14px, calc(100% - 9px) 14px;
  background-size: 5px 5px, 5px 5px;
  background-repeat: no-repeat;
  cursor: pointer;
}
.ui-input:focus, .ui-select:focus {
  outline: none;
  border-color: var(--ui-accent);
}
.ui-input { min-width: 210px; }

/* --- Candidate Section (Tab 1) --- */
.candidate-section {
  padding-bottom: 48px;
  margin-bottom: 48px;
  border-bottom: 1px solid var(--ui-line);
}
.candidate-section:last-of-type {
  margin-bottom: 40px;
}
.section-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 24px;
  flex-wrap: wrap;
  margin-bottom: 24px;
}
.section-title-col h2 {
  margin: 0 0 6px;
  font-size: var(--text-h);
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--ui-ink);
}
.section-en {
  font-weight: 500;
  color: var(--ui-muted);
  margin-left: 8px;
  font-size: var(--text-body);
}
.section-desc {
  margin: 0;
  font-size: var(--text-body);
  color: var(--ui-muted);
}

/* WCAG Contrast Readout Strip (clean typographic row, no pill clutter) */
.wcag-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 20px;
  font-size: var(--text-sm);
  color: var(--ui-muted);
}
.wcag-item {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding-left: 16px;
  border-left: 1px solid var(--ui-line);
}
.wcag-item:first-child {
  padding-left: 0;
  border-left: 0;
}
.wcag-ratio {
  font-weight: 700;
  color: var(--ui-ink);
}
.wcag-status {
  font-weight: 600;
}
.wcag-status.is-pass { color: var(--ui-pass); }
.wcag-status.is-large { color: var(--ui-warn); }
.wcag-status.is-fail { color: var(--ui-fail); }

.token-swatches {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 20px;
  font-size: var(--text-sm);
  color: var(--ui-muted);
  flex-wrap: wrap;
}
.token-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.token-dot {
  width: 12px;
  height: 12px;
  border-radius: 2px;
  border: 1px solid rgba(20, 23, 29, 0.18);
  flex: none;
}

/* --- Scaled 1080x1440 Card Viewport --- */
.card-pair {
  display: flex;
  flex-wrap: wrap;
  gap: 32px;
  align-items: flex-start;
}
.card-figure {
  margin: 0;
}
.card-viewport {
  width: calc(1080px * var(--card-scale));
  height: calc(1440px * var(--card-scale));
  overflow: hidden;
  position: relative;
  border: 1px solid var(--ui-line);
  box-shadow: 0 12px 32px rgba(20, 23, 29, 0.08);
  background: #ffffff;
}
.card-scaler {
  width: 1080px;
  height: 1440px;
  transform: scale(var(--card-scale));
  transform-origin: top left;
}
.card-caption {
  margin-top: 10px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: var(--text-sm);
  color: var(--ui-muted);
}

/* --- Dedicated Obsidian Callout Matrix (Tab 1) --- */
.callout-section {
  padding-top: 8px;
}
.callout-section h2 {
  margin: 0 0 6px;
  font-size: var(--text-h);
  font-weight: 700;
  letter-spacing: -0.02em;
}
.callout-section > p {
  margin: 0 0 24px;
  color: var(--ui-muted);
  max-width: 65ch;
}
.callout-matrix {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 24px;
}
@media (max-width: 1020px) {
  .callout-matrix { grid-template-columns: 1fr; }
}
.callout-column {
  padding: 22px;
  border: 1px solid var(--ui-line);
}
.callout-col-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  padding-bottom: 12px;
  margin-bottom: 16px;
  border-bottom: 1px solid currentColor;
  border-bottom-color: var(--col-rule, var(--ui-line));
  font-size: var(--text-body);
  font-weight: 700;
}
.callout-col-sub {
  font-size: var(--text-sm);
  font-weight: 500;
  opacity: 0.72;
}
.callout-sample {
  padding: 12px 15px;
  border-left: 3px solid var(--c-accent);
  background: var(--c-bg);
  margin-bottom: 12px;
}
.callout-sample:last-child { margin-bottom: 0; }
.callout-sample-title {
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--c-accent);
  margin-bottom: 4px;
}
.callout-sample-body {
  margin: 0;
  font-size: var(--text-sm);
  line-height: 1.55;
  color: var(--c-body);
}
.callout-sample-body strong { font-weight: 700; }
.callout-sample-body mark { background: var(--c-mark); color: inherit; padding: 0 2px; }
.callout-sample-body code {
  font-family: "SF Mono", Menlo, Consolas, monospace;
  font-size: 0.9em;
  padding: 0 4px;
  background: var(--c-code-bg);
  color: var(--c-accent);
}

/* --- Tab 2 Regression Gallery --- */
.regression-meta-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 24px;
  font-size: var(--text-sm);
  color: var(--ui-muted);
}
.regression-item {
  padding-bottom: 40px;
  margin-bottom: 40px;
  border-bottom: 1px solid var(--ui-line);
}
.regression-item:last-child {
  border-bottom: 0;
}
.regression-item-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 18px;
}
.regression-name {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: var(--ui-ink);
}
.regression-id {
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--ui-muted);
  margin-left: 10px;
}
.regression-desc {
  margin: 4px 0 0;
  font-size: var(--text-sm);
  color: var(--ui-muted);
}
.empty-state {
  padding: 48px 0;
  text-align: center;
  color: var(--ui-muted);
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
  }
}
</style>
</head>
<body>
<header class="topbar">
  <div class="topbar-inner">
    <div class="brand">
      <h1 class="brand-title">Smart RED v0.4 视觉评审与回归台</h1>
      <span class="brand-sub">1080 × 1440 等比真实 DOM 预览</span>
    </div>
    <nav class="segmented" role="tablist" aria-label="工作台视图">
      <button type="button" role="tab" id="tab-btn-v04" aria-selected="true" aria-controls="panel-v04">v0.4 审美评审台</button>
      <button type="button" role="tab" id="tab-btn-regression" aria-selected="false" aria-controls="panel-regression">25 套模板回归画廊</button>
    </nav>
    <div class="topbar-controls">
      <span class="control-caption">缩放</span>
      <div class="segmented" role="group" aria-label="卡片缩放比例" id="scale-group">
        <button type="button" data-scale="0.32" aria-pressed="false">32%</button>
        <button type="button" data-scale="0.4" aria-pressed="true">40%</button>
        <button type="button" data-scale="0.5" aria-pressed="false">50%</button>
      </div>
    </div>
  </div>
</header>

<main class="stage">
  <!-- TAB 1: v0.4 Phase 0 Design Candidates -->
  <section id="panel-v04" class="tab-panel" role="tabpanel" aria-labelledby="tab-btn-v04">
    <div class="control-strip">
      <div class="control-group">
        <span class="control-label">封面构图</span>
        <div class="segmented" role="group" aria-label="封面构图切换" id="cover-layout-group">
          <button type="button" data-layout="classic" aria-pressed="true">经典居中</button>
          <button type="button" data-layout="poster" aria-pressed="false">满幅海报大字</button>
          <button type="button" data-layout="split" aria-pressed="false">上下色块分割</button>
        </div>
      </div>
      <div class="control-group">
        <span class="control-label">正文 Callout</span>
        <div class="segmented" role="group" aria-label="Callout 类型切换" id="callout-type-group">
          <button type="button" data-callout="tip" aria-pressed="true">Tip 建议</button>
          <button type="button" data-callout="warning" aria-pressed="false">Warning 警示</button>
          <button type="button" data-callout="note" aria-pressed="false">Note 备忘</button>
        </div>
      </div>
      <div class="control-group">
        <span class="control-label">语义配色</span>
        <div class="palette-strip" role="group" aria-label="语义配色切换" id="v04-palette-group"></div>
      </div>
    </div>

    <div id="v04-candidates-root"></div>

    <section class="callout-section" aria-labelledby="callout-matrix-title">
      <h2 id="callout-matrix-title">Obsidian Callout 跨模板适配矩阵</h2>
      <p>验证 tip、warning、note 三类 Callout 在三套候选模板与当前语义配色下的可读性与色温一致性，使用左边界标线与低饱和底色代替嵌套卡片盒。</p>
      <div class="callout-matrix" id="callout-matrix-root"></div>
    </section>
  </section>

  <!-- TAB 2: Existing 25 Templates x Palettes Regression Lever -->
  <section id="panel-regression" class="tab-panel" role="tabpanel" aria-labelledby="tab-btn-regression" hidden>
    <div class="control-strip">
      <div class="control-group">
        <label class="control-label" for="reg-search">搜索模板</label>
        <input id="reg-search" class="ui-input" type="search" placeholder="输入中文名或模板 ID" />
      </div>
      <div class="control-group">
        <span class="control-label">明暗筛选</span>
        <div class="segmented" role="group" aria-label="按明暗筛选模板" id="reg-tone-group">
          <button type="button" data-tone="all" aria-pressed="true">全部</button>
          <button type="button" data-tone="light" aria-pressed="false">浅色</button>
          <button type="button" data-tone="dark" aria-pressed="false">深色</button>
        </div>
      </div>
      <div class="control-group">
        <label class="control-label" for="reg-template-select">定位模板</label>
        <select id="reg-template-select" class="ui-select"></select>
      </div>
      <div class="control-group">
        <label class="control-label" for="reg-palette-select">配色预设</label>
        <select id="reg-palette-select" class="ui-select"></select>
      </div>
      <div class="control-group">
        <span class="control-label">配色引擎</span>
        <div class="segmented" role="group" aria-label="语义派生模式" id="reg-engine-group">
          <button type="button" data-engine="v04" aria-pressed="true">v0.4 语义派生</button>
          <button type="button" data-engine="v03" aria-pressed="false">v0.3 原始覆盖</button>
        </div>
      </div>
      <div class="control-group">
        <span class="control-label">卡片模式</span>
        <div class="segmented" role="group" aria-label="卡片展示模式" id="reg-view-group">
          <button type="button" data-view="both" aria-pressed="true">封面 + 正文</button>
          <button type="button" data-view="cover" aria-pressed="false">仅封面</button>
          <button type="button" data-view="content" aria-pressed="false">仅正文</button>
        </div>
      </div>
      <div class="control-group">
        <span class="control-label">正文页</span>
        <div class="segmented" role="group" aria-label="正文样本页" id="reg-page-group">
          <button type="button" data-page="p1" aria-pressed="true">第 1 页 · 标题与引用</button>
          <button type="button" data-page="p2" aria-pressed="false">第 2 页 · 列表与表格</button>
          <button type="button" data-page="all" aria-pressed="false">全要素单页</button>
        </div>
      </div>
    </div>

    <div class="regression-meta-bar" id="reg-meta-bar"></div>
    <div id="reg-gallery-root"></div>
  </section>
</main>

<noscript>
  <p style="padding:24px;font-family:sans-serif;">请启用 JavaScript 以加载 Shadow DOM 卡片预览与交互评审控制。</p>
</noscript>

<script id="workbench-data" type="application/json">${safeJsonForScript(workbenchPayload)}</script>
<script>
(() => {
  const DATA = JSON.parse(document.getElementById("workbench-data").textContent);

  // --- WCAG 2.1 Contrast & Color Helpers ---
  function parseHex(hex) {
    const clean = (hex || "").trim().replace(/^#/, "");
    if (/^[0-9a-f]{3}$/i.test(clean)) {
      return [
        parseInt(clean[0] + clean[0], 16),
        parseInt(clean[1] + clean[1], 16),
        parseInt(clean[2] + clean[2], 16),
      ];
    }
    if (/^[0-9a-f]{6}$/i.test(clean)) {
      return [
        parseInt(clean.slice(0, 2), 16),
        parseInt(clean.slice(2, 4), 16),
        parseInt(clean.slice(4, 6), 16),
      ];
    }
    return null;
  }

  function luminance(rgb) {
    const lin = rgb.map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  }

  function contrastRatio(hexA, hexB) {
    const a = parseHex(hexA);
    const b = parseHex(hexB);
    if (!a || !b) return 1;
    const l1 = luminance(a);
    const l2 = luminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function mixHex(baseHex, targetHex, weightTarget) {
    const a = parseHex(baseHex) || [250, 251, 253];
    const b = parseHex(targetHex) || [20, 23, 29];
    const w = Math.max(0, Math.min(1, weightTarget));
    const r = Math.round(a[0] * (1 - w) + b[0] * w);
    const g = Math.round(a[1] * (1 - w) + b[1] * w);
    const bl = Math.round(a[2] * (1 - w) + b[2] * w);
    return "#" + [r, g, bl].map((v) => v.toString(16).padStart(2, "0")).join("");
  }

  function isDarkHex(hex) {
    const rgb = parseHex(hex);
    return rgb ? luminance(rgb) < 0.22 : false;
  }

  function wcagBadgeHtml(label, ratio, minNormal) {
    const rounded = ratio.toFixed(2) + ":1";
    let cls = "is-fail";
    let verdict = "AA 未达标";
    if (ratio >= minNormal) {
      cls = "is-pass";
      verdict = ratio >= 7 ? "AAA 通过" : "AA 通过";
    } else if (ratio >= 3.0) {
      cls = "is-large";
      verdict = "仅大字 AA";
    }
    return (
      '<span class="wcag-item">' +
      '<span>' + label + '</span>' +
      '<span class="wcag-ratio">' + rounded + '</span>' +
      '<span class="wcag-status ' + cls + '">' + verdict + '</span>' +
      '</span>'
    );
  }

  // Callout palette adapter: ensures readable accent + subtle tint on both light and dark papers
  function calloutTokensFor(paperHex, calloutType) {
    const dark = isDarkHex(paperHex);
    const accents = dark
      ? { tip: "#5CB88A", warning: "#E5A54B", note: "#6DA8E5" }
      : { tip: "#176A4E", warning: "#A5560F", note: "#1D4ED8" };
    const accent = accents[calloutType] || accents.note;
    const bg = mixHex(paperHex, accent, dark ? 0.14 : 0.08);
    return { accent, bg };
  }

  function calloutIconSvg(type) {
    if (type === "tip") {
      return '<svg class="v4-callout-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.5a5 5 0 0 1 3 9v2a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-2a5 5 0 0 1 3-9Z"/><path d="M8 17h4"/></svg>';
    }
    if (type === "warning") {
      return '<svg class="v4-callout-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3 17.5 16.5H2.5L10 3Z"/><path d="M10 8v4"/><circle cx="10" cy="14.2" r="0.6" fill="currentColor"/></svg>';
    }
    return '<svg class="v4-callout-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.5"/><path d="M10 9v4.5"/><circle cx="10" cy="6.4" r="0.6" fill="currentColor"/></svg>';
  }

  // --- Shared App State ---
  const state = {
    activeTab: "v04",
    scale: 0.4,
    coverLayout: "classic",
    v04PaletteId: "native",
    activeCallout: "tip",
    regSearch: "",
    regTone: "all",
    regTemplateId: "all",
    regPaletteId: "template",
    regEngine: "v04",
    regView: "both",
    regPage: "p1",
    regMounted: false,
  };

  // --- Scale & Tab Controls ---
  document.getElementById("scale-group").addEventListener("click", (ev) => {
    const btn = ev.target.closest("button[data-scale]");
    if (!btn) return;
    state.scale = parseFloat(btn.dataset.scale);
    document.documentElement.style.setProperty("--card-scale", String(state.scale));
    document.querySelectorAll("#scale-group button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b === btn));
    });
  });

  function switchTab(tab) {
    state.activeTab = tab;
    const isV04 = tab === "v04";
    document.getElementById("tab-btn-v04").setAttribute("aria-selected", String(isV04));
    document.getElementById("tab-btn-regression").setAttribute("aria-selected", String(!isV04));
    document.getElementById("panel-v04").hidden = !isV04;
    document.getElementById("panel-regression").hidden = isV04;
    if (!isV04 && !state.regMounted) {
      state.regMounted = true;
      renderRegressionGallery();
    }
  }
  document.getElementById("tab-btn-v04").addEventListener("click", () => switchTab("v04"));
  document.getElementById("tab-btn-regression").addEventListener("click", () => switchTab("regression"));

  // =========================================================================
  // TAB 1: v0.4 Phase 0 Flagship Candidates
  // =========================================================================
  const v04Mounts = new Map();

  function computeCandidateTokens(candidate, palettePreset) {
    if (!palettePreset || palettePreset.id === "native" || !palettePreset.tokens) {
      return { ...candidate.defaultTokens };
    }
    const base = { ...palettePreset.tokens };
    const paper = base["--paper"];
    const dark = isDarkHex(paper);
    const body = base["--body"];
    const accent = base["--accent"];

    if (candidate.id === "chromatic-poster") {
      // Chromatic Poster keeps a bold full-bleed color-block cover harmonized with the active accent
      const posterCoverBg = palettePreset.posterCoverBg || mixHex(accent, "#0A0E0C", 0.45);
      const coverInk = "#F7F5EE";
      const coverMuted = mixHex(coverInk, posterCoverBg, 0.28);
      return {
        ...base,
        "--cover-paper": posterCoverBg,
        "--cover-ink": coverInk,
        "--cover-muted": coverMuted,
        "--cover-accent": dark ? accent : mixHex("#FFFFFF", accent, 0.28),
        "--cover-rule": mixHex(posterCoverBg, coverInk, 0.22),
        "--split-bg": paper,
        "--split-ink": body,
        "--split-muted": base["--muted"],
        "--split-rule": base["--rule"],
        "--split-seam": posterCoverBg,
      };
    }

    // Swiss Gallery and Ink Editorial adapt cover + split band cleanly to active light/dark palette
    const coverPaper = base["--cover-paper"];
    const coverDark = isDarkHex(coverPaper);
    const splitBg = coverDark ? mixHex(paper, body, 0.08) : mixHex(body, accent, 0.12);
    const splitDark = isDarkHex(splitBg);
    const splitInk = splitDark ? "#F5F6F8" : "#14171D";
    return {
      ...base,
      "--cover-paper": coverPaper,
      "--cover-ink": body,
      "--cover-muted": base["--muted"],
      "--cover-accent": accent,
      "--cover-rule": base["--rule"],
      "--split-bg": splitBg,
      "--split-ink": splitInk,
      "--split-muted": mixHex(splitInk, splitBg, 0.3),
      "--split-rule": mixHex(splitBg, splitInk, 0.2),
      "--split-seam": accent,
    };
  }

  function buildCandidateCoverMarkup(candidate) {
    const m = DATA.meta;
    return (
      '<div class="v4-card v4-cover is-' + candidate.id + '" data-layout="' + state.coverLayout + '">' +
        '<div class="v4-cover-top">' +
          '<span>' + candidate.name + '</span>' +
          '<span>' + m.footerText + '</span>' +
        '</div>' +
        '<div class="v4-cover-body">' +
          '<h1 class="v4-cover-title">' + m.coverTitleHtml + '</h1>' +
          '<div class="v4-cover-rule"></div>' +
          '<p class="v4-cover-sub">' + m.coverSubtitle + '</p>' +
        '</div>' +
        '<div class="v4-cover-foot">' +
          '<span class="v4-cover-author">' + m.authorName + '</span>' +
          '<span>' + m.authorSubtitle + '</span>' +
        '</div>' +
        '<div class="v4-cover-split-band">' +
          '<p class="v4-split-sub">' + m.coverSubtitle + '</p>' +
          '<div class="v4-split-meta">' +
            '<span class="v4-split-author">' + m.authorName + '</span>' +
            '<span>' + m.authorSubtitle + '</span>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function buildCandidateContentMarkup(candidate) {
    const m = DATA.meta;
    return (
      '<div class="v4-card is-' + candidate.id + '">' +
        '<div class="v4-chrome-top">' +
          '<span class="v4-author-line">' +
            '<span class="v4-author-name">' + m.authorName + '</span>' +
            '<span class="v4-author-sub">' + m.authorSubtitle + '</span>' +
          '</span>' +
          '<span class="v4-section-title">' + m.coverTitle + '</span>' +
        '</div>' +
        '<main class="v4-flow">' +
          m.articleHtml +
          '<aside class="v4-callout" data-callout-slot></aside>' +
        '</main>' +
        '<div class="v4-chrome-bottom">' +
          '<span>' + m.footerText + '</span>' +
          '<span class="v4-cont">未完 · 接下页</span>' +
          '<span>01</span>' +
        '</div>' +
      '</div>'
    );
  }

  function mountV04Candidates() {
    const paletteGroup = document.getElementById("v04-palette-group");
    paletteGroup.innerHTML = DATA.v04Palettes
      .map((p) => {
        const active = p.id === state.v04PaletteId;
        return (
          '<button type="button" class="palette-opt" data-palette="' + p.id + '" aria-pressed="' + active + '">' +
            '<span class="swatch-pair"><span style="background:' + p.swatch + '"></span><span style="background:' + p.accentSwatch + '"></span></span>' +
            '<span>' + p.label + '</span>' +
          '</button>'
        );
      })
      .join("");

    const root = document.getElementById("v04-candidates-root");
    root.innerHTML = "";

    DATA.candidates.forEach((candidate) => {
      const section = document.createElement("section");
      section.className = "candidate-section";
      section.innerHTML =
        '<div class="section-head">' +
          '<div class="section-title-col">' +
            '<h2>' + candidate.name + '<span class="section-en">' + candidate.enName + '</span></h2>' +
            '<p class="section-desc">' + candidate.summary + '</p>' +
          '</div>' +
          '<div class="wcag-strip" data-wcag-strip></div>' +
        '</div>' +
        '<div class="token-swatches" data-token-swatches></div>' +
        '<div class="card-pair">' +
          '<figure class="card-figure">' +
            '<div class="card-viewport"><div class="card-scaler" data-slot="cover"></div></div>' +
            '<figcaption class="card-caption"><span>封面卡 Cover</span><span data-cover-mode-label>经典居中</span></figcaption>' +
          '</figure>' +
          '<figure class="card-figure">' +
            '<div class="card-viewport"><div class="card-scaler" data-slot="content"></div></div>' +
            '<figcaption class="card-caption"><span>正文卡 Content</span><span>含 H1-H3 / 高亮 / 列表 / 引用 / 表格 / Callout</span></figcaption>' +
          '</figure>' +
        '</div>';

      const coverHost = section.querySelector('[data-slot="cover"]');
      const contentHost = section.querySelector('[data-slot="content"]');
      const coverShadow = coverHost.attachShadow({ mode: "open" });
      const contentShadow = contentHost.attachShadow({ mode: "open" });
      coverShadow.innerHTML = "<style>" + candidate.styles + "</style>" + buildCandidateCoverMarkup(candidate);
      contentShadow.innerHTML = "<style>" + candidate.styles + "</style>" + buildCandidateContentMarkup(candidate);

      v04Mounts.set(candidate.id, {
        candidate,
        wcagEl: section.querySelector("[data-wcag-strip]"),
        swatchesEl: section.querySelector("[data-token-swatches]"),
        coverModeLabelEl: section.querySelector("[data-cover-mode-label]"),
        coverCard: coverShadow.querySelector(".v4-card"),
        contentCard: contentShadow.querySelector(".v4-card"),
        calloutSlot: contentShadow.querySelector("[data-callout-slot]"),
      });

      root.appendChild(section);
    });

    updateV04Candidates();
  }

  const LAYOUT_LABELS = {
    classic: "经典居中",
    poster: "满幅海报大字",
    split: "上下色块分割",
  };

  function updateV04Candidates() {
    const palettePreset = DATA.v04Palettes.find((p) => p.id === state.v04PaletteId) || DATA.v04Palettes[0];
    const callout = DATA.callouts.find((c) => c.type === state.activeCallout) || DATA.callouts[0];

    v04Mounts.forEach((mount) => {
      const tokens = computeCandidateTokens(mount.candidate, palettePreset);
      Object.entries(tokens).forEach(([k, v]) => {
        mount.coverCard.style.setProperty(k, v);
        mount.contentCard.style.setProperty(k, v);
      });

      // Update cover layout mode
      mount.coverCard.setAttribute("data-layout", state.coverLayout);
      mount.coverModeLabelEl.textContent = LAYOUT_LABELS[state.coverLayout] || state.coverLayout;

      // Update embedded Obsidian Callout
      if (callout && mount.calloutSlot) {
        const ct = calloutTokensFor(tokens["--paper"], callout.type);
        mount.calloutSlot.style.setProperty("--callout-accent", ct.accent);
        mount.calloutSlot.style.setProperty("--callout-bg", ct.bg);
        mount.calloutSlot.innerHTML =
          '<div class="v4-callout-head">' +
            calloutIconSvg(callout.type) +
            '<span>' + callout.title + '</span>' +
          '</div>' +
          '<p class="v4-callout-body">' + callout.bodyHtml + '</p>';
      }

      // Live WCAG AA Contrast Readouts
      const bodyRatio = contrastRatio(tokens["--body"], tokens["--paper"]);
      const accentRatio = contrastRatio(tokens["--accent"], tokens["--paper"]);
      const coverRatio = contrastRatio(tokens["--cover-ink"], tokens["--cover-paper"]);
      mount.wcagEl.innerHTML =
        wcagBadgeHtml("正文 / 纸面", bodyRatio, 4.5) +
        wcagBadgeHtml("强调 / 纸面", accentRatio, 4.5) +
        wcagBadgeHtml("封面字 / 封面底", coverRatio, 4.5);

      // Token swatch bar for color-temperature check
      const swatchPairs = [
        ["纸面", tokens["--paper"]],
        ["封面底", tokens["--cover-paper"]],
        ["引用底", tokens["--quote-bg"]],
        ["表头底", tokens["--table-head"]],
        ["分割线", tokens["--rule"]],
        ["强调色", tokens["--accent"]],
        ["高亮底", tokens["--highlight-color"]],
      ];
      mount.swatchesEl.innerHTML = swatchPairs
        .map(
          ([name, hex]) =>
            '<span class="token-chip"><span class="token-dot" style="background:' +
            hex +
            '"></span><span>' +
            name +
            " " +
            hex.toUpperCase() +
            "</span></span>"
        )
        .join("");
    });

    renderCalloutMatrix(palettePreset);
  }

  function renderCalloutMatrix(palettePreset) {
    const matrixRoot = document.getElementById("callout-matrix-root");
    matrixRoot.innerHTML = DATA.candidates
      .map((candidate) => {
        const tokens = computeCandidateTokens(candidate, palettePreset);
        const paper = tokens["--paper"];
        const body = tokens["--body"];
        const rule = tokens["--rule"];
        const mark = tokens["--highlight-color"];
        const codeBg = tokens["--inline-code-bg"];
        const itemsHtml = DATA.callouts
          .map((c) => {
            const ct = calloutTokensFor(paper, c.type);
            const ratio = contrastRatio(ct.accent, ct.bg).toFixed(2);
            return (
              '<div class="callout-sample" style="--c-accent:' + ct.accent + ';--c-bg:' + ct.bg + ';--c-body:' + body + ';--c-mark:' + mark + ';--c-code-bg:' + codeBg + '">' +
                '<div class="callout-sample-title">' + c.label + ' · ' + c.title + ' (' + ratio + ':1)</div>' +
                '<p class="callout-sample-body">' + c.bodyHtml + '</p>' +
              '</div>'
            );
          })
          .join("");

        return (
          '<div class="callout-column" style="background:' + paper + ';color:' + body + ';--col-rule:' + rule + '">' +
            '<div class="callout-col-head">' +
              '<span>' + candidate.name + '</span>' +
              '<span class="callout-col-sub">' + paper.toUpperCase() + '</span>' +
            '</div>' +
            itemsHtml +
          '</div>'
        );
      })
      .join("");
  }

  // Tab 1 Event Listeners
  document.getElementById("cover-layout-group").addEventListener("click", (ev) => {
    const btn = ev.target.closest("button[data-layout]");
    if (!btn) return;
    state.coverLayout = btn.dataset.layout;
    document.querySelectorAll("#cover-layout-group button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b === btn));
    });
    updateV04Candidates();
  });

  document.getElementById("callout-type-group").addEventListener("click", (ev) => {
    const btn = ev.target.closest("button[data-callout]");
    if (!btn) return;
    state.activeCallout = btn.dataset.callout;
    document.querySelectorAll("#callout-type-group button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b === btn));
    });
    updateV04Candidates();
  });

  document.getElementById("v04-palette-group").addEventListener("click", (ev) => {
    const btn = ev.target.closest("button[data-palette]");
    if (!btn) return;
    state.v04PaletteId = btn.dataset.palette;
    document.querySelectorAll("#v04-palette-group button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b === btn));
    });
    updateV04Candidates();
  });

  // =========================================================================
  // TAB 2: 25 Existing Templates x THEME_PRESETS Regression Gallery
  // =========================================================================
  const regMounts = new Map();

  function initRegressionControls() {
    const tplSelect = document.getElementById("reg-template-select");
    tplSelect.innerHTML =
      '<option value="all">全部模板 (' + DATA.regressionTemplates.length + ')</option>' +
      DATA.regressionTemplates
        .map((t) => '<option value="' + t.id + '">' + t.displayName + ' (' + t.id + ')</option>')
        .join("");

    const palSelect = document.getElementById("reg-palette-select");
    const lightPresets = DATA.regressionPalettes.filter((p) => p.tone === "light");
    const darkPresets = DATA.regressionPalettes.filter((p) => p.tone === "dark");
    palSelect.innerHTML =
      '<option value="template">默认配色 (模板原生)</option>' +
      '<optgroup label="浅色配色 (' + lightPresets.length + ')">' +
        lightPresets.map((p) => '<option value="' + p.id + '">' + p.label + '</option>').join("") +
      '</optgroup>' +
      '<optgroup label="深色配色 (' + darkPresets.length + ')">' +
        darkPresets.map((p) => '<option value="' + p.id + '">' + p.label + '</option>').join("") +
      '</optgroup>';
  }

  function applyPaletteToRegMount(mount, palettePreset) {
    const tpl = mount.template;
    const isDefault = !palettePreset || palettePreset.id === "template";
    const tokens = isDefault
      ? null
      : state.regEngine === "v04"
        ? palettePreset.v04Tokens
        : palettePreset.v03Tokens;

    const resetKeys = [
      "--paper", "--cover-paper", "--body", "--heading", "--quote", "--quote-bg",
      "--rule", "--hairline", "--muted", "--chrome", "--accent", "--accent-soft",
      "--strong-color", "--highlight-color", "--table-head", "--inline-code-bg",
      "--code-bg", "--code", "--image-bg", "--h1-color", "--h2-color", "--h3-color"
    ];

    [mount.coverCard, mount.contentCard].forEach((card, idx) => {
      if (!card) return;
      const isCover = idx === 0;
      resetKeys.forEach((k) => card.style.removeProperty(k));
      card.style.removeProperty("background-color");

      if (isDefault) {
        if (isCover && tpl.id === "fresh-editorial") {
          card.style.setProperty("--paper", "#DDE8EA");
          card.style.setProperty("--cover-paper", "#DDE8EA");
          card.style.backgroundColor = "#DDE8EA";
        }
        return;
      }

      if (tokens) {
        Object.entries(tokens).forEach(([k, v]) => card.style.setProperty(k, v));
        if (isCover && tpl.id === "fresh-editorial" && tokens["--cover-paper"]) {
          card.style.setProperty("--paper", tokens["--cover-paper"]);
          card.style.backgroundColor = tokens["--cover-paper"];
        } else if (tokens["--paper"]) {
          card.style.backgroundColor = tokens["--paper"];
        }
      }
    });

    const paperHex = isDefault ? tpl.backgroundColor : (tokens && tokens["--paper"]) || tpl.backgroundColor;
    const bodyHex = isDefault ? tpl.defaultBodyColor : (tokens && tokens["--body"]) || tpl.defaultBodyColor;
    const accentHex = isDefault ? tpl.defaultAccentColor : (tokens && tokens["--accent"]) || tpl.defaultAccentColor;

    mount.wcagEl.innerHTML =
      wcagBadgeHtml("正文 / 纸面", contrastRatio(bodyHex, paperHex), 4.5) +
      wcagBadgeHtml("强调 / 纸面", contrastRatio(accentHex, paperHex), 4.5);
  }

  function renderRegressionGallery() {
    const root = document.getElementById("reg-gallery-root");
    const metaBar = document.getElementById("reg-meta-bar");
    const q = state.regSearch.trim().toLowerCase();
    const palettePreset = DATA.regressionPalettes.find((p) => p.id === state.regPaletteId) || DATA.regressionPalettes[0];

    const filtered = DATA.regressionTemplates.filter((t) => {
      if (state.regTemplateId !== "all" && t.id !== state.regTemplateId) return false;
      if (state.regTone !== "all" && t.tone !== state.regTone) return false;
      if (q && !t.displayName.toLowerCase().includes(q) && !t.id.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    const engineNote = DATA.meta.hasNativeDeriveSemanticTokens
      ? "deriveSemanticTokens 来源：src/palettes.ts 实时导出"
      : "deriveSemanticTokens 来源：内置兼容派生器（待 Wave 1 合并后自动切换为 src/palettes.ts 导出）";

    metaBar.innerHTML =
      '<span>显示 ' + filtered.length + ' / ' + DATA.regressionTemplates.length + ' 套真实模板 · 当前配色：' + palettePreset.label + '</span>' +
      '<span>' + engineNote + '</span>';

    root.innerHTML = "";
    regMounts.clear();

    if (filtered.length === 0) {
      root.innerHTML = '<div class="empty-state">没有匹配当前筛选条件的模板。</div>';
      return;
    }

    const showCover = state.regView === "both" || state.regView === "cover";
    const showContent = state.regView === "both" || state.regView === "content";

    filtered.forEach((tpl) => {
      const article = document.createElement("article");
      article.className = "regression-item";
      const contentHtml =
        state.regPage === "p1"
          ? tpl.contentP1Html
          : state.regPage === "p2"
            ? tpl.contentP2Html
            : tpl.contentAllHtml;

      article.innerHTML =
        '<div class="regression-item-head">' +
          '<div>' +
            '<h2 class="regression-name">' + tpl.displayName + '<span class="regression-id">' + tpl.id + ' · ' + (tpl.tone === "dark" ? "深色" : "浅色") + ' · ' + tpl.baseFontSize + 'px</span></h2>' +
            (tpl.description ? '<p class="regression-desc">' + tpl.description + '</p>' : '') +
          '</div>' +
          '<div class="wcag-strip" data-reg-wcag></div>' +
        '</div>' +
        '<div class="card-pair">' +
          (showCover
            ? '<figure class="card-figure"><div class="card-viewport"><div class="card-scaler" data-reg-slot="cover"></div></div><figcaption class="card-caption"><span>封面 Cover</span><span>1080 × 1440</span></figcaption></figure>'
            : '') +
          (showContent
            ? '<figure class="card-figure"><div class="card-viewport"><div class="card-scaler" data-reg-slot="content"></div></div><figcaption class="card-caption"><span>正文 Content</span><span>1080 × 1440</span></figcaption></figure>'
            : '') +
        '</div>';

      let coverCard = null;
      let contentCard = null;

      const fullCss = DATA.meta.sharedTemplateCss + tpl.styles;
      if (showCover) {
        const host = article.querySelector('[data-reg-slot="cover"]');
        const shadow = host.attachShadow({ mode: "open" });
        shadow.innerHTML = "<style>" + fullCss + "</style>" + tpl.coverHtml;
        coverCard = shadow.querySelector("." + tpl.className);
      }
      if (showContent) {
        const host = article.querySelector('[data-reg-slot="content"]');
        const shadow = host.attachShadow({ mode: "open" });
        shadow.innerHTML = "<style>" + fullCss + "</style>" + contentHtml;
        contentCard = shadow.querySelector("." + tpl.className);
      }

      const mount = {
        template: tpl,
        wcagEl: article.querySelector("[data-reg-wcag]"),
        coverCard,
        contentCard,
      };
      applyPaletteToRegMount(mount, palettePreset);
      regMounts.set(tpl.id, mount);
      root.appendChild(article);
    });
  }

  function updateRegressionPalettesOnly() {
    const palettePreset = DATA.regressionPalettes.find((p) => p.id === state.regPaletteId) || DATA.regressionPalettes[0];
    const metaBar = document.getElementById("reg-meta-bar");
    const firstSpan = metaBar.querySelector("span");
    if (firstSpan) {
      firstSpan.textContent = "显示 " + regMounts.size + " / " + DATA.regressionTemplates.length + " 套真实模板 · 当前配色：" + palettePreset.label;
    }
    regMounts.forEach((mount) => applyPaletteToRegMount(mount, palettePreset));
  }

  // Tab 2 Event Listeners
  document.getElementById("reg-search").addEventListener("input", (ev) => {
    state.regSearch = ev.target.value;
    if (state.regMounted) renderRegressionGallery();
  });

  document.getElementById("reg-tone-group").addEventListener("click", (ev) => {
    const btn = ev.target.closest("button[data-tone]");
    if (!btn) return;
    state.regTone = btn.dataset.tone;
    document.querySelectorAll("#reg-tone-group button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b === btn));
    });
    if (state.regMounted) renderRegressionGallery();
  });

  document.getElementById("reg-template-select").addEventListener("change", (ev) => {
    state.regTemplateId = ev.target.value;
    if (state.regMounted) renderRegressionGallery();
  });

  document.getElementById("reg-palette-select").addEventListener("change", (ev) => {
    state.regPaletteId = ev.target.value;
    if (state.regMounted) updateRegressionPalettesOnly();
  });

  document.getElementById("reg-engine-group").addEventListener("click", (ev) => {
    const btn = ev.target.closest("button[data-engine]");
    if (!btn) return;
    state.regEngine = btn.dataset.engine;
    document.querySelectorAll("#reg-engine-group button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b === btn));
    });
    if (state.regMounted) updateRegressionPalettesOnly();
  });

  document.getElementById("reg-view-group").addEventListener("click", (ev) => {
    const btn = ev.target.closest("button[data-view]");
    if (!btn) return;
    state.regView = btn.dataset.view;
    document.querySelectorAll("#reg-view-group button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b === btn));
    });
    if (state.regMounted) renderRegressionGallery();
  });

  document.getElementById("reg-page-group").addEventListener("click", (ev) => {
    const btn = ev.target.closest("button[data-page]");
    if (!btn) return;
    state.regPage = btn.dataset.page;
    document.querySelectorAll("#reg-page-group button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b === btn));
    });
    if (state.regMounted) renderRegressionGallery();
  });

  // Boot
  initRegressionControls();
  mountV04Candidates();
})();
</script>
</body>
</html>
`;

const scriptDir = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(scriptDir, "preview-cards.html");
writeFileSync(outPath, html, "utf-8");

const sizeKb = (Buffer.byteLength(html, "utf-8") / 1024).toFixed(1);
console.log(
  `wrote scripts/preview-cards.html (${sizeKb} KB, ${FLAGSHIP_CANDIDATES.length} v0.4 candidates, ${regressionTemplates.length} gallery templates, ${regressionPalettes.length} palettes, nativeDerive=${hasNativeDeriveSemanticTokens})`
);
