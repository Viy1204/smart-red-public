import "./dom-setup";
import * as images from "html-to-image";
import { describe, test, expect, beforeEach, spyOn } from "bun:test";
import {
	ExportPipeline,
	ExportPageError,
	type ExportProgressEvent,
} from "../export-pipeline";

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

test("image error followed by decode rejection cleans up once even when complete", async () => {
  const root = document.createElement("div");
  const img = root.appendChild(document.createElement("img"));
  Object.defineProperty(img, "complete", { value: false, writable: true });
  const remove = spyOn(img, "removeEventListener");
  img.decode = async () => {
    Object.assign(img, { complete: true });
    img.dispatchEvent(new window.Event("error"));
    throw new Error("broken image");
  };
  await (new ExportPipeline() as any).waitForImages(root);
  await Bun.sleep(0);
  expect(remove.mock.calls.map(([name]) => name)).toEqual(["load", "error"]);
}, 1000);

test("load cannot release an export while the bitmap is still decoding", async () => {
  const root = document.createElement("div");
  const img = root.appendChild(document.createElement("img"));
  Object.defineProperty(img, "complete", { value: false, writable: true });
  const decoded = Promise.withResolvers<void>();
  img.decode = () => decoded.promise;
  let returned = false;
  const waiting = (new ExportPipeline() as any).waitForImages(root).then(() => { returned = true; });
  await Promise.resolve();
  Object.assign(img, { complete: true });
  img.dispatchEvent(new window.Event("load"));
  await Bun.sleep(0);
  const returnedBeforeDecode = returned;
  decoded.resolve();
  await waiting;
  expect(returnedBeforeDecode).toBe(false);
  expect(returned).toBe(true);
}, 1000);

for (const mode of ["absent", "throws", "load-first", "reject-first"]) {
  test("image load fallback with decode mode " + mode, async () => {
    const root = document.createElement("div");
    const img = root.appendChild(document.createElement("img"));
    Object.defineProperty(img, "complete", { value: false });
    const fail = () => { throw Error("cannot decode"); };
    const decoded = Promise.withResolvers<void>();
    Object.defineProperty(img, "decode", {
      value: mode === "absent" ? undefined : mode === "throws" ? fail : () => decoded.promise,
    });
    const waiting = (new ExportPipeline() as any).waitForImages(root);
    if (mode === "reject-first") decoded.reject(Error("decode failed"));
    await Bun.sleep(0);
    img.dispatchEvent(new window.Event("load"));
    if (mode === "load-first") decoded.reject(Error("decode failed"));
    await expect(waiting).resolves.toBeUndefined();
  }, 1000);
}

test("timeout releases a stalled decode and late completion cannot clean up twice", async () => {
  const root = document.createElement("div");
  const img = root.appendChild(document.createElement("img"));
  Object.defineProperty(img, "complete", { value: false });
  const decoded = Promise.withResolvers<void>();
  img.decode = () => decoded.promise;
  const remove = spyOn(img, "removeEventListener");
  let expire!: () => void;
  const timer = spyOn(window, "setTimeout").mockImplementationOnce((fn: any) => {
    expire = fn;
    return 1;
  });
  try {
    const waiting = (new ExportPipeline() as any).waitForImages(root);
    await Promise.resolve();
    expect(timer).toHaveBeenCalledWith(expect.any(Function), 2500);
    expire();
    await waiting;
    decoded.resolve();
    await Bun.sleep(0);
    expect(remove.mock.calls.map(([name]) => name)).toEqual(["load", "error"]);
  } finally {
    timer.mockRestore();
  }
}, 1000);

describe("ExportPipeline structured errors and progress", () => {
	test("renderToBlob throws ExportPageError with renderer_null when both renderers return null", async () => {
		const pipeline = new ExportPipeline();
		const container = document.createElement("div");
		try {
			await pipeline.renderToBlob(container, 2);
			expect.unreachable("should have thrown ExportPageError");
		} catch (err) {
			expect(err).toBeInstanceOf(ExportPageError);
			const pageErr = err as ExportPageError;
			expect(pageErr.pageIndex).toBe(2);
			expect(pageErr.reason).toBe("renderer_null");
			expect(pageErr.message).toContain("Export failed for page 2");
		}
	});

	test("validateBlob throws ExportPageError for empty_png, invalid_mime, and blank_png", async () => {
		const pipeline = new ExportPipeline() as any;

		try {
			await pipeline.validateBlob(new Blob([], { type: "image/png" }), 1);
			expect.unreachable("empty blob should throw");
		} catch (err) {
			expect(err).toBeInstanceOf(ExportPageError);
			expect((err as ExportPageError).pageIndex).toBe(1);
			expect((err as ExportPageError).reason).toBe("empty_png");
		}

		try {
			await pipeline.validateBlob(new Blob(["abc"], { type: "image/jpeg" }), 3);
			expect.unreachable("invalid mime should throw");
		} catch (err) {
			expect(err).toBeInstanceOf(ExportPageError);
			expect((err as ExportPageError).pageIndex).toBe(3);
			expect((err as ExportPageError).reason).toBe("invalid_mime");
		}

		const blankSpy = spyOn(pipeline, "isLikelyBlankBlob").mockResolvedValueOnce(true);
		try {
			await pipeline.validateBlob(new Blob(["abc"], { type: "image/png" }), 4);
			expect.unreachable("blank png should throw");
		} catch (err) {
			expect(err).toBeInstanceOf(ExportPageError);
			expect((err as ExportPageError).pageIndex).toBe(4);
			expect((err as ExportPageError).reason).toBe("blank_png");
		} finally {
			blankSpy.mockRestore();
		}
	});

	test("exportAllPages invokes onProgress before and after each page and before zipping", async () => {
		const pipeline = new ExportPipeline();
		const renderSpy = spyOn(pipeline, "renderToBlob").mockImplementation(
			async (_el, idx) => new Blob([`page-${idx}`], { type: "image/png" }),
		);
		const events: ExportProgressEvent[] = [];
		try {
			const containers = [
				document.createElement("div"),
				document.createElement("div"),
				document.createElement("div"),
			];
			const zipBlob = await pipeline.exportAllPages(
				containers,
				"进度测试",
				true,
				(event) => events.push(event),
			);
			expect(zipBlob.type).toBe("application/zip");
			expect(events).toEqual([
				{ completed: 0, total: 3, pageIndex: 0, stage: "rendering" },
				{ completed: 1, total: 3, pageIndex: 0, stage: "rendered" },
				{ completed: 1, total: 3, pageIndex: 1, stage: "rendering" },
				{ completed: 2, total: 3, pageIndex: 1, stage: "rendered" },
				{ completed: 2, total: 3, pageIndex: 2, stage: "rendering" },
				{ completed: 3, total: 3, pageIndex: 2, stage: "rendered" },
				{ completed: 3, total: 3, pageIndex: 2, stage: "zipping" },
			]);
		} finally {
			renderSpy.mockRestore();
		}
	});
});

