import { BlockType, type SemanticBlock } from "../types";
import { tokenizeInlineMath, unescapeDollarSigns } from "../inline-math";
import type { InlineMathMap, PreRenderedInlineMath } from "../math-mermaid-renderer";

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function applyEmphasis(escaped: string): string {
  return escaped
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/==((?:[^=]|=(?!=))+)==/g, "<mark>$1</mark>")
    .replace(/~~([^~]+)~~/g, "<del>$1</del>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
}

function renderInlineMathToken(expr: string, preRendered?: PreRenderedInlineMath): string {
  if (preRendered?.svg) {
    const va = preRendered.verticalAlign ? ` style="vertical-align:${escapeHtml(preRendered.verticalAlign)};"` : "";
    return `<span class="sr-inline-math"${va}>${preRendered.svg}</span>`;
  }
  if (preRendered?.error) {
    return `<code class="sr-inline-math-fallback" title="${escapeHtml(preRendered.error)}">$${escapeHtml(expr)}$</code>`;
  }
  return `<span class="sr-inline-math" data-math="${escapeHtml(expr)}">${escapeHtml(expr)}</span>`;
}

export function renderInlineMarkdown(text: string, inlineMath?: InlineMathMap): string {
  const tokens: string[] = [];
  const stash = (html: string) => {
    const token = `\u0000${tokens.length}\u0000`;
    tokens.push(html);
    return token;
  };

  let safe = "";
  for (const part of tokenizeInlineMath(text)) {
    if (part.type === "code") {
      const inner = part.value.replace(/^`+|`+$/g, "");
      safe += stash(`<code>${escapeHtml(inner)}</code>`);
    } else if (part.type === "math") {
      safe += stash(renderInlineMathToken(part.value, inlineMath?.[part.value]));
    } else {
      safe += escapeHtml(unescapeDollarSigns(part.value));
    }
  }

  safe = safe.replace(/\[\[([^\]]+)\]\]/g, (_m, raw: string) => {
    const display = raw.includes("|") ? raw.split("|").slice(1).join("|") : raw;
    return stash(`<span class="wikilink">${escapeHtml(display.replace("#", " / "))}</span>`);
  });
  safe = safe.replace(/\[([^\]]*)\]\((https?:\/\/[^)\s]+|[^)\s]+)\)/g, (_m, label: string, url: string) => {
    const cleanLabel = label.trim() || url.replace(/^https?:\/\//, "").replace(/\/$/, "");
    return stash(`<a href="${url}">${applyEmphasis(cleanLabel)}</a>`);
  });
  const stashUrl = (url: string) => {
    const label = url.replace(/^https?:\/\//, "").replace(/\/$/, "");
    return stash(`<a href="${url}">${label}</a>`);
  };
  // Match an outer highlight before its URL so closing == stays outside href.
  safe = safe.replace(/==((?:[^=]|=(?!=))+)==|https?:\/\/[^\s<]+/g, (match, highlight: string | undefined) =>
    highlight === undefined
      ? stashUrl(match)
      : `==${highlight.replace(/https?:\/\/[^\s<]+/g, stashUrl)}==`
  );
  safe = applyEmphasis(safe);

  const tokenRe = new RegExp(`${String.fromCharCode(0)}(\\d+)${String.fromCharCode(0)}`, "g");
  return safe.replace(tokenRe, (_m, idx: string) => tokens[Number(idx)] ?? "");
}

export function stripInlineMarkdown(text: string): string {
  const unwrapped = tokenizeInlineMath(text)
    .map((part) => (part.type === "math" ? part.value : part.type === "code" ? part.value : unescapeDollarSigns(part.value)))
    .join("");
  return unwrapped
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g, (_m, page: string, alias: string) => alias || page)
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/==((?:[^=]|=(?!=))+)==/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1$2")
    .replace(/[_#>]/g, "")
    .trim();
}

export function renderList(raw: string, inlineMath?: InlineMathMap): string {
  const lines = raw.split("\n").filter((line) => line.trim().length > 0);
  const ordered = lines.some((line) => /^\s*\d+\.\s/.test(line));
  const tag = ordered ? "ol" : "ul";
  const items = lines.map((line) => {
    const task = line.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/);
    if (task) {
      const checked = task[1].toLowerCase() === "x";
      return `<li class="task-item ${checked ? "is-checked" : ""}"><span class="task-box">${checked ? "✓" : ""}</span><span>${renderInlineMarkdown(task[2], inlineMath)}</span></li>`;
    }
    const clean = line.replace(/^\s*[-*+]\s+/, "").replace(/^\s*\d+\.\s+/, "");
    return `<li>${renderInlineMarkdown(clean, inlineMath)}</li>`;
  });
  return `<${tag}>${items.join("")}</${tag}>`;
}

export function renderTable(raw: string, inlineMath?: InlineMathMap): string {
  const rows = raw.split("\n").filter((row) => row.trim().length > 0);
  if (rows.length === 0) return "";

  const parseRow = (row: string) =>
    row
      .split("|")
      .map((cell) => cell.trim())
      .filter((cell, index, arr) => cell.length > 0 || (index > 0 && index < arr.length - 1));

  const headers = parseRow(rows[0]);
  const bodyRows = rows.slice(1).filter((row) => !/^[\s|:-]+$/.test(row)).map(parseRow);

  return [
    "<table><thead><tr>",
    headers.map((header) => `<th>${renderInlineMarkdown(header, inlineMath)}</th>`).join(""),
    "</tr></thead><tbody>",
    bodyRows
      .map((row) => `<tr>${row.map((cell) => `<td>${renderInlineMarkdown(cell, inlineMath)}</td>`).join("")}</tr>`)
      .join(""),
    "</tbody></table>",
  ].join("");
}

export function renderCodeBlock(block: SemanticBlock): string {
  const language = ((block.metadata?.language as string | undefined) || "text").toUpperCase();
  const startLine = (block.metadata?.startLineNumber as number | undefined) || 1;
  const rows = block.content.split("\n").map((line, index) =>
    `<span class="code-line"><span class="line-num">${startLine + index}</span><span class="code-text">${escapeHtml(line) || " "}</span></span>`
  );
  return `<figure class="code-block"><figcaption>${escapeHtml(language)}</figcaption><pre>${rows.join("")}</pre></figure>`;
}

export type CalloutKind = "tip" | "warning" | "quote" | "note";

const CALLOUT_KIND_MAP: Record<string, { kind: CalloutKind; defaultTitle: string }> = {
  tip: { kind: "tip", defaultTitle: "提示" },
  hint: { kind: "tip", defaultTitle: "提示" },
  important: { kind: "tip", defaultTitle: "提示" },
  warning: { kind: "warning", defaultTitle: "注意" },
  caution: { kind: "warning", defaultTitle: "注意" },
  attention: { kind: "warning", defaultTitle: "注意" },
  danger: { kind: "warning", defaultTitle: "注意" },
  error: { kind: "warning", defaultTitle: "注意" },
  bug: { kind: "warning", defaultTitle: "注意" },
  quote: { kind: "quote", defaultTitle: "引用" },
  cite: { kind: "quote", defaultTitle: "引用" },
};

export function resolveCalloutMeta(rawType: string): { kind: CalloutKind; defaultTitle: string } {
  return CALLOUT_KIND_MAP[rawType.trim().toLowerCase()] ?? { kind: "note", defaultTitle: "备忘" };
}

export function isQuoteCardPage(blocks: SemanticBlock[]): boolean {
  const meaningful = blocks.filter((b) => b.type !== BlockType.Spacer);
  return meaningful.length === 1 && meaningful[0].type === BlockType.Blockquote &&
    stripInlineMarkdown(meaningful[0].content).length <= 180;
}

function renderCallout(block: SemanticBlock): string {
  const inlineMath = block.metadata?.inlineMath as InlineMathMap | undefined;
  const rawType =
    typeof block.metadata?.calloutType === "string" && block.metadata.calloutType.trim()
      ? block.metadata.calloutType.trim().toLowerCase()
      : "note";
  const mapped = CALLOUT_KIND_MAP[rawType] ?? { kind: "note", defaultTitle: "备忘" };
  const customTitle =
    typeof block.metadata?.title === "string" ? block.metadata.title.trim() : "";
  const displayTitle = customTitle || mapped.defaultTitle;
  const trimmedBody = block.content.trim();
  const bodyHtml = trimmedBody
    ? trimmedBody
        .split(/\n{2,}/)
        .map((para) => `<p>${renderInlineMarkdown(para, inlineMath).replace(/\n/g, "<br />")}</p>`)
        .join("")
    : "";

  return [
    `<aside class="sr-callout sr-callout-${mapped.kind}" data-callout="${escapeHtml(rawType)}">`,
    `<div class="sr-callout-title">${renderInlineMarkdown(displayTitle, inlineMath)}</div>`,
    bodyHtml ? `<div class="sr-callout-body">${bodyHtml}</div>` : "",
    `</aside>`,
  ].join("");
}

function renderRenderedAssetBlock(block: SemanticBlock, kind: "math" | "mermaid"): string {
  const renderedPng = typeof block.metadata?.renderedPng === "string" ? block.metadata.renderedPng : "";
  const renderedSvg = typeof block.metadata?.renderedSvg === "string" ? block.metadata.renderedSvg : "";
  const renderError = typeof block.metadata?.renderError === "string" ? block.metadata.renderError : "";
  const naturalWidth = block.metadata?.naturalWidth;
  const naturalHeight = block.metadata?.naturalHeight;
  const figureClass = kind === "math" ? "math-block" : "mermaid-block";
  const alt = kind === "math" ? "Math formula" : "Mermaid diagram";

  if (renderedPng) {
    let imgAttrs = "";
    if (typeof naturalWidth === "number" && typeof naturalHeight === "number" && naturalWidth > 0 && naturalHeight > 0) {
      const widthAtMaxHeight = Math.round((960 * naturalWidth) / naturalHeight);
      const maxWidth = kind === "math" ? Math.min(Math.round(naturalWidth), widthAtMaxHeight) : widthAtMaxHeight;
      imgAttrs =
        ` width="${Math.round(naturalWidth)}" height="${Math.round(naturalHeight)}"` +
        ` style="width: min(100%, ${maxWidth}px); height: auto;"`;
    }
    return `<figure class="${figureClass}"><img src="${escapeHtml(renderedPng)}" alt="${alt}"${imgAttrs} /></figure>`;
  }

  if (renderedSvg) {
    return `<figure class="${figureClass}"><div class="${figureClass}-svg">${renderedSvg}</div></figure>`;
  }

  const label = kind === "math" ? "MATH FALLBACK" : "MERMAID FALLBACK";
  const hint = renderError ? ` · ${escapeHtml(renderError)}` : "";
  return `<figure class="sr-render-fallback sr-${kind}-fallback"><figcaption>${label}${hint}</figcaption><pre><code>${escapeHtml(block.content)}</code></pre></figure>`;
}

export function renderBlock(block: SemanticBlock): string {
  const inlineMath = block.metadata?.inlineMath as InlineMathMap | undefined;
  switch (block.type) {
    case BlockType.Heading: {
      const level = Math.min(Math.max((block.metadata?.level as number) || 2, 1), 6);
      return `<h${level}>${renderInlineMarkdown(block.content, inlineMath)}</h${level}>`;
    }
    case BlockType.Paragraph:
      return `<p>${renderInlineMarkdown(block.content, inlineMath).replace(/\n/g, "<br />")}</p>`;
    case BlockType.CodeBlock:
      return renderCodeBlock(block);
    case BlockType.MathBlock:
      return renderRenderedAssetBlock(block, "math");
    case BlockType.Mermaid:
      return renderRenderedAssetBlock(block, "mermaid");
    case BlockType.Blockquote:
      return `<blockquote>${renderInlineMarkdown(block.content, inlineMath).replace(/\n/g, "<br />")}</blockquote>`;
    case BlockType.Callout:
      return renderCallout(block);
    case BlockType.List:
      return renderList(block.content, inlineMath);
    case BlockType.HorizontalRule:
      return `<hr />`;
    case BlockType.Spacer: {
      const gaps = typeof block.metadata?.gaps === "number" ? Math.max(1, block.metadata.gaps) : 1;
      return `<div class="md-spacer" style="height: calc(${gaps} * var(--para-gap))"></div>`;
    }
    case BlockType.Image: {
      const alt = (block.metadata?.alt as string | undefined) || "";
      const naturalWidth = block.metadata?.naturalWidth;
      const naturalHeight = block.metadata?.naturalHeight;
      let imgAttrs = "";
      if (typeof naturalWidth === "number" && typeof naturalHeight === "number") {
        const widthAtMaxHeight = Math.round((960 * naturalWidth) / naturalHeight);
        imgAttrs =
          ` width="${Math.round(naturalWidth)}" height="${Math.round(naturalHeight)}"` +
          ` style="width: min(100%, ${widthAtMaxHeight}px); height: auto;"`;
      }
      const caption = alt ? `<figcaption>${renderInlineMarkdown(alt, inlineMath)}</figcaption>` : "";
      return `<figure class="image-block"><img src="${escapeHtml(block.content)}" alt="${escapeHtml(alt)}"${imgAttrs} />${caption}</figure>`;
    }
    case BlockType.Table:
      return renderTable(block.content, inlineMath);
    default:
      return `<p>${renderInlineMarkdown(block.content, inlineMath)}</p>`;
  }
}

export function renderBlocks(blocks: SemanticBlock[]): string {
  return blocks.map(renderBlock).join("");
}
