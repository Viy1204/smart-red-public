import type { SemanticBlock } from "../types";
import type { PaginationDecision } from "../pagination-engine";

export interface TemplateUserInfo {
  avatar: string;
  nickname: string;
  handle: string;
  subtitle: string;
  footer: string;
  showHeader: boolean;
  showFooter: boolean;
  roundAvatar: boolean;
  verifiedBadge: boolean;
}

export interface TemplateThemeOverrides {
  fontFamily: string;
  bodyFontFamily?: string;
  headingFontFamily?: string;
  textColor: string;
  backgroundColor: string;
  accentColor: string;
  boldColor: string;
  highlightColor: string;
  h1Color: string;
  h2Color: string;
  h3Color: string;
  spacing: number;
  lineHeight?: number;
  letterSpacing?: number;
}

export interface TemplateRenderContext {
  fontSize?: number;
  chromeFontSize?: number;
  user?: Partial<TemplateUserInfo>;
  theme?: Partial<TemplateThemeOverrides>;
  sectionTitle?: string;
  // Blank reserve at the very top of every card so Xiaohongshu's AI-content
  // banner overlays empty space instead of the header/first line.
  topSafeArea?: number;
  // 0 or undefined keeps the template's designed left/right padding.
  sidePadding?: number;
}

export type CoverLayout = "classic" | "poster" | "split";
export type CoverLayoutSetting = "auto" | CoverLayout;

export interface CoverRenderContext extends TemplateRenderContext {
  title: string;
  showAuthor?: boolean;
  coverLayout?: CoverLayoutSetting;
  subtitle?: string;
  series?: string;
  coverImage?: string;
}

export type TemplateCategory = "featured" | "editorial" | "brief" | "magazine" | "brand";
export type TemplatePaletteMode = "semantic" | "legacy-custom";
export type TemplateTypographyMode = "scaled" | "fixed";
export type TemplateCoverLayout = CoverLayout;

export interface Template {
  name: string;
  displayName: string;
  description?: string;
  category?: TemplateCategory;
  paletteMode?: TemplatePaletteMode;
  typographyMode?: TemplateTypographyMode;
  defaultCoverLayout?: TemplateCoverLayout;
  cardClassName: string;
  cardPadding: number;
  paddingTop?: number;
  paddingBottom?: number;
  chromeGapTop?: number;
  chromeGapBottom?: number;
  baseFontSize: number;
  lineHeightRatio: number;
  backgroundColor: string;
  styles: string;
  // Templates with a custom top chrome (e.g. memo's nav bar) declare the
  // minimum header reserve here; computeHeaderReserve takes the max of this
  // and the profile-derived value so the pagination budget stays in sync.
  headerReserveMinPx?: number;
  layout(
    el: HTMLElement,
    blocks: SemanticBlock[],
    page: PaginationDecision,
    context?: TemplateRenderContext
  ): void;
  layoutCover(el: HTMLElement, context: CoverRenderContext): void;
}
