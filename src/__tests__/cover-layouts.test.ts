import "./dom-setup";
import { describe, expect, test } from "bun:test";
import { TemplateRenderer } from "../template-renderer";
import {
  chromaticPosterTemplate,
  dataBriefTemplate,
  dossierTemplate,
  editorialTemplate,
  inkEditorialTemplate,
  letterTemplate,
  swissGalleryTemplate,
  templates,
} from "../templates/gallery";
import { layoutTitleCover, resolveCoverLayout, sanitizeCoverImageUrl } from "../templates/cover";
import { COVER_LAYOUT_STYLES } from "../templates/cover-styles";
import { contrastRatio, deriveSemanticTokens, THEME_PRESETS } from "../palettes";
import type { CoverLayout, CoverRenderContext } from "../templates/types";

const renderer = new TemplateRenderer();

describe("resolveCoverLayout", () => {
  test("falls back to classic when both setting and template default are undefined", () => {
    expect(resolveCoverLayout(undefined)).toBe("classic");
    expect(resolveCoverLayout("auto")).toBe("classic");
  });

  test("resolves auto and undefined to the template default", () => {
    expect(resolveCoverLayout(undefined, "split")).toBe("split");
    expect(resolveCoverLayout("auto", "poster")).toBe("poster");
    expect(resolveCoverLayout("auto", "split")).toBe("split");
    expect(resolveCoverLayout(undefined, "classic")).toBe("classic");
  });

  test("explicit layout setting overrides template default", () => {
    expect(resolveCoverLayout("classic", "split")).toBe("classic");
    expect(resolveCoverLayout("poster", "classic")).toBe("poster");
    expect(resolveCoverLayout("split", "poster")).toBe("split");
  });
});

describe("COVER_LAYOUT_STYLES", () => {
  test("defines scoped rules for all cover layouts and elements without banned CSS", () => {
    for (const selector of [
      ".cover-title-line",
      ".cover-series",
      ".cover-subtitle",
      ".cover-layout-classic",
      ".cover-layout-poster",
      ".cover-layout-split",
      ".cover-split-hero",
      ".cover-split-body",
      ".cover-split-media",
    ]) {
      expect(COVER_LAYOUT_STYLES).toContain(selector);
    }
    expect(COVER_LAYOUT_STYLES).not.toContain("color-mix(");
    expect(COVER_LAYOUT_STYLES).not.toContain("transition: all");
    expect(COVER_LAYOUT_STYLES).toMatch(/\.cover-title-line\s*\{[^}]*display\s*:\s*block\b/);
  });

  test("does not add border-top above .cover-profile", () => {
    const blocks = [...COVER_LAYOUT_STYLES.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
      selector: m[1].trim(),
      body: m[2],
    }));
    const profileBlocks = blocks.filter((b) => b.selector.includes(".cover-profile"));
    expect(profileBlocks.length).toBeGreaterThanOrEqual(3);
    for (const block of profileBlocks) {
      expect(block.body).not.toMatch(/border-top\s*:/);
    }
  });

  test("avoids negative letter-spacing on .cover-title and full-width .cover-underline", () => {
    const blocks = [...COVER_LAYOUT_STYLES.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
      selector: m[1].trim(),
      body: m[2],
    }));

    const coverTitleBlocks = blocks.filter(
      (b) =>
        b.selector.includes(".cover-title") &&
        !b.selector.includes(".cover-title-box") &&
        !b.selector.includes(".cover-title-line")
    );
    expect(coverTitleBlocks.length).toBeGreaterThanOrEqual(4);
    for (const block of coverTitleBlocks) {
      expect(block.body).not.toMatch(/letter-spacing\s*:\s*-/);
      expect(block.body).toMatch(/letter-spacing\s*:\s*0\b/);
      expect(block.body).toMatch(/font-weight\s*:\s*800\b/);
    }

    const posterTitle = blocks.find((b) => b.selector === ".sr-card.is-cover.cover-layout-poster .cover-title");
    expect(posterTitle?.body).toMatch(/line-height\s*:\s*1\.20\b/);

    const posterTitleBox = blocks.find((b) => b.selector === ".sr-card.is-cover.cover-layout-poster .cover-title-box");
    expect(posterTitleBox?.body).toMatch(/justify-content\s*:\s*center\b/);
    expect(posterTitleBox?.body).toMatch(/padding\s*:\s*24px 0 84px\b/);

    const coverUnderlineBlocks = blocks.filter((b) => b.selector.includes(".cover-underline"));
    expect(coverUnderlineBlocks.length).toBeGreaterThanOrEqual(3);
    for (const block of coverUnderlineBlocks) {
      expect(block.body).not.toMatch(/width\s*:\s*100%/);
    }

    const posterUnderline = blocks.find((b) => b.selector === ".sr-card.is-cover.cover-layout-poster .cover-underline");
    expect(posterUnderline?.body).toMatch(/width\s*:\s*140px\b/);
    expect(posterUnderline?.body).toMatch(/height\s*:\s*6px\b/);
  });

  test("is appended to the Shadow DOM stylesheet for cover cards", () => {
    const host = document.createElement("div");
    const shadow = renderer.renderCoverCard(host, editorialTemplate, {
      title: "样式注入测试",
      coverLayout: "poster",
    });
    const styleEl = shadow.querySelector("style");
    expect(styleEl).not.toBeNull();
    expect(styleEl!.textContent).toContain(".cover-layout-poster");
    expect(styleEl!.textContent).toContain(".cover-layout-split");
    expect(styleEl!.textContent).toContain(".cover-series");
    expect(styleEl!.textContent).toContain(".cover-subtitle");
  });
});

describe("cover title highlights", () => {
  test("body highlighter rules never match title marks in any layout", () => {
    for (const template of [swissGalleryTemplate, chromaticPosterTemplate, inkEditorialTemplate]) {
      for (const coverLayout of ["classic", "poster", "split"] as const) {
        const card = renderer.renderExportCoverCard(document.createElement("div"), template, {
          title: "职场霸凌==反杀==行动指南", coverLayout,
        });
        const mark = card.querySelector("mark.cover-highlight")!;
        expect(mark.textContent).toBe("反杀");
        const body = card.appendChild(document.createElement("mark"));
        const rules = [...template.styles.matchAll(/([^{}]*\bmark\b[^{}]*)\{([^{}]*)\}/g)];
        const backgrounds = (node: Element) => rules
          .filter(([, selector]) => node.matches(selector.trim()))
          .map(([, , declarations]) => declarations).join("\n");
        expect(backgrounds(body)).toContain("linear-gradient(transparent 42%");
        expect(backgrounds(mark)).not.toContain("gradient");
        expect(backgrounds(mark)).toContain("background: var(--cover-highlight-bg");
        expect(backgrounds(mark)).toContain("color: var(--cover-highlight-ink");
      }
    }
  });

  test("a custom palette without explicit highlight colors uses the card's derived fill", () => {
    const theme = { textColor: "#eeeeee", backgroundColor: "#141414", accentColor: "#2452ff" };
    const card = renderer.renderExportCoverCard(document.createElement("div"), swissGalleryTemplate, {
      title: "==关键词==", coverLayout: "split", theme,
    });
    const fill = card.style.getPropertyValue("--cover-highlight-bg");
    expect(fill).toBe(card.style.getPropertyValue("--highlight-color"));
    expect(contrastRatio(card.style.getPropertyValue("--cover-highlight-ink"), fill)).toBeGreaterThanOrEqual(4.5);
  });

  test("highlight text contrasts with its fill on default templates and built-in palettes", () => {
    for (const template of templates) {
      for (const { theme } of template === swissGalleryTemplate ? THEME_PRESETS : [THEME_PRESETS[0]]) {
        const card = renderer.renderExportCoverCard(document.createElement("div"), template, {
          title: "==关键词==", coverLayout: "split", theme,
        });
        const ink = card.style.getPropertyValue("--cover-highlight-ink");
        const fill = card.style.getPropertyValue("--cover-highlight-bg");
        expect(contrastRatio(ink, fill)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe("rendering all cover layouts (Shadow DOM and Light DOM)", () => {
  const layouts: CoverLayout[] = ["classic", "poster", "split"];
  const user = { nickname: "Viy", handle: "viy", verifiedBadge: true };

  for (const layout of layouts) {
    test(`renders ${layout} layout consistently in renderCoverCard and renderExportCoverCard`, () => {
      const ctx: CoverRenderContext = {
        title: "负责企业 AI 选型采购的人，必须看懂这 9 件事",
        subtitle: "从采购流程到落地验收的实用清单",
        series: "AI 实践手记 · 01",
        coverLayout: layout,
        showAuthor: true,
        user,
      };

      const shadowHost = document.createElement("div");
      const shadow = renderer.renderCoverCard(shadowHost, editorialTemplate, ctx);
      const shadowCard = shadow.querySelector(`.${editorialTemplate.cardClassName}`) as HTMLElement;

      const exportHost = document.createElement("div");
      const exportCard = renderer.renderExportCoverCard(exportHost, editorialTemplate, ctx);

      for (const card of [shadowCard, exportCard]) {
        expect(card.classList.contains("sr-card")).toBe(true);
        expect(card.classList.contains("is-cover")).toBe(true);
        expect(card.classList.contains(`cover-layout-${layout}`)).toBe(true);
        expect(card.querySelector(".cover-flow")?.getAttribute("data-cover-layout")).toBe(layout);
        expect(card.querySelector(".cover-title")?.textContent).toContain("负责企业 AI 选型采购的人");
        expect(card.querySelector(".cover-series")?.textContent).toBe("AI 实践手记 · 01");
        expect(card.querySelector(".cover-subtitle")?.textContent).toBe("从采购流程到落地验收的实用清单");
        expect(card.querySelector(".cover-profile-name")?.textContent).toContain("Viy");
        expect(card.querySelector(".cover-profile-handle")?.textContent).toBe("@viy");

        if (layout === "split") {
          expect(card.querySelector(".cover-split-hero")).not.toBeNull();
          expect(card.querySelector(".cover-split-body")).not.toBeNull();
          expect(card.querySelector(".cover-split-media")).toBeNull();
        } else {
          expect(card.querySelector(".cover-underline")).not.toBeNull();
        }
      }
    });
  }

  test("template defaultCoverLayout is used when coverLayout is auto or undefined", () => {
    const hostA = document.createElement("div");
    const shadowA = renderer.renderCoverCard(hostA, dossierTemplate, {
      title: "档案复盘",
      coverLayout: "auto",
    });
    const cardA = shadowA.querySelector(`.${dossierTemplate.cardClassName}`) as HTMLElement;
    expect(cardA.classList.contains(`cover-layout-${dossierTemplate.defaultCoverLayout}`)).toBe(true);

    const hostB = document.createElement("div");
    const cardB = renderer.renderExportCoverCard(hostB, swissGalleryTemplate, {
      title: "瑞士画廊封面",
    });
    expect(cardB.classList.contains(`cover-layout-${swissGalleryTemplate.defaultCoverLayout}`)).toBe(true);
  });

  test("omits empty subtitle and series elements across all layouts", () => {
    for (const layout of layouts) {
      const el = document.createElement("div");
      layoutTitleCover(el, {
        title: "纯标题封面",
        coverLayout: layout,
        subtitle: "   ",
        series: "",
      });
      expect(el.querySelector(".cover-series")).toBeNull();
      expect(el.querySelector(".cover-subtitle")).toBeNull();
    }
  });

  test("escapes HTML in subtitle, series, and coverImage", () => {
    const el = document.createElement("div");
    layoutTitleCover(el, {
      title: "安全测试",
      coverLayout: "split",
      series: `<img src=x onerror="alert(1)">系列`,
      subtitle: `<script>alert("sub")</script>副标题`,
      coverImage: `https://example.com/a.jpg?x=1&y=2" onclick="alert(2)`,
    });
    expect(el.querySelector("script")).toBeNull();
    expect(el.querySelector("img[src='x']")).toBeNull();
    expect(el.querySelector(".cover-series")?.textContent).toContain("系列");
    expect(el.querySelector(".cover-subtitle")?.textContent).toContain("副标题");

    const media = el.querySelector(".cover-split-media") as HTMLImageElement | null;
    expect(media).not.toBeNull();
    expect(media!.getAttribute("onclick")).toBeNull();
    expect(media!.getAttribute("src")).toBe(`https://example.com/a.jpg?x=1&y=2" onclick="alert(2)`);
  });

  test("renders coverImage in split layout and keeps title inside cover-split-body", () => {
    const host = document.createElement("div");
    const card = renderer.renderExportCoverCard(host, editorialTemplate, {
      title: "配图封面标题",
      subtitle: "配图说明",
      series: "专题 02",
      coverLayout: "split",
      coverImage: "https://example.com/hero.png",
      showAuthor: true,
      user,
    });

    const hero = card.querySelector(".cover-split-hero") as HTMLElement;
    const body = card.querySelector(".cover-split-body") as HTMLElement;
    const media = hero.querySelector(".cover-split-media") as HTMLImageElement;

    expect(hero.classList.contains("has-media")).toBe(true);
    expect(media).not.toBeNull();
    expect(media.getAttribute("src")).toBe("https://example.com/hero.png");
    expect(hero.querySelector(".cover-series")?.textContent).toBe("专题 02");
    expect(body.classList.contains("has-title")).toBe(true);
    expect(body.querySelector(".cover-title")?.textContent).toContain("配图封面标题");
    expect(body.querySelector(".cover-subtitle")?.textContent).toBe("配图说明");
    expect(body.querySelector(".cover-profile")).not.toBeNull();
  });

  test("rejects unsafe javascript: coverImage URLs in split layout", () => {
    for (const unsafe of [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "data:image/svg+xml,<svg onload=alert(1)>",
      "ftp://example.com/a.png",
    ]) {
      const el = document.createElement("div");
      layoutTitleCover(el, {
        title: "安全图片测试",
        coverLayout: "split",
        coverImage: unsafe,
      });
      expect(el.querySelector(".cover-split-media")).toBeNull();
      expect(el.querySelector(".cover-split-hero")?.classList.contains("has-media")).toBe(false);
      expect(el.querySelector(".cover-split-hero .cover-title")).not.toBeNull();
    }

    const okEl = document.createElement("div");
    layoutTitleCover(okEl, {
      title: "允许图片测试",
      coverLayout: "split",
      coverImage: "data:image/png;base64,AAAA",
    });
    expect(okEl.querySelector(".cover-split-media")?.getAttribute("src")).toBe(
      "data:image/png;base64,AAAA"
    );
  });

  test("rejects file:, UNC, and absolute filesystem coverImage values in sanitizeCoverImageUrl and split layout", () => {
    for (const blocked of [
      "file:///tmp/outside-vault-canary.png",
      "FILE:///tmp/outside-vault-canary.png",
      "file://example.invalid/share/canary.png",
      "\\\\example.invalid\\share\\canary.png",
      "//example.invalid/share/canary.png",
      "/tmp/outside-vault-canary.png",
      "C:\\Users\\x\\canary.png",
      "../../outside-vault-canary.png",
    ]) {
      expect(sanitizeCoverImageUrl(blocked)).toBe("");
      const el = document.createElement("div");
      layoutTitleCover(el, {
        title: "封面路径限制测试",
        coverLayout: "split",
        coverImage: blocked,
      });
      expect(el.querySelector(".cover-split-media")).toBeNull();
    }

    for (const allowed of [
      "https://example.com/hero.png",
      "http://example.com/hero.png",
      "app://local/vault/hero.png",
      "blob:https://example.com/1234",
      "data:image/webp;base64,AAAA",
    ]) {
      expect(sanitizeCoverImageUrl(allowed)).toBe(allowed);
    }
  });
});

describe("flagship template cover CSS isolation", () => {
  const flagshipTemplates = [
    swissGalleryTemplate,
    chromaticPosterTemplate,
    inkEditorialTemplate,
  ];

  function getTemplateOwnCss(template: (typeof flagshipTemplates)[number]): string {
    const start = template.styles.indexOf(`.${template.cardClassName} {`);
    expect(start).toBeGreaterThan(-1);
    return template.styles.slice(start);
  }

  test("swissGalleryTemplate scopes its h1 border-bottom to .article-flow h1", () => {
    const ownCss = getTemplateOwnCss(swissGalleryTemplate);
    expect(ownCss).toContain(".sr-swiss-gallery-card .article-flow h1");
    expect(ownCss).not.toMatch(/\.sr-swiss-gallery-card\s+h1\s*\{[^}]*border-bottom/);
  });

  test("flagship templates do not override cover geometry or use negative cover-title tracking", () => {
    for (const template of flagshipTemplates) {
      const ownCss = getTemplateOwnCss(template);
      expect(ownCss).not.toContain(`.${template.cardClassName}.is-cover .cover-title-box`);
      expect(ownCss).not.toContain(`.${template.cardClassName}.is-cover .cover-underline`);

      const coverTitleMatches = [
        ...ownCss.matchAll(
          new RegExp(`\\.${template.cardClassName}\\.is-cover\\s+\\.cover-title\\s*\\{([^}]*)\\}`, "g")
        ),
      ];
      for (const match of coverTitleMatches) {
        expect(match[1]).not.toMatch(/letter-spacing\s*:\s*-/);
      }

      const coverProfileMatches = [
        ...ownCss.matchAll(
          new RegExp(`\\.${template.cardClassName}\\.is-cover\\s+\\.cover-profile\\s*\\{([^}]*)\\}`, "g")
        ),
      ];
      expect(coverProfileMatches.length).toBeGreaterThanOrEqual(1);
      for (const match of coverProfileMatches) {
        expect(match[1]).not.toMatch(/border-top\s*:/);
      }
    }

    const inkCss = getTemplateOwnCss(inkEditorialTemplate);
    expect(inkCss).toContain(".sr-ink-editorial-card.is-cover::after");

    const posterCss = getTemplateOwnCss(chromaticPosterTemplate);
    expect(posterCss).toContain("--cover-paper: #143A2E");
    expect(posterCss).toContain("--cover-accent: #E0B45A");
  });
});

describe("semantic palette cover paper override", () => {
  const semanticTemplates = [
    swissGalleryTemplate,
    dataBriefTemplate,
    letterTemplate,
    dossierTemplate,
  ];
  const theme = {
    textColor: "#f2ebe3",
    backgroundColor: "#171311",
    accentColor: "#e08e5a",
    boldColor: "#f0a978",
    highlightColor: "#33251d",
  };

  test("sets --cover-paper from deriveSemanticTokens on semantic templates", () => {
    for (const template of semanticTemplates) {
      const expected = deriveSemanticTokens(theme, template.backgroundColor).coverPaper;
      const host = document.createElement("div");
      const shadow = renderer.renderCoverCard(host, template, {
        title: "深色语义配色",
        coverLayout: "split",
        theme,
      });
      const card = shadow.querySelector(`.${template.cardClassName}`) as HTMLElement;
      expect(card.style.getPropertyValue("--cover-paper")).toBe(expected);
      expect(card.style.backgroundColor).toBeTruthy();
    }
  });
});
