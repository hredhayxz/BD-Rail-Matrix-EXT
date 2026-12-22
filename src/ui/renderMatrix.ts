import type { AvailabilityTier, RouteCellResult, SeatClass } from '../types/rail';
import {
  classifySeatAvailability,
  formatCellBadgeText,
  makePairKey,
  normalizeOrderedStations,
} from '../utils/matrixEngine';
import { formatStationLabel } from '../utils/trainCatalog';

export interface MatrixCellClickPayload {
  pairKey: string;
  origin: string;
  destination: string;
}

export interface RenderMatrixOptions {
  container: HTMLElement;
  stations: readonly string[];
  seatClass: SeatClass;
  onCellSelect?: (payload: MatrixCellClickPayload) => void;
}

export interface MatrixTableController {
  readonly pairCount: number;
  getCellElement(pairKey: string): HTMLTableCellElement | undefined;
  markAllPendingLoading(): void;
  updateCell(pairKey: string, result: RouteCellResult | undefined, seatClass: SeatClass): void;
  applyResultsMap(results: ReadonlyMap<string, RouteCellResult>, seatClass: SeatClass): void;
}

const BASE_FORWARD_CELL_CLASS =
  'border-b border-r border-slate-200/80 dark:border-slate-800 px-3 py-2.5 text-center text-xs font-semibold whitespace-nowrap transition-colors select-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-inset focus:ring-emerald-500';

const TIER_CLASSES: Record<AvailabilityTier, string> = {
  available:
    'bg-emerald-500/12 hover:bg-emerald-500/22 text-emerald-800 dark:bg-emerald-500/18 dark:hover:bg-emerald-500/28 dark:text-emerald-300',
  low: 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 dark:text-amber-300',
  sold_out:
    'bg-rose-500/12 hover:bg-rose-500/22 text-rose-700 dark:bg-rose-500/18 dark:hover:bg-rose-500/28 dark:text-rose-300',
  loading: 'bg-slate-50 dark:bg-slate-900/50 text-slate-400 dark:text-slate-500 animate-pulse',
  error: 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400',
  na: 'bg-white hover:bg-slate-50 text-slate-400 dark:bg-[#111827] dark:hover:bg-slate-800/60 dark:text-slate-500',
};

function applyCellPresentation(
  cell: HTMLTableCellElement,
  tier: AvailabilityTier,
  text: string,
  tooltip: string,
): void {
  cell.className = `${BASE_FORWARD_CELL_CLASS} ${TIER_CLASSES[tier]}`;
  cell.dataset.tier = tier;
  cell.textContent = text;
  cell.title = tooltip;
}

export function createLegendBar(doc: Document): HTMLElement {
  const wrap = doc.createElement('div');
  wrap.className =
    'mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400';
  wrap.setAttribute('aria-label', 'Seat availability legend');

  const label = doc.createElement('span');
  label.className = 'font-medium text-slate-500 dark:text-slate-400';
  label.textContent = 'Legend:';
  wrap.appendChild(label);

  const items: Array<{ swatchClass: string; text: string }> = [
    { swatchClass: 'bg-emerald-500', text: 'Available (10+ seats)' },
    { swatchClass: 'bg-amber-400', text: 'Low Seats (<10)' },
    { swatchClass: 'bg-rose-500', text: 'Sold Out (0)' },
    { swatchClass: 'bg-slate-300 dark:bg-slate-600', text: 'N/A' },
  ];

  for (const item of items) {
    const entry = doc.createElement('span');
    entry.className = 'inline-flex items-center gap-1.5';

    const dot = doc.createElement('span');
    dot.className = `inline-block h-3.5 w-3.5 rounded-sm ${item.swatchClass}`;

    const caption = doc.createElement('span');
    caption.textContent = item.text;

    entry.append(dot, caption);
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
    const emptyMsg = doc.createElement('div');
    emptyMsg.className =
      'rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400';
    emptyMsg.textContent =
      'Select an intercity train with at least two stations to view its route matrix.';
    container.appendChild(emptyMsg);

    return {
      pairCount: 0,
      getCellElement: () => undefined,
      markAllPendingLoading: () => undefined,
      updateCell: () => undefined,
      applyResultsMap: () => undefined,
    };
  }

  const fragment = doc.createDocumentFragment();

  const scrollViewport = doc.createElement('div');
  scrollViewport.className =
    'overflow-auto max-h-[68vh] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]';

  const table = doc.createElement('table');
  table.className = 'w-full border-separate border-spacing-0 text-xs';
  table.setAttribute('role', 'grid');

  // Sticky Destination Top Header Row
  const thead = doc.createElement('thead');
  const headRow = doc.createElement('tr');

  const cornerTh = doc.createElement('th');
  cornerTh.scope = 'col';
  cornerTh.className =
    'sticky top-0 left-0 z-30 border-b border-r border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#161F30] px-3.5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400';
  cornerTh.textContent = 'From \\ To';
  headRow.appendChild(cornerTh);

  for (const dest of stations) {
    const th = doc.createElement('th');
    th.scope = 'col';
    th.className =
      'sticky top-0 z-20 border-b border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#161F30] px-3.5 py-2.5 text-center font-semibold whitespace-nowrap text-slate-800 dark:text-slate-100';
    th.textContent = formatStationLabel(dest);
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);

  // Matrix Body Rows with Sticky Left Origin Column
  const tbody = doc.createElement('tbody');
  const tbodyFragment = doc.createDocumentFragment();

  for (let rowIdx = 0; rowIdx < stations.length; rowIdx += 1) {
    const origin = stations[rowIdx]!;
    const tr = doc.createElement('tr');

    const originTh = doc.createElement('th');
    originTh.scope = 'row';
    originTh.className =
      'sticky left-0 z-10 border-b border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#161F30] px-3.5 py-2.5 text-left font-semibold whitespace-nowrap text-slate-800 dark:text-slate-100';
    originTh.textContent = formatStationLabel(origin);
    tr.appendChild(originTh);

    for (let colIdx = 0; colIdx < stations.length; colIdx += 1) {
      const destination = stations[colIdx]!;
      const td = doc.createElement('td');

      if (rowIdx >= colIdx) {
        const isDiagonal = rowIdx === colIdx;
        td.className = isDiagonal
          ? 'border-b border-r border-slate-200/80 dark:border-slate-800 bg-slate-200/70 dark:bg-slate-800/80 px-3 py-2.5 text-center text-xs text-slate-400 dark:text-slate-500 select-none'
          : 'border-b border-r border-slate-200/80 dark:border-slate-800 bg-slate-100/75 dark:bg-slate-900/65 px-3 py-2.5 text-center text-xs text-slate-400 dark:text-slate-600 select-none';
        td.dataset.tier = 'na';
        td.textContent = '—';
        td.setAttribute('aria-disabled', 'true');
      } else {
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
          `${formatStationLabel(origin)} → ${formatStationLabel(destination)} (click Scan Matrix)`,
        );
        cellMap.set(pairKey, td);
      }

      tr.appendChild(td);
    }

    tbodyFragment.appendChild(tr);
  }

  tbody.appendChild(tbodyFragment);
  table.append(thead, tbody);

  // Single delegated event listener on tbody for zero-overhead click & keyboard interaction
  if (onCellSelect) {
    const triggerFromEvent = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) {
        return;
      }
      const cell = target.closest<HTMLTableCellElement>('td[data-pair]');
      if (!cell?.dataset.pair || !cell.dataset.origin || !cell.dataset.destination) {
        return;
      }
      onCellSelect({
        pairKey: cell.dataset.pair,
        origin: cell.dataset.origin,
        destination: cell.dataset.destination,
      });
    };

    tbody.addEventListener('click', (event) => {
      triggerFromEvent(event.target);
    });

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
    if (!cell) {
      return;
    }
    const routeTitle = `${formatStationLabel(cell.dataset.origin ?? '')} → ${formatStationLabel(cell.dataset.destination ?? '')}`;

    if (!result) {
      applyCellPresentation(cell, 'na', '—', `${routeTitle} • Not scanned yet`);
      return;
    }

    if (result.error) {
      applyCellPresentation(cell, 'error', 'Error', `${routeTitle} • ${result.error}`);
      return;
    }

    const classInfo = result.byClass[seatClass];
    if (!classInfo) {
      applyCellPresentation(
        cell,
        'na',
        '—',
        `${routeTitle} • ${seatClass} not offered on this segment`,
      );
      return;
    }

    const tier = classifySeatAvailability(classInfo.seats);
    const badgeText = formatCellBadgeText(classInfo);
    applyCellPresentation(
      cell,
      tier,
      badgeText,
      `${routeTitle} • ${seatClass}: ${badgeText} (click for split-ticket options)`,
    );
  };

  return {
    pairCount: cellMap.size,
    getCellElement: (pairKey: string) => cellMap.get(pairKey),
    markAllPendingLoading: () => {
      for (const cell of cellMap.values()) {
        const routeTitle = `${formatStationLabel(cell.dataset.origin ?? '')} → ${formatStationLabel(cell.dataset.destination ?? '')}`;
        applyCellPresentation(cell, 'loading', '…', `${routeTitle} • Scanning…`);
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
