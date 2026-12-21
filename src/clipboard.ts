interface ElectronClipboardLike {
  clipboard?: {
    write?: (data: { html?: string; text?: string }) => void;
  };
}

interface ExtendedWindow extends Window {
  ClipboardItem?: new (items: Record<string, Blob>) => ClipboardItem;
  require?: (id: string) => unknown;
}

export async function copyPngBlobToClipboard(blob: Blob): Promise<void> {
  const ClipboardItemCtor = (window as ExtendedWindow).ClipboardItem;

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
  const win = window as ExtendedWindow;
  try {
    const electron = win.require?.("electron") as ElectronClipboardLike | undefined;
    if (electron?.clipboard?.write) {
      electron.clipboard.write({ html, text: plainText });
      return;
    }
  } catch { /* browser / non-electron runtime */ }
  const ClipboardItemCtor = win.ClipboardItem;
  if (!navigator.clipboard?.write || !ClipboardItemCtor) throw new Error("Rich clipboard writing is not available");
  await navigator.clipboard.write([new ClipboardItemCtor({
    "text/html": new Blob([html], { type: "text/html" }),
    "text/plain": new Blob([plainText], { type: "text/plain" }),
  })]);
}
