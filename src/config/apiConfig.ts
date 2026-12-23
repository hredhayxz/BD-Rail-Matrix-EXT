import { SEAT_CLASSES, type RailSession, type SeatClass } from '../types/rail';

export const OFFICIAL_PORTAL_CONFIG = Object.freeze({
  siteOrigin: 'https://eticket.railway.gov.bd',
  homeUrl: 'https://eticket.railway.gov.bd/',
  bookingSearchUrl: 'https://eticket.railway.gov.bd/booking/train/search',
  hostMatchPattern: 'https://eticket.railway.gov.bd/*',
  repoSlug: 'BD-Rail-Matrix-EXT',
  repoUrl: 'https://github.com/hredhayxz/BD-Rail-Matrix-EXT',
  developerName: 'Md Alhaz Mondal Hredhay',
  developerGithubUrl: 'https://github.com/hredhayxz',
  developerLinkedinUrl: 'https://www.linkedin.com/in/hredhayxz/',
});

export const API_HEADER_KEYS = Object.freeze({
  authorization: 'Authorization',
  deviceKey: 'x-device-key',
  deviceId: 'x-device-id',
  accept: 'Accept',
});

export const SESSION_STORAGE_KEYS = Object.freeze({
  tokenCandidates: ['token', 'access_token', 'auth_token', 'rail_token'] as readonly string[],
  deviceKeyCandidates: [
    'x-device-key',
    'ssdk',
    's_sdk',
    'device_key',
    'device-key',
    'deviceKey',
  ] as readonly string[],
  deviceIdCandidates: [
    'x-device-id',
    'uudid',
    'uuid',
    'device_id',
    'device-id',
    'deviceId',
  ] as readonly string[],
});

export const UI_STORAGE_KEYS = Object.freeze({
  theme: 'bd_rail_matrix_theme',
  selectedTrainId: 'bd_rail_matrix_train_id',
  selectedClass: 'bd_rail_matrix_seat_class',
});

export const API_QUEUE_CONFIG = Object.freeze({
  apiOrigin: 'https://railspaapi.shohoz.com',
  searchTripsPath: '/v1.0/web/bookings/search-trips-v2',
  trainRoutesPath: '/v1.0/web/train-routes',
  batchSize: 1,
  batchDelayMs: 1_100,
  cacheTtlMs: 60_000,
  requestTimeoutMs: 12_000,
  maxRetries: 3,
  initialRetryDelayMs: 2_500,
  maxRetryDelayMs: 10_000,
  lowSeatThreshold: 10,
  maxAdvanceDays: 10,
  rateLimitMaxHits: 2,
  rateLimitDefaultCooldownSec: 120,
  rateLimitBufferSec: 10,
});

const MONTH_ABBREVIATIONS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function isSeatClass(value: unknown): value is SeatClass {
  return typeof value === 'string' && (SEAT_CLASSES as readonly string[]).includes(value);
}

export function isValidIsoDate(isoDate: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = isoDate.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

export function getTomorrowIsoDate(referenceDate: Date = new Date()): string {
  const tomorrow = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() + 1,
  );
  const year = String(tomorrow.getFullYear());
  const month = String(tomorrow.getMonth() + 1).padStart(2, '0');
  const day = String(tomorrow.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatApiJourneyDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) {
    throw new Error(`Invalid ISO journey date: "${isoDate}"`);
  }
  const [yearStr, monthStr, dayStr] = isoDate.split('-');
  const monthLabel = MONTH_ABBREVIATIONS[Number(monthStr) - 1];
  return `${dayStr}-${monthLabel}-${yearStr}`;
}

export function formatDisplayDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) {
    return isoDate;
  }
  const [yearStr, monthStr, dayStr] = isoDate.split('-');
  const monthLabel = MONTH_ABBREVIATIONS[Number(monthStr) - 1];
  return `${String(Number(dayStr))} ${monthLabel} ${yearStr}`;
}

export interface SearchTripsQueryParams {
  origin: string;
  destination: string;
  dateOfJourney: string;
  seatClass: SeatClass;
}

export function buildSearchTripsUrl(params: SearchTripsQueryParams): string {
  const origin = params.origin.trim();
  const destination = params.destination.trim();
  if (!origin || !destination) {
    throw new Error('Origin and destination station names must be non-empty.');
  }
  if (origin.toLowerCase() === destination.toLowerCase()) {
    throw new Error('Origin and destination stations must be distinct.');
  }
  if (!isSeatClass(params.seatClass)) {
    throw new Error(`Unsupported seat class: "${String(params.seatClass)}"`);
  }

  const formattedDate = formatApiJourneyDate(params.dateOfJourney);
  const url = new URL(API_QUEUE_CONFIG.searchTripsPath, API_QUEUE_CONFIG.apiOrigin);
  url.searchParams.set('from_city', origin);
  url.searchParams.set('to_city', destination);
  url.searchParams.set('date_of_journey', formattedDate);
  url.searchParams.set('seat_class', params.seatClass);
  return url.toString();
}

export function buildOfficialBookingUrl(params?: Partial<SearchTripsQueryParams>): string {
  if (
    !params?.origin ||
    !params.destination ||
    !params.dateOfJourney ||
    !isValidIsoDate(params.dateOfJourney)
  ) {
    return OFFICIAL_PORTAL_CONFIG.homeUrl;
  }

  const seatClass =
    params.seatClass && isSeatClass(params.seatClass) ? params.seatClass : 'S_CHAIR';
  const url = new URL(OFFICIAL_PORTAL_CONFIG.bookingSearchUrl);
  url.searchParams.set('fromcity', params.origin.trim());
  url.searchParams.set('tocity', params.destination.trim());
  url.searchParams.set('doj', formatApiJourneyDate(params.dateOfJourney));
  url.searchParams.set('class', seatClass);
  return url.toString();
}

export function buildAuthHeaders(session: RailSession): Record<string, string> {
  const rawToken = session.token.trim();
  const deviceKey = session.deviceKey.trim();
  const deviceId = session.deviceId.trim();

  if (!rawToken || !deviceKey || !deviceId) {
    throw new Error(
      'Incomplete rail session headers: token, x-device-key, and x-device-id are required.',
    );
  }

  const bearerToken = /^Bearer\s+/i.test(rawToken)
    ? `Bearer ${rawToken.replace(/^Bearer\s+/i, '').trim()}`
    : `Bearer ${rawToken}`;

  return {
    [API_HEADER_KEYS.authorization]: bearerToken,
    [API_HEADER_KEYS.deviceKey]: deviceKey,
    [API_HEADER_KEYS.deviceId]: deviceId,
    [API_HEADER_KEYS.accept]: 'application/json',
  };
}
