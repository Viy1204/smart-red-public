import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const BARE_SEMVER_RE =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function verifyReleaseVersion({ tag, manifest, pkg, versions }) {
  if (typeof tag !== 'string' || !BARE_SEMVER_RE.test(tag)) {
    throw new Error(
      `Release tag must be a bare semantic version (for example, 0.5.2), got: ${JSON.stringify(tag)}`
    );
  }

  if (!isPlainObject(manifest)) {
    throw new Error('manifest.json must contain a JSON object');
  }
  if (!isPlainObject(pkg)) {
    throw new Error('package.json must contain a JSON object');
  }
  if (!isPlainObject(versions)) {
    throw new Error('versions.json must contain a JSON object');
  }

  const errors = [];

  if (typeof manifest.version !== 'string' || manifest.version.length === 0) {
    errors.push('manifest.json is missing a non-empty string "version"');
  } else if (manifest.version !== tag) {
    errors.push(`manifest.json version (${manifest.version}) does not match tag (${tag})`);
  }

  if (typeof manifest.minAppVersion !== 'string' || manifest.minAppVersion.length === 0) {
    errors.push('manifest.json is missing a non-empty string "minAppVersion"');
  }

  if (typeof pkg.version !== 'string' || pkg.version.length === 0) {
    errors.push('package.json is missing a non-empty string "version"');
  } else if (pkg.version !== tag) {
    errors.push(`package.json version (${pkg.version}) does not match tag (${tag})`);
  }

  if (!Object.hasOwn(versions, tag)) {
    errors.push(`versions.json is missing key "${tag}"`);
  } else if (
    typeof manifest.minAppVersion === 'string' &&
    manifest.minAppVersion.length > 0 &&
    versions[tag] !== manifest.minAppVersion
  ) {
    errors.push(
      `versions.json["${tag}"] (${JSON.stringify(versions[tag])}) does not match manifest.json minAppVersion (${manifest.minAppVersion})`
    );
  }

  if (errors.length > 0) {
    throw new Error(`Release version parity check failed:\n- ${errors.join('\n- ')}`);
  }

  return {
    tag,
    minAppVersion: manifest.minAppVersion,
  };
}

function readJsonFile(filePath, label) {
  let raw;
  try {
    raw = readFileSync(filePath, 'utf8');
  } catch (error) {
    throw new Error(`Unable to read ${label}: ${error.message}`);
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid JSON in ${label}: ${error.message}`);
  }
}

export function verifyReleaseVersionFromDir(dir, tag) {
  const manifest = readJsonFile(join(dir, 'manifest.json'), 'manifest.json');
  const pkg = readJsonFile(join(dir, 'package.json'), 'package.json');
  const versions = readJsonFile(join(dir, 'versions.json'), 'versions.json');
  return verifyReleaseVersion({ tag, manifest, pkg, versions });
}

const isMain =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  const tag = process.argv[2] ?? process.env.RELEASE_TAG ?? '';
  try {
    const result = verifyReleaseVersionFromDir(process.cwd(), tag);
    console.log(`Verified release version ${result.tag} (minAppVersion ${result.minAppVersion})`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
