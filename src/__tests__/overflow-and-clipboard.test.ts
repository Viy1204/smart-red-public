import { describe, expect, test } from 'bun:test';
import { paginateMeasured } from '../pagination-engine';
import { BlockType } from '../types';
import { copyRichHtmlToClipboard } from '../clipboard';

describe('overflow and clipboard boundaries', () => {
  test('paginateMeasured marks indivisible overflow only', () => {
    const image = { type: BlockType.Image, content: 'x.png' };
    const oversized = paginateMeasured([image], {
      availableHeight: 100,
      measure: () => 120,
      breakWidthFor: () => 80,
    });
    expect(oversized[0].isOverflow).toBe(true);
    const normal = paginateMeasured(
      [{ type: BlockType.Paragraph, content: 'ok' }],
      { availableHeight: 100, measure: () => 20, breakWidthFor: () => 80 },
    );
    expect(normal[0].isOverflow).toBeFalsy();
  });
  test('prefers Electron rich clipboard when available', async () => {
    const win = window as any;
    const original = win.require;
    let payload: any;
    win.require = () => ({
      clipboard: {
        write: (value: any) => {
          payload = value;
        },
      },
    });
    await copyRichHtmlToClipboard('<p>x</p>', 'x');
    expect(payload).toEqual({ html: '<p>x</p>', text: 'x' });
    win.require = original;
  });
  test('falls back to navigator ClipboardItem', async () => {
    const win = window as any;
    const originalItem = win.ClipboardItem;
    const originalNavigator = globalThis.navigator;
    let written: any[] = [];
    win.ClipboardItem = class {
      constructor(public data: any) {}
    };
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        clipboard: {
          write: async (items: any[]) => {
            written = items;
          },
        },
      },
    });
    await copyRichHtmlToClipboard('<p>x</p>', 'x');
    expect(written).toHaveLength(1);
    expect(written[0].data['text/html']).toBeInstanceOf(Blob);
    win.ClipboardItem = originalItem;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: originalNavigator,
    });
  });
});
