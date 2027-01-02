import './dom-setup';
import { afterEach, describe, expect, mock, spyOn, test } from 'bun:test';
import {
  TEMPLATE_CATEGORIES,
  TemplateModal,
  extractTemplatePreviewColors,
} from '../template-modal';
import { getTemplate, templates } from '../templates/gallery';
import type { Template } from '../templates/types';

const modals: TemplateModal[] = [];

function openModal(
  currentTemplateId = 'editorial',
  onChoose: (template: Template) => void | Promise<void> = () => {},
) {
  const modal = new TemplateModal({} as any, currentTemplateId, onChoose);
  modals.push(modal);
  modal.open();
  return modal;
}

function segmentButton(modal: TemplateModal, label: string): HTMLButtonElement {
  const element = modal.contentEl.querySelector<HTMLButtonElement>(
    `.smart-red-template-segments button[aria-label="${label}"]`,
  );
  expect(element).not.toBeNull();
  return element!;
}

function cardButton(
  modal: TemplateModal,
  displayName: string,
): HTMLButtonElement {
  const element = modal.contentEl.querySelector<HTMLButtonElement>(
    `.smart-red-template-grid button[aria-label="${displayName}"]`,
  );
  expect(element).not.toBeNull();
  return element!;
}

function visibleCards(modal: TemplateModal): HTMLButtonElement[] {
  return Array.from(
    modal.contentEl.querySelectorAll<HTMLButtonElement>(
      '.smart-red-template-grid button',
    ),
  );
}

afterEach(() => {
  mock.restore();
  for (const modal of modals) modal.close();
  modals.length = 0;
});

describe('extractTemplatePreviewColors', () => {
  test('extracts paper, cover-paper, heading, body, accent, rule and sans feel', () => {
    const swiss = getTemplate('swiss-gallery');
    const colors = extractTemplatePreviewColors(swiss);

    expect(colors.paper).toBe('#FAFBFD');
    expect(colors.coverPaper).toBe('#F3F5F8');
    expect(colors.heading).toBe('#171A1F');
    expect(colors.body).toBe('#171A1F');
    expect(colors.accent).toBe('#C83E2B');
    expect(colors.rule).toBe('#D4DAE3');
    expect(colors.displaySerif).toBe(false);
  });

  test('extracts dark template colors accurately', () => {
    const noir = getTemplate('noir-magazine');
    const colors = extractTemplatePreviewColors(noir);

    expect(colors.paper).toBe('#10100f');
    expect(colors.coverPaper).toBe('#10100f');
    expect(colors.heading).toBe('#fff3df');
    expect(colors.body).toBe('#e8ddca');
    expect(colors.accent).toBe('#ff4f8b');
    expect(colors.rule).toBe('#4a4037');
  });

  test('falls back to backgroundColor and contrast defaults when CSS vars are missing', () => {
    const darkColors = extractTemplatePreviewColors({
      backgroundColor: '#111214',
      styles: '',
    });
    expect(darkColors.paper).toBe('#111214');
    expect(darkColors.coverPaper).toBe('#111214');
    expect(darkColors.heading).toBe('#f5f5f5');
    expect(darkColors.body).toBe('#d0d0d0');
    expect(darkColors.accent).toBe('#ff7a17');
    expect(darkColors.rule).toBe('#3a3a3a');
    expect(darkColors.displaySerif).toBe(false);

    const lightColors = extractTemplatePreviewColors({
      backgroundColor: '#f8f9fa',
      styles: '',
    });
    expect(lightColors.paper).toBe('#f8f9fa');
    expect(lightColors.heading).toBe('#1a1a1a');
    expect(lightColors.body).toBe('#3a3a3a');
    expect(lightColors.accent).toBe('#315c67');
    expect(lightColors.rule).toBe('#d8d8d8');
  });
});

describe('TemplateModal', () => {
  test('renders all templates in the 全部 tab with proper header and classes', () => {
    const modal = openModal('editorial');

    expect(modal.titleEl.textContent).toBe('选择模板');
    expect(modal.modalEl.classList.contains('smart-red-template-dialog')).toBe(
      true,
    );
    expect(modal.contentEl.classList.contains('smart-red-template-modal')).toBe(
      true,
    );
    expect(segmentButton(modal, '全部').getAttribute('aria-pressed')).toBe(
      'true',
    );

    const cards = visibleCards(modal);
    expect(cards.length).toBe(templates.length);
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual(
      templates.map((template) => template.displayName),
    );
    for (const card of cards) {
      expect(card.type).toBe('button');
      expect(card.tabIndex).toBe(0);
    }
  });

  test('opens on 精选推荐 when the current template is featured, and still shows all in 全部', () => {
    const modal = openModal('swiss-gallery');
    const featuredTemplates = templates.filter(
      (t) => t.category === 'featured',
    );

    expect(segmentButton(modal, '精选推荐').getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(segmentButton(modal, '全部').getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(visibleCards(modal).length).toBe(featuredTemplates.length);

    segmentButton(modal, '全部').click();
    expect(segmentButton(modal, '全部').getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(visibleCards(modal).length).toBe(templates.length);
  });

  test('category tabs filter templates accurately without firing onChoose or closing', () => {
    const onChoose = mock(() => {});
    const modal = openModal('editorial', onChoose);
    const close = spyOn(modal, 'close');

    const segments = modal.contentEl.querySelector(
      '.smart-red-template-segments[role="group"]',
    );
    expect(segments).not.toBeNull();
    expect(segments!.getAttribute('aria-label')).toBe('模板分类');

    const nonEmptyCategories = TEMPLATE_CATEGORIES.filter(
      (entry) =>
        entry.id === 'all' || templates.some((t) => t.category === entry.id),
    );
    const renderedTabs = Array.from(segments!.querySelectorAll('button'), (b) =>
      b.getAttribute('aria-label'),
    );
    expect(renderedTabs).toEqual(
      nonEmptyCategories.map((entry) => entry.label),
    );

    for (const category of nonEmptyCategories) {
      segmentButton(modal, category.label).click();
      expect(
        segmentButton(modal, category.label).getAttribute('aria-pressed'),
      ).toBe('true');

      const expected = templates.filter(
        (t) => category.id === 'all' || t.category === category.id,
      );
      expect(
        visibleCards(modal).map((card) => card.getAttribute('aria-label')),
      ).toEqual(expected.map((t) => t.displayName));
    }

    expect(onChoose).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  test('marks only the active template with aria-pressed and a decorative checkmark', () => {
    const modal = openModal('editorial');

    const active = cardButton(modal, getTemplate('editorial').displayName);
    const inactive = cardButton(modal, getTemplate('monochrome').displayName);

    expect(active.getAttribute('aria-pressed')).toBe('true');
    expect(active.classList.contains('is-active')).toBe(true);
    const check = active.querySelector(
      '.smart-red-template-check[aria-hidden="true"]',
    );
    expect(check).not.toBeNull();
    expect(check!.textContent).toBe('✓');

    expect(inactive.getAttribute('aria-pressed')).toBe('false');
    expect(inactive.classList.contains('is-active')).toBe(false);
    expect(inactive.querySelector('.smart-red-template-check')).toBeNull();
  });

  test('renders decorative mini-card preview with extracted real colors', () => {
    const modal = openModal('editorial');
    const swiss = getTemplate('swiss-gallery');
    const swissCard = cardButton(modal, swiss.displayName);
    const swissThumb = swissCard.querySelector<HTMLElement>(
      '.smart-red-template-thumb[aria-hidden="true"]',
    );

    expect(swissThumb).not.toBeNull();
    expect(swissThumb!.textContent).toBe('');
    expect(swissThumb!.getAttribute('data-display-style')).toBe('sans');
    expect(swissThumb!.style.backgroundColor).toBeTruthy();
    expect(swissThumb!.style.borderColor).toBeTruthy();

    const header = swissThumb!.querySelector<HTMLElement>(
      '.smart-red-template-thumb-header',
    );
    const rule = swissThumb!.querySelector<HTMLElement>(
      '.smart-red-template-thumb-rule',
    );
    const heading = swissThumb!.querySelector<HTMLElement>(
      '.smart-red-template-thumb-heading',
    );
    const linePrimary = swissThumb!.querySelector<HTMLElement>(
      '.smart-red-template-thumb-line.is-primary',
    );
    const lineSecondary = swissThumb!.querySelector<HTMLElement>(
      '.smart-red-template-thumb-line.is-secondary',
    );
    const accent = swissThumb!.querySelector<HTMLElement>(
      '.smart-red-template-thumb-accent',
    );

    expect(header).not.toBeNull();
    expect(header!.style.backgroundColor).toBeTruthy();
    expect(rule!.style.backgroundColor).toBeTruthy();
    expect(heading!.style.backgroundColor).toBeTruthy();
    expect(linePrimary!.style.backgroundColor).toBeTruthy();
    expect(lineSecondary!.style.backgroundColor).toBeTruthy();
    expect(accent!.style.backgroundColor).toBeTruthy();

    expect(
      swissCard.querySelector('.smart-red-template-name')?.textContent,
    ).toBe(swiss.displayName);
    expect(
      swissCard.querySelector('.smart-red-template-desc')?.textContent,
    ).toBe(swiss.description);
  });

  test('clicking a template awaits async onChoose before closing once', async () => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const onChoose = mock(() => pending);
    const modal = openModal('editorial', onChoose);
    const close = spyOn(modal, 'close');

    segmentButton(modal, '叙事杂志').click();
    const target = getTemplate('noir-magazine');
    const targetCard = cardButton(modal, target.displayName);
    targetCard.click();
    targetCard.click();

    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onChoose).toHaveBeenCalledWith(target);
    expect(close).not.toHaveBeenCalled();
    expect(modal.contentEl.children.length).toBeGreaterThan(0);

    finish();
    await pending;

    expect(close).toHaveBeenCalledTimes(1);
    expect(modal.contentEl.children.length).toBe(0);
  });

  test('onClose clears contentEl', () => {
    const modal = openModal('editorial');
    expect(modal.contentEl.children.length).toBeGreaterThan(0);

    modal.close();

    expect(modal.contentEl.children.length).toBe(0);
    expect(modal.contentEl.textContent).toBe('');
  });
});
