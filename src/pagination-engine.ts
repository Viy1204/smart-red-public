import { SemanticBlock, BlockType } from "./types";
import {
  breakLines,
  getBreakOpportunities,
  isProhibitedAtEnd,
  isProhibitedAtStart,
  type LineBreak,
} from "./cjk-line-breaker";

export interface PaginationDecision {
  pageIndex: number;
  blocks: SemanticBlock[];
  hasContinuation: boolean;
  continuationFrom?: number;
  isOverflow?: boolean;
}

export interface PaginateContext {
  availableHeight: number;
  // Height of the given blocks laid out together as one page, trailing margin excluded.
  measure(blocks: SemanticBlock[]): number;
  // Width units (CJK char = 2) per line, used to split paragraphs.
  breakWidthFor(block: SemanticBlock): number;
  // Pull a line back when a split would leave a single line on the next page.
  avoidWidows?: boolean;
}


export function isSameParagraphSource(a: SemanticBlock, b: SemanticBlock): boolean {
  if (a.type !== BlockType.Paragraph || b.type !== BlockType.Paragraph) return false;
  const aSource = a.metadata?.sourceBlockId;
  const bSource = b.metadata?.sourceBlockId;
  return typeof aSource === "string" && aSource.length > 0 && aSource === bSource;
}

export function mergeParagraphFragments(first: SemanticBlock, second: SemanticBlock): SemanticBlock {
  const num = (value: unknown): number | undefined =>
    typeof value === "number" ? value : undefined;
  const firstStart = num(first.metadata?.fragmentStart);
  const secondStart = num(second.metadata?.fragmentStart);
  const firstEnd = num(first.metadata?.fragmentEnd);
  const secondEnd = num(second.metadata?.fragmentEnd);
  const content = `${first.content}${second.content}`;

  return {
    ...first,
    content,
    metadata: {
      ...second.metadata,
      ...first.metadata,
      fragmentStart: Math.min(firstStart ?? secondStart ?? 0, secondStart ?? firstStart ?? 0),
      fragmentEnd: Math.max(
        firstEnd ?? secondEnd ?? content.length,
        secondEnd ?? firstEnd ?? content.length
      ),
    },
  };
}

export function normalizeParagraphFragments(blocks: SemanticBlock[]): SemanticBlock[] {
  const normalized: SemanticBlock[] = [];
  for (const block of blocks) {
    const previous = normalized[normalized.length - 1];
    if (previous && isSameParagraphSource(previous, block)) {
      normalized[normalized.length - 1] = mergeParagraphFragments(previous, block);
    } else {
      normalized.push(block);
    }
  }
  return normalized;
}

export function createParagraphFragment(
  block: SemanticBlock,
  lines: LineBreak[],
  start: number,
  end: number
): SemanticBlock {
  const baseStart = typeof block.metadata?.fragmentStart === "number"
    ? block.metadata.fragmentStart
    : 0;
  const firstLineStart = lines[start]?.start ?? 0;
  const lastLineEnd = lines[end - 1]?.end ?? block.content.length;

  return {
    ...block,
    content: lines.slice(start, end).map((line) => line.text).join(""),
    metadata: {
      ...block.metadata,
      fragmentStart: baseStart + firstLineStart,
      fragmentEnd: baseStart + lastLineEnd,
    },
  };
}

// Same content and metadata contract as createParagraphFragment, addressed by
// character offset instead of estimated-line index. Safe because breakLines
// tiles the text contiguously with `text === content.slice(start, end)`.
export function sliceParagraph(
  block: SemanticBlock,
  start: number,
  end: number
): SemanticBlock {
  const baseStart = typeof block.metadata?.fragmentStart === "number"
    ? block.metadata.fragmentStart
    : 0;

  return {
    ...block,
    content: block.content.slice(start, end),
    metadata: {
      ...block.metadata,
      fragmentStart: baseStart + start,
      fragmentEnd: baseStart + end,
    },
  };
}

// Cutting inside `**bold**` or a link would leak raw markers into both halves.
const CUT_UNSAFE = /[*`~=[\]\\\n]/;

// CUT_UNSAFE only guards the refine window; the coarse line-based cut can still
// land inside an inline span, stranding unpaired markers on both pages where
// they render as literal asterisks. Collect span ranges so the cut can step out.
function inlineSpanRanges(content: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  const patterns = [
    /[*][*][^*]+[*][*]/g,
    /==(?:[^=]|=(?!=))+==/g,
    /~~[^~]+~~/g,
    /`[^`]+`/g,
    /(?<=^|[^*])[*][^*]+[*](?=[^*]|$)/g,
  ];
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(content)) !== null) {
      ranges.push([m.index, m.index + m[0].length]);
    }
  }
  return ranges;
}

// Move a cut that falls inside an inline span back to the span start, so the
// whole span flows onto the next page intact. Returns 0 when the span opens
// the paragraph; the caller then refuses the split and the paragraph moves
// to the next page whole.
function adjustCutOutsideInlineSpans(content: string, cut: number): number {
  const ranges = inlineSpanRanges(content).sort((a, b) => b[0] - a[0]);
  for (const [start, end] of ranges) {
    if (cut > start && cut < end) cut = start;
  }
  return cut;
}

// Line-break opportunities strictly inside (from, to) that also respect kinsoku,
// so a refined cut never strands punctuation or halves a Latin word.
function safeCutPositions(content: string, from: number, to: number): number[] {
  return getBreakOpportunities(content).filter((pos) => {
    if (pos <= from || pos >= to) return false;
    const prev = content[pos - 1] ?? "";
    const next = content[pos] ?? "";
    return !isProhibitedAtEnd(prev) && !isProhibitedAtStart(next);
  });
}

interface SplitResult {
  first: SemanticBlock;
  second: SemanticBlock;
}

function paragraphLines(block: SemanticBlock, ctx: PaginateContext): LineBreak[] {
  const width = Math.max(1, Math.floor(ctx.breakWidthFor(block)));
  return breakLines(block.content, width);
}

// Largest k in [min, max] passing `fits`, or 0 when none does.
function binarySearchMax(
  min: number,
  max: number,
  fits: (k: number) => boolean
): number {
  let low = min;
  let high = max;
  let best = 0;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (fits(mid)) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return best;
}

// `breakWidthFor` estimates characters-per-line as floor(column / fontSize), but
// the browser fits more: a line carrying Latin words or narrow punctuation holds
// a character or two extra. Cutting on an estimated boundary therefore lands a
// character or two off the real one, and the page's last rendered line can end
// up nearly empty — at worst a single orphan character.
//
// So walk the cut forward through the window the coarse search rejected, taking
// the furthest position that still fits. `to` is known not to fit, so the result
// is the last cut before the text spills onto another line: the final rendered
// line comes out full and no orphan is possible.
function refineParagraphCut(
  block: SemanticBlock,
  current: SemanticBlock[],
  ctx: PaginateContext,
  from: number,
  to: number
): number {
  if (to <= from) return from;
  if (CUT_UNSAFE.test(block.content.slice(from, to))) return from;

  const stops = safeCutPositions(block.content, from, to);
  if (stops.length === 0) return from;

  const k = binarySearchMax(1, stops.length, (i) =>
    ctx.measure([...current, sliceParagraph(block, 0, stops[i - 1])]) <=
    ctx.availableHeight
  );
  return k >= 1 ? stops[k - 1] : from;
}

function trySplitParagraph(
  block: SemanticBlock,
  current: SemanticBlock[],
  ctx: PaginateContext
): SplitResult | null {
  const lines = paragraphLines(block, ctx);
  if (lines.length <= 1) return null;

  let best = binarySearchMax(1, lines.length - 1, (k) =>
    ctx.measure([...current, createParagraphFragment(block, lines, 0, k)]) <=
    ctx.availableHeight
  );
  if (best < 1) return null;

  if (ctx.avoidWidows && lines.length - best === 1) {
    if (best > 1) best -= 1;
    else if (ctx.measure([block]) <= ctx.availableHeight) return null;
  }

  const coarseCut = lines[best - 1].end;
  let rawCut = refineParagraphCut(block, current, ctx, coarseCut, lines[best].end);
  if (ctx.avoidWidows && rawCut > coarseCut) {
    const width = Math.max(1, Math.floor(ctx.breakWidthFor(block)));
    if (breakLines(block.content.slice(rawCut), width).length === 1) {
      rawCut = coarseCut;
    }
  }
  const cut = adjustCutOutsideInlineSpans(block.content, rawCut);
  if (cut <= 0) return null;

  const first = sliceParagraph(block, 0, cut);
  const second = sliceParagraph(block, cut, block.content.length);
  if (!first.content.trim() || !second.content.trim()) return null;
  return { first, second };
}

function trySplitCodeBlock(
  block: SemanticBlock,
  current: SemanticBlock[],
  ctx: PaginateContext
): SplitResult | null {
  const codeLines = block.content.split("\n");
  if (codeLines.length < 2) return null;

  const startLineNumber = typeof block.metadata?.startLineNumber === "number"
    ? block.metadata.startLineNumber
    : 1;
  const isContinuation = block.metadata?.isCodeContinuation === true;

  const firstPart = (k: number): SemanticBlock => ({
    ...block,
    content: codeLines.slice(0, k).join("\n"),
    metadata: {
      ...block.metadata,
      isCodeContinuation: isContinuation,
      continuationMarker: isContinuation ? "↩ continued" : undefined,
      startLineNumber,
      endLineNumber: startLineNumber + k - 1,
    },
  });

  const best = binarySearchMax(1, codeLines.length - 1, (k) =>
    ctx.measure([...current, firstPart(k)]) <= ctx.availableHeight
  );
  if (best < 1) return null;

  const second: SemanticBlock = {
    ...block,
    content: codeLines.slice(best).join("\n"),
    metadata: {
      ...block.metadata,
      isCodeContinuation: true,
      continuationMarker: "↩ continued",
      startLineNumber: startLineNumber + best,
    },
  };
  return { first: firstPart(best), second };
}

function listItemLines(block: SemanticBlock): string[][] {
  const lines = block.content.split("\n").filter((line) => line.trim().length > 0);
  const items: string[][] = [];
  for (const line of lines) {
    const isItemStart = /^\s*[-*+]\s/.test(line) || /^\s*\d+\.\s/.test(line);
    if (isItemStart || items.length === 0) {
      items.push([line]);
    } else {
      items[items.length - 1].push(line);
    }
  }
  return items;
}

function trySplitList(
  block: SemanticBlock,
  current: SemanticBlock[],
  ctx: PaginateContext
): SplitResult | null {
  if (block.children && block.children.length >= 2) {
    const children = block.children;
    const firstPart = (k: number): SemanticBlock => ({
      ...block,
      content: children.slice(0, k).map((c) => c.content).join("\n"),
      children: children.slice(0, k),
    });
    const best = binarySearchMax(1, children.length - 1, (k) =>
      ctx.measure([...current, firstPart(k)]) <= ctx.availableHeight
    );
    if (best < 1) return null;
    return {
      first: firstPart(best),
      second: {
        ...block,
        content: children.slice(best).map((c) => c.content).join("\n"),
        children: children.slice(best),
      },
    };
  }

  const items = listItemLines(block);
  if (items.length < 2) return null;
  const firstPart = (k: number): SemanticBlock => ({
    ...block,
    content: items.slice(0, k).map((item) => item.join("\n")).join("\n"),
  });
  const best = binarySearchMax(1, items.length - 1, (k) =>
    ctx.measure([...current, firstPart(k)]) <= ctx.availableHeight
  );
  if (best < 1) return null;
  return {
    first: firstPart(best),
    second: {
      ...block,
      content: items.slice(best).map((item) => item.join("\n")).join("\n"),
    },
  };
}

function trySplitBlockquote(
  block: SemanticBlock,
  current: SemanticBlock[],
  ctx: PaginateContext
): SplitResult | null {
  if (!block.children || block.children.length < 2) return null;
  const children = block.children;
  const firstPart = (k: number): SemanticBlock => ({
    ...block,
    content: children.slice(0, k).map((c) => c.content).join("\n\n"),
    children: children.slice(0, k),
  });
  const best = binarySearchMax(1, children.length - 1, (k) =>
    ctx.measure([...current, firstPart(k)]) <= ctx.availableHeight
  );
  if (best < 1) return null;
  return {
    first: firstPart(best),
    second: {
      ...block,
      content: children.slice(best).map((c) => c.content).join("\n\n"),
      children: children.slice(best),
    },
  };
}

function trySplitBlock(
  block: SemanticBlock,
  current: SemanticBlock[],
  ctx: PaginateContext
): SplitResult | null {
  switch (block.type) {
    case BlockType.Paragraph:
      return trySplitParagraph(block, current, ctx);
    case BlockType.CodeBlock:
      return trySplitCodeBlock(block, current, ctx);
    case BlockType.List:
      return trySplitList(block, current, ctx);
    case BlockType.Blockquote:
      return trySplitBlockquote(block, current, ctx);
    default:
      return null;
  }
}

// True when placing the heading at the bottom of the current page would leave
// it stranded without at least a couple of lines of its following content.
function headingShouldBreakPage(
  heading: SemanticBlock,
  follower: SemanticBlock | undefined,
  current: SemanticBlock[],
  ctx: PaginateContext
): boolean {
  if (current.length === 0) return false;
  const withHeading = [...current, heading];
  if (ctx.measure(withHeading) > ctx.availableHeight) return true;
  if (!follower) return false;

  let probe = follower;
  if (follower.type === BlockType.Paragraph) {
    const lines = paragraphLines(follower, ctx);
    if (lines.length > 2) {
      probe = createParagraphFragment(follower, lines, 0, 2);
    }
  } else if (ctx.measure([follower]) > ctx.availableHeight) {
    // Follower never fits on any page; only require the heading itself to fit.
    return false;
  }
  return ctx.measure([...withHeading, probe]) > ctx.availableHeight;
}

export function paginateMeasured(
  blocks: SemanticBlock[],
  ctx: PaginateContext
): PaginationDecision[] {
  if (blocks.length === 0 || ctx.availableHeight <= 0) return [];

  const queue = [...blocks];
  const pages: SemanticBlock[][] = [];
  let current: SemanticBlock[] = [];

  const fits = (candidate: SemanticBlock[]) =>
    ctx.measure(candidate) <= ctx.availableHeight;
  const closePage = () => {
    if (current.length > 0) {
      pages.push(normalizeParagraphFragments(current));
      current = [];
    }
  };

  while (queue.length > 0) {
    const block = queue.shift() as SemanticBlock;

    if (block.type === BlockType.HorizontalRule) {
      // `---` means "start the next card here"; the rule itself is not rendered.
      closePage();
      continue;
    }

    if (block.type === BlockType.Spacer) {
      // Whitespace is invisible at page boundaries: it never opens a page,
      // and one that does not fit at the bottom is dropped with the break.
      if (current.length === 0) continue;
      if (fits([...current, block])) {
        current.push(block);
      } else {
        closePage();
      }
      continue;
    }

    if (
      block.type === BlockType.Heading &&
      headingShouldBreakPage(block, queue[0], current, ctx)
    ) {
      closePage();
      queue.unshift(block);
      continue;
    }

    if (fits([...current, block])) {
      current.push(block);
      continue;
    }

    const split = trySplitBlock(block, current, ctx);
    if (split) {
      current.push(split.first);
      closePage();
      queue.unshift(split.second);
      continue;
    }

    if (current.length > 0) {
      closePage();
      queue.unshift(block);
      continue;
    }

    // Alone on an empty page and unsplittable: emit as its own page; the card
    // clips the overflow.
    current.push(block);
    closePage();
  }
  closePage();

  // Trailing whitespace right before a page break is invisible; drop it.
  for (const page of pages) {
    while (page.length > 1 && page[page.length - 1].type === BlockType.Spacer) {
      page.pop();
    }
  }

  return pages.map((pageBlocks, index) => ({
    pageIndex: index,
    blocks: pageBlocks,
    hasContinuation: index < pages.length - 1,
    continuationFrom: index > 0 ? index - 1 : undefined,
    isOverflow: pageBlocks.length === 1 && ctx.measure(pageBlocks) > ctx.availableHeight,
  }));
}
