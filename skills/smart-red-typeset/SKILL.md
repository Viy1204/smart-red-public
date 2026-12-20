---
name: smart-red-typeset
description: Format Markdown drafts to unlock Smart RED 0.5+ visual rendering for both Xiaohongshu (3:4 cards) and WeChat Official Account rich HTML. Adds frontmatter metadata, cover ==keyword== highlight, Obsidian Callouts, structured tables/code blocks, standalone pull-quote cards, and WeChat-safe links without rewriting the author's viewpoints or voice. Use when preparing an Obsidian note or Markdown article for Smart RED export.
---

# Smart RED Typeset (`smart-red-typeset`)

Format Obsidian Markdown drafts so **Smart RED 0.5+** renders them cleanly across **both** outputs:
- **Xiaohongshu (小红书)**: 1080 × 1440 px (3:4) editorial card deck (`<= 18` cards)
- **WeChat Official Account (公众号)**: paste-ready, zero-`<style>` inline rich HTML

> **Strict Rule — Zero Ghostwriting:** Do **not** rewrite the author's arguments, tone, facts, examples, or personal voice. Only upgrade Markdown structure, visual hierarchy, emphasis markers, frontmatter metadata, and dual-output safety.

For exact syntax mappings, limits, and anti-patterns, consult [references/syntax-playbook.md](./references/syntax-playbook.md). For a complete paste-ready sample, see [references/example-article.md](./references/example-article.md).

## 5-Step Workflow

### 1. Read & Diagnose
Scan the draft once and identify:
- **Article genre**: Opinion / Deep-dive, Listicle / Guide, or Personal Narrative / Essay.
- **Cover hook**: The single `# H1` title and one crisp 2–8 character phrase worth highlighting.
- **Thesis spine**: Core judgment sentences (roughly 1 per 5–8 lines) that summarize the piece when read alone.
- **Callout candidates**: 1–2 distilled insights, rules of thumb, or pitfalls suited for `> [!tip]` or `> [!warning]`.
- **Structured blocks**: 1–2 multi-item comparisons or step-by-step workflows suited for a compact Markdown table or fenced YAML/code block.
- **Pull-quote candidates**: 0–2 memorable standalone quotes (`<= 180` characters after stripping Markdown markers).
- **Dual-output risks**: Bare URLs, local images, `[[wikilinks]]`, `mermaid` fences, `$$math$$` blocks, nested lists, or overlong paragraphs.

### 2. Frontmatter & Cover Craft
Add clean YAML frontmatter at the top of the note using only Smart RED's recognized keys:
- `series` (alias: `kicker`): eyebrow label shown on the XHS cover and WeChat header.
- `subtitle` (aliases: `summary`, `description`): 1-sentence deck line beneath the title.
- `cover` *(optional)*: hero image URL, vault path, or `[[image.png]]` for the `split` cover layout.
- `preset` *(optional)*: render-only preset override matching a built-in or saved Brand Preset name (`AI 深度专栏`, `森绿周刊`, or `深墨随笔`). Never overwrites global settings.

> Do **not** rely on `tags` or `category`—Smart RED intentionally does not hijack personal filing tags onto published covers.

Ensure there is exactly **one** `# H1` title, and wrap **1 short keyword (2–8 chars)** in `==...==` (rendered as `<mark class="cover-highlight">` on XHS covers and an inline highlight span in WeChat headers):

```yaml
---
series: AI 工程笔记 · 04
subtitle: 把纯文字草稿变成双端都耐看的排版成品
preset: AI 深度专栏
---

# 好工具不替你思考，只替你守住==表达秩序==
```

### 3. Visual Rhythm & Structural Upgrade
Apply formatting upgrades strictly **without** altering the author's meaning or voice:

- **Inline Highlights (`==phrase==`)**:
  - Keep highlights crisp: **2–6 characters** per phrase, max **1–2 per card**.
  - **Never** highlight an entire 2–3 line paragraph. (XHS renders a bottom-weighted fluorescent wash; WeChat compiles `==...==` to `<span style="background-color:...">`, never `<mark>`.)
- **Bold Thesis Spine (`**sentence**`)**:
  - Bold roughly **1 core sentence per 5–8 lines** so skimming only bold text yields a coherent summary.
  - Trailing CJK punctuation (`，。！？；：、`) inside `**...**` is automatically moved outside `</strong>` in WeChat mode, so natural Chinese bolding is safe.
- **Obsidian Callouts**:
  - Promote 1–2 distilled judgments or cautions into Callouts:
    - `> [!tip] 核心判断` (also matches `hint`, `important`)
    - `> [!warning] 避坑提醒` (also matches `caution`, `attention`, `danger`, `error`, `bug`)
    - `> [!quote] 引言` (also matches `cite`)
    - `> [!note] 备忘` (default fallback for other callout types)
  - Keep each Callout body to **1 short paragraph** (in WeChat 0.5.0, custom Callout titles fall back to the default kind label—`提示` / `注意` / `引用` / `备忘`—and single newlines inside a Callout body are not expanded to `<br />`).
- **Standalone Pull-Quote Cards (`.is-quote-card`)**:
  - Promote 0–2 killer lines (`<= 180` stripped characters) into their own page by placing `---` on both sides of a single `>` blockquote:

    ```markdown
    ---

    > 真正拉开差距的，不是谁写了更多字，而是谁让读者第一眼就看懂了结构。

    ---
    ```
- **Compact Comparison Tables**:
  - Turn dense 3+ item comparisons into a **2–3 column** Markdown table with short cell text so columns never overflow the 1080 px card or 414 px mobile WeChat frame.
  - Avoid empty cells and wide 4+ column matrices.
- **Fenced Code / YAML Blocks**:
  - Format multi-step rules, checklists, or config recipes as fenced `yaml`, `text`, or language-tagged code blocks.
  - Smart RED preserves indentation in WeChat HTML by expanding tabs to 4 spaces and protecting leading/consecutive spaces with `&nbsp;`.

### 4. Dual-Output & Pagination Safety Check
Before delivering, run this checklist against the formatted draft:

- **Paragraph length**: Keep paragraphs to **1–3 sentences** for comfortable mobile scanning.
- **Spacing vs. manual breaks**:
  - Do **not** scatter `---` randomly between normal paragraphs—it forces a new XHS card every time.
  - Use a **double blank line** (2 empty lines) for vertical breathing room (`1 × --para-gap` spacer, automatically dropped at page edges) without forcing a page break.
  - Reserve `---` strictly for major section pivots or isolating standalone Pull-Quote Cards.
- **Card budget (`<= 18`)**: Estimate total Xiaohongshu pages (including the cover card). Smart RED flags decks with `> 18` cards (`超出 18 图上限`). Merge minor breaks or tighten verbose tables if over budget.
- **External links & WeChat safety**:
  - Convert bare URLs into clean `[label](https://...)` links—Smart RED deduplicates external links into `[1]` superscripts plus a bottom `参考链接` section in WeChat mode.
  - `mp.weixin.qq.com` links stay directly clickable `<a>` links.
  - Note that `[[wikilinks]]` render as non-clickable dashed text in WeChat and XHS.
- **Local images & unsupported blocks**:
  - Flag any local Vault images (`![[photo.png]]` or relative paths)—they preview normally in the sidebar, but WeChat clipboard copy emits `[本地图片待补传：<fileName>]` placeholders for manual upload.
  - Warn the author if the draft contains `mermaid` fences, `$$math$$` blocks, or non-image `![[embeds]]`, because Smart RED strips them before rendering.

### 5. Deliver & Recommend Smart RED Recipe
Return the formatted Markdown draft, then include a brief **Recommended Studio Setup**:

1. **Brand Preset** (built-in):
   - `AI 深度专栏` — `swiss-gallery` + `swiss-vermilion` + `classic` cover (tech, methodology, structured analysis)
   - `森绿周刊` — `chromatic-poster` + template default palette + `poster` cover (weekly digests, frameworks, punchy takes)
   - `深墨随笔` — `ink-editorial` + `charcoal-amber` + `split` cover (essays, night-reading narratives, visual cover hero)
2. **Reading Rhythm** (calibrated CJK presets):
   - `长文精读` (`35px` / `1.65` / `0.01em` / `26px` gap / `84px` pad) — dense guides, tables, checklists
   - `观点海报` (`38px` / `1.62` / `0.015em` / `34px` gap / `92px` pad) — recommended default for opinion decks
   - `极简留白` (`36px` / `1.80` / `0.025em` / `40px` gap / `112px` pad) — reflective essays, airy magazine pacing
3. **Footer & WeChat toggles**:
   - Recommend toggling **`显示页脚` off** for cleaner visual cards (reclaims bottom vertical space on flagship templates).
   - For WeChat export, mention whether `分页符 · 忽略` (recommended when `---` is used only for XHS card breaks) or `分页符 · 细线` fits the piece better, and remind the author to check `发布自检` before pasting.
