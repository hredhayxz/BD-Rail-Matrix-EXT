import { buildOfficialBookingUrl, formatDisplayDate } from '../config/apiConfig';
import type { RouteCellResult, SeatClass, TrainDefinition } from '../types/rail';
import {
  classifySeatAvailability,
  findSplitTicketSuggestions,
  formatCellBadgeText,
  makePairKey,
} from '../utils/matrixEngine';
import { formatStationLabel } from '../utils/trainCatalog';
import { createEl } from './dom';

export interface SplitTicketPanelContext {
  host: HTMLElement;
  train: TrainDefinition;
  origin: string;
  destination: string;
  dateOfJourney: string;
  seatClass: SeatClass;
  resultsMap: ReadonlyMap<string, RouteCellResult>;
  onClose?: () => void;
}

function createOfficialLink(
  doc: Document,
  label: string,
  href: string,
  primary = false,
): HTMLAnchorElement {
  const link = createEl(
    doc,
    'a',
    primary
      ? 'rm-btn-primary'
      : 'inline-flex items-center rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300',
    label,
  );
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

export function renderSplitTicketModal(context: SplitTicketPanelContext): () => void {
  const { host, train, origin, destination, dateOfJourney, seatClass, resultsMap, onClose } =
    context;
  const doc = host.ownerDocument;
  host.textContent = '';

  const backdrop = createEl(
    doc,
    'div',
    'fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-4',
  );
  backdrop.id = 'split-ticket-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  const panel = createEl(
    doc,
    'div',
    'rm-card w-full max-w-lg p-5 shadow-2xl text-slate-900 dark:text-slate-100',
  );

  const closeModal = () => {
    doc.removeEventListener('keydown', onKeyDown);
    host.textContent = '';
    onClose?.();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') closeModal();
  };
  doc.addEventListener('keydown', onKeyDown);
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) closeModal();
  });

  const header = createEl(
    doc,
    'div',
    'flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3.5',
  );
  const titleWrap = createEl(doc, 'div');
  titleWrap.append(
    createEl(
      doc,
      'h2',
      'text-base font-bold text-slate-900 dark:text-white',
      `${formatStationLabel(origin)} → ${formatStationLabel(destination)}`,
    ),
    createEl(
      doc,
      'p',
      'mt-0.5 text-xs text-slate-500 dark:text-slate-400',
      `${train.name} (${train.number}) • ${formatDisplayDate(dateOfJourney)} • ${seatClass}`,
    ),
  );

  const closeBtn = createEl(doc, 'button', 'rm-btn-secondary px-2.5 py-1', '✕ Close');
  closeBtn.type = 'button';
  closeBtn.id = 'split-ticket-close';
  closeBtn.addEventListener('click', closeModal);
  header.append(titleWrap, closeBtn);

  const directInfo = resultsMap.get(makePairKey(origin, destination))?.byClass[seatClass];
  const directTier = classifySeatAvailability(directInfo?.seats);

  const directCard = createEl(
    doc,
    'div',
    'mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-3.5',
  );
  const directStats = createEl(doc, 'div');
  const directValue = createEl(
    doc,
    'div',
    directTier === 'available'
      ? 'mt-0.5 text-sm font-bold text-emerald-700 dark:text-emerald-300'
      : directTier === 'low'
        ? 'mt-0.5 text-sm font-bold text-amber-700 dark:text-amber-300'
        : 'mt-0.5 text-sm font-bold text-rose-700 dark:text-rose-300',
    directInfo ? formatCellBadgeText(directInfo) : 'Not scanned / N/A',
  );
  directValue.id = 'split-direct-summary';
  directStats.append(
    createEl(
      doc,
      'div',
      'text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400',
      'Direct Route Status',
    ),
    directValue,
  );
  directCard.append(
    directStats,
    createOfficialLink(
      doc,
      'Buy Direct on Official Site ↗',
      buildOfficialBookingUrl({ origin, destination, dateOfJourney, seatClass }),
      true,
    ),
  );

  const splitSection = createEl(doc, 'div', 'mt-4');
  splitSection.appendChild(
    createEl(
      doc,
      'h3',
      'text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400',
      '2-Leg Split-Ticket Alternatives (Same Train)',
    ),
  );

  const suggestions = findSplitTicketSuggestions(
    train.stations,
    origin,
    destination,
    seatClass,
    resultsMap,
  );

  if (suggestions.length === 0) {
    const noneBox = createEl(
      doc,
      'p',
      'mt-2 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-3.5 text-xs text-slate-500 dark:text-slate-400',
      'No 2-leg split-ticket combinations with available seats on both segments were found in the scanned matrix.',
    );
    noneBox.id = 'split-empty-state';
    splitSection.appendChild(noneBox);
  } else {
    const list = createEl(doc, 'div', 'mt-2.5 flex max-h-60 flex-col gap-2.5 overflow-y-auto pr-1');

    for (const item of suggestions.slice(0, 5)) {
      const card = createEl(
        doc,
        'div',
        'rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-3 text-xs',
      );
      const topRow = createEl(doc, 'div', 'flex items-center justify-between gap-2 font-semibold');
      topRow.append(
        createEl(
          doc,
          'span',
          'text-slate-800 dark:text-slate-100',
          `Via ${formatStationLabel(item.viaStation)} • up to ${item.minSeats} ${item.minSeats === 1 ? 'seat' : 'seats'}`,
        ),
        createEl(
          doc,
          'span',
          'text-emerald-700 dark:text-emerald-300',
          `Combined ৳${item.totalFare}`,
        ),
      );

      const legsRow = createEl(
        doc,
        'div',
        'mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400',
      );
      const legLinks = createEl(doc, 'div', 'flex items-center gap-1.5');
      legLinks.append(
        createOfficialLink(
          doc,
          'Leg 1 ↗',
          buildOfficialBookingUrl({
            origin: item.firstLeg.origin,
            destination: item.firstLeg.destination,
            dateOfJourney,
            seatClass,
          }),
        ),
        createOfficialLink(
          doc,
          'Leg 2 ↗',
          buildOfficialBookingUrl({
            origin: item.secondLeg.origin,
            destination: item.secondLeg.destination,
            dateOfJourney,
            seatClass,
          }),
        ),
      );
      legsRow.append(
        createEl(
          doc,
          'span',
          undefined,
          `Leg 1: ${item.firstLeg.seats} seats (৳${item.firstLeg.fare}) • Leg 2: ${item.secondLeg.seats} seats (৳${item.secondLeg.fare})`,
        ),
        legLinks,
      );
      card.append(topRow, legsRow);
      list.appendChild(card);
    }
    splitSection.appendChild(list);
  }

  panel.append(header, directCard, splitSection);
  backdrop.appendChild(panel);
  host.appendChild(backdrop);

  return closeModal;
}
