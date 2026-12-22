import { SESSION_STORAGE_KEYS } from '../config/apiConfig';
import type { SessionStatusResponse } from '../types/rail';

export interface MinimalStorageReader {
  getItem(key: string): string | null;
}

const INVALID_LITERALS = new Set(['null', 'undefined', 'false', 'nan', '']);
const HEADER_CONTROL_CHARS = /[\r\n\0]/;

export function sanitizeStorageValue(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') {
    return null;
  }

  let cleaned = raw.trim();
  if (!cleaned) {
    return null;
  }

  // Unwrap JSON-quoted strings stored in localStorage, e.g. '"eyJ..."'
  if (cleaned.length >= 2 && cleaned.startsWith('"') && cleaned.endsWith('"')) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  // If value is a serialized JSON object containing a nested token/key field, extract safely
  if (cleaned.startsWith('{') && cleaned.endsWith('}')) {
    try {
      const parsed = JSON.parse(cleaned) as Record<string, unknown>;
      const nestedCandidate =
        parsed.token ?? parsed.access_token ?? parsed.deviceKey ?? parsed.deviceId ?? null;
      if (typeof nestedCandidate === 'string') {
        cleaned = nestedCandidate.trim();
      } else {
        return null;
      }
    } catch {
      return null;
    }
  }

  if (INVALID_LITERALS.has(cleaned.toLowerCase())) {
    return null;
  }

  // Reject any value containing HTTP header injection control characters
  if (HEADER_CONTROL_CHARS.test(cleaned)) {
    return null;
  }

  return cleaned;
}

function decodeBase64Url(segment: string): string | null {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const paddingLength = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(paddingLength);

  try {
    if (typeof globalThis.atob === 'function') {
      return globalThis.atob(padded);
    }
    return null;
  } catch {
    return null;
  }
}

export function parseJwtExpiryMs(rawToken: string): number | null {
  const stripped = rawToken.replace(/^Bearer\s+/i, '').trim();
  const parts = stripped.split('.');
  if (parts.length !== 3 || !parts[1]) {
    return null;
  }

  const decoded = decodeBase64Url(parts[1]);
  if (!decoded) {
    return null;
  }

  try {
    const payload = JSON.parse(decoded) as { exp?: unknown };
    if (typeof payload.exp === 'number' && Number.isFinite(payload.exp) && payload.exp > 0) {
      return payload.exp * 1000;
    }
    return null;
  } catch {
    return null;
  }
}

function readFirstMatchingKey(
  storage: MinimalStorageReader,
  candidates: readonly string[],
): string | null {
  for (const key of candidates) {
    const sanitized = sanitizeStorageValue(storage.getItem(key));
    if (sanitized) {
      return sanitized;
    }
  }
  return null;
}

export function readSessionFromStorage(
  storage: MinimalStorageReader | null | undefined,
  nowMs: number = Date.now(),
): SessionStatusResponse {
  if (!storage) {
    return {
      connected: false,
      session: null,
      reason: 'SCRIPT_ERROR',
    };
  }

  try {
    const rawToken = readFirstMatchingKey(storage, SESSION_STORAGE_KEYS.tokenCandidates);
    if (!rawToken) {
      return {
        connected: false,
        session: null,
        reason: 'MISSING_TOKEN',
      };
    }

    const normalizedToken = rawToken.replace(/^Bearer(?:\s+|$)/i, '').trim();
    if (!normalizedToken) {
      return {
        connected: false,
        session: null,
        reason: 'MISSING_TOKEN',
      };
    }

    const expiresAt = parseJwtExpiryMs(normalizedToken);
    if (expiresAt !== null && expiresAt <= nowMs) {
      return {
        connected: false,
        session: null,
        reason: 'EXPIRED_TOKEN',
      };
    }

    const deviceKey = readFirstMatchingKey(storage, SESSION_STORAGE_KEYS.deviceKeyCandidates);
    const deviceId = readFirstMatchingKey(storage, SESSION_STORAGE_KEYS.deviceIdCandidates);

    if (!deviceKey || !deviceId) {
      return {
        connected: false,
        session: null,
        reason: 'MISSING_DEVICE_HEADERS',
      };
    }

    return {
      connected: true,
      session: {
        token: normalizedToken,
        deviceKey,
        deviceId,
        expiresAt,
      },
      reason: 'OK',
    };
  } catch {
    return {
      connected: false,
      session: null,
      reason: 'SCRIPT_ERROR',
    };
  }
}
