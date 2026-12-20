export async function copyPngBlobToClipboard(blob: Blob): Promise<void> {
  const ClipboardItemCtor = (window as typeof window & {
    ClipboardItem?: typeof ClipboardItem;
  }).ClipboardItem;

  if (!navigator.clipboard?.write || !ClipboardItemCtor) {
    throw new Error("Clipboard image writing is not available");
  }

  await navigator.clipboard.write([
    new ClipboardItemCtor({
      "image/png": blob,
    }),
  ]);
}

export async function copyRichHtmlToClipboard(html: string, plainText: string): Promise<void> {
  try {
    const electron = (globalThis as any).require?.("electron");
    if (electron?.clipboard?.write) {
      electron.clipboard.write({ html, text: plainText });
      return;
    }
  } catch { /* browser / non-electron runtime */ }
  const ClipboardItemCtor = (globalThis as any).ClipboardItem;
  if (!navigator.clipboard?.write || !ClipboardItemCtor) throw new Error("Rich clipboard writing is not available");
  await navigator.clipboard.write([new ClipboardItemCtor({
    "text/html": new Blob([html], { type: "text/html" }),
    "text/plain": new Blob([plainText], { type: "text/plain" }),
  })]);
}
