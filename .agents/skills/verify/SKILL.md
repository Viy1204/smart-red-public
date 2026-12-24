---
name: verify
description: "Offline verification entrypoint for Smart RED (Obsidian plugin converting Markdown notes into Xiaohongshu 3:4 cards and WeChat Official Account inline HTML). Defers to .claude/skills/verify/SKILL.md."
---

# Smart RED Verify

The single authoritative offline verification guide lives at [`.claude/skills/verify/SKILL.md`](../../../.claude/skills/verify/SKILL.md). Read and follow that file before running verification commands.

Always disable Bun automatic `.env` loading and auto-install before startup (never run bare `bun` or `bun test`):

```sh
bun --no-env-file --no-install .claude/skills/verify/verify-offline.ts all --evidence-dir <persistent-empty-dir>
```
