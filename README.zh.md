# Smart RED

![Obsidian](https://img.shields.io/badge/Obsidian-%3E%3D0.15.0-7C3AED?style=flat-square) ![version](https://img.shields.io/badge/version-0.5.0-blue?style=flat-square) ![release](https://img.shields.io/github/v/release/Viy1204/smart-red-public?style=flat-square) ![license](https://img.shields.io/badge/license-MIT-blue?style=flat-square)

将 Obsidian Markdown 笔记直接转换为 **1080 × 1440 像素（3:4）小红书图文卡片**与**微信公众号内联富文本 HTML**。一稿双端、实时预览、零外置依赖。

> [English](./README.md) · [更新日志](./CHANGELOG.md)

Smart RED 面向桌面版 Obsidian（`isDesktopOnly`），不负责自动上传或发布内容。

![Smart RED 0.5.0 深色宿主六联实测界面](docs/images/studio-sidebar-dark.png)

*0.5.0 工作室单行顶栏与双模式悬浮面板（深色 Obsidian 宿主实测，演示篇目为公版经典散文朱自清《荷塘月色》，1927）：上排小红书模式依次为「品牌预设」「模板与样式工作台」「底部 3:4 缩略图托盘」，下排公众号模式为 414px 移动端预览、零无效按钮的样式面板与「暗色模拟」开关。*

## 定位与核心亮点（0.5.0）

- **一鱼两吃**：同一篇 Markdown 笔记可在 **小红书**（3:4 分页图片卡片，默认 2 倍导出 `2160 × 2880` PNG / ZIP）与 **公众号**（零 `<style>` 内联富文本 HTML）之间一键切换。
- **单行工作室悬浮面板**：顶栏收拢为单行，包含模式切换、品牌预设、模板与样式工作台、锁定与主操作按钮；「小红书」与「公众号」各自只展示当前模式生效的控件，零无效按钮。
- **27 套模板与 3 套旗舰**：提供「瑞士画廊」「海报色块」「深墨刊物」3 套旗舰语义模板（支持正文字阶自动缩放），搭配可视化 `TemplateModal` 分类画廊（全部 / 精选推荐 / 编辑长文 / 简报数据 / 叙事杂志 / 品牌风格）。
- **9 套 WCAG 校验语义配色 + 22 套经典配色**：由 `deriveSemanticTokens()` 以确定性 `#rrggbb` 令牌派生纸面、分隔线、引用底色、代码块与高亮背景（不使用 CSS `color-mix()`），保证 Shadow DOM 预览与光栅化导出一致；正文字色与次级文字按 WCAG 对比度约束计算。
- **封面与内容表达升级**：支持 3 种封面构图（经典居中 / 满幅海报 / 上下分割）、标题 `==关键词==` 高亮、单页独立金句卡（`.is-quote-card`）、Obsidian Callout 渲染（`tip` / `warning` / `quote` / `note` 四大色系）。
- **3 套内置品牌预设 + Frontmatter 隔离**：内置「AI 深度专栏」「森绿周刊」「深墨随笔」三套起手预设，支持自定义保存与删除；在笔记 Frontmatter 写入 `preset:` 可让单篇笔记临时套用指定预设，切回其他笔记自动恢复，不污染全局设置。
- **3 档中文阅读节奏与页眉/页脚开关**：提供「长文精读」「观点海报」「极简留白」三档经校准的 CJK 阅读节奏，并在样式弹窗内提供正向命名的「显示页眉」「显示页脚」开关；旗舰模板隐藏页脚时自动释放 `60px` 纵向高度给正文。
- **底部 3:4 浮层缩略图托盘与检查提醒**：小红书模式右下/底部常驻页码胶囊（`第 X / Y 页 · 展开缩略图`），展开后可浏览 3:4 微缩预览并点击跳页；内容溢出时弹出「第 N 页溢出」跳转提示，总页数超过小红书上限时提示「超出 18 图上限」。

![Smart RED 0.5.0 浅色宿主六联实测界面](docs/images/studio-sidebar-light.png)

*同一套工作室面板在浅色 Obsidian 宿主下的表现（同样以朱自清《荷塘月色》1927 公版散文为例）；面板自动跟随宿主语义变量，并同步适配窄/宽侧栏。*

## 安装与更新

### Obsidian 第三方插件市场

1. 打开 Obsidian「设置 → 第三方插件 → 浏览」，搜索 **Smart RED** 并安装启用。
2. 已安装用户可在第三方插件列表点击「检查更新」，直接获取来自本仓库 [GitHub Releases](https://github.com/Viy1204/smart-red-public/releases) 的最新正式版。

### 手动安装

1. 从[最新 Release](https://github.com/Viy1204/smart-red-public/releases/latest) 下载以下 3 个文件：`main.js`、`manifest.json`、`styles.css`。
2. 直接放入 `<笔记库>/.obsidian/plugins/smart-red/` 目录（不要多套一层子文件夹）。
3. 重载 Obsidian，在第三方插件列表中启用 **Smart RED**。

手动更新时请保留原有的 `data.json`（保存了你的品牌预设、作者信息与偏好设置），不要用空目录覆盖整个插件文件夹。

### 从 0.3.x 升级说明

- 插件 ID 保持 `smart-red`，已有 `data.json` 中的头像、昵称、自定义颜色与导出倍率继续保留。
- 0.5.0 移除了旧版 `fresh-editorial`（清爽编辑版）模板及旧版两档阅读预设。此前选用 `fresh-editorial` 的用户，升级后会自动平滑迁移至新默认模板 **瑞士画廊**（`swiss-gallery`），无需手动修改配置。
- 首次启用 0.5.0 时若尚未保存品牌预设，会自动载入 3 套内置起手预设（「AI 深度专栏」「森绿周刊」「深墨随笔」）。

## 小红书与公众号双模式工作流

在侧栏点击 Smart RED 图标，或执行命令 **Smart RED：打开预览** 打开工作室面板。

### 单行顶栏与快捷控件

| 区域 | 控件 | 说明 |
| --- | --- | --- |
| 左侧 | `小红书` / `公众号` | 切换输出模式，面板内自动隐藏不适用于当前模式的控件。 |
| 中间 | 品牌预设（默认显示 `自定义组合`） | 点击展开预设弹窗，一键切换或保存/删除品牌预设。 |
| 中间 | 模板与样式（`<模板名> · <配色名>`） | 点击打开「模板与样式工作台」悬浮面板，集中管理模板、配色、封面与排版参数。 |
| 右侧 | `锁定` / `已锁` | 固定当前预览内容，编辑笔记时不触发自动重绘。 |
| 右侧 | `复制` `▾`（小红书） | 主按钮复制当前页 PNG 到剪贴板；下拉菜单含 `PNG`（导出当前页）与 `ZIP`（导出全部页）。 |
| 右侧 | `复制富文本`（公众号） | 复制零 `<style>` 的内联 HTML 与纯文本回退，可直接粘贴至公众号编辑器。 |

### 小红书模式

- **左右悬浮翻页箭头**：画布两侧显示 `‹` / `›` 翻页箭头（单页或公众号模式自动隐藏）。
- **底部 3:4 缩略图托盘**：点击底部页码胶囊展开横向 3:4 缩略图带，支持快速预览与跳页；若某页高度溢出或总页数超过 18 页，胶囊旁会显示对应提醒标签。
- **封面布局与标题高亮**：在样式工作台开关「显示封面」并切换「经典居中」「满幅海报」「上下分割」。正文首个 H1 中的 `==关键词==` 语法会自动渲染为封面高亮色块。
- **独立金句卡**：用 `---` 单独切出仅包含一个引用块、且去标记后不超过 180 字的页面时，自动切换为居中大字金句卡（`.is-quote-card`）。
- **Obsidian Callout**：原生解析 `> [!tip]`、`> [!warning]`、`> [!quote]`、`> [!note]` 等常见提示框并套用对应语义色系；`hint`/`important` 归入提示（`tip`），`caution`/`attention`/`danger`/`error`/`bug` 归入注意（`warning`），`cite` 归入引用（`quote`），其余归入备忘（`note`）。
- **分页与防孤行**：单独一行 `---` 强制换页；连续空行增加垂直留白；设置页默认开启「避免孤行」，可按需关闭以提高单页密度。

### 公众号模式

切换至「公众号」后，预览区变为 **414px 移动端视口模拟**，并显示简洁子工具栏（`暗色模拟`、`分页符 · 忽略 / 细线`、`发布自检`）。编译规则由 `src/wechat-compiler.ts` 统一执行：

- **纯净内联 HTML**：输出严格保证 `0 <style>`、`0 class=`、`0 var(--`、`0` 失效本地协议路径（`app://` / `file://`），全部样式内联写入标签。
- **代码块缩进保护**：制表符转为 4 个空格，行首空格与连续 2 个及以上空格转为 `&nbsp;`，防止公众号后台吞掉代码缩进。
- **加粗末位中文标点外移**：`**核心结论。**` 在编译时会将末尾中文标点（`，。！？；：、`）移至 `</strong>` 外侧，避免部分微信客户端截断加粗渲染。
- **外链去重转文末参考链接**：开启「文末自动附『参考链接』」时，正文外链自动去重并转为 `[1]` 上标角标，文末汇总参考列表；`mp.weixin.qq.com` 域名保留可点击 `<a>`；Obsidian 双链 `[[...]]` 转为带虚线下划线的纯文本。
- **本地图片诚实占位与补传提示**：网络图片直接保留 `<img>`；本地图片在预览中照常显示并标注「本地图片 · 复制后需补传」，但在复制的 HTML 中会替换为 `[本地图片待补传：文件名]` 占位区块，同时在预览底部状态条、复制完成通知与发布自检中列出全部待补传文件名。
- **分页符处理**：支持「忽略分页符」（默认）或「转为细分割线」。
- **深色适配与暗色模拟**：正文与标题中的纯黑 `#000000` 自动软化为 `#2c2c2c`；浅色模板根背景保持 `transparent` 以兼容微信夜间模式。当前使用深色纸面模板时，子工具栏自动隐藏「暗色模拟」按钮，避免双重反色。
- **发布自检弹窗**：点击「发布自检」打开 `WeChatInspectorModal`，集中核查卫生项、代码块空格保护次数、分页符处理数、参考链接列表、本地图片清单及完整 HTML 源码。

## Frontmatter 写法参考

插件仅读取以下显式字段，**不会把 `tags` 或 `category` 劫持为封面眉题**。

| 字段名 | 别名 | 作用 | 示例 |
| --- | --- | --- | --- |
| `series` | `kicker` | 封面眉题标签（也会显示在公众号头部眉题） | `series: 工程手记 · 04` |
| `subtitle` | `summary` / `description` | 封面副标题（也会显示在公众号标题下方） | `subtitle: 把 Markdown 笔记稳定转成双端成品` |
| `cover` | — | 「上下分割」封面构图的头图路径；支持 URL、库内相对路径或 `![[cover.png]]` | `cover: assets/hero.png` |
| `preset` | — | 为当前笔记临时套用同名品牌预设（忽略大小写），仅本篇生效，不改动全局设置 | `preset: AI 深度专栏` |

示例：

```yaml
---
series: 经典重读 · 1927
subtitle: 在静谧的清华园荷塘里，重读朱自清笔下的月色与片刻自由
cover: "[[lotus-pond.png]]"
preset: 深墨随笔
---

# 《荷塘月色》：成年人深夜里的==片刻自由==
```

## 模板、配色与阅读节奏参数

### 27 套内置模板

点击工作台的「全部 27 套 ▸」可打开分类画廊浏览每套模板的色卡缩略图与默认封面构图。

| 分类 | 数量 | 模板名称（ID） |
| --- | --- | --- |
| 精选推荐（含 3 套旗舰） | 6 | 瑞士画廊（`swiss-gallery`，默认）· 海报色块（`chromatic-poster`）· 深墨刊物（`ink-editorial`）· 数据简报（`data-brief`）· 手写信笺（`letter`）· 档案夹（`dossier`） |
| 编辑长文 | 5 | 编辑纸（`editorial`）· 暖调小志（`warm-zine`）· 象牙随笔（`ivory-essay`）· 石板手记（`slate-journal`）· 暖阳文艺（`warm-sun`） |
| 简报数据 | 5 | 黑白报告（`monochrome`）· 新网格（`neo-grid`）· 红册（`red-ledger`）· 墨色报告（`ink-report`）· 备忘录（`memo`） |
| 叙事杂志 | 2 | 深夜杂志（`noir-magazine`）· 珍珠杂志（`pearl-magazine`） |
| 品牌风格 | 9 | `claude` · `minimax` · `xai` · `lovable` · `notion` · `figma` · `apple` · `the-verge` · `wired` |

### 语义配色与内置品牌预设

- **默认配色**（`template`）：保留模板原生色板。
- **9 套 WCAG 校验语义配色**（`curated`）：
  - 浅色 5 套：瑞士朱红（`swiss-vermilion`）、画廊钴蓝（`gallery-cobalt`）、冷雾青石（`stone-mist`）、苔原灰绿（`lichen-paper`）、晴日杏粉（`apricot-sun`）
  - 深色 4 套：深焙黑咖（`espresso-ink`）、松林墨绿（`pine-shadow`）、普鲁士深蓝（`prussian-deep`）、炭墨琥珀（`charcoal-amber`）
- **22 套经典配色**（`classic`）：保留 9 套浅色与 13 套深色经典配色（含 `fresh-cool`、`warm-paper`、`jade-brief`、`claude-cream`、`solarized-light/dark`、`tokyo-night`、`nord-night` 及 `ntr-*` 系列）。
- 精选模板默认锁定自身字体与语义配色；传统自定义配色模板可在「设置 → Smart RED」中继续微调正文字体栈与分项颜色。

内置 3 套起手品牌预设：

| 预设名 | 模板 | 配色 | 封面构图 | 正文字号 / 页眉字号 / 左右边距 |
| --- | --- | --- | --- | --- |
| AI 深度专栏 | 瑞士画廊 | 瑞士朱红 | 经典居中 | `30px` / `20px` / `76px` |
| 森绿周刊 | 海报色块 | 默认配色 | 满幅海报 | `30px` / `20px` / `76px` |
| 深墨随笔 | 深墨刊物 | 炭墨琥珀 | 上下分割 | `29px` / `20px` / `80px` |

### 3 档中文阅读节奏参数表

以 `1080 × 1440` 卡片画布为基准。在样式工作台中点击对应档位会同步写入正文字号、行高、字距、段距与左右边距；随后手动调整任一滑块即脱离预设高亮。

| 档位 | 适用场景 | 正文字号 | 行高 | 字距 | 段距 | 左右边距 |
| --- | --- | --- | --- | --- | --- | --- |
| 长文精读 | 26 字/行 · 干货表格 | `35px` | `1.65` | `0.01em` | `26px` | `84px` |
| 观点海报 | 23 字/行 · 推荐默认 | `38px` | `1.62` | `0.015em` | `34px` | `92px` |
| 极简留白 | 高行距 · 刊物呼吸感 | `36px` | `1.8` | `0.025em` | `40px` | `112px` |

![0.5.0 阅读节奏与无页脚高度回收对比](docs/images/editorial-rhythm-compare.png)

*以公版经典散文朱自清《荷塘月色》（1927）为例：左侧为旧版含页脚效果；右侧为 0.5.0 关闭「显示页脚」并切换至「观点海报」节奏（38px / 1.62 / 0.015em / 段距 34px / 左右边距 92px）后的实图对比：底部回收 60px 纵向空间，多行高亮改为柔和底部色带，图片去边框，认证徽章随强调色统一。*

其他排版范围：

- 小红书正文字号滑块：`24px – 42px`（默认 `31px`）
- 页眉 / 页脚字号：`14px – 32px`（默认 `22px`）
- 左右留白滑块：`40px – 140px`，步长 `2px`（设置为 `0` 时遵循模板默认，旗舰默认 `76px`）
- 顶部安全区：`0px – 240px`，步长 `10px`（避免小红书 AI 内容提示条遮挡正文）
- 公众号正文字号：`14px – 18px`（默认 `15px`）

## 配套 AI 排版 Skill（`smart-red-typeset`）

纯文字草稿往往很难充分发挥 Smart RED 0.5.0 的视觉能力（封面 `==关键词==` 高亮、Obsidian Callout、紧凑对比表格、代码块流程、独立金句卡与公众号文末参考链接）。仓库内置了官方配套 Skill，可让 Claude Code、Codex、Antigravity、Cursor、OpenClaw 等 AI Agent 在**不改写观点与个人语气**的前提下，自动把 Markdown 草稿整理成双端都耐看的排版成品。

通过 `npx skills` 一键安装：

```bash
npx skills add Viy1204/smart-red-public
```

也可以直接将 [`skills/smart-red-typeset/`](./skills/smart-red-typeset/SKILL.md)（含 [`references/syntax-playbook.md`](./skills/smart-red-typeset/references/syntax-playbook.md) 与 [`references/example-article.md`](./skills/smart-red-typeset/references/example-article.md)）复制到对应 Agent 的 skills 目录中使用。

## 本地开发与真宿主视觉回归

```bash
bun install --frozen-lockfile
bun test
bun run build
bun run preview:sidebar:shot
```

- `bun test`：运行单元测试（涵盖 Markdown 解析、Callout 与 Frontmatter、语义配色、封面布局、公众号编译器、排版节奏与视图交互）。
- `bun run build`：先运行 `scripts/build-template-css.mjs` 生成去重样式，再通过 esbuild 产出 `main.js` 与 `styles.css`。
- `bun run preview:sidebar`：启动真宿主侧栏视觉对比工作台（基于真实 `RedView` 与构建后的 `styles.css`）。
- `bun run preview:sidebar:shot`：通过 `scripts/preview-sidebar.ts --screenshot` 生成深/浅色 Obsidian 宿主侧栏六联截图，用于回归检查隐藏控件泄漏、工具栏溢出与按钮重叠。

## 许可

[MIT](./LICENSE) · 内置字体说明见 [LICENSE-FONTS](./LICENSE-FONTS)。
