import "./dom-setup";
import { describe, expect, test } from "bun:test";
import { TemplateRenderer } from "../template-renderer";
import { BASE_STYLES, templateMap, templates } from "../templates/gallery";
import * as blocksModule from "../templates/blocks";
import * as chromeModule from "../templates/chrome";
import * as coverModule from "../templates/cover";
import * as utilsModule from "../templates/utils";
import {
  buildSharedCardCss,
  buildTemplateCss,
  extractTemplateStyles,
} from "../../scripts/build-template-css.mjs";
import { BlockType } from "../types";
import type { PaginationDecision } from "../pagination-engine";

const VALID_CATEGORIES = new Set(["featured", "editorial", "brief", "magazine", "brand"]);
const VALID_PALETTE_MODES = new Set(["semantic", "legacy-custom"]);
const VALID_TYPOGRAPHY_MODES = new Set(["scaled", "fixed"]);
const VALID_COVER_LAYOUTS = new Set(["classic", "poster", "split"]);

describe("Shared sr-card class on rendered cards", () => {
  const renderer = new TemplateRenderer();
  const block = { type: BlockType.Paragraph, content: "Hello Smart RED" };
  const page: PaginationDecision = {
    pageIndex: 0,
    blocks: [block],
    hasContinuation: false,
  };

  test("renderCard and renderExportCard both apply sr-card and template.cardClassName", () => {
    for (const template of templates) {
      const shadowContainer = document.createElement("div");
      const shadow = renderer.renderCard(shadowContainer, [block], page, template);
      const shadowCard = shadow.querySelector(`.${template.cardClassName}`) as HTMLElement | null;

      expect(shadowCard).not.toBeNull();
      expect(shadowCard!.classList.contains("sr-card")).toBe(true);
      expect(shadowCard!.classList.contains(template.cardClassName)).toBe(true);
      expect(shadowCard!.className).toBe(`sr-card ${template.cardClassName}`);

      const exportContainer = document.createElement("div");
      const exportCard = renderer.renderExportCard(exportContainer, [block], page, template);

      expect(exportCard.classList.contains("sr-card")).toBe(true);
      expect(exportCard.classList.contains(template.cardClassName)).toBe(true);
      expect(exportCard.className).toBe(`sr-card ${template.cardClassName}`);
    }
  });

  test("renderCoverCard and renderExportCoverCard both apply sr-card and template.cardClassName", () => {
    for (const template of templates) {
      const shadowContainer = document.createElement("div");
      const shadow = renderer.renderCoverCard(shadowContainer, template, { title: "封面标题" });
      const shadowCard = shadow.querySelector(`.${template.cardClassName}`) as HTMLElement | null;

      expect(shadowCard).not.toBeNull();
      expect(shadowCard!.classList.contains("sr-card")).toBe(true);
      expect(shadowCard!.classList.contains(template.cardClassName)).toBe(true);

      const exportContainer = document.createElement("div");
      const exportCard = renderer.renderExportCoverCard(exportContainer, template, {
        title: "封面标题",
      });

      expect(exportCard.classList.contains("sr-card")).toBe(true);
      expect(exportCard.classList.contains(template.cardClassName)).toBe(true);
    }
  });
});

describe("CSS deduplication via build-template-css.mjs", () => {
  test("BASE_STYLES is exported from gallery.ts and scoped once under .sr-card", () => {
    expect(typeof BASE_STYLES).toBe("string");
    expect(BASE_STYLES).toContain(":host { display: block; background: transparent; }");

    const sharedCss = buildSharedCardCss(BASE_STYLES);
    expect(sharedCss.startsWith(".sr-card {")).toBe(true);
    expect(sharedCss.endsWith("}")).toBe(true);
    expect(sharedCss).not.toContain(":host");
    expect(sharedCss).toContain(".article-flow {");
    expect(sharedCss).toContain(".cover-title {");
  });

  test("export places cover layout rules on the card itself, outside the shared descendant scope", () => {
    const css = buildSharedCardCss(BASE_STYLES);
    const hero = css.indexOf(".sr-card.cover-layout-split .cover-split-hero {");
    expect(hero).toBeGreaterThan(0);
    const prefix = css.slice(0, hero);
    expect(prefix.split("{").length).toBe(prefix.split("}").length);
  });

  test("buildTemplateCss emits BASE_STYLES once under .sr-card rather than 25 times", () => {
    const generated = buildTemplateCss(templates, BASE_STYLES);

    const srCardBlocks = generated.match(/^\.sr-card \{$/gm) ?? [];
    expect(srCardBlocks).toHaveLength(1);

    // Selectors that live exclusively in BASE_STYLES should appear only once
    // (inside the single .sr-card block), not duplicated across 25 templates.
    const baseOnlyMarkers = [
      "* { box-sizing: border-box; }",
      ".code-line {",
      ".line-num {",
      ".profile-nameline {",
      ".continuation-hint {",
      ".cover-avatar.is-round { border-radius: 50%; }",
    ];
    for (const marker of baseOnlyMarkers) {
      const occurrences = generated.split(marker).length - 1;
      expect(occurrences).toBe(1);
    }

    // No Shadow DOM :host rules leak into the light-DOM stylesheet.
    expect(generated).not.toContain(":host");

    // .sr-card comes before every template-specific rule so template overrides win.
    const srCardIndex = generated.indexOf(".sr-card {");
    expect(srCardIndex).toBe(0);

    for (const template of templates) {
      const ruleMarker = `.${template.cardClassName} {`;
      const idx = generated.indexOf(ruleMarker);
      expect(idx).toBeGreaterThan(srCardIndex);

      const templateCss = extractTemplateStyles(template);
      expect(templateCss.startsWith(ruleMarker)).toBe(true);
      expect(templateCss).not.toContain("* { box-sizing: border-box; }");
      expect(templateCss).not.toContain(".profile-nameline {");
    }
  });
});

describe("Domain-split template utils modules and facade re-exports", () => {
  test("utils.ts re-exports exact symbols from blocks.ts, chrome.ts, and cover.ts", () => {
    expect(utilsModule.escapeHtml).toBe(blocksModule.escapeHtml);
    expect(utilsModule.renderInlineMarkdown).toBe(blocksModule.renderInlineMarkdown);
    expect(utilsModule.stripInlineMarkdown).toBe(blocksModule.stripInlineMarkdown);
    expect(utilsModule.renderList).toBe(blocksModule.renderList);
    expect(utilsModule.renderTable).toBe(blocksModule.renderTable);
    expect(utilsModule.renderCodeBlock).toBe(blocksModule.renderCodeBlock);
    expect(utilsModule.renderBlock).toBe(blocksModule.renderBlock);
    expect(utilsModule.renderBlocks).toBe(blocksModule.renderBlocks);

    expect(utilsModule.renderChrome).toBe(chromeModule.renderChrome);
    expect(utilsModule.layoutArticleCard).toBe(chromeModule.layoutArticleCard);

    expect(utilsModule.COVER_TITLE_MIN_PX).toBe(coverModule.COVER_TITLE_MIN_PX);
    expect(utilsModule.COVER_TITLE_MAX_PX).toBe(coverModule.COVER_TITLE_MAX_PX);
    expect(utilsModule.coverTitleLines).toBe(coverModule.coverTitleLines);
    expect(utilsModule.coverTitleFontSize).toBe(coverModule.coverTitleFontSize);
    expect(utilsModule.fitCoverTitle).toBe(coverModule.fitCoverTitle);
    expect(utilsModule.layoutTitleCover).toBe(coverModule.layoutTitleCover);
  });

  test("split modules produce identical outputs via direct import and facade", () => {
    const sampleBlock = { type: BlockType.Paragraph, content: "**加粗** 与 ==高亮==" };
    expect(blocksModule.renderBlock(sampleBlock)).toBe(utilsModule.renderBlock(sampleBlock));

    const page: PaginationDecision = {
      pageIndex: 0,
      blocks: [sampleBlock],
      hasContinuation: true,
    };
    const chrome = { eyebrow: "Notes", volume: "Smart RED" };
    expect(chromeModule.renderChrome(page, chrome)).toBe(utilsModule.renderChrome(page, chrome));

    expect(coverModule.coverTitleFontSize("产品与排版")).toBe(
      utilsModule.coverTitleFontSize("产品与排版")
    );
    expect(coverModule.coverTitleLines("把阅读的空间还给文字")).toEqual(
      utilsModule.coverTitleLines("把阅读的空间还给文字")
    );
  });
});

describe("Template capability metadata", () => {
  test("every template declares valid category, paletteMode, typographyMode, and defaultCoverLayout", () => {
    expect(templates).toHaveLength(27);

    for (const template of templates) {
      expect(template.category).toBeDefined();
      expect(VALID_CATEGORIES.has(template.category!)).toBe(true);

      expect(template.paletteMode).toBeDefined();
      expect(VALID_PALETTE_MODES.has(template.paletteMode!)).toBe(true);

      expect(template.typographyMode).toBeDefined();
      expect(VALID_TYPOGRAPHY_MODES.has(template.typographyMode!)).toBe(true);

      expect(template.defaultCoverLayout).toBeDefined();
      expect(VALID_COVER_LAYOUTS.has(template.defaultCoverLayout!)).toBe(true);
    }
  });

  test("semantic palette, scaled typography, and brand categories match template capabilities", () => {
    const semanticIds = [
      "swiss-gallery",
      "chromatic-poster",
      "ink-editorial",
      "data-brief",
      "letter",
      "dossier",
    ] as const;
    for (const id of semanticIds) {
      expect(templateMap[id].paletteMode).toBe("semantic");
    }

    for (const template of templates) {
      if (!semanticIds.includes(template.name as (typeof semanticIds)[number])) {
        expect(template.paletteMode).toBe("legacy-custom");
      }
    }

    const scaledIds = [
      "swiss-gallery",
      "chromatic-poster",
      "ink-editorial",
    ] as const;
    for (const id of scaledIds) {
      expect(templateMap[id].typographyMode).toBe("scaled");
    }
    for (const template of templates) {
      if (!scaledIds.includes(template.name as (typeof scaledIds)[number])) {
        expect(template.typographyMode).toBe("fixed");
      }
    }

    const brandIds = [
      "claude",
      "minimax",
      "xai",
      "lovable",
      "notion",
      "figma",
      "apple",
      "the-verge",
      "wired",
    ] as const;
    for (const id of brandIds) {
      expect(templateMap[id].category).toBe("brand");
    }
  });
});

describe("Cover CSS cleanup guardrails", () => {
  test("no template injects hardcoded eyebrow text via .cover-flow::before", () => {
    const bannedLabels = ["见字如面", "阅读手记", "工作简报", "案卷"];

    for (const template of templates) {
      const ownCss = extractTemplateStyles(template);
      const coverBeforeBlocks = [
        ...ownCss.matchAll(/([^{}]*\.cover-flow::before[^{}]*)\{([^{}]*)\}/g),
      ];
      for (const match of coverBeforeBlocks) {
        const body = match[2];
        expect(body).not.toMatch(/content\s*:/);
        for (const label of bannedLabels) {
          expect(body).not.toContain(label);
        }
      }
      expect(ownCss).not.toMatch(/\.cover-flow::before\s*\{[^}]*content\s*:/);
    }
  });

  test("no template leaks unscoped h1 decorators onto covers outside .article-flow", () => {
    const flagshipIds = new Set(["swiss-gallery", "chromatic-poster", "ink-editorial"]);

    for (const template of templates) {
      const ownCss = extractTemplateStyles(template);
      const ruleMatches = [...ownCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)];

      for (const match of ruleMatches) {
        const selectors = match[1]
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const body = match[2];

        for (const selector of selectors) {
          const isCardH1 =
            selector.startsWith(`.${template.cardClassName}`) && /\bh1\b/.test(selector);
          const isScopedToArticleFlow = selector.includes(".article-flow");
          if (!isCardH1 || isScopedToArticleFlow) continue;

          const hasNegativeLetterSpacing = /letter-spacing\s*:\s*-/.test(body);
          expect({
            template: template.name,
            selector,
            hasAfterOrFirstLetter: /::(?:after|first-letter)\b/.test(selector),
            hasBorder: /border-/.test(body),
            hasBackground: /background\s*:/.test(body),
            hasNegativeLetterSpacing: flagshipIds.has(template.name)
              ? false
              : hasNegativeLetterSpacing,
          }).toEqual({
            template: template.name,
            selector,
            hasAfterOrFirstLetter: false,
            hasBorder: false,
            hasBackground: false,
            hasNegativeLetterSpacing: false,
          });
        }
      }

      if (flagshipIds.has(template.name)) {
        // Flagship base styles in presets/flagship.ts apply negative letter-spacing
        // to bare h1, so verify .is-cover .cover-title explicitly resets it to 0.
        const escaped = template.cardClassName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        expect(ownCss).toMatch(
          new RegExp(`\\.${escaped}\\.is-cover\\s+\\.cover-title\\s*\\{[^}]*letter-spacing\\s*:\\s*0\\b`)
        );
      }
    }
  });

  test("suppresses stray decorative pseudo-elements on cover cards only", () => {
    const coverSuppressions: Array<[string, string]> = [
      ["letter", ".sr-letter-card.is-cover::before"],
      ["editorial", ".sr-editorial-card.is-cover::after"],
      ["monochrome", ".sr-monochrome-card.is-cover::before"],
      ["warm-zine", ".sr-warm-zine-card.is-cover::after"],
    ];

    for (const [id, selector] of coverSuppressions) {
      const ownCss = extractTemplateStyles(templateMap[id as keyof typeof templateMap]);
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      expect(ownCss).toMatch(new RegExp(`${escaped}\\s*\\{\\s*content\\s*:\\s*none\\s*;?\\s*\\}`));
    }
  });
});
