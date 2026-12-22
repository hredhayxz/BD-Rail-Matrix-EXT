import { buildOfficialBookingUrl, formatDisplayDate } from '../config/apiConfig';
import type { RouteCellResult, SeatClass, TrainDefinition } from '../types/rail';
import {
  classifySeatAvailability,
  findSplitTicketSuggestions,
  formatCellBadgeText,
  makePairKey,
} from '../utils/matrixEngine';
import { formatStationLabel } from '../utils/trainCatalog';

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

function createOfficialLinkButton(
  doc: Document,
  label: string,
  href: string,
  primary = false,
): HTMLAnchorElement {
  const link = doc.createElement('a');
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.className = primary
    ? 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors'
    : 'inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 transition-colors';
  link.textContent = label;
  return link;
}

export function renderSplitTicketModal(context: SplitTicketPanelContext): () => void {
  const { host, train, origin, destination, dateOfJourney, seatClass, resultsMap, onClose } =
    context;
  const doc = host.ownerDocument;
  host.textContent = '';

  const backdrop = doc.createElement('div');
  backdrop.id = 'split-ticket-backdrop';
  backdrop.className =
    'fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-4';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  const panel = doc.createElement('div');
  panel.className =
    'w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 shadow-2xl text-slate-900 dark:text-slate-100';

  const closeModal = () => {
    doc.removeEventListener('keydown', onKeyDown);
    host.textContent = '';
    onClose?.();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      closeModal();
    }
  };
  doc.addEventListener('keydown', onKeyDown);

  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) {
      closeModal();
    }
  });

  // Modal Header
  const header = doc.createElement('div');
  header.className =
    'flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3.5';

  const titleWrap = doc.createElement('div');
  const routeHeading = doc.createElement('h2');
  routeHeading.className = 'text-base font-bold text-slate-900 dark:text-white';
  routeHeading.textContent = `${formatStationLabel(origin)} → ${formatStationLabel(destination)}`;

  const metaSub = doc.createElement('p');
  metaSub.className = 'mt-0.5 text-xs text-slate-500 dark:text-slate-400';
  metaSub.textContent = `${train.name} (${train.number}) • ${formatDisplayDate(dateOfJourney)} • ${seatClass}`;

  titleWrap.append(routeHeading, metaSub);

  const closeBtn = doc.createElement('button');
  closeBtn.type = 'button';
  closeBtn.id = 'split-ticket-close';
  closeBtn.className =
    'rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer';
  closeBtn.textContent = '✕ Close';
  closeBtn.addEventListener('click', closeModal);

  header.append(titleWrap, closeBtn);

  // Direct Segment Summary Card
  const directCell = resultsMap.get(makePairKey(origin, destination));
  const directInfo = directCell?.byClass[seatClass];
  const directTier = classifySeatAvailability(directInfo?.seats);

  const directCard = doc.createElement('div');
  directCard.className =
    'mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-3.5';

  const directStats = doc.createElement('div');
  const directLabel = doc.createElement('div');
  directLabel.className =
    'text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400';
  directLabel.textContent = 'Direct Route Status';

  const directValue = doc.createElement('div');
  directValue.id = 'split-direct-summary';
  directValue.className =
    directTier === 'available'
      ? 'mt-0.5 text-sm font-bold text-emerald-700 dark:text-emerald-300'
      : directTier === 'low'
        ? 'mt-0.5 text-sm font-bold text-amber-700 dark:text-amber-300'
        : 'mt-0.5 text-sm font-bold text-rose-700 dark:text-rose-300';
  directValue.textContent = directInfo ? formatCellBadgeText(directInfo) : 'Not scanned / N/A';

  directStats.append(directLabel, directValue);

  const directOfficialUrl = buildOfficialBookingUrl({
    origin,
    destination,
    dateOfJourney,
    seatClass,
  });
  directCard.append(
    directStats,
    createOfficialLinkButton(doc, 'Buy Direct on Official Site ↗', directOfficialUrl, true),
  );

  // 2-Leg Split-Ticket Suggestions Section
  const splitSection = doc.createElement('div');
  splitSection.className = 'mt-4';

  const splitTitle = doc.createElement('h3');
  splitTitle.className =
    'text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400';
  splitTitle.textContent = '2-Leg Split-Ticket Alternatives (Same Train)';
  splitSection.appendChild(splitTitle);

  const suggestions = findSplitTicketSuggestions(
    train.stations,
    origin,
    destination,
    seatClass,
    resultsMap,
  );

  if (suggestions.length === 0) {
    const noneBox = doc.createElement('p');
    noneBox.id = 'split-empty-state';
    noneBox.className =
      'mt-2 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-3.5 text-xs text-slate-500 dark:text-slate-400';
    noneBox.textContent =
      'No 2-leg split-ticket combinations with available seats on both segments were found in the scanned matrix.';
    splitSection.appendChild(noneBox);
  } else {
    const list = doc.createElement('div');
    list.className = 'mt-2.5 flex max-h-60 flex-col gap-2.5 overflow-y-auto pr-1';

    for (const item of suggestions.slice(0, 5)) {
      const card = doc.createElement('div');
      card.className =
        'rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-3 text-xs';

      const topRow = doc.createElement('div');
      topRow.className = 'flex items-center justify-between gap-2 font-semibold';

      const viaBadge = doc.createElement('span');
      viaBadge.className = 'text-slate-800 dark:text-slate-100';
      viaBadge.textContent = `Via ${formatStationLabel(item.viaStation)} • up to ${item.minSeats} ${item.minSeats === 1 ? 'seat' : 'seats'}`;

      const sumFare = doc.createElement('span');
      sumFare.className = 'text-emerald-700 dark:text-emerald-300';
      sumFare.textContent = `Combined ৳${item.totalFare}`;

      topRow.append(viaBadge, sumFare);

      const legsRow = doc.createElement('div');
      legsRow.className =
        'mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400';

      const legText = doc.createElement('span');
      legText.textContent = `Leg 1: ${item.firstLeg.seats} seats (৳${item.firstLeg.fare}) • Leg 2: ${item.secondLeg.seats} seats (৳${item.secondLeg.fare})`;

      const legLinks = doc.createElement('div');
      legLinks.className = 'flex items-center gap-1.5';
      legLinks.append(
        createOfficialLinkButton(
          doc,
          'Leg 1 ↗',
          buildOfficialBookingUrl({
            origin: item.firstLeg.origin,
            destination: item.firstLeg.destination,
            dateOfJourney,
            seatClass,
          }),
        ),
        createOfficialLinkButton(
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

      legsRow.append(legText, legLinks);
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
