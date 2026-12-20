# Smart RED

![Obsidian](https://img.shields.io/badge/Obsidian-%3E%3D0.15.0-7C3AED?style=flat-square) ![version](https://img.shields.io/badge/version-0.5.0-blue?style=flat-square) ![release](https://img.shields.io/github/v/release/Viy1204/smart-red-public?style=flat-square) ![license](https://img.shields.io/badge/license-MIT-blue?style=flat-square)

**Smart RED** converts Obsidian Markdown notes into **Xiaohongshu (RED) 3:4 cards** (1080 × 1440 px) and **WeChat Official Account inline rich HTML** from a single side-by-side Studio workspace.

> [中文文档](./README.zh.md) · [Changelog](./CHANGELOG.md)

Smart RED is **desktop-only**. All parsing, pagination, rendering, WeChat HTML compilation, and image export run locally inside Obsidian—notes are never uploaded or published automatically.

![Smart RED 0.5.0 Studio sidebar in Obsidian dark theme](docs/images/studio-sidebar-dark.png)

*Six live Studio states captured inside Obsidian dark mode using Zhu Ziqing's classic public-domain essay* Moonlight over the Lotus Pond *(朱自清《荷塘月色》, 1927): XHS Brand Presets popover, unified Style Studio popover, expanded 3:4 thumbnail tray, WeChat dark-paper preview, WeChat-scoped Style Studio popover, and WeChat hairline-divider preview.*

![Smart RED before and after editorial reading rhythm comparison](docs/images/editorial-rhythm-compare.png)

*Before-and-after editorial reading rhythm comparison showcasing Zhu Ziqing's* Moonlight over the Lotus Pond *(朱自清《荷塘月色》, 1927, public domain): calibrated `观点海报` rhythm (38 px / 1.62 line height / 0.015 em letter spacing / 34 px paragraph gap / 92 px side padding) with `显示页脚` toggled off to reclaim bottom breathing room.*

## What's New in 0.5.0

- **Dual-output publishing**: Switch between **小红书** (3:4 image cards) and **公众号** (paste-ready WeChat Official Account inline rich HTML) from the top Studio bar.
- **Single-row Studio toolbar & popovers**: Replaced cluttered button rows with a compact mode switch, Brand Presets popover, unified Style Studio popover, and split export button—zero dead controls in either mode.
- **Three flagship templates (27 total)**: `Swiss Gallery` (`瑞士画廊`), `Chromatic Poster` (`海报色块`), and `Ink Editorial` (`深墨刊物`) lead 27 templates across 5 categories.
- **Semantic palette engine**: 9 curated WCAG-verified semantic palettes (5 light, 4 dark) plus 22 classic palettes and template defaults (`32` total entries), deriving concrete `#rrggbb` tokens for consistent Shadow DOM preview and raster export.
- **Cover layouts, highlights & pull-quote cards**: 3 cover layouts (`classic` / `poster` / `split`), `==keyword==` cover headline highlights, frontmatter cover artwork/series/subtitle support, and automatic standalone pull-quote cards when a page contains only a single blockquote (`≤ 180` stripped characters).
- **Obsidian Callouts**: Native rendering for `tip` / `hint` / `important`, `warning` / `caution` / `attention` / `danger` / `error` / `bug`, `quote` / `cite`, and default `note` callouts across both XHS cards and WeChat HTML.
- **Brand Presets & frontmatter override**: 3 built-in Brand Presets (`AI 深度专栏`, `森绿周刊`, `深墨随笔`), save/apply/delete custom combinations locally, and per-note render-only overrides via frontmatter `preset:`.
- **Calibrated CJK reading rhythms & chrome switches**: 3 reading rhythm presets (`长文精读` / `观点海报` / `极简留白`) plus side-by-side `显示页眉` and `显示页脚` switches directly in the Style Studio popover.
- **Collapsible 3:4 thumbnail tray**: Floating bottom pill expands a horizontal 3:4 filmstrip with per-page overflow dots, jump-to-overflow chip (`第 N 页溢出`), and an `> 18` card limit warning (`超出 18 图上限`).

## Install & Update

### Obsidian Community Plugins

1. Open **Settings → Community plugins → Browse**.
2. Search for **Smart RED**, install it, and enable it.
3. For future versions, click **Check for updates** in Community plugins.

Updates are distributed through GitHub Releases on [Viy1204/smart-red-public](https://github.com/Viy1204/smart-red-public).

### Manual Installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/Viy1204/smart-red-public/releases/latest).
2. Copy the three files directly into `<vault>/.obsidian/plugins/smart-red/`.
3. Reload Obsidian and enable **Smart RED**.

When updating manually, keep your existing `data.json` so your settings and saved Brand Presets are preserved.

### Upgrading from Earlier Releases

- The plugin ID remains `smart-red`; existing profiles, cover preferences, typography settings, palettes, and custom colors are retained.
- Legacy saved `fresh-editorial` template selections automatically fall back to `swiss-gallery` on load.
- If you previously installed a separate test build (`smart-red-design-test`), its `data.json` is stored separately and is not imported automatically; disable it after migrating to avoid duplicate preview panels.

## Quick Start & Dual-Output Workflow

Open any Markdown note, then click the Smart RED ribbon icon or run **Smart RED: 打开预览** from the command palette.

### Top Studio Bar

| Control | Mode | Behavior |
| --- | --- | --- |
| `小红书` / `公众号` | Both | Switch output mode. Mode-irrelevant controls are hidden automatically. |
| Brand Presets (`自定义组合` / preset name) | Both | Open the Brand Presets popover to apply, save, or delete reusable style recipes. |
| Template & Style (`<template> · <palette>`) | Both | Open the unified Style Studio popover (flagship templates, semantic palettes, and active-mode layout/typography controls). |
| `锁定` | Both | Freeze the current preview while editing other notes, or click again to resume live updates. |
| `复制` / `▾` (`PNG`, `ZIP`) | XHS | Copy the current card as PNG to the clipboard, or open the menu to export current `PNG` or full `ZIP`. |
| `复制富文本` | WeChat | Copy compiled inline HTML (plus plain-text fallback) ready to paste directly into the WeChat Official Account editor. |

![Smart RED 0.5.0 Studio sidebar in Obsidian light theme](docs/images/studio-sidebar-light.png)

*The same six Studio states in Obsidian light mode, previewing Zhu Ziqing's* Moonlight over the Lotus Pond *(朱自清《荷塘月色》, 1927).*

### Xiaohongshu (3:4 Cards)

- **Canvas & export resolution**: Cards lay out on a fixed **1080 × 1440 px** (3:4) canvas. Default export scale is `2×` (**2160 × 2880 px**); `1×` and `3×` are selectable in **Settings → Smart RED**.
- **Manual & automatic pagination**: A standalone `---` line forces a page break and is not drawn as a rule. Extra blank lines become vertical spacers dropped at page edges. Long paragraphs and code blocks can split across cards.
- **Widow guard (`避免孤行`)**: Enabled by default so a split paragraph does not strand its final line on the next card. Disable in Settings if you prefer denser bottom fill.
- **Soft line breaks (`保留单行换行`)**: Enabled by default to match Obsidian when "Strict line breaks" is off.
- **Cover & pull-quote pages**: Enable `显示封面` to prepend a cover page exported as `<title>-00.png` (`封面下不重复标题` removes the duplicate first H1 from pagination). A content page containing only a single blockquote (`≤ 180` characters after stripping inline Markdown) automatically styles as a standalone pull-quote card.
- **Navigation & filmstrip guards**: Floating `‹` / `›` canvas arrows step through cards. The bottom pill (`第 X / Y 页 · 展开缩略图`) toggles a 3:4 thumbnail tray with active highlight, overflow dot/jump chip when a single indivisible block exceeds card height, and a `超出 18 图上限` warning when total pages exceed Xiaohongshu's 18-image cap.

### WeChat Official Account (Rich HTML)

The inline compiler (`src/wechat-compiler.ts`) produces clean, paste-safe HTML directly from your note:

- **Zero unsafe markup**: Clipboard HTML guarantees `0 <style>`, `0 class=`, `0 var(--`, `0 <mark>`, and `0 #fn` anchor links. Inline highlights (`==text==`) compile to `<span style="background-color:...">`.
- **Code-block indentation protection**: Tabs expand to 4 spaces; leading spaces and consecutive multi-space runs convert to `&nbsp;` so indentation survives WeChat editor pasting.
- **CJK punctuation & bolding polish**: Trailing full-width CJK punctuation (`，。！？；：、`) inside `**bold**` shifts outside `</strong>` for cleaner emphasis boundaries.
- **Automatic external reference list**: Links on `mp.weixin.qq.com` (and its subdomains) stay clickable `<a>` links. All other `http(s)` links are converted to inline superscript `[n]` markers and collected into a deduplicated bottom `参考链接` list (toggleable via `文末自动附「参考链接」`).
- **Honest local-image handling**: Vault-local images render normally inside the preview pane with a reminder banner, while clipboard HTML emits dashed placeholders (`[本地图片待补传：<fileName>]`)—zero `app://` or `file://` URL leaks. Remote `https://` / `http://` images pass through as `<img>` tags.
- **414 px preview & dark-mode simulation**: Renders inside a mobile-width (`min(414px, 100%)`) frame. Toggle `暗色模拟` to preview WeChat dark mode on light templates; the toggle auto-hides on already-dark templates.
- **Divider control**: `分页符 · 忽略` drops `---` rules; `分页符 · 细线` renders them as subtle `1px` hairline rules.
- **Pre-flight Inspector (`发布自检`)**: Opens a modal summarizing HTML hygiene checks, divider count, deduplicated external references, protected code spaces, and local images awaiting upload—with one-click copy inside.

### Supported Markdown

Smart RED supports H1–H6 headings, **bold**, `==highlights==`, *italic*, ~~strikethrough~~, inline code, links and `[[wikilink]]` labels, unordered/ordered/task lists, blockquotes, Obsidian Callouts (`> [!tip]`, `> [!warning]`, `> [!quote]`, `> [!note]`, etc.), fenced code blocks, tables, images (including `![[photo.png|alt]]`), and `---` manual breaks. Non-image `![[embeds]]`, `mermaid` fences, and `$$math$$` blocks are stripped before rendering.

## Frontmatter Reference

Add optional YAML frontmatter keys at the top of a note to configure covers, WeChat headers, and per-note presets:

| Key | Alias(es) | Applies to | Notes |
| --- | --- | --- | --- |
| `series` | `kicker` | Cover & WeChat header | Eyebrow / column label above the title. |
| `subtitle` | `summary`, `description` | Cover & WeChat header | Subtitle / deck line below the title. |
| `cover` | — | XHS cover | Remote URL, vault path, or `[[image.png]]` / `![[image.png]]`. |
| `preset` | — | Both (render-only) | Case-insensitive match against built-in or saved Brand Preset names. Overrides rendering for that note only—never overwrites your global settings. |

> `tags` and `category` are intentionally **not** hijacked as cover eyebrow text, preventing personal filing metadata from leaking onto published cards.

## Templates, Semantic Palettes & Reading Rhythms

### Templates (27 across 5 categories)

Templates marked `semantic` (`swiss-gallery`, `chromatic-poster`, `ink-editorial`, `data-brief`, `letter`, `dossier`) carry complete own-palette definitions and recolor cleanly through the semantic palette engine. The remaining 21 `legacy-custom` templates also expose individual color pickers and CSS font-stack overrides in **Settings → Smart RED**.

| Category | Count | Templates (`displayName` / `id` / default cover) |
| --- | :---: | --- |
| **Featured** (`featured`) | 6 | 瑞士画廊 (`swiss-gallery`, `classic`) · 海报色块 (`chromatic-poster`, `poster`) · 深墨刊物 (`ink-editorial`, `classic`) · 数据简报 (`data-brief`, `classic`) · 手写信笺 (`letter`, `classic`) · 档案夹 (`dossier`, `split`) |
| **Editorial** (`editorial`) | 5 | 编辑纸 (`editorial`, `classic`) · 暖调小志 (`warm-zine`, `classic`) · 暖阳文艺 (`warm-sun`, `classic`) · 象牙随笔 (`ivory-essay`, `classic`) · 石板手记 (`slate-journal`, `classic`) |
| **Brief** (`brief`) | 5 | 黑白报告 (`monochrome`, `classic`) · 新网格 (`neo-grid`, `poster`) · 备忘录 (`memo`, `classic`) · 红册 (`red-ledger`, `classic`) · 墨色报告 (`ink-report`, `classic`) |
| **Magazine** (`magazine`) | 2 | 深夜杂志 (`noir-magazine`, `poster`) · 珍珠杂志 (`pearl-magazine`, `classic`) |
| **Brand** (`brand`) | 9 | Claude · 暖奶油 (`claude`, `classic`) · MiniMax · 极简 (`minimax`, `poster`) · xAI · 暮色 (`xai`, `poster`) · Lovable · 暖纸 (`lovable`, `classic`) · Notion · 三色 (`notion`, `classic`) · Figma · 霓虹 (`figma`, `poster`) · Apple · 留白 (`apple`, `classic`) · The Verge · 酸绿 (`the-verge`, `poster`) · Wired · 黑白 (`wired`, `split`) |

### Curated Semantic Palettes (9 + 22 classic)

The Style Studio popover surfaces `默认配色` (`template`) plus the 9 curated WCAG-verified semantic palettes sorted to match the active template's tone (`light` or `dark`). All 22 classic palettes remain available in **全部 ▸** (`PaletteModal`) and Settings (`32` total entries including `template`).

| Tone | Label | ID | Paper | Accent |
| --- | --- | --- | --- | --- |
| Light | 瑞士朱红 | `swiss-vermilion` | `#fafbfd` | `#c83e2b` |
| Light | 画廊钴蓝 | `gallery-cobalt` | `#f4f6fa` | `#1e4dd8` |
| Light | 冷雾青石 | `stone-mist` | `#f2f4f3` | `#285e6b` |
| Light | 苔原灰绿 | `lichen-paper` | `#f3f5f0` | `#386641` |
| Light | 晴日杏粉 | `apricot-sun` | `#fcf8f4` | `#b84a39` |
| Dark | 深焙黑咖 | `espresso-ink` | `#171311` | `#e08e5a` |
| Dark | 松林墨绿 | `pine-shadow` | `#101c18` | `#63b995` |
| Dark | 普鲁士深蓝 | `prussian-deep` | `#0e1726` | `#6ea8fe` |
| Dark | 炭墨琥珀 | `charcoal-amber` | `#18191c` | `#e3a03b` |

### CJK Reading Rhythms (XHS)

Sizes apply to the 1080 × 1440 px canvas. Fine-tune `正文字号` (24–42 px), `左右留白` (40–140 px, 2 px step), `页眉` size (`H-` / `H+`, 14–32 px in toolbar / 14–36 px in Settings), and `显示页眉` / `显示页脚` directly in the Style Studio popover.

| Preset | ID | Font size | Line height | Letter spacing | Paragraph gap | Side padding |
| --- | --- | :---: | :---: | :---: | :---: | :---: |
| 长文精读 | `longform` | 35 px | 1.65 | 0.01 em | 26 px | 84 px |
| 观点海报 | `editorial` | 38 px | 1.62 | 0.015 em | 34 px | 92 px |
| 极简留白 | `airy` | 36 px | 1.8 | 0.025 em | 40 px | 112 px |

### Built-in Brand Presets

| Name | ID | Template | Palette | Cover layout | Font size | Side padding |
| --- | --- | --- | --- | --- | :---: | :---: |
| AI 深度专栏 | `ai-deep-column` | `swiss-gallery` | `swiss-vermilion` | `classic` | 30 px | 76 px |
| 森绿周刊 | `forest-weekly` | `chromatic-poster` | `template` | `poster` | 30 px | 76 px |
| 深墨随笔 | `ink-essays` | `ink-editorial` | `charcoal-amber` | `split` | 29 px | 80 px |

## AI Companion Skill (`smart-red-typeset`)

Plain prose notes leave many of Smart RED 0.5.0's visual features unused—such as cover `==keyword==` highlights, Obsidian Callouts, compact comparison tables, fenced workflow blocks, standalone pull-quote cards, and clean WeChat reference links. The official companion skill lets AI coding/writing agents (Claude Code, Codex, Antigravity, Cursor, OpenClaw) structure any Markdown draft for both Xiaohongshu cards and WeChat rich HTML **without rewriting your arguments or voice**.

Install via `npx skills`:

```bash
npx skills add Viy1204/smart-red-public
```

Or copy [`skills/smart-red-typeset/`](./skills/smart-red-typeset/SKILL.md) (including its [`references/syntax-playbook.md`](./skills/smart-red-typeset/references/syntax-playbook.md) and [`references/example-article.md`](./skills/smart-red-typeset/references/example-article.md)) directly into your agent's skills directory.

## Development & Visual Verification

```bash
git clone https://github.com/Viy1204/smart-red-public
cd smart-red-public
bun install --frozen-lockfile
bun test
bun run build
```

| Command | Purpose |
| --- | --- |
| `bun run dev` | Run esbuild in watch mode. |
| `bun test` | Run the Bun + `happy-dom` unit test suite. |
| `bun run build` | Compile template CSS (`scripts/build-template-css.mjs`) and production `main.js` + `styles.css`. |
| `bun run preview:sidebar` | Launch the real Obsidian-host sidebar harness (`scripts/preview-sidebar.ts`). |
| `bun run preview:sidebar:shot` | Capture dark/light sidebar verification screenshots via Playwright. |

Edit `styles.css.base` and template sources under `src/templates/` rather than the generated `styles.css`. Preview cards isolate styles inside Shadow DOM; image export renders into an off-screen light DOM container.

When cutting a release, bump `manifest.json`, `package.json`, and `versions.json`, update docs and [CHANGELOG.md](./CHANGELOG.md), verify `bun test` and `bun run build`, tag the commit with the bare version number (e.g., `0.5.0`, without a `v` prefix), and publish a GitHub Release attaching `main.js`, `manifest.json`, and `styles.css`.

## Privacy & License

Smart RED operates entirely on your local machine with no network telemetry, no analytics, and no automatic uploading or publishing.

- Plugin code: [MIT](./LICENSE).
- Bundled font subsets (`Inter`, `Hanken Grotesk`, `Playfair Display`, `Source Serif 4`): [LICENSE-FONTS](./LICENSE-FONTS). CJK text uses your installed system fonts.
