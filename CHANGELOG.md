# Changelog

## 0.5.2 — 2026-12-21

### 修复与优化 / Fixed & Improved

- 移除 `tsconfig.json` 中指向测试 Mock 的 `paths` 映射并升级 `target`/`lib` 至 `ES2020`（配合 `src/__tests__/bun-preload.ts` 与 `bunfig.toml`），确保类型检查与 Obsidian 审核器使用真实 `obsidian` API 类型，消除所有 `no-unsafe-*` 与冗余类型断言警告。 / Removed the test-mock `paths` override from `tsconfig.json`, excluded `src/__tests__`, and upgraded `target`/`lib` to `ES2020` (with `src/__tests__/bun-preload.ts` in `bunfig.toml` and the `build` script), resolving all `no-unsafe-*` and unnecessary type-assertion warnings.
- 将非测试源码中的 `document.createElement` 与 `.createEl('div'/'span')` 全部迁移至 Obsidian 的 `createEl` / `createDiv` / `createSpan` 辅助方法，并清理全部 Promise、显式 `any`、`globalThis`、控制字符正则、不规则空格及定时器/类型判断警告。 / Migrated all `document.createElement` and `.createEl('div'/'span')` calls in non-test sources to Obsidian's `createEl` / `createDiv` / `createSpan` helpers and resolved all promise, explicit-`any`, `globalThis`, control-regex, irregular-whitespace, window-timer, and `instanceOf` warnings.
- 清理 `styles.css.base` 与模板样式中的 `!important`、`box-decoration-break`、`scrollbar-width`/`scrollbar-color`、`text-decoration-thickness`/`text-underline-offset` 与 `text-indent`，保持深浅主题与排版效果一致并消除全部 CSS 兼容性警告。 / Removed `!important` (replaced with higher-specificity `[hidden]` selectors), `box-decoration-break`, `scrollbar-width`/`scrollbar-color`, `text-decoration-thickness`/`text-underline-offset` (replaced with `border-bottom`), and `text-indent` (replaced with `p:not(:empty)::before`) across `styles.css.base` and template styles, clearing all CSS compatibility warnings.
- 用 `node:module` 替代 `builtin-modules` 开发依赖，升级 `happy-dom` 至 `21.0.4`，并通过 `overrides` 将 `moment` 升级至 `2.31.0`、`ws` 升级至 `8.23.4`，消除全部依赖安全告警。 / Replaced `builtin-modules` with `node:module`, upgraded `happy-dom` to `21.0.4`, and added overrides for `moment` (`^2.31.0`) and `ws` (`^8.23.4`), clearing all dependency vulnerability advisories.
- 将 `manifest.json` 的 `minAppVersion` 提升至 `1.7.2`（与 `workspace.revealLeaf()` 等实际使用的 Obsidian API 保持一致）。 / Raised `minAppVersion` in `manifest.json` to `1.7.2` to match the Obsidian APIs used by the plugin (such as `workspace.revealLeaf()`).

## 0.5.1 — 2026-12-21

### 修复 / Fixed

- 将封面标题拟合测宽时的内联样式赋值（`lineEl.style.whiteSpace = "nowrap"`）替换为 `.cover-title-line.is-measuring-nowrap` CSS 类切换，修复 0.5.0 在 Obsidian 社区插件自动审核中触发的 `obsidianmd/no-static-styles-assignment` 阻断项。 / Replaced the direct inline style assignment in `fitCoverTitle` (`lineEl.style.whiteSpace = "nowrap"`) with a CSS class toggle (`.cover-title-line.is-measuring-nowrap`), resolving the `obsidianmd/no-static-styles-assignment` automated review blocker in 0.5.0.

## 0.5.0 — 2026-12-21

### 新增 / Added

- 新增微信公众号双输出模式：内联富文本 HTML 编译器（`0 <style>`、`0 class=`、`0 var(--`、`0` 失效本地路径），支持代码块 `&nbsp;` 缩进保护、加粗末位中文标点外移、外链去重转文末「参考链接」（`mp.weixin.qq.com` 保留可点击链接）、`---` 分页符忽略或转细分割线。 / Added WeChat Official Account dual-output mode with an inline HTML compiler (`0 <style>`, `0 class=`, `0 var(--`, `0` unsafe local srcs), `&nbsp;` code indentation protection, trailing CJK punctuation shifted outside `<strong>`, deduplicated external links appended as endnote references (keeping `mp.weixin.qq.com` links clickable), and ignore/hairline divider modes.
- 新增公众号 414px 移动端预览壳、浅色模板暗色模拟开关（深色模板自动隐藏）、本地图片诚实占位与补传清单提示，以及「公众号发布自检」弹窗（`WeChatInspectorModal`）。 / Added a 414px mobile WeChat preview shell, dark-mode simulation toggle (auto-hidden on dark-paper templates), honest local-image placeholders with re-upload notices, and `WeChatInspectorModal` for pre-publish inspection.
- 新增单行工作室悬浮面板（Studio Popovers）与 3 套内置起手品牌预设（「AI 深度专栏」「森绿周刊」「深墨随笔」）；模式感知样式面板确保小红书与公众号各自零无效按钮；新增画布悬浮翻页箭头与底部 3:4 浮层缩略图托盘（含溢出跳转标签与 `> 18` 图上限提醒）。 / Added a single-row Studio Popovers UI with 3 built-in starter brand presets (`AI 深度专栏`, `森绿周刊`, `深墨随笔`), a unified mode-aware Style Studio popover with zero dead controls, floating canvas pagination arrows, and a floating 3:4 thumbnail tray with overflow jump chips and a `> 18`-page limit warning.
- 新增 3 套旗舰语义模板（「瑞士画廊」「海报色块」「深墨刊物」），模板总数升至 27 套；新增按分类筛选的可视化 `TemplateModal` 画廊。 / Added 3 flagship semantic templates (`Swiss Gallery`, `Chromatic Poster`, `Ink Editorial`), bringing the total to 27 templates, alongside a categorized visual `TemplateModal` gallery.
- 新增 9 套经 WCAG 对比度校验的精选语义配色与确定性令牌派生引擎 `deriveSemanticTokens()`（不使用 CSS `color-mix()`），保留 22 套经典配色兼容。 / Added 9 curated WCAG-verified semantic palettes powered by deterministic `deriveSemanticTokens()` (without CSS `color-mix()`), while keeping all 22 classic palettes intact.
- 新增 3 种封面构图（经典居中 / 满幅海报 / 上下分割）、封面标题 `==关键词==` 高亮、单页独立金句卡（`.is-quote-card`）、Obsidian Callout 渲染（`tip` / `warning` / `quote` / `note`），以及显式 Frontmatter 元数据支持（`series`/`kicker`、`subtitle`/`summary`/`description`、`cover`、`preset` 单篇临时隔离，不劫持 `tags`/`category`）。 / Added 3 cover layouts (`classic`, `poster`, `split`) with `==keyword==` title highlights, standalone pull-quote cards (`.is-quote-card`), Obsidian Callout rendering, and explicit frontmatter metadata (`series`/`kicker`, `subtitle`/`summary`/`description`, `cover`, and note-scoped `preset` isolation without hijacking `tags` or `category`).
- 新增 3 档中文阅读节奏（「长文精读」「观点海报」「极简留白」）及 `--line-height`、`--letter-spacing` 排版令牌，并在样式面板新增正向命名的「显示页眉」「显示页脚」开关。 / Added 3 calibrated CJK editorial reading rhythms (`长文精读`, `观点海报`, `极简留白`), `--line-height` and `--letter-spacing` CSS tokens, and positive `显示页眉` / `显示页脚` toggles.
- 新增 `scripts/preview-sidebar.ts` 真宿主侧栏视觉对比与自动截图脚本（`bun run preview:sidebar` / `bun run preview:sidebar:shot`），用于检验控件泄漏、溢出与重叠。 / Added `scripts/preview-sidebar.ts` real Obsidian-host sidebar visual comparison and screenshot harness (`bun run preview:sidebar` / `bun run preview:sidebar:shot`) to catch hidden-control leaks, overflows, and overlaps.

### 调整 / Changed

- 移除旧版 `fresh-editorial`（清爽编辑版）模板与旧版两档阅读预设；已保存该模板 ID 的配置在加载时自动平滑回退至默认模板 `swiss-gallery`（瑞士画廊）。 / Removed the legacy `fresh-editorial` template and old reading presets; saved settings referencing it automatically fall back to `swiss-gallery`.
- 重构并去重基础卡片 CSS（`.sr-card` 规则合并与模块拆分至 `base-styles.ts`、`blocks.ts`、`cover.ts`、`chrome.ts`），显著精简生成后的 `styles.css`。 / Deduplicated base `.sr-card` CSS and split template utilities into modular files (`base-styles.ts`, `blocks.ts`, `cover.ts`, `chrome.ts`), significantly slimming the generated `styles.css`.
- 优化正文细节：多行 `==高亮==` 改为柔和底部色带，旗舰模板图片改为无边框圆角，认证徽章随当前模板强调色统一。 / Polished card details with a refined bottom-wash multi-line highlight, borderless rounded images on flagship templates, and an accent-harmonized verified badge.
- 更新中文与英文说明文档，补充 0.5.0 深/浅色宿主界面与阅读节奏对比截图。 / Updated documentation and added 0.5.0 dark/light host and editorial-rhythm comparison screenshots.

### 修复 / Fixed

- 修复旗舰模板关闭「显示页脚」时仍预留底栏间距的问题，确保隐藏页脚后准确回收 `60px`（`42px` 页脚 + `18px` 间距）纵向高度给正文。 / Fixed the flagship vertical height budget so hiding the footer reclaims the full `60px` (`42px` reserve + `18px` gap) for body content.
- 修复封面标题在宽衬线与中英混排下的单字孤行及换行偏差（改用精确块级 `scrollWidth` 与未缩放 `offsetHeight` 校验），并收紧封面 `coverImage` URL 协议白名单。 / Fixed cover-title orphan wraps and wide-serif mid-line breaks using exact block `scrollWidth` and unscaled `offsetHeight` checks in `fitCoverTitle`, and hardened the `coverImage` URL scheme allowlist.
- 修复 Frontmatter 预设在切换笔记时可能串味的问题，确保 `preset:` 仅作渲染期覆盖而不修改全局设置。 / Fixed frontmatter `preset:` overrides so they stay render-only per note without mutating or leaking across notes.
- 修正公众号纯黑 `#000000` 在暗色模式下的对比问题，并对浅色模板保持透明底色以兼容微信夜间模式。 / Softened `#000000` text to `#2c2c2c` in WeChat output and kept light-template roots transparent for WeChat dark-mode compatibility.

## 0.3.1 — 2026-10-21

### 修复 / Fixed

- 移除卸载插件时主动关闭预览面板的逻辑，由 Obsidian 管理视图生命周期，保留用户设置的面板位置。修复 0.3.0 社区目录审核的阻断项。 / Removed preview-leaf detachment during plugin unload so Obsidian can preserve the user's panel layout; addresses the blocking community-directory finding in 0.3.0.

### 调整 / Changed

- 配色弹窗改为浅色／深色分类切换，色卡只显示色带、名称和选中标记；默认配色独立显示，移除重复说明。 / Simplified the palette picker with light/dark category controls, color swatches, names, selection marks, and a separate default option.
- 修复宿主固定按钮高度导致的文字和色块溢出，窄窗口自动切换为两列。 / Fixed palette content overflowing Obsidian's fixed-height buttons and added a two-column layout for narrow windows.

## 0.3.0 — 2026-10-21

### 新增 / Added

- 新增清爽编辑版、数据简报、手写信笺、档案夹，模板总数由 21 增至 25。 / Four new templates: Fresh Editorial, Data Brief, Letter, and Dossier; 25 templates in total.
- 新增配色面板，支持深浅分组、方案预览、模板默认色与明暗不匹配提示。切换模板时自动重置不匹配的方案。 / A palette picker with light/dark groups, color previews, defaults, and tone-mismatch handling when switching templates.
- 新增左右边距控制，封面标题随可用宽度重新换行。 / Adjustable side padding, including cover-title reflow.
- 新增「避免孤行」，默认开启，减少段落末行单独落到下一张卡片的情况。可关闭以优先填满页面。 / An optional paragraph widow guard, enabled by default; turn it off to favor page density.
- 清爽编辑版新增舒适（40 像素）和紧凑（36 像素）档位，独立保存正文、标题字体与阅读设置。 / Comfortable (40 px) and Compact (36 px) reading presets with separate body/heading fonts for Fresh Editorial.

### 调整 / Changed

- 模板名称、工具栏和设置页改为中文；新安装默认选择清爽编辑版并启用封面。 / Chinese template names and controls; new installations default to Fresh Editorial with a cover.
- 正式发布继续使用 `smart-red` 插件 ID 及原有预览命令、视图 ID，保留已有正式版设置。独立测试版的设置不会自动导入。 / Production keeps the existing plugin, command, and view IDs and preserves production settings; separate test-plugin settings are not imported.
- 更新中英文 README、市场更新说明和本变更记录。 / Updated English and Chinese documentation and release instructions.

### 修复 / Fixed

- 修复排版测试版开启避免孤行后，包含多次单换行的超高段落可能拒绝拆分并裁切尾部的问题。 / Fixed clipping when the design test build's widow guard refused to split an oversized paragraph containing soft line breaks.
- 清爽编辑版字号滑块下限与实际支持范围统一为 28 像素。 / Matched the Fresh Editorial font-size slider minimum to its supported 28 px limit.

### 已知问题 / Known issues

- [Issue 11](https://github.com/Viy1204/smart-red-public/issues/11)：0.1.7 的 Copy／PNG 失败反馈仍在定位，原因尚未确认，本版本不将其列为已修复。 / The reported environment-specific Copy/PNG failure remains under investigation; this release does not claim to fix it.
- 不同设备的中文字体可能改变换行和页数；过长的不可拆分内容仍受固定卡片高度限制。 / CJK font availability can change pagination; oversized indivisible blocks remain constrained by card height.

## 0.1.7 — 2026-10-20

- 支持 Obsidian `==高亮==`、独立高亮背景色与加粗颜色叠加，并完善跨页嵌套标记保留。 / Added Obsidian highlights, configurable highlight backgrounds, and improved inline formatting across page splits.
- [对应改动 / Pull request](https://github.com/Viy1204/smart-red-public/pull/10)

## 0.1.6 — 2026-10-20

- 更新复制与 PNG 导出的 light DOM 渲染、兜底和空白图检查。 / Updated Copy/PNG light-DOM rendering, fallback, and blank-image checks.
- [对应改动 / Pull request](https://github.com/Viy1204/smart-red-public/pull/9)

## 0.1.0—0.1.5

早期版本记录以 [GitHub Releases](https://github.com/Viy1204/smart-red-public/releases) 为准。 / See GitHub Releases for earlier version history.
