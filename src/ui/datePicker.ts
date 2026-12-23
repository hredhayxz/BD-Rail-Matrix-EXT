import { API_QUEUE_CONFIG, formatDisplayDate } from '../config/apiConfig';
import { createEl } from './dom';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export interface DatePickerOptions {
  doc: Document;
  initialDate: string;
  onSelect: (isoDate: string) => void;
}

export interface DatePickerController {
  root: HTMLElement;
  input: HTMLInputElement;
  setValue(isoDate: string): void;
  setRunningDays(days: readonly string[]): void;
}

function toIso(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function createDatePicker(options: DatePickerOptions): DatePickerController {
  const { doc, onSelect } = options;
  let currentValue = options.initialDate;
  let runningDays: readonly string[] = [];

  const [initY, initM] = currentValue.split('-').map(Number);
  let viewYear = initY || new Date().getFullYear();
  let viewMonth = (initM ? initM - 1 : new Date().getMonth()) % 12;

  const root = createEl(doc, 'div', 'relative inline-flex items-center');

  // Keep synced hidden native date input for accessibility & backwards compatibility
  const input = createEl(doc, 'input', 'sr-only');
  input.type = 'date';
  input.id = 'dashboard-date-input';
  input.value = currentValue;
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');

  const triggerBtn = createEl(
    doc,
    'button',
    'rm-input inline-flex items-center gap-2 cursor-pointer hover:border-emerald-500/60',
  );
  triggerBtn.type = 'button';
  triggerBtn.id = 'dashboard-date-trigger';
  triggerBtn.setAttribute('aria-haspopup', 'dialog');
  triggerBtn.setAttribute('aria-expanded', 'false');

  const triggerLabel = createEl(doc, 'span', undefined, formatDisplayDate(currentValue));
  const triggerIcon = createEl(doc, 'span', 'text-slate-400', '📅');
  triggerBtn.append(triggerLabel, triggerIcon);

  const popover = createEl(
    doc,
    'div',
    'rm-card absolute left-0 top-full z-40 mt-1.5 w-[290px] p-3 shadow-2xl',
  );
  popover.id = 'dashboard-date-popover';
  popover.hidden = true;
  popover.setAttribute('role', 'dialog');
  popover.setAttribute('aria-label', 'Choose journey date');
  popover.addEventListener('click', (event) => {
    event.stopPropagation();
  });

  const isRunningDay = (weekdayShort: string): boolean =>
    runningDays.length === 0 || runningDays.includes(weekdayShort);

  const closePopover = () => {
    popover.hidden = true;
    triggerBtn.setAttribute('aria-expanded', 'false');
  };

  const renderCalendar = () => {
    popover.textContent = '';

    // Month header
    const header = createEl(doc, 'div', 'mb-2 flex items-center justify-between');
    const prevBtn = createEl(
      doc,
      'button',
      'rounded-lg px-2 py-1 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer',
      '‹',
    );
    prevBtn.type = 'button';
    prevBtn.setAttribute('aria-label', 'Previous month');
    prevBtn.addEventListener('click', () => {
      viewMonth -= 1;
      if (viewMonth < 0) {
        viewMonth = 11;
        viewYear -= 1;
      }
      renderCalendar();
    });

    const title = createEl(
      doc,
      'span',
      'text-xs font-bold text-slate-800 dark:text-slate-100',
      `${MONTH_NAMES[viewMonth]} ${viewYear}`,
    );

    const nextBtn = createEl(
      doc,
      'button',
      'rounded-lg px-2 py-1 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer',
      '›',
    );
    nextBtn.type = 'button';
    nextBtn.setAttribute('aria-label', 'Next month');
    nextBtn.addEventListener('click', () => {
      viewMonth += 1;
      if (viewMonth > 11) {
        viewMonth = 0;
        viewYear += 1;
      }
      renderCalendar();
    });

    header.append(prevBtn, title, nextBtn);

    // Weekday headers (marks OFF weekdays directly in the calendar!)
    const grid = createEl(doc, 'div', 'grid grid-cols-7 gap-1 text-center');
    for (const dayName of WEEKDAYS) {
      const runs = isRunningDay(dayName);
      const cell = createEl(
        doc,
        'div',
        runs
          ? 'py-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400'
          : 'py-1 text-[9px] font-bold text-rose-600 dark:text-rose-400',
        runs ? dayName : `${dayName.slice(0, 2)} OFF`,
      );
      grid.appendChild(cell);
    }

    const firstDayWeekday = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();

    for (let i = 0; i < firstDayWeekday; i += 1) {
      grid.appendChild(createEl(doc, 'span'));
    }

    const today = new Date();
    const minIso = toIso(today.getFullYear(), today.getMonth(), today.getDate());
    const maxDate = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + API_QUEUE_CONFIG.maxAdvanceDays,
    );
    const maxIso = toIso(maxDate.getFullYear(), maxDate.getMonth(), maxDate.getDate());

    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = toIso(viewYear, viewMonth, d);
      const weekdayShort = WEEKDAYS[new Date(Date.UTC(viewYear, viewMonth, d)).getUTCDay()]!;
      const runs = isRunningDay(weekdayShort);
      const inBookingWindow = iso >= minIso && iso <= maxIso;
      const selectable = runs && inBookingWindow;
      const isSelected = iso === currentValue;

      const dayBtn = createEl(
        doc,
        'button',
        !runs
          ? 'rounded-lg bg-rose-500/10 py-1.5 text-[11px] font-medium text-rose-500/70 line-through cursor-not-allowed'
          : !inBookingWindow
            ? 'rounded-lg py-1.5 text-[11px] font-medium text-slate-300 dark:text-slate-600 cursor-not-allowed'
            : isSelected
              ? 'rounded-lg bg-emerald-500 py-1.5 text-[11px] font-bold text-white shadow-2xs cursor-pointer'
              : 'rounded-lg py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-emerald-500/15 hover:text-emerald-700 dark:hover:text-emerald-300 cursor-pointer',
        String(d),
      );
      dayBtn.type = 'button';
      dayBtn.dataset.date = iso;

      if (!selectable) {
        dayBtn.disabled = true;
        dayBtn.title = !runs
          ? `OFF day (${weekdayShort})`
          : `Outside ${API_QUEUE_CONFIG.maxAdvanceDays}-day booking window`;
        dayBtn.setAttribute('aria-label', `${iso} ${!runs ? 'OFF day' : 'unavailable'}`);
      } else {
        dayBtn.addEventListener('click', () => {
          currentValue = iso;
          input.value = iso;
          triggerLabel.textContent = formatDisplayDate(iso);
          closePopover();
          onSelect(iso);
        });
      }

      grid.appendChild(dayBtn);
    }

    popover.append(header, grid);
  };

  triggerBtn.addEventListener('click', () => {
    const willOpen = popover.hidden;
    if (willOpen) {
      const [y, m] = currentValue.split('-').map(Number);
      if (y && m) {
        viewYear = y;
        viewMonth = m - 1;
      }
      renderCalendar();
      popover.hidden = false;
      triggerBtn.setAttribute('aria-expanded', 'true');
    } else {
      closePopover();
    }
  });

  doc.addEventListener('click', (event) => {
    if (!popover.hidden && !root.contains(event.target as Node)) {
      closePopover();
    }
  });

  doc.addEventListener('keydown', (event) => {
    if (!popover.hidden && event.key === 'Escape') {
      closePopover();
    }
  });

  root.append(input, triggerBtn, popover);

  return {
    root,
    input,
    setValue(isoDate: string) {
      currentValue = isoDate;
      input.value = isoDate;
      triggerLabel.textContent = formatDisplayDate(isoDate);
    },
    setRunningDays(days: readonly string[]) {
      runningDays = days;
      if (!popover.hidden) {
        renderCalendar();
      }
    },
  };
}
