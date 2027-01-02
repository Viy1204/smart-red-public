import { toBlob } from "html-to-image";
import html2canvas from "html2canvas";
import { zip } from "fflate";

// Serializing custom properties slows Chrome rasterization on large cards.
export function includeStyleProperties(prop: string): boolean {
	return !prop.startsWith("--");
}

export interface ExportConfig {
	quality: number;
	pixelRatio: number;
	skipFonts: boolean;
	cacheBust: boolean;
	concurrency: number;
	includeStyleProperties: (prop: string) => boolean;
}

export const DEFAULT_EXPORT_CONFIG: ExportConfig = {
	quality: 1,
	pixelRatio: 2,
	skipFonts: false,
	cacheBust: true,
	concurrency: 3,
	includeStyleProperties,
};

export function sanitizeFileName(name: string): string {
	const cleaned = (name || "")
		.replace(/[\\/:*?"<>|]/g, "")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 60)
		.trim();
	return cleaned || "小红书笔记";
}

export function pageFileName(index: number, title?: string): string {
	return `${sanitizeFileName(title ?? "")}-${String(index + 1).padStart(2, "0")}.png`;
}

export function coverFileName(title?: string): string {
	return `${sanitizeFileName(title ?? "")}-00.png`;
}

export function isLikelyBlankImageData(
	data: Uint8ClampedArray,
	width: number,
	height: number,
): boolean {
	if (width <= 0 || height <= 0 || data.length < 4) return true;

	let foundOpaquePixel = false;
	let minR = 255;
	let minG = 255;
	let minB = 255;
	let minA = 255;
	let maxR = 0;
	let maxG = 0;
	let maxB = 0;
	let maxA = 0;
	const pixelCount = width * height;
	const stride = Math.max(1, Math.floor(pixelCount / 4096));

	for (let pixel = 0; pixel < pixelCount; pixel += stride) {
		const offset = pixel * 4;
		const alpha = data[offset + 3];
		if (alpha <= 8) continue;
		foundOpaquePixel = true;
		const red = data[offset];
		const green = data[offset + 1];
		const blue = data[offset + 2];
		minR = Math.min(minR, red);
		minG = Math.min(minG, green);
		minB = Math.min(minB, blue);
		minA = Math.min(minA, alpha);
		maxR = Math.max(maxR, red);
		maxG = Math.max(maxG, green);
		maxB = Math.max(maxB, blue);
		maxA = Math.max(maxA, alpha);
	}

	if (!foundOpaquePixel) return true;
	return maxR - minR <= 3 && maxG - minG <= 3 && maxB - minB <= 3 && maxA - minA <= 3;
}

export class ExportPipeline {
	private config: ExportConfig;
	private fontsWarmedUp = false;
	private fontWarmUpPromise: Promise<void> | null = null;

	constructor(config?: Partial<ExportConfig>) {
		this.config = { ...DEFAULT_EXPORT_CONFIG, ...config };
	}

	async renderToBlob(
		container: HTMLElement,
		pageIndex: number,
	): Promise<Blob> {
		if (document.fonts) {
			await document.fonts.ready;
		}
		await this.waitForImages(container);
		const blob = await this.renderToImage(container);
		if (!blob) {
			throw new Error(
				`Export failed for page ${pageIndex}: both renderers returned null`,
			);
		}
		await this.validateBlob(blob, pageIndex);
		return blob;
	}

	async exportSinglePage(
		container: HTMLElement,
		pageIndex: number,
	): Promise<Blob> {
		return this.renderToBlob(container, pageIndex);
	}

	async exportAllPages(
		containers: HTMLElement[],
		title?: string,
		hasCover = false,
	): Promise<Blob> {
		if (containers.length > 0) {
			if (document.fonts) {
				await document.fonts.ready;
			}
			await this.warmUpFonts(containers[0]);
		}

		const results: Array<{ name: string; data: Uint8Array }> = new Array(containers.length);
		const rawConcurrency = this.config.concurrency;
		const concurrency = Number.isFinite(rawConcurrency)
			? Math.max(1, Math.floor(rawConcurrency))
			: DEFAULT_EXPORT_CONFIG.concurrency;
		const workerCount = Math.min(concurrency, containers.length);

		let nextIndex = 0;
		let hasError = false;
		let firstError: unknown;

		const worker = async (): Promise<void> => {
			while (!hasError) {
				const index = nextIndex++;
				if (index >= containers.length) return;
				try {
					const blob = await this.renderToBlob(containers[index], index);
					const data = new Uint8Array(await blob.arrayBuffer());
					const name = hasCover
						? index === 0
							? coverFileName(title)
							: pageFileName(index - 1, title)
						: pageFileName(index, title);
					results[index] = { name, data };
				} catch (err) {
					if (!hasError) {
						hasError = true;
						firstError = err;
					}
					return;
				}
			}
		};

		await Promise.all(Array.from({ length: workerCount }, () => worker()));
		if (hasError) {
			throw firstError;
		}

		const files: Record<string, Uint8Array> = {};
		for (const entry of results) {
			files[entry.name] = entry.data;
		}

		return new Promise((resolve, reject) => {
			zip(files, { level: 0 }, (err, data) => {
				if (err) {
					reject(err);
				} else {
					resolve(new Blob([data], { type: "application/zip" }));
				}
			});
		});
	}

	private getHtmlToImageOptions() {
		return {
			quality: this.config.quality,
			pixelRatio: this.config.pixelRatio,
			skipFonts: this.config.skipFonts,
			cacheBust: this.config.cacheBust,
			includeStyleProperties: this.config.includeStyleProperties,
		};
	}

	private async warmUpFonts(element: HTMLElement): Promise<void> {
		if (this.fontsWarmedUp) return;
		if (this.config.skipFonts) {
			this.fontsWarmedUp = true;
			return;
		}
		if (!this.fontWarmUpPromise) {
			const opts = this.getHtmlToImageOptions();
			this.fontWarmUpPromise = Promise.resolve()
				.then(() => toBlob(element, opts))
				.catch(() => null)
				.then(() => {
					this.fontsWarmedUp = true;
				});
		}
		await this.fontWarmUpPromise;
	}

	private async renderToImage(element: HTMLElement): Promise<Blob | null> {
		const blob = await this.renderWithHtmlToImage(element);
		if (blob) return blob;
		return this.renderWithHtml2Canvas(element);
	}

	private async renderWithHtmlToImage(
		element: HTMLElement,
	): Promise<Blob | null> {
		await this.warmUpFonts(element);
		const opts = this.getHtmlToImageOptions();
		return Promise.resolve().then(() => toBlob(element, opts)).catch(() => null);
	}

	private async renderWithHtml2Canvas(
		element: HTMLElement,
	): Promise<Blob | null> {
		try {
			const canvas = await html2canvas(element, {
				scale: this.config.pixelRatio,
				useCORS: true,
				allowTaint: false,
				backgroundColor: this.findBackgroundColor(element),
			});

			return new Promise((resolve) => {
				canvas.toBlob(
					(blob) => resolve(blob),
					"image/png",
					this.config.quality,
				);
			});
		} catch {
			return null;
		}
	}

	private async validateBlob(blob: Blob, pageIndex: number): Promise<void> {
		if (blob.size <= 0) {
			throw new Error(`Export failed for page ${pageIndex}: renderer returned an empty PNG`);
		}
		if (blob.type && blob.type !== "image/png") {
			throw new Error(`Export failed for page ${pageIndex}: renderer returned ${blob.type}`);
		}
		if (await this.isLikelyBlankBlob(blob)) {
			throw new Error(`Export failed for page ${pageIndex}: renderer returned a blank PNG`);
		}
	}

	private async isLikelyBlankBlob(blob: Blob): Promise<boolean> {
		const createBitmap = (window as Window & {
			createImageBitmap?: (blob: Blob) => Promise<ImageBitmap>;
		}).createImageBitmap;
		if (!createBitmap || typeof document === "undefined") return false;

		let bitmap: ImageBitmap | null = null;
		try {
			bitmap = await createBitmap(blob);
			const canvas = createEl("canvas");
			canvas.width = 64;
			canvas.height = 64;
			const ctx = canvas.getContext("2d");
			if (!ctx) return false;
			ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
			const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
			return isLikelyBlankImageData(imageData.data, imageData.width, imageData.height);
		} catch {
			return false;
		} finally {
			bitmap?.close?.();
		}
	}

	private async waitForImages(element: HTMLElement): Promise<void> {
		const images = this.collectImages(element);
		await Promise.all(
			images.map(async (img) => {
				if (img.complete) return;
				await new Promise<void>((resolve) => {
					let settled = false;
					let loaded = false;
					let decoding = typeof img.decode === "function";
					const onLoad = () => {
						loaded = true;
						if (!decoding) done();
					};
					const done = () => {
						if (settled) return;
						settled = true;
						window.clearTimeout(timer);
						img.removeEventListener("load", onLoad);
						img.removeEventListener("error", done);
						resolve();
					};
					const timer = window.setTimeout(done, 2500);
					img.addEventListener("load", onLoad);
					img.addEventListener("error", done);
					if (decoding) {
						Promise.resolve().then(() => img.decode()).then(done, () => {
							decoding = false;
							if (loaded || img.complete) done();
						});
					}
				});
			}),
		);
	}

	private collectImages(root: HTMLElement | ShadowRoot): HTMLImageElement[] {
		const images = Array.from(root.querySelectorAll("img"));
		const shadowImages = Array.from(root.querySelectorAll("*"))
			.flatMap((el) => {
				const shadow = (el as HTMLElement).shadowRoot;
				return shadow ? this.collectImages(shadow) : [];
			});
		return [...images, ...shadowImages];
	}

	private findBackgroundColor(element: HTMLElement): string | null {
		const shadowCard = element.shadowRoot?.querySelector<HTMLElement>("[class]") ?? null;
		const target = shadowCard || element.querySelector<HTMLElement>("[class]") || element;
		const color = getComputedStyle(target).backgroundColor;
		return color && color !== "rgba(0, 0, 0, 0)" ? color : null;
	}
}
