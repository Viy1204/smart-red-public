import "./dom-setup";
import { describe, expect, test } from "bun:test";
import { TemplateRenderer } from "../template-renderer";
import {
  dataBriefTemplate,
  dossierTemplate,
  editorialTemplate,
  freshEditorialTemplate,
  letterTemplate,
} from "../templates/gallery";
import { layoutTitleCover, resolveCoverLayout } from "../templates/cover";
import { COVER_LAYOUT_STYLES } from "../templates/cover-styles";
import { deriveSemanticTokens } from "../palettes";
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
    const cardB = renderer.renderExportCoverCard(hostB, freshEditorialTemplate, {
      title: "清爽封面",
    });
    expect(cardB.classList.contains(`cover-layout-${freshEditorialTemplate.defaultCoverLayout}`)).toBe(true);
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
});

describe("semantic palette cover paper override", () => {
  const semanticTemplates = [
    freshEditorialTemplate,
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
