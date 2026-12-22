import type { RouteCellResult, SeatClass, TrainDefinition } from '../types/rail';
import { formatCellBadgeText, makePairKey, normalizeOrderedStations } from './matrixEngine';
import { formatStationLabel } from './trainCatalog';

const FORMULA_TRIGGER_REGEX = /^[=+\-@\t\r]/;

export function escapeCsvField(raw: string): string {
  const neutralized = FORMULA_TRIGGER_REGEX.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export interface MatrixExportInput {
  train: Pick<TrainDefinition, 'name' | 'number' | 'stations'>;
  dateOfJourney: string;
  seatClass: SeatClass;
  resultsMap: ReadonlyMap<string, RouteCellResult>;
}

function resolveCellExportValue(
  origin: string,
  destination: string,
  rowIdx: number,
  colIdx: number,
  seatClass: SeatClass,
  resultsMap: ReadonlyMap<string, RouteCellResult>,
): string {
  if (rowIdx >= colIdx) {
    return '—';
  }
  const cell = resultsMap.get(makePairKey(origin, destination));
  if (!cell) {
    return '—';
  }
  if (cell.error) {
    return `Error (${cell.error})`;
  }
  const info = cell.byClass[seatClass];
  return info ? formatCellBadgeText(info) : '—';
}

export function buildMatrixCsv(input: MatrixExportInput): string {
  const stations = normalizeOrderedStations(input.train.stations);
  if (stations.length < 2) {
    return '';
  }

  const lines: string[] = [];
  const headerCells = ['From \\ To', ...stations.map(formatStationLabel)].map(escapeCsvField);
  lines.push(headerCells.join(','));

  for (let rowIdx = 0; rowIdx < stations.length; rowIdx += 1) {
    const origin = stations[rowIdx]!;
    const rowCells: string[] = [escapeCsvField(formatStationLabel(origin))];

    for (let colIdx = 0; colIdx < stations.length; colIdx += 1) {
      const destination = stations[colIdx]!;
      const value = resolveCellExportValue(
        origin,
        destination,
        rowIdx,
        colIdx,
        input.seatClass,
        input.resultsMap,
      );
      rowCells.push(escapeCsvField(value));
    }

    lines.push(rowCells.join(','));
  }

  return lines.join('\r\n');
}

export function buildMatrixClipboardTsv(input: MatrixExportInput): string {
  const stations = normalizeOrderedStations(input.train.stations);
  if (stations.length < 2) {
    return '';
  }

  const sanitizeTab = (val: string) => {
    const clean = val.replace(/[\t\r\n]+/g, ' ').trim();
    return FORMULA_TRIGGER_REGEX.test(clean) ? `'${clean}` : clean;
  };

  const lines: string[] = [
    `${input.train.name} (${input.train.number}) • ${input.dateOfJourney} • ${input.seatClass}`,
    ['From \\ To', ...stations.map((s) => sanitizeTab(formatStationLabel(s)))].join('\t'),
  ];

  for (let rowIdx = 0; rowIdx < stations.length; rowIdx += 1) {
    const origin = stations[rowIdx]!;
    const rowCells: string[] = [sanitizeTab(formatStationLabel(origin))];

    for (let colIdx = 0; colIdx < stations.length; colIdx += 1) {
      const destination = stations[colIdx]!;
      const value = resolveCellExportValue(
        origin,
        destination,
        rowIdx,
        colIdx,
        input.seatClass,
        input.resultsMap,
      );
      rowCells.push(sanitizeTab(value));
    }

    lines.push(rowCells.join('\t'));
  }

  return lines.join('\n');
}

export function buildCsvFilename(
  trainNumber: string,
  dateOfJourney: string,
  seatClass: SeatClass,
): string {
  const safeTrain = trainNumber.trim().replace(/[^a-zA-Z0-9_-]/g, '') || 'train';
  const safeDate = dateOfJourney.trim().replace(/[^0-9-]/g, '') || 'date';
  const safeClass = seatClass.toLowerCase().replace(/[^a-z0-9_]/g, '');
  return `bd-rail-matrix-${safeTrain}-${safeDate}-${safeClass}.csv`;
}

export function triggerCsvDownload(
  csvContent: string,
  filename: string,
  doc: Document | null = globalThis.document ?? null,
  urlApi: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'> = URL,
): boolean {
  if (!csvContent || !doc?.body) {
    return false;
  }

  const blob = new Blob([`\uFEFF${csvContent}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const objectUrl = urlApi.createObjectURL(blob);

  try {
    const anchor = doc.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.style.display = 'none';
    doc.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    return true;
  } finally {
    urlApi.revokeObjectURL(objectUrl);
  }
}
