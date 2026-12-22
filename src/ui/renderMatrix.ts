import type { AvailabilityTier, RouteCellResult, SeatClass } from '../types/rail';
import type { StationTimeInfo } from '../utils/liveRoutes';
import {
  classifySeatAvailability,
  formatCellBadgeText,
  makePairKey,
  normalizeOrderedStations,
} from '../utils/matrixEngine';
import { formatStationLabel } from '../utils/trainCatalog';
import { createEl } from './dom';

export interface MatrixCellClickPayload {
  pairKey: string;
  origin: string;
  destination: string;
}

export interface RenderMatrixOptions {
  container: HTMLElement;
  stations: readonly string[];
  seatClass: SeatClass;
  stationTimes?: Readonly<Record<string, StationTimeInfo>>;
  onCellSelect?: (payload: MatrixCellClickPayload) => void;
}

export interface MatrixTableController {
  readonly pairCount: number;
  getCellElement(pairKey: string): HTMLTableCellElement | undefined;
  markAllPendingLoading(): void;
  updateCell(pairKey: string, result: RouteCellResult | undefined, seatClass: SeatClass): void;
  applyResultsMap(results: ReadonlyMap<string, RouteCellResult>, seatClass: SeatClass): void;
}

function applyCellPresentation(
  cell: HTMLTableCellElement,
  tier: AvailabilityTier,
  text: string,
  tooltip: string,
): void {
  cell.className = `rm-cell rm-tier-${tier}`;
  cell.dataset.tier = tier;
  cell.textContent = text;
  cell.title = tooltip;
}

export function createLegendBar(doc: Document): HTMLElement {
  const wrap = createEl(
    doc,
    'div',
    'mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400',
  );
  wrap.setAttribute('aria-label', 'Seat availability legend');
  wrap.appendChild(
    createEl(doc, 'span', 'font-medium text-slate-500 dark:text-slate-400', 'Legend:'),
  );

  const items: Array<[string, string]> = [
    ['bg-emerald-500', 'Available (10+ seats)'],
    ['bg-amber-400', 'Low Seats (<10)'],
    ['bg-rose-500', 'Sold Out (0)'],
    ['bg-slate-300 dark:bg-slate-600', 'N/A'],
  ];

  for (const [swatch, text] of items) {
    const entry = createEl(doc, 'span', 'inline-flex items-center gap-1.5');
    entry.append(
      createEl(doc, 'span', `inline-block h-3.5 w-3.5 rounded-sm ${swatch}`),
      createEl(doc, 'span', undefined, text),
    );
    wrap.appendChild(entry);
  }

  return wrap;
}

export function renderMatrixGrid(options: RenderMatrixOptions): MatrixTableController {
  const { container, onCellSelect } = options;
  const doc = container.ownerDocument;
  const stations = normalizeOrderedStations(options.stations);
  const cellMap = new Map<string, HTMLTableCellElement>();

  container.textContent = '';

  if (stations.length < 2) {
    container.appendChild(
      createEl(
        doc,
        'div',
        'rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400',
        'Select an intercity train with at least two stations to view its route matrix.',
      ),
    );

    return {
      pairCount: 0,
      getCellElement: () => undefined,
      markAllPendingLoading: () => undefined,
      updateCell: () => undefined,
      applyResultsMap: () => undefined,
    };
  }

  const fragment = doc.createDocumentFragment();
  const scrollViewport = createEl(
    doc,
    'div',
    'overflow-auto max-h-[68vh] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]',
  );

  const table = createEl(doc, 'table', 'w-full border-separate border-spacing-0 text-xs');
  table.setAttribute('role', 'grid');

  const thead = createEl(doc, 'thead');
  const headRow = createEl(doc, 'tr');

  const cornerTh = createEl(doc, 'th', 'sticky top-0 left-0 rm-th-corner', 'From \\ To');
  cornerTh.scope = 'col';
  headRow.appendChild(cornerTh);

  // Skip index 0 as a destination column because no station can travel forward to the origin
  for (let colIdx = 1; colIdx < stations.length; colIdx += 1) {
    const dest = stations[colIdx]!;
    const th = createEl(doc, 'th', 'sticky top-0 rm-th-top');
    th.scope = 'col';
    th.appendChild(createEl(doc, 'div', undefined, formatStationLabel(dest)));
    const arrTime = options.stationTimes?.[dest]?.arrivalTime;
    if (arrTime) {
      th.appendChild(
        createEl(
          doc,
          'div',
          'text-[10px] font-normal text-slate-400 dark:text-slate-500 mt-0.5',
          `Arr ${arrTime}`,
        ),
      );
    }
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);

  const tbody = createEl(doc, 'tbody');
  const tbodyFragment = doc.createDocumentFragment();

  // Skip final station as an origin row because no station exists after the destination
  for (let rowIdx = 0; rowIdx < stations.length - 1; rowIdx += 1) {
    const origin = stations[rowIdx]!;
    const tr = createEl(doc, 'tr');

    const originTh = createEl(doc, 'th', 'sticky left-0 rm-th-left');
    originTh.scope = 'row';
    originTh.appendChild(createEl(doc, 'div', undefined, formatStationLabel(origin)));
    const depTime = options.stationTimes?.[origin]?.departureTime;
    if (depTime) {
      originTh.appendChild(
        createEl(
          doc,
          'div',
          'text-[10px] font-normal text-slate-400 dark:text-slate-500 mt-0.5',
          `Dep ${depTime}`,
        ),
      );
    }
    tr.appendChild(originTh);

    for (let colIdx = 1; colIdx < stations.length; colIdx += 1) {
      const destination = stations[colIdx]!;

      if (rowIdx >= colIdx) {
        const td = createEl(doc, 'td', rowIdx === colIdx ? 'rm-cell-diag' : 'rm-cell-lower', '✕');
        td.dataset.tier = 'na';
        td.setAttribute('aria-disabled', 'true');
        td.title = 'Invalid route (same station or reverse direction)';
        tr.appendChild(td);
      } else {
        const td = createEl(doc, 'td');
        const pairKey = makePairKey(origin, destination);
        td.dataset.pair = pairKey;
        td.dataset.origin = origin;
        td.dataset.destination = destination;
        td.tabIndex = 0;
        td.setAttribute('role', 'button');
        applyCellPresentation(
          td,
          'na',
          '—',
          `${formatStationLabel(origin)} → ${formatStationLabel(destination)}`,
        );
        cellMap.set(pairKey, td);
        tr.appendChild(td);
      }
    }

    tbodyFragment.appendChild(tr);
  }

  tbody.appendChild(tbodyFragment);
  table.append(thead, tbody);

  if (onCellSelect) {
    const triggerFromEvent = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return;
      const cell = target.closest<HTMLTableCellElement>('td[data-pair]');
      if (!cell?.dataset.pair || !cell.dataset.origin || !cell.dataset.destination) return;
      onCellSelect({
        pairKey: cell.dataset.pair,
        origin: cell.dataset.origin,
        destination: cell.dataset.destination,
      });
    };

    tbody.addEventListener('click', (event) => triggerFromEvent(event.target));
    tbody.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        triggerFromEvent(event.target);
      }
    });
  }

  scrollViewport.appendChild(table);
  fragment.append(scrollViewport, createLegendBar(doc));
  container.appendChild(fragment);

  const updateCell = (
    pairKey: string,
    result: RouteCellResult | undefined,
    seatClass: SeatClass,
  ) => {
    const cell = cellMap.get(pairKey);
    if (!cell) return;
    const routeTitle = `${formatStationLabel(cell.dataset.origin ?? '')} → ${formatStationLabel(cell.dataset.destination ?? '')}`;

    if (!result) {
      applyCellPresentation(cell, 'na', '—', `${routeTitle} • Not scanned`);
      return;
    }
    if (result.error) {
      applyCellPresentation(cell, 'error', 'Error', `${routeTitle} • ${result.error}`);
      return;
    }

    const classInfo = result.byClass[seatClass];
    if (!classInfo) {
      applyCellPresentation(cell, 'na', '—', `${routeTitle} • ${seatClass} N/A`);
      return;
    }

    const tier = classifySeatAvailability(classInfo.seats);
    const badgeText = formatCellBadgeText(classInfo);
    applyCellPresentation(cell, tier, badgeText, `${routeTitle} • ${seatClass}: ${badgeText}`);
  };

  return {
    pairCount: cellMap.size,
    getCellElement: (pairKey: string) => cellMap.get(pairKey),
    markAllPendingLoading: () => {
      for (const cell of cellMap.values()) {
        applyCellPresentation(cell, 'loading', '…', 'Scanning…');
      }
    },
    updateCell,
    applyResultsMap: (results: ReadonlyMap<string, RouteCellResult>, seatClass: SeatClass) => {
      for (const pairKey of cellMap.keys()) {
        updateCell(pairKey, results.get(pairKey), seatClass);
      }
    },
  };
}
