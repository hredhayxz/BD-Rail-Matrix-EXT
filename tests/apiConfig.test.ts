import { describe, expect, it } from 'vitest';
import {
  API_HEADER_KEYS,
  API_QUEUE_CONFIG,
  OFFICIAL_PORTAL_CONFIG,
  buildAuthHeaders,
  buildOfficialBookingUrl,
  buildSearchTripsUrl,
  formatApiJourneyDate,
  formatDisplayDate,
  getTomorrowIsoDate,
  isSeatClass,
  isValidIsoDate,
} from '../src/config/apiConfig';
import type { SeatClass } from '../src/types/rail';

describe('API Configuration, URL Builders & Date Validation', () => {
  it('enforces exact rate-limit, cache TTL, and batch sizing constants', () => {
    expect(API_QUEUE_CONFIG.batchSize).toBe(1);
    expect(API_QUEUE_CONFIG.batchDelayMs).toBe(1_100);
    expect(API_QUEUE_CONFIG.cacheTtlMs).toBe(60_000);
    expect(API_QUEUE_CONFIG.maxRetries).toBe(3);
    expect(API_QUEUE_CONFIG.lowSeatThreshold).toBe(10);
    expect(API_QUEUE_CONFIG.maxAdvanceDays).toBe(7);
    expect(OFFICIAL_PORTAL_CONFIG.homeUrl).toBe('https://eticket.railway.gov.bd/');
    expect(OFFICIAL_PORTAL_CONFIG.repoSlug).toBe('BD-Rail-Matrix-EXT');
    expect(OFFICIAL_PORTAL_CONFIG.developerGithubUrl).toBe('https://github.com/hredhayxz');
    expect(OFFICIAL_PORTAL_CONFIG.developerLinkedinUrl).toBe(
      'https://www.linkedin.com/in/hredhayxz/',
    );
  });

  it('validates seat classes accurately for valid and invalid values', () => {
    expect(isSeatClass('S_CHAIR')).toBe(true);
    expect(isSeatClass('SNIGDHA')).toBe(true);
    expect(isSeatClass('F_BERTH')).toBe(true);
    expect(isSeatClass('AC_B')).toBe(true);
    expect(isSeatClass('AC_S')).toBe(true);

    expect(isSeatClass('SHOVAN')).toBe(true);
    expect(isSeatClass('SHULOV')).toBe(true);
    expect(isSeatClass('AC_CHAIR')).toBe(true);
    expect(isSeatClass('F_SEAT')).toBe(true);
    expect(isSeatClass('F_CHAIR')).toBe(true);
    expect(isSeatClass('INVALID_CLASS')).toBe(false);
    expect(isSeatClass('')).toBe(false);
    expect(isSeatClass(null)).toBe(false);
    expect(isSeatClass(123)).toBe(false);
  });

  it('validates real calendar ISO dates and rejects impossible or malformed dates', () => {
    expect(isValidIsoDate('2026-12-25')).toBe(true);
    expect(isValidIsoDate('2024-02-29')).toBe(true); // valid leap year
    expect(isValidIsoDate('2028-02-29')).toBe(true);

    expect(isValidIsoDate('2026-02-29')).toBe(false); // non-leap year
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('2026-04-31')).toBe(false);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(isValidIsoDate('2026-00-10')).toBe(false);
    expect(isValidIsoDate('1999-12-31')).toBe(false);
    expect(isValidIsoDate('25-12-2026')).toBe(false);
    expect(isValidIsoDate('')).toBe(false);
  });

  it('computes tomorrow ISO date cleanly across month and year boundaries', () => {
    expect(getTomorrowIsoDate(new Date(2026, 11, 24))).toBe('2026-12-25');
    expect(getTomorrowIsoDate(new Date(2026, 11, 31))).toBe('2027-01-01');
    expect(getTomorrowIsoDate(new Date(2026, 1, 28))).toBe('2026-03-01');
    expect(getTomorrowIsoDate(new Date(2024, 1, 28))).toBe('2024-02-29');
    expect(isValidIsoDate(getTomorrowIsoDate())).toBe(true);
  });

  it('formats API journey dates (DD-MMM-YYYY) and human-readable display dates', () => {
    expect(formatApiJourneyDate('2026-12-25')).toBe('25-Dec-2026');
    expect(formatApiJourneyDate('2026-01-05')).toBe('05-Jan-2026');
    expect(() => formatApiJourneyDate('2026-02-30')).toThrow(/Invalid ISO journey date/);

    expect(formatDisplayDate('2026-12-25')).toBe('25 Dec 2026');
    expect(formatDisplayDate('2026-01-05')).toBe('5 Jan 2026');
    expect(formatDisplayDate('invalid-date')).toBe('invalid-date');
  });

  it('builds strictly encoded search-trips-v2 URLs and rejects invalid inputs', () => {
    const url = buildSearchTripsUrl({
      origin: ' Dhaka ',
      destination: 'Biman_Bandar',
      dateOfJourney: '2026-12-25',
      seatClass: 'S_CHAIR',
    });
    expect(url).toBe(
      'https://railspaapi.shohoz.com/v1.0/web/bookings/search-trips-v2?from_city=Dhaka&to_city=Biman_Bandar&date_of_journey=25-Dec-2026&seat_class=S_CHAIR',
    );

    expect(() =>
      buildSearchTripsUrl({
        origin: '   ',
        destination: 'Khulna',
        dateOfJourney: '2026-12-25',
        seatClass: 'S_CHAIR',
      }),
    ).toThrow(/must be non-empty/);

    expect(() =>
      buildSearchTripsUrl({
        origin: 'Dhaka',
        destination: 'dhaka',
        dateOfJourney: '2026-12-25',
        seatClass: 'S_CHAIR',
      }),
    ).toThrow(/must be distinct/);

    expect(() =>
      buildSearchTripsUrl({
        origin: 'Dhaka',
        destination: 'Khulna',
        dateOfJourney: '2026-12-25',
        seatClass: 'INVALID' as SeatClass,
      }),
    ).toThrow(/Unsupported seat class/);
  });

  it('builds direct official booking links and falls back safely to official home URL', () => {
    expect(buildOfficialBookingUrl()).toBe('https://eticket.railway.gov.bd/');
    expect(
      buildOfficialBookingUrl({ origin: 'Dhaka', destination: 'Khulna', dateOfJourney: 'bad' }),
    ).toBe('https://eticket.railway.gov.bd/');

    const validLink = buildOfficialBookingUrl({
      origin: 'Dhaka',
      destination: 'Khulna',
      dateOfJourney: '2026-12-25',
      seatClass: 'SNIGDHA',
    });
    expect(validLink).toBe(
      'https://eticket.railway.gov.bd/booking/train/search?fromcity=Dhaka&tocity=Khulna&doj=25-Dec-2026&class=SNIGDHA',
    );

    const fallbackClassLink = buildOfficialBookingUrl({
      origin: 'Dhaka',
      destination: 'Khulna',
      dateOfJourney: '2026-12-25',
    });
    expect(fallbackClassLink).toContain('class=S_CHAIR');
  });

  it('constructs normalized authentication headers and rejects missing credentials', () => {
    const headersFromRaw = buildAuthHeaders({
      token: 'eyJhbGciOiJIUzI1NiJ9.payload.sig',
      deviceKey: 'dev-key-123',
      deviceId: 'uuid-456',
      expiresAt: null,
    });
    expect(headersFromRaw).toEqual({
      [API_HEADER_KEYS.authorization]: 'Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
      [API_HEADER_KEYS.deviceKey]: 'dev-key-123',
      [API_HEADER_KEYS.deviceId]: 'uuid-456',
      [API_HEADER_KEYS.accept]: 'application/json',
    });

    const headersFromPrefixed = buildAuthHeaders({
      token: '  bearer   eyJhbGciOiJIUzI1NiJ9.payload.sig  ',
      deviceKey: ' dev-key-123 ',
      deviceId: ' uuid-456 ',
      expiresAt: 1999999999000,
    });
    expect(headersFromPrefixed[API_HEADER_KEYS.authorization]).toBe(
      'Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
    );

    expect(() =>
      buildAuthHeaders({
        token: '',
        deviceKey: 'dev-key',
        deviceId: 'dev-id',
        expiresAt: null,
      }),
    ).toThrow(/Incomplete rail session headers/);
  });
});
