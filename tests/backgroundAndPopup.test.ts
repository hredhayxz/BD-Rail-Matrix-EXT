import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getServiceWorkerVersion,
  openOfficialSiteTab,
  openOrFocusDashboard,
  queryRailSession,
  registerBackgroundHandlers,
  sanitizeOfficialPortalUrl,
} from '../src/background';
import { formatSessionHint, renderPopup } from '../src/popup';
import type { SessionStatusResponse } from '../src/types/rail';
import { applyThemeToDocument, resolveInitialTheme, toggleDocumentTheme } from '../src/utils/theme';

describe('Theme Manager, Background Service Worker & Extension Popup', () => {
  beforeEach(() => {
    document.documentElement.className = '';
    delete document.documentElement.dataset.theme;
    localStorage.clear();
    document.body.textContent = '';
  });

  it('persists, resolves, toggles, and recovers cleanly when theme storage throws', () => {
    expect(resolveInitialTheme(localStorage, false)).toBe('light');
    expect(resolveInitialTheme(localStorage, true)).toBe('dark');

    applyThemeToDocument('dark', document, localStorage);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(resolveInitialTheme(localStorage, false)).toBe('dark');

    expect(toggleDocumentTheme(document, localStorage)).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(toggleDocumentTheme(document, localStorage)).toBe('dark');

    const brokenStorage = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('quota');
      },
    };
    expect(resolveInitialTheme(brokenStorage, true)).toBe('dark');
    expect(applyThemeToDocument('light', null, brokenStorage)).toBe('light');
  });

  it('sanitizes official portal URLs and blocks arbitrary third-party or javascript URLs', () => {
    expect(getServiceWorkerVersion()).toBe('0.0.2');
    expect(sanitizeOfficialPortalUrl()).toBe('https://eticket.railway.gov.bd/');
    expect(sanitizeOfficialPortalUrl('not-a-valid-url')).toBe('https://eticket.railway.gov.bd/');
    expect(sanitizeOfficialPortalUrl('javascript:alert(1)')).toBe(
      'https://eticket.railway.gov.bd/',
    );
    expect(sanitizeOfficialPortalUrl('https://evil.example.com/login')).toBe(
      'https://eticket.railway.gov.bd/',
    );
    expect(
      sanitizeOfficialPortalUrl(
        'https://eticket.railway.gov.bd/booking/train/search?fromcity=Dhaka',
      ),
    ).toBe('https://eticket.railway.gov.bd/booking/train/search?fromcity=Dhaka');
  });

  it('queries official tabs via sendMessage, falls back to scripting.executeScript, and ranks failure reasons', async () => {
    // Case 1: No official tabs open
    const emptyChrome = {
      tabs: { query: vi.fn().mockResolvedValue([]) },
    } as unknown as typeof chrome;
    expect(await queryRailSession(emptyChrome)).toEqual({
      connected: false,
      session: null,
      reason: 'NO_TAB',
    });

    // Case 2: Inactive tab fails sendMessage & executeScript returns expired token, while active tab returns connected session
    const connectedSession: SessionStatusResponse = {
      connected: true,
      session: {
        token: 'valid-jwt',
        deviceKey: 'dk-1',
        deviceId: 'di-1',
        expiresAt: null,
      },
      reason: 'OK',
    };

    const liveChrome = {
      tabs: {
        query: vi.fn().mockResolvedValue([
          { id: 10, active: false },
          { id: 20, active: true },
        ]),
        sendMessage: vi.fn().mockImplementation(async (tabId: number) => {
          if (tabId === 20) return connectedSession;
          throw new Error('Receiving end does not exist');
        }),
      },
    } as unknown as typeof chrome;

    expect(await queryRailSession(liveChrome)).toEqual(connectedSession);

    // Case 3: Fallback to chrome.scripting.executeScript when content script isn't attached yet
    const fallbackChrome = {
      tabs: {
        query: vi.fn().mockResolvedValue([{ id: 30, active: true }]),
        sendMessage: vi.fn().mockRejectedValue(new Error('No content script')),
      },
      scripting: {
        executeScript: vi.fn().mockResolvedValue([
          {
            result: {
              token: 'fallback-token',
              'x-device-key': 'fallback-key',
              'x-device-id': 'fallback-id',
            },
          },
        ]),
      },
    } as unknown as typeof chrome;

    const fallbackRes = await queryRailSession(fallbackChrome);
    expect(fallbackRes.connected).toBe(true);
    expect(fallbackRes.session?.token).toBe('fallback-token');

    // Case 4: Multiple disconnected tabs rank most actionable failure reason (MISSING_DEVICE_HEADERS > MISSING_TOKEN > SCRIPT_ERROR)
    const multiFailureChrome = {
      tabs: {
        query: vi.fn().mockResolvedValue([
          { id: 1, active: true },
          { id: 2, active: false },
          { id: 3, active: false },
        ]),
        sendMessage: vi.fn().mockImplementation(async (tabId: number) => {
          if (tabId === 1) {
            return { connected: false, session: null, reason: 'MISSING_TOKEN' };
          }
          if (tabId === 2) {
            return { connected: false, session: null, reason: 'MISSING_DEVICE_HEADERS' };
          }
          throw new Error('disconnected');
        }),
      },
      scripting: {
        executeScript: vi.fn().mockRejectedValue(new Error('cannot inject')),
      },
    } as unknown as typeof chrome;

    const failureRes = await queryRailSession(multiFailureChrome);
    expect(failureRes.connected).toBe(false);
    expect(failureRes.reason).toBe('MISSING_DEVICE_HEADERS');

    // Case 5: Missing scripting permission & null executeScript snapshot
    const noScriptingChrome = {
      tabs: {
        query: vi.fn().mockResolvedValue([{ id: 9, active: true }]),
        sendMessage: vi.fn().mockRejectedValue(new Error('no receiver')),
      },
    } as unknown as typeof chrome;
    expect((await queryRailSession(noScriptingChrome)).reason).toBe('SCRIPT_ERROR');

    const emptySnapshotChrome = {
      tabs: {
        query: vi.fn().mockResolvedValue([{ id: 9, active: true }]),
        sendMessage: vi.fn().mockResolvedValue(undefined),
      },
      scripting: {
        executeScript: vi.fn().mockResolvedValue([{ result: null }]),
      },
    } as unknown as typeof chrome;
    expect((await queryRailSession(emptySnapshotChrome)).reason).toBe('SCRIPT_ERROR');
  });

  it('opens or focuses the Matrix Dashboard tab, opens safe official URLs, and handles runtime messages', async () => {
    expect(registerBackgroundHandlers(undefined)).toBe(false);

    let messageHandler:
      | ((
          msg: unknown,
          sender: chrome.runtime.MessageSender,
          sendResponse: (res: unknown) => void,
        ) => boolean)
      | null = null;

    const mockChrome = {
      runtime: {
        getURL: vi.fn((path: string) => `chrome-extension://abcd/${path}`),
        onMessage: {
          addListener: vi.fn((fn) => {
            messageHandler = fn;
          }),
        },
      },
      windows: {
        update: vi.fn().mockResolvedValue({}),
      },
      tabs: {
        query: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockImplementation(async ({ url }: { url: string }) => ({ id: 77, url })),
        update: vi.fn().mockResolvedValue({ id: 55, active: true }),
      },
    } as unknown as typeof chrome;

    // Create new dashboard tab when none open
    const createdTab = await openOrFocusDashboard(mockChrome);
    expect(createdTab.id).toBe(77);
    expect(mockChrome.tabs.create).toHaveBeenCalledWith({
      url: 'chrome-extension://abcd/dashboard.html',
    });

    // Focus existing dashboard tab when already open
    (mockChrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      { id: 55, windowId: 3 },
    ]);
    const focusedTab = await openOrFocusDashboard(mockChrome);
    expect(focusedTab.id).toBe(55);
    expect(mockChrome.windows.update).toHaveBeenCalledWith(3, { focused: true });

    // Open official site safely
    await openOfficialSiteTab(mockChrome, 'https://evil.example.com');
    expect(mockChrome.tabs.create).toHaveBeenLastCalledWith({
      url: 'https://eticket.railway.gov.bd/',
    });

    // Verify background onMessage router
    expect(registerBackgroundHandlers(mockChrome)).toBe(true);
    expect(messageHandler!(null, {} as chrome.runtime.MessageSender, vi.fn())).toBe(false);
    expect(messageHandler!({ type: 'UNKNOWN' }, {} as chrome.runtime.MessageSender, vi.fn())).toBe(
      false,
    );

    const sessionReply = vi.fn();
    expect(
      messageHandler!(
        { type: 'GET_RAIL_SESSION' },
        {} as chrome.runtime.MessageSender,
        sessionReply,
      ),
    ).toBe(true);

    const dashReply = vi.fn();
    expect(
      messageHandler!({ type: 'OPEN_DASHBOARD' }, {} as chrome.runtime.MessageSender, dashReply),
    ).toBe(true);

    const siteReply = vi.fn();
    expect(
      messageHandler!(
        { type: 'OPEN_OFFICIAL_SITE', url: 'https://eticket.railway.gov.bd/' },
        {} as chrome.runtime.MessageSender,
        siteReply,
      ),
    ).toBe(true);

    await vi.waitFor(() => {
      expect(sessionReply).toHaveBeenCalled();
      expect(dashReply).toHaveBeenCalledWith({ ok: true, tabId: 77 });
      expect(siteReply).toHaveBeenCalledWith({ ok: true, tabId: 77 });
    });
  });

  it('renders popup in Connected and Disconnected states, toggles theme, refreshes status, and dispatches actions', async () => {
    expect(await renderPopup(null)).toBe(false);

    for (const reason of [
      'OK',
      'EXPIRED_TOKEN',
      'MISSING_DEVICE_HEADERS',
      'MISSING_TOKEN',
      'NO_TAB',
      'SCRIPT_ERROR',
    ] as const) {
      expect(formatSessionHint(reason).length).toBeGreaterThan(10);
    }

    const popupRoot = document.createElement('div');
    popupRoot.id = 'popup-root';
    document.body.appendChild(popupRoot);

    let sessionResponse: SessionStatusResponse = {
      connected: false,
      session: null,
      reason: 'EXPIRED_TOKEN',
    };

    const sendMessage = vi.fn().mockImplementation(async (msg: { type: string }) => {
      if (msg.type === 'GET_RAIL_SESSION') {
        return sessionResponse;
      }
      return { ok: true };
    });
    const closeWindow = vi.fn();

    await renderPopup(popupRoot, { sendMessage, closeWindow });

    const pill = document.getElementById('popup-status-pill')!;
    const hint = document.getElementById('popup-status-hint')!;
    expect(pill.textContent).toContain('Disconnected - Log in on Official Site');
    expect(hint.textContent).toContain('expired');

    // Toggle theme Light -> Dark -> Light
    const themeToggle = document.getElementById('popup-theme-toggle')!;
    themeToggle.click();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    themeToggle.click();
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    // Transition to Connected state on Refresh click
    sessionResponse = {
      connected: true,
      session: { token: 't', deviceKey: 'k', deviceId: 'i', expiresAt: null },
      reason: 'OK',
    };
    document.getElementById('popup-refresh-session')!.click();
    await vi.waitFor(() => {
      expect(pill.textContent).toContain('Connected to eticket.railway.gov.bd');
    });

    // Simulate runtime error during refresh
    sendMessage.mockRejectedValueOnce(new Error('extension context invalidated'));
    document.getElementById('popup-refresh-session')!.click();
    await vi.waitFor(() => {
      expect(pill.textContent).toContain('Disconnected');
      expect(hint.textContent).toContain('Could not inspect');
    });

    // Open official site & dashboard actions
    document.getElementById('popup-open-official')!.click();
    expect(sendMessage).toHaveBeenCalledWith({
      type: 'OPEN_OFFICIAL_SITE',
      url: 'https://eticket.railway.gov.bd/',
    });

    document.getElementById('popup-open-dashboard')!.click();
    await vi.waitFor(() => {
      expect(sendMessage).toHaveBeenCalledWith({ type: 'OPEN_DASHBOARD' });
      expect(closeWindow).toHaveBeenCalled();
    });
  });
});
