import { describe, expect, it, vi } from 'vitest';
import type { RouteCellResult } from '../src/types/rail';
import {
  buildCsvFilename,
  buildMatrixClipboardTsv,
  buildMatrixCsv,
  escapeCsvField,
  triggerCsvDownload,
} from '../src/utils/csvExport';
import { makePairKey } from '../src/utils/matrixEngine';

describe('RFC-4180 CSV & Clipboard TSV Exporter with OWASP Formula Injection Guard', () => {
  it('escapes commas, quotes, newlines, and neutralizes spreadsheet formula triggers', () => {
    expect(escapeCsvField('Dhaka')).toBe('Dhaka');
    expect(escapeCsvField('—')).toBe('—'); // Em-dash is safe Unicode, not ASCII minus
    expect(escapeCsvField('42 seats / ৳340')).toBe('42 seats / ৳340');
    expect(escapeCsvField('Station, "Central"')).toBe('"Station, ""Central"""');
    expect(escapeCsvField('Line1\nLine2')).toBe('"Line1\nLine2"');

    // Formula injection vectors (=, +, -, @, \t, \r)
    expect(escapeCsvField("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvField('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
    expect(escapeCsvField('-10+20')).toBe("'-10+20");
    expect(escapeCsvField('@IMPORTXML("https://evil")')).toBe('"\'@IMPORTXML(""https://evil"")"');
  });

  it('builds complete Origin x Destination CSV and TSV matrices and handles <2 stations safely', () => {
    expect(
      buildMatrixCsv({
        train: { name: 'Single', number: '100', stations: ['Dhaka'] },
        dateOfJourney: '2026-12-25',
        seatClass: 'S_CHAIR',
        resultsMap: new Map(),
      }),
    ).toBe('');

    expect(
      buildMatrixClipboardTsv({
        train: { name: 'Single', number: '100', stations: [] },
        dateOfJourney: '2026-12-25',
        seatClass: 'S_CHAIR',
        resultsMap: new Map(),
      }),
    ).toBe('');

    const resultsMap = new Map<string, RouteCellResult>();
    resultsMap.set(makePairKey('Dhaka', 'Biman_Bandar'), {
      key: 'Dhaka__Biman_Bandar',
      origin: 'Dhaka',
      destination: 'Biman_Bandar',
      trainNumber: '753',
      dateOfJourney: '2026-12-25',
      fetchedAt: 1,
      fromCache: false,
      byClass: {
        S_CHAIR: {
          seatClass: 'S_CHAIR',
          seats: 42,
          onlineSeats: 42,
          offlineSeats: 0,
          fare: 50,
          vatAmount: 0,
        },
      },
    });
    resultsMap.set(makePairKey('Dhaka', 'Rajshahi'), {
      key: 'Dhaka__Rajshahi',
      origin: 'Dhaka',
      destination: 'Rajshahi',
      trainNumber: '753',
      dateOfJourney: '2026-12-25',
      fetchedAt: 1,
      fromCache: false,
      byClass: {},
      error: 'HTTP 503',
    });

    const csv = buildMatrixCsv({
      train: {
        name: 'Silkcity Express',
        number: '753',
        stations: ['Dhaka', 'Biman_Bandar', 'Rajshahi'],
      },
      dateOfJourney: '2026-12-25',
      seatClass: 'S_CHAIR',
      resultsMap,
    });

    const rows = csv.split('\r\n');
    expect(rows).toEqual([
      'From \\ To,Dhaka,Biman Bandar,Rajshahi',
      'Dhaka,—,42 seats / ৳50,Error (HTTP 503)',
      'Biman Bandar,—,—,—',
      'Rajshahi,—,—,—',
    ]);

    const tsv = buildMatrixClipboardTsv({
      train: {
        name: 'Silkcity Express',
        number: '753',
        stations: ['Dhaka', '=Evil_Station', 'Rajshahi'],
      },
      dateOfJourney: '2026-12-25',
      seatClass: 'S_CHAIR',
      resultsMap,
    });
    expect(tsv).toContain('Silkcity Express (753) • 2026-12-25 • S_CHAIR');
    expect(tsv).toContain("'=Evil Station");
  });

  it('generates sanitized filenames and triggers UTF-8 BOM Blob downloads cleanly', () => {
    expect(buildCsvFilename(' 726 ', '2026-12-25', 'S_CHAIR')).toBe(
      'bd-rail-matrix-726-2026-12-25-s_chair.csv',
    );
    expect(buildCsvFilename('../../../etc', 'bad/date', 'AC_B')).toBe(
      'bd-rail-matrix-etc-date-ac_b.csv',
    );
    expect(buildCsvFilename('***', '///', 'SNIGDHA')).toBe('bd-rail-matrix-train-date-snigdha.csv');

    expect(triggerCsvDownload('', 'file.csv', document)).toBe(false);
    expect(triggerCsvDownload('a,b', 'file.csv', null)).toBe(false);

    const createObjectURL = vi.fn().mockReturnValue('blob:mock-csv-url');
    const revokeObjectURL = vi.fn();
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    expect(
      triggerCsvDownload('From \\ To,Dhaka', 'matrix.csv', document, {
        createObjectURL,
        revokeObjectURL,
      }),
    ).toBe(true);

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-csv-url');
  });
});
