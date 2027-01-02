import { App, Modal } from 'obsidian';
import { createA11yId, setPressedState } from './a11y';
import { templateTone } from './palettes';
import { templates } from './templates/gallery';
import type { Template, TemplateCategory } from './templates/types';

export type TemplateFilterCategory = 'all' | TemplateCategory;

export interface TemplateCategoryOption {
  id: TemplateFilterCategory;
  label: string;
}

export const TEMPLATE_CATEGORIES: ReadonlyArray<TemplateCategoryOption> = [
  { id: 'all', label: '全部' },
  { id: 'featured', label: '精选推荐' },
  { id: 'editorial', label: '编辑长文' },
  { id: 'brief', label: '简报数据' },
  { id: 'magazine', label: '叙事杂志' },
  { id: 'brand', label: '品牌风格' },
];

export interface TemplatePreviewColors {
  paper: string;
  coverPaper: string;
  heading: string;
  body: string;
  accent: string;
  rule: string;
  displaySerif: boolean;
}

function extractCssVar(styles: string, varName: string): string | undefined {
  const escaped = varName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(?:^|[;{\\s])${escaped}\\s*:\\s*([^;\\n}]+)`, 'i');
  const match = styles.match(pattern);
  const value = match?.[1]?.trim();
  return value ? value : undefined;
}

function detectSerifDisplay(styles: string): boolean {
  const display = extractCssVar(styles, '--display');
  if (!display) return false;
  if (/var\(--serif\)/i.test(display)) return true;
  if (/var\(--sans\)/i.test(display)) return false;
  return /\bserif\b/i.test(display) && !/\bsans-serif\b/i.test(display);
}

export function extractTemplatePreviewColors(template: Pick<Template, 'backgroundColor' | 'styles'>): TemplatePreviewColors {
  const styles = template.styles || '';
  const paper = extractCssVar(styles, '--paper') ?? template.backgroundColor ?? '#ffffff';
  const isDark = templateTone(paper) === 'dark';
  const coverPaper = extractCssVar(styles, '--cover-paper') ?? paper;
  const heading = extractCssVar(styles, '--heading') ?? (isDark ? '#f5f5f5' : '#1a1a1a');
  const body = extractCssVar(styles, '--body') ?? (isDark ? '#d0d0d0' : '#3a3a3a');
  const accent = extractCssVar(styles, '--accent') ?? (isDark ? '#ff7a17' : '#315c67');
  const rule = extractCssVar(styles, '--rule') ?? (isDark ? '#3a3a3a' : '#d8d8d8');

  return {
    paper,
    coverPaper,
    heading,
    body,
    accent,
    rule,
    displaySerif: detectSerifDisplay(styles),
  };
}

function matchesCategory(template: Template, category: TemplateFilterCategory): boolean {
  return category === 'all' || template.category === category;
}

export class TemplateModal extends Modal {
  private choosing = false;

  constructor(
    app: App,
    private readonly currentTemplateId: string,
    private readonly onChoose: (template: Template) => void | Promise<void>
  ) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    this.choosing = false;
    this.modalEl.addClass('smart-red-template-dialog');
    contentEl.addClass('smart-red-template-modal');
    this.titleEl.setText('选择模板');

    const visibleCategories = TEMPLATE_CATEGORIES.filter((entry) =>
      templates.some((template) => matchesCategory(template, entry.id))
    );
    const currentTemplate = templates.find((template) => template.name === this.currentTemplateId);
    const initialCategory: TemplateFilterCategory =
      currentTemplate?.category === 'featured' &&
      visibleCategories.some((entry) => entry.id === 'featured')
        ? 'featured'
        : 'all';

    const segments = contentEl.createDiv({
      cls: 'smart-red-template-segments',
      attr: { role: 'group', 'aria-label': '模板分类' },
    });
    const grid = contentEl.createDiv({
      cls: 'smart-red-template-grid',
      attr: { role: 'group' },
    });

    for (const category of visibleCategories) {
      const segment = segments.createEl('button', {
        text: category.label,
        attr: {
          type: 'button',
          'aria-label': category.label,
          'aria-pressed': String(category.id === initialCategory),
          'data-category': category.id,
        },
      });
      segment.addEventListener('click', () => {
        for (const button of Array.from(segments.querySelectorAll('button'))) {
          button.setAttribute('aria-pressed', String(button === segment));
        }
        this.renderGrid(grid, category);
      });
    }

    const activeEntry =
      visibleCategories.find((entry) => entry.id === initialCategory) ?? visibleCategories[0];
    if (activeEntry) {
      this.renderGrid(grid, activeEntry);
    }
  }

  private renderGrid(grid: HTMLElement, category: TemplateCategoryOption): void {
    grid.empty();
    grid.setAttribute('aria-label', category.label);

    const filtered = templates.filter((template) => matchesCategory(template, category.id));
    for (const template of filtered) {
      const isActive = template.name === this.currentTemplateId;
      const card = grid.createEl('button', {
        cls: 'smart-red-template-card',
        attr: {
          type: 'button',
          'aria-label': template.displayName,
          'data-template-id': template.name,
        },
      });
      setPressedState(card, isActive);
      if (template.category) {
        card.setAttribute('data-template-category', template.category);
      }

      this.renderThumbnail(card, template);

      const meta = card.createDiv({ cls: 'smart-red-template-meta' });
      meta.createSpan({
        cls: 'smart-red-template-name',
        text: template.displayName,
      });
      if (template.description) {
        const descId = createA11yId('smart-red-template-desc');
        meta.createSpan({
          cls: 'smart-red-template-desc',
          text: template.description,
          attr: { id: descId },
        });
        card.setAttribute('aria-describedby', descId);
      }

      if (isActive) {
        card.createSpan({
          cls: 'smart-red-template-check',
          text: '✓',
          attr: { 'aria-hidden': 'true' },
        });
      }

      card.addEventListener('click', () => {
        if (this.choosing) return;
        this.choosing = true;
        void (async () => {
          try {
            await this.onChoose(template);
            this.close();
          } finally {
            this.choosing = false;
          }
        })();
      });
    }
  }

  private renderThumbnail(card: HTMLElement, template: Template): void {
    const colors = extractTemplatePreviewColors(template);
    const thumb = card.createDiv({
      cls: 'smart-red-template-thumb',
      attr: {
        'aria-hidden': 'true',
        'data-cover-layout': template.defaultCoverLayout ?? 'classic',
        'data-display-style': colors.displaySerif ? 'serif' : 'sans',
      },
    });
    thumb.style.backgroundColor = colors.paper;
    thumb.style.borderColor = colors.rule;

    const header = thumb.createDiv({ cls: 'smart-red-template-thumb-header' });
    if (colors.coverPaper !== colors.paper) {
      header.style.backgroundColor = colors.coverPaper;
    }
    const rule = header.createDiv({ cls: 'smart-red-template-thumb-rule' });
    rule.style.backgroundColor = colors.rule;

    const body = thumb.createDiv({ cls: 'smart-red-template-thumb-body' });
    const heading = body.createDiv({ cls: 'smart-red-template-thumb-heading' });
    heading.style.backgroundColor = colors.heading;

    const linePrimary = body.createDiv({ cls: 'smart-red-template-thumb-line is-primary' });
    linePrimary.style.backgroundColor = colors.body;

    const lineSecondary = body.createDiv({ cls: 'smart-red-template-thumb-line is-secondary' });
    lineSecondary.style.backgroundColor = colors.body;

    const accent = thumb.createDiv({ cls: 'smart-red-template-thumb-accent' });
    accent.style.backgroundColor = colors.accent;
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
