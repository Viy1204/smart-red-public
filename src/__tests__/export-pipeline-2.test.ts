import "./dom-setup";
import * as images from "html-to-image";
import * as fflate from "fflate";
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
    expect(capture).toHaveBeenCalledTimes(3);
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

describe("ExportPipeline batch optimizations", () => {
  test("exportAllPages warms up fonts once per instance before capturing N cards", async () => {
    const pipeline = new ExportPipeline();
    const cards = Array.from({ length: 5 }, () => document.createElement("div"));
    const cardIndex = new Map(cards.map((el, i) => [el, i]));
    const capture = spyOn(images, "toBlob").mockImplementation(async (el: any) => {
      const idx = cardIndex.get(el) ?? 0;
      return new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, idx])], { type: "image/png" });
    });
    try {
      await pipeline.exportAllPages(cards, "deck", false);
      expect(capture).toHaveBeenCalledTimes(6);

      capture.mockClear();
      await pipeline.exportAllPages(cards, "deck", false);
      expect(capture).toHaveBeenCalledTimes(5);
    } finally {
      capture.mockRestore();
    }
  });

  test("exportAllPages bounds concurrency and runs faster than sequential", async () => {
    const cards = Array.from({ length: 6 }, () => document.createElement("div"));
    const cardIndex = new Map(cards.map((el, i) => [el, i]));
    let inFlight = 0;
    let maxInFlight = 0;
    const capture = spyOn(images, "toBlob").mockImplementation(async (el: any) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await Bun.sleep(20);
      inFlight--;
      const idx = cardIndex.get(el) ?? 0;
      return new Blob([new Uint8Array([1, 2, 3, idx])], { type: "image/png" });
    });
    try {
      const defaultPipeline = new ExportPipeline();
      const tConcurrent = performance.now();
      await defaultPipeline.exportAllPages(cards, "deck", false);
      const concurrentMs = performance.now() - tConcurrent;
      expect(maxInFlight).toBe(3);

      inFlight = 0;
      maxInFlight = 0;
      const customPipeline = new ExportPipeline({ concurrency: 2 });
      await customPipeline.exportAllPages(cards, "deck", false);
      expect(maxInFlight).toBe(2);

      const sequentialPipeline = new ExportPipeline({ concurrency: 1 });
      const tSequential = performance.now();
      await sequentialPipeline.exportAllPages(cards, "deck", false);
      const sequentialMs = performance.now() - tSequential;
      expect(concurrentMs).toBeLessThan(sequentialMs);
    } finally {
      capture.mockRestore();
    }
  });

  test("exportAllPages preserves deterministic ZIP entry order and bytes when workers finish out of order", async () => {
    const cards = Array.from({ length: 4 }, () => document.createElement("div"));
    const cardIndex = new Map(cards.map((el, i) => [el, i]));
    const delays = [45, 30, 15, 2];
    let warmUpDone = false;
    const capture = spyOn(images, "toBlob").mockImplementation(async (el: any) => {
      const idx = cardIndex.get(el) ?? 0;
      if (!warmUpDone) {
        warmUpDone = true;
        return new Blob([new Uint8Array([0])], { type: "image/png" });
      }
      await Bun.sleep(delays[idx]);
      return new Blob([new Uint8Array([10 + idx, 20 + idx, 30 + idx])], { type: "image/png" });
    });
    try {
      const pipeline = new ExportPipeline({ concurrency: 4 });
      const zipWithCover = await pipeline.exportAllPages(cards, "报告", true);
      const coverFiles = fflate.unzipSync(new Uint8Array(await zipWithCover.arrayBuffer()));
      expect(Object.keys(coverFiles)).toEqual([
        "报告-00.png",
        "报告-01.png",
        "报告-02.png",
        "报告-03.png",
      ]);
      expect(Array.from(coverFiles["报告-00.png"])).toEqual([10, 20, 30]);
      expect(Array.from(coverFiles["报告-01.png"])).toEqual([11, 21, 31]);
      expect(Array.from(coverFiles["报告-02.png"])).toEqual([12, 22, 32]);
      expect(Array.from(coverFiles["报告-03.png"])).toEqual([13, 23, 33]);

      const zipWithoutCover = await pipeline.exportAllPages(cards, "报告", false);
      const pageFiles = fflate.unzipSync(new Uint8Array(await zipWithoutCover.arrayBuffer()));
      expect(Object.keys(pageFiles)).toEqual([
        "报告-01.png",
        "报告-02.png",
        "报告-03.png",
        "报告-04.png",
      ]);
      expect(Array.from(pageFiles["报告-04.png"])).toEqual([13, 23, 33]);
    } finally {
      capture.mockRestore();
    }
  });

  test("exportAllPages packages ZIP with store-only level 0", async () => {
    const pipeline = new ExportPipeline();
    const cards = Array.from({ length: 2 }, () => document.createElement("div"));
    const capture = spyOn(images, "toBlob").mockResolvedValue(
      new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a])], { type: "image/png" }),
    );
    const zipSpy = spyOn(fflate, "zip");
    try {
      const archive = await pipeline.exportAllPages(cards, "store-test", false);
      expect(zipSpy).toHaveBeenCalledTimes(1);
      expect(zipSpy.mock.calls[0][1]).toEqual({ level: 0 });

      const bytes = new Uint8Array(await archive.arrayBuffer());
      const compressionMethod = bytes[8] | (bytes[9] << 8);
      expect(compressionMethod).toBe(0);

      const files = fflate.unzipSync(bytes);
      expect(Object.keys(files)).toEqual(["store-test-01.png", "store-test-02.png"]);
      expect(Array.from(files["store-test-01.png"])).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
    } finally {
      capture.mockRestore();
      zipSpy.mockRestore();
    }
  });

  test("exportAllPages rejects with failing page index and leaves no unhandled rejections", async () => {
    const pipeline = new ExportPipeline({ concurrency: 3 });
    const cards = Array.from({ length: 6 }, () => document.createElement("div"));
    const cardIndex = new Map(cards.map((el, i) => [el, i]));
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);

    const startedPages: number[] = [];
    let warmUpDone = false;
    const capture = spyOn(images, "toBlob").mockImplementation(async (el: any) => {
      if (!warmUpDone) {
        warmUpDone = true;
        return new Blob([new Uint8Array([1])], { type: "image/png" });
      }
      const idx = cardIndex.get(el) ?? 0;
      startedPages.push(idx);
      if (idx === 1) {
        await Bun.sleep(5);
        return null;
      }
      if (idx === 2) {
        await Bun.sleep(15);
        return null;
      }
      await Bun.sleep(20);
      return new Blob([new Uint8Array([idx + 1])], { type: "image/png" });
    });
    const backup = spyOn(pipeline as any, "renderWithHtml2Canvas").mockResolvedValue(null);

    try {
      await expect(pipeline.exportAllPages(cards, "fail-test", false)).rejects.toThrow(
        "Export failed for page 1",
      );
      await Bun.sleep(30);
      expect(unhandled).toEqual([]);
      expect(startedPages).not.toContain(4);
      expect(startedPages).not.toContain(5);
    } finally {
      process.off("unhandledRejection", onUnhandled);
      capture.mockRestore();
      backup.mockRestore();
    }
  });
});
