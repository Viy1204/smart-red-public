import type { SemanticBlock } from "../types";
import type { PaginationDecision } from "../pagination-engine";
import type {
  CoverRenderContext,
  Template,
  TemplateCategory,
  TemplateCoverLayout,
  TemplatePaletteMode,
  TemplateRenderContext,
  TemplateTypographyMode,
} from "./types";
import {
  layoutArticleCard,
  layoutTitleCover,
  type ChromeTopRenderer,
  type TemplateId,
} from "./utils";
import { HEADER_RESERVE_BASE_PX, FOOTER_CONTENT_RESERVE_PX } from "../template-renderer";
import { FRESH_DESIGN, DEFAULT_FRESH_READING, freshHeadingSizes } from "../typography";
import { COVER_LAYOUT_STYLES } from "./cover-styles";
import { CALLOUT_STYLES } from "./callout-styles";
import {
  swissGalleryTemplate,
  chromaticPosterTemplate,
  inkEditorialTemplate,
} from "./presets/flagship";

export { swissGalleryTemplate, chromaticPosterTemplate, inkEditorialTemplate };

const SYSTEM_SANS = `-apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;
const SYSTEM_SERIF = `"Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", Georgia, serif`;
const SYSTEM_MONO = `"SF Mono", Menlo, Monaco, Consolas, "Liberation Mono", monospace`;
// Free Google Fonts substitutes for proprietary brand faces (loaded by the view).
// Latin display carries the brand voice; CJK still falls back to the system serif/sans.
const INTER = `"Inter", ${SYSTEM_SANS}`;
const HANKEN = `"Hanken Grotesk", ${SYSTEM_SANS}`;
const PLAYFAIR = `"Playfair Display", "Songti SC", "STSong", Georgia, serif`;
const SOURCE_SERIF = `"Source Serif 4", ${SYSTEM_SERIF}`;

export const BASE_STYLES = `
:host { display: block; background: transparent; }
* { box-sizing: border-box; }
a { color: inherit; text-decoration-thickness: 2px; text-underline-offset: 5px; }
strong { font-weight: 800; color: var(--strong-color, inherit); }
mark { background: var(--highlight-color, rgba(255, 208, 0, 0.25)); color: inherit; }
em { font-style: italic; }
del { opacity: 0.62; }
code {
  font-family: var(--mono);
  font-size: 0.84em;
  padding: 0.08em 0.34em;
  border: 1px solid var(--hairline);
  background: var(--inline-code-bg);
  color: var(--accent);
}
.article-flow {
  position: relative;
  z-index: 2;
  height: 100%;
  overflow: hidden;
}
.article-flow > *:first-child { margin-top: 0; }
h1, h2, h3, h4, h5, h6 {
  font-family: var(--display);
  color: var(--heading);
  text-wrap: balance;
  letter-spacing: 0;
}
h1 { font-size: var(--h1); line-height: 1.08; margin: 52px 0 30px; color: var(--h1-color, var(--heading)); }
h2 { font-size: var(--h2); line-height: 1.14; margin: 46px 0 24px; color: var(--h2-color, var(--heading)); }
h3 { font-size: var(--h3); line-height: 1.22; margin: 36px 0 20px; color: var(--h3-color, var(--heading)); }
h4, h5, h6 { font-size: var(--h4); line-height: 1.28; margin: 30px 0 18px; }
p {
  margin: 0 0 var(--para-gap);
  color: var(--body);
}
blockquote {
  margin: 30px 0;
  padding: 24px 28px;
  font-family: var(--display);
  font-size: var(--quote-size);
  line-height: 1.42;
  color: var(--quote);
  background: var(--quote-bg);
  border: 1px solid var(--hairline);
}
ul, ol {
  margin: 0 0 var(--para-gap);
  padding-left: 0;
  list-style: none;
}
li {
  position: relative;
  margin: 0 0 14px;
  padding-left: 42px;
  color: var(--body);
}
ul li::before {
  content: "";
  position: absolute;
  left: 8px;
  top: 0.72em;
  width: 14px;
  height: 14px;
  background: var(--accent);
}
ol { counter-reset: item; }
ol li { counter-increment: item; }
ol li::before {
  content: counter(item, decimal-leading-zero);
  position: absolute;
  left: 0;
  top: 0.08em;
  font-family: var(--mono);
  font-size: 0.62em;
  color: var(--accent);
}
.task-item {
  display: flex;
  gap: 14px;
  padding-left: 0;
  align-items: flex-start;
}
.task-item::before { display: none; }
.task-box {
  flex: 0 0 30px;
  width: 30px;
  height: 30px;
  margin-top: 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 2px solid var(--accent);
  color: var(--accent);
  font-size: 21px;
  line-height: 1;
}
hr {
  border: 0;
  border-top: 2px solid var(--rule);
  margin: 34px 0;
}
.wikilink {
  color: var(--accent);
  border-bottom: 2px solid var(--accent-soft);
}
.image-block {
  margin: 26px 0 28px;
}
.image-block img {
  display: block;
  margin: 0 auto;
  max-width: 100%;
  max-height: 960px;
  width: 100%;
  height: auto;
  object-fit: contain;
  border: 1px solid var(--hairline);
  background: var(--image-bg);
}
.image-block img::before { content: ""; }
.image-block figcaption {
  margin-top: 10px;
  color: var(--muted);
  font-size: 22px;
  font-family: var(--caption);
}
table {
  width: 100%;
  border-collapse: collapse;
  margin: 26px 0 30px;
  font-size: 25px;
  line-height: 1.42;
  color: var(--body);
}
th, td {
  border: 1px solid var(--hairline);
  padding: 14px 16px;
  vertical-align: top;
}
th {
  color: var(--heading);
  background: var(--table-head);
  font-family: var(--caption);
  font-weight: 800;
}
.code-block {
  margin: 28px 0 30px;
  border: 1px solid var(--hairline);
  background: var(--code-bg);
  color: var(--code);
}
.code-block figcaption {
  padding: 13px 18px 10px;
  border-bottom: 1px solid var(--hairline);
  color: var(--accent);
  font-family: var(--mono);
  font-size: 19px;
  letter-spacing: 0;
}
.code-block pre {
  margin: 0;
  padding: 18px;
  overflow: hidden;
  font-family: var(--mono);
  font-size: 22px;
  line-height: 1.55;
  white-space: pre-wrap;
}
.code-line {
  display: grid;
  grid-template-columns: 48px 1fr;
  gap: 16px;
}
.line-num {
  color: var(--muted);
  text-align: right;
  user-select: none;
}
.card-chrome {
  position: absolute;
  z-index: 3;
  left: var(--pad-x, var(--pad));
  right: var(--pad-x, var(--pad));
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-family: var(--caption);
  font-size: var(--chrome-size, 22px);
  line-height: 1;
  color: var(--chrome);
  text-transform: var(--chrome-transform, uppercase);
  gap: 24px;
}
.card-chrome.top {
  top: calc(34px + var(--top-safe, 0px));
  padding-bottom: 16px;
  border-bottom: var(--chrome-rule, 1px) solid var(--rule);
}
.card-chrome.bottom {
  bottom: 34px;
  padding-top: 16px;
  border-top: var(--chrome-rule, 1px) solid var(--rule);
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 22px;
}
.card-chrome.bottom > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* The section title is the only chrome element a template may want bigger,
   smaller or wrapped independently of --chrome-size, so every knob is a var
   whose default reproduces the previous single-line ellipsis behaviour. */
.article-title-chrome {
  min-width: 0;
  max-width: 520px;
  text-align: right;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: var(--chrome-title-size, var(--chrome-size, 22px));
  line-height: var(--chrome-title-lh, inherit);
  white-space: var(--chrome-title-wrap, nowrap);
  display: var(--chrome-title-display, block);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: var(--chrome-title-lines, 1);
}
.profile-chrome {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  gap: 18px;
  text-transform: none;
}
.profile-avatar {
  width: calc(var(--chrome-size, 22px) * 2.9);
  height: calc(var(--chrome-size, 22px) * 2.9);
  object-fit: cover;
  border: 1px solid var(--hairline);
  background: var(--image-bg);
  border-radius: 14px;
}
.profile-avatar.is-round {
  border-radius: 50%;
}
.profile-copy {
  display: inline-flex;
  flex-direction: column;
  min-width: 0;
  gap: 5px;
  line-height: 1.3;
}
.profile-nameline {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  gap: 9px;
}
.profile-name {
  flex: 0 1 auto;
  max-width: 420px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: calc(var(--chrome-size, 22px) + 4px);
  font-weight: 800;
  color: var(--heading);
}
.verified-badge {
  flex: 0 0 auto;
  width: calc(var(--chrome-size, 22px) + 6px);
  height: calc(var(--chrome-size, 22px) + 6px);
  display: block;
}
.profile-handle {
  max-width: 440px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: calc(var(--chrome-size, 22px) - 1px);
  color: var(--chrome);
}
.profile-subtitle {
  max-width: 430px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: calc(var(--chrome-size, 22px) - 4px);
  color: var(--chrome);
}
.continuation-hint {
  color: var(--accent);
  font-family: var(--caption);
  font-size: calc(var(--chrome-size, 22px) - 2px);
  text-transform: none;
}
.cover-flow {
  position: relative;
  z-index: 2;
  height: 100%;
  display: flex;
  flex-direction: column;
}
.cover-title-box {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding-bottom: 8%;
}
.cover-title {
  margin: 0;
  font-family: var(--display);
  font-weight: 900;
  color: var(--h1-color, var(--heading));
  line-height: 1.26;
  letter-spacing: 0.02em;
  text-wrap: balance;
  overflow: hidden;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 4;
}
.cover-underline {
  width: 220px;
  height: 20px;
  margin-top: 44px;
  background: var(--accent);
}
.cover-profile {
  display: flex;
  align-items: center;
  gap: 24px;
}
.cover-avatar {
  width: 104px;
  height: 104px;
  object-fit: cover;
  border: 1px solid var(--hairline);
  background: var(--image-bg);
  border-radius: 22px;
}
.cover-avatar.is-round { border-radius: 50%; }
.cover-profile-copy {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.cover-profile-name {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  font-size: 34px;
  font-weight: 800;
  color: var(--heading);
}
.cover-profile-name .verified-badge {
  width: 36px;
  height: 36px;
}
.cover-profile-handle {
  font-size: 26px;
  color: var(--chrome);
}
${COVER_LAYOUT_STYLES}
${CALLOUT_STYLES}
`;

function makeTemplate(config: {
  name: TemplateId;
  displayName: string;
  description?: string;
  category: TemplateCategory;
  paletteMode: TemplatePaletteMode;
  typographyMode: TemplateTypographyMode;
  defaultCoverLayout: TemplateCoverLayout;
  className: string;
  padding: number;
  baseFontSize: number;
  lineHeightRatio: number;
  backgroundColor: string;
  chrome: { eyebrow: string; volume: string };
  vars: string;
  extras?: string;
  chromeTop?: ChromeTopRenderer;
  headerReserveMinPx?: number;
}): Template {
  const styles = `
${BASE_STYLES}
.${config.className} {
  --pad: ${config.padding}px;
  --pad-x: ${config.padding}px;
  --sans: ${SYSTEM_SANS};
  --serif: ${SYSTEM_SERIF};
  --mono: ${SYSTEM_MONO};
  --chrome-size: 22px;
  ${config.vars}
  width: 1080px;
  height: 1440px;
  padding: ${config.padding}px;
  padding-left: var(--pad-x);
  padding-right: var(--pad-x);
  padding-top: calc(${config.padding}px + var(--top-safe, 0px) + var(--header-reserve, ${HEADER_RESERVE_BASE_PX}px));
  padding-bottom: calc(${config.padding}px + var(--footer-reserve, ${FOOTER_CONTENT_RESERVE_PX}px));
  box-sizing: border-box;
  position: relative;
  overflow: hidden;
  background: var(--paper);
  color: var(--body);
  font-family: var(--body-font);
  font-size: ${config.baseFontSize}px;
  line-height: ${config.lineHeightRatio};
}
.${config.className}::before,
.${config.className}::after {
  content: "";
  position: absolute;
  pointer-events: none;
}
${config.extras || ""}
`;

  return {
    name: config.name,
    displayName: config.displayName,
    description: config.description,
    category: config.category,
    paletteMode: config.paletteMode,
    typographyMode: config.typographyMode,
    defaultCoverLayout: config.defaultCoverLayout,
    cardClassName: config.className,
    cardPadding: config.padding,
    baseFontSize: config.baseFontSize,
    lineHeightRatio: config.lineHeightRatio,
    backgroundColor: config.backgroundColor,
    styles,
    headerReserveMinPx: config.headerReserveMinPx,
    layout(
      el: HTMLElement,
      blocks: SemanticBlock[],
      page: PaginationDecision,
      context?: TemplateRenderContext
    ): void {
      layoutArticleCard(el, blocks, page, config.chrome, context, config.chromeTop);
    },
    layoutCover(el: HTMLElement, context: CoverRenderContext): void {
      layoutTitleCover(el, context);
    },
  };
}

export const editorialTemplate = makeTemplate({
  name: "editorial",
  displayName: "编辑纸",
  description: "温暖纸张与细网格，适合深度长文。",
  category: "editorial",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "classic",
  className: "sr-editorial-card",
  padding: 78,
  baseFontSize: 31,
  lineHeightRatio: 1.72,
  backgroundColor: "#F7F1E6",
  chrome: { eyebrow: "Field notes", volume: "Smart RED" },
  vars: `
    --paper: #f7f1e6;
    --heading: #211d18;
    --body: #34302a;
    --muted: #928878;
    --accent: #9a4c3f;
    --accent-soft: #d8b4a4;
    --rule: #ded2bf;
    --hairline: #d8cbb7;
    --chrome: #817465;
    --quote: #442e28;
    --quote-bg: rgba(255, 252, 246, 0.72);
    --inline-code-bg: #fbf6ed;
    --code-bg: #2e2a25;
    --code: #f3ead8;
    --table-head: #eee1ce;
    --image-bg: #e4d8c6;
    --display: var(--serif);
    --body-font: var(--sans);
    --caption: var(--sans);
    --h1: 68px;
    --h2: 52px;
    --h3: 40px;
    --h4: 34px;
    --quote-size: 36px;
    --para-gap: 24px;
  `,
  extras: `
.sr-editorial-card::before {
  inset: 0;
  background:
    linear-gradient(90deg, rgba(129,116,101,0.055) 0 1px, transparent 1px 100%),
    linear-gradient(180deg, rgba(129,116,101,0.045) 0 1px, transparent 1px 100%);
  background-size: 56px 56px;
  opacity: 0.56;
}
.sr-editorial-card::after {
  width: 236px;
  height: 236px;
  right: -82px;
  top: 140px;
  border: 2px solid rgba(154,76,63,0.22);
  border-radius: 50%;
}
.sr-editorial-card h1, .sr-editorial-card h2 { font-weight: 700; }
.sr-editorial-card h1::after, .sr-editorial-card h2::after {
  content: "";
  display: block;
  width: 84px;
  border-top: 5px solid var(--accent);
  margin-top: 20px;
}
`,
});

export const monochromeTemplate = makeTemplate({
  name: "monochrome",
  displayName: "黑白报告",
  description: "黑白研究报告，信息密度高。",
  category: "brief",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "classic",
  className: "sr-monochrome-card",
  padding: 74,
  baseFontSize: 30,
  lineHeightRatio: 1.68,
  backgroundColor: "#F7F3E9",
  chrome: { eyebrow: "Ivory ledger", volume: "Research card" },
  vars: `
    --paper: #f7f3e9;
    --heading: #111111;
    --body: #171717;
    --muted: #77736a;
    --accent: #111111;
    --accent-soft: #9f9a90;
    --rule: #111111;
    --hairline: #111111;
    --chrome: #111111;
    --quote: #111111;
    --quote-bg: transparent;
    --inline-code-bg: #ebe5d8;
    --code-bg: #111111;
    --code: #f7f3e9;
    --table-head: #e9e2d4;
    --image-bg: #dfd8ca;
    --display: var(--serif);
    --body-font: var(--sans);
    --caption: var(--mono);
    --h1: 66px;
    --h2: 50px;
    --h3: 38px;
    --h4: 32px;
    --quote-size: 38px;
    --para-gap: 22px;
  `,
  extras: `
.sr-monochrome-card { border: 18px solid #111111; }
.sr-monochrome-card::before {
  inset: 52px;
  border: 1px solid rgba(17,17,17,0.18);
}
.sr-monochrome-card blockquote {
  border-width: 3px 0;
  padding-left: 0;
  padding-right: 0;
}
.sr-monochrome-card ul li::before { border-radius: 50%; }
`,
});

export const neoGridTemplate = makeTemplate({
  name: "neo-grid",
  displayName: "新网格",
  description: "设计网格与荧光高亮，适合结构化观点。",
  category: "brief",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "poster",
  className: "sr-neo-grid-card",
  padding: 64,
  baseFontSize: 29,
  lineHeightRatio: 1.62,
  backgroundColor: "#F8F5E8",
  chrome: { eyebrow: "Signal / grid", volume: "XHS layout" },
  vars: `
    --paper: #f8f5e8;
    --heading: #101010;
    --body: #1c1c1c;
    --muted: #5d6058;
    --accent: #1f55ff;
    --accent-soft: #b8c6ff;
    --rule: #1f55ff;
    --hairline: #161616;
    --chrome: #1f55ff;
    --quote: #101010;
    --quote-bg: #eaff3f;
    --inline-code-bg: #eaff3f;
    --code-bg: #101010;
    --code: #f8f5e8;
    --table-head: #eaff3f;
    --image-bg: #dce3ff;
    --display: var(--sans);
    --body-font: var(--sans);
    --caption: var(--mono);
    --h1: 70px;
    --h2: 54px;
    --h3: 39px;
    --h4: 32px;
    --quote-size: 34px;
    --para-gap: 22px;
  `,
  extras: `
.sr-neo-grid-card::before {
  inset: 0;
  background:
    linear-gradient(90deg, rgba(31,85,255,0.17) 0 2px, transparent 2px 100%),
    linear-gradient(180deg, rgba(31,85,255,0.12) 0 2px, transparent 2px 100%);
  background-size: 72px 72px;
}
.sr-neo-grid-card h1, .sr-neo-grid-card h2, .sr-neo-grid-card h3 {
  text-transform: uppercase;
  font-weight: 900;
}
.sr-neo-grid-card h1, .sr-neo-grid-card h2 {
  display: inline;
  background: #eaff3f;
  box-shadow: 14px 0 0 #eaff3f, -10px 0 0 #eaff3f;
  line-height: 1.4;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}
.sr-neo-grid-card blockquote { box-shadow: 12px 12px 0 var(--accent); }
`,
});

export const warmZineTemplate = makeTemplate({
  name: "warm-zine",
  displayName: "暖调小志",
  description: "手作小志质感，适合个人叙事。",
  category: "editorial",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "classic",
  className: "sr-warm-zine-card",
  padding: 72,
  baseFontSize: 31,
  lineHeightRatio: 1.7,
  backgroundColor: "#F2D982",
  chrome: { eyebrow: "Pinned essay", volume: "Smart RED" },
  vars: `
    --paper: #f2d982;
    --heading: #18372f;
    --body: #22362f;
    --muted: #6b6245;
    --accent: #d14a2f;
    --accent-soft: #f09871;
    --rule: #18372f;
    --hairline: #18372f;
    --chrome: #18372f;
    --quote: #18372f;
    --quote-bg: rgba(255,246,204,0.62);
    --inline-code-bg: rgba(255,246,204,0.72);
    --code-bg: #18372f;
    --code: #fff1b8;
    --table-head: rgba(255,246,204,0.58);
    --image-bg: #e2c768;
    --display: var(--serif);
    --body-font: var(--sans);
    --caption: var(--sans);
    --h1: 64px;
    --h2: 50px;
    --h3: 38px;
    --h4: 32px;
    --quote-size: 35px;
    --para-gap: 24px;
  `,
  extras: `
.sr-warm-zine-card::before {
  inset: 0;
  opacity: 0.28;
  background:
    radial-gradient(circle at 20% 12%, rgba(255,255,255,0.5) 0 1px, transparent 2px),
    radial-gradient(circle at 80% 66%, rgba(24,55,47,0.34) 0 1px, transparent 2px);
  background-size: 28px 28px, 34px 34px;
}
.sr-warm-zine-card::after {
  left: 64px;
  top: 76px;
  width: 86px;
  height: 20px;
  border-top: 5px solid var(--accent);
  border-bottom: 5px solid var(--accent);
  transform: rotate(-7deg);
}
.sr-warm-zine-card .image-block img,
.sr-warm-zine-card blockquote {
  box-shadow: 10px 10px 0 rgba(24,55,47,0.18);
}
`,
});

export const noirMagazineTemplate = makeTemplate({
  name: "noir-magazine",
  displayName: "深夜杂志",
  description: "深色杂志版式，适合夜间与强情绪内容。",
  category: "magazine",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "poster",
  className: "sr-noir-card",
  padding: 76,
  baseFontSize: 30,
  lineHeightRatio: 1.68,
  backgroundColor: "#10100F",
  chrome: { eyebrow: "After hours", volume: "Noir issue" },
  vars: `
    --paper: #10100f;
    --heading: #fff3df;
    --body: #e8ddca;
    --muted: #8e8271;
    --accent: #ff4f8b;
    --accent-soft: #6d334a;
    --rule: #4a4037;
    --hairline: #51473e;
    --chrome: #d8c7ad;
    --quote: #fff3df;
    --quote-bg: #1e1917;
    --inline-code-bg: #221c1a;
    --code-bg: #050505;
    --code: #ffe8c5;
    --table-head: #201a17;
    --image-bg: #1d1b19;
    --display: var(--serif);
    --body-font: var(--sans);
    --caption: var(--mono);
    --h1: 68px;
    --h2: 52px;
    --h3: 38px;
    --h4: 32px;
    --quote-size: 38px;
    --para-gap: 23px;
  `,
  extras: `
.sr-noir-card::before {
  inset: 0;
  background:
    linear-gradient(135deg, rgba(255,79,139,0.17), transparent 34%),
    radial-gradient(circle at 82% 16%, rgba(255,243,223,0.12), transparent 22%);
}
.sr-noir-card::after {
  left: 0;
  bottom: 0;
  width: 100%;
  height: 210px;
  background: linear-gradient(0deg, rgba(255,79,139,0.12), transparent);
}
.sr-noir-card h1, .sr-noir-card h2 { color: var(--heading); }
.sr-noir-card blockquote {
  border-color: var(--accent);
  box-shadow: inset 8px 0 0 var(--accent);
}
.sr-noir-card .image-block img { filter: contrast(1.06) saturate(0.9); }
`,
});

export const ivoryEssayTemplate = makeTemplate({
  name: "ivory-essay",
  displayName: "象牙随笔",
  description: "象牙纸面，适合长篇阅读。",
  category: "editorial",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "classic",
  className: "sr-ivory-essay-card",
  padding: 76,
  baseFontSize: 31,
  lineHeightRatio: 1.7,
  backgroundColor: "#FBF7EE",
  chrome: { eyebrow: "Longform", volume: "Smart RED" },
  vars: `
    --paper: #fbf7ee;
    --heading: #24211c;
    --body: #37332c;
    --muted: #8f8779;
    --accent: #8d6b4f;
    --accent-soft: #d8c3aa;
    --rule: #ded3c4;
    --hairline: #d7caba;
    --chrome: #756b5e;
    --quote: #3d3027;
    --quote-bg: rgba(255,255,255,0.54);
    --inline-code-bg: #f3eadc;
    --code-bg: #2f2a24;
    --code: #fbf7ee;
    --table-head: #f0e6d7;
    --image-bg: #e7dccd;
    --display: var(--serif);
    --body-font: var(--sans);
    --caption: var(--sans);
    --h1: 64px;
    --h2: 48px;
    --h3: 38px;
    --h4: 32px;
    --quote-size: 35px;
    --para-gap: 23px;
  `,
  extras: `
.sr-ivory-essay-card::before {
  inset: 40px;
  border: 1px solid rgba(117,107,94,0.18);
}
.sr-ivory-essay-card::after {
  right: 62px;
  top: 118px;
  width: 124px;
  height: 8px;
  background: var(--accent-soft);
}
.sr-ivory-essay-card h1, .sr-ivory-essay-card h2 { font-weight: 700; }
`,
});

export const redLedgerTemplate = makeTemplate({
  name: "red-ledger",
  displayName: "红册",
  description: "红色账本感，适合清单与复盘。",
  category: "brief",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "classic",
  className: "sr-red-ledger-card",
  padding: 70,
  baseFontSize: 30,
  lineHeightRatio: 1.66,
  backgroundColor: "#F8EEE8",
  chrome: { eyebrow: "Ledger", volume: "Smart RED" },
  vars: `
    --paper: #f8eee8;
    --heading: #371b17;
    --body: #3f2b27;
    --muted: #92736b;
    --accent: #b4382e;
    --accent-soft: #e4a297;
    --rule: #c95a4f;
    --hairline: #e2b7ad;
    --chrome: #9f3f36;
    --quote: #371b17;
    --quote-bg: rgba(180,56,46,0.08);
    --inline-code-bg: #f4ded8;
    --code-bg: #361916;
    --code: #fbeee9;
    --table-head: #f1d7d0;
    --image-bg: #e8c6bf;
    --display: var(--serif);
    --body-font: var(--sans);
    --caption: var(--mono);
    --h1: 66px;
    --h2: 50px;
    --h3: 38px;
    --h4: 32px;
    --quote-size: 36px;
    --para-gap: 22px;
  `,
  extras: `
.sr-red-ledger-card::before {
  inset: 0;
  background: linear-gradient(90deg, rgba(180,56,46,0.09) 0 1px, transparent 1px 100%);
  background-size: 44px 44px;
}
.sr-red-ledger-card h1, .sr-red-ledger-card h2 {
  border-left: 10px solid var(--accent);
  padding-left: 22px;
}
`,
});

export const slateJournalTemplate = makeTemplate({
  name: "slate-journal",
  displayName: "石板手记",
  description: "石板灰手记，冷静克制。",
  category: "editorial",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "classic",
  className: "sr-slate-journal-card",
  padding: 72,
  baseFontSize: 30,
  lineHeightRatio: 1.68,
  backgroundColor: "#E9ECE8",
  chrome: { eyebrow: "Journal", volume: "Smart RED" },
  vars: `
    --paper: #e9ece8;
    --heading: #1d2628;
    --body: #263235;
    --muted: #6e7778;
    --accent: #426b70;
    --accent-soft: #a8bdbe;
    --rule: #b9c4c2;
    --hairline: #c5cecb;
    --chrome: #536365;
    --quote: #1d2628;
    --quote-bg: rgba(255,255,255,0.42);
    --inline-code-bg: #dde5e2;
    --code-bg: #1f292b;
    --code: #edf3ef;
    --table-head: #d9e1de;
    --image-bg: #d1dad7;
    --display: var(--serif);
    --body-font: var(--sans);
    --caption: var(--sans);
    --h1: 62px;
    --h2: 48px;
    --h3: 37px;
    --h4: 31px;
    --quote-size: 35px;
    --para-gap: 22px;
  `,
  extras: `
.sr-slate-journal-card::before {
  inset: 0;
  background:
    linear-gradient(180deg, rgba(66,107,112,0.08) 0 1px, transparent 1px 100%);
  background-size: 100% 46px;
}
.sr-slate-journal-card blockquote { border-left: 8px solid var(--accent); }
`,
});

export const pearlMagazineTemplate = makeTemplate({
  name: "pearl-magazine",
  displayName: "珍珠杂志",
  description: "珍珠白杂志，轻盈精致。",
  category: "magazine",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "classic",
  className: "sr-pearl-magazine-card",
  padding: 76,
  baseFontSize: 31,
  lineHeightRatio: 1.7,
  backgroundColor: "#F6F3EF",
  chrome: { eyebrow: "Magazine", volume: "Smart RED" },
  vars: `
    --paper: #f6f3ef;
    --heading: #222225;
    --body: #343338;
    --muted: #88838c;
    --accent: #6a5c88;
    --accent-soft: #c6bdda;
    --rule: #d8d2df;
    --hairline: #d6d0db;
    --chrome: #6f6976;
    --quote: #282331;
    --quote-bg: rgba(255,255,255,0.58);
    --inline-code-bg: #eee9f2;
    --code-bg: #24222a;
    --code: #f6f3ef;
    --table-head: #ebe6ef;
    --image-bg: #e0dbe4;
    --display: var(--serif);
    --body-font: var(--sans);
    --caption: var(--sans);
    --h1: 66px;
    --h2: 52px;
    --h3: 39px;
    --h4: 32px;
    --quote-size: 36px;
    --para-gap: 23px;
  `,
  extras: `
.sr-pearl-magazine-card::before {
  width: 320px;
  height: 320px;
  right: -112px;
  bottom: 120px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(106,92,136,0.14), transparent 62%);
}
.sr-pearl-magazine-card h1::first-letter,
.sr-pearl-magazine-card h2::first-letter { color: var(--accent); }
`,
});

export const inkReportTemplate = makeTemplate({
  name: "ink-report",
  displayName: "墨色报告",
  description: "墨色报告，正式克制。",
  category: "brief",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "classic",
  className: "sr-ink-report-card",
  padding: 72,
  baseFontSize: 30,
  lineHeightRatio: 1.68,
  backgroundColor: "#F4F1EA",
  chrome: { eyebrow: "Report", volume: "Smart RED" },
  vars: `
    --paper: #f4f1ea;
    --heading: #171717;
    --body: #2d2d2a;
    --muted: #77746c;
    --accent: #1f1f1c;
    --accent-soft: #aaa59b;
    --rule: #b8b2a5;
    --hairline: #cdc6b8;
    --chrome: #5f5b53;
    --quote: #171717;
    --quote-bg: rgba(0,0,0,0.035);
    --inline-code-bg: #e9e3d8;
    --code-bg: #171717;
    --code: #f4f1ea;
    --table-head: #e6dfd2;
    --image-bg: #ddd6c8;
    --display: var(--serif);
    --body-font: var(--sans);
    --caption: var(--mono);
    --h1: 64px;
    --h2: 50px;
    --h3: 38px;
    --h4: 31px;
    --quote-size: 35px;
    --para-gap: 22px;
  `,
  extras: `
.sr-ink-report-card::before {
  inset: 58px;
  border: 2px solid rgba(31,31,28,0.16);
}
.sr-ink-report-card::after {
  left: 0;
  top: 0;
  width: 240px;
  height: 240px;
  background: radial-gradient(circle at 20% 20%, rgba(0,0,0,0.1), transparent 64%);
}
.sr-ink-report-card h1, .sr-ink-report-card h2 { letter-spacing: 0; }
`,
});

// --- Brand-inspired templates (palettes/type from awesome-design-md) ---

export const claudeTemplate = makeTemplate({
  name: "claude",
  displayName: "Claude · 暖奶油",
  description: "奶油纸面、衬线标题与珊瑚色强调。",
  category: "brand",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "classic",
  className: "sr-claude-card",
  padding: 78,
  baseFontSize: 31,
  lineHeightRatio: 1.72,
  backgroundColor: "#FAF9F5",
  chrome: { eyebrow: "Anthropic", volume: "Claude" },
  vars: `
    --paper: #faf9f5;
    --heading: #141413;
    --body: #3d3d3a;
    --muted: #8e8b82;
    --accent: #cc785c;
    --accent-soft: #e3c2b4;
    --rule: #ebe6df;
    --hairline: #e6dfd8;
    --chrome: #6c6a64;
    --quote: #252523;
    --quote-bg: #f5f0e8;
    --inline-code-bg: #f5f0e8;
    --code-bg: #181715;
    --code: #faf9f5;
    --table-head: #efe9de;
    --image-bg: #efe9de;
    --display: "Tiempos Headline", "Copernicus", var(--serif);
    --body-font: var(--sans);
    --caption: var(--sans);
    --h1: 68px;
    --h2: 52px;
    --h3: 40px;
    --h4: 33px;
    --quote-size: 36px;
    --para-gap: 24px;
  `,
  extras: `
.sr-claude-card::before {
  inset: 0;
  background: radial-gradient(circle at 86% 12%, rgba(204,120,92,0.10), transparent 30%);
}
.sr-claude-card::after {
  right: 72px;
  top: 118px;
  width: 30px;
  height: 30px;
  background: conic-gradient(from 0deg, var(--accent) 0 9%, transparent 9% 25%, var(--accent) 25% 34%, transparent 34% 50%, var(--accent) 50% 59%, transparent 59% 75%, var(--accent) 75% 84%, transparent 84% 100%);
  border-radius: 50%;
  opacity: 0.5;
}
.sr-claude-card h1, .sr-claude-card h2 { font-weight: 600; }
.sr-claude-card h1::after {
  content: "";
  display: block;
  width: 72px;
  border-top: 4px solid var(--accent);
  margin-top: 18px;
}
`,
});

export const minimaxTemplate = makeTemplate({
  name: "minimax",
  displayName: "MiniMax · 极简",
  description: "纯白近黑，角落多彩渐变。",
  category: "brand",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "poster",
  className: "sr-minimax-card",
  padding: 74,
  baseFontSize: 30,
  lineHeightRatio: 1.66,
  backgroundColor: "#FFFFFF",
  chrome: { eyebrow: "MiniMax", volume: "Intelligence" },
  vars: `
    --paper: #ffffff;
    --heading: #0a0a0a;
    --body: #222222;
    --muted: #8e8e93;
    --accent: #ff5530;
    --accent-soft: #ffc9bb;
    --rule: #e5e7eb;
    --hairline: #e5e7eb;
    --chrome: #45515e;
    --quote: #0a0a0a;
    --quote-bg: #f7f8fa;
    --inline-code-bg: #f2f3f5;
    --code-bg: #0a0a0a;
    --code: #ffffff;
    --table-head: #f2f3f5;
    --image-bg: #f2f3f5;
    --display: "DM Sans", var(--sans);
    --body-font: "DM Sans", var(--sans);
    --caption: "DM Sans", var(--sans);
    --h1: 76px;
    --h2: 56px;
    --h3: 40px;
    --h4: 33px;
    --quote-size: 35px;
    --para-gap: 22px;
  `,
  extras: `
.sr-minimax-card::before {
  width: 380px;
  height: 380px;
  right: -130px;
  top: -130px;
  border-radius: 50%;
  background: conic-gradient(from 140deg, #ff5530, #ea5ec1, #a855f7, #1456f0, #ff5530);
  filter: blur(10px);
  opacity: 0.92;
}
.sr-minimax-card h1, .sr-minimax-card h2 { font-weight: 800; letter-spacing: -0.5px; }
.sr-minimax-card blockquote { border: 0; border-left: 6px solid #ff5530; border-radius: 0 10px 10px 0; }
`,
});

export const xaiTemplate = makeTemplate({
  name: "xai",
  displayName: "xAI · 暮色",
  description: "近黑画布、日落渐变与等宽标题。",
  category: "brand",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "poster",
  className: "sr-xai-card",
  padding: 76,
  baseFontSize: 30,
  lineHeightRatio: 1.66,
  backgroundColor: "#0A0A0A",
  chrome: { eyebrow: "xAI", volume: "Frontier" },
  vars: `
    --paper: #0a0a0a;
    --heading: #ffffff;
    --body: #dadbdf;
    --muted: #7d8187;
    --accent: #ff7a17;
    --accent-soft: #ffc285;
    --rule: #212327;
    --hairline: #212327;
    --chrome: #7d8187;
    --quote: #ffffff;
    --quote-bg: #191919;
    --inline-code-bg: #1a1c20;
    --code-bg: #000000;
    --code: #ffc285;
    --table-head: #1a1c20;
    --image-bg: #191919;
    --display: "Universal Sans", "Inter", var(--sans);
    --body-font: "Inter", var(--sans);
    --caption: var(--mono);
    --h1: 72px;
    --h2: 54px;
    --h3: 40px;
    --h4: 32px;
    --quote-size: 35px;
    --para-gap: 23px;
  `,
  extras: `
.sr-xai-card::before {
  left: 0;
  right: 0;
  bottom: 0;
  height: 340px;
  background: linear-gradient(0deg, rgba(255,122,23,0.18), rgba(124,58,237,0.07) 52%, transparent);
}
.sr-xai-card h1, .sr-xai-card h2, .sr-xai-card h3 { letter-spacing: -0.5px; }
.sr-xai-card blockquote { border-color: var(--accent); }
`,
});

export const lovableTemplate = makeTemplate({
  name: "lovable",
  displayName: "Lovable · 暖纸",
  description: "暖羊皮纸与圆润人文字体。",
  category: "brand",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "classic",
  className: "sr-lovable-card",
  padding: 80,
  baseFontSize: 31,
  lineHeightRatio: 1.74,
  backgroundColor: "#F7F4ED",
  chrome: { eyebrow: "Lovable", volume: "Build" },
  vars: `
    --paper: #f7f4ed;
    --heading: #1c1c1c;
    --body: #3a3935;
    --muted: #5f5f5d;
    --accent: #e8623c;
    --accent-soft: #f3b9a5;
    --rule: #eceae4;
    --hairline: #e6e3da;
    --chrome: #5f5f5d;
    --quote: #1c1c1c;
    --quote-bg: #efece5;
    --inline-code-bg: #efe9df;
    --code-bg: #1c1c1c;
    --code: #fcfbf8;
    --table-head: #efece5;
    --image-bg: #eceae4;
    --display: ${HANKEN};
    --body-font: ${HANKEN};
    --caption: ${HANKEN};
    --h1: 66px;
    --h2: 50px;
    --h3: 38px;
    --h4: 32px;
    --quote-size: 35px;
    --para-gap: 24px;
  `,
  extras: `
.sr-lovable-card::before {
  width: 320px;
  height: 320px;
  right: -120px;
  top: -110px;
  border-radius: 50%;
  background: radial-gradient(circle at 30% 30%, rgba(232,98,60,0.26), rgba(234,94,193,0.10) 55%, transparent 72%);
}
.sr-lovable-card h1, .sr-lovable-card h2, .sr-lovable-card h3 {
  font-weight: 600;
  letter-spacing: -1.4px;
}
.sr-lovable-card .image-block img { border-radius: 18px; border-color: #e6e3da; }
.sr-lovable-card blockquote {
  border: 1px solid #e6e3da;
  border-radius: 18px;
  box-shadow: inset 0 -3px 0 rgba(28,28,28,0.05);
}
.sr-lovable-card ul li::before { border-radius: 50%; }
.sr-lovable-card code { border-radius: 7px; }
.sr-lovable-card hr { border-top: 1px solid #e6e3da; }
.sr-lovable-card a { color: var(--accent); }
`,
});

export const notionTemplate = makeTemplate({
  name: "notion",
  displayName: "Notion · 三色",
  description: "三色柔和标题块与灰色提示框。",
  category: "brand",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "classic",
  className: "sr-notion-card",
  padding: 74,
  baseFontSize: 30,
  lineHeightRatio: 1.7,
  backgroundColor: "#FFFFFF",
  chrome: { eyebrow: "Notion", volume: "Workspace" },
  vars: `
    --paper: #ffffff;
    --heading: #1a1a1a;
    --body: #37352f;
    --muted: #9b9890;
    --accent: #5645d4;
    --accent-soft: #d6b6f6;
    --rule: #e5e3df;
    --hairline: #e5e3df;
    --chrome: #5645d4;
    --quote: #1a1a1a;
    --quote-bg: #e6e0f5;
    --inline-code-bg: #f0eeec;
    --code-bg: #0a1530;
    --code: #ffffff;
    --table-head: #f6f5f4;
    --image-bg: #f0eeec;
    --display: ${INTER};
    --body-font: ${INTER};
    --caption: ${INTER};
    --h1: 66px;
    --h2: 46px;
    --h3: 38px;
    --h4: 32px;
    --quote-size: 33px;
    --para-gap: 23px;
  `,
  extras: `
.sr-notion-card::before {
  left: 30px;
  top: 318px;
  width: 14px;
  height: 268px;
  background:
    radial-gradient(circle 7px at 7px 7px, #ff64c8 98%, transparent),
    radial-gradient(circle 7px at 7px 72px, #f5d75e 98%, transparent),
    radial-gradient(circle 7px at 7px 137px, #1aae39 98%, transparent),
    radial-gradient(circle 7px at 7px 202px, #0075de 98%, transparent),
    radial-gradient(circle 7px at 7px 261px, #7b3ff2 98%, transparent);
  opacity: 0.9;
}
.sr-notion-card h1 { font-weight: 800; letter-spacing: -0.5px; }
.sr-notion-card h2 {
  display: inline-block;
  font-weight: 700;
  color: #37352f;
  padding: 7px 18px;
  border-radius: 9px;
  letter-spacing: -0.3px;
}
.sr-notion-card h2:nth-of-type(3n+1) { background: #e6e0f5; }
.sr-notion-card h2:nth-of-type(3n+2) { background: #ffe8d4; }
.sr-notion-card h2:nth-of-type(3n+3) { background: #d9f3e1; }
.sr-notion-card blockquote {
  position: relative;
  border: 0;
  border-radius: 8px;
  background: #f1f1ef;
  color: var(--body);
  font-family: ${INTER};
  font-weight: 500;
  padding: 24px 30px 24px 66px;
}
.sr-notion-card blockquote::before {
  content: "";
  position: absolute;
  left: 26px;
  top: 30px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--accent);
}
.sr-notion-card .wikilink {
  border: 0;
  border-radius: 5px;
  padding: 1px 9px;
  background: rgba(123,63,242,0.13);
  color: #6a3fd0;
}
.sr-notion-card code {
  border: 0;
  border-radius: 5px;
  background: #f1eff4;
  color: #c5483f;
}
.sr-notion-card .image-block img { border-radius: 10px; }
`,
});

export const figmaTemplate = makeTemplate({
  name: "figma",
  displayName: "Figma · 霓虹",
  description: "黑白编辑器与霓虹高亮标题。",
  category: "brand",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "poster",
  className: "sr-figma-card",
  padding: 72,
  baseFontSize: 30,
  lineHeightRatio: 1.64,
  backgroundColor: "#FFFFFF",
  chrome: { eyebrow: "Figma", volume: "Design" },
  vars: `
    --paper: #ffffff;
    --heading: #000000;
    --body: #1a1a1a;
    --muted: #6b6b6b;
    --accent: #ff3d8b;
    --accent-soft: #c5b0f4;
    --rule: #e6e6e6;
    --hairline: #e6e6e6;
    --chrome: #000000;
    --quote: #000000;
    --quote-bg: #dceeb1;
    --inline-code-bg: #f7f7f5;
    --code-bg: #1f1d3d;
    --code: #ffffff;
    --table-head: #f4ecd6;
    --image-bg: #f7f7f5;
    --display: "figmaSans", var(--sans);
    --body-font: var(--sans);
    --caption: var(--mono);
    --h1: 70px;
    --h2: 54px;
    --h3: 40px;
    --h4: 32px;
    --quote-size: 34px;
    --para-gap: 22px;
  `,
  extras: `
.sr-figma-card::before {
  right: 60px;
  top: 122px;
  width: 116px;
  height: 116px;
  background: #c5b0f4;
  transform: rotate(-8deg);
  border-radius: 18px;
  opacity: 0.9;
}
.sr-figma-card::after {
  left: 68px;
  bottom: 116px;
  width: 84px;
  height: 84px;
  background: #c8e6cd;
  border-radius: 50%;
  opacity: 0.9;
}
.sr-figma-card h1, .sr-figma-card h2 { font-weight: 800; }
.sr-figma-card h1 {
  display: inline;
  background: #dceeb1;
  box-shadow: 12px 0 0 #dceeb1, -8px 0 0 #dceeb1;
  line-height: 1.4;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}
.sr-figma-card blockquote { border: 0; border-radius: 16px; }
.sr-figma-card .image-block img { border-radius: 12px; }
`,
});

export const appleTemplate = makeTemplate({
  name: "apple",
  displayName: "Apple · 留白",
  description: "超大紧排标题与充足留白。",
  category: "brand",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "classic",
  className: "sr-apple-card",
  padding: 88,
  baseFontSize: 32,
  lineHeightRatio: 1.7,
  backgroundColor: "#FFFFFF",
  chrome: { eyebrow: "Apple", volume: "Newsroom" },
  vars: `
    --paper: #ffffff;
    --heading: #1d1d1f;
    --body: #1d1d1f;
    --muted: #86868b;
    --accent: #0066cc;
    --accent-soft: #d2d2d7;
    --rule: #f0f0f0;
    --hairline: #e0e0e0;
    --chrome: #86868b;
    --quote: #1d1d1f;
    --quote-bg: #f5f5f7;
    --inline-code-bg: #f5f5f7;
    --code-bg: #1d1d1f;
    --code: #f5f5f7;
    --table-head: #f5f5f7;
    --image-bg: #f5f5f7;
    --display: ${INTER};
    --body-font: ${INTER};
    --caption: ${INTER};
    --h1: 92px;
    --h2: 60px;
    --h3: 43px;
    --h4: 34px;
    --quote-size: 42px;
    --para-gap: 28px;
  `,
  extras: `
.sr-apple-card h1 { font-weight: 700; letter-spacing: -3px; line-height: 1.03; }
.sr-apple-card h2 { font-weight: 700; letter-spacing: -1.6px; }
.sr-apple-card h3 { font-weight: 600; letter-spacing: -1px; }
.sr-apple-card .image-block img {
  border: 0;
  border-radius: 18px;
  box-shadow: 0 22px 60px rgba(0,0,0,0.12);
}
.sr-apple-card blockquote {
  border: 0;
  text-align: center;
  font-weight: 600;
  letter-spacing: -0.8px;
  color: var(--heading);
}
.sr-apple-card a { color: var(--accent); text-decoration: none; font-weight: 500; }
.sr-apple-card hr { border-top: 1px solid var(--hairline); }
`,
});

export const theVergeTemplate = makeTemplate({
  name: "the-verge",
  displayName: "The Verge · 酸绿",
  description: "近黑底色、酸薄荷与紫外强调。",
  category: "brand",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "poster",
  className: "sr-the-verge-card",
  padding: 74,
  baseFontSize: 30,
  lineHeightRatio: 1.62,
  backgroundColor: "#131313",
  chrome: { eyebrow: "The Verge", volume: "StoryStream" },
  vars: `
    --paper: #131313;
    --heading: #ffffff;
    --body: #e9e9e9;
    --muted: #949494;
    --accent: #3cffd0;
    --accent-soft: #5200ff;
    --rule: #2d2d2d;
    --hairline: #313131;
    --chrome: #3cffd0;
    --quote: #131313;
    --quote-bg: #3cffd0;
    --inline-code-bg: #2d2d2d;
    --code-bg: #000000;
    --code: #3cffd0;
    --table-head: #2d2d2d;
    --image-bg: #2d2d2d;
    --display: "Haettenschweiler", "Arial Narrow", "Impact", var(--sans);
    --body-font: var(--sans);
    --caption: var(--mono);
    --h1: 86px;
    --h2: 60px;
    --h3: 42px;
    --h4: 33px;
    --quote-size: 34px;
    --para-gap: 22px;
  `,
  extras: `
.sr-the-verge-card h1, .sr-the-verge-card h2 {
  text-transform: uppercase;
  font-weight: 900;
  letter-spacing: -0.5px;
  line-height: 0.98;
}
.sr-the-verge-card blockquote {
  color: #000000;
  border: 2px solid #5200ff;
  border-radius: 26px;
}
.sr-the-verge-card code { border-color: var(--accent); }
.sr-the-verge-card .image-block img { border-radius: 22px; border-color: #313131; }
`,
});

export const wiredTemplate = makeTemplate({
  name: "wired",
  displayName: "Wired · 黑白",
  description: "黑白杂志、高瘦衬线刊头与首字下沉。",
  category: "brand",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "split",
  className: "sr-wired-card",
  padding: 76,
  baseFontSize: 31,
  lineHeightRatio: 1.74,
  backgroundColor: "#FFFFFF",
  chrome: { eyebrow: "Wired", volume: "连线" },
  vars: `
    --paper: #ffffff;
    --heading: #000000;
    --body: #1a1a1a;
    --muted: #757575;
    --accent: #057dbc;
    --accent-soft: #b8dcef;
    --rule: #000000;
    --hairline: #e0e0e0;
    --chrome: #000000;
    --quote: #000000;
    --quote-bg: #f5f5f5;
    --inline-code-bg: #f5f5f5;
    --code-bg: #000000;
    --code: #ffffff;
    --table-head: #f5f5f5;
    --image-bg: #f5f5f5;
    --display: ${PLAYFAIR};
    --body-font: ${SOURCE_SERIF};
    --caption: var(--sans);
    --h1: 94px;
    --h2: 60px;
    --h3: 42px;
    --h4: 33px;
    --quote-size: 38px;
    --para-gap: 24px;
  `,
  extras: `
.sr-wired-card h1 {
  font-weight: 800;
  letter-spacing: -1.5px;
  line-height: 0.98;
  padding-bottom: 20px;
  border-bottom: 6px solid #000000;
}
.sr-wired-card h2, .sr-wired-card h3 { font-weight: 700; letter-spacing: -0.5px; line-height: 1.04; }
.sr-wired-card .article-flow > p:first-of-type::first-letter {
  float: left;
  font-family: ${PLAYFAIR};
  font-weight: 800;
  font-size: 112px;
  line-height: 0.74;
  margin: 10px 16px 0 0;
  color: #000000;
}
.sr-wired-card blockquote {
  border: 0;
  border-left: 6px solid #000000;
  font-family: ${PLAYFAIR};
  font-style: italic;
}
.sr-wired-card hr { border-top: 4px solid #000000; }
.sr-wired-card a { color: var(--accent); }
`,
});

// 暖阳文艺 — ported from note-to-red's "warm" theme: cream paper with a
// saddle-brown / copper palette and a CJK serif voice.
export const warmSunTemplate = makeTemplate({
  name: "warm-sun",
  displayName: "暖阳文艺",
  description: "暖阳纸色，适合温和的随笔。",
  category: "editorial",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "classic",
  className: "sr-warm-sun-card",
  padding: 78,
  baseFontSize: 31,
  lineHeightRatio: 1.75,
  backgroundColor: "#FFFAF5",
  chrome: { eyebrow: "暖阳手记", volume: "Smart RED" },
  vars: `
    --paper: #fffaf5;
    --heading: #8b4513;
    --body: #5a4a42;
    --muted: #b87333;
    --accent: #b87333;
    --accent-soft: #deb887;
    --strong-color: #d2691e;
    --rule: #deb887;
    --hairline: #ecd9c3;
    --chrome: #a9763f;
    --quote: #b87333;
    --quote-bg: #fdf3e7;
    --inline-code-bg: #fff6e9;
    --code-bg: #fff6e9;
    --code: #8b4513;
    --table-head: #f7e8d6;
    --image-bg: #f7ead9;
    --display: var(--serif);
    --body-font: var(--serif);
    --caption: var(--serif);
    /* 66px 下 20 字上下的中英混排标题会挤成三行（拉丁词不能断开），balance
       把三行都压到六成宽，观感很差。60px 让同一批标题落回两行、末行填到 95%。 */
    --h1: 60px;
    --h2: 50px;
    --h3: 40px;
    --h4: 34px;
    --quote-size: 35px;
    --para-gap: 24px;
    /* 对标 note-to-red：去掉报刊味的全大写与上下分隔线，并把 section title
       从 --chrome-size 解耦，好让名片头单独放大而标题不跟着涨（见
       docs/warm-sun-layout-spec.md）。 */
    --chrome-transform: none;
    --chrome-rule: 0;
    --chrome-title-size: 26px;
    --chrome-title-lh: 1.35;
    --chrome-title-wrap: normal;
    --chrome-title-lines: 2;
    --chrome-title-display: -webkit-box;
  `,
  extras: `
.sr-warm-sun-card em { color: #b87333; font-style: italic; }
.sr-warm-sun-card h1, .sr-warm-sun-card h2, .sr-warm-sun-card h3 { font-weight: 600; }
.sr-warm-sun-card h2::after {
  content: "";
  display: block;
  width: 72px;
  border-top: 4px solid var(--accent-soft);
  margin-top: 18px;
}
.sr-warm-sun-card blockquote {
  border: 0;
  border-left: 8px solid #deb887;
  background: linear-gradient(90deg, rgba(222,184,135,0.18), rgba(222,184,135,0.02));
  font-style: italic;
}
.sr-warm-sun-card .code-block { border-radius: 8px; overflow: hidden; border-color: rgba(184,115,51,0.5); }
.sr-warm-sun-card .code-block figcaption { border-color: rgba(184,115,51,0.3); }
.sr-warm-sun-card a { color: #d2691e; }
`,
});

// 备忘录 — iOS Notes skeuomorph in its light colorway (the dark original reads
// poorly in Xiaohongshu's two-column feed). The nav bar replaces the profile
// header via chromeTop, so headerReserveMinPx must cover its height.
const MEMO_NAV_SVG = {
  back: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 4.5 L7.5 12 L14.5 19.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  share: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2v11" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M8.4 6.6 L12 3 L15.6 6.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 10.4 H6.2 V20.4 H17.8 V10.4 H16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  more: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.6" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="7.6" cy="12" r="1.35" fill="currentColor"/><circle cx="12" cy="12" r="1.35" fill="currentColor"/><circle cx="16.4" cy="12" r="1.35" fill="currentColor"/></svg>`,
};

const memoChromeTop: ChromeTopRenderer = () => `
  <span class="memo-nav-back">${MEMO_NAV_SVG.back}<span>笔记</span></span>
  <span class="memo-nav-actions">${MEMO_NAV_SVG.share}${MEMO_NAV_SVG.more}</span>
`;

// Colorway = notes chrome × warm theme, matching how the reference posts pair
// them: cream paper, golden nav, a brown ladder for heading levels and the
// warm theme's orange bold (#d2691e) / copper italic (#b87333).
export const memoTemplate = makeTemplate({
  name: "memo",
  displayName: "备忘录",
  description: "仿系统备忘录，轻松日常。",
  category: "brief",
  paletteMode: "legacy-custom",
  typographyMode: "fixed",
  defaultCoverLayout: "classic",
  className: "sr-memo-card",
  padding: 72,
  baseFontSize: 31,
  lineHeightRatio: 1.7,
  backgroundColor: "#FCF4E5",
  chrome: { eyebrow: "备忘录", volume: "Smart RED" },
  chromeTop: memoChromeTop,
  headerReserveMinPx: 110,
  vars: `
    --paper: #fcf4e5;
    --heading: #8b4513;
    --h1-color: #703a12;
    --h2-color: #a0522d;
    --h3-color: #b86a28;
    --body: #3a342c;
    --muted: #a08e76;
    --accent: #d2691e;
    --accent-soft: #f8c744;
    --strong-color: #d2691e;
    --rule: #ecdfc8;
    --hairline: #eadfca;
    --chrome: #e2a500;
    --quote: #8a6a4a;
    --quote-bg: #f8eed9;
    --inline-code-bg: #f8eed9;
    --code-bg: #f6ecd8;
    --code: #5a4a42;
    --table-head: #f6ecd8;
    --image-bg: #f3e8d2;
    --display: var(--sans);
    --body-font: var(--sans);
    --caption: var(--sans);
    --h1: 68px;
    --h2: 50px;
    --h3: 40px;
    --h4: 34px;
    --quote-size: 34px;
    --para-gap: 24px;
  `,
  extras: `
.sr-memo-card .card-chrome.top {
  border-bottom: none;
  text-transform: none;
  color: var(--chrome);
  font-size: 40px;
}
.sr-memo-card .memo-nav-back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
}
.sr-memo-card .memo-nav-back svg { width: 42px; height: 42px; }
.sr-memo-card .memo-nav-actions {
  display: inline-flex;
  align-items: center;
  gap: 34px;
}
.sr-memo-card .memo-nav-actions svg { width: 46px; height: 46px; }
.sr-memo-card h1, .sr-memo-card h2 { font-weight: 800; letter-spacing: -0.5px; }
.sr-memo-card h3 { font-weight: 700; }
.sr-memo-card em { color: #b87333; }
.sr-memo-card blockquote {
  border: 0;
  border-left: 6px solid var(--accent-soft);
  border-radius: 4px;
}
.sr-memo-card ul li::before { background: var(--accent-soft); }
.sr-memo-card .code-block { border-radius: 10px; overflow: hidden; }
`,
});

export const dataBriefTemplate = makeTemplate({
  name: "data-brief",
  displayName: "数据简报",
  description: "结构清楚的简报版式，适合分析、复盘和含表格的文章。",
  category: "featured",
  paletteMode: "semantic",
  typographyMode: "fixed",
  defaultCoverLayout: "classic",
  className: "sr-data-brief-card",
  padding: 72,
  baseFontSize: 33,
  lineHeightRatio: 1.66,
  backgroundColor: "#F2F5F4",
  chrome: { eyebrow: "工作简报", volume: "Smart RED" },
  vars: `
    --paper: #f2f5f4;
    --heading: #17322d;
    --body: #263a36;
    --muted: #667c77;
    --accent: #2e6b5f;
    --accent-soft: #d7e5df;
    --strong-color: #1f5a4f;
    --highlight-color: #cfe4da;
    --rule: #c8d7d1;
    --hairline: #d6e1dd;
    --chrome: #5e7a73;
    --quote: #143f37;
    --quote-bg: #e5f0eb;
    --inline-code-bg: #e1ece7;
    --code-bg: #17332d;
    --code: #f1f7f4;
    --table-head: #d7e5df;
    --image-bg: #dce8e3;
    --display: var(--sans);
    --body-font: var(--sans);
    --caption: var(--mono);
    --h1: 58px;
    --h2: 46px;
    --h3: 38px;
    --h4: 33px;
    --quote-size: 31px;
    --para-gap: 24px;
  `,
  extras: `
.sr-data-brief-card .card-chrome { text-transform: none; letter-spacing: 0.02em; }
.sr-data-brief-card .card-chrome.top {
  border-bottom: 3px solid var(--accent);
  padding-bottom: 18px;
}
.sr-data-brief-card .card-chrome.bottom { border-top: 1px solid var(--rule); }
.sr-data-brief-card .card-chrome.top .article-title-chrome {
  font-family: var(--mono);
  font-size: calc(var(--chrome-size) * 0.82);
}
.sr-data-brief-card h1 { letter-spacing: -0.5px; }
.sr-data-brief-card h2 {
  border-top: 2px solid var(--rule);
  padding-top: 18px;
  letter-spacing: -0.3px;
}
.sr-data-brief-card h2::before {
  content: "§";
  margin-right: 0.35em;
  color: var(--accent);
  font-family: var(--mono);
  font-size: 0.6em;
  vertical-align: 0.18em;
}
.sr-data-brief-card blockquote {
  border: 0;
  border-left: 4px solid var(--accent);
  background: var(--quote-bg);
  padding: 20px 24px;
  font-family: var(--sans);
  font-size: var(--quote-size);
}
.sr-data-brief-card blockquote::before {
  content: "要点";
  display: block;
  margin-bottom: 8px;
  font: 700 16px/1 var(--mono);
  letter-spacing: 0.16em;
  color: var(--accent);
}
.sr-data-brief-card ul li::before {
  width: 10px;
  height: 10px;
  top: 0.72em;
  border-radius: 1px;
}
.sr-data-brief-card ol li::before { font-weight: 700; }
.sr-data-brief-card table {
  border-top: 2px solid var(--accent);
  border-bottom: 1px solid var(--rule);
  font-size: 0.78em;
}
.sr-data-brief-card th,
.sr-data-brief-card td {
  border-left: 0;
  border-right: 0;
  border-top: 0;
  border-bottom: 1px solid var(--hairline);
}
.sr-data-brief-card th {
  font-family: var(--mono);
  font-size: 0.72em;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  border-bottom: 1px solid var(--rule);
}
.sr-data-brief-card .code-block { border-left: 6px solid var(--accent); }
.sr-data-brief-card .cover-title { letter-spacing: 0; }
.sr-data-brief-card .cover-flow::before {
  content: "工作简报 · 数据复盘";
  display: block;
  padding-bottom: 20px;
  border-bottom: 3px solid var(--accent);
  font-family: var(--mono);
  font-size: var(--chrome-size);
  letter-spacing: 0.12em;
  color: var(--accent);
}
`,
});

export const letterTemplate = makeTemplate({
  name: "letter",
  displayName: "手写信笺",
  description: "纸面与手写体气质，适合叙事、个人故事和长信。",
  category: "featured",
  paletteMode: "semantic",
  typographyMode: "fixed",
  defaultCoverLayout: "classic",
  className: "sr-letter-card",
  padding: 84,
  baseFontSize: 33,
  lineHeightRatio: 1.9,
  backgroundColor: "#FBF7EF",
  chrome: { eyebrow: "手记", volume: "Smart RED" },
  vars: `
    --paper: #fbf7ef;
    --heading: #2f2a24;
    --body: #3c362e;
    --muted: #8b7f6d;
    --accent: #a6532f;
    --accent-soft: #e8d3c3;
    --strong-color: #8c4326;
    --highlight-color: #f0dfc8;
    --rule: #ded2c0;
    --hairline: #e4d9c8;
    --chrome: #8b7f6d;
    --quote: #5c4b3a;
    --quote-bg: transparent;
    --inline-code-bg: #efe3d2;
    --code-bg: #2f2a24;
    --code: #fbf7ef;
    --table-head: #f0e5d4;
    --image-bg: #efe4d3;
    --display: var(--serif);
    --body-font: "LXGW WenKai", "LXGW WenKai Screen", "Kaiti SC", "KaiTi", "Songti SC", serif;
    --caption: var(--serif);
    --h1: 56px;
    --h2: 46px;
    --h3: 38px;
    --h4: 33px;
    --quote-size: 35px;
    --para-gap: 26px;
  `,
  extras: `
.sr-letter-card::before {
  inset: 0;
  background: linear-gradient(90deg, transparent 0 78px, rgba(166, 83, 47, 0.09) 78px 79px, transparent 79px);
}
.sr-letter-card::after { content: none; }
.sr-letter-card .card-chrome {
  text-transform: none;
  font-family: var(--caption);
  letter-spacing: 0.08em;
}
.sr-letter-card .card-chrome.top { border-bottom: 1px solid var(--rule); }
.sr-letter-card .card-chrome.bottom { border-top: 1px solid var(--rule); }
.sr-letter-card h1,
.sr-letter-card h2 { font-weight: 600; }
.sr-letter-card h2 {
  border-bottom: 1px solid var(--accent-soft);
  padding-bottom: 10px;
}
.sr-letter-card p { text-indent: 2em; }
.sr-letter-card blockquote {
  position: relative;
  border: 0;
  padding: 4px 0 4px 34px;
  background: transparent;
  font-family: var(--caption);
  color: var(--quote);
}
.sr-letter-card blockquote::before {
  content: "“";
  position: absolute;
  left: 0;
  top: -0.14em;
  color: var(--accent-soft);
  font-family: var(--serif);
  font-size: 2.2em;
  line-height: 1;
}
.sr-letter-card ul li::before {
  width: 12px;
  height: 2px;
  top: 0.95em;
  background: var(--accent);
}
.sr-letter-card ol li::before { font-weight: 700; }
.sr-letter-card table { font-size: 0.78em; }
.sr-letter-card th {
  background: transparent;
  border-bottom: 2px solid var(--accent-soft);
}
.sr-letter-card .image-block img {
  border: 8px solid #ffffff;
  box-shadow: 0 6px 18px rgba(60, 45, 30, 0.16);
}
.sr-letter-card .cover-title { letter-spacing: 0; }
.sr-letter-card .cover-flow::before {
  content: "见字如面";
  display: block;
  padding-bottom: 24px;
  border-bottom: 1px solid var(--accent-soft);
  font-family: var(--caption);
  font-size: var(--chrome-size);
  letter-spacing: 0.24em;
  color: var(--accent);
}
.sr-letter-card .cover-title { font-weight: 600; }
.sr-letter-card .cover-underline { width: 150px; height: 10px; }
`,
});

export const dossierTemplate = makeTemplate({
  name: "dossier",
  displayName: "档案夹",
  description: "案卷式版式，适合案例复盘、调查和带备注的长文。",
  category: "featured",
  paletteMode: "semantic",
  typographyMode: "fixed",
  defaultCoverLayout: "split",
  className: "sr-dossier-card",
  padding: 70,
  baseFontSize: 31,
  lineHeightRatio: 1.7,
  backgroundColor: "#EEECE6",
  chrome: { eyebrow: "案卷", volume: "Smart RED" },
  vars: `
    --paper: #eeece6;
    --heading: #1c242a;
    --body: #2a3339;
    --muted: #6e787d;
    --accent: #a33b31;
    --accent-soft: #d9c3be;
    --strong-color: #8e2f27;
    --highlight-color: #e8d9b8;
    --rule: #bdb9ae;
    --hairline: #d2cec4;
    --chrome: #5e6a70;
    --quote: #2a3339;
    --quote-bg: #e5e2da;
    --inline-code-bg: #e2ded4;
    --code-bg: #1c242a;
    --code: #eeece6;
    --table-head: #ddd9cf;
    --image-bg: #ddd9cf;
    --display: var(--sans);
    --body-font: var(--sans);
    --caption: var(--mono);
    --h1: 56px;
    --h2: 44px;
    --h3: 36px;
    --h4: 31px;
    --quote-size: 31px;
    --para-gap: 22px;
  `,
  extras: `
.sr-dossier-card::before {
  inset: 0 auto 0 0;
  width: 10px;
  background: var(--accent);
}
.sr-dossier-card::after { content: none; }
.sr-dossier-card .card-chrome { letter-spacing: 0.14em; }
.sr-dossier-card .card-chrome.top {
  border-bottom: 3px double var(--rule);
  padding-bottom: 18px;
}
.sr-dossier-card .card-chrome.bottom { border-top: 3px double var(--rule); }
.sr-dossier-card h1 { letter-spacing: -0.5px; }
.sr-dossier-card h2 {
  border-left: 6px solid var(--accent);
  padding-left: 18px;
}
.sr-dossier-card blockquote {
  position: relative;
  border: 1px dashed var(--rule);
  background: var(--quote-bg);
  padding: 28px;
  font-family: var(--sans);
}
.sr-dossier-card blockquote::before {
  content: "备注";
  position: absolute;
  top: -12px;
  left: 18px;
  padding: 0 8px;
  background: var(--paper);
  color: var(--accent);
  font: 700 15px/1.6 var(--mono);
  letter-spacing: 0.16em;
}
.sr-dossier-card ul li::before {
  width: 12px;
  height: 2px;
  top: 0.9em;
  background: var(--accent);
}
.sr-dossier-card ol li::before { font-weight: 700; }
.sr-dossier-card table { border: 2px solid var(--rule); }
.sr-dossier-card th {
  background: transparent;
  border-bottom: 2px solid var(--accent);
  letter-spacing: 0.08em;
}
.sr-dossier-card td { border-left: 0; border-right: 0; }
.sr-dossier-card .code-block { border-left: 6px solid var(--accent); }
.sr-dossier-card .cover-title { letter-spacing: 0; }
.sr-dossier-card .cover-flow::before {
  content: "案卷 · 内部复盘";
  display: block;
  padding-bottom: 20px;
  border-bottom: 3px double var(--rule);
  font-family: var(--mono);
  font-size: var(--chrome-size);
  letter-spacing: 0.16em;
  color: var(--accent);
}
`,
});

const freshSizes = freshHeadingSizes(DEFAULT_FRESH_READING.fontSize);

export const freshEditorialTemplate = makeTemplate({
  name: "fresh-editorial",
  displayName: "清爽编辑版",
  description: "冷浅灰正文与青灰封面，阅读档位可切换。",
  category: "featured",
  paletteMode: "semantic",
  typographyMode: "scaled",
  defaultCoverLayout: "classic",
  className: "sr-fresh-editorial-card",
  padding: FRESH_DESIGN.padding,
  baseFontSize: DEFAULT_FRESH_READING.fontSize,
  lineHeightRatio: FRESH_DESIGN.lineHeight,
  backgroundColor: FRESH_DESIGN.paper,
  headerReserveMinPx: 72,
  chrome: { eyebrow: "阅读手记", volume: "Smart RED" },
  vars: `
    --paper: ${FRESH_DESIGN.paper};
    --cover-paper: ${FRESH_DESIGN.coverPaper};
    --heading: ${FRESH_DESIGN.body};
    --body: ${FRESH_DESIGN.body};
    --muted: ${FRESH_DESIGN.muted};
    --accent: ${FRESH_DESIGN.accent};
    --accent-soft: ${FRESH_DESIGN.highlight};
    --strong-color: ${FRESH_DESIGN.strong};
    --highlight-color: ${FRESH_DESIGN.highlight};
    --rule: ${FRESH_DESIGN.rule};
    --hairline: ${FRESH_DESIGN.rule};
    --chrome: ${FRESH_DESIGN.muted};
    --quote: ${FRESH_DESIGN.strong};
    --quote-bg: transparent;
    --inline-code-bg: ${FRESH_DESIGN.highlight};
    --code-bg: ${FRESH_DESIGN.body};
    --code: ${FRESH_DESIGN.paper};
    --table-head: ${FRESH_DESIGN.highlight};
    --image-bg: ${FRESH_DESIGN.coverPaper};
    --display: ${FRESH_DESIGN.displayFont};
    --body-font: ${FRESH_DESIGN.bodyFont};
    --caption: ${FRESH_DESIGN.bodyFont};
    --h1: ${freshSizes[0]}px;
    --h2: ${freshSizes[1]}px;
    --h3: ${freshSizes[2]}px;
    --h4: ${freshSizes[3]}px;
    --quote-size: 1em;
    --para-gap: ${DEFAULT_FRESH_READING.spacing}px;
    --chrome-size: ${DEFAULT_FRESH_READING.chromeFontSize}px;
    --chrome-transform: none;
    --space-1: 8px;
    --space-2: 16px;
    --space-3: 24px;
    --space-4: 32px;
    --space-5: 48px;
    --space-6: 64px;
  `,
  extras: `
.sr-fresh-editorial-card {
  display: flex;
  flex-direction: column;
  padding: var(--pad) var(--pad-x, var(--pad));
  padding-top: calc(var(--pad) + var(--top-safe, 0px));
  overflow-wrap: anywhere;
}
.sr-fresh-editorial-card::before,
.sr-fresh-editorial-card::after { content: none; }
.sr-fresh-editorial-card .article-flow {
  order: 1;
  flex: 1 1 0;
  min-height: 0;
  height: auto;
}
.sr-fresh-editorial-card .card-chrome {
  position: static;
  flex: none;
  min-width: 0;
  text-transform: none;
}
.sr-fresh-editorial-card .card-chrome.top {
  order: 0;
  min-height: var(--header-reserve);
  align-items: flex-start;
  padding-bottom: var(--space-2);
  border-bottom: none;
  line-height: 1.25;
}
.sr-fresh-editorial-card .card-chrome.bottom {
  order: 2;
  min-height: var(--footer-reserve);
  padding-top: var(--space-1);
  gap: var(--space-3);
}
.sr-fresh-editorial-card .article-title-chrome { max-width: 52%; }
.sr-fresh-editorial-card h1,
.sr-fresh-editorial-card h2 {
  font-weight: 700;
  line-height: ${FRESH_DESIGN.headingLineHeight};
  margin: 1.05em 0 0.55em;
  text-wrap: balance;
}
.sr-fresh-editorial-card h3,
.sr-fresh-editorial-card h4,
.sr-fresh-editorial-card h5,
.sr-fresh-editorial-card h6 {
  line-height: ${FRESH_DESIGN.headingLineHeight};
  font-weight: 700;
  margin: 0.85em 0 0.45em;
}
.sr-fresh-editorial-card .article-flow > :first-child { margin-top: 0; }
.sr-fresh-editorial-card p { text-align: left; }
.sr-fresh-editorial-card strong { font-weight: 700; }
.sr-fresh-editorial-card mark { box-decoration-break: clone; -webkit-box-decoration-break: clone; }
.sr-fresh-editorial-card li { margin-bottom: 0.4em; padding-left: 1.15em; }
.sr-fresh-editorial-card ul li::before {
  width: 0.2em;
  height: 0.2em;
  top: 0.78em;
  left: 0.36em;
  border-radius: 50%;
}
.sr-fresh-editorial-card ol li::before { font-size: 0.56em; top: 0.35em; }
.sr-fresh-editorial-card .task-item { padding-left: 0; gap: 0.5em; }
.sr-fresh-editorial-card .task-item > span { display: block; }
.sr-fresh-editorial-card .task-box { margin-top: 0.4em; }
.sr-fresh-editorial-card blockquote {
  font-family: var(--body-font);
  font-size: var(--quote-size);
  line-height: ${FRESH_DESIGN.lineHeight};
  margin: 0.8em 0;
  padding: 0.65em 0.9em;
  border: 0;
  border-left: 4px solid var(--accent);
  background: rgba(49, 92, 103, 0.055);
}
.sr-fresh-editorial-card table { font-size: 0.78em; line-height: 1.5; }
.sr-fresh-editorial-card th,
.sr-fresh-editorial-card td { padding: 0.5em 0.55em; overflow-wrap: anywhere; }
.sr-fresh-editorial-card th { background: var(--accent-soft); }
.sr-fresh-editorial-card .code-block pre { font-size: 0.76em; }
.sr-fresh-editorial-card .image-block figcaption,
.sr-fresh-editorial-card .code-block figcaption { font-size: var(--chrome-size); }
.sr-fresh-editorial-card.is-cover {
  padding-top: calc(var(--pad) + var(--header-reserve));
  padding-bottom: calc(var(--pad) + var(--footer-reserve));
}
.sr-fresh-editorial-card .cover-flow {
  flex: 1 1 0;
  min-height: 0;
  height: auto;
}
.sr-fresh-editorial-card .cover-flow::before {
  content: "阅读手记";
  display: block;
  padding-bottom: var(--space-3);
  border-bottom: 2px solid var(--accent);
  font-family: var(--caption);
  font-size: var(--chrome-size);
  color: var(--accent);
  letter-spacing: 0.16em;
}
.sr-fresh-editorial-card .cover-title-box { padding-bottom: var(--space-4); }
.sr-fresh-editorial-card .cover-title {
  display: block;
  overflow: visible;
  -webkit-line-clamp: unset;
  margin: 0;
  font-weight: 700;
  line-height: ${FRESH_DESIGN.headingLineHeight};
  letter-spacing: 0;
  overflow-wrap: anywhere;
}
.sr-fresh-editorial-card .cover-underline {
  width: 120px;
  height: var(--space-1);
  margin-top: var(--space-4);
}
.sr-fresh-editorial-card .cover-profile { gap: var(--space-3); }
.sr-fresh-editorial-card .cover-profile-name { font-size: 36px; }
.sr-fresh-editorial-card .cover-profile-handle { font-size: var(--chrome-size); }
.sr-fresh-editorial-card .cover-profile-copy { overflow-wrap: anywhere; }
`,
});

export const templates = [
  swissGalleryTemplate,
  chromaticPosterTemplate,
  inkEditorialTemplate,
  freshEditorialTemplate,
  dataBriefTemplate,
  letterTemplate,
  dossierTemplate,
  editorialTemplate,
  monochromeTemplate,
  neoGridTemplate,
  warmZineTemplate,
  warmSunTemplate,
  memoTemplate,
  noirMagazineTemplate,
  ivoryEssayTemplate,
  redLedgerTemplate,
  slateJournalTemplate,
  pearlMagazineTemplate,
  inkReportTemplate,
  claudeTemplate,
  minimaxTemplate,
  xaiTemplate,
  lovableTemplate,
  notionTemplate,
  figmaTemplate,
  appleTemplate,
  theVergeTemplate,
  wiredTemplate,
] as const;

export const templateMap: Record<TemplateId, Template> = {
  "swiss-gallery": swissGalleryTemplate,
  "chromatic-poster": chromaticPosterTemplate,
  "ink-editorial": inkEditorialTemplate,
  "fresh-editorial": freshEditorialTemplate,
  "data-brief": dataBriefTemplate,
  letter: letterTemplate,
  dossier: dossierTemplate,
  editorial: editorialTemplate,
  monochrome: monochromeTemplate,
  "neo-grid": neoGridTemplate,
  "warm-zine": warmZineTemplate,
  "warm-sun": warmSunTemplate,
  memo: memoTemplate,
  "noir-magazine": noirMagazineTemplate,
  "ivory-essay": ivoryEssayTemplate,
  "red-ledger": redLedgerTemplate,
  "slate-journal": slateJournalTemplate,
  "pearl-magazine": pearlMagazineTemplate,
  "ink-report": inkReportTemplate,
  claude: claudeTemplate,
  minimax: minimaxTemplate,
  xai: xaiTemplate,
  lovable: lovableTemplate,
  notion: notionTemplate,
  figma: figmaTemplate,
  apple: appleTemplate,
  "the-verge": theVergeTemplate,
  wired: wiredTemplate,
};

export function getTemplate(id: string | undefined): Template {
  return templateMap[(id as TemplateId) || "fresh-editorial"] || freshEditorialTemplate;
}
