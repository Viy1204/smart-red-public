---
name: verify
description: "Offline verification skill for Smart RED (Obsidian plugin converting Markdown notes into Xiaohongshu 3:4 cards and WeChat Official Account inline HTML). Use when checking builds, running unit/integration tests, proving real local rendering/export paths, running fault-injection negative tests, or capturing sanitized offline verification evidence."
---

# Smart RED Offline Verification

Project-local verification guide for **Smart RED** (`src/` -> Obsidian desktop plugin `main.js` + `styles.css`). This file is the single authoritative body; `.agents/skills/verify/SKILL.md` is a thin entrypoint pointing here.

## Safety Boundaries & Pre-Launch Isolation

- **Always disable Bun auto `.env` loading and auto-install BEFORE startup:** never run bare `bun` or `bun test`. Always invoke `bun --no-env-file --no-install ...` (all child processes inside `verify-offline.ts` use the same flags plus a strict allowlist environment that strips inherited tokens/credentials and isolates `HOME`, `USERPROFILE`, `APPDATA`, `LOCALAPPDATA`, `XDG_*`, `TEMP`, `TMP`, `TMPDIR`, proxy vars, and git global config).
- **Offline only:** use existing local `node_modules` and local Edge/Chrome. Never install packages, download dependencies, or modify global config.
- **Evidence directory protection:** `--evidence-dir` accepts only a new or empty non-symlink directory **outside** the repo, all git worktrees, and OneDrive. Paths matching existing files, non-empty directories, OneDrive, or any symlink/junction along the chain are rejected before writing anything.
- **No external side effects:** never publish online, read real `.env`/secrets/accounts/vault notes, push/merge, open PRs, change CI, or create persistent scheduled tasks.
- **Real browser isolation:** Chromium/Edge runs with `--headless=new --disable-gpu --no-first-run --no-default-browser-check --disable-background-networking --disable-component-update --disable-sync --disable-extensions --force-device-scale-factor=1 --user-data-dir=<unique-sandbox-profile>`. Card/sidebar screenshot captures use `--host-resolver-rules=MAP * ~NOTFOUND`; the real `ExportPipeline` loopback harness binds strictly to `127.0.0.1:0` with `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1` and deterministically closes the server and spawned PID in `finally`.
- **Dry-run is not proof:** always observe real artifacts (generated bundle, compiled HTML, PNG headers & decoded pixel variance, unzipped PNG entries from real `ExportPipeline`, exit codes, cleanup verification).

## Surface & Architecture

- **Primary surface:** Obsidian desktop plugin (`RedView` Studio sidebar, Shadow DOM `1080×1440` XHS cards, `414px` WeChat preview, inline HTML clipboard output, `ExportPipeline` PNG/ZIP export). No persistent local HTTP server.
- **Known repo gaps (honest baseline):**
  - On `b4d0db4` (`v0.5.2`), full-repo `tsc --noEmit` exits `0` with `0` errors (`tsconfig.json` now targets `ES2020` with `DOM.Iterable`, resolves real `node_modules/obsidian/obsidian.d.ts` without the old `obsidian-mock` paths override, and excludes `src/__tests__`). `verify-offline.ts typecheck` discloses full-repo status **and** enforces a strict **production TypeScript baseline-diff gate** (`src/**/*.ts` excluding `src/__tests__/**`, temp tsconfig against real `node_modules/obsidian/obsidian.d.ts` with exact original strict `compilerOptions`) against `.claude/skills/verify/tsc-prod-baseline.json` (`0` known entries — strictly zero errors allowed). Both checks strictly fail on spawn errors, signals, abnormal exit codes, non-TypeScript stderr, or exit-code/diagnostic mismatches — never misclassifying a broken `tsc` as `0` new errors.
  - Because `tsconfig.json` excludes `src/__tests__`, test files are verified by `bun --no-env-file --no-install test` (using `bunfig.toml`'s audited `./src/__tests__/bun-preload.ts`) rather than `tsc --noEmit`.
  - `happy-dom` cannot rasterize `html-to-image` / `html2canvas` canvases to PNG, and `src/__tests__/view-export.test.ts` mocks `renderToBlob`. `verify-offline.ts` bridges that gap by bundling and driving the **real `ExportPipeline.renderToBlob` & `exportAllPages`** inside offline loopback Chromium, validating actual `2160×2880` PNGs and unzipped ZIP entries.
  - Real Obsidian Electron host, live clipboard paste into the WeChat editor, and real vault file watchers remain manual smoke steps.

## Single Mandatory Full Entry Point

From the repo root (pass a persistent empty directory outside the repo and OneDrive):

```sh
bun --no-env-file --no-install .claude/skills/verify/verify-offline.ts all --evidence-dir <persistent-empty-dir>
```

`all` enforces running every stage serially: `doctor` -> `build` -> `typecheck` -> `test` (`bun --no-env-file --no-install test`) -> `drive` -> `fault-test` -> verified `cleanup`. It **rejects** `--skip-browser`, fails non-zero if no local browser or real PNG is produced, fails non-zero if sandbox/junction cleanup fails, and never fakes `realRecovered=true`.

## Doctor & Sub-Commands

| Stage / Feature | Command | Key Observable Proof |
| --- | --- | --- |
| Read-only env self-check | `bun --no-env-file --no-install .claude/skills/verify/verify-offline.ts doctor` | Repo files, local `node_modules`, `manifest.json`, `bun`/`node` versions, optional browser binary, read-only git probe |
| Safe isolated real build | `bun --no-env-file --no-install .claude/skills/verify/verify-offline.ts build` | Static safety audit of `package.json` hooks and exact `scripts.build` pipeline structure, `bunfig.toml`, `esbuild.config.mjs`, `scripts/build-template-css.mjs`, `src/__tests__/bun-preload.ts`, and `src/__tests__/obsidian-mock.ts` (blocks unsafe lifecycle/network/env/preload/escape/shell ops or drifted build command); executes the **real** build scripts (with `--no-env-file --no-install --preload ./src/__tests__/bun-preload.ts`) in an isolated temp copy; verifies LF-matched `styles.css`, temp `main.js` (`node --check` + markers), and unchanged repo `main.js`/`styles.css` |
| Production TS gate & disclosure | `bun --no-env-file --no-install .claude/skills/verify/verify-offline.ts typecheck` | Exact strict options + real `obsidian.d.ts`, `src/__tests__` excluded, strict multiset diff (`added=0` vs 0-entry baseline); full-repo `tsc --noEmit` (`0` errors, `src/__tests__` excluded) disclosed; rejects spawn/signal/non-TS/exit-code-mismatch failures |
| Full unit & integration suite | `bun --no-env-file --no-install .claude/skills/verify/verify-offline.ts test` | Runs `bun --no-env-file --no-install test` under strict allowlist env; verifies exit `0`, `failed=0`, `passed>0` |
| Drive + real Chromium render/export | `bun --no-env-file --no-install .claude/skills/verify/verify-offline.ts drive` | Empty/long (`>18` page) boundaries, WeChat inline HTML hygiene, filename/blank guards, real `RedView` dual-mode interactions, headless Chromium `1080×1440` card + sidebar PNGs, and **real `ExportPipeline.renderToBlob` + `exportAllPages`** `2160×2880` PNG + ZIP roundtrip |
| Fault-injection negative suite | `bun --no-env-file --no-install .claude/skills/verify/verify-offline.ts fault-test` | Catches & recovers from: corrupted WeChat HTML, blank/truncated PNG (requires real card PNG — never fakes recovery), drifted CSS, broken real `esbuild.config.mjs` copy, mutated `package.json` `scripts.build` (missing script or missing `--preload`), injected `TS2322` in temp `src/main.ts`, missing/crashing/empty-exit-2 `tsc`, and throwing `ExportPipeline.renderToBlob` copy |

Optional flags:
- `--evidence-dir <dir>`: new or empty non-symlink directory outside repo, worktrees, and OneDrive.
- `--skip-browser`: permitted only for partial `drive`; **rejected** in `all` and `fault-test`.
- `--keep-scratch`: keeps scratch dir for debugging (off by default).

## Helpers

- `.claude/skills/verify/verify-offline.ts` — self-contained Bun/TypeScript verification runner (zero product edits, zero network installs).
- `.claude/skills/verify/tsc-prod-baseline.json` — fixed production TypeScript baseline (`0` entries at base `b4d0db4`).

## Evidence & Cleanup

Artifacts saved inside `<evidence-dir>`:
- `summary.json` — totals, exit status, per-check results, and `cleanup` verification result
- `build-meta.json` — real isolated build exit codes, bundle size, SHA-256 prefix, `repoUntouched`
- `tsc-report.json` — production diff (`added`, `resolved`, `execError`) and full-repo disclosure
- `wechat-compiled.html` — compiled inline HTML from fictional Markdown
- `xhs-card-1080x1440.html` / `.png` & `redview-sidebar-offline.html` / `.png` — offline Chromium renders
- `export-pipeline-card-2x.png` (`2160×2880`) & `export-pipeline-all.zip` — real `ExportPipeline` outputs

Cleanup unlinks tracked Windows directory junctions via `rmdirSync` (never traversing into target `node_modules`) before `rmSync(sandboxRoot, { recursive: true, force: true })`, asserts `!existsSync(sandboxRoot)`, records cleanup failure as exit `1`, and verifies `summary.json` survives teardown.
