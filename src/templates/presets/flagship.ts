import type { SemanticBlock } from "../../types";
import type { PaginationDecision } from "../../pagination-engine";
import { BASE_STYLES } from "../gallery";
import type {
  CoverRenderContext,
  Template,
  TemplateCategory,
  TemplateCoverLayout,
  TemplatePaletteMode,
  TemplateRenderContext,
  TemplateTypographyMode,
} from "../types";
import { layoutArticleCard, layoutTitleCover, type TemplateId } from "../utils";

const SYSTEM_SANS = `-apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;
const SYSTEM_SERIF = `"Source Han Serif SC", "Noto Serif CJK SC", "Songti SC", "STSong", Georgia, serif`;
const SYSTEM_MONO = `"SF Mono", Menlo, Monaco, Consolas, "Liberation Mono", monospace`;
const INTER = `"Inter", ${SYSTEM_SANS}`;

const FLAGSHIP_SHARED_RULES = `
  display: flex;
  flex-direction: column;
  width: 1080px;
  height: 1440px;
  padding: 68px var(--pad-x, 76px) 56px;
  padding-top: calc(68px + var(--top-safe, 0px));
  box-sizing: border-box;
  position: relative;
  overflow: hidden;
  background: var(--paper);
  color: var(--body);
  font-family: var(--body-font);
  font-size: var(--body-size, 30px);
  line-height: 1.62;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
`;

function buildFlagshipBodyCss(cls: string): string {
  return `
.${cls}::before,
.${cls}::after {
  content: "";
  position: absolute;
  pointer-events: none;
}
.${cls} strong {
  font-weight: 800;
  color: var(--strong-color, var(--heading));
}
.${cls} mark {
  background: var(--highlight-color);
  color: inherit;
  padding: 0.04em 0.14em;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}
.${cls} code {
  font-family: var(--mono);
  font-size: 0.84em;
  padding: 0.08em 0.34em;
  background: var(--inline-code-bg);
  color: var(--accent);
  border: 1px solid var(--hairline);
}
.${cls} .card-chrome {
  position: static;
  flex: none;
  min-width: 0;
  text-transform: none;
  font-size: var(--chrome-size, 22px);
  color: var(--chrome);
  line-height: 1.2;
}
.${cls} .card-chrome.top {
  order: 0;
  min-height: var(--header-reserve, 72px);
  align-items: center;
  padding-bottom: 18px;
  margin-bottom: 24px;
  border-bottom: 1px solid var(--rule);
}
.${cls} .card-chrome.bottom {
  order: 2;
  min-height: var(--footer-reserve, 42px);
  padding-top: 16px;
  margin-top: 18px;
  border-top: 1px solid var(--rule);
  gap: 24px;
}
.${cls} .article-title-chrome {
  max-width: 52%;
  color: var(--muted);
}
.${cls} .article-flow {
  order: 1;
  flex: 1 1 0;
  min-height: 0;
  height: auto;
  overflow: hidden;
}
.${cls} .article-flow > *:first-child {
  margin-top: 0;
}
.${cls} h1 {
  font-family: var(--display);
  font-size: var(--h1);
  font-weight: 800;
  line-height: 1.16;
  letter-spacing: -0.025em;
  color: var(--h1-color, var(--heading));
  margin: 0 0 18px;
}
.${cls} h2 {
  font-family: var(--display);
  font-size: var(--h2);
  font-weight: 700;
  line-height: 1.22;
  letter-spacing: -0.015em;
  color: var(--h2-color, var(--heading));
  margin: 26px 0 14px;
}
.${cls} h3 {
  font-family: var(--display);
  font-size: var(--h3);
  font-weight: 700;
  line-height: 1.28;
  color: var(--h3-color, var(--accent));
  margin: 22px 0 10px;
}
.${cls} h4,
.${cls} h5,
.${cls} h6 {
  font-family: var(--display);
  font-size: var(--h4);
  font-weight: 700;
  line-height: 1.28;
  margin: 20px 0 10px;
}
.${cls} p {
  margin: 0 0 var(--para-gap);
  color: var(--body);
  text-align: left;
}
.${cls} ul,
.${cls} ol {
  margin: 0 0 var(--para-gap);
  padding: 0;
  list-style: none;
}
.${cls} li {
  position: relative;
  margin: 0 0 10px;
  padding-left: 34px;
  color: var(--body);
}
.${cls} ul li::before {
  content: "";
  position: absolute;
  left: 6px;
  top: 0.72em;
  width: 10px;
  height: 2px;
  background: var(--accent);
}
.${cls} ol li::before {
  top: 0.14em;
  font-family: var(--mono);
  font-size: 0.72em;
  font-weight: 700;
  color: var(--accent);
}
.${cls} .task-item {
  padding-left: 0;
  gap: 14px;
}
.${cls} blockquote {
  margin: 18px 0 20px;
  padding: 16px 22px;
  border: 0;
  border-left: 4px solid var(--accent);
  background: var(--quote-bg);
  color: var(--quote);
  font-family: var(--quote-font, var(--body-font));
  font-size: var(--quote-size);
  line-height: 1.56;
}
.${cls} table {
  width: 100%;
  border-collapse: collapse;
  margin: 16px 0 22px;
  font-size: 24px;
  line-height: 1.44;
  color: var(--body);
}
.${cls} th,
.${cls} td {
  border: 0;
  border-bottom: 1px solid var(--hairline);
  padding: 11px 14px;
  text-align: left;
  vertical-align: top;
}
.${cls} th {
  background: var(--table-head);
  color: var(--heading);
  font-family: var(--caption);
  font-weight: 700;
  border-bottom: 1px solid var(--rule);
}
.${cls} hr {
  border: 0;
  border-top: 1px solid var(--rule);
  margin: 26px 0;
}
.${cls} .code-block {
  margin: 20px 0 24px;
  border: 1px solid var(--hairline);
  background: var(--code-bg);
  color: var(--code);
}
.${cls} .code-block figcaption {
  border-bottom: 1px solid var(--hairline);
  color: var(--accent);
  font-size: 19px;
}
.${cls} .code-block pre {
  font-size: 22px;
  line-height: 1.55;
}
.${cls} .image-block img {
  border: 1px solid var(--hairline);
  background: var(--image-bg);
}
.${cls}.is-cover {
  background: var(--cover-paper);
  color: var(--cover-ink);
  --heading: var(--cover-ink);
  --body: var(--cover-ink);
  --muted: var(--cover-muted);
  --chrome: var(--cover-muted);
  --rule: var(--cover-rule);
  --accent: var(--cover-accent);
  --h1-color: var(--cover-ink);
  padding: 84px 80px 96px;
}
.${cls}.is-cover .cover-flow {
  flex: 1 1 0;
  min-height: 0;
  height: auto;
}
.${cls}.is-cover .cover-title-box {
  padding-bottom: 48px;
}
.${cls}.is-cover .cover-title {
  margin: 0;
  font-family: var(--display);
  font-weight: 800;
  color: var(--h1-color, var(--cover-ink));
  line-height: 1.18;
  letter-spacing: -0.025em;
  display: block;
  overflow: visible;
  -webkit-line-clamp: unset;
  overflow-wrap: anywhere;
}
.${cls}.is-cover .cover-underline {
  width: 112px;
  height: 5px;
  margin-top: 40px;
  background: var(--cover-accent);
}
.${cls}.is-cover .cover-profile {
  padding-top: 24px;
  border-top: 1px solid var(--cover-rule);
  gap: 20px;
}
.${cls}.is-cover .cover-profile-name {
  font-size: 30px;
  font-weight: 700;
  color: var(--cover-ink);
}
.${cls}.is-cover .cover-profile-handle {
  font-size: 24px;
  color: var(--cover-muted);
}
`;
}

interface FlagshipConfig {
  name: TemplateId;
  displayName: string;
  description: string;
  className: string;
  category: TemplateCategory;
  paletteMode: TemplatePaletteMode;
  typographyMode: TemplateTypographyMode;
  defaultCoverLayout: TemplateCoverLayout;
  backgroundColor: string;
  coverPaper: string;
  baseFontSize: number;
  lineHeightRatio: number;
  chrome: { eyebrow: string; volume: string };
  vars: string;
  extras?: string;
}

function makeFlagshipTemplate(config: FlagshipConfig): Template {
  const templateCss = `
.${config.className} {
  --pad: 68px;
  --pad-x: 76px;
  --sans: ${SYSTEM_SANS};
  --serif: ${SYSTEM_SERIF};
  --mono: ${SYSTEM_MONO};
  --chrome-size: 22px;
  --chrome-transform: none;
  ${config.vars}
  ${FLAGSHIP_SHARED_RULES}
}
${buildFlagshipBodyCss(config.className)}
${config.extras ?? ""}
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
    cardPadding: 76,
    baseFontSize: config.baseFontSize,
    lineHeightRatio: config.lineHeightRatio,
    backgroundColor: config.backgroundColor,
    headerReserveMinPx: 72,
    get styles(): string {
      return `${BASE_STYLES}\n${templateCss}`;
    },
    layout(
      el: HTMLElement,
      blocks: SemanticBlock[],
      page: PaginationDecision,
      context?: TemplateRenderContext
    ): void {
      layoutArticleCard(el, blocks, page, config.chrome, context);
    },
    layoutCover(el: HTMLElement, context: CoverRenderContext): void {
      el.classList.add("is-cover");
      const hasPaletteOverride = Boolean(
        context?.theme?.backgroundColor || context?.theme?.textColor
      );
      if (!hasPaletteOverride) {
        if (typeof el.setCssStyles === "function") {
          el.setCssStyles({ backgroundColor: config.coverPaper });
        } else {
          el.style.setProperty("background-color", config.coverPaper);
        }
        if (typeof el.setCssProps === "function") {
          el.setCssProps({
            "--paper": config.coverPaper,
            "--cover-paper": config.coverPaper,
          });
        } else {
          el.style.setProperty("--paper", config.coverPaper);
          el.style.setProperty("--cover-paper", config.coverPaper);
        }
      }
      layoutTitleCover(el, {
        ...context,
        sidePadding: context.sidePadding && context.sidePadding > 0 ? context.sidePadding : 80,
      });
    },
  };
}

export const swissGalleryTemplate = makeFlagshipTemplate({
  name: "swiss-gallery",
  displayName: "瑞士画廊",
  description: "冷白画廊纸面、1px 建筑标线与三档正文字阶，单点朱砂强调，零装饰噪音。",
  className: "sr-swiss-gallery-card",
  category: "featured",
  paletteMode: "semantic",
  typographyMode: "scaled",
  defaultCoverLayout: "classic",
  backgroundColor: "#FAFBFD",
  coverPaper: "#F3F5F8",
  baseFontSize: 30,
  lineHeightRatio: 1.62,
  chrome: { eyebrow: "瑞士画廊", volume: "Smart RED" },
  vars: `
    --paper: #FAFBFD;
    --cover-paper: #F3F5F8;
    --cover-ink: #171A1F;
    --cover-muted: #525B68;
    --cover-accent: #C83E2B;
    --cover-rule: #D4DAE3;
    --split-bg: #14171D;
    --split-ink: #FAFBFD;
    --split-muted: #B5BDC9;
    --split-rule: #2F3642;
    --split-seam: #C83E2B;
    --heading: #171A1F;
    --body: #171A1F;
    --muted: #525B68;
    --chrome: #525B68;
    --accent: #C83E2B;
    --accent-soft: #F3CFC9;
    --strong-color: #A42E1E;
    --highlight-color: #F6DDD7;
    --rule: #D4DAE3;
    --hairline: #E3E7EE;
    --quote: #171A1F;
    --quote-bg: #F2F4F8;
    --inline-code-bg: #F1F3F7;
    --table-head: #EEF1F6;
    --image-bg: #EEF1F6;
    --code-bg: #14171D;
    --code: #FAFBFD;
    --h1-color: #171A1F;
    --h2-color: #171A1F;
    --h3-color: #C83E2B;
    --display: ${INTER};
    --body-font: ${INTER};
    --quote-font: var(--body-font);
    --caption: var(--body-font);
    --body-size: 30px;
    --h1: 46px;
    --h2: 38px;
    --h3: 30px;
    --h4: 30px;
    --quote-size: 30px;
    --para-gap: 18px;
  `,
  extras: `
.sr-swiss-gallery-card h1 {
  padding-bottom: 16px;
  border-bottom: 1px solid var(--rule);
}
.sr-swiss-gallery-card.is-cover .cover-title-box {
  align-items: center;
  text-align: center;
}
.sr-swiss-gallery-card.is-cover .cover-underline {
  margin-left: auto;
  margin-right: auto;
}
`,
});

export const chromaticPosterTemplate = makeFlagshipTemplate({
  name: "chromatic-poster",
  displayName: "海报色块",
  description: "深森绿满幅色块封面与清爽高可读内页，专为小红书首图冲击力设计。",
  className: "sr-chromatic-poster-card",
  category: "featured",
  paletteMode: "semantic",
  typographyMode: "scaled",
  defaultCoverLayout: "poster",
  backgroundColor: "#FAFBF9",
  coverPaper: "#143A2E",
  baseFontSize: 30,
  lineHeightRatio: 1.62,
  chrome: { eyebrow: "海报色块", volume: "Smart RED" },
  vars: `
    --paper: #FAFBF9;
    --cover-paper: #143A2E;
    --cover-ink: #FAFBF9;
    --cover-muted: #BDD3C9;
    --cover-accent: #E0B45A;
    --cover-rule: #2D5B4B;
    --split-bg: #FAFBF9;
    --split-ink: #14241E;
    --split-muted: #4B5D54;
    --split-rule: #D5DFD9;
    --split-seam: #143A2E;
    --heading: #14241E;
    --body: #14241E;
    --muted: #4D5F56;
    --chrome: #4D5F56;
    --accent: #14533E;
    --accent-soft: #C9E0D5;
    --strong-color: #103F2F;
    --highlight-color: #DCECE4;
    --rule: #CDD9D2;
    --hairline: #E0E8E3;
    --quote: #163026;
    --quote-bg: #EFF5F2;
    --inline-code-bg: #EDF3F0;
    --table-head: #E6F0EB;
    --image-bg: #E6F0EB;
    --code-bg: #101D17;
    --code: #FAFBF9;
    --h1-color: #14241E;
    --h2-color: #14241E;
    --h3-color: #14533E;
    --display: ${INTER};
    --body-font: ${INTER};
    --quote-font: var(--body-font);
    --caption: var(--body-font);
    --body-size: 30px;
    --h1: 48px;
    --h2: 38px;
    --h3: 30px;
    --h4: 30px;
    --quote-size: 30px;
    --para-gap: 18px;
  `,
  extras: `
.sr-chromatic-poster-card:not(.is-cover)::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 12px;
  background: var(--cover-paper);
}
.sr-chromatic-poster-card h2 {
  border-left: 5px solid var(--accent);
  padding-left: 18px;
}
.sr-chromatic-poster-card.is-cover {
  padding: 76px 72px 88px;
}
.sr-chromatic-poster-card.is-cover .cover-title-box {
  justify-content: flex-start;
  align-items: flex-start;
  text-align: left;
  padding-top: 96px;
}
.sr-chromatic-poster-card.is-cover .cover-title {
  font-weight: 900;
  letter-spacing: -0.04em;
  line-height: 1.08;
}
.sr-chromatic-poster-card.is-cover .cover-underline {
  width: 100%;
  height: 4px;
  margin-top: 48px;
}
`,
});

export const inkEditorialTemplate = makeFlagshipTemplate({
  name: "ink-editorial",
  displayName: "深墨刊物",
  description: "深焙咖啡暗纸配暖象牙高对比正文与克制琥珀点缀，远离灰蓝霓虹套路。",
  className: "sr-ink-editorial-card",
  category: "featured",
  paletteMode: "semantic",
  typographyMode: "scaled",
  defaultCoverLayout: "classic",
  backgroundColor: "#161210",
  coverPaper: "#100D0B",
  baseFontSize: 30,
  lineHeightRatio: 1.62,
  chrome: { eyebrow: "深墨刊物", volume: "Smart RED" },
  vars: `
    --paper: #161210;
    --cover-paper: #100D0B;
    --cover-ink: #F2EBE3;
    --cover-muted: #B0A496;
    --cover-accent: #DDA15E;
    --cover-rule: #302822;
    --split-bg: #221B16;
    --split-ink: #F2EBE3;
    --split-muted: #B0A496;
    --split-rule: #3B3129;
    --split-seam: #DDA15E;
    --heading: #F2EBE3;
    --body: #F2EBE3;
    --muted: #A99D90;
    --chrome: #A99D90;
    --accent: #DDA15E;
    --accent-soft: #4A3723;
    --strong-color: #F0B978;
    --highlight-color: #3B2D1E;
    --rule: #352C26;
    --hairline: #2A221D;
    --quote: #F2EBE3;
    --quote-bg: #201A16;
    --inline-code-bg: #241D18;
    --table-head: #251E19;
    --image-bg: #201A16;
    --code-bg: #0B0908;
    --code: #F2EBE3;
    --h1-color: #F2EBE3;
    --h2-color: #F2EBE3;
    --h3-color: #DDA15E;
    --display: ${SYSTEM_SERIF};
    --body-font: ${INTER};
    --quote-font: var(--display);
    --caption: var(--body-font);
    --body-size: 30px;
    --h1: 48px;
    --h2: 38px;
    --h3: 30px;
    --h4: 30px;
    --quote-size: 30px;
    --para-gap: 18px;
  `,
  extras: `
.sr-ink-editorial-card h1,
.sr-ink-editorial-card h2 {
  font-weight: 700;
  letter-spacing: 0;
}
.sr-ink-editorial-card.is-cover::after {
  content: "";
  position: absolute;
  inset: 28px;
  border: 1px solid var(--cover-rule);
  pointer-events: none;
}
.sr-ink-editorial-card.is-cover .cover-title-box {
  align-items: center;
  text-align: center;
}
.sr-ink-editorial-card.is-cover .cover-title {
  font-weight: 700;
  letter-spacing: -0.01em;
}
.sr-ink-editorial-card.is-cover .cover-underline {
  height: 4px;
  margin-left: auto;
  margin-right: auto;
}
`,
});
