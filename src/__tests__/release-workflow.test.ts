import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  verifyReleaseVersion,
  verifyReleaseVersionFromDir,
} from '../../scripts/verify-release-version.mjs';

const REPO_ROOT = resolve(import.meta.dir, '../..');

describe('verifyReleaseVersion', () => {
  const validFixture = {
    tag: '0.5.3',
    manifest: { id: 'smart-red', version: '0.5.3', minAppVersion: '1.7.2' },
    pkg: { name: 'smart-red', version: '0.5.3' },
    versions: { '0.5.2': '1.7.2', '0.5.3': '1.7.2' },
  };

  test('passes when tag, manifest.json, package.json, and versions.json match', () => {
    expect(verifyReleaseVersion(validFixture)).toEqual({
      tag: '0.5.3',
      minAppVersion: '1.7.2',
    });
  });

  test('supports prerelease bare semver tags when all metadata matches', () => {
    const result = verifyReleaseVersion({
      tag: '0.6.0-beta.1',
      manifest: { version: '0.6.0-beta.1', minAppVersion: '1.7.2' },
      pkg: { version: '0.6.0-beta.1' },
      versions: { '0.6.0-beta.1': '1.7.2' },
    });
    expect(result).toEqual({ tag: '0.6.0-beta.1', minAppVersion: '1.7.2' });
  });

  test('passes on the repository metadata for the current version', () => {
    const manifest = JSON.parse(readFileSync(resolve(REPO_ROOT, 'manifest.json'), 'utf8'));
    expect(verifyReleaseVersionFromDir(REPO_ROOT, manifest.version)).toEqual({
      tag: manifest.version,
      minAppVersion: manifest.minAppVersion,
    });
  });

  for (const badTag of ['', ' ', 'v0.5.3', '0.5', '01.2.3', 'latest', '0.5.3; echo pwn']) {
    test(`rejects invalid tag ${JSON.stringify(badTag)}`, () => {
      expect(() =>
        verifyReleaseVersion({ ...validFixture, tag: badTag })
      ).toThrow('bare semantic version');
    });
  }

  test('fails when manifest.json version disagrees with tag', () => {
    expect(() =>
      verifyReleaseVersion({
        ...validFixture,
        manifest: { ...validFixture.manifest, version: '0.5.2' },
      })
    ).toThrow('manifest.json version (0.5.2) does not match tag (0.5.3)');
  });

  test('fails when package.json version disagrees with tag', () => {
    expect(() =>
      verifyReleaseVersion({
        ...validFixture,
        pkg: { ...validFixture.pkg, version: '0.5.2' },
      })
    ).toThrow('package.json version (0.5.2) does not match tag (0.5.3)');
  });

  test('fails when versions.json is missing the tag key', () => {
    expect(() =>
      verifyReleaseVersion({
        ...validFixture,
        versions: { '0.5.2': '1.7.2' },
      })
    ).toThrow('versions.json is missing key "0.5.3"');
  });

  test('fails when versions.json minAppVersion disagrees with manifest.json', () => {
    expect(() =>
      verifyReleaseVersion({
        ...validFixture,
        versions: { '0.5.3': '1.6.0' },
      })
    ).toThrow('versions.json["0.5.3"] ("1.6.0") does not match manifest.json minAppVersion (1.7.2)');
  });

  test('reports all mismatches in one error message', () => {
    let message = '';
    try {
      verifyReleaseVersion({
        tag: '0.5.3',
        manifest: { version: '0.5.2', minAppVersion: '1.7.2' },
        pkg: { version: '0.5.1' },
        versions: { '0.5.2': '1.7.2' },
      });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain('manifest.json version (0.5.2)');
    expect(message).toContain('package.json version (0.5.1)');
    expect(message).toContain('versions.json is missing key "0.5.3"');
  });

  test('CLI exits 0 for matching RELEASE_TAG and non-zero for mismatched RELEASE_TAG', () => {
    const manifest = JSON.parse(readFileSync(resolve(REPO_ROOT, 'manifest.json'), 'utf8'));
    const okRun = spawnSync('node', ['scripts/verify-release-version.mjs'], {
      cwd: REPO_ROOT,
      env: { ...process.env, RELEASE_TAG: manifest.version },
      encoding: 'utf8',
    });
    expect(okRun.status).toBe(0);
    expect(okRun.stdout).toContain(`Verified release version ${manifest.version}`);

    const badRun = spawnSync('node', ['scripts/verify-release-version.mjs'], {
      cwd: REPO_ROOT,
      env: { ...process.env, RELEASE_TAG: '9.9.9' },
      encoding: 'utf8',
    });
    expect(badRun.status).not.toBe(0);
    expect(badRun.stderr).toContain('Release version parity check failed');
  });
});

describe('release workflow contract', () => {
  const workflowPath = resolve(REPO_ROOT, '.github/workflows/release.yml');
  const workflowText = readFileSync(workflowPath, 'utf8');

  test('defines top-level read-only permissions and least-privilege publish permissions', () => {
    expect(workflowText).toMatch(/^permissions:\n  contents: read$/m);
    expect(workflowText).toMatch(/publish:\n[\s\S]*?needs: build/);
    expect(workflowText).toMatch(
      /publish:\n[\s\S]*?permissions:\n      contents: write\n      id-token: write\n      attestations: write/
    );
  });

  test('triggers on bare semantic version tag pushes and supports draft configuration', () => {
    expect(workflowText).toContain("'[0-9]+.[0-9]+.[0-9]+'");
    expect(workflowText).toContain('workflow_dispatch:');
    expect(workflowText).toContain('--draft');
  });

  test('avoids inline GitHub expression interpolation inside run blocks', () => {
    const runBlocks = [...workflowText.matchAll(/run:\s*(?:\|\n((?:[ \t]+.*\n?)*)|([^\n]+))/g)];
    expect(runBlocks.length).toBeGreaterThan(0);
    for (const match of runBlocks) {
      const script = match[1] ?? match[2] ?? '';
      expect(script).not.toContain('${{');
    }
  });

  test('builds, tests, checksums, attests, and publishes exact Obsidian plugin assets', () => {
    expect(workflowText).toContain('node scripts/verify-release-version.mjs');
    expect(workflowText).toContain('bun install --frozen-lockfile');
    expect(workflowText).toContain('bun run test');
    expect(workflowText).toContain('bun run build');
    expect(workflowText).toContain('sha256sum main.js manifest.json styles.css > SHA256SUMS');
    expect(workflowText).toContain('sha256sum -c SHA256SUMS');
    expect(workflowText).toContain('actions/upload-artifact@v4');
    expect(workflowText).toContain('actions/download-artifact@v4');
    expect(workflowText).toContain('actions/attest-build-provenance@v2');
    expect(workflowText).toContain('release-assets/main.js');
    expect(workflowText).toContain('release-assets/manifest.json');
    expect(workflowText).toContain('release-assets/styles.css');
    expect(workflowText).toContain('release-assets/SHA256SUMS');
    expect(workflowText).toContain('gh release create');
  });
});
