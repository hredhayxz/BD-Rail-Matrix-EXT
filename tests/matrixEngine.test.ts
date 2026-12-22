import { describe, expect, it } from 'vitest';
import type { RouteCellResult } from '../src/types/rail';
import {
  clampNonNegativeNumber,
  classifySeatAvailability,
  findSplitTicketSuggestions,
  formatCellBadgeText,
  generateForwardRoutePairs,
  makePairKey,
  normalizeOrderedStations,
  parseShohozTripsPayload,
} from '../src/utils/matrixEngine';

describe('Matrix Engine: Forward Pairs, Shohoz Payload Parser & Split-Ticket Solver', () => {
  it('normalizes station lists and strictly excludes self, duplicate, empty, and reverse pairs', () => {
    expect(normalizeOrderedStations([])).toEqual([]);
    expect(
      normalizeOrderedStations(['Dhaka', '  ', 'dhaka', 'Airport', null as unknown as string]),
    ).toEqual(['Dhaka', 'Airport']);

    // Impossible/degenerate route sizes
    expect(generateForwardRoutePairs([])).toEqual([]);
    expect(generateForwardRoutePairs(['Dhaka'])).toEqual([]);
    expect(generateForwardRoutePairs(['Dhaka', 'DHAKA', '   '])).toEqual([]);

    // 4 ordered stations -> 4 * 3 / 2 = 6 forward-only pairs
    const pairs = generateForwardRoutePairs(['Dhaka', 'Airport', 'Ishwardi', 'Khulna']);
    expect(pairs).toHaveLength(6);
    expect(pairs.map((p) => p.key)).toEqual([
      'Dhaka__Airport',
      'Dhaka__Ishwardi',
      'Dhaka__Khulna',
      'Airport__Ishwardi',
      'Airport__Khulna',
      'Ishwardi__Khulna',
    ]);

    for (const pair of pairs) {
      expect(pair.originIndex).toBeLessThan(pair.destinationIndex);
    }
  });

  it('clamps negative/NaN numbers, classifies availability tiers, and formats cell badges', () => {
    expect(clampNonNegativeNumber(42)).toBe(42);
    expect(clampNonNegativeNumber('340.50')).toBe(340.5);
    expect(clampNonNegativeNumber(-15)).toBe(0);
    expect(clampNonNegativeNumber('not-a-number')).toBe(0);
    expect(clampNonNegativeNumber(undefined)).toBe(0);

    expect(classifySeatAvailability(null)).toBe('na');
    expect(classifySeatAvailability(undefined)).toBe('na');
    expect(classifySeatAvailability(Number.NaN)).toBe('na');
    expect(classifySeatAvailability(42)).toBe('available');
    expect(classifySeatAvailability(10)).toBe('available');
    expect(classifySeatAvailability(9)).toBe('low');
    expect(classifySeatAvailability(1)).toBe('low');
    expect(classifySeatAvailability(0)).toBe('sold_out');
    expect(classifySeatAvailability(-8)).toBe('sold_out');

    expect(formatCellBadgeText(null)).toBe('—');
    expect(
      formatCellBadgeText({
        seatClass: 'S_CHAIR',
        seats: 42,
        onlineSeats: 42,
        offlineSeats: 0,
        fare: 340,
        vatAmount: 0,
      }),
    ).toBe('42 seats / ৳340');

    expect(
      formatCellBadgeText({
        seatClass: 'SNIGDHA',
        seats: 1,
        onlineSeats: 1,
        offlineSeats: 0,
        fare: 655,
        vatAmount: 55,
      }),
    ).toBe('1 seat / ৳655');

    // Negative seat counts and zero/negative fares clamp cleanly
    expect(
      formatCellBadgeText({
        seatClass: 'S_CHAIR',
        seats: -5,
        onlineSeats: -5,
        offlineSeats: 0,
        fare: -100,
        vatAmount: 0,
      }),
    ).toBe('0 seats / ৳0');
  });

  it('parses both nested seat_types (Schema A) and flat train entries (Schema B) without false train-number collisions', () => {
    const schemaAPayload = {
      data: {
        trains: [
          {
            // Should NOT match target "726" even though "1726" contains "726"
            trip_number: 'OTHER EXPRESS (1726)',
            seat_types: [
              {
                type: 'S_CHAIR',
                fare: '999.00',
                vat_amount: 0,
                seat_counts: { online: 99, offline: 0 },
              },
            ],
          },
          {
            trip_number: 'SUNDARBAN EXPRESS (726)',
            seat_types: [
              null,
              {
                type: 'UNSUPPORTED_CLASS',
                fare: '100',
                seat_counts: { online: 10, offline: 0 },
              },
              {
                type: 'S_CHAIR',
                fare: '340.00',
                vat_amount: 0,
                seat_counts: { online: 30, offline: 12 },
              },
              {
                type: 'SNIGDHA',
                fare: '600.00',
                vat_amount: '90.00',
                seat_counts: { online: -4, offline: 0 }, // negative clamps to 0
              },
              {
                type: 'AC_S',
                fare: '720',
                vat_amount: '108',
                total_seat_available: 7,
              },
            ],
          },
        ],
      },
    };

    const parsedA = parseShohozTripsPayload({
      payload: schemaAPayload,
      targetTrainNumber: '726',
      origin: 'Dhaka',
      destination: 'Poradaha',
      dateOfJourney: '2026-12-25',
      fetchedAt: 123456,
    });

    expect(parsedA.key).toBe('Dhaka__Poradaha');
    expect(parsedA.byClass.S_CHAIR).toEqual({
      seatClass: 'S_CHAIR',
      seats: 42,
      onlineSeats: 30,
      offlineSeats: 12,
      fare: 340,
      vatAmount: 0,
    });
    expect(parsedA.byClass.SNIGDHA?.seats).toBe(0);
    expect(parsedA.byClass.SNIGDHA?.fare).toBe(690);
    expect(parsedA.byClass.AC_S?.seats).toBe(7);
    expect(parsedA.byClass.AC_S?.fare).toBe(828);

    // Schema B: flat train_code + seat_class + total_seat_available
    const schemaBPayload = {
      trains: [
        {
          train_code: '753',
          train_name: 'SILKCITY EXPRESS',
          seat_class: 'S_CHAIR',
          fare: 340,
          vat_amount: 0,
          total_seat_available: 18,
        },
      ],
    };

    const parsedB = parseShohozTripsPayload({
      payload: schemaBPayload,
      targetTrainNumber: '753',
      origin: 'Dhaka',
      destination: 'Rajshahi',
      dateOfJourney: '2026-12-25',
      fromCache: true,
    });
    expect(parsedB.fromCache).toBe(true);
    expect(parsedB.byClass.S_CHAIR?.seats).toBe(18);
    expect(parsedB.byClass.S_CHAIR?.fare).toBe(340);

    // Malformed / non-object / empty target number payloads return empty byClass safely
    expect(
      parseShohozTripsPayload({
        payload: 'malformed-string',
        targetTrainNumber: '726',
        origin: 'Dhaka',
        destination: 'Khulna',
        dateOfJourney: '2026-12-25',
      }).byClass,
    ).toEqual({});

    expect(
      parseShohozTripsPayload({
        payload: schemaBPayload,
        targetTrainNumber: '   ',
        origin: 'Dhaka',
        destination: 'Rajshahi',
        dateOfJourney: '2026-12-25',
      }).byClass,
    ).toEqual({});
  });

  it('computes sorted 2-leg split-ticket suggestions and excludes sold-out, adjacent, or reverse legs', () => {
    const stations = ['Dhaka', 'Poradaha', 'Chuadanga', 'Jashore', 'Khulna'];
    const map = new Map<string, RouteCellResult>();

    const setLeg = (origin: string, destination: string, seats: number, fare: number) => {
      const key = makePairKey(origin, destination);
      map.set(key, {
        key,
        origin,
        destination,
        trainNumber: '726',
        dateOfJourney: '2026-12-25',
        fetchedAt: 1,
        fromCache: false,
        byClass: {
          S_CHAIR: {
            seatClass: 'S_CHAIR',
            seats,
            onlineSeats: seats,
            offlineSeats: 0,
            fare,
            vatAmount: 0,
          },
        },
      });
    };

    // Direct Dhaka -> Khulna is 0 seats (sold out), but split routes exist:
    setLeg('Dhaka', 'Khulna', 0, 625);
    // Split 1 via Poradaha: 28 seats + 14 seats => minSeats 14, totalFare 650
    setLeg('Dhaka', 'Poradaha', 28, 340);
    setLeg('Poradaha', 'Khulna', 14, 310);
    // Split 2 via Chuadanga: 14 seats + 25 seats => minSeats 14, totalFare 610 (cheaper tie-breaker!)
    setLeg('Dhaka', 'Chuadanga', 14, 390);
    setLeg('Chuadanga', 'Khulna', 25, 220);
    // Split 3 via Jashore: 0 seats + 53 seats => excluded because first leg is sold out
    setLeg('Dhaka', 'Jashore', 0, 560);
    setLeg('Jashore', 'Khulna', 53, 110);

    const suggestions = findSplitTicketSuggestions(stations, 'Dhaka', 'Khulna', 'S_CHAIR', map);

    expect(suggestions).toHaveLength(2);
    // Both have minSeats = 14, so cheaper totalFare (610 via Chuadanga) ranks first!
    expect(suggestions[0]?.viaStation).toBe('Chuadanga');
    expect(suggestions[0]?.minSeats).toBe(14);
    expect(suggestions[0]?.totalFare).toBe(610);
    expect(suggestions[1]?.viaStation).toBe('Poradaha');
    expect(suggestions[1]?.totalFare).toBe(650);

    // Higher minSeats ranks above lower minSeats
    setLeg('Dhaka', 'Poradaha', 30, 340);
    setLeg('Poradaha', 'Khulna', 22, 310);
    const reranked = findSplitTicketSuggestions(stations, 'Dhaka', 'Khulna', 'S_CHAIR', map);
    expect(reranked[0]?.viaStation).toBe('Poradaha');
    expect(reranked[0]?.minSeats).toBe(22);

    // Adjacent stations, unknown stations, and reverse pairs return []
    expect(findSplitTicketSuggestions(stations, 'Dhaka', 'Poradaha', 'S_CHAIR', map)).toEqual([]);
    expect(findSplitTicketSuggestions(stations, 'Khulna', 'Dhaka', 'S_CHAIR', map)).toEqual([]);
    expect(findSplitTicketSuggestions(stations, 'Unknown', 'Khulna', 'S_CHAIR', map)).toEqual([]);
  });
});
