import { sanitizeHTMLToDom } from 'obsidian';
import type { SemanticBlock } from '../types';
import type { PaginationDecision } from '../pagination-engine';
import type { TemplateRenderContext } from './types';
import { escapeHtml, renderBlocks } from './blocks';

export interface TemplateChrome {
  eyebrow: string;
  volume: string;
}

export const VERIFIED_BADGE_SVG = `<svg class="verified-badge" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="var(--accent, #1d9bf0)"></circle><path d="M8.8 12.4l2.2 2.2 4.3-4.8" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;

function renderProfileHeader(
  chrome: TemplateChrome,
  context?: TemplateRenderContext,
): string {
  const user = context?.user;
  const avatar = (user?.avatar || '').trim();
  const nickname = (user?.nickname || '').trim();
  const handle = (user?.handle || '').trim().replace(/^@+/, '');
  const subtitle = (user?.subtitle || '').trim();
  const sectionTitle = (context?.sectionTitle || chrome.volume).trim();
  const roundAvatar = user?.roundAvatar !== false;
  const badge =
    user?.verifiedBadge === true && nickname ? VERIFIED_BADGE_SVG : '';
  if (!avatar && !nickname && !handle && !subtitle) {
    return `
      <span>${escapeHtml(chrome.eyebrow)}</span>
      <span class="article-title-chrome">${escapeHtml(sectionTitle)}</span>
    `;
  }

  return `
    <span class="profile-chrome">
      ${avatar ? `<img class="profile-avatar ${roundAvatar ? 'is-round' : ''}" src="${escapeHtml(avatar)}" alt="${escapeHtml(nickname || 'avatar')}" />` : ''}
      <span class="profile-copy">
        ${nickname ? `<span class="profile-nameline"><span class="profile-name">${escapeHtml(nickname)}</span>${badge}</span>` : ''}
        ${handle ? `<span class="profile-handle">@${escapeHtml(handle)}</span>` : ''}
        ${subtitle ? `<span class="profile-subtitle">${escapeHtml(subtitle)}</span>` : ''}
      </span>
    </span>
    <span class="article-title-chrome">${escapeHtml(sectionTitle)}</span>
  `;
}

export type ChromeTopRenderer = (
  page: PaginationDecision,
  context?: TemplateRenderContext,
) => string;

export function renderChrome(
  page: PaginationDecision,
  chrome: TemplateChrome,
  context?: TemplateRenderContext,
  renderTop?: ChromeTopRenderer,
): string {
  const pageNo = String(page.pageIndex + 1).padStart(2, '0');
  const user = context?.user;
  const showHeader = user?.showHeader !== false;
  const showFooter = user?.showFooter !== false;
  const footer = (user?.footer || '').trim();
  return `
    ${
      showHeader
        ? `
    <div class="card-chrome top">
      ${renderTop ? renderTop(page, context) : renderProfileHeader(chrome, context)}
    </div>
    `
        : ''
    }
    ${
      showFooter
        ? `
    <div class="card-chrome bottom">
      <span>${escapeHtml(footer)}</span>
      ${page.hasContinuation ? `<span class="continuation-hint">未完 · 接下页</span>` : `<span></span>`}
      <span>${pageNo}</span>
    </div>
    `
        : ''
    }
  `;
}

export function layoutArticleCard(
  el: HTMLElement,
  blocks: SemanticBlock[],
  page: PaginationDecision,
  chrome: TemplateChrome,
  context?: TemplateRenderContext,
  renderTop?: ChromeTopRenderer,
): void {
  const html = `${renderChrome(page, chrome, context, renderTop)}<main class="article-flow">${renderBlocks(blocks)}</main>`;
  el.empty();
  el.appendChild(sanitizeHTMLToDom(html));
}
