import { OFFICIAL_PORTAL_CONFIG } from './config/apiConfig';
import type { SessionStatusResponse } from './types/rail';
import { type MinimalStorageReader, readSessionFromStorage } from './utils/sessionValidator';
import { APP_NAME } from './version';

export function getContentScriptIdentifier(): string {
  return `${APP_NAME}:content`;
}

export function isOfficialPortalOrigin(origin: string): boolean {
  return origin === OFFICIAL_PORTAL_CONFIG.siteOrigin;
}

export function handleContentSessionMessage(
  message: unknown,
  origin: string,
  storage: MinimalStorageReader | null | undefined,
  sendResponse: (response: SessionStatusResponse) => void,
  nowMs: number = Date.now(),
): boolean {
  if (
    typeof message !== 'object' ||
    message === null ||
    (message as { type?: unknown }).type !== 'GET_RAIL_SESSION'
  ) {
    return false;
  }

  if (!isOfficialPortalOrigin(origin)) {
    sendResponse({
      connected: false,
      session: null,
      reason: 'SCRIPT_ERROR',
    });
    return false;
  }

  sendResponse(readSessionFromStorage(storage, nowMs));
  return false;
}

export function registerContentMessageListener(
  runtime: typeof chrome.runtime | undefined = globalThis.chrome?.runtime,
  win: Window | undefined = globalThis.window,
): boolean {
  if (!runtime?.onMessage || !win) {
    return false;
  }

  runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    let storage: MinimalStorageReader | null;
    try {
      storage = win.localStorage;
    } catch {
      storage = null;
    }
    return handleContentSessionMessage(message, win.location.origin, storage, sendResponse);
  });

  return true;
}

registerContentMessageListener();
