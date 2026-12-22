import { describe, expect, it } from 'vitest';
import type { SeatClass, TrainDefinition } from '../src/types/rail';
import {
  formatStationLabel,
  formatTrainOptionLabel,
  getAllTrains,
  getTrainByIdOrNumber,
  searchTrains,
  validateTrainDefinition,
} from '../src/utils/trainCatalog';

describe('Bangladesh Railway Intercity Train Catalog & Search Utilities', () => {
  it('validates every bundled intercity train without duplicate ids, numbers, or stations', () => {
    const trains = getAllTrains();
    expect(trains.length).toBeGreaterThanOrEqual(12);

    const seenIds = new Set<string>();
    const seenNumbers = new Set<string>();

    for (const train of trains) {
      const validation = validateTrainDefinition(train);
      expect(validation.errors).toEqual([]);
      expect(validation.valid).toBe(true);

      expect(seenIds.has(train.id)).toBe(false);
      expect(seenNumbers.has(train.number)).toBe(false);
      seenIds.add(train.id);
      seenNumbers.add(train.number);
    }

    // Verify mandatory trains required by project specification
    for (const requiredNo of ['726', '763', '753', '701', '787', '759']) {
      expect(getTrainByIdOrNumber(requiredNo)).toBeDefined();
    }
  });

  it('formats station codes and train selector labels accurately', () => {
    expect(formatStationLabel(' Biman_Bandar ')).toBe('Biman Bandar');
    expect(formatStationLabel('Darshana_Halt')).toBe('Darshana Halt');
    expect(formatStationLabel('Dhaka')).toBe('Dhaka');

    const sundarban = getTrainByIdOrNumber('726')!;
    expect(formatTrainOptionLabel(sundarban)).toBe('Sundarban Express (726) • Dhaka to Khulna');
  });

  it('retrieves trains by id or train number and returns undefined for empty/unknown queries', () => {
    expect(getTrainByIdOrNumber('sundarban-726')?.number).toBe('726');
    expect(getTrainByIdOrNumber('  753  ')?.name).toBe('Silkcity Express');
    expect(getTrainByIdOrNumber('')).toBeUndefined();
    expect(getTrainByIdOrNumber('   ')).toBeUndefined();
    expect(getTrainByIdOrNumber('9999')).toBeUndefined();
  });

  it('searches trains across name, number, id, raw station code, and spaced station label', () => {
    const all = getAllTrains();
    expect(searchTrains('')).toHaveLength(all.length);
    expect(searchTrains('   ')).toHaveLength(all.length);

    expect(searchTrains('726').map((t) => t.number)).toContain('726');
    expect(searchTrains('sonar bangla').map((t) => t.number)).toEqual(['787', '788']);
    expect(searchTrains('sundarban-725').map((t) => t.id)).toEqual(['sundarban-725']);
    expect(searchTrains('Darshana Halt').length).toBeGreaterThan(0);
    expect(searchTrains('Ishwardi Bypass').map((t) => t.number)).toContain('753');
    expect(searchTrains('nonexistent-station-xyz')).toEqual([]);
  });

  it('rejects malformed, single-station, duplicate-station, and mismatched origin/destination definitions', () => {
    const malformed: TrainDefinition = {
      id: '   ',
      number: 'AB',
      name: '',
      origin: 'Dhaka',
      destination: 'Khulna',
      classes: ['INVALID' as SeatClass],
      stations: ['Dhaka'],
    };
    const res1 = validateTrainDefinition(malformed);
    expect(res1.valid).toBe(false);
    expect(res1.errors).toContain('Train id must be non-empty.');
    expect(res1.errors).toContain('Invalid train number "AB".');
    expect(res1.errors).toContain('Train name must be non-empty.');
    expect(res1.errors).toContain('Train "   " must include at least 2 ordered stations.');
    expect(res1.errors).toContain('Train "   " must declare at least one supported SeatClass.');

    const duplicateAndMismatch: TrainDefinition = {
      id: 'bad-route',
      number: '899',
      name: 'Test Express',
      origin: 'Dhaka',
      destination: 'Khulna',
      classes: [],
      stations: ['Airport', '   ', 'Airport', 'Jashore'],
    };
    const res2 = validateTrainDefinition(duplicateAndMismatch);
    expect(res2.valid).toBe(false);
    expect(res2.errors).toContain('Train "bad-route" first station must match origin "Dhaka".');
    expect(res2.errors).toContain(
      'Train "bad-route" last station must match destination "Khulna".',
    );
    expect(res2.errors).toContain('Train "bad-route" contains an empty station entry.');
    expect(res2.errors).toContain('Train "bad-route" contains duplicate station "Airport".');
  });
});
