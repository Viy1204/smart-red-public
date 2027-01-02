import type { SemanticBlock } from "./types";
import type { PaginationDecision } from "./pagination-engine";
import type {
  CoverRenderContext,
  Template,
  TemplateRenderContext,
  TemplateUserInfo,
} from "./templates/types";
import { fitCoverTitle, resolveCoverLayout } from "./templates/cover";
import { scaledHeadingSizes } from "./typography";
import { deriveSemanticTokens, ensureContrast, resolveTemplateSemanticTokens } from "./palettes";
import { isQuoteCardPage } from "./templates/blocks";
import { prepareShadowDomCss, scopeCssForLightDom } from "./custom-css";

export function cardColorProperties(tokens: ReturnType<typeof deriveSemanticTokens>) {
  return {
    "--paper": tokens.paper,
    "--cover-paper": tokens.coverPaper,
    "--body": tokens.body,
    "--heading": tokens.heading,
    "--quote": tokens.body,
    "--accent": tokens.accent,
    "--accent-soft": tokens.accentSoft,
    "--strong-color": tokens.bold,
    "--highlight-color": tokens.highlight,
    "--h1-color": tokens.h1,
    "--h2-color": tokens.h2,
    "--h3-color": tokens.h3,
    "--chrome": tokens.chrome,
    "--muted": tokens.muted,
    "--quote-bg": tokens.surface,
    "--inline-code-bg": tokens.surface,
    "--table-head": tokens.surface,
    "--image-bg": tokens.imageBg,
    "--rule": tokens.rule,
    "--hairline": tokens.hairline,
    "--code-bg": tokens.codeBg,
    "--code": tokens.codeText,
  };
}

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1440;

// Pagination and CSS padding must reserve the same chrome height.
export const HEADER_RESERVE_BASE_PX = 36;
export const FOOTER_CONTENT_RESERVE_PX = 42;

type ProfileUser = Partial<
  Pick<TemplateUserInfo, "showHeader" | "showFooter" | "avatar" | "nickname" | "handle" | "subtitle">
>;

const has = (v: string | undefined) => !!(v && v.trim());

export function computeHeaderReserve(
  user: ProfileUser | undefined,
  chromeFontSize = 22,
  templateMinPx = 0
): number {
  if (user?.showHeader === false) return 0;
  const c = chromeFontSize || 22;
  const avatar = has(user?.avatar);
  if (!avatar && !has(user?.nickname) && !has(user?.handle) && !has(user?.subtitle)) {
    return Math.max(templateMinPx, HEADER_RESERVE_BASE_PX);
  }
  const lineFs: number[] = [];
  if (has(user?.nickname)) lineFs.push(c + 4);
  if (has(user?.handle)) lineFs.push(c - 1);
  if (has(user?.subtitle)) lineFs.push(c - 4);
  const textCol =
    lineFs.reduce((sum, fs) => sum + fs * 1.3, 0) + Math.max(0, lineFs.length - 1) * 5;
  const avatarPx = avatar ? c * 2.9 : 0;
  return Math.max(templateMinPx, Math.round(Math.max(avatarPx, textCol) + 24));
}

export function footerReservePx(showFooter: boolean): number {
  return showFooter ? FOOTER_CONTENT_RESERVE_PX : 0;
}

type ConstructableStyleSheet = CSSStyleSheet & { replaceSync(text: string): void };
type AdoptedShadowRoot = ShadowRoot & { adoptedStyleSheets: CSSStyleSheet[] };

const stylesheetCache = new Map<string, CSSStyleSheet>();
const customStylesheetCache = new Map<string, CSSStyleSheet>();
const MAX_CUSTOM_STYLESHEET_CACHE = 32;

function getStylesheet(template: Template): CSSStyleSheet {
  let sheet = stylesheetCache.get(template.name);
  if (!sheet) {
    const next = new CSSStyleSheet() as ConstructableStyleSheet;
    next.replaceSync(template.styles);
    sheet = next;
    stylesheetCache.set(template.name, sheet);
  }
  return sheet;
}

function getCustomStylesheet(rawCss: string | undefined): CSSStyleSheet | null {
  if (!rawCss || !rawCss.trim()) return null;
  const prepared = prepareShadowDomCss(rawCss);
  if (!prepared.css) return null;
  let sheet = customStylesheetCache.get(prepared.css);
  if (!sheet) {
    if (customStylesheetCache.size >= MAX_CUSTOM_STYLESHEET_CACHE) {
      const oldestKey = customStylesheetCache.keys().next().value;
      if (oldestKey !== undefined) {
        customStylesheetCache.delete(oldestKey);
      }
    }
    const next = new CSSStyleSheet() as ConstructableStyleSheet;
    next.replaceSync(prepared.css);
    sheet = next;
    customStylesheetCache.set(prepared.css, sheet);
  }
  return sheet;
}

function appendScopedCustomStyle(container: HTMLElement, rawCss: string | undefined): void {
  if (!rawCss || !rawCss.trim()) return;
  const scoped = scopeCssForLightDom(rawCss, ".sr-card");
  if (!scoped.css) return;
  const styleEl = document.createElement("style");
  styleEl.setAttribute("data-smart-red-custom-css", "true");
  styleEl.textContent = scoped.css;
  container.appendChild(styleEl);
}

export class TemplateRenderer {
  private createCardElement(
    blocks: SemanticBlock[],
    page: PaginationDecision,
    template: Template,
    context?: TemplateRenderContext
  ): HTMLElement {
    const cardEl = createDiv();
    cardEl.className = `sr-card ${template.cardClassName}${isQuoteCardPage(blocks) ? " is-quote-card" : ""}`;
    cardEl.setCssStyles({
      width: `${CARD_WIDTH}px`,
      height: `${CARD_HEIGHT}px`,
      boxSizing: "border-box",
      overflow: "hidden",
      backgroundColor: template.backgroundColor,
    });
    this.applyContextStyles(cardEl, template, context);

    template.layout(cardEl, blocks, page, context);
    return cardEl;
  }

  private applyContextStyles(
    cardEl: HTMLElement,
    template: Template,
    context?: TemplateRenderContext
  ) {
    const theme = context?.theme;
    const fontSize = context?.fontSize;
    const chromeFontSize = context?.chromeFontSize;
    if (template.typographyMode === "scaled") {
      const sizes = scaledHeadingSizes(fontSize || template.baseFontSize);
      cardEl.setCssProps({
        "--h1": `${sizes[0]}px`,
        "--h2": `${sizes[1]}px`,
        "--h3": `${sizes[2]}px`,
        "--h4": `${sizes[3]}px`,
      });
    }
    cardEl.setCssProps({
      "--header-reserve": `${computeHeaderReserve(context?.user, context?.chromeFontSize, template.headerReserveMinPx ?? 0)}px`,
      "--footer-reserve": `${footerReservePx(context?.user?.showFooter !== false)}px`,
      "--top-safe": `${Math.max(0, context?.topSafeArea ?? 0)}px`,
      ...(context?.sidePadding && context.sidePadding > 0
        ? { "--pad-x": `${Math.round(context.sidePadding)}px` }
        : {}),
      ...(theme?.highlightColor ? { "--highlight-color": theme.highlightColor } : {}),
    });
    if (fontSize) {
      cardEl.setCssStyles({ fontSize: `${fontSize}px` });
    }
    if (chromeFontSize) {
      cardEl.setCssProps({ "--chrome-size": `${chromeFontSize}px` });
    }
    if (theme?.fontFamily) {
      cardEl.setCssProps({
        "--body-font": theme.fontFamily,
        "--display": theme.fontFamily,
        "--caption": theme.fontFamily,
      });
    }
    if (theme?.bodyFontFamily) {
      cardEl.setCssProps({ "--body-font": theme.bodyFontFamily, "--caption": theme.bodyFontFamily });
    }
    if (theme?.headingFontFamily) {
      cardEl.setCssProps({ "--display": theme.headingFontFamily });
    }
    if (theme?.textColor) {
      cardEl.setCssProps({
        "--body": theme.textColor,
        "--heading": theme.textColor,
      });
    }
    if (theme?.backgroundColor) {
      cardEl.setCssProps({ "--paper": theme.backgroundColor });
      cardEl.setCssStyles({ backgroundColor: theme.backgroundColor });
    } else {
      cardEl.setCssStyles({ backgroundColor: template.backgroundColor });
    }
    if (theme?.accentColor) {
      cardEl.setCssProps({
        "--accent": theme.accentColor,
        "--accent-soft": theme.accentColor,
      });
    }
    if (theme?.boldColor) {
      cardEl.setCssProps({ "--strong-color": theme.boldColor });
    }
    if (theme?.h1Color) cardEl.setCssProps({ "--h1-color": theme.h1Color });
    if (theme?.h2Color) cardEl.setCssProps({ "--h2-color": theme.h2Color });
    if (theme?.h3Color) cardEl.setCssProps({ "--h3-color": theme.h3Color });
    const tokens = theme?.textColor && theme.backgroundColor
      ? deriveSemanticTokens(theme, template.backgroundColor)
      : undefined;
    if (tokens) {
      cardEl.setCssStyles({ backgroundColor: tokens.paper });
      cardEl.setCssProps(cardColorProperties(tokens));
    }
    if (typeof theme?.spacing === "number" && theme.spacing > 0) {
      cardEl.setCssProps({ "--para-gap": `${theme.spacing}px` });
    }
    if (typeof theme?.lineHeight === "number" && theme.lineHeight >= 1.2 && theme.lineHeight <= 2.4) {
      cardEl.setCssProps({ "--line-height": String(theme.lineHeight) });
    }
    if (
      typeof theme?.letterSpacing === "number" &&
      Number.isFinite(theme.letterSpacing) &&
      theme.letterSpacing >= -0.05 &&
      theme.letterSpacing <= 0.15
    ) {
      cardEl.setCssProps({ "--letter-spacing": `${theme.letterSpacing}em` });
    }
    return tokens;
  }

  renderCard(
    container: HTMLElement,
    blocks: SemanticBlock[],
    page: PaginationDecision,
    template: Template,
    context?: TemplateRenderContext
  ): ShadowRoot {
    const shadow = container.attachShadow({ mode: "open" }) as AdoptedShadowRoot;

    const sheets = [getStylesheet(template)];
    const customSheet = getCustomStylesheet(context?.customCss);
    if (customSheet) {
      sheets.push(customSheet);
    }
    shadow.adoptedStyleSheets = sheets;
    shadow.appendChild(this.createCardElement(blocks, page, template, context));

    return shadow;
  }

  // Rasterizers cannot reliably serialize shadow roots. Capture the light DOM card.
  renderExportCard(
    container: HTMLElement,
    blocks: SemanticBlock[],
    page: PaginationDecision,
    template: Template,
    context?: TemplateRenderContext
  ): HTMLElement {
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }
    container.setCssStyles({
      width: `${CARD_WIDTH}px`,
      height: `${CARD_HEIGHT}px`,
      backgroundColor: context?.theme?.backgroundColor || template.backgroundColor,
      overflow: "hidden",
      boxSizing: "border-box",
    });

    const cardEl = this.createCardElement(blocks, page, template, context);
    cardEl.className = `sr-card ${template.cardClassName}${isQuoteCardPage(blocks) ? " is-quote-card" : ""}`;
    container.appendChild(cardEl);
    appendScopedCustomStyle(container, context?.customCss);
    return cardEl;
  }

  private createCoverCardElement(template: Template, context: CoverRenderContext): HTMLElement {
    const cardEl = createDiv();
    cardEl.className = `sr-card ${template.cardClassName}`;
    cardEl.setCssStyles({
      width: `${CARD_WIDTH}px`,
      height: `${CARD_HEIGHT}px`,
      boxSizing: "border-box",
      overflow: "hidden",
      backgroundColor: template.backgroundColor,
    });
    const palette = this.applyContextStyles(cardEl, template, context);
    cardEl.setCssProps({
      "--header-reserve": "24px",
      "--footer-reserve": "110px",
    });

    const layout = resolveCoverLayout(context.coverLayout, template.defaultCoverLayout);
    cardEl.classList.add("is-cover", `cover-layout-${layout}`);

    if (template.paletteMode === "semantic" && palette) {
      const { coverPaper } = palette;
      cardEl.setCssStyles({ backgroundColor: coverPaper });
      cardEl.setCssProps({ "--cover-paper": coverPaper });
    }
    if (context.title?.includes("==")) {
      const { bold, highlight, heading } = palette ?? resolveTemplateSemanticTokens(template, context.theme);
      cardEl.setCssProps({
        "--cover-highlight-bg": highlight,
        "--cover-highlight-ink": ensureContrast(bold, highlight, heading, 4.5),
      });
    }
    template.layoutCover(cardEl, { ...context, coverLayout: layout });
    return cardEl;
  }

  private fitCoverCard(cardEl: HTMLElement): void {
    const titleEl = cardEl.querySelector<HTMLElement>(".cover-title");
    const boxEl = cardEl.querySelector<HTMLElement>(".cover-title-box");
    if (titleEl && boxEl) {
      fitCoverTitle(titleEl, boxEl);
    }
  }

  renderCoverCard(
    container: HTMLElement,
    template: Template,
    context: CoverRenderContext
  ): ShadowRoot {
    const shadow = container.attachShadow({ mode: "open" }) as AdoptedShadowRoot;
    const sheets = [getStylesheet(template)];
    const customSheet = getCustomStylesheet(context.customCss);
    if (customSheet) {
      sheets.push(customSheet);
    }
    shadow.adoptedStyleSheets = sheets;
    const cardEl = this.createCoverCardElement(template, context);
    shadow.appendChild(cardEl);
    this.fitCoverCard(cardEl);
    return shadow;
  }

  renderExportCoverCard(
    container: HTMLElement,
    template: Template,
    context: CoverRenderContext
  ): HTMLElement {
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }
    container.setCssStyles({
      width: `${CARD_WIDTH}px`,
      height: `${CARD_HEIGHT}px`,
      backgroundColor: context?.theme?.backgroundColor || template.backgroundColor,
      overflow: "hidden",
      boxSizing: "border-box",
    });

    const cardEl = this.createCoverCardElement(template, context);
    container.appendChild(cardEl);
    appendScopedCustomStyle(container, context.customCss);
    this.fitCoverCard(cardEl);
    return cardEl;
  }

  renderAllCards(
    parent: HTMLElement,
    decisions: PaginationDecision[],
    blocks: SemanticBlock[],
    template: Template,
    context?: TemplateRenderContext
  ): ShadowRoot[] {
    const roots: ShadowRoot[] = [];

    for (const page of decisions) {
      const pageBlocks = page.blocks;
      const wrapper = createDiv();
      parent.appendChild(wrapper);

      const shadow = this.renderCard(wrapper, pageBlocks, page, template, context);
      roots.push(shadow);
    }

    return roots;
  }
}
