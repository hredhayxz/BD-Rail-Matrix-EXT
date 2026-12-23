import {
  API_QUEUE_CONFIG,
  buildAuthHeaders,
  buildSearchTripsUrl,
  isValidIsoDate,
} from '../config/apiConfig';
import type { RailSession, RouteCellResult, RoutePair, SeatClass } from '../types/rail';
import { parseShohozTripsPayload } from './matrixEngine';

export interface QueueProgressSnapshot {
  completed: number;
  total: number;
  percentage: number;
  cachedHits: number;
}

export type ScanOutcomeStatus = 'completed' | 'cancelled' | 'auth_expired' | 'rate_limited';

export interface ScanMatrixOutcome {
  status: ScanOutcomeStatus;
  httpStatus?: 401 | 403;
  cooldownSeconds?: number;
  completed: number;
  total: number;
  cachedHits: number;
  results: Map<string, RouteCellResult>;
}

export interface MatrixQueueOptions {
  fetchFn?: typeof fetch;
  nowFn?: () => number;
  batchSize?: number;
  batchDelayMs?: number;
  cacheTtlMs?: number;
  requestTimeoutMs?: number;
  maxRetries?: number;
  initialRetryDelayMs?: number;
  maxRetryDelayMs?: number;
}

export interface ScanMatrixRequest {
  trainNumber: string;
  dateOfJourney: string;
  seatClass: SeatClass;
  pairs: readonly RoutePair[];
  session: RailSession;
  signal?: AbortSignal;
  bypassCache?: boolean;
  onCellUpdate?: (result: RouteCellResult, pair: RoutePair) => void;
  onProgress?: (progress: QueueProgressSnapshot) => void;
  onAuthExpired?: (httpStatus: 401 | 403) => void;
  onRateLimit?: (cooldownSeconds: number) => void;
}

interface CacheRecord {
  result: RouteCellResult;
  expiresAt: number;
  coversAllClasses: boolean;
  queriedClasses: Set<SeatClass>;
}

class AuthExpiredHttpError extends Error {
  public readonly httpStatus: 401 | 403;

  constructor(httpStatus: 401 | 403) {
    super(`Authentication rejected with HTTP ${httpStatus}`);
    this.name = 'AuthExpiredHttpError';
    this.httpStatus = httpStatus;
  }
}

class RateLimitExceededError extends Error {
  public readonly cooldownSeconds: number;

  constructor(cooldownSeconds: number) {
    super(`Rate limit exceeded; cooldown ${cooldownSeconds}s`);
    this.name = 'RateLimitExceededError';
    this.cooldownSeconds = cooldownSeconds;
  }
}

function computeRateLimitCooldownSeconds(retryAfterHeader: string | null): number {
  if (retryAfterHeader) {
    const parsed = Number(retryAfterHeader.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.ceil(parsed) + API_QUEUE_CONFIG.rateLimitBufferSec;
    }
  }
  return API_QUEUE_CONFIG.rateLimitDefaultCooldownSec;
}

function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  if (signal.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }

  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function payloadHasNestedSeatTypes(payload: unknown): boolean {
  if (typeof payload !== 'object' || payload === null) {
    return false;
  }
  const root = payload as Record<string, unknown>;
  const dataObj =
    typeof root.data === 'object' && root.data !== null
      ? (root.data as Record<string, unknown>)
      : root;
  if (!Array.isArray(dataObj.trains)) {
    return false;
  }
  return dataObj.trains.some(
    (train) =>
      typeof train === 'object' &&
      train !== null &&
      Array.isArray((train as Record<string, unknown>).seat_types),
  );
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

export class MatrixApiQueue {
  private readonly fetchFn: typeof fetch;
  private readonly nowFn: () => number;
  private readonly batchSize: number;
  private readonly batchDelayMs: number;
  private readonly cacheTtlMs: number;
  private readonly requestTimeoutMs: number;
  private readonly maxRetries: number;
  private readonly initialRetryDelayMs: number;
  private readonly maxRetryDelayMs: number;
  private readonly cache = new Map<string, CacheRecord>();
  private activeController: AbortController | null = null;

  constructor(options: MatrixQueueOptions = {}) {
    this.fetchFn = options.fetchFn ?? ((...args) => globalThis.fetch(...args));
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.batchSize = Math.max(1, options.batchSize ?? API_QUEUE_CONFIG.batchSize);
    this.batchDelayMs = Math.max(0, options.batchDelayMs ?? API_QUEUE_CONFIG.batchDelayMs);
    this.cacheTtlMs = Math.max(0, options.cacheTtlMs ?? API_QUEUE_CONFIG.cacheTtlMs);
    this.requestTimeoutMs = Math.max(
      50,
      options.requestTimeoutMs ?? API_QUEUE_CONFIG.requestTimeoutMs,
    );
    this.maxRetries = Math.max(0, options.maxRetries ?? API_QUEUE_CONFIG.maxRetries);
    this.initialRetryDelayMs = Math.max(
      0,
      options.initialRetryDelayMs ?? API_QUEUE_CONFIG.initialRetryDelayMs,
    );
    this.maxRetryDelayMs = Math.max(
      this.initialRetryDelayMs,
      options.maxRetryDelayMs ?? API_QUEUE_CONFIG.maxRetryDelayMs,
    );
  }

  public cancelActiveScan(): void {
    this.activeController?.abort();
    this.activeController = null;
  }

  public clearCache(): void {
    this.cache.clear();
  }

  public getCacheSize(): number {
    this.pruneExpiredCache();
    return this.cache.size;
  }

  private makeCacheKey(trainNumber: string, dateOfJourney: string, pairKey: string): string {
    return `${trainNumber.trim()}::${dateOfJourney}::${pairKey}`;
  }

  private pruneExpiredCache(): void {
    const now = this.nowFn();
    for (const [key, entry] of this.cache.entries()) {
      if (entry.expiresAt <= now) {
        this.cache.delete(key);
      }
    }
  }

  private readCachedPair(
    trainNumber: string,
    dateOfJourney: string,
    pairKey: string,
    seatClass: SeatClass,
  ): RouteCellResult | null {
    if (this.cacheTtlMs <= 0) {
      return null;
    }

    const cacheKey = this.makeCacheKey(trainNumber, dateOfJourney, pairKey);
    const entry = this.cache.get(cacheKey);
    if (!entry) {
      return null;
    }

    if (entry.expiresAt <= this.nowFn()) {
      this.cache.delete(cacheKey);
      return null;
    }

    if (!entry.coversAllClasses && !entry.queriedClasses.has(seatClass)) {
      return null;
    }

    return {
      ...entry.result,
      byClass: { ...entry.result.byClass },
      fromCache: true,
    };
  }

  private writeCachedPair(
    trainNumber: string,
    dateOfJourney: string,
    pairKey: string,
    seatClass: SeatClass,
    freshResult: RouteCellResult,
    coversAllClasses: boolean,
  ): void {
    if (this.cacheTtlMs <= 0) {
      return;
    }

    const now = this.nowFn();
    const cacheKey = this.makeCacheKey(trainNumber, dateOfJourney, pairKey);
    const existing = this.cache.get(cacheKey);

    if (existing && existing.expiresAt > now) {
      existing.result = {
        ...freshResult,
        byClass: {
          ...existing.result.byClass,
          ...freshResult.byClass,
        },
      };
      existing.coversAllClasses = existing.coversAllClasses || coversAllClasses;
      existing.queriedClasses.add(seatClass);
      existing.expiresAt = now + this.cacheTtlMs;
      return;
    }

    this.cache.set(cacheKey, {
      result: {
        ...freshResult,
        byClass: { ...freshResult.byClass },
      },
      expiresAt: now + this.cacheTtlMs,
      coversAllClasses,
      queriedClasses: new Set([seatClass]),
    });
  }

  private computeRetryDelayMs(attempt: number, retryAfterHeader: string | null): number {
    if (retryAfterHeader) {
      const parsedSeconds = Number(retryAfterHeader);
      if (Number.isFinite(parsedSeconds) && parsedSeconds > 0) {
        return Math.min(this.maxRetryDelayMs, Math.round(parsedSeconds * 1000));
      }
    }
    return Math.min(this.maxRetryDelayMs, this.initialRetryDelayMs * 2 ** attempt);
  }

  private async fetchSinglePairWithRetry(
    pair: RoutePair,
    trainNumber: string,
    dateOfJourney: string,
    seatClass: SeatClass,
    headers: Record<string, string>,
    scanSignal: AbortSignal,
    onRateLimitHit?: (retryAfterHeader: string | null) => void,
  ): Promise<RouteCellResult> {
    const url = buildSearchTripsUrl({
      origin: pair.origin,
      destination: pair.destination,
      dateOfJourney,
      seatClass,
    });

    let lastErrorMessage = 'Request failed';

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      if (scanSignal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const attemptController = new AbortController();
      let timedOut = false;
      const onParentAbort = () => attemptController.abort();
      scanSignal.addEventListener('abort', onParentAbort, { once: true });

      const timeoutId = setTimeout(() => {
        timedOut = true;
        attemptController.abort();
      }, this.requestTimeoutMs);

      try {
        const response = await this.fetchFn(url, {
          method: 'GET',
          headers,
          signal: attemptController.signal,
          credentials: 'omit',
          cache: 'no-store',
        });

        if (response.status === 401 || response.status === 403) {
          throw new AuthExpiredHttpError(response.status);
        }

        if (isRetryableStatus(response.status)) {
          lastErrorMessage = `HTTP ${response.status}`;
          if (response.status === 429) {
            onRateLimitHit?.(response.headers?.get?.('Retry-After') ?? null);
          }
          if (attempt < this.maxRetries) {
            const delayMs = this.computeRetryDelayMs(
              attempt,
              response.headers?.get?.('Retry-After') ?? null,
            );
            await abortableDelay(delayMs, scanSignal);
            continue;
          }
          return {
            key: pair.key,
            origin: pair.origin,
            destination: pair.destination,
            trainNumber,
            dateOfJourney,
            byClass: {},
            fetchedAt: this.nowFn(),
            fromCache: false,
            error: lastErrorMessage,
          };
        }

        if (!response.ok) {
          return {
            key: pair.key,
            origin: pair.origin,
            destination: pair.destination,
            trainNumber,
            dateOfJourney,
            byClass: {},
            fetchedAt: this.nowFn(),
            fromCache: false,
            error: `HTTP ${response.status}`,
          };
        }

        const payload: unknown = await response.json();
        const parsed = parseShohozTripsPayload({
          payload,
          targetTrainNumber: trainNumber,
          origin: pair.origin,
          destination: pair.destination,
          dateOfJourney,
          fromCache: false,
          fetchedAt: this.nowFn(),
        });

        this.writeCachedPair(
          trainNumber,
          dateOfJourney,
          pair.key,
          seatClass,
          parsed,
          payloadHasNestedSeatTypes(payload),
        );

        return parsed;
      } catch (err) {
        if (err instanceof AuthExpiredHttpError || err instanceof RateLimitExceededError) {
          throw err;
        }
        if (scanSignal.aborted && !timedOut) {
          throw new DOMException('Aborted', 'AbortError');
        }

        lastErrorMessage = timedOut
          ? 'Request timed out'
          : err instanceof SyntaxError
            ? 'Malformed JSON response'
            : err instanceof Error
              ? err.message
              : 'Network error';

        // Malformed JSON is deterministic for a 200 payload; only retry timeouts/network failures
        const shouldRetry = !(err instanceof SyntaxError) && attempt < this.maxRetries;
        if (shouldRetry) {
          const delayMs = this.computeRetryDelayMs(attempt, null);
          await abortableDelay(delayMs, scanSignal);
          continue;
        }

        return {
          key: pair.key,
          origin: pair.origin,
          destination: pair.destination,
          trainNumber,
          dateOfJourney,
          byClass: {},
          fetchedAt: this.nowFn(),
          fromCache: false,
          error: lastErrorMessage,
        };
      } finally {
        clearTimeout(timeoutId);
        scanSignal.removeEventListener('abort', onParentAbort);
      }
    }

    /* v8 ignore next 11 -- defensive fallback unreachable because loop returns on final attempt */
    return {
      key: pair.key,
      origin: pair.origin,
      destination: pair.destination,
      trainNumber,
      dateOfJourney,
      byClass: {},
      fetchedAt: this.nowFn(),
      fromCache: false,
      error: lastErrorMessage,
    };
  }

  public async scanMatrix(request: ScanMatrixRequest): Promise<ScanMatrixOutcome> {
    if (!isValidIsoDate(request.dateOfJourney)) {
      throw new Error(`Invalid journey date: "${request.dateOfJourney}"`);
    }

    const headers = buildAuthHeaders(request.session);

    // Abort any prior in-flight scan before starting a new one
    this.cancelActiveScan();
    const internalController = new AbortController();
    this.activeController = internalController;

    const onExternalAbort = () => internalController.abort();
    if (request.signal) {
      if (request.signal.aborted) {
        internalController.abort();
      } else {
        request.signal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    const total = request.pairs.length;
    const results = new Map<string, RouteCellResult>();
    let completed = 0;
    let cachedHits = 0;
    let rateLimitHits = 0;

    const handleRateLimitHit = (retryAfterHeader: string | null) => {
      rateLimitHits += 1;
      if (rateLimitHits >= API_QUEUE_CONFIG.rateLimitMaxHits) {
        throw new RateLimitExceededError(computeRateLimitCooldownSeconds(retryAfterHeader));
      }
    };

    const reportProgress = () => {
      const percentage = total === 0 ? 100 : Math.round((completed / total) * 100);
      request.onProgress?.({
        completed,
        total,
        percentage,
        cachedHits,
      });
    };

    try {
      if (total === 0) {
        reportProgress();
        return {
          status: internalController.signal.aborted ? 'cancelled' : 'completed',
          completed: 0,
          total: 0,
          cachedHits: 0,
          results,
        };
      }

      const pendingNetworkPairs: RoutePair[] = [];

      // Phase 1: Resolve valid 60-second in-memory cache hits immediately with zero latency
      if (!request.bypassCache) {
        for (const pair of request.pairs) {
          if (internalController.signal.aborted) {
            return {
              status: 'cancelled',
              completed,
              total,
              cachedHits,
              results,
            };
          }

          const cached = this.readCachedPair(
            request.trainNumber,
            request.dateOfJourney,
            pair.key,
            request.seatClass,
          );
          if (cached) {
            results.set(pair.key, cached);
            completed += 1;
            cachedHits += 1;
            request.onCellUpdate?.(cached, pair);
            reportProgress();
          } else {
            pendingNetworkPairs.push(pair);
          }
        }
      } else {
        pendingNetworkPairs.push(...request.pairs);
      }

      // Phase 2: Execute batched network requests (max 3 concurrent, 350ms inter-batch delay)
      for (let offset = 0; offset < pendingNetworkPairs.length; offset += this.batchSize) {
        if (internalController.signal.aborted) {
          return {
            status: 'cancelled',
            completed,
            total,
            cachedHits,
            results,
          };
        }

        const batch = pendingNetworkPairs.slice(offset, offset + this.batchSize);

        try {
          await Promise.all(
            batch.map(async (pair) => {
              const cell = await this.fetchSinglePairWithRetry(
                pair,
                request.trainNumber,
                request.dateOfJourney,
                request.seatClass,
                headers,
                internalController.signal,
                handleRateLimitHit,
              );
              results.set(pair.key, cell);
              completed += 1;
              request.onCellUpdate?.(cell, pair);
              reportProgress();
            }),
          );
        } catch (err) {
          if (err instanceof AuthExpiredHttpError) {
            internalController.abort();
            request.onAuthExpired?.(err.httpStatus);
            return {
              status: 'auth_expired',
              httpStatus: err.httpStatus,
              completed,
              total,
              cachedHits,
              results,
            };
          }

          if (err instanceof RateLimitExceededError) {
            internalController.abort();
            request.onRateLimit?.(err.cooldownSeconds);
            return {
              status: 'rate_limited',
              cooldownSeconds: err.cooldownSeconds,
              completed,
              total,
              cachedHits,
              results,
            };
          }

          if (internalController.signal.aborted) {
            return {
              status: 'cancelled',
              completed,
              total,
              cachedHits,
              results,
            };
          }

          throw err;
        }

        const hasMoreBatches = offset + this.batchSize < pendingNetworkPairs.length;
        if (hasMoreBatches && this.batchDelayMs > 0) {
          try {
            await abortableDelay(this.batchDelayMs, internalController.signal);
          } catch {
            return {
              status: 'cancelled',
              completed,
              total,
              cachedHits,
              results,
            };
          }
        }
      }

      return {
        status: internalController.signal.aborted ? 'cancelled' : 'completed',
        completed,
        total,
        cachedHits,
        results,
      };
    } finally {
      if (request.signal) {
        request.signal.removeEventListener('abort', onExternalAbort);
      }
      if (this.activeController === internalController) {
        this.activeController = null;
      }
    }
  }
}
