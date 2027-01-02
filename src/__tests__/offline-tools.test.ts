import { expect, test } from 'bun:test';
import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import { waitForBrowserResult } from '../../.claude/skills/verify/verify-offline';
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeCssIfChanged } from '../../scripts/build-template-css.mjs';
import {
  removeBrowserProfile,
  stopBrowser,
} from '../../scripts/browser-cleanup';
import { resolveSemanticTokens } from '../../scripts/preview-tokens';
import { deriveSemanticTokens } from '../palettes';

test('a repeat build leaves identical CSS untouched and repairs drift', () => {
  const dir = mkdtempSync(join(tmpdir(), 'smart-red-css-'));
  const file = join(dir, 'styles.css');
  try {
    const css = '.card {}\r\n';
    expect(writeCssIfChanged(file, css)).toBe(true);
    utimesSync(file, 1000000000, 1000000000);
    const mtime = statSync(file).mtimeMs;
    expect(writeCssIfChanged(file, css)).toBe(false);
    expect(statSync(file).mtimeMs).toBe(mtime);
    expect(writeCssIfChanged(file, '.fixed {}\r\n')).toBe(true);
    expect(readFileSync(file, 'utf8')).toBe('.fixed {}\r\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('browser cleanup waits for exit and surfaces kill failures', async () => {
  const child = Object.assign(new EventEmitter(), {
    pid: 123,
    exitCode: null,
    signalCode: null,
    kill() {
      queueMicrotask(() => child.emit('exit'));
      return true;
    },
  });
  await stopBrowser(child as any);
  expect(child.listenerCount('exit')).toBe(0);
  child.kill = () => false;
  await expect(stopBrowser(child as any)).rejects.toThrow('termination failed');
  child.kill = () => {
    throw Error('denied');
  };
  await expect(stopBrowser(child as any)).rejects.toThrow('denied');
  await stopBrowser({ ...child, exitCode: 0 } as any);
});

test('cleanup never attempts to kill a browser that failed to spawn', async () => {
  const child = Object.assign(new EventEmitter(), {
    pid: undefined,
    exitCode: null,
    signalCode: null,
    kill() {
      throw Error('unexpected kill');
    },
  });
  await stopBrowser(child as any);
  expect(child.listenerCount('error')).toBe(0);
  expect(child.listenerCount('exit')).toBe(0);
});

test('browser harness preserves spawn ENOENT and removes the losing listener', async () => {
  const child = spawn(
    join(tmpdir(), 'missing-browser-' + crypto.randomUUID() + '.exe'),
  );
  await expect(
    waitForBrowserResult(child, new Promise(() => {})),
  ).rejects.toMatchObject({ code: 'ENOENT' });
  expect(child.pid).toBeUndefined();
  await stopBrowser(child);
  expect(child.listenerCount('error')).toBe(0);
  const running = new EventEmitter();
  await waitForBrowserResult(running as any, Promise.resolve());
  expect(running.listenerCount('error')).toBe(0);
});

test('locked browser profiles get retries and persistent errors are visible', () => {
  expect(() =>
    removeBrowserProfile('fixture', (_, options) => {
      expect(options?.maxRetries).toBeGreaterThan(0);
      throw new Error('locked profile');
    }),
  ).toThrow('locked profile');
});

test('preview uses native palette keys and reports degraded output on failure', () => {
  let failures = 0;
  const degraded = () => {
    failures++;
  };
  const theme = { textColor: '#eeeeee', backgroundColor: '#141414' };
  const actual = resolveSemanticTokens(theme, undefined, degraded);
  const tokens = deriveSemanticTokens(theme);
  expect(actual['--code']).toBe(tokens.codeText);
  expect(actual['--strong-color']).toBe(tokens.bold);
  expect(actual['--highlight-color']).toBe(tokens.highlight);
  expect(actual['--quote-bg']).toBe(tokens.surface);
  expect(failures).toBe(0);
  for (const derive of [
    () => {
      throw Error('failed');
    },
    () => ({}) as any,
  ]) {
    expect(
      resolveSemanticTokens(theme, undefined, degraded, derive)['--paper'],
    ).toBe('#141414');
  }
  expect(failures).toBe(2);
});
