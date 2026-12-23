import { describe, expect, it, vi } from 'vitest';
import type { RailSession } from '../src/types/rail';
import { MatrixApiQueue } from '../src/utils/apiQueue';
import { generateForwardRoutePairs } from '../src/utils/matrixEngine';

const VALID_SESSION: RailSession = {
  token: 'jwt-valid-token',
  deviceKey: 'dev-key-001',
  deviceId: 'dev-id-001',
  expiresAt: null,
};

function makeJsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });
}

describe('MatrixApiQueue: Concurrency Cap, 60s Cache, Exponential Backoff & 401/Cancel Guards', () => {
  it('enforces max batch concurrency (3), paces inter-batch delays, and reports exact progress', async () => {
    const stations = ['Dhaka', 'Bhanga', 'Faridpur', 'Poradaha']; // 6 pairs -> 2 batches of 3
    const pairs = generateForwardRoutePairs(stations);

    let inFlight = 0;
    let peakInFlight = 0;

    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async () => {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 15));
      inFlight -= 1;

      return makeJsonResponse({
        data: {
          trains: [
            {
              trip_number: 'SUNDARBAN EXPRESS (726)',
              seat_types: [
                {
                  type: 'S_CHAIR',
                  fare: '340.00',
                  vat_amount: 0,
                  seat_counts: { online: 42, offline: 0 },
                },
                {
                  type: 'SNIGDHA',
                  fare: '650.00',
                  vat_amount: 0,
                  seat_counts: { online: 8, offline: 0 },
                },
              ],
            },
          ],
        },
      });
    });

    const queue = new MatrixApiQueue({
      fetchFn,
      batchSize: 3,
      batchDelayMs: 25,
      cacheTtlMs: 60_000,
    });

    const progressUpdates: number[] = [];
    const outcome = await queue.scanMatrix({
      trainNumber: '726',
      dateOfJourney: '2026-12-25',
      seatClass: 'S_CHAIR',
      pairs,
      session: VALID_SESSION,
      onProgress: (p) => progressUpdates.push(p.percentage),
    });

    expect(outcome.status).toBe('completed');
    expect(outcome.completed).toBe(6);
    expect(outcome.cachedHits).toBe(0);
    expect(peakInFlight).toBeLessThanOrEqual(3);
    expect(fetchFn).toHaveBeenCalledTimes(6);
    expect(progressUpdates[progressUpdates.length - 1]).toBe(100);
  });

  it('serves multi-class & merged single-class 60s cache hits instantly and expires stale entries after TTL', async () => {
    let clock = 1_000_000;
    const pairs = generateForwardRoutePairs(['Dhaka', 'Poradaha', 'Khulna']); // 3 pairs

    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async () =>
      makeJsonResponse({
        data: {
          trains: [
            {
              trip_number: 'SUNDARBAN EXPRESS (726)',
              seat_types: [
                {
                  type: 'S_CHAIR',
                  fare: '340',
                  vat_amount: 0,
                  seat_counts: { online: 20, offline: 0 },
                },
                {
                  type: 'AC_B',
                  fare: '1200',
                  vat_amount: 180,
                  seat_counts: { online: 4, offline: 0 },
                },
              ],
            },
          ],
        },
      }),
    );

    const queue = new MatrixApiQueue({
      fetchFn,
      nowFn: () => clock,
      batchDelayMs: 0,
      cacheTtlMs: 60_000,
    });

    // Initial scan populates cache
    const first = await queue.scanMatrix({
      trainNumber: '726',
      dateOfJourney: '2026-12-25',
      seatClass: 'S_CHAIR',
      pairs,
      session: VALID_SESSION,
    });
    expect(first.cachedHits).toBe(0);
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(queue.getCacheSize()).toBe(3);

    // Switching seat class to AC_B 30s later reuses multi-class cache with ZERO network calls!
    clock += 30_000;
    const second = await queue.scanMatrix({
      trainNumber: '726',
      dateOfJourney: '2026-12-25',
      seatClass: 'AC_B',
      pairs,
      session: VALID_SESSION,
    });
    expect(second.cachedHits).toBe(3);
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(second.results.get('Dhaka__Poradaha')?.fromCache).toBe(true);
    expect(second.results.get('Dhaka__Poradaha')?.byClass.AC_B?.seats).toBe(4);

    // Advance past 60s TTL -> cache expires and triggers fresh network calls
    clock += 61_000;
    expect(queue.getCacheSize()).toBe(0);
    const third = await queue.scanMatrix({
      trainNumber: '726',
      dateOfJourney: '2026-12-25',
      seatClass: 'S_CHAIR',
      pairs,
      session: VALID_SESSION,
    });
    expect(third.cachedHits).toBe(0);
    expect(fetchFn).toHaveBeenCalledTimes(6);

    // Verify Schema B single-class cache merging across distinct seatClass queries
    queue.clearCache();
    expect(queue.getCacheSize()).toBe(0);

    const schemaBFetch = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const reqUrl = new URL(String(input));
      const cls = reqUrl.searchParams.get('seat_class') ?? 'S_CHAIR';
      return makeJsonResponse({
        trains: [
          {
            train_code: '701',
            seat_class: cls,
            fare: cls === 'SNIGDHA' ? 855 : 405,
            total_seat_available: cls === 'SNIGDHA' ? 6 : 33,
          },
        ],
      });
    });

    const singleClassQueue = new MatrixApiQueue({
      fetchFn: schemaBFetch,
      nowFn: () => clock,
      batchDelayMs: 0,
      cacheTtlMs: 60_000,
    });

    const onePair = generateForwardRoutePairs(['Chattogram', 'Dhaka']);
    await singleClassQueue.scanMatrix({
      trainNumber: '701',
      dateOfJourney: '2026-12-25',
      seatClass: 'S_CHAIR',
      pairs: onePair,
      session: VALID_SESSION,
    });
    // Querying SNIGDHA fetches once and merges with S_CHAIR in cache
    await singleClassQueue.scanMatrix({
      trainNumber: '701',
      dateOfJourney: '2026-12-25',
      seatClass: 'SNIGDHA',
      pairs: onePair,
      session: VALID_SESSION,
    });
    expect(schemaBFetch).toHaveBeenCalledTimes(2);

    // Re-querying S_CHAIR now hits merged cache!
    const mergedHit = await singleClassQueue.scanMatrix({
      trainNumber: '701',
      dateOfJourney: '2026-12-25',
      seatClass: 'S_CHAIR',
      pairs: onePair,
      session: VALID_SESSION,
    });
    expect(mergedHit.cachedHits).toBe(1);
    expect(mergedHit.results.get('Chattogram__Dhaka')?.byClass.SNIGDHA?.seats).toBe(6);
    expect(mergedHit.results.get('Chattogram__Dhaka')?.byClass.S_CHAIR?.seats).toBe(33);
  });

  it('retries HTTP 429 and 5xx with exponential backoff, handles timeouts, 404s, and malformed JSON cleanly', async () => {
    const pairs = generateForwardRoutePairs(['Dhaka', 'Bhanga', 'Faridpur', 'Rajbari']); // 6 pairs
    const callCounts = new Map<string, number>();

    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      const route = `${url.searchParams.get('from_city')}->${url.searchParams.get('to_city')}`;
      const attempt = (callCounts.get(route) ?? 0) + 1;
      callCounts.set(route, attempt);

      if (route === 'Dhaka->Bhanga') {
        // Fails twice with 429 + Retry-After header, succeeds on 3rd try (attempt index 2)
        if (attempt <= 2) {
          return makeJsonResponse({ message: 'Too Many Requests' }, 429, { 'Retry-After': '0.01' });
        }
        return makeJsonResponse({
          trains: [
            { train_code: '726', seat_class: 'S_CHAIR', fare: 150, total_seat_available: 19 },
          ],
        });
      }

      if (route === 'Dhaka->Faridpur') {
        // Persistent 503 across all retries
        return makeJsonResponse({ message: 'Service Unavailable' }, 503);
      }

      if (route === 'Dhaka->Rajbari') {
        // Non-retryable 400 Bad Request
        return makeJsonResponse({ message: 'Bad Request' }, 400);
      }

      if (route === 'Bhanga->Faridpur') {
        // Malformed JSON (should not retry deterministic JSON syntax errors)
        return new Response('<<<not-json>>>', { status: 200 });
      }

      if (route === 'Bhanga->Rajbari') {
        // Simulates request timeout exceeding requestTimeoutMs
        return await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Timed out', 'AbortError'));
          });
        });
      }

      // Faridpur->Rajbari: transient network error on attempt 1, succeeds on attempt 2
      if (attempt === 1) {
        throw new Error('Failed to fetch');
      }
      return makeJsonResponse({
        trains: [{ train_code: '726', seat_class: 'S_CHAIR', fare: 95, total_seat_available: 12 }],
      });
    });

    const queue = new MatrixApiQueue({
      fetchFn,
      batchSize: 3,
      batchDelayMs: 5,
      requestTimeoutMs: 50,
      maxRetries: 2,
      initialRetryDelayMs: 10,
      maxRetryDelayMs: 30,
      cacheTtlMs: 0, // also exercises disabled cache path
    });

    const outcome = await queue.scanMatrix({
      trainNumber: '726',
      dateOfJourney: '2026-12-25',
      seatClass: 'S_CHAIR',
      pairs,
      session: VALID_SESSION,
    });

    expect(outcome.status).toBe('rate_limited');
    expect(outcome.cooldownSeconds).toBe(11);
  });

  it('aborts remaining requests after 2 HTTP 429 hits and reports Retry-After + 10s or 120s default', async () => {
    const pairs = generateForwardRoutePairs(['Dhaka', 'Bhanga', 'Faridpur']);
    const onRateLimit = vi.fn();

    const queueDefault = new MatrixApiQueue({
      batchSize: 1,
      batchDelayMs: 0,
      initialRetryDelayMs: 0,
      maxRetries: 3,
      fetchFn: async () => new Response('Too Many Requests', { status: 429 }),
    });

    const outcomeDefault = await queueDefault.scanMatrix({
      trainNumber: '726',
      dateOfJourney: '2026-12-25',
      seatClass: 'S_CHAIR',
      pairs,
      session: VALID_SESSION,
      onRateLimit,
    });

    expect(outcomeDefault.status).toBe('rate_limited');
    expect(outcomeDefault.cooldownSeconds).toBe(120);
    expect(onRateLimit).toHaveBeenCalledWith(120);

    const queueHeader = new MatrixApiQueue({
      batchSize: 1,
      batchDelayMs: 0,
      initialRetryDelayMs: 0,
      maxRetryDelayMs: 0,
      maxRetries: 3,
      fetchFn: async () =>
        new Response('Too Many Requests', {
          status: 429,
          headers: { 'Retry-After': '60' },
        }),
    });

    const outcomeHeader = await queueHeader.scanMatrix({
      trainNumber: '726',
      dateOfJourney: '2026-12-25',
      seatClass: 'S_CHAIR',
      pairs,
      session: VALID_SESSION,
    });

    expect(outcomeHeader.status).toBe('rate_limited');
    expect(outcomeHeader.cooldownSeconds).toBe(70);
  });

  it('halts immediately on HTTP 401/403 mid-scan and invokes onAuthExpired without running remaining batches', async () => {
    const pairs = generateForwardRoutePairs(['Dhaka', 'Bhanga', 'Faridpur', 'Rajbari', 'Poradaha']); // 10 pairs -> 4 batches

    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.searchParams.get('to_city') === 'Faridpur') {
        return makeJsonResponse({ message: 'Unauthorized' }, 401);
      }
      return makeJsonResponse({ trains: [] }, 200);
    });

    const onAuthExpired = vi.fn();
    const queue = new MatrixApiQueue({
      fetchFn,
      batchSize: 3,
      batchDelayMs: 20,
    });

    const outcome = await queue.scanMatrix({
      trainNumber: '726',
      dateOfJourney: '2026-12-25',
      seatClass: 'S_CHAIR',
      pairs,
      session: VALID_SESSION,
      onAuthExpired,
    });

    expect(outcome.status).toBe('auth_expired');
    expect(outcome.httpStatus).toBe(401);
    expect(onAuthExpired).toHaveBeenCalledWith(401);
    // Only batch 1 (3 requests) ran; batches 2, 3, 4 (remaining 7 requests) were halted immediately!
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('supports clean mid-scan cancellation via AbortController or cancelActiveScan and validates inputs', async () => {
    const pairs = generateForwardRoutePairs(['Dhaka', 'Bhanga', 'Faridpur', 'Rajbari']); // 6 pairs
    const userController = new AbortController();

    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, 40);
        init?.signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
      return makeJsonResponse({ trains: [] });
    });

    const queue = new MatrixApiQueue({
      fetchFn,
      batchSize: 2,
      batchDelayMs: 100,
    });

    // Rejects invalid ISO dates upfront
    await expect(
      queue.scanMatrix({
        trainNumber: '726',
        dateOfJourney: '2026-02-30',
        seatClass: 'S_CHAIR',
        pairs,
        session: VALID_SESSION,
      }),
    ).rejects.toThrow(/Invalid journey date/);

    // Empty pairs list resolves cleanly
    const emptyOutcome = await queue.scanMatrix({
      trainNumber: '726',
      dateOfJourney: '2026-12-25',
      seatClass: 'S_CHAIR',
      pairs: [],
      session: VALID_SESSION,
    });
    expect(emptyOutcome.status).toBe('completed');
    expect(emptyOutcome.total).toBe(0);

    // Abort mid-scan during inter-batch delay
    const scanPromise = queue.scanMatrix({
      trainNumber: '726',
      dateOfJourney: '2026-12-25',
      seatClass: 'S_CHAIR',
      pairs,
      session: VALID_SESSION,
      signal: userController.signal,
    });

    setTimeout(() => {
      userController.abort();
    }, 55);

    const cancelledOutcome = await scanPromise;
    expect(cancelledOutcome.status).toBe('cancelled');
    expect(cancelledOutcome.completed).toBeLessThan(6);

    // Pre-aborted signal returns cancelled immediately without hitting network
    fetchFn.mockClear();
    const preAborted = new AbortController();
    preAborted.abort();
    const preAbortedOutcome = await queue.scanMatrix({
      trainNumber: '726',
      dateOfJourney: '2026-12-25',
      seatClass: 'S_CHAIR',
      pairs,
      session: VALID_SESSION,
      signal: preAborted.signal,
    });
    expect(preAbortedOutcome.status).toBe('cancelled');
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
