---
name: verify
description: "Offline verification skill for Smart RED (Obsidian plugin converting Markdown notes into Xiaohongshu 3:4 cards and WeChat Official Account inline HTML). Use when checking builds, running unit/integration tests, proving real local rendering/export paths, running fault-injection negative tests, or capturing sanitized offline verification evidence."
---

# Smart RED Offline Verification

Project-local verification guide for **Smart RED** (`src/` -> Obsidian desktop plugin `main.js` + `styles.css`). This file is the single authoritative body; `.agents/skills/verify/SKILL.md` is a thin entrypoint pointing here.

## Safety Boundaries & Pre-Launch Isolation

- **Always disable Bun auto `.env` loading and auto-install BEFORE startup:** use the full command below (all child processes inside `verify-offline.ts` use the same flags plus a strict allowlist environment that strips inherited tokens/credentials and isolates `HOME`, `USERPROFILE`, `APPDATA`, `LOCALAPPDATA`, `XDG_*`, `TEMP`, `TMP`, `TMPDIR`, proxy vars, and git global config).
- **Offline only:** use existing local `node_modules` and local Edge/Chrome. Never install packages, download dependencies, or modify global config.
- **Evidence directory protection:** `--evidence-dir` accepts only a new or empty non-symlink directory **outside** the repo, all git worktrees, and OneDrive. Paths matching existing files, non-empty directories, OneDrive, or any symlink/junction along the chain are rejected before writing anything.
- **No external side effects:** never publish online, read real `.env`/secrets/accounts/vault notes, push/merge, open PRs, change CI, or create persistent scheduled tasks.
- **Real browser isolation:** Chromium/Edge runs with `--headless=new --disable-gpu --no-first-run --no-default-browser-check --disable-background-networking --disable-component-update --disable-sync --disable-extensions --force-device-scale-factor=1 --user-data-dir=<unique-sandbox-profile>`. Card/sidebar screenshot captures use `--host-resolver-rules=MAP * ~NOTFOUND`; the real `ExportPipeline` loopback harness binds strictly to `127.0.0.1:0` with `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1` and deterministically closes the server and spawned PID in `finally`.
- **Dry-run is not proof:** always observe real artifacts (generated bundle, compiled HTML, PNG headers & decoded pixel variance, unzipped PNG entries from real `ExportPipeline`, exit codes, cleanup verification).

## Full verification

From the repo root (pass a persistent empty directory outside the repo and OneDrive):

```sh
bun --no-env-file --no-install .claude/skills/verify/verify-offline.ts all --evidence-dir <persistent-empty-dir>
```

The runner rejects `--skip-browser` for a full run. Partial commands replace `all` with one stage. In order:

| Stage | Evidence |
| --- | --- |
| `doctor` | Local dependencies, manifest, runtime and browser |
| `build` | Audited isolated build, matching tracked CSS and checked bundle, unchanged repo outputs |
| `typecheck` | Project diagnostics and strict production diff against [the baseline](tsc-prod-baseline.json), using real Obsidian types |
| `test` | Bun tests including documentation contracts and comment probes. Require `SMART_RED_DOCS_PASS` and `SMART_RED_COMMENTS_PASS` with file counts and comment/line budgets. TypeScript excludes test files. |
| `drive` | Mock RedView, WeChat HTML, local browser screenshots and actual ExportPipeline PNG and ZIP roundtrip |
| `fault-test` | Injected HTML, PNG, CSS, build, compiler and renderer failures and recovery |

Cleanup runs in the finalizer. A real Obsidian session, vault watchers and WeChat paste remain manual checks.

Optional flags:
- `--evidence-dir <dir>`: new or empty non-symlink directory outside repo, worktrees, and OneDrive.
- `--skip-browser`: permitted only for partial `drive`; **rejected** in `all` and `fault-test`.
- `--keep-scratch`: keeps scratch dir for debugging (off by default).

## Evidence & Cleanup

Artifacts saved inside `<evidence-dir>`:
- `summary.json` — totals, exit status, per-check results, and `cleanup` verification result
- `build-meta.json` — real isolated build exit codes, bundle size, SHA-256 prefix, `repoUntouched`
- `tsc-report.json` — production diff (`added`, `resolved`, `execError`) and full-repo disclosure
- `wechat-compiled.html` — compiled inline HTML from fictional Markdown
- `xhs-card-1080x1440.html` / `.png` & `redview-sidebar-offline.html` / `.png` — offline Chromium renders
- `export-pipeline-card-2x.png` (`2160×2880`) & `export-pipeline-all.zip` — real `ExportPipeline` outputs

Cleanup unlinks tracked Windows directory junctions via `rmdirSync` (never traversing into target `node_modules`) before `rmSync(sandboxRoot, { recursive: true, force: true })`, asserts `!existsSync(sandboxRoot)`, records cleanup failure as exit `1`, and verifies `summary.json` survives teardown.
