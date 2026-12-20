export type TemplateId =
  | "swiss-gallery"
  | "chromatic-poster"
  | "ink-editorial"
  | "fresh-editorial"
  | "data-brief"
  | "letter"
  | "dossier"
  | "editorial"
  | "monochrome"
  | "neo-grid"
  | "warm-zine"
  | "warm-sun"
  | "memo"
  | "noir-magazine"
  | "ivory-essay"
  | "red-ledger"
  | "slate-journal"
  | "pearl-magazine"
  | "ink-report"
  | "claude"
  | "minimax"
  | "xai"
  | "lovable"
  | "notion"
  | "figma"
  | "apple"
  | "the-verge"
  | "wired";

export {
  escapeHtml,
  renderInlineMarkdown,
  stripInlineMarkdown,
  renderList,
  renderTable,
  renderCodeBlock,
  renderBlock,
  renderBlocks,
} from "./blocks";

export {
  renderChrome,
  layoutArticleCard,
  type TemplateChrome,
  type ChromeTopRenderer,
} from "./chrome";

export {
  COVER_TITLE_MIN_PX,
  COVER_TITLE_MAX_PX,
  coverTitleLines,
  coverTitleFontSize,
  fitCoverTitle,
  layoutTitleCover,
} from "./cover";
