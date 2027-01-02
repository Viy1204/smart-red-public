import './dom-setup';
import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { copyPngBlobToClipboard, copyRichHtmlToClipboard } from '../clipboard';

describe('copyPngBlobToClipboard', () => {
  const originalRequire = (window as any).require;
  const originalNavigator = globalThis.navigator;
  const originalClipboardItem = (window as any).ClipboardItem;

  beforeEach(() => {
    (window as any).ClipboardItem = class {
      data: Record<string, Blob>;
      constructor(data: Record<string, Blob>) {
        this.data = data;
      }
    };
  });

  afterEach(() => {
    (window as any).require = originalRequire;
    Object.defineProperty(globalThis, 'navigator', {
      value: originalNavigator,
      configurable: true,
    });
    (window as any).ClipboardItem = originalClipboardItem;
  });

  test('failed native HTML write uses the web clipboard and sanitizes terminal failures', async () => {
    (window as any).require = () => ({
      clipboard: {
        write() {
          throw Error('private content');
        },
      },
    });
    const items: any[] = [];
    Object.defineProperty(globalThis, 'navigator', {
      value: { clipboard: { write: (data: any[]) => items.push(...data) } },
      configurable: true,
    });
    await copyRichHtmlToClipboard('<b>ok</b>', 'ok');
    expect(await items[0].data['text/html'].text()).toBe('<b>ok</b>');
    expect(await items[0].data['text/plain'].text()).toBe('ok');
    (window as any).ClipboardItem = undefined;
    await expect(
      copyRichHtmlToClipboard('private content', 'ok'),
    ).rejects.toThrow(
      /^Native clipboard failed and browser clipboard is unavailable$/,
    );
  });

  test('writes PNG blob to clipboard', async () => {
    let written: any[] | null = null;
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        clipboard: {
          write: async (items: any[]) => {
            written = items;
          },
        },
      },
      configurable: true,
    });

    const blob = new Blob(['png'], { type: 'image/png' });
    await copyPngBlobToClipboard(blob);

    expect(written).not.toBeNull();
    expect(written![0].data['image/png']).toBe(blob);
  });

  test('throws when clipboard image writing is unavailable', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: {},
      configurable: true,
    });

    const blob = new Blob(['png'], { type: 'image/png' });
    await expect(copyPngBlobToClipboard(blob)).rejects.toThrow(
      'Clipboard image writing is not available',
    );
  });
});
