import { App, PluginSettingTab, Setting } from 'obsidian';
import type SmartRedPlugin from './main';
import { getTemplate, templates } from './templates/gallery';
import type { TemplateId } from './templates/utils';
import { cloneDefaultBrandPresets, normalizeBrandPresets, type BrandPreset } from './presets';
import type { WeChatSettings } from './wechat-compiler';
import type {
  CoverLayoutSetting,
  TemplateThemeOverrides,
  TemplateUserInfo,
} from './templates/types';
import {
  DEFAULT_PALETTE,
  DEFAULT_PALETTE_ID,
  THEME_COLOR_KEYS,
  THEME_PRESETS,
  applyThemePreset,
  getPalette,
  templateTone,
} from './palettes';

export { THEME_PRESETS, type ThemePreset } from './palettes';
import {
  getActiveTypography,
  usesOwnPalette,
} from './typography';

export type HeadingSplitLevel = 'h1' | 'h2';
export type OutputMode = 'xhs' | 'wechat';
export type { WeChatSettings } from './wechat-compiler';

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
  topSafeArea: number;
  sidePadding: number;
  avoidWidows: boolean;
  exportPixelRatio: number;
}


export const SETTINGS_LIMITS = {
  fontSize: { min: 24, max: 42, step: 1 },
  chromeFontSize: { min: 14, max: 32, step: 1 },
  sidePadding: { min: 40, max: 140, step: 2, storedMin: 0, storedMax: 160 },
  wechatBaseFontSize: { min: 14, max: 18, step: 1 },
  topSafeArea: { min: 0, max: 240, step: 10 },
  spacing: { min: 12, max: 40, step: 1 },
} as const;

export function clampSettingNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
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

export function normalizeSettings(
  raw: Partial<SmartRedSettings> & { headingLevel?: unknown }
): SmartRedSettings {
  const rawHeadingLevel: unknown = raw.headingLevel;
  const headingLevel = rawHeadingLevel === 'h1' || rawHeadingLevel === 1 ? 'h1' : 'h2';
  const exportPixelRatio =
    typeof raw.exportPixelRatio === 'number'
      ? raw.exportPixelRatio
      : DEFAULT_SETTINGS.exportPixelRatio;
  const template = getTemplate(raw.template ?? DEFAULT_SETTINGS.template)
    .name as SmartRedSettings['template'];
  const normalizedPresets = normalizeBrandPresets(raw.brandPresets);
  const brandPresets =
    normalizedPresets.length > 0 ? normalizedPresets : cloneDefaultBrandPresets();
  const hasCustomColors = THEME_COLOR_KEYS.some(
    (key) => typeof raw.theme?.[key] === 'string' && !!raw.theme[key].trim()
  );
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    outputMode: raw.outputMode === 'wechat' ? 'wechat' : 'xhs',
    brandPresets,
    activePresetId:
      typeof raw.activePresetId === 'string' &&
      brandPresets.some((p) => p.id === raw.activePresetId)
        ? raw.activePresetId
        : undefined,
    wechat: {
      ...DEFAULT_SETTINGS.wechat,
      ...(raw.wechat || {}),
      dividerMode: raw.wechat?.dividerMode === 'hairline' ? 'hairline' : 'ignore',
      darkPreview: raw.wechat?.darkPreview === true,
      appendReferences: raw.wechat?.appendReferences !== false,
      baseFontSize: clampSettingNumber(
        raw.wechat?.baseFontSize,
        SETTINGS_LIMITS.wechatBaseFontSize.min,
        SETTINGS_LIMITS.wechatBaseFontSize.max,
        DEFAULT_SETTINGS.wechat.baseFontSize
      ),
    },
    template,
    paletteId:
      typeof raw.paletteId === 'string' && raw.paletteId.trim()
        ? raw.paletteId.trim()
        : hasCustomColors && !usesOwnPalette(template)
          ? 'custom'
          : DEFAULT_SETTINGS.paletteId,
    sidePadding: clampSettingNumber(
      raw.sidePadding,
      SETTINGS_LIMITS.sidePadding.storedMin,
      SETTINGS_LIMITS.sidePadding.storedMax,
      DEFAULT_SETTINGS.sidePadding
    ),
    avoidWidows: raw.avoidWidows !== false,
    fontSize: clampSettingNumber(
      raw.fontSize,
      SETTINGS_LIMITS.fontSize.min,
      SETTINGS_LIMITS.fontSize.max,
      DEFAULT_SETTINGS.fontSize
    ),
    chromeFontSize: clampSettingNumber(
      raw.chromeFontSize,
      SETTINGS_LIMITS.chromeFontSize.min,
      SETTINGS_LIMITS.chromeFontSize.max,
      DEFAULT_SETTINGS.chromeFontSize
    ),
    headingLevel,
    user: {
      ...DEFAULT_SETTINGS.user,
      ...(raw.user || {}),
    },
    theme: {
      ...DEFAULT_SETTINGS.theme,
      ...(raw.theme || {}),
    },
    cover: {
      ...DEFAULT_SETTINGS.cover,
      ...(raw.cover || {}),
    },
    topSafeArea:
      typeof raw.topSafeArea === 'number' &&
      Number.isFinite(raw.topSafeArea) &&
      raw.topSafeArea >= SETTINGS_LIMITS.topSafeArea.min
        ? raw.topSafeArea
        : DEFAULT_SETTINGS.topSafeArea,
    exportPixelRatio,
  };
}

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
          .setLimits(
            SETTINGS_LIMITS.fontSize.min,
            SETTINGS_LIMITS.fontSize.max,
            SETTINGS_LIMITS.fontSize.step
          )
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
          .setLimits(
            SETTINGS_LIMITS.chromeFontSize.min,
            SETTINGS_LIMITS.chromeFontSize.max,
            SETTINGS_LIMITS.chromeFontSize.step
          )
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
          .setLimits(
            SETTINGS_LIMITS.topSafeArea.min,
            SETTINGS_LIMITS.topSafeArea.max,
            SETTINGS_LIMITS.topSafeArea.step
          )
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
      .setDesc('在正文前添加一页大字标题封面（导出为 <标题>-00.png）。默认隐藏正文第一页的第一个一级标题，关闭下方「封面下不重复标题」后可保留。')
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
        text: '默认保留该模板自带的配色与字体搭配。也可以在下方选择其他配色；深色模板建议搭配深色方案。',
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

    this.colorSetting(
      themeContainer,
      '文字颜色',
      '可选：正文和标题的文字颜色；可恢复模板默认',
      () => this.plugin.settings.theme.textColor ?? '',
      (value) => { this.plugin.settings.theme.textColor = value; }
    );

    this.colorSetting(
      themeContainer,
      '背景颜色',
      '可选：卡片背景颜色；可恢复模板默认',
      () => this.plugin.settings.theme.backgroundColor ?? '',
      (value) => { this.plugin.settings.theme.backgroundColor = value; }
    );

    this.colorSetting(
      themeContainer,
      '强调色',
      '可选：链接、分隔线和强调元素的颜色；可恢复模板默认',
      () => this.plugin.settings.theme.accentColor ?? '',
      (value) => { this.plugin.settings.theme.accentColor = value; }
    );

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

    new Setting(containerEl)
      .setName('段落间距')
      .setDesc('段落之间的间距（px）')
      .addSlider((slider) => {
        slider
          .setLimits(
            SETTINGS_LIMITS.spacing.min,
            SETTINGS_LIMITS.spacing.max,
            SETTINGS_LIMITS.spacing.step
          )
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
          .setLimits(
            SETTINGS_LIMITS.sidePadding.min,
            SETTINGS_LIMITS.sidePadding.max,
            SETTINGS_LIMITS.sidePadding.step
          )
          .setValue(
            Math.min(
              SETTINGS_LIMITS.sidePadding.max,
              Math.max(SETTINGS_LIMITS.sidePadding.min, effectiveSide)
            )
          )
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
