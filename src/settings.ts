import { App, Notice, PluginSettingTab, Setting } from 'obsidian';
import type SmartRedPlugin from './main';
import { getTemplate, templates } from './templates/gallery';
import type { TemplateId } from './templates/utils';
import { cloneDefaultBrandPresets, type BrandPreset } from './presets';
import type { WeChatSettings } from './wechat-compiler';
import {
  WeChatApiClient,
  WeChatApiError,
  cloneDefaultWeChatDraftSyncSettings,
  getActiveWeChatAccount,
  type WeChatAccountProfile,
  type WeChatDraftSyncSettings,
} from './wechat-api';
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
  getActiveTypography,
  usesOwnPalette,
} from './typography';

export type HeadingSplitLevel = 'h1' | 'h2';
export type OutputMode = 'xhs' | 'wechat';
export type { WeChatSettings } from './wechat-compiler';
export type { WeChatAccountProfile, WeChatDraftSyncSettings } from './wechat-api';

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
  wechatDraftSync: WeChatDraftSyncSettings;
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


export const DEFAULT_SETTINGS: SmartRedSettings = {
  outputMode: 'xhs',
  brandPresets: cloneDefaultBrandPresets(),
  activePresetId: undefined,
  wechat: { dividerMode: 'ignore', darkPreview: false, baseFontSize: 15, appendReferences: true },
  wechatDraftSync: cloneDefaultWeChatDraftSyncSettings(),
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

    this.renderWeChatDraftSyncSettings(containerEl);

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

  private renderWeChatDraftSyncSettings(containerEl: HTMLElement): void {
    const draftSync = this.plugin.settings.wechatDraftSync;

    new Setting(containerEl)
      .setName('启用公众号草稿箱同步')
      .setDesc('默认关闭。开启后，仅在你手动点击「同步草稿箱」或「测试连接」时请求微信接口，预览与编辑不会发送任何网络请求。')
      .addToggle((toggle) => toggle
        .setValue(draftSync.enabled === true)
        .onChange(async (value) => {
          draftSync.enabled = value;
          if (value && draftSync.accounts.length === 0) {
            const defaultAccount: WeChatAccountProfile = {
              id: `account-${Date.now()}`,
              name: '默认公众号',
              appId: '',
              appSecret: '',
            };
            draftSync.accounts.push(defaultAccount);
            draftSync.activeAccountId = defaultAccount.id;
          }
          await this.plugin.saveSettings();
          this.plugin.refreshView();
          this.display();
        }));

    if (!draftSync.enabled) {
      return;
    }

    const activeAccount = getActiveWeChatAccount(draftSync);
    if (draftSync.accounts.length > 0) {
      new Setting(containerEl)
        .setName('当前推送账号')
        .setDesc('选择一键同步草稿箱时使用的公众号配置。')
        .addDropdown((dropdown) => {
          for (const account of draftSync.accounts) {
            const label = account.name || account.appId || '未命名公众号';
            dropdown.addOption(account.id, label);
          }
          dropdown
            .setValue(activeAccount?.id || draftSync.accounts[0].id)
            .onChange(async (value) => {
              draftSync.activeAccountId = value;
              await this.plugin.saveSettings();
              this.plugin.refreshView();
            });
        })
        .addButton((button) => {
          button
            .setButtonText('新增账号')
            .onClick(async () => {
              const nextAccount: WeChatAccountProfile = {
                id: `account-${Date.now()}-${draftSync.accounts.length + 1}`,
                name: `公众号 ${draftSync.accounts.length + 1}`,
                appId: '',
                appSecret: '',
              };
              draftSync.accounts.push(nextAccount);
              draftSync.activeAccountId = nextAccount.id;
              await this.plugin.saveSettings();
              this.plugin.refreshView();
              this.display();
            });
        });
    } else {
      new Setting(containerEl)
        .setName('公众号账号配置')
        .setDesc('添加至少一个公众号的 AppID 与 AppSecret。')
        .addButton((button) => {
          button
            .setButtonText('新增账号')
            .onClick(async () => {
              const nextAccount: WeChatAccountProfile = {
                id: `account-${Date.now()}`,
                name: '默认公众号',
                appId: '',
                appSecret: '',
              };
              draftSync.accounts.push(nextAccount);
              draftSync.activeAccountId = nextAccount.id;
              await this.plugin.saveSettings();
              this.plugin.refreshView();
              this.display();
            });
        });
    }

    const accountsContainer = containerEl.createDiv({ cls: 'smart-red-wechat-accounts' });
    draftSync.accounts.forEach((account, index) => {
      const card = accountsContainer.createDiv({ cls: 'smart-red-wechat-account-card' });
      new Setting(card)
        .setName(`账号 ${index + 1} 名称`)
        .setDesc('便于区分多个公众号的显示名称。')
        .addText((text) => {
          text
            .setPlaceholder('例如：技术周刊')
            .setValue(account.name)
            .onChange(async (value) => {
              account.name = value.trim();
              await this.plugin.saveSettings();
              this.plugin.refreshView();
            });
        })
        .addExtraButton((button) => {
          button
            .setIcon('trash')
            .setTooltip('删除此公众号配置')
            .onClick(async () => {
              draftSync.accounts.splice(index, 1);
              if (draftSync.activeAccountId === account.id) {
                draftSync.activeAccountId = draftSync.accounts[0]?.id;
              }
              await this.plugin.saveSettings();
              this.plugin.refreshView();
              this.display();
            });
        });

      new Setting(card)
        .setName('AppID')
        .setDesc('微信公众平台「设置与开发 → 基本配置」中的开发者 ID。')
        .addText((text) => {
          text
            .setPlaceholder('wx...')
            .setValue(account.appId)
            .onChange(async (value) => {
              account.appId = value.trim();
              await this.plugin.saveSettings();
            });
        });

      new Setting(card)
        .setName('AppSecret')
        .setDesc('开发者密码仅保存在本地插件配置中，不会输出到日志或导出内容。')
        .addText((text) => {
          text.inputEl.type = 'password';
          text
            .setPlaceholder('填写 AppSecret')
            .setValue(account.appSecret)
            .onChange(async (value) => {
              account.appSecret = value.trim();
              await this.plugin.saveSettings();
            });
        });
    });

    new Setting(containerEl)
      .setName('IP 白名单代理地址（可选）')
      .setDesc('动态 IP 环境可填写自建反代或 Cloudflare Worker 地址（如 https://your-worker.workers.dev）；留空则直连 api.weixin.qq.com。')
      .addText((text) => {
        text
          .setPlaceholder('https://your-worker.workers.dev')
          .setValue(draftSync.proxyUrl)
          .onChange(async (value) => {
            draftSync.proxyUrl = value.trim();
            await this.plugin.saveSettings();
          });
      });

    new Setting(containerEl)
      .setName('测试连接')
      .setDesc('向当前选中的公众号校验 AppID、AppSecret 与 IP 白名单/代理连通性。')
      .addButton((button) => {
        button
          .setButtonText('测试连接')
          .onClick(async () => {
            const target = getActiveWeChatAccount(draftSync);
            if (!target || !target.appId.trim() || !target.appSecret.trim()) {
              new Notice('请先填写当前公众号的 AppID 和 AppSecret');
              return;
            }
            button.setDisabled(true);
            button.setButtonText('测试中...');
            try {
              const client = new WeChatApiClient();
              await client.testConnection(target, draftSync.proxyUrl);
              new Notice(`连接成功：${target.name || target.appId}`);
            } catch (error) {
              const message = error instanceof WeChatApiError
                ? error.userMessage
                : '连接测试失败，请检查网络、代理地址与凭据配置。';
              new Notice(message);
            } finally {
              button.setDisabled(false);
              button.setButtonText('测试连接');
            }
          });
      });
  }
}
