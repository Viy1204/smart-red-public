import { App, Modal } from 'obsidian';
import { WeChatCompileResult, WeChatDividerMode } from './wechat-compiler';
export class WeChatInspectorModal extends Modal {
  constructor(app: App, private result: WeChatCompileResult, private dividerMode: WeChatDividerMode, private onCopyHtml: () => Promise<void> | void) { super(app); }
  onOpen(): void {
    const container = this.contentEl;
    container.empty();
    container.addClass('smart-red-wechat-inspector');
    this.titleEl.setText('公众号发布自检');
    const audit = this.result.audit;
    const checks = container.createDiv({ cls: 'smart-red-inspector-checks' });
    checks.createEl('p', { text: `${audit.hasStyleTag ? '❌' : '✅'} 0 <style>\u3000${audit.hasClassAttr ? '❌' : '✅'} 0 class=\u3000${audit.hasCssVar ? '❌' : '✅'} 0 var(--\u3000${audit.hasUnsafeLocalSrc ? '❌' : '✅'} 0 失效本地路径` });
    checks.createEl('p', { text: `代码块空格保护 ${audit.codeSpaceProtectedCount} 处\u3000公式/图表 PNG ${audit.renderedDiagrams.length} 张\u3000渲染异常 ${audit.renderErrors.length} 处` });
    const section = (title: string) => { const el = container.createDiv({ cls: 'smart-red-inspector-section' }); el.createEl('h3', { text: title }); return el; };
    section('分页符').createEl('p', { text: `已处理 ${audit.dividerCount} 处，${this.dividerMode === 'ignore' ? '已忽略' : '已转细分割线'}` });
    const refs = section('参考链接');
    const refList = refs.createEl('ul', { cls: 'smart-red-inspector-list' });
    audit.references.forEach((ref) => refList.createEl('li', { text: `[${ref.index}] ${ref.label} - ${ref.url}` }));
    if (!audit.references.length) refs.createEl('p', { text: '无外链' });
    const images = section('本地图片');
    const imageList = images.createEl('ul', { cls: 'smart-red-inspector-list' });
    audit.localImages.forEach((image) => imageList.createEl('li', { text: `${image.fileName}${image.alt ? ` · ${image.alt}` : ''}` }));
    if (!audit.localImages.length) images.createEl('p', { text: '无本地图片' });
    const diagrams = section('公式与图表图片');
    const diagramList = diagrams.createEl('ul', { cls: 'smart-red-inspector-list' });
    audit.renderedDiagrams.forEach((item) => diagramList.createEl('li', { text: `${item.fileName} · ${item.kind === 'math' ? '数学公式' : 'Mermaid 图表'}${item.width && item.height ? ` (${item.width}×${item.height})` : ''} · 如公众号未自动转存请补传` }));
    if (!audit.renderedDiagrams.length) diagrams.createEl('p', { text: '无栅格化公式或图表' });
    if (audit.renderErrors.length) {
      const errors = section('渲染异常');
      const errorList = errors.createEl('ul', { cls: 'smart-red-inspector-list' });
      audit.renderErrors.forEach((err) => {
        const snippet = err.source.replace(/\s+/g, ' ').slice(0, 60);
        errorList.createEl('li', { text: `[${err.kind}] ${err.message} — ${snippet}` });
      });
    }
    const code = section('HTML');
    const pre = code.createEl('pre', { cls: 'smart-red-inspector-code' });
    pre.createEl('code', { text: this.result.html });
    const actions = container.createDiv({ cls: 'smart-red-inspector-actions' });
    const button = actions.createEl('button', { text: '复制富文本' });
    button.type = 'button';
    button.onclick = () => this.onCopyHtml();
  }
  onClose(): void { this.contentEl.empty(); }
}
