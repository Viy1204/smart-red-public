export const SR_ONLY_CLASS = 'smart-red-sr-only';

let a11yIdCounter = 0;

export function createA11yId(prefix: string): string {
  a11yIdCounter += 1;
  return `${prefix}-${a11yIdCounter}`;
}

export function buildLabelInName(
  visibleLabel: string,
  contextLabel: string,
  separator = '，'
): string {
  const visible = visibleLabel.trim();
  const context = contextLabel.trim();
  if (!visible) return context;
  if (!context) return visible;
  return `${visible}${separator}${context}`;
}

export function setLabelInName(
  el: HTMLElement | null | undefined,
  visibleLabel: string,
  contextLabel: string,
  separator = '，'
): string {
  const label = buildLabelInName(visibleLabel, contextLabel, separator);
  if (el && label) {
    el.setAttribute('aria-label', label);
  }
  return label;
}

export function setPressedState(
  button: HTMLElement | null | undefined,
  pressed: boolean
): void {
  if (!button) return;
  button.classList.toggle('is-active', pressed);
  button.setAttribute('aria-pressed', String(pressed));
}

export function setCurrentPageState(
  button: HTMLElement | null | undefined,
  isCurrent: boolean
): void {
  if (!button) return;
  button.classList.toggle('is-active', isCurrent);
  if (isCurrent) {
    button.setAttribute('aria-current', 'page');
  } else {
    button.removeAttribute('aria-current');
  }
}

export function setGroupRole(
  container: HTMLElement | null | undefined,
  label: string
): void {
  if (!container) return;
  container.setAttribute('role', 'group');
  container.setAttribute('aria-label', label);
}

export function bindPopoverTrigger(
  trigger: HTMLElement | null | undefined,
  popup: HTMLElement | null | undefined,
  hasPopup: 'dialog' | 'menu',
  controlsId: string
): void {
  if (popup && !popup.id) {
    popup.id = controlsId;
  }
  const targetId = popup?.id || controlsId;
  if (!trigger) return;
  trigger.setAttribute('aria-haspopup', hasPopup);
  trigger.setAttribute('aria-controls', targetId);
  trigger.setAttribute('aria-expanded', 'false');
}

export function setPopoverExpanded(
  trigger: HTMLElement | null | undefined,
  popup: HTMLElement | null | undefined,
  expanded: boolean
): void {
  if (popup) {
    popup.hidden = !expanded;
  }
  if (trigger) {
    trigger.classList.toggle('is-open', expanded);
    trigger.setAttribute('aria-expanded', String(expanded));
  }
}

export function setPoliteStatusAttributes(
  el: HTMLElement | null | undefined,
  atomic = false
): void {
  if (!el) return;
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  if (atomic) {
    el.setAttribute('aria-atomic', 'true');
  }
}

export interface LiveRegionController {
  readonly element: HTMLElement;
  announce(message: string): void;
  clear(): void;
}

export function createLiveRegion(container: HTMLElement): LiveRegionController {
  const element = container.createDiv({
    cls: `${SR_ONLY_CLASS} smart-red-live-region`,
    attr: {
      role: 'status',
      'aria-live': 'polite',
      'aria-atomic': 'true',
    },
  });

  let lastMessage = '';

  return {
    element,
    announce(message: string): void {
      const normalized = message.trim();
      if (!normalized || normalized === lastMessage) return;
      lastMessage = normalized;
      element.textContent = normalized;
    },
    clear(): void {
      lastMessage = '';
      element.textContent = '';
    },
  };
}
