import { getAppBanner } from './version';

export function initPopup(
  root: HTMLElement | null = document.getElementById('popup-root'),
): boolean {
  if (!root) {
    return false;
  }
  root.dataset.app = getAppBanner();
  return true;
}

export function bootstrapPopup(doc: Document | null = globalThis.document ?? null): boolean {
  if (!doc) {
    return false;
  }
  return initPopup(doc.getElementById('popup-root'));
}

bootstrapPopup();
