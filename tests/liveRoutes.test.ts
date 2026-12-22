import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildTrainRoutesUrl,
  clearLiveRouteCache,
  fetchLiveTrainRoute,
} from '../src/utils/liveRoutes';

describe('Live Train Routes Loader (Public Shohoz Endpoint)', () => {
  beforeEach(() => {
    clearLiveRouteCache();
  });

  it('builds the exact official train-routes URL', () => {
    expect(buildTrainRoutesUrl()).toBe('https://railspaapi.shohoz.com/v1.0/web/train-routes');
  });

  it('rejects invalid train numbers or malformed dates without hitting network', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    expect(await fetchLiveTrainRoute('abc', '2026-12-23', fetchFn)).toBeNull();
    expect(await fetchLiveTrainRoute('705', 'invalid-date', fetchFn)).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('fetches, normalizes, and caches ordered route stations from train-routes', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            days: ['Fri', 'Sat', 'Sun'],
            routes: [
              { city: 'Dhaka' },
              { city: 'Biman_Bandar' },
              { city: 'Biman_Bandar' },
              { city: 'Joydebpur' },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const first = await fetchLiveTrainRoute('705', '2026-12-23', fetchFn);
    expect(first).toEqual({
      days: ['Fri', 'Sat', 'Sun'],
      stations: ['Dhaka', 'Biman_Bandar', 'Joydebpur'],
      stationTimes: {},
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);

    // Second call hits in-memory cache with zero network requests
    const second = await fetchLiveTrainRoute('705', '2026-12-23', fetchFn);
    expect(second).toEqual(first);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('returns null safely on HTTP errors, empty routes, or network failures', async () => {
    const errorFetch = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 500 }));
    expect(await fetchLiveTrainRoute('705', '2026-12-23', errorFetch)).toBeNull();

    const emptyFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ data: { routes: [{ city: 'Dhaka' }] } }), { status: 200 }),
      );
    expect(await fetchLiveTrainRoute('706', '2026-12-23', emptyFetch)).toBeNull();

    const throwingFetch = vi.fn<typeof fetch>().mockRejectedValue(new Error('offline'));
    expect(await fetchLiveTrainRoute('793', '2026-12-23', throwingFetch)).toBeNull();
  });
});
