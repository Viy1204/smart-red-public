# smart-red-public Collaboration Rules

This repository is a Bun-managed Obsidian plugin written in TypeScript (ESM, 2-space indentation). Install dependencies with `bun install --frozen-lockfile`.

## Local Commands

Run these package scripts from the repository root before committing changes (Lefthook runs Biome automatically on staged files during `pre-commit`; the same scripts can be invoked with Bun or npm):

- `npm run lint`: Run Biome static lint checks (exits non-zero on errors).
- `npm run format`: Format source files in place with Biome (2-space indentation; excludes generated `main.js`, `styles.css`, and `styles.css.base`).
- `npm run format:check`: Verify formatting without modifying files.
- `npm run build`: Rebuild template CSS and production plugin bundle (`main.js` and `styles.css`).
- `npm test`: Run the Bun test suite.

## Guardrails

- Do not add inline `biome-ignore` comments; configure rule exceptions in `biome.json` instead so the repository comment ratchet remains intact.
- Keep `lefthook.yml` free of `#` comments.
- Do not edit generated bundle outputs (`main.js`, `styles.css`) by hand; regenerate them with `npm run build`.
