import "./dom-setup";
import { describe, test, expect } from "bun:test";
import { TemplateRenderer, computeHeaderReserve } from "../template-renderer";
import {
  editorialTemplate,
  memoTemplate,
  warmSunTemplate,
  templateMap,
  templates,
} from "../templates/gallery";
import {
  coverTitleFontSize,
  coverTitleLines,
  fitCoverTitle,
  layoutTitleCover,
  COVER_TITLE_MIN_PX,
  COVER_TITLE_MAX_PX,
} from "../templates/utils";
import { COVER_TITLE_FIT_MIN_PX } from "../templates/cover";
import { coverFileName, pageFileName } from "../export-pipeline";
import type { CoverRenderContext } from "../templates/types";
import { BlockType } from "../types";
import type { PaginationDecision } from "../pagination-engine";

const renderer = new TemplateRenderer();

function renderCover(context: CoverRenderContext, template = editorialTemplate) {
  const container = document.createElement("div");
  const shadow = renderer.renderCoverCard(container, template, context);
  const card = shadow.querySelector(`.${template.cardClassName}`) as HTMLElement;
  return { shadow, card };
}

describe("coverTitleFontSize", () => {
  test("short titles get display-size type", () => {
    expect(coverTitleFontSize("四字标题")).toBeGreaterThanOrEqual(150);
    expect(coverTitleFontSize("四字标题")).toBeLessThanOrEqual(COVER_TITLE_MAX_PX);
  });

  test("long titles stay within bounds", () => {
    const thirty = "这是一个整整三十个字符长度的超长文章标题用来测试缩放".padEnd(30, "字");
    const size = coverTitleFontSize(thirty);
    expect(size).toBeGreaterThanOrEqual(COVER_TITLE_MIN_PX);
    expect(size).toBeLessThanOrEqual(COVER_TITLE_MAX_PX);
  });

  test("size never grows as the title gets longer", () => {
    let prev = Number.POSITIVE_INFINITY;
    for (let len = 2; len <= 34; len++) {
      const size = coverTitleFontSize("标".repeat(len));
      expect(size).toBeLessThanOrEqual(prev);
      prev = size;
    }
  });

  test("cover lines break at word boundaries instead of splitting a compound", () => {
    const lines = coverTitleLines("把阅读的空间还给文字");
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join("")).toBe("把阅读的空间还给文字");
    for (const line of lines) {
      expect(line.startsWith("间")).toBe(false);
      expect(line.endsWith("空")).toBe(false);
    }
  });

  test("fitCoverTitle keeps the formula value when measurement yields zero", () => {
    const box = document.createElement("div");
    const title = document.createElement("h1");
    title.style.fontSize = "120px";
    box.appendChild(title);
    fitCoverTitle(title, box);
    expect(title.style.fontSize).toBe("120px");
  });

  test("real title splits into 3 balanced lines with no single-char orphan and renders .cover-title-line spans", () => {
    const sample = "重读 1927 夏夜散文，THU 荷塘月色里的片刻自由";
    const lines = coverTitleLines(sample, 920);
    expect(lines.length).toBe(3);
    expect(lines.join("")).toBe(sample);
    for (const line of lines) {
      expect(line.length).toBeGreaterThanOrEqual(4);
    }

    const el = document.createElement("div");
    layoutTitleCover(el, { title: sample, coverLayout: "classic" });
    const renderedLines = Array.from(el.querySelectorAll(".cover-title-line")).map(
      (node) => node.textContent
    );
    expect(renderedLines).toEqual(lines);

    const posterEl = document.createElement("div");
    layoutTitleCover(posterEl, { title: sample, coverLayout: "poster" });
    const posterTitle = posterEl.querySelector(".cover-title") as HTMLElement;
    expect(posterTitle.style.fontSize).toBe(`${coverTitleFontSize(sample, 936)}px`);
  });

  test("fitCoverTitle shrinks when a single .cover-title-line overflows boxWidth even if total height fits", () => {
    const box = document.createElement("div");
    Object.defineProperty(box, "clientWidth", { value: 920 });
    Object.defineProperty(box, "clientHeight", { value: 800 });

    const title = document.createElement("h1");
    title.style.fontSize = "103px";
    Object.defineProperty(title, "scrollHeight", { value: 380 });
    Object.defineProperty(title, "scrollWidth", { value: 900 });

    const line1 = document.createElement("span");
    line1.className = "cover-title-line";
    const line2 = document.createElement("span");
    line2.className = "cover-title-line";
    const observedMeasuringNowrap: boolean[] = [];

    Object.defineProperty(line1, "scrollWidth", { get: () => 780 });
    Object.defineProperty(line2, "scrollWidth", {
      get: () => {
        observedMeasuringNowrap.push(line2.classList.contains("is-measuring-nowrap"));
        return parseFloat(title.style.fontSize) * 9.5;
      },
    });
    title.appendChild(line1);
    title.appendChild(line2);
    box.appendChild(title);

    fitCoverTitle(title, box, COVER_TITLE_MIN_PX, COVER_TITLE_MAX_PX);

    const fitted = parseFloat(title.style.fontSize);
    expect(fitted).toBeLessThan(103);
    expect(fitted).toBeGreaterThanOrEqual(COVER_TITLE_MIN_PX);
    expect(fitted * 9.5).toBeLessThanOrEqual(921);
    expect(observedMeasuringNowrap.length).toBeGreaterThan(0);
    expect(observedMeasuringNowrap.every(Boolean)).toBe(true);
    expect(line1.classList.contains("is-measuring-nowrap")).toBe(false);
    expect(line2.classList.contains("is-measuring-nowrap")).toBe(false);
    expect(line1.style.whiteSpace).toBe("");
    expect(line2.style.whiteSpace).toBe("");
  });

  test("fitCoverTitle stops at minPx and restores measuring state when a line still overflows", () => {
    const box = document.createElement("div");
    Object.defineProperty(box, "clientWidth", { value: 920 });
    Object.defineProperty(box, "clientHeight", { value: 800 });

    const title = document.createElement("h1");
    title.style.fontSize = "103px";
    Object.defineProperty(title, "scrollHeight", { value: 380 });
    Object.defineProperty(title, "scrollWidth", { value: 900 });

    const line = document.createElement("span");
    line.className = "cover-title-line";
    line.style.whiteSpace = "normal";
    Object.defineProperty(line, "scrollWidth", { get: () => 1200 });
    title.appendChild(line);
    box.appendChild(title);

    fitCoverTitle(title, box, COVER_TITLE_MIN_PX, COVER_TITLE_MAX_PX);

    expect(title.style.fontSize).toBe(`${COVER_TITLE_MIN_PX}px`);
    expect(line.classList.contains("is-measuring-nowrap")).toBe(false);
    expect(line.style.whiteSpace).toBe("normal");
  });

  test("fitCoverTitle shrinks below 84px down to COVER_TITLE_FIT_MIN_PX for wide serif lines at 88px sidePadding", () => {
    const box = document.createElement("div");
    Object.defineProperty(box, "clientWidth", { value: 904 }); // 1080 - 2 * 88
    Object.defineProperty(box, "clientHeight", { value: 900 });

    const title = document.createElement("h1");
    title.style.fontSize = "101px";
    Object.defineProperty(title, "scrollHeight", { value: 380 });
    Object.defineProperty(title, "scrollWidth", { value: 900 });

    const line = document.createElement("span");
    line.className = "cover-title-line";
    // Simulate a wide serif line that overflows 904px at 84px (84 * 12 = 1008)
    // and only fits below 75px (75 * 12 = 900 <= 902).
    Object.defineProperty(line, "scrollWidth", {
      get: () => parseFloat(title.style.fontSize) * 12,
    });
    title.appendChild(line);
    box.appendChild(title);

    fitCoverTitle(title, box);

    const fitted = parseFloat(title.style.fontSize);
    expect(fitted).toBeLessThan(COVER_TITLE_MIN_PX);
    expect(fitted).toBeGreaterThanOrEqual(COVER_TITLE_FIT_MIN_PX);
    expect(fitted * 12).toBeLessThanOrEqual(902);
  });

  test("fitCoverTitle shrinks when a .cover-title-line wraps to 2 lines by bounding rect height", () => {
    const box = document.createElement("div");
    Object.defineProperty(box, "clientWidth", { value: 904 });
    Object.defineProperty(box, "clientHeight", { value: 900 });

    const title = document.createElement("h1");
    title.style.fontSize = "101px";
    Object.defineProperty(title, "scrollHeight", { value: 380 });
    Object.defineProperty(title, "scrollWidth", { value: 900 });

    const line = document.createElement("span");
    line.className = "cover-title-line";
    Object.defineProperty(line, "scrollWidth", { get: () => 880 });
    line.getBoundingClientRect = () => {
      const size = parseFloat(title.style.fontSize);
      // Report 2-line height above 72px even though nowrap scrollWidth fits.
      const height = size > 72 ? size * 2.52 : size * 1.26;
      return {
        height,
        width: 880,
        top: 0,
        left: 0,
        right: 880,
        bottom: height,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect;
    };
    title.appendChild(line);
    box.appendChild(title);

    fitCoverTitle(title, box);

    const fitted = parseFloat(title.style.fontSize);
    expect(fitted).toBeLessThanOrEqual(72);
    expect(fitted).toBeGreaterThanOrEqual(COVER_TITLE_FIT_MIN_PX);
  });
});

describe("layoutTitleCover", () => {
  const baseCtx: CoverRenderContext = { title: "创业公司没有光环" };

  test("renders the escaped title and accent underline", () => {
    const el = document.createElement("div");
    layoutTitleCover(el, { title: '<script>alert("x")</script>' });
    expect(el.querySelector(".cover-title")).not.toBeNull();
    expect(el.querySelector("script")).toBeNull();
    expect(el.querySelector(".cover-title")!.textContent).toContain("alert");
    expect(el.querySelector(".cover-underline")).not.toBeNull();
  });

  test("shows the author card when user info is set", () => {
    const { card } = renderCover({
      ...baseCtx,
      showAuthor: true,
      user: { nickname: "Viy", handle: "viy", verifiedBadge: true },
    });
    expect(card.querySelector(".cover-profile")).not.toBeNull();
    expect(card.querySelector(".cover-profile-name")!.textContent).toContain("Viy");
    expect(card.querySelector(".cover-profile-handle")!.textContent).toBe("@viy");
    expect(card.querySelector(".verified-badge")).not.toBeNull();
  });

  test("hides the author card when showAuthor is false", () => {
    const { card } = renderCover({
      ...baseCtx,
      showAuthor: false,
      user: { nickname: "Viy", handle: "viy" },
    });
    expect(card.querySelector(".cover-profile")).toBeNull();
  });

  test("omits the author card when no user info exists", () => {
    const { card } = renderCover({ ...baseCtx, showAuthor: true, user: {} });
    expect(card.querySelector(".cover-profile")).toBeNull();
  });

  test("every template can lay out a cover", () => {
    for (const template of templates) {
      const el = document.createElement("div");
      template.layoutCover(el, { title: "标题" });
      expect(el.querySelector(".cover-title")).not.toBeNull();
    }
  });
});

describe("cover export naming", () => {
  test("cover sorts before the first content page", () => {
    expect(coverFileName("我的标题")).toBe("我的标题-00.png");
    expect(pageFileName(0, "我的标题")).toBe("我的标题-01.png");
    expect([pageFileName(0, "t"), coverFileName("t")].sort()[0]).toBe("t-00.png");
  });

  test("falls back to the default title", () => {
    expect(coverFileName("")).toBe("小红书笔记-00.png");
  });
});

describe("new templates", () => {
  const page: PaginationDecision = { pageIndex: 0, blocks: [], hasContinuation: false };
  const block = { type: BlockType.Paragraph, content: "正文" };

  test("warm-sun and memo are registered", () => {
    expect(templateMap["warm-sun"]).toBe(warmSunTemplate);
    expect(templateMap.memo).toBe(memoTemplate);
    expect(warmSunTemplate.styles).toContain("#fffaf5");
    expect(warmSunTemplate.styles).toContain(".sr-warm-sun-card");
  });

  test("memo renders its nav bar instead of the profile header", () => {
    const container = document.createElement("div");
    const shadow = renderer.renderCard(container, [block], page, memoTemplate, {
      user: { nickname: "Viy", handle: "viy" },
    });
    expect(shadow.querySelector(".memo-nav-back")).not.toBeNull();
    expect(shadow.querySelector(".memo-nav-actions")).not.toBeNull();
    expect(shadow.querySelector(".profile-chrome")).toBeNull();
  });

  test("memo header reserve honors the template floor and profile max", () => {
    expect(memoTemplate.headerReserveMinPx).toBe(110);
    expect(computeHeaderReserve({}, 22, 110)).toBe(110);
    const bigProfile = computeHeaderReserve(
      { avatar: "x", nickname: "n", handle: "h", subtitle: "s" },
      32,
      110
    );
    expect(bigProfile).toBeGreaterThanOrEqual(110);
    expect(bigProfile).toBe(
      computeHeaderReserve({ avatar: "x", nickname: "n", handle: "h", subtitle: "s" }, 32)
    );
  });

  test("memo card style pins the header reserve into the pagination budget", () => {
    const container = document.createElement("div");
    const shadow = renderer.renderCard(container, [block], page, memoTemplate, {});
    const card = shadow.querySelector(`.${memoTemplate.cardClassName}`) as HTMLElement;
    expect(card.style.getPropertyValue("--header-reserve")).toBe("110px");
  });
});
