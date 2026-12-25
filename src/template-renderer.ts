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

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1440;

// Single source of truth for the chrome height the content budget reserves.
// Both the template CSS (gallery.ts padding) and the pagination budget
// (view.ts getAvailableContentHeight) must agree — the CSS uses these as the
// var() fallbacks and the renderer/view compute the exact value below.
export const HEADER_RESERVE_BASE_PX = 36;
export const FOOTER_CONTENT_RESERVE_PX = 42;

type ProfileUser = Partial<
  Pick<TemplateUserInfo, "showHeader" | "showFooter" | "avatar" | "nickname" | "handle" | "subtitle">
>;

const has = (v: string | undefined) => !!(v && v.trim());

// The profile header height scales with the chrome font size (avatar = 2.9x,
// text lines ± a few px) and with how many of nickname/handle/subtitle are set.
// A fixed reserve either overlaps the body (too small) or strands whitespace
// (too big, shrinking the page budget), so compute the real height + breathing.
// templateMinPx lets templates with a custom top chrome (memo's nav bar)
// declare their own floor; the max keeps oversized profiles from clipping.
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

// Cache constructable stylesheets per template so we don't rebuild them.
const stylesheetCache = new Map<string, CSSStyleSheet>();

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
      cardEl.setCssProps({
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
      });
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

  /**
   * Render a single card inside a container element using Shadow DOM.
   * Returns the ShadowRoot for further manipulation or export.
   */
  renderCard(
    container: HTMLElement,
    blocks: SemanticBlock[],
    page: PaginationDecision,
    template: Template,
    context?: TemplateRenderContext
  ): ShadowRoot {
    const shadow = container.attachShadow({ mode: "open" }) as AdoptedShadowRoot;

    shadow.adoptedStyleSheets = [getStylesheet(template)];
    shadow.appendChild(this.createCardElement(blocks, page, template, context));

    return shadow;
  }

  /**
   * Render a single card into ordinary light DOM for export/copy.
   * html-to-image and html2canvas do not reliably serialize Shadow DOM hosts.
   */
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
    // The cover has no chrome rows; repurpose the reserves as breathing room
    // at the top and as the safe zone under Xiaohongshu's bottom overlays.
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

  // Tighten the formula-sized title against real DOM metrics; no-op when the
  // card is detached or measurement is unavailable (headless tests).
  private fitCoverCard(cardEl: HTMLElement): void {
    const titleEl = cardEl.querySelector<HTMLElement>(".cover-title");
    const boxEl = cardEl.querySelector<HTMLElement>(".cover-title-box");
    if (titleEl && boxEl) {
      fitCoverTitle(titleEl, boxEl);
    }
  }

  /** Render the cover card inside a container using Shadow DOM (preview). */
  renderCoverCard(
    container: HTMLElement,
    template: Template,
    context: CoverRenderContext
  ): ShadowRoot {
    const shadow = container.attachShadow({ mode: "open" }) as AdoptedShadowRoot;
    shadow.adoptedStyleSheets = [getStylesheet(template)];
    const cardEl = this.createCoverCardElement(template, context);
    shadow.appendChild(cardEl);
    this.fitCoverCard(cardEl);
    return shadow;
  }

  /** Render the cover card into light DOM for export/copy. */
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
    this.fitCoverCard(cardEl);
    return cardEl;
  }

  /**
   * Render all pagination decisions as separate cards.
   * Each card gets its own container with Shadow DOM isolation.
   * Returns an array of ShadowRoots.
   */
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
