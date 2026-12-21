import { sanitizeHTMLToDom } from "obsidian";
import type {
  CoverLayout,
  CoverLayoutSetting,
  CoverRenderContext,
  TemplateRenderContext,
} from "./types";
import { escapeHtml } from "./blocks";
import { VERIFIED_BADGE_SVG } from "./chrome";

// --- Cover page (big-type title card) ---

export const COVER_TITLE_MIN_PX = 84;
export const COVER_TITLE_FIT_MIN_PX = 56;
export const COVER_TITLE_MAX_PX = 150;

export function resolveCoverLayout(
  setting: CoverLayoutSetting | undefined,
  templateDefault?: CoverLayout
): CoverLayout {
  if (setting && setting !== "auto") return setting;
  return templateDefault ?? "classic";
}

const FULLWIDTH_OR_CJK_RE =
  /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF，。！？：；、“”‘’（）【】《》—…]/;

// CJK and fullwidth glyphs are one em wide; bold uppercase Latin is wider than
// lowercase/digits, and spaces are narrower.
function stripHighlightMarkers(title: string): string { return title.replace(/==/g, ""); }

function effectiveTitleLength(title: string): number {
  return Array.from(title).reduce((sum, ch) => {
    if (FULLWIDTH_OR_CJK_RE.test(ch)) return sum + 1;
    if (ch === " " || ch === "\t") return sum + 0.36;
    if (/[A-Z]/.test(ch)) return sum + 0.72;
    return sum + 0.58;
  }, 0);
}

// Split at word boundaries so a cover title does not break inside a Chinese
// compound ("空 / 间"). Intl.Segmenter is available in Obsidian's Chromium and
// in the test runtime; per-character splitting is the fallback.
function titleWords(title: string): string[] {
  const Segmenter = (Intl as unknown as {
    Segmenter?: new (
      locale: string,
      options: { granularity: string }
    ) => { segment: (input: string) => Iterable<{ segment: string }> };
  }).Segmenter;
  if (Segmenter) {
    const segments = new Segmenter("zh", { granularity: "word" }).segment(title);
    return Array.from(segments, (part) => part.segment).filter(Boolean);
  }
  return Array.from(title);
}

const forbiddenLineStart = /^[，。！？：；、）】」』”’…—的了着过是在和与而但就也都把被给让对从向为以于]/;
const forbiddenLineEnd = /[（【「『“‘]$/;

export function coverTitleLines(title: string, availWidth = 920): string[] {
  const text = stripHighlightMarkers(title).trim();
  if (!text) return [""];
  const total = Math.max(1, effectiveTitleLength(text));
  const fontSize = coverTitleFontSize(text, availWidth);
  const maxPerLine = Math.max(1, Math.floor(availWidth / fontSize));
  const targetLines = Math.min(3, Math.max(1, Math.ceil(total / maxPerLine)));
  if (targetLines === 1) return [text];

  const words = titleWords(text);
  const target = total / targetLines;
  const lines: string[] = [];
  let current = "";
  let currentLength = 0;
  for (const word of words) {
    const wordLength = effectiveTitleLength(word);
    const wouldBe = currentLength + wordLength;
    if (current && wouldBe > target + 1.2 && lines.length < targetLines - 1) {
      lines.push(current.trimEnd());
      current = word.trimStart();
      currentLength = wordLength;
    } else {
      current += word;
      currentLength = wouldBe;
    }
  }
  if (current.trim()) lines.push(current.trim());

  for (let index = 1; index < lines.length; index += 1) {
    if (
      forbiddenLineStart.test(lines[index]) &&
      lines[index - 1] &&
      effectiveTitleLength(lines[index - 1]) + 1 <= maxPerLine
    ) {
      lines[index - 1] += lines[index][0];
      lines[index] = lines[index].slice(1);
    }
  }
  for (let index = 0; index < lines.length - 1; index += 1) {
    if (forbiddenLineEnd.test(lines[index])) {
      const last = lines[index].slice(-1);
      lines[index] = lines[index].slice(0, -1);
      lines[index + 1] = last + lines[index + 1];
    }
  }
  const nonEmpty = lines.filter((line) => line.length > 0);
  // Avoid leaving a 1-character orphan line when an adjacent line can donate one char.
  for (let index = nonEmpty.length - 1; index > 0; index -= 1) {
    if (nonEmpty[index].trim().length === 1 && nonEmpty[index - 1].length > 2) {
      const donor = nonEmpty[index - 1];
      const moved = donor.slice(-1);
      nonEmpty[index - 1] = donor.slice(0, -1).trimEnd();
      nonEmpty[index] = moved + nonEmpty[index];
    }
  }
  for (let index = 0; index < nonEmpty.length - 1; index += 1) {
    if (nonEmpty[index].trim().length === 1 && nonEmpty[index + 1].length > 2) {
      const donor = nonEmpty[index + 1];
      const moved = donor[0];
      nonEmpty[index] = nonEmpty[index] + moved;
      nonEmpty[index + 1] = donor.slice(1).trimStart();
    }
  }
  return nonEmpty.filter((line) => line.length > 0);
}

// Formula-first size so headless environments (happy-dom measures 0) and the
// pre-fit first paint both land near the final value; fitCoverTitle only
// shrinks from here against real DOM metrics.
export function coverTitleFontSize(title: string, availWidth = 920): number {
  const len = Math.max(1, effectiveTitleLength(stripHighlightMarkers(title)));
  // Budget up to 3 wrapped lines; per-line chars drive the size so the value
  // is monotonically non-increasing in title length (no jumps at row breaks).
  // The 0.9 factor leaves side breathing room instead of edge-to-edge type.
  const perLine = Math.ceil(len / 3);
  return Math.max(
    COVER_TITLE_MIN_PX,
    Math.min(COVER_TITLE_MAX_PX, Math.floor((availWidth / perLine) * 0.9))
  );
}

export function fitCoverTitle(
  titleEl: HTMLElement,
  boxEl: HTMLElement,
  minPx = COVER_TITLE_FIT_MIN_PX,
  maxPx = COVER_TITLE_MAX_PX
): void {
  const boxWidth = boxEl.clientWidth;
  const boxHeight = boxEl.clientHeight;
  if (!boxWidth || !boxHeight) return;

  // Shrink-only: the formula seed is the ceiling, so the fit never inflates
  // the title to fill the whole box. Height cap keeps whitespace around it.
  const seeded = parseFloat(titleEl.style.fontSize);
  const ceiling = Math.min(maxPx, Number.isFinite(seeded) && seeded > 0 ? seeded : maxPx);
  const maxTitleHeight = boxHeight * 0.62;
  const lineEls = Array.from(titleEl.querySelectorAll<HTMLElement>(".cover-title-line"));
  const linesFitWithoutWrap = (fontSize: number): boolean => {
    if (lineEls.length === 0) return true;
    const hadMeasuringClass = lineEls.map((lineEl) =>
      lineEl.classList.contains("is-measuring-nowrap")
    );
    let nowrapFits = true;
    try {
      for (const lineEl of lineEls) {
        lineEl.classList.add("is-measuring-nowrap");
      }
      // A block-level .cover-title-line has scrollWidth === boxWidth when it
      // fits and > boxWidth only when nowrap text overflows the container.
      nowrapFits = lineEls.every((lineEl) => lineEl.scrollWidth <= boxWidth);
    } finally {
      lineEls.forEach((lineEl, index) => {
        if (!hadMeasuringClass[index]) {
          lineEl.classList.remove("is-measuring-nowrap");
        }
      });
    }
    if (!nowrapFits) return false;
    return lineEls.every((lineEl) => {
      const lineHeight = lineEl.offsetHeight || lineEl.getBoundingClientRect().height;
      return lineHeight <= 0 || lineHeight <= fontSize * 1.65;
    });
  };
  const fits = (fontSize: number): boolean => {
    titleEl.style.fontSize = `${fontSize}px`;
    if (titleEl.scrollHeight > maxTitleHeight || titleEl.scrollWidth > boxWidth) {
      return false;
    }
    return linesFitWithoutWrap(fontSize);
  };

  if (fits(ceiling)) return;
  if (!fits(minPx)) {
    titleEl.style.fontSize = `${minPx}px`;
    return; // keep the floor; allow normal wrapping at minPx
  }
  let lo = minPx;
  let hi = ceiling;
  while (hi - lo > 2) {
    const mid = Math.round((lo + hi) / 2);
    if (fits(mid)) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  titleEl.style.fontSize = `${lo}px`;
}

function renderCoverProfile(context?: TemplateRenderContext): string {
  const user = context?.user;
  const avatar = (user?.avatar || "").trim();
  const nickname = (user?.nickname || "").trim();
  const handle = (user?.handle || "").trim().replace(/^@+/, "");
  if (!avatar && !nickname && !handle) return "";
  const roundAvatar = user?.roundAvatar !== false;
  const badge = user?.verifiedBadge === true && nickname ? VERIFIED_BADGE_SVG : "";
  return `
    <div class="cover-profile">
      ${avatar ? `<img class="cover-avatar ${roundAvatar ? "is-round" : ""}" src="${escapeHtml(avatar)}" alt="${escapeHtml(nickname || "avatar")}" />` : ""}
      <span class="cover-profile-copy">
        ${nickname ? `<span class="cover-profile-name">${escapeHtml(nickname)}${badge}</span>` : ""}
        ${handle ? `<span class="cover-profile-handle">@${escapeHtml(handle)}</span>` : ""}
      </span>
    </div>
  `;
}

function sanitizeCoverImageUrl(raw: string | undefined): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  if (/^(https?:|app:|file:|blob:)/i.test(trimmed)) return trimmed;
  if (/^data:image\/(png|jpe?g|gif|webp|avif|bmp);/i.test(trimmed)) return trimmed;
  const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch) return "";
  return trimmed;
}

export function layoutTitleCover(el: HTMLElement, ctx: CoverRenderContext): void {
  const layout = resolveCoverLayout(ctx.coverLayout);
  const title = (ctx.title || "").trim() || "Smart RED";
  const defaultAvailWidth = layout === "poster" ? 936 : 920;
  const availWidth =
    typeof ctx.sidePadding === "number" && ctx.sidePadding > 0
      ? Math.max(320, 1080 - 2 * ctx.sidePadding)
      : defaultAvailWidth;
  const trimmed = title.trim();
  const fontSize = coverTitleFontSize(trimmed, availWidth);
  const plainTitle = stripHighlightMarkers(trimmed);
  const plainChars = Array.from(plainTitle);
  const ranges: Array<[number, number]> = [];
  const re = /==(.+?)==/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(trimmed))) {
    const start = Array.from(trimmed.slice(0, match.index).replace(/==/g, "")).length;
    if (match[1]) ranges.push([start, start + Array.from(match[1]).length]);
  }
  let cursor = 0;
  const titleHtml = coverTitleLines(plainTitle, availWidth).map((line) => {
    let out = "";
    let open = false;
    for (const ch of Array.from(line)) {
      while (cursor < plainChars.length && plainChars[cursor] !== ch && /\s/.test(plainChars[cursor])) cursor += 1;
      const highlighted = ranges.some(([from, to]) => cursor >= from && cursor < to);
      if (highlighted && !open) { out += '<mark class="cover-highlight">'; open = true; }
      if (!highlighted && open) { out += '</mark>'; open = false; }
      out += escapeHtml(ch);
      if (plainChars[cursor] === ch) cursor += 1;
    }
    if (open) out += '</mark>';
    return `<span class="cover-title-line">${out}</span>`;
  }).join("");
  const series = (ctx.series || "").trim();
  const subtitle = (ctx.subtitle || "").trim();
  const seriesHtml = series ? `<div class="cover-series">${escapeHtml(series)}</div>` : "";
  const subtitleHtml = subtitle ? `<p class="cover-subtitle">${escapeHtml(subtitle)}</p>` : "";
  const profile = ctx.showAuthor !== false ? renderCoverProfile(ctx) : "";

  let html: string;
  if (layout === "split") {
    const coverImage = sanitizeCoverImageUrl(ctx.coverImage);
    if (coverImage) {
      html = `
        <div class="cover-flow cover-flow-split" data-cover-layout="split">
          <div class="cover-split-hero has-media">
            <img class="cover-split-media" src="${escapeHtml(coverImage)}" alt="${escapeHtml(title)}" />
            ${seriesHtml}
          </div>
          <div class="cover-split-body has-title">
            <div class="cover-title-box">
              <h1 class="cover-title" style="font-size: ${fontSize}px">${titleHtml}</h1>
              <div class="cover-underline"></div>
              ${subtitleHtml}
            </div>
            ${profile}
          </div>
        </div>
      `;
    } else {
      html = `
        <div class="cover-flow cover-flow-split" data-cover-layout="split">
          <div class="cover-split-hero">
            ${seriesHtml}
            <div class="cover-title-box">
              <h1 class="cover-title" style="font-size: ${fontSize}px">${titleHtml}</h1>
            </div>
          </div>
          <div class="cover-split-body">
            ${subtitleHtml}
            ${profile}
          </div>
        </div>
      `;
    }
  } else {
    html = `
      <div class="cover-flow cover-flow-${layout}" data-cover-layout="${layout}">
        ${seriesHtml}
        <div class="cover-title-box">
          <h1 class="cover-title" style="font-size: ${fontSize}px">${titleHtml}</h1>
          <div class="cover-underline"></div>
          ${subtitleHtml}
        </div>
        ${profile}
      </div>
    `;
  }
  el.empty();
  el.appendChild(sanitizeHTMLToDom(html));
}
