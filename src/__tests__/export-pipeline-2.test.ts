import "./dom-setup";
import * as images from "html-to-image";
import { describe, test, expect, beforeEach, spyOn } from "bun:test";
import { ExportPipeline } from "../export-pipeline";

beforeEach(() => {
	if (!(globalThis as any).document?.fonts) {
		(globalThis as any).document.fonts = { ready: Promise.resolve() };
	}
});

describe("ExportPipeline fallback logic", () => {
	test("exportSinglePage throws when both renderers fail", async () => {
		const pipeline = new ExportPipeline();
		const container = document.createElement("div");
		container.innerHTML = "<p>test</p>";

		await expect(
			pipeline.exportSinglePage(container, 0),
		).rejects.toThrow("Export failed for page 0");
	});
});

describe("ExportPipeline renderWithHtml2Canvas", () => {
	test("renderWithHtml2Canvas returns null on html2canvas error", async () => {
		const pipeline = new ExportPipeline();
		const container = document.createElement("div");
		const result = await (pipeline as any).renderWithHtml2Canvas(container);
		expect(result).toBeNull();
	});
});

describe("ExportPipeline config merging", () => {
	test("partial config merges with defaults", () => {
		const pipeline = new ExportPipeline({ quality: 0.8 });
		const config = (pipeline as any).config;
		expect(config.quality).toBe(0.8);
		expect(config.pixelRatio).toBe(2);
		expect(config.cacheBust).toBe(true);
	});
});
test("font warm-up failure still captures, then falls back on a second failure", async () => {
  const pipeline = new ExportPipeline() as any;
  const blob = new Blob(["fixture"], { type: "image/png" });
  const capture = spyOn(images, "toBlob").mockRejectedValue(new Error("not ready")).mockRejectedValueOnce(new Error("warmup")).mockResolvedValueOnce(blob);
  const backup = spyOn(pipeline, "renderWithHtml2Canvas").mockResolvedValue(blob);
  try {
    const card = document.createElement("div");
    expect(await pipeline.renderToImage(card)).toBe(blob);
    expect(backup).not.toHaveBeenCalled();
    expect(await pipeline.renderToImage(card)).toBe(blob);
    expect(capture).toHaveBeenCalledTimes(4);
    expect(backup).toHaveBeenCalledTimes(1);
  } finally {
    capture.mockRestore();
    backup.mockRestore();
  }
});

test("image errors during decode cannot strand listeners or delay export", async () => {
  const root = document.createElement("div");
  const img = root.appendChild(document.createElement("img"));
  Object.defineProperty(img, "complete", { value: false });
  const remove = spyOn(img, "removeEventListener");
  img.decode = async () => {
    img.dispatchEvent(new window.Event("error"));
    throw new Error("broken image");
  };
  await (new ExportPipeline() as any).waitForImages(root);
  expect(remove.mock.calls.map(([name]) => name)).toEqual(["load", "error"]);
}, 1000);
