import { OFFICIAL_PORTAL_CONFIG, SESSION_STORAGE_KEYS } from './config/apiConfig';
import type { SessionFailureReason, SessionStatusResponse } from './types/rail';
import { type MinimalStorageReader, readSessionFromStorage } from './utils/sessionValidator';
import { APP_VERSION } from './version';

export function getServiceWorkerVersion(): string {
  return APP_VERSION;
}

const REASON_PRIORITY: Record<SessionFailureReason, number> = {
  OK: 5,
  EXPIRED_TOKEN: 4,
  MISSING_DEVICE_HEADERS: 3,
  MISSING_TOKEN: 2,
  SCRIPT_ERROR: 1,
  NO_TAB: 0,
};

export function sanitizeOfficialPortalUrl(candidateUrl?: string): string {
  if (!candidateUrl || typeof candidateUrl !== 'string') {
    return OFFICIAL_PORTAL_CONFIG.homeUrl;
  }

  try {
    const parsed = new URL(candidateUrl);
    if (parsed.origin === OFFICIAL_PORTAL_CONFIG.siteOrigin) {
      return parsed.toString();
    }
  } catch {
    // Fall back to safe official home URL
  }
  return OFFICIAL_PORTAL_CONFIG.homeUrl;
}

function createSnapshotReader(snapshot: Record<string, string | null>): MinimalStorageReader {
  return {
    getItem(key: string): string | null {
      return Object.prototype.hasOwnProperty.call(snapshot, key) ? (snapshot[key] ?? null) : null;
    },
  };
}

/* v8 ignore next 14 -- executed inside target tab page context by Chrome scripting API */
function collectTabStorageSnapshot(keys: string[]): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const key of keys) {
    try {
      out[key] = window.localStorage.getItem(key);
    } catch {
      out[key] = null;
    }
  }
  return out;
}

async function readSessionFromTab(
  tabId: number,
  chromeApi: typeof chrome,
): Promise<SessionStatusResponse> {
  try {
    const direct = (await chromeApi.tabs.sendMessage(tabId, {
      type: 'GET_RAIL_SESSION',
    })) as SessionStatusResponse | undefined;
    if (direct && typeof direct.connected === 'boolean') {
      return direct;
    }
  } catch {
    // Content script may not be attached yet if tab predated extension reload; try scripting fallback
  }

  if (!chromeApi.scripting?.executeScript) {
    return {
      connected: false,
      session: null,
      reason: 'SCRIPT_ERROR',
    };
  }

  try {
    const allCandidateKeys = [
      ...SESSION_STORAGE_KEYS.tokenCandidates,
      ...SESSION_STORAGE_KEYS.deviceKeyCandidates,
      ...SESSION_STORAGE_KEYS.deviceIdCandidates,
    ];
    const frames = await chromeApi.scripting.executeScript({
      target: { tabId },
      func: collectTabStorageSnapshot,
      args: [allCandidateKeys],
    });
    const snapshot = frames?.[0]?.result;
    if (!snapshot || typeof snapshot !== 'object') {
      return {
        connected: false,
        session: null,
        reason: 'SCRIPT_ERROR',
      };
    }
    return readSessionFromStorage(createSnapshotReader(snapshot));
  } catch {
    return {
      connected: false,
      session: null,
      reason: 'SCRIPT_ERROR',
    };
  }
}

export async function queryRailSession(chromeApi: typeof chrome): Promise<SessionStatusResponse> {
  const tabs = await chromeApi.tabs.query({
    url: OFFICIAL_PORTAL_CONFIG.hostMatchPattern,
  });

  const validTabs = tabs
    .filter((tab): tab is chrome.tabs.Tab & { id: number } => typeof tab.id === 'number')
    .sort((a, b) => Number(Boolean(b.active)) - Number(Boolean(a.active)));

  if (validTabs.length === 0) {
    return {
      connected: false,
      session: null,
      reason: 'NO_TAB',
    };
  }

  let bestFailure: SessionStatusResponse = {
    connected: false,
    session: null,
    reason: 'NO_TAB',
  };

  for (const tab of validTabs) {
    const status = await readSessionFromTab(tab.id, chromeApi);
    if (status.connected && status.session) {
      return status;
    }
    if (REASON_PRIORITY[status.reason] > REASON_PRIORITY[bestFailure.reason]) {
      bestFailure = status;
    }
  }

  return bestFailure;
}

export async function openOrFocusDashboard(chromeApi: typeof chrome): Promise<chrome.tabs.Tab> {
  const dashboardUrl = chromeApi.runtime.getURL('dashboard.html');
  const existingTabs = await chromeApi.tabs.query({ url: dashboardUrl });
  const firstTab = existingTabs.find(
    (tab): tab is chrome.tabs.Tab & { id: number } => typeof tab.id === 'number',
  );

  if (firstTab) {
    if (typeof firstTab.windowId === 'number' && chromeApi.windows?.update) {
      await chromeApi.windows.update(firstTab.windowId, { focused: true });
    }
    return (await chromeApi.tabs.update(firstTab.id, { active: true })) ?? firstTab;
  }

  return chromeApi.tabs.create({ url: dashboardUrl });
}

export async function openOfficialSiteTab(
  chromeApi: typeof chrome,
  targetUrl?: string,
): Promise<chrome.tabs.Tab> {
  const safeUrl = sanitizeOfficialPortalUrl(targetUrl);
  return chromeApi.tabs.create({ url: safeUrl });
}

export function registerBackgroundHandlers(
  chromeApi: typeof chrome | undefined = globalThis.chrome,
): boolean {
  if (!chromeApi?.runtime?.onMessage) {
    return false;
  }

  chromeApi.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    if (typeof message !== 'object' || message === null) {
      return false;
    }

    const msgType = (message as { type?: unknown }).type;

    if (msgType === 'GET_RAIL_SESSION') {
      void queryRailSession(chromeApi).then(sendResponse);
      return true;
    }

    if (msgType === 'OPEN_DASHBOARD') {
      void openOrFocusDashboard(chromeApi).then((tab) => sendResponse({ ok: true, tabId: tab.id }));
      return true;
    }

    if (msgType === 'OPEN_OFFICIAL_SITE') {
      const requestedUrl = (message as { url?: string }).url;
      void openOfficialSiteTab(chromeApi, requestedUrl).then((tab) =>
        sendResponse({ ok: true, tabId: tab.id }),
      );
      return true;
    }

    return false;
  });

  return true;
}

registerBackgroundHandlers();
