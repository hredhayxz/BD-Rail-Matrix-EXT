import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RouteCellResult, TrainDefinition } from '../src/types/rail';
import { renderMatrixGrid } from '../src/ui/renderMatrix';
import { renderSplitTicketModal } from '../src/ui/splitTicketModal';
import { makePairKey } from '../src/utils/matrixEngine';

const TEST_TRAIN: TrainDefinition = {
  id: 'sundarban-726',
  number: '726',
  name: 'Sundarban Express',
  origin: 'Dhaka',
  destination: 'Khulna',
  classes: ['S_CHAIR', 'SNIGDHA'],
  stations: ['Dhaka', 'Poradaha', 'Jashore', 'Khulna'],
};

describe('Sticky Matrix Grid Renderer & Split-Ticket Helper Panel', () => {
  beforeEach(() => {
    document.body.textContent = '';
  });

  it('handles empty or single-station trains gracefully without throwing', () => {
    const container = document.createElement('div');
    const controller = renderMatrixGrid({
      container,
      stations: ['Dhaka'],
      seatClass: 'S_CHAIR',
    });

    expect(controller.pairCount).toBe(0);
    expect(controller.getCellElement('Dhaka__Khulna')).toBeUndefined();
    controller.markAllPendingLoading();
    controller.updateCell('Dhaka__Khulna', undefined, 'S_CHAIR');
    controller.applyResultsMap(new Map(), 'S_CHAIR');
    expect(container.textContent).toContain('at least two stations');
  });

  it('renders dual-sticky headers, updates individual cells in-place via data-pair without re-rendering table, and handles click/keyboard selection', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const onCellSelect = vi.fn();

    const controller = renderMatrixGrid({
      container,
      stations: TEST_TRAIN.stations,
      seatClass: 'S_CHAIR',
      onCellSelect,
    });

    // 4 stations => 6 forward-only interactive cells
    expect(controller.pairCount).toBe(6);

    const tableElement = container.querySelector('table')!;
    const cornerHeader = tableElement.querySelector('thead th')!;
    expect(cornerHeader.className).toContain('sticky');
    expect(cornerHeader.className).toContain('top-0');
    expect(cornerHeader.className).toContain('left-0');

    const rowHeader = tableElement.querySelector('tbody th')!;
    expect(rowHeader.className).toContain('sticky');
    expect(rowHeader.className).toContain('left-0');

    // Keep direct reference to Dhaka__Poradaha cell to verify zero full-table DOM replacement
    const targetCell = controller.getCellElement('Dhaka__Poradaha')!;
    expect(targetCell).toBeDefined();
    expect(targetCell.dataset.tier).toBe('na');

    controller.markAllPendingLoading();
    expect(targetCell.dataset.tier).toBe('loading');
    expect(container.querySelector('table')).toBe(tableElement);

    // Update Available (10+), Low (<10), Sold Out (0), Error, and Missing Class states
    const availableCell: RouteCellResult = {
      key: 'Dhaka__Poradaha',
      origin: 'Dhaka',
      destination: 'Poradaha',
      trainNumber: '726',
      dateOfJourney: '2026-12-25',
      fetchedAt: 1,
      fromCache: false,
      byClass: {
        S_CHAIR: {
          seatClass: 'S_CHAIR',
          seats: 42,
          onlineSeats: 42,
          offlineSeats: 0,
          fare: 340,
          vatAmount: 0,
        },
      },
    };
    controller.updateCell('Dhaka__Poradaha', availableCell, 'S_CHAIR');
    expect(container.querySelector('td[data-pair="Dhaka__Poradaha"]')).toBe(targetCell);
    expect(targetCell.dataset.tier).toBe('available');
    expect(targetCell.textContent).toBe('42 seats / ৳340');

    // Missing SNIGDHA class on same cell updates cleanly to N/A
    controller.updateCell('Dhaka__Poradaha', availableCell, 'SNIGDHA');
    expect(targetCell.dataset.tier).toBe('na');
    expect(targetCell.textContent).toBe('—');

    // Low seats (<10) & Sold Out (0) & Error via applyResultsMap
    const map = new Map<string, RouteCellResult>();
    map.set('Dhaka__Poradaha', availableCell);
    map.set('Dhaka__Jashore', {
      ...availableCell,
      key: 'Dhaka__Jashore',
      destination: 'Jashore',
      byClass: {
        S_CHAIR: {
          seatClass: 'S_CHAIR',
          seats: 4,
          onlineSeats: 4,
          offlineSeats: 0,
          fare: 410,
          vatAmount: 0,
        },
      },
    });
    map.set('Dhaka__Khulna', {
      ...availableCell,
      key: 'Dhaka__Khulna',
      destination: 'Khulna',
      byClass: {
        S_CHAIR: {
          seatClass: 'S_CHAIR',
          seats: 0,
          onlineSeats: 0,
          offlineSeats: 0,
          fare: 625,
          vatAmount: 0,
        },
      },
    });
    map.set('Poradaha__Jashore', {
      ...availableCell,
      key: 'Poradaha__Jashore',
      origin: 'Poradaha',
      destination: 'Jashore',
      byClass: {},
      error: 'HTTP 503',
    });

    controller.applyResultsMap(map, 'S_CHAIR');
    expect(controller.getCellElement('Dhaka__Jashore')?.dataset.tier).toBe('low');
    expect(controller.getCellElement('Dhaka__Khulna')?.dataset.tier).toBe('sold_out');
    expect(controller.getCellElement('Poradaha__Jashore')?.dataset.tier).toBe('error');
    expect(controller.getCellElement('Jashore__Khulna')?.dataset.tier).toBe('na');

    // Unknown pairKey is safely ignored
    controller.updateCell('Unknown__Pair', availableCell, 'S_CHAIR');

    // Click and keyboard Enter/Space events trigger onCellSelect; diagonal cells do not
    targetCell.click();
    expect(onCellSelect).toHaveBeenCalledWith({
      pairKey: 'Dhaka__Poradaha',
      origin: 'Dhaka',
      destination: 'Poradaha',
    });

    targetCell.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onCellSelect).toHaveBeenCalledTimes(2);

    // Clicking a diagonal N/A cell does nothing
    const diagonalTd = tableElement.querySelector(
      'tbody td[aria-disabled="true"]',
    ) as HTMLTableCellElement;
    diagonalTd.click();
    expect(onCellSelect).toHaveBeenCalledTimes(2);
  });

  it('renders Split-Ticket Helper Modal with viable 2-leg combinations, official booking links, and Escape/backdrop close', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);

    const resultsMap = new Map<string, RouteCellResult>();
    const addResult = (origin: string, destination: string, seats: number, fare: number) => {
      const key = makePairKey(origin, destination);
      resultsMap.set(key, {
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

    addResult('Dhaka', 'Khulna', 0, 625);
    addResult('Dhaka', 'Poradaha', 18, 340);
    addResult('Poradaha', 'Khulna', 14, 310);

    const onClose = vi.fn();
    renderSplitTicketModal({
      host,
      train: TEST_TRAIN,
      origin: 'Dhaka',
      destination: 'Khulna',
      dateOfJourney: '2026-12-25',
      seatClass: 'S_CHAIR',
      resultsMap,
      onClose,
    });

    expect(document.getElementById('split-direct-summary')?.textContent).toBe('0 seats / ৳625');
    expect(host.textContent).toContain('Via Poradaha • up to 14 seats');
    expect(host.textContent).toContain('Combined ৳650');

    const links = Array.from(host.querySelectorAll('a'));
    expect(links.length).toBe(3); // Direct + Leg 1 + Leg 2
    expect(links[0]?.href).toContain('https://eticket.railway.gov.bd/booking/train/search');

    // Escape key closes modal cleanly
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(host.textContent).toBe('');
    expect(onClose).toHaveBeenCalledTimes(1);

    // Empty split-ticket state + backdrop click dismissal
    renderSplitTicketModal({
      host,
      train: TEST_TRAIN,
      origin: 'Dhaka',
      destination: 'Poradaha',
      dateOfJourney: '2026-12-25',
      seatClass: 'SNIGDHA',
      resultsMap: new Map(),
      onClose,
    });

    expect(document.getElementById('split-empty-state')).not.toBeNull();
    const backdrop = document.getElementById('split-ticket-backdrop')!;
    backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(host.textContent).toBe('');
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
