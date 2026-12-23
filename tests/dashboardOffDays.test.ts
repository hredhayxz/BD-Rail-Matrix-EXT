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

    // Open custom calendar popover and verify off-day buttons are truly disabled
    const trigger = document.getElementById('dashboard-date-trigger')!;
    trigger.click();
    const offDayBtn = document.querySelector<HTMLButtonElement>(
      '#dashboard-date-popover button[data-date="2026-12-23"]',
    );
    const runDayBtn = document.querySelector<HTMLButtonElement>(
      '#dashboard-date-popover button[data-date="2026-12-26"]',
    );
    expect(offDayBtn?.disabled).toBe(true);
    expect(runDayBtn?.disabled).toBe(false);

    // Click Next month -> popover stays open and wraps cleanly into January 2027
    const nextMonthBtn = document.querySelector<HTMLButtonElement>(
      '#dashboard-date-popover button[aria-label="Next month"]',
    );
    nextMonthBtn?.click();
    const popoverEl = document.getElementById('dashboard-date-popover')!;
    expect(popoverEl.hidden).toBe(false);
    expect(popoverEl.textContent).toContain('January 2027');
    const jan2Btn = document.querySelector<HTMLButtonElement>(
      '#dashboard-date-popover button[data-date="2027-01-02"]',
    );
    expect(jan2Btn?.disabled).toBe(false);

    // 2026-12-23 is a Wednesday (off day) -> reverted with warning & OFF tag shown
    dateInput.value = '2026-12-23';
    dateInput.dispatchEvent(new Event('change'));
    expect(dateInput.value).toBe(validBefore);
    expect(document.getElementById('dashboard-date-off-tag')?.hidden).toBe(false);
    expect(document.getElementById('dashboard-progress-text')?.textContent).toContain('OFF on Wed');

    // 2026-12-26 is a Saturday (running) -> accepted & OFF tag hidden
    dateInput.value = '2026-12-26';
    dateInput.dispatchEvent(new Event('change'));
    expect(dateInput.value).toBe('2026-12-26');
    expect(document.getElementById('dashboard-date-off-tag')?.hidden).toBe(true);
    await vi.waitFor(() => {
      expect(loadLiveRoute).toHaveBeenCalledWith('705', '2026-12-26');
    });
  });
});
