import { describe, expect, it, vi } from 'vitest';
import {
  getContentScriptIdentifier,
  handleContentSessionMessage,
  isOfficialPortalOrigin,
  registerContentMessageListener,
} from '../src/content';
import type { SessionStatusResponse } from '../src/types/rail';
import {
  type MinimalStorageReader,
  parseJwtExpiryMs,
  readSessionFromStorage,
  sanitizeStorageValue,
} from '../src/utils/sessionValidator';

function makeMockJwt(payload: Record<string, unknown>): string {
  const encode = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.signature123`;
}

function createMapStorage(entries: Record<string, string>): MinimalStorageReader {
  return {
    getItem(key: string): string | null {
      return Object.prototype.hasOwnProperty.call(entries, key) ? (entries[key] ?? null) : null;
    },
  };
}

describe('Content Script On-Demand Session Reader & Validator', () => {
  const NOW = 1_800_000_000_000;

  it('sanitizes quoted strings, nested JSON wrappers, invalid literals, and CRLF header injection attempts', () => {
    expect(sanitizeStorageValue(null)).toBeNull();
    expect(sanitizeStorageValue('   ')).toBeNull();
    expect(sanitizeStorageValue('null')).toBeNull();
    expect(sanitizeStorageValue('"undefined"')).toBeNull();
    expect(sanitizeStorageValue('"my-clean-token"')).toBe('my-clean-token');
    expect(sanitizeStorageValue('{"token":"nested-jwt-123"}')).toBe('nested-jwt-123');
    expect(sanitizeStorageValue('{"other":123}')).toBeNull();
    expect(sanitizeStorageValue('{malformed-json}')).toBeNull();
    expect(sanitizeStorageValue('token-with\r\ninjected-header: evil')).toBeNull();
    expect(sanitizeStorageValue('token-with\0null-byte')).toBeNull();
  });

  it('parses valid JWT exp claims and safely returns null for opaque or malformed tokens', () => {
    const validJwt = makeMockJwt({ sub: 'user-1', exp: 1_800_003_600 });
    expect(parseJwtExpiryMs(validJwt)).toBe(1_800_003_600_000);
    expect(parseJwtExpiryMs(`Bearer ${validJwt}`)).toBe(1_800_003_600_000);

    expect(parseJwtExpiryMs('opaque-token-without-dots')).toBeNull();
    expect(parseJwtExpiryMs('a.!!!not-base64!!!.c')).toBeNull();
    expect(parseJwtExpiryMs(`a.${Buffer.from('not-json').toString('base64url')}.c`)).toBeNull();
    expect(parseJwtExpiryMs(makeMockJwt({ sub: 'no-exp' }))).toBeNull();
    expect(parseJwtExpiryMs(makeMockJwt({ exp: -50 }))).toBeNull();

    // Cover missing global atob branch safely
    const originalAtob = globalThis.atob;
    vi.stubGlobal('atob', undefined);
    expect(parseJwtExpiryMs(validJwt)).toBeNull();
    vi.stubGlobal('atob', originalAtob);
  });

  it('reads a valid live session across primary and fallback storage keys', () => {
    const futureJwt = makeMockJwt({ exp: Math.floor((NOW + 600_000) / 1000) });
    const storage = createMapStorage({
      token: `"Bearer ${futureJwt}"`,
      ssdk: '"device-key-abc"',
      uudid: 'device-uudid-999',
    });

    const res = readSessionFromStorage(storage, NOW);
    expect(res.connected).toBe(true);
    expect(res.reason).toBe('OK');
    expect(res.session).toEqual({
      token: futureJwt,
      deviceKey: 'device-key-abc',
      deviceId: 'device-uudid-999',
      expiresAt: Math.floor((NOW + 600_000) / 1000) * 1000,
    });
  });

  it('rejects missing tokens, Bearer-only empty tokens, expired JWTs, missing device headers, and throwing storage', () => {
    expect(readSessionFromStorage(null, NOW)).toEqual({
      connected: false,
      session: null,
      reason: 'SCRIPT_ERROR',
    });

    expect(readSessionFromStorage(createMapStorage({}), NOW).reason).toBe('MISSING_TOKEN');
    expect(readSessionFromStorage(createMapStorage({ token: 'Bearer   ' }), NOW).reason).toBe(
      'MISSING_TOKEN',
    );

    const expiredJwt = makeMockJwt({ exp: Math.floor((NOW - 1_000) / 1000) });
    expect(
      readSessionFromStorage(
        createMapStorage({
          token: expiredJwt,
          'x-device-key': 'k',
          'x-device-id': 'id',
        }),
        NOW,
      ).reason,
    ).toBe('EXPIRED_TOKEN');

    const validJwt = makeMockJwt({ exp: Math.floor((NOW + 60_000) / 1000) });
    expect(
      readSessionFromStorage(createMapStorage({ token: validJwt, 'x-device-key': 'only-key' }), NOW)
        .reason,
    ).toBe('MISSING_DEVICE_HEADERS');

    const throwingStorage: MinimalStorageReader = {
      getItem() {
        throw new Error('SecurityError: storage blocked');
      },
    };
    expect(readSessionFromStorage(throwingStorage, NOW).reason).toBe('SCRIPT_ERROR');
  });

  it('responds only to GET_RAIL_SESSION on official origin and ignores untrusted origins or unrelated messages', () => {
    expect(getContentScriptIdentifier()).toBe('BD Rail Matrix:content');
    expect(isOfficialPortalOrigin('https://eticket.railway.gov.bd')).toBe(true);
    expect(isOfficialPortalOrigin('https://evil.example.com')).toBe(false);

    const sendResponse = vi.fn<(res: SessionStatusResponse) => void>();
    const storage = createMapStorage({
      token: 'opaque-valid-token',
      'x-device-key': 'dk-1',
      'x-device-id': 'di-1',
    });

    // Unrelated messages are ignored completely
    expect(
      handleContentSessionMessage(null, 'https://eticket.railway.gov.bd', storage, sendResponse),
    ).toBe(false);
    expect(
      handleContentSessionMessage(
        { type: 'OTHER_EVENT' },
        'https://eticket.railway.gov.bd',
        storage,
        sendResponse,
      ),
    ).toBe(false);
    expect(sendResponse).not.toHaveBeenCalled();

    // Untrusted origin must never receive session values
    handleContentSessionMessage(
      { type: 'GET_RAIL_SESSION' },
      'https://phishing.example.com',
      storage,
      sendResponse,
      NOW,
    );
    expect(sendResponse).toHaveBeenLastCalledWith({
      connected: false,
      session: null,
      reason: 'SCRIPT_ERROR',
    });

    // Official origin receives validated session
    handleContentSessionMessage(
      { type: 'GET_RAIL_SESSION' },
      'https://eticket.railway.gov.bd',
      storage,
      sendResponse,
      NOW,
    );
    expect(sendResponse).toHaveBeenLastCalledWith({
      connected: true,
      session: {
        token: 'opaque-valid-token',
        deviceKey: 'dk-1',
        deviceId: 'di-1',
        expiresAt: null,
      },
      reason: 'OK',
    });
  });

  it('registers chrome.runtime.onMessage listener safely and handles blocked localStorage', () => {
    expect(registerContentMessageListener(undefined, window)).toBe(false);

    let capturedListener:
      | ((
          msg: unknown,
          sender: chrome.runtime.MessageSender,
          sendResponse: (res: SessionStatusResponse) => void,
        ) => boolean)
      | null = null;

    const mockRuntime = {
      onMessage: {
        addListener: vi.fn((fn) => {
          capturedListener = fn;
        }),
      },
    } as unknown as typeof chrome.runtime;

    const mockWindow = {
      location: { origin: 'https://eticket.railway.gov.bd' },
      localStorage: createMapStorage({
        token: 'live-token',
        'x-device-key': 'live-key',
        'x-device-id': 'live-id',
      }),
    } as unknown as Window;

    expect(registerContentMessageListener(mockRuntime, mockWindow)).toBe(true);
    expect(capturedListener).not.toBeNull();

    const reply = vi.fn();
    capturedListener!({ type: 'GET_RAIL_SESSION' }, {} as chrome.runtime.MessageSender, reply);
    expect(reply).toHaveBeenCalledWith(
      expect.objectContaining({
        connected: true,
        reason: 'OK',
      }),
    );

    // Simulate sandboxed frame where accessing window.localStorage getter throws
    const blockedWindow = {
      location: { origin: 'https://eticket.railway.gov.bd' },
      get localStorage(): Storage {
        throw new Error('Access denied');
      },
    } as unknown as Window;

    registerContentMessageListener(mockRuntime, blockedWindow);
    const blockedReply = vi.fn();
    capturedListener!(
      { type: 'GET_RAIL_SESSION' },
      {} as chrome.runtime.MessageSender,
      blockedReply,
    );
    expect(blockedReply).toHaveBeenCalledWith({
      connected: false,
      session: null,
      reason: 'SCRIPT_ERROR',
    });
  });
});
