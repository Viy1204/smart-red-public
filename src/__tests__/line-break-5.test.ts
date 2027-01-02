import { test, expect, describe } from "bun:test";
import { breakLines, getBreakOpportunities } from "../cjk-line-breaker";
function texts(lines: any[]): string[] { return lines.map((l) => l.text); }

describe("batch 5", () => {
  test("t81", () => { const text = "한글텍스트입니다"; const lines = breakLines(text, 8); expect(lines.map(l => l.text).join("")).toBe(text); });
  test("t82", () => { const lines = breakLines("abc", 2); expect(lines.map(l => l.text).join("")).toBe("abc"); });
  test("t83", () => { const lines = breakLines("你好", 2); expect(texts(lines)).toEqual(["你", "好"]); });
  test("t84", () => { const text = "https://example.com"; const lines = breakLines(text, 10); expect(lines.map(l => l.text).join("")).toBe(text); });
  test("t85", () => { const text = "1234567890"; const lines = breakLines(text, 5); expect(lines.map(l => l.text).join("")).toBe(text); });
  test("t86", () => expect(breakLines("", 10, "Arial")).toEqual([]));
  test("t87", () => { const lines = breakLines("注意：重要事项", 8); expect(lines.map(l => l.text).join("")).toBe("注意：重要事项"); });
  test("t88", () => { const lines = breakLines("第一；第二；第三", 8); expect(lines.map(l => l.text).join("")).toBe("第一；第二；第三"); });
  test("t89", () => { const text = "（圆括号）[方括号]【方头括号】"; const lines = breakLines(text, 10); expect(lines.map(l => l.text).join("")).toBe(text); });
  test("t90", () => { const text = "https://example.com/very/long/path/to/resource"; const lines = breakLines(text, 20); expect(lines.map(l => l.text).join("")).toBe(text); });
  test("t91", () => { const text = "什么？！真的吗？！"; const lines = breakLines(text, 8); expect(lines.map(l => l.text).join("")).toBe(text); });
  test("t92", () => { const text = "价格3.14元"; const lines = breakLines(text, 6); expect(lines.map(l => l.text).join("")).toBe(text); });
  test("t93", () => { const text = "contact@example.com"; const lines = breakLines(text, 10); expect(lines.map(l => l.text).join("")).toBe(text); });
  test("t94", () => { const text = "春眠不觉晓处处闻啼鸟夜来风雨声花落知多少"; const lines = breakLines(text, 8); for (const line of lines) expect(line.width).toBeLessThanOrEqual(8); expect(lines.map(l => l.text).join("")).toBe(text); });
  test("t95", () => { const text = "中华人民共和国万岁"; const lines = breakLines(text, 6); expect(lines.map(l => l.text).join("")).toBe(text); });
  test("t96", () => { const lines = breakLines("这是一个很长的中文句子用来测试断行功能", 12); expect(lines.length).toBeGreaterThan(1); for (const line of lines) expect(line.width).toBeLessThanOrEqual(12); });
  test("t97", () => { const lines = breakLines("今天天气很好", 6); expect(texts(lines)).toEqual(["今天天", "气很好"]); });
  test("t98", () => { const lines = breakLines("你好世界", 10); expect(texts(lines)).toEqual(["你好世界"]); });
  test("t99", () => { const lines = breakLines("hello", 10); expect(texts(lines)).toEqual(["hello"]); expect(lines.map(l => l.width)).toEqual([5]); });
  test("t100", () => { const lines = breakLines("你好世界", 10); expect(texts(lines)).toEqual(["你好世界"]); expect(lines.map(l => l.width)).toEqual([8]); });

  test("t101 long CJK paragraph preserves text, offsets, and width bounds", () => {
    const unit = "这是一段用于测试中文断行性能的段落文本，包含标点符号、数字12345以及英文字母abc。";
    const text = unit.repeat(Math.ceil(10000 / unit.length)).slice(0, 10000);
    const lines = breakLines(text, 40);
    expect(lines.length).toBeGreaterThan(400);
    expect(lines.map(l => l.text).join("")).toBe(text);
    let expectedStart = 0;
    for (const line of lines) {
      expect(line.start).toBe(expectedStart);
      expect(line.end).toBe(expectedStart + line.text.length);
      expect(line.width).toBeLessThanOrEqual(40);
      expectedStart = line.end;
    }
    expect(expectedStart).toBe(text.length);
  });

  test("t102 long segmented URL preserves text and updates URL state across wraps", () => {
    const url = "https://example.com/" + "segment/".repeat(500);
    expect(url.length).toBe(4020);
    const lines = breakLines(url, 40);
    expect(lines.map(l => l.text).join("")).toBe(url);
    expect(lines[0].text).toBe(url.slice(0, 40));
    let expectedStart = 0;
    for (const line of lines) {
      expect(line.start).toBe(expectedStart);
      expect(line.end).toBe(expectedStart + line.text.length);
      expect(line.width).toBeLessThanOrEqual(40);
      expectedStart = line.end;
    }
    expect(expectedStart).toBe(url.length);

    const mixed = "前缀说明文字 " + "https://example.com/a/b/c/d/e/f" + " 后续中文说明。";
    const mixedLines = breakLines(mixed, 14);
    expect(mixedLines.map(l => l.text).join("")).toBe(mixed);

    const barePrefix = "https:// foo bar baz";
    const bareLines = breakLines(barePrefix, 12);
    expect(bareLines.map(l => l.text).join("")).toBe(barePrefix);
    expect(texts(bareLines)).toEqual(["https:// ", "foo bar baz"]);
  });

  test("t103 repeated breakLines and getBreakOpportunities calls remain deterministic", () => {
    const samples = [
      "https://example.com/path/to/item?a=1&b=2 接着一段中文测试。",
      "www.example.org/docs/guide/index.html",
      "https:// 仅前缀不构成链接",
      "春眠不觉晓，处处闻啼鸟。夜来风雨声，花落知多少。",
    ];
    const baselineLines = samples.map(s => breakLines(s, 16));
    const baselineOpps = samples.map(s => getBreakOpportunities(s));

    for (let round = 0; round < 20; round++) {
      for (let idx = 0; idx < samples.length; idx++) {
        expect(breakLines(samples[idx], 16)).toEqual(baselineLines[idx]);
        expect(getBreakOpportunities(samples[idx])).toEqual(baselineOpps[idx]);
      }
    }
  });
});
