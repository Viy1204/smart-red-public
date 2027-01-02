import { App, PluginSettingTab, Setting } from 'obsidian';
import type SmartRedPlugin from './main';
import { getTemplate, templates } from './templates/gallery';
import type { TemplateId } from './templates/utils';
import { cloneDefaultBrandPresets, type BrandPreset } from './presets';
import type { WeChatSettings } from './wechat-compiler';
import type {
  CoverLayoutSetting,
  TemplateThemeOverrides,
  TemplateUserInfo,
} from './templates/types';
import {
  DEFAULT_PALETTE,
  DEFAULT_PALETTE_ID,
  THEME_PRESETS,
  applyThemePreset,
  getPalette,
  templateTone,
} from './palettes';

export { THEME_PRESETS, type ThemePreset } from './palettes';
import {
  DEFAULT_CUSTOM_CSS_SETTINGS,
  loadVaultStylesheet,
  normalizeCustomCssSettings,
  sanitizeCustomCss,
  type CustomCssScope,
  type CustomCssSettings,
} from './custom-css';
import {
  getActiveTypography,
  usesOwnPalette,
} from './typography';

export type HeadingSplitLevel = 'h1' | 'h2';
export type OutputMode = 'xhs' | 'wechat';
export type { WeChatSettings } from './wechat-compiler';
export type { CustomCssScope, CustomCssSettings } from './custom-css';

export interface CoverSettings {
  enabled: boolean;
  showAuthor: boolean;
  hideFirstHeading: boolean;
  layout?: CoverLayoutSetting;
}

export interface SmartRedSettings {
  outputMode: OutputMode;
  brandPresets: BrandPreset[];
  activePresetId?: string;
  wechat: WeChatSettings;
  template: TemplateId;
  fontSize: number;
  chromeFontSize: number;
  headingLevel: HeadingSplitLevel;
  softLineBreaks: boolean;
  user: TemplateUserInfo;
  theme: TemplateThemeOverrides;
  paletteId: string;
  cover: CoverSettings;
  customCss: CustomCssSettings;
  topSafeArea: number;
  sidePadding: number;
  avoidWidows: boolean;
  exportPixelRatio: number;
}


export const DEFAULT_SETTINGS: SmartRedSettings = {
  outputMode: 'xhs',
  brandPresets: cloneDefaultBrandPresets(),
  activePresetId: undefined,
  wechat: { dividerMode: 'ignore', darkPreview: false, baseFontSize: 15, appendReferences: true },
  template: 'swiss-gallery',
  fontSize: 31,
  chromeFontSize: 22,
  headingLevel: 'h2',
  softLineBreaks: true,
  user: {
    avatar: '',
    nickname: '',
    handle: '',
    subtitle: '',
    footer: 'Smart RED',
    showHeader: true,
    showFooter: true,
    roundAvatar: true,
    verifiedBadge: false,
  },
  paletteId: DEFAULT_PALETTE_ID,
  cover: {
    enabled: true,
    showAuthor: true,
    hideFirstHeading: true,
    layout: 'auto',
  },
  customCss: { ...DEFAULT_CUSTOM_CSS_SETTINGS },
  topSafeArea: 0,
  sidePadding: 0,
  avoidWidows: true,
  theme: {
    fontFamily: '',
    textColor: '',
    backgroundColor: '',
    accentColor: '',
    boldColor: '',
    highlightColor: '',
    h1Color: '',
    h2Color: '',
    h3Color: '',
    spacing: 28,
  },
  exportPixelRatio: 2,
};

export class SmartRedSettingTab extends PluginSettingTab {
  plugin: SmartRedPlugin;

  constructor(app: App, plugin: SmartRedPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  private colorSetting(
    containerEl: HTMLElement,
    name: string,
    desc: string,
    get: () => string,
    set: (value: string) => void
  ): void {
    new Setting(containerEl)
      .setName(name)
      .setDesc(desc)
      .addColorPicker((picker) =>
        picker.setValue(get() || '#888888').onChange(async (value) => {
          set(value);
          this.plugin.settings.paletteId = 'custom';
          await this.plugin.saveSettings();
          this.plugin.refreshView();
        })
      )
      .addExtraButton((button) =>
        button
          .setIcon('rotate-ccw')
          .setTooltip('恢复模板默认')
          .onClick(async () => {
            set('');
            this.plugin.settings.paletteId = 'custom';
            await this.plugin.saveSettings();
            this.plugin.refreshView();
            this.display();
          })
      );
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    const ownPalette = usesOwnPalette(this.plugin.settings.template);
    const typography = getActiveTypography(this.plugin.settings);
    new Setting(containerEl).setName('模板与排版').setHeading();

    new Setting(containerEl).setName('公众号输出').setHeading();
    new Setting(containerEl)
      .setName('默认分页符')
      .setDesc('公众号文章中水平分隔线的处理方式。')
      .addDropdown((dropdown) => dropdown
        .addOption('ignore', '忽略')
        .addOption('hairline', '细线')
        .setValue(this.plugin.settings.wechat.dividerMode)
        .onChange(async (value) => {
          this.plugin.settings.wechat.dividerMode = value === 'hairline' ? 'hairline' : 'ignore';
          await this.plugin.saveSettings();
          this.plugin.refreshView();
        }));
    new Setting(containerEl)
      .setName('附加参考链接')
      .setDesc('将正文中的外链汇总到文章末尾。')
      .addToggle((toggle) => toggle
        .setValue(this.plugin.settings.wechat.appendReferences !== false)
        .onChange(async (value) => {
          this.plugin.settings.wechat.appendReferences = value;
          await this.plugin.saveSettings();
          this.plugin.refreshView();
        }));

    new Setting(containerEl)
      .setName('模板')
      .setDesc('选择卡片模板；鼠标悬停可查看模板说明。')
      .addDropdown((dropdown) => {
        for (const template of templates) {
          dropdown.addOption(template.name, template.displayName);
        }
        dropdown
          .setValue(getTemplate(this.plugin.settings.template).name)
          .onChange(async (value) => {
            const nextTemplate = getTemplate(value);
            this.plugin.settings.template = nextTemplate.name as SmartRedSettings['template'];
            const palette = getPalette(this.plugin.settings.paletteId);
            if (palette?.tone && palette.tone !== templateTone(nextTemplate.backgroundColor)) {
              applyThemePreset(this.plugin.settings, DEFAULT_PALETTE);
            }
            await this.plugin.saveSettings();
            this.plugin.refreshView();
            this.display();
          });
      });

    const selectedTemplate = getTemplate(this.plugin.settings.template);
    if (selectedTemplate.description) {
      containerEl.createEl('p', {
        cls: 'setting-item-description',
        text: selectedTemplate.description,
      });
    }

    new Setting(containerEl)
      .setName('正文字号')
      .setDesc('卡片正文的基础字号（px）')
      .addSlider((slider) => {
        slider
          .setLimits(24, 42, 1)
          .setValue(typography.fontSize)
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.fontSize = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(containerEl)
      .setName('页眉与页脚字号')
      .setDesc('作者、文章标题、页脚和页码的字号')
      .addSlider((slider) => {
        slider
          .setLimits(14, 36, 1)
          .setValue(typography.chromeFontSize)
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.chromeFontSize = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(containerEl)
      .setName('保留单行换行')
      .setDesc(
        '段落内单独一个换行也按换行显示，与关闭“严格换行”的 Obsidian 一致。关闭后按 CommonMark 处理：只有行尾两个空格或反斜杠才换行。'
      )
      .addToggle((toggle) => {
        toggle
          .setValue(this.plugin.settings.softLineBreaks !== false)
          .onChange(async (value) => {
            this.plugin.settings.softLineBreaks = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    containerEl.createEl('p', {
      text: '单独一行 --- 会开始新的一页。复制导出当前页到剪贴板；PNG 导出当前页；ZIP 导出全部页面。',
    });

    new Setting(containerEl).setName('作者信息').setHeading();

    new Setting(containerEl)
      .setName('头像')
      .setDesc('显示在卡片页眉的图片：可填 URL、笔记库中的文件名/路径，或 avatar.png 形式的嵌入。')
      .addText((text) => {
        text
          .setValue(this.plugin.settings.user.avatar)
          .onChange(async (value) => {
            this.plugin.settings.user.avatar = value.trim();
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(containerEl)
      .setName('昵称')
      .setDesc('显示在卡片页眉的作者名')
      .addText((text) => {
        text
          .setValue(this.plugin.settings.user.nickname)
          .onChange(async (value) => {
            this.plugin.settings.user.nickname = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(containerEl)
      .setName('账号')
      .setDesc('显示在昵称下方的 @账号（开头 @ 可省略）')
      .addText((text) => {
        text
          .setValue(this.plugin.settings.user.handle ?? '')
          .onChange(async (value) => {
            this.plugin.settings.user.handle = value.trim();
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(containerEl)
      .setName('认证标记')
      .setDesc('在昵称旁显示蓝色认证勾')
      .addToggle((toggle) => {
        toggle
          .setValue(this.plugin.settings.user.verifiedBadge ?? false)
          .onChange(async (value) => {
            this.plugin.settings.user.verifiedBadge = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(containerEl)
      .setName('副标题')
      .setDesc('昵称下方的认证信息或一句话简介')
      .addText((text) => {
        text
          .setValue(this.plugin.settings.user.subtitle)
          .onChange(async (value) => {
            this.plugin.settings.user.subtitle = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(containerEl)
      .setName('页脚')
      .setDesc('每页底部显示的页脚文字')
      .addText((text) => {
        text
          .setValue(this.plugin.settings.user.footer)
          .onChange(async (value) => {
            this.plugin.settings.user.footer = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(containerEl)
      .setName('显示页眉')
      .setDesc('显示每页顶部的作者信息（也可在右侧样式弹窗中一键开关）。')
      .addToggle((toggle) => {
        toggle
          .setValue(this.plugin.settings.user.showHeader)
          .onChange(async (value) => {
            this.plugin.settings.user.showHeader = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(containerEl)
      .setName('显示页脚')
      .setDesc('显示每页底部的分隔线、「未完 · 接下页」提示与页码（也可在右侧样式弹窗中一键开关）。')
      .addToggle((toggle) => {
        toggle
          .setValue(this.plugin.settings.user.showFooter)
          .onChange(async (value) => {
            this.plugin.settings.user.showFooter = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(containerEl)
      .setName('圆形头像')
      .setDesc('头像使用圆形裁切')
      .addToggle((toggle) => {
        toggle
          .setValue(this.plugin.settings.user.roundAvatar)
          .onChange(async (value) => {
            this.plugin.settings.user.roundAvatar = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(containerEl)
      .setName('顶部安全区')
      .setDesc('在卡片顶部预留的空白（px），避免小红书 AI 内容提示遮住标题')
      .addSlider((slider) =>
        slider
          .setLimits(0, 240, 10)
          .setValue(this.plugin.settings.topSafeArea ?? 0)
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.topSafeArea = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          })
      );

    new Setting(containerEl).setName('封面').setHeading();

    new Setting(containerEl)
      .setName('启用封面')
      .setDesc('在正文前添加一页大字标题封面（导出为 <标题>-00.png）。正文第一页仍保留标题。')
      .addToggle((toggle) => {
        toggle
          .setValue(this.plugin.settings.cover.enabled)
          .onChange(async (value) => {
            this.plugin.settings.cover.enabled = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(containerEl)
      .setName('封面构图')
      .setDesc('选择封面排布方式；默认跟随当前模板推荐构图')
      .addDropdown((dropdown) => {
        dropdown.addOption('auto', '跟随模板默认');
        dropdown.addOption('classic', '经典居中');
        dropdown.addOption('poster', '满幅海报大字');
        dropdown.addOption('split', '上下色块分割');
        dropdown
          .setValue(this.plugin.settings.cover.layout ?? 'auto')
          .onChange(async (value) => {
            this.plugin.settings.cover.layout = value as CoverLayoutSetting;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(containerEl)
      .setName('封面显示作者')
      .setDesc('在封面底部显示头像、昵称和账号')
      .addToggle((toggle) => {
        toggle
          .setValue(this.plugin.settings.cover.showAuthor)
          .onChange(async (value) => {
            this.plugin.settings.cover.showAuthor = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(containerEl)
      .setName('封面下不重复标题')
      .setDesc('启用封面后，正文第一页的第一个一级标题会与封面重复')
      .addToggle((toggle) => {
        toggle
          .setValue(this.plugin.settings.cover.hideFirstHeading !== false)
          .onChange(async (value) => {
            this.plugin.settings.cover.hideFirstHeading = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(containerEl).setName('配色方案').setHeading();
    if (ownPalette) {
      containerEl.createEl('p', {
        text: '默认保留该模板自带的配色与字体搭配。也可以在上方选择其他配色；深色模板建议搭配深色方案。',
      });
    }

    new Setting(containerEl)
      .setName('配色预设')
      .setDesc('“默认配色”保留模板原色；深色模板建议选深色方案，浅色模板建议选浅色方案。')
      .addDropdown((dropdown) => {
        dropdown.addOption(DEFAULT_PALETTE_ID, '默认配色');
        for (const preset of THEME_PRESETS) {
          if (preset.id !== DEFAULT_PALETTE_ID) dropdown.addOption(preset.id, preset.label);
        }
        dropdown.addOption('custom', '自定义');
        dropdown.selectEl.options[dropdown.selectEl.options.length - 1].disabled = true;
        const current = getPalette(this.plugin.settings.paletteId)?.id ?? 'custom';
        dropdown.setValue(current).onChange(async (value) => {
          const preset = getPalette(value);
          if (!preset) return;
          applyThemePreset(this.plugin.settings, preset);
          await this.plugin.saveSettings();
          this.plugin.refreshView();
          this.display();
        });
      });

    const themeContainer = containerEl.createDiv();
    themeContainer.hidden = ownPalette;
    new Setting(themeContainer).setName('手动配色').setHeading();

    new Setting(themeContainer)
      .setName('字体')
      .setDesc('可选：覆盖 CSS 字体栈')
      .addText((text) => {
        text
          .setValue(this.plugin.settings.theme.fontFamily)
          .onChange(async (value) => {
            this.plugin.settings.theme.fontFamily = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(themeContainer)
      .setName('文字颜色')
      .setDesc('可选：正文和标题的文字颜色')
      .addText((text) => {
        text
          .setValue(this.plugin.settings.theme.textColor)
          .onChange(async (value) => {
            this.plugin.settings.theme.textColor = value.trim();
            this.plugin.settings.paletteId = 'custom';
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(themeContainer)
      .setName('背景颜色')
      .setDesc('可选：卡片背景颜色')
      .addText((text) => {
        text
          .setValue(this.plugin.settings.theme.backgroundColor)
          .onChange(async (value) => {
            this.plugin.settings.theme.backgroundColor = value.trim();
            this.plugin.settings.paletteId = 'custom';
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(themeContainer)
      .setName('强调色')
      .setDesc('可选：链接、分隔线和强调元素的颜色')
      .addText((text) => {
        text
          .setValue(this.plugin.settings.theme.accentColor)
          .onChange(async (value) => {
            this.plugin.settings.theme.accentColor = value.trim();
            this.plugin.settings.paletteId = 'custom';
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    this.colorSetting(
      themeContainer,
      '加粗颜色',
      '**加粗**文字的颜色；可恢复模板默认',
      () => this.plugin.settings.theme.boldColor ?? '',
      (value) => { this.plugin.settings.theme.boldColor = value; }
    );

    this.colorSetting(
      themeContainer,
      '高亮颜色',
      '==高亮==文字的背景色；可恢复模板默认',
      () => this.plugin.settings.theme.highlightColor ?? '',
      (value) => { this.plugin.settings.theme.highlightColor = value; }
    );

    this.colorSetting(
      themeContainer,
      '一级标题颜色',
      '# 一级标题的颜色；可恢复模板默认',
      () => this.plugin.settings.theme.h1Color ?? '',
      (value) => { this.plugin.settings.theme.h1Color = value; }
    );

    this.colorSetting(
      themeContainer,
      '二级标题颜色',
      '## 二级标题的颜色；可恢复模板默认',
      () => this.plugin.settings.theme.h2Color ?? '',
      (value) => { this.plugin.settings.theme.h2Color = value; }
    );

    this.colorSetting(
      themeContainer,
      '三级标题颜色',
      '### 三级标题的颜色；可恢复模板默认',
      () => this.plugin.settings.theme.h3Color ?? '',
      (value) => { this.plugin.settings.theme.h3Color = value; }
    );

    const customCss = normalizeCustomCssSettings(this.plugin.settings.customCss);
    this.plugin.settings.customCss = customCss;

    const customCssContainer = containerEl.createDiv({ cls: 'smart-red-custom-css-section' });
    new Setting(customCssContainer).setName('自定义 CSS').setHeading();
    customCssContainer.createEl('p', {
      cls: 'setting-item-description',
      text: '对所有 27 套模板（含 6 套旗舰模板）均可用，规则会自动隔离在卡片与文章范围内，不会影响 Obsidian 界面。笔记 frontmatter 中可填写 stylesheet 单独覆盖当前笔记的样式表。',
    });

    const feedbackEl = customCssContainer.createDiv({ cls: 'smart-red-custom-css-feedback' });
    feedbackEl.hidden = true;
    let validationSeq = 0;

    const runValidation = async (): Promise<void> => {
      const seq = ++validationSeq;
      const current = normalizeCustomCssSettings(this.plugin.settings.customCss);
      const messages: Array<{ level: 'error' | 'warning'; text: string }> = [];
      const checkWeChat = current.scope === 'both' || current.scope === 'wechat';

      const inspectCss = (raw: string, label: string) => {
        if (!raw.trim()) return;
        const xhsCheck = sanitizeCustomCss(raw, { forWeChat: false });
        for (const err of xhsCheck.errors) {
          messages.push({ level: 'error', text: `${label}：${err}` });
        }
        for (const blocked of xhsCheck.blockedRules) {
          messages.push({ level: 'warning', text: `${label}：${blocked}` });
        }
        if (checkWeChat && !xhsCheck.hasSyntaxError) {
          const wechatCheck = sanitizeCustomCss(raw, { forWeChat: true });
          for (const blocked of wechatCheck.blockedRules) {
            if (!xhsCheck.blockedRules.includes(blocked)) {
              messages.push({ level: 'warning', text: `${label}：${blocked}` });
            }
          }
        }
      };

      inspectCss(current.inlineCss, '内联 CSS');

      if (current.vaultStylesheetPath.trim()) {
        const loaded = await loadVaultStylesheet(this.app, current.vaultStylesheetPath);
        if (seq !== validationSeq) return;
        if (loaded.error) {
          messages.push({ level: 'error', text: loaded.error });
        } else if (loaded.css.trim()) {
          inspectCss(loaded.css, `样式表 (${loaded.resolvedPath ?? current.vaultStylesheetPath})`);
        }
      }

      if (seq !== validationSeq) return;
      feedbackEl.empty();
      if (messages.length === 0) {
        feedbackEl.hidden = true;
        return;
      }
      feedbackEl.hidden = false;
      const hasError = messages.some((m) => m.level === 'error');
      feedbackEl.toggleClass('is-error', hasError);
      feedbackEl.toggleClass('is-warning', !hasError);
      for (const item of messages) {
        feedbackEl.createDiv({
          cls: `smart-red-custom-css-feedback-item is-${item.level}`,
          text: item.text,
        });
      }
    };

    new Setting(customCssContainer)
      .setName('启用自定义 CSS')
      .setDesc('临时关闭后将回退到模板默认样式，不会清空已填写的规则。')
      .addToggle((toggle) => {
        toggle
          .setValue(customCss.enabled)
          .onChange(async (value) => {
            this.plugin.settings.customCss = {
              ...normalizeCustomCssSettings(this.plugin.settings.customCss),
              enabled: value,
            };
            await this.plugin.saveSettings();
            this.plugin.refreshView();
            void runValidation();
          });
      });

    new Setting(customCssContainer)
      .setName('生效范围')
      .setDesc('选择自定义 CSS 与笔记库样式表应用的输出模式。')
      .addDropdown((dropdown) => {
        dropdown
          .addOption('both', '小红书卡片与公众号')
          .addOption('xhs', '仅小红书卡片')
          .addOption('wechat', '仅公众号文章')
          .setValue(customCss.scope)
          .onChange(async (value) => {
            const scope: CustomCssScope =
              value === 'xhs' || value === 'wechat' ? value : 'both';
            this.plugin.settings.customCss = {
              ...normalizeCustomCssSettings(this.plugin.settings.customCss),
              scope,
            };
            await this.plugin.saveSettings();
            this.plugin.refreshView();
            void runValidation();
          });
      });

    const vaultCssFiles =
      (
        this.app?.vault as { getFiles?: () => Array<{ path: string; extension?: string }> } | undefined
      )
        ?.getFiles?.()
        ?.filter((file) => file.extension === 'css' || file.path.toLowerCase().endsWith('.css'))
        .map((file) => file.path)
        .sort() ?? [];
    const datalistId = 'smart-red-vault-stylesheets';
    if (vaultCssFiles.length > 0) {
      const datalist = customCssContainer.createEl('datalist', { attr: { id: datalistId } });
      for (const path of vaultCssFiles) {
        datalist.createEl('option', { attr: { value: path } });
      }
    }

    new Setting(customCssContainer)
      .setName('笔记库样式表')
      .setDesc('填写笔记库中的 .css 文件路径，或包含 ```css 代码块的 .md 笔记路径。')
      .addText((text) => {
        text
          .setPlaceholder('例如：styles/brand.css 或 themes/brand.md')
          .setValue(customCss.vaultStylesheetPath)
          .onChange(async (value) => {
            this.plugin.settings.customCss = {
              ...normalizeCustomCssSettings(this.plugin.settings.customCss),
              vaultStylesheetPath: value.trim(),
            };
            await this.plugin.saveSettings();
            this.plugin.refreshView();
            void runValidation();
          });
        if (vaultCssFiles.length > 0) {
          text.inputEl.setAttribute('list', datalistId);
        }
      })
      .addExtraButton((button) =>
        button
          .setIcon('x')
          .setTooltip('清除样式表路径')
          .onClick(async () => {
            this.plugin.settings.customCss = {
              ...normalizeCustomCssSettings(this.plugin.settings.customCss),
              vaultStylesheetPath: '',
            };
            await this.plugin.saveSettings();
            this.plugin.refreshView();
            this.display();
          })
      );

    new Setting(customCssContainer)
      .setName('内联自定义 CSS')
      .setDesc('直接输入 CSS 规则（在笔记库样式表之后生效）；语法错误时自动回退到模板默认样式。')
      .addTextArea((textArea) => {
        textArea
          .setPlaceholder('h1 { border-bottom: 2px solid #c83e2b; }\nblockquote { background: #fff5f5; }')
          .setValue(customCss.inlineCss)
          .onChange(async (value) => {
            this.plugin.settings.customCss = {
              ...normalizeCustomCssSettings(this.plugin.settings.customCss),
              inlineCss: value,
            };
            await this.plugin.saveSettings();
            this.plugin.refreshView();
            void runValidation();
          });
        textArea.inputEl.addClass('smart-red-custom-css-editor');
        textArea.inputEl.rows = 6;
      });

    new Setting(customCssContainer)
      .setName('重置自定义 CSS')
      .setDesc('清空内联自定义 CSS 与笔记库样式表路径，并恢复默认生效范围。')
      .addButton((button) =>
        button
          .setButtonText('重置规则')
          .setWarning()
          .onClick(async () => {
            this.plugin.settings.customCss = { ...DEFAULT_CUSTOM_CSS_SETTINGS };
            await this.plugin.saveSettings();
            this.plugin.refreshView();
            this.display();
          })
      );

    void runValidation();

    new Setting(containerEl)
      .setName('段落间距')
      .setDesc('段落之间的间距（px）')
      .addSlider((slider) => {
        slider
          .setLimits(12, 40, 1)
          .setValue(this.plugin.settings.theme.spacing)
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.theme.spacing = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    const templateSide = getTemplate(this.plugin.settings.template).cardPadding;
    const effectiveSide = this.plugin.settings.sidePadding || templateSide;
    new Setting(containerEl)
      .setName('左右边距')
      .setDesc('卡片左右留白（px）；点击右侧按钮恢复模板默认。')
      .addSlider((slider) => {
        slider
          .setLimits(40, 140, 2)
          .setValue(Math.min(140, Math.max(40, effectiveSide)))
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.sidePadding = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      })
      .addExtraButton((button) =>
        button
          .setIcon('rotate-ccw')
          .setTooltip('恢复模板默认边距')
          .onClick(async () => {
            this.plugin.settings.sidePadding = 0;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
            this.display();
          })
      );

    new Setting(containerEl)
      .setName('避免孤行')
      .setDesc('段落跨页时，避免把最后一行单独留在下一张卡片；开启后页面底部可能多留一点空白。')
      .addToggle((toggle) => {
        toggle
          .setValue(this.plugin.settings.avoidWidows !== false)
          .onChange(async (value) => {
            this.plugin.settings.avoidWidows = value;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });

    new Setting(containerEl).setName('导出').setHeading();

    new Setting(containerEl)
      .setName('导出倍率')
      .setDesc('PNG 像素倍率；2 倍导出 2160 × 2880 图片。')
      .addDropdown((dropdown) => {
        dropdown
          .addOption('1', '1x')
          .addOption('2', '2x')
          .addOption('3', '3x')
          .setValue(String(this.plugin.settings.exportPixelRatio))
          .onChange(async (value) => {
            this.plugin.settings.exportPixelRatio = parseInt(value, 10) || 2;
            await this.plugin.saveSettings();
            this.plugin.refreshView();
          });
      });
  }
}
