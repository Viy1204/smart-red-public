# Smart RED 0.5.0 Syntax & Rendering Playbook

Quick reference mapping desired visual effects to exact Markdown syntax, Smart RED 0.5.0 behavior across **Xiaohongshu (3:4 cards)** and **WeChat (inline HTML)**, and common anti-patterns.

## Feature Lookup Table

| Visual Effect | Markdown Syntax | XHS Card (1080 × 1440) | WeChat HTML (414 px) | Do / Don't |
| --- | --- | --- | --- | --- |
| Cover eyebrow / column pill | `series: 专栏名` (alias: `kicker`) | Uppercase eyebrow above cover title (`.cover-series`). | Uppercase eyebrow in header block. | **Do** keep short (≤ 14 chars). **Don't** expect `tags` or `category` to appear here. |
| Cover subtitle / deck | `subtitle: 一句话副标题` (aliases: `summary`, `description`) | Muted deck line below cover title (`.cover-subtitle`). | Muted deck line below header `<h1>`. | **Do** write 1 crisp sentence explaining reader payoff. |
| Cover hero artwork | `cover: assets/hero.png` or `cover: "[[hero.png]]"` | Displayed in the upper hero band of the **`split`** cover layout. | Not injected automatically. | **Do** use with `split` layout (`深墨随笔` uses `split` by default). Remote `https://`, vault paths, `[[img]]`, and `![[img]]` are supported. |
| Per-note preset override | `preset: AI 深度专栏` | Applies matching built-in or saved Brand Preset for this note only. | Same preset palette & tokens apply. | **Do** match preset name (case-insensitive). **Don't** worry—global settings are never overwritten. |
| Cover H1 keyword highlight | `# 标题中的==核心词==` | Renders `<mark class="cover-highlight">` pill; markers ignored when wrapping lines. | Renders inline `<span style="background-color:...">` in header `<h1>`. | **Do** highlight **1 short phrase (2–8 chars)**. **Don't** use multiple highlights or wrap entire lines. |
| Inline key-phrase highlight | `这是一个==关键短语==示例` | Bottom-weighted fluorescent wash (`linear-gradient`, `box-decoration-break: clone`). | Inline `<span style="background-color:...;padding:1px 4px;border-radius:3px;">` (never `<mark>`). | **Do** use **2–6 chars**, 1–2 per card. **Don't** highlight a whole 3-line paragraph. |
| Bold emphasis | `**核心结论。**` | `<strong>` with bold template color (`--strong-color`). | `<strong style="font-weight:700;">`; trailing CJK punctuation (`，。！？；：、`) moves outside `</strong>`. | **Do** bold ~1 thesis sentence every 5–8 lines. **Don't** bold every other line. |
| Obsidian Callout | `> [!tip] 核心判断`<br>`> 一句话解释。` | Styled `.sr-callout` box with custom title & semantic accent (`tip`, `warning`, `quote`, `note`). | Left-bordered `<section>` with semantic color (`tip` green, `warning` amber, `quote` violet, `note` accent). | **Do** keep body to 1 short paragraph. **Note:** in WeChat 0.5.0, custom titles fall back to the default kind label (`提示` / `注意` / `引用` / `备忘`). |
| Standalone Pull-Quote Card | `---`<br><br>`> 不超过 180 字的金句`<br><br>`---` | Single-blockquote page (`<= 180` stripped chars) triggers `.is-quote-card` centered large quote. | Styled left-border quote `<section>` (surrounding `---` ignored or rendered as hairline). | **Do** keep `<= 180` stripped chars and isolate with `---` above & below. **Don't** put a heading or note on the same page, or `.is-quote-card` will not trigger. |
| Compact comparison table | Standard 2–3 column GFM table | Styled bordered table (`font-size: 25px`, `1080px` width). | `overflow-x:auto` wrapped inline table (`width:100%`). | **Do** use 2–3 columns with short labels and non-empty cells. **Don't** build 5-column data sheets. |
| Code / YAML workflow block | ```` ```yaml ```` ... ```` ``` ```` | Numbered `.code-block` with language caption bar. | `<pre><code>` with tabs expanded to 4 spaces & leading/2+ spaces converted to `&nbsp;`. | **Do** use for rules, prompts, configs, or structured workflows. |
| Soft vertical pause | Two blank lines between paragraphs | Inserts `.md-spacer` (`1 × --para-gap`); dropped at page edges. | Inserts empty `<section>` (`12px` per extra blank line). | **Do** use double blank lines for visual breathing room. **Don't** overuse `---` just to add space. |
| Manual card break | `---` on its own line | Forces a new XHS card; **not** drawn as a visible line. | Ignored by default (`dividerMode: 'ignore'`) or `1px` hairline (`dividerMode: 'hairline'`). | **Do** reserve for section shifts and pull-quote cards. **Don't** exceed **18 total cards** (`超出 18 图上限`). |
| External link | `[label](https://example.com)` | Styled underlined link. | `mp.weixin.qq.com` stays clickable `<a>`; other `http(s)` URLs deduplicate to `[n]` superscripts + bottom `参考链接`. | **Do** wrap URLs in clean `[label](https://...)` markdown. **Don't** leave raw query-heavy URLs inline. |
| Obsidian wikilink | `[[Note\|Alias]]` | Non-clickable `.wikilink` span. | Non-clickable dashed-underline `<span>`. | **Do** use plain text or an external URL if readers need to click through. |
| Local Vault image | `![[shot.png\|说明]]` or `![](shot.png)` | Renders inside card with aspect-preserving `max-height: 960px`. | Previews normally in sidebar; clipboard HTML emits `[本地图片待补传：shot.png]` placeholder. | **Do** upload flagged local images manually in WeChat MP editor. Remote `http(s)` images pass through directly. |

## Callout Type Mapping

| Raw Markdown Type | Mapped Kind | Default Title | WeChat Accent Color |
| --- | --- | --- | --- |
| `tip`, `hint`, `important` | `tip` | `提示` | `#2f9e44` |
| `warning`, `caution`, `attention`, `danger`, `error`, `bug` | `warning` | `注意` | `#e67700` |
| `quote`, `cite` | `quote` | `引用` | `#7950f2` |
| `note` (and any other type) | `note` | `备忘` | Active palette accent |

## Built-in Brand Presets & Reading Rhythms

### Built-in Brand Presets

| Preset Name (`preset:`) | Template | Palette | Cover Layout | Base Font / Chrome / Side Pad |
| --- | --- | --- | --- | :---: |
| `AI 深度专栏` | `swiss-gallery` | `swiss-vermilion` | `classic` | `30px` / `20px` / `76px` |
| `森绿周刊` | `chromatic-poster` | `template` (default) | `poster` | `30px` / `20px` / `76px` |
| `深墨随笔` | `ink-editorial` | `charcoal-amber` | `split` | `29px` / `20px` / `80px` |

### Calibrated CJK Reading Rhythms (1080 × 1440 px)

| Rhythm | Font Size | Line Height | Letter Spacing | Paragraph Gap | Side Padding | Best For |
| --- | :---: | :---: | :---: | :---: | :---: | --- |
| `长文精读` | `35px` | `1.65` | `0.01em` | `26px` | `84px` | Guides, tables, structured notes |
| `观点海报` | `38px` | `1.62` | `0.015em` | `34px` | `92px` | Default for opinion decks |
| `极简留白` | `36px` | `1.80` | `0.025em` | `40px` | `112px` | Essays, reflective writing |

## Stripped / Unsupported Syntax

Smart RED removes these blocks before rendering so broken source markup never leaks onto exported cards or WeChat HTML:

- Non-image Obsidian embeds (`![[Note]]`, `![[Note#Heading]]`) — image extensions (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.svg`, `.bmp`, `.avif`) are preserved.
- `mermaid` fenced code blocks — export diagrams as PNG/SVG images if you need them in cards.
- Display math blocks (`$$...$$`).

## Quick Anti-Pattern Checklist

- Highlighting a full sentence or paragraph with `==...==` (turns clean wash into a noisy neon block).
- Using `tags:` or `category:` expecting a cover eyebrow (use `series:` or `kicker:`).
- Adding extra prose on a pull-quote card (breaks `.is-quote-card` single-block detection).
- Exceeding 180 stripped characters inside a pull-quote card (disables `.is-quote-card` styling).
- Splitting every two paragraphs with `---` (pushes deck past Xiaohongshu's 18-card limit).
- Writing 4–5 column tables with long prose cells (causes cramped wrapping on 414 px WeChat screens).
- Leaving bare `https://...` URLs inside paragraphs instead of `[label](https://...)`.
- Copying WeChat HTML with local Vault images without checking `发布自检` for `[本地图片待补传：...]` notices.
