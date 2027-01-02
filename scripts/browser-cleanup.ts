import { rmSync } from 'node:fs';
import type { ChildProcess } from 'node:child_process';

export function removeBrowserProfile(profile: string, remove = rmSync): void {
  remove(profile, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 100,
  });
}

export async function stopBrowser(child: ChildProcess): Promise<void> {
  if (
    child.pid === undefined ||
    child.exitCode !== null ||
    child.signalCode !== null
  )
    return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => finish(new Error('Browser did not exit')),
      5000,
    );
    const exited = () => finish();
    function finish(error?: Error) {
      clearTimeout(timer);
      child.off('exit', exited);
      child.off('error', finish);
      if (error) reject(error);
      else resolve();
    }
    child.once('exit', exited);
    child.once('error', finish);
    try {
      if (
        !child.kill() &&
        child.exitCode === null &&
        child.signalCode === null
      ) {
        finish(new Error('Browser termination failed'));
      }
    } catch (error) {
      finish(error as Error);
    }
  });
}
