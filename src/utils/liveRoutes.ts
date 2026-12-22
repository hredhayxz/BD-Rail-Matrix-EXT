import { API_QUEUE_CONFIG, isValidIsoDate } from '../config/apiConfig';
import { normalizeOrderedStations } from './matrixEngine';

export interface LiveTrainRouteResult {
  stations: string[];
  days: string[];
}

const routeCache = new Map<string, LiveTrainRouteResult>();

export function buildTrainRoutesUrl(): string {
  return new URL(API_QUEUE_CONFIG.trainRoutesPath, API_QUEUE_CONFIG.apiOrigin).toString();
}

export function clearLiveRouteCache(): void {
  routeCache.clear();
}

export async function fetchLiveTrainRoute(
  trainNumber: string,
  dateOfJourney: string,
  fetchFn: typeof fetch = (...args) => globalThis.fetch(...args),
): Promise<LiveTrainRouteResult | null> {
  const model = trainNumber.trim();
  if (!/^\d{2,5}$/.test(model) || !isValidIsoDate(dateOfJourney)) {
    return null;
  }

  const cacheKey = `${model}::${dateOfJourney}`;
  const cached = routeCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const response = await fetchFn(buildTrainRoutesUrl(), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        departure_date_time: dateOfJourney,
      }),
      credentials: 'omit',
    });

    if (!response.ok) {
      return null;
    }

    const payload = (await response.json()) as {
      data?: {
        days?: unknown;
        routes?: Array<{ city?: unknown }>;
      };
    };

    const rawRoutes = Array.isArray(payload?.data?.routes) ? payload.data.routes : [];
    const stations = normalizeOrderedStations(
      rawRoutes.map((stop) => (typeof stop?.city === 'string' ? stop.city : '')).filter(Boolean),
    );

    if (stations.length < 2) {
      return null;
    }

    const days = Array.isArray(payload?.data?.days)
      ? payload.data.days.filter((d): d is string => typeof d === 'string')
      : [];

    const result: LiveTrainRouteResult = { stations, days };
    routeCache.set(cacheKey, result);
    return result;
  } catch {
    return null;
  }
}
