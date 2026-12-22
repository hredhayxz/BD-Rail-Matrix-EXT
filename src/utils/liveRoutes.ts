import { API_QUEUE_CONFIG, isValidIsoDate } from '../config/apiConfig';
import { normalizeOrderedStations } from './matrixEngine';

export interface StationTimeInfo {
  arrivalTime?: string;
  departureTime?: string;
}

export interface LiveTrainRouteResult {
  stations: string[];
  days: string[];
  stationTimes?: Record<string, StationTimeInfo>;
}

function cleanTimeLabel(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.replace(/\s*BST\s*$/i, '').trim();
  return trimmed ? trimmed : undefined;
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

    const stationTimes: Record<string, StationTimeInfo> = {};
    for (const stop of rawRoutes as Array<{
      city?: unknown;
      arrival_time?: unknown;
      departure_time?: unknown;
    }>) {
      if (typeof stop?.city !== 'string') continue;
      const key = stop.city.trim();
      if (!key) continue;
      const arrivalTime = cleanTimeLabel(stop.arrival_time);
      const departureTime = cleanTimeLabel(stop.departure_time);
      if (arrivalTime || departureTime) {
        stationTimes[key] = {
          ...(arrivalTime ? { arrivalTime } : {}),
          ...(departureTime ? { departureTime } : {}),
        };
      }
    }

    const days = Array.isArray(payload?.data?.days)
      ? payload.data.days.filter((d): d is string => typeof d === 'string')
      : [];

    const result: LiveTrainRouteResult = { stations, days, stationTimes };
    routeCache.set(cacheKey, result);
    return result;
  } catch {
    return null;
  }
}
