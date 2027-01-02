import { Plugin } from 'obsidian';
import { RedView, VIEW_TYPE_SMART_RED } from './view';
import { SmartRedSettingTab, normalizeSettings, type SmartRedSettings } from './settings';

export default class SmartRedPlugin extends Plugin {
  settings!: SmartRedSettings;

  async onload() {
    await this.loadSettings();

    this.registerView(
      VIEW_TYPE_SMART_RED,
      (leaf) => new RedView(leaf, this.settings, async (settings) => {
        this.settings = settings;
        await this.saveSettings();
      })
    );

    this.addCommand({
      id: 'open-preview',
      name: '打开预览',
      callback: () => {
        void this.activateView();
      },
    });

    this.addRibbonIcon('image', 'Smart RED', () => {
      void this.activateView();
    });

    this.addSettingTab(new SmartRedSettingTab(this.app, this));
  }

  async loadSettings() {
    const data = (await this.loadData()) as (Partial<SmartRedSettings> & { headingLevel?: unknown }) | null;
    this.settings = normalizeSettings(data ?? {});
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  refreshView() {
    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_SMART_RED);
    for (const leaf of leaves) {
      const view = leaf.view;
      if (view instanceof RedView) {
        view.setSettings(this.settings);
      }
    }
  }

  async activateView() {
    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_SMART_RED);
    if (leaves.length > 0) {
      void this.app.workspace.revealLeaf(leaves[0]);
      return;
    }

    const rightLeaf = this.app.workspace.getRightLeaf(false);
    if (rightLeaf) {
      await rightLeaf.setViewState({
        type: VIEW_TYPE_SMART_RED,
        active: false,
      });
      void this.app.workspace.revealLeaf(rightLeaf);
    }
  }
}
