const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function escapeAttrValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function isFocusableElement(el: HTMLElement | null | undefined): el is HTMLElement {
  if (!el) return false;
  if (el.hidden || el.closest('[hidden]') !== null) return false;
  if (el.getAttribute('aria-hidden') === 'true' || el.closest('[aria-hidden="true"]') !== null) {
    return false;
  }
  if ((el as HTMLButtonElement).disabled || el.hasAttribute('disabled')) return false;
  if (el.style.display === 'none' || el.style.visibility === 'hidden') return false;

  const view = el.ownerDocument?.defaultView;
  if (view && typeof view.getComputedStyle === 'function') {
    const computed = view.getComputedStyle(el);
    if (computed.display === 'none' || computed.visibility === 'hidden') {
      return false;
    }
  }

  const tabIndexAttr = el.getAttribute('tabindex');
  if (tabIndexAttr !== null && Number(tabIndexAttr) < 0) {
    return false;
  }

  return true;
}

export function getFocusableElements(
  container: ParentNode | null,
  selector: string = FOCUSABLE_SELECTOR
): HTMLElement[] {
  if (!container) return [];
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(selector));
  return candidates.filter((el) => isFocusableElement(el));
}

export function focusFirstFocusable(
  container: HTMLElement | null,
  preferred?: HTMLElement | null
): HTMLElement | null {
  if (!container) return null;
  if (preferred && container.contains(preferred) && isFocusableElement(preferred)) {
    preferred.focus();
    return preferred;
  }
  const focusables = getFocusableElements(container);
  const target = focusables[0] ?? null;
  if (target) {
    target.focus();
  }
  return target;
}

export function restoreFocus(target: HTMLElement | null | undefined): boolean {
  if (!target || !target.isConnected || !isFocusableElement(target)) {
    return false;
  }
  target.focus();
  return true;
}

export function focusNextAfterTrigger(
  root: HTMLElement | null,
  trigger: HTMLElement | null,
  excluded?: HTMLElement | null
): boolean {
  if (!root || !trigger) {
    return restoreFocus(trigger);
  }
  const allFocusable = getFocusableElements(root).filter(
    (el) => !excluded || !excluded.contains(el)
  );
  const triggerIndex = allFocusable.indexOf(trigger);
  if (triggerIndex >= 0 && triggerIndex + 1 < allFocusable.length) {
    const next = allFocusable[triggerIndex + 1];
    next.focus();
    return true;
  }
  return restoreFocus(trigger);
}

export interface RovingMenuOptions {
  itemSelector?: string;
  trigger?: HTMLElement | null;
  root?: HTMLElement | null;
  onDismiss?: (restoreTriggerFocus: boolean) => void;
}

export function handleRovingMenuKeyDown(
  event: KeyboardEvent,
  container: HTMLElement,
  options: RovingMenuOptions = {}
): boolean {
  const items = getFocusableElements(container, options.itemSelector ?? '[role="menuitem"]');
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    options.onDismiss?.(true);
    return true;
  }

  if (event.key === 'Tab') {
    event.preventDefault();
    if (event.shiftKey) {
      options.onDismiss?.(true);
    } else {
      options.onDismiss?.(false);
      focusNextAfterTrigger(options.root ?? null, options.trigger ?? null, container);
    }
    return true;
  }

  if (items.length === 0) return false;

  const active = container.ownerDocument?.activeElement as HTMLElement | null;
  const currentIndex = active ? items.indexOf(active) : -1;

  if (event.key === 'ArrowDown') {
    event.preventDefault();
    const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % items.length : 0;
    items[nextIndex].focus();
    return true;
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault();
    const prevIndex =
      currentIndex >= 0 ? (currentIndex - 1 + items.length) % items.length : items.length - 1;
    items[prevIndex].focus();
    return true;
  }

  if (event.key === 'Home') {
    event.preventDefault();
    items[0].focus();
    return true;
  }

  if (event.key === 'End') {
    event.preventDefault();
    items[items.length - 1].focus();
    return true;
  }

  return false;
}

export interface PopoverTabOptions {
  root?: HTMLElement | null;
  onClose: (restoreTriggerFocus: boolean) => void;
}

export function handlePopoverTabKeyDown(
  event: KeyboardEvent,
  popover: HTMLElement,
  trigger: HTMLElement | null,
  options: PopoverTabOptions
): boolean {
  if (event.key !== 'Tab') return false;

  const focusables = getFocusableElements(popover);
  if (focusables.length === 0) {
    event.preventDefault();
    options.onClose(true);
    return true;
  }

  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = popover.ownerDocument?.activeElement as HTMLElement | null;

  if (event.shiftKey && (active === first || !popover.contains(active))) {
    event.preventDefault();
    options.onClose(true);
    return true;
  }

  if (!event.shiftKey && (active === last || !popover.contains(active))) {
    event.preventDefault();
    options.onClose(false);
    focusNextAfterTrigger(options.root ?? null, trigger, popover);
    return true;
  }

  return false;
}

export function captureFocusKey(
  container: HTMLElement | null,
  attr: string = 'data-focus-key'
): string | null {
  if (!container) return null;
  const active = container.ownerDocument?.activeElement;
  if (!(active instanceof HTMLElement) || !container.contains(active)) {
    return null;
  }
  const direct = active.getAttribute(attr);
  if (direct !== null) return direct;
  return active.closest(`[${attr}]`)?.getAttribute(attr) ?? null;
}

export function restoreFocusByKey(
  container: HTMLElement | null,
  key: string | null,
  fallback?: HTMLElement | null,
  attr: string = 'data-focus-key'
): HTMLElement | null {
  if (!container || key === null) return null;
  const escaped = escapeAttrValue(key);
  const target = container.querySelector<HTMLElement>(`[${attr}="${escaped}"]`);
  if (target && isFocusableElement(target)) {
    target.focus();
    return target;
  }
  if (fallback && isFocusableElement(fallback)) {
    fallback.focus();
    return fallback;
  }
  return null;
}

export interface PreserveFocusOptions {
  attr?: string;
  fallback?: () => HTMLElement | null;
}

export function withPreservedFocus<T>(
  container: HTMLElement | null,
  run: () => T,
  options: PreserveFocusOptions = {}
): T {
  const attr = options.attr ?? 'data-focus-key';
  const key = captureFocusKey(container, attr);
  const result = run();
  if (key !== null) {
    restoreFocusByKey(container, key, options.fallback?.() ?? null, attr);
  }
  return result;
}

export function resolveRemovalFocusTarget<T extends HTMLElement>(
  items: T[],
  removedIndex: number,
  fallback?: HTMLElement | null
): HTMLElement | null {
  if (items.length === 0) {
    return fallback ?? null;
  }
  const clampedIndex = Math.max(0, Math.min(removedIndex, items.length - 1));
  return items[clampedIndex] ?? fallback ?? null;
}
