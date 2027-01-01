import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountDashboard } from '../src/dashboard';
import type { TrainDefinition } from '../src/types/rail';

const TRAIN: TrainDefinition = {
  id: 'ekota-705',
  number: '705',
  name: 'Ekota Express',
  origin: 'Dhaka',
  destination: 'Panchagarh',
  classes: ['S_CHAIR'],
  stations: ['Dhaka', 'Joydebpur', 'Tangail'],
};

describe('Dashboard: dynamic off-day handling from live train-routes API', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.textContent = '';
  });

  it('snaps initial date to a running day, rejects off-day picks, and accepts running days', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);

    const loadLiveRoute = vi.fn().mockResolvedValue({
      stations: ['Dhaka', 'Joydebpur', 'Tangail', 'Ullapara'],
      days: ['Fri', 'Sat'],
    });

    await mountDashboard(root, {
      trains: [TRAIN],
      requestSession: async () => ({ connected: false, session: null, reason: 'NO_TAB' }),
      loadLiveRoute,
    });

    const dateInput = document.getElementById('dashboard-date-input') as HTMLInputElement;
    await vi.waitFor(() => {
      expect(document.querySelectorAll('#dashboard-to-select option').length).toBe(3);
    });

    const weekday = (iso: string) =>
      ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(`${iso}T00:00:00Z`).getUTCDay()];
    expect(['Fri', 'Sat']).toContain(weekday(dateInput.value));

    const validBefore = dateInput.value;

    // Verify visual schedule strip marks running vs OFF days dynamically
    const wedBadge = document.querySelector('#dashboard-running-days [data-weekday="Wed"]');
    const friBadge = document.querySelector('#dashboard-running-days [data-weekday="Fri"]');
    expect(wedBadge?.textContent).toBe('Wed OFF');
    expect(wedBadge?.getAttribute('aria-disabled')).toBe('true');
    expect(friBadge?.textContent).toBe('Fri');

    // Open custom calendar popover and verify off-day + 7-day booking window boundaries
    const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
    const MONTHS = [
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
    const toLocalIso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const today = new Date();
    const initialDate = new Date(`${validBefore}T00:00:00`);

    const findDayInWindow = (matches: (dayShort: string) => boolean): Date => {
      for (let offset = 0; offset <= 7; offset += 1) {
        const candidate = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
        const dayShort =
          WEEKDAYS[
            new Date(
              Date.UTC(candidate.getFullYear(), candidate.getMonth(), candidate.getDate()),
            ).getUTCDay()
          ]!;
        if (matches(dayShort)) return candidate;
      }
      throw new Error('Could not find matching date inside 7-day window');
    };

    const offDayDate = findDayInWindow((d) => d === 'Wed');
    const offDayIso = toLocalIso(offDayDate);
    const runDayDate = findDayInWindow((d) => d === 'Fri' || d === 'Sat');
    const runDayIso = toLocalIso(runDayDate);
    const day7Date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7);
    const day7Iso = toLocalIso(day7Date);
    const day8Date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 8);
    const day8Iso = toLocalIso(day8Date);

    const navigateToMonth = (target: Date) => {
      const popover = document.getElementById('dashboard-date-popover')!;
      const targetTitle = `${MONTHS[target.getMonth()]} ${target.getFullYear()}`;
      for (let step = 0; step < 3 && !popover.textContent?.includes(targetTitle); step += 1) {
        const nextBtn = popover.querySelector<HTMLButtonElement>('button[aria-label="Next month"]');
        nextBtn?.click();
      }
      expect(popover.hidden).toBe(false);
      expect(popover.textContent).toContain(targetTitle);
    };

    const trigger = document.getElementById('dashboard-date-trigger')!;
    trigger.click();

    navigateToMonth(offDayDate);
    const offDayBtn = document.querySelector<HTMLButtonElement>(
      `#dashboard-date-popover button[data-date="${offDayIso}"]`,
    );
    expect(offDayBtn?.disabled).toBe(true);

    navigateToMonth(runDayDate);
    const runDayBtn = document.querySelector<HTMLButtonElement>(
      `#dashboard-date-popover button[data-date="${runDayIso}"]`,
    );
    expect(runDayBtn?.disabled).toBe(false);

    // Verify 7-day boundary: day +8 is always disabled outside the 7-day booking window
    navigateToMonth(day8Date);
    const day8Btn = document.querySelector<HTMLButtonElement>(
      `#dashboard-date-popover button[data-date="${day8Iso}"]`,
    );
    expect(day8Btn?.disabled).toBe(true);
    expect(day8Btn?.title).toContain('7-day booking window');

    // Verify day +7 respects the window (enabled if running day, disabled if off day)
    navigateToMonth(day7Date);
    const day7Btn = document.querySelector<HTMLButtonElement>(
      `#dashboard-date-popover button[data-date="${day7Iso}"]`,
    );
    const day7Short =
      WEEKDAYS[
        new Date(
          Date.UTC(day7Date.getFullYear(), day7Date.getMonth(), day7Date.getDate()),
        ).getUTCDay()
      ]!;
    expect(day7Btn?.disabled).toBe(day7Short !== 'Fri' && day7Short !== 'Sat');

    // Verify Next month keeps popover open and renders the following month cleanly
    const expectedNextMonth = new Date(initialDate.getFullYear(), initialDate.getMonth() + 1, 1);
    trigger.click(); // close
    trigger.click(); // reopen at initialDate month
    const nextMonthBtn = document.querySelector<HTMLButtonElement>(
      '#dashboard-date-popover button[aria-label="Next month"]',
    );
    nextMonthBtn?.click();
    const popoverEl = document.getElementById('dashboard-date-popover')!;
    expect(popoverEl.hidden).toBe(false);
    expect(popoverEl.textContent).toContain(
      `${MONTHS[expectedNextMonth.getMonth()]} ${expectedNextMonth.getFullYear()}`,
    );

    // Off day (Wed) -> reverted with warning & OFF tag shown
    dateInput.value = offDayIso;
    dateInput.dispatchEvent(new Event('change'));
    expect(dateInput.value).toBe(validBefore);
    expect(document.getElementById('dashboard-date-off-tag')?.hidden).toBe(false);
    expect(document.getElementById('dashboard-progress-text')?.textContent).toContain('OFF on Wed');

    // Running day (Fri/Sat) -> accepted & OFF tag hidden
    dateInput.value = runDayIso;
    dateInput.dispatchEvent(new Event('change'));
    expect(dateInput.value).toBe(runDayIso);
    expect(document.getElementById('dashboard-date-off-tag')?.hidden).toBe(true);
    await vi.waitFor(() => {
      expect(loadLiveRoute).toHaveBeenCalledWith('705', runDayIso);
    });
  });
});
