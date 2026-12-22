import { OFFICIAL_PORTAL_CONFIG } from './config/apiConfig';
import type { SessionFailureReason, SessionStatusResponse } from './types/rail';
import { applyThemeToDocument, resolveInitialTheme, toggleDocumentTheme } from './utils/theme';
import { getAppBanner } from './version';

export interface PopupRuntimeAdapter {
  sendMessage<T = unknown>(message: unknown): Promise<T>;
  closeWindow?: () => void;
}

export function formatSessionHint(reason: SessionFailureReason): string {
  switch (reason) {
    case 'OK':
      return 'Active local session detected. Ready to scan route matrices.';
    case 'EXPIRED_TOKEN':
      return 'Your session token on eticket.railway.gov.bd has expired. Log in again to refresh.';
    case 'MISSING_DEVICE_HEADERS':
      return 'Session device headers are incomplete. Reload eticket.railway.gov.bd while logged in.';
    case 'MISSING_TOKEN':
      return 'Open eticket.railway.gov.bd and sign in to your account first.';
    case 'NO_TAB':
      return 'No open eticket.railway.gov.bd tab detected. Open the official site and sign in.';
    case 'SCRIPT_ERROR':
      return 'Could not inspect the official tab yet. Refresh eticket.railway.gov.bd and retry.';
  }
}

function createDefaultAdapter(
  chromeApi: typeof chrome | undefined = globalThis.chrome,
): PopupRuntimeAdapter {
  return {
    async sendMessage<T = unknown>(message: unknown): Promise<T> {
      if (!chromeApi?.runtime?.sendMessage) {
        return {
          connected: false,
          session: null,
          reason: 'NO_TAB',
        } as T;
      }
      return (await chromeApi.runtime.sendMessage(message)) as T;
    },
    closeWindow: () => {
      globalThis.window?.close?.();
    },
  };
}

export async function renderPopup(
  root: HTMLElement | null = document.getElementById('popup-root'),
  adapter: PopupRuntimeAdapter = createDefaultAdapter(),
): Promise<boolean> {
  if (!root) {
    return false;
  }

  const doc = root.ownerDocument;
  const prefersDark =
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(prefers-color-scheme: dark)').matches;
  const initialTheme = resolveInitialTheme(globalThis.localStorage ?? null, prefersDark);
  applyThemeToDocument(initialTheme, doc, globalThis.localStorage ?? null);

  root.textContent = '';
  root.dataset.app = getAppBanner();

  const container = doc.createElement('div');
  container.className = 'p-4 flex flex-col gap-3.5';

  // Top Header
  const header = doc.createElement('header');
  header.className = 'flex items-center justify-between';

  const brandWrap = doc.createElement('div');
  brandWrap.className = 'flex items-center gap-2';

  const brandBadge = doc.createElement('span');
  brandBadge.className =
    'inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500 text-white font-bold text-sm shadow-sm';
  brandBadge.textContent = '🚄';

  const title = doc.createElement('h1');
  title.className = 'text-base font-bold tracking-tight text-slate-900 dark:text-white';
  title.textContent = 'BD Rail Matrix';

  brandWrap.append(brandBadge, title);

  const themeBtn = doc.createElement('button');
  themeBtn.type = 'button';
  themeBtn.id = 'popup-theme-toggle';
  themeBtn.className =
    'rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer';
  const syncThemeLabel = (mode: 'light' | 'dark') => {
    themeBtn.textContent = mode === 'dark' ? '☀ Light' : '☾ Dark';
    themeBtn.setAttribute('aria-label', `Switch to ${mode === 'dark' ? 'light' : 'dark'} theme`);
  };
  syncThemeLabel(initialTheme);

  themeBtn.addEventListener('click', () => {
    const next = toggleDocumentTheme(doc, globalThis.localStorage ?? null);
    syncThemeLabel(next);
  });

  header.append(brandWrap, themeBtn);

  // Live Status Card
  const statusCard = doc.createElement('section');
  statusCard.className =
    'rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-3 shadow-xs';

  const badgeRow = doc.createElement('div');
  badgeRow.className = 'flex items-center justify-between gap-2';

  const statusPill = doc.createElement('span');
  statusPill.id = 'popup-status-pill';
  statusPill.className =
    'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold';
  statusPill.textContent = 'Checking session…';

  const refreshBtn = doc.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.id = 'popup-refresh-session';
  refreshBtn.className =
    'text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer';
  refreshBtn.textContent = 'Refresh';

  badgeRow.append(statusPill, refreshBtn);

  const statusHint = doc.createElement('p');
  statusHint.id = 'popup-status-hint';
  statusHint.className = 'mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400';
  statusHint.textContent = 'Inspecting active eticket.railway.gov.bd tab…';

  statusCard.append(badgeRow, statusHint);

  const updateStatusUi = (status: SessionStatusResponse) => {
    if (status.connected) {
      statusPill.className =
        'inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2.5 py-0.5 text-xs font-semibold';
      statusPill.textContent = '● Connected to eticket.railway.gov.bd';
    } else {
      statusPill.className =
        'inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 px-2.5 py-0.5 text-xs font-semibold';
      statusPill.textContent = '● Disconnected - Log in on Official Site';
    }
    statusHint.textContent = formatSessionHint(status.reason);
  };

  const refreshSession = async () => {
    try {
      const response = await adapter.sendMessage<SessionStatusResponse>({
        type: 'GET_RAIL_SESSION',
      });
      if (response && typeof response.connected === 'boolean') {
        updateStatusUi(response);
      } else {
        updateStatusUi({ connected: false, session: null, reason: 'NO_TAB' });
      }
    } catch {
      updateStatusUi({ connected: false, session: null, reason: 'SCRIPT_ERROR' });
    }
  };

  refreshBtn.addEventListener('click', () => {
    void refreshSession();
  });

  // Action Buttons
  const actionsWrap = doc.createElement('div');
  actionsWrap.className = 'flex flex-col gap-2';

  const openDashboardBtn = doc.createElement('button');
  openDashboardBtn.type = 'button';
  openDashboardBtn.id = 'popup-open-dashboard';
  openDashboardBtn.className =
    'w-full rounded-xl bg-emerald-500 hover:bg-emerald-600 active:bg-emerald-700 px-3.5 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors cursor-pointer';
  openDashboardBtn.textContent = 'Open Matrix Dashboard';
  openDashboardBtn.addEventListener('click', () => {
    void adapter.sendMessage({ type: 'OPEN_DASHBOARD' }).finally(() => {
      adapter.closeWindow?.();
    });
  });

  const openOfficialBtn = doc.createElement('button');
  openOfficialBtn.type = 'button';
  openOfficialBtn.id = 'popup-open-official';
  openOfficialBtn.className =
    'w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer';
  openOfficialBtn.textContent = 'Open Official Site (eticket.railway.gov.bd)';
  openOfficialBtn.addEventListener('click', () => {
    void adapter.sendMessage({
      type: 'OPEN_OFFICIAL_SITE',
      url: OFFICIAL_PORTAL_CONFIG.homeUrl,
    });
  });

  actionsWrap.append(openDashboardBtn, openOfficialBtn);

  // Unofficial Read-Only Disclaimer & Developer Footer
  const footer = doc.createElement('footer');
  footer.className =
    'border-t border-slate-200 dark:border-slate-800 pt-2 text-[11px] leading-snug text-slate-500 dark:text-slate-400 flex flex-col gap-1';

  const disclaimer = doc.createElement('p');
  disclaimer.textContent =
    'Unofficial read-only tool. Zero backend, zero data collection. Buy tickets on eticket.railway.gov.bd.';

  const makeLink = (label: string, href: string) => {
    const link = doc.createElement('a');
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.className = 'font-semibold text-emerald-600 dark:text-emerald-400 hover:underline';
    link.textContent = label;
    return link;
  };

  const devLine = doc.createElement('p');
  devLine.append(
    doc.createTextNode(`Dev: ${OFFICIAL_PORTAL_CONFIG.developerName} • `),
    makeLink('GitHub', OFFICIAL_PORTAL_CONFIG.developerGithubUrl),
    doc.createTextNode(' • '),
    makeLink('LinkedIn', OFFICIAL_PORTAL_CONFIG.developerLinkedinUrl),
  );

  footer.append(disclaimer, devLine);

  container.append(header, statusCard, actionsWrap, footer);
  root.appendChild(container);

  await refreshSession();
  return true;
}

export function initPopup(
  root: HTMLElement | null = document.getElementById('popup-root'),
): boolean {
  if (!root) {
    return false;
  }
  void renderPopup(root);
  return true;
}

export function bootstrapPopup(doc: Document | null = globalThis.document ?? null): boolean {
  if (!doc) {
    return false;
  }
  return initPopup(doc.getElementById('popup-root'));
}

bootstrapPopup();
