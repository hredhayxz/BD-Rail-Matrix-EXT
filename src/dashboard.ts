import { getAppBanner } from './version';

export function initDashboard(
  root: HTMLElement | null = document.getElementById('dashboard-root'),
): boolean {
  if (!root) {
    return false;
  }
  root.dataset.app = getAppBanner();
  return true;
}

export function bootstrapDashboard(doc: Document | null = globalThis.document ?? null): boolean {
  if (!doc) {
    return false;
  }
  return initDashboard(doc.getElementById('dashboard-root'));
}

bootstrapDashboard();
