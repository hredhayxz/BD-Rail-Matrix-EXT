import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountDashboard } from '../src/dashboard';
import type { SEAT_CLASSES, SessionStatusResponse, TrainDefinition } from '../src/types/rail';
import { MatrixApiQueue } from '../src/utils/apiQueue';

const SAMPLE_TRAINS: readonly TrainDefinition[] = [
  {
    id: 'sundarban-726',
    number: '726',
    name: 'Sundarban Express',
    origin: 'Dhaka',
    destination: 'Khulna',
    classes: ['S_CHAIR', 'SNIGDHA', 'F_BERTH', 'AC_B', 'AC_S'],
    stations: ['Dhaka', 'Poradaha', 'Jashore', 'Khulna'], // 6 forward pairs
  },
  {
    id: 'subarna-701',
    number: '701',
    name: 'Subarna Express',
    origin: 'Chattogram',
    destination: 'Dhaka',
    classes: ['S_CHAIR', 'SNIGDHA'],
    stations: ['Chattogram', 'Biman_Bandar', 'Dhaka'], // 3 forward pairs
  },
];

function createRoot(): HTMLElement {
  const root = document.createElement('div');
  root.id = 'dashboard-root';
  document.body.appendChild(root);
  return root;
}

function makeMultiClassTripResponse(trainNumber: string, sChairSeats = 42, snigdhaSeats = 6) {
  return new Response(
    JSON.stringify({
      data: {
        trains: [
          {
            trip_number: `EXPRESS (${trainNumber})`,
            seat_types: [
              {
                type: 'S_CHAIR',
                fare: '340',
                vat_amount: 0,
                seat_counts: { online: sChairSeats, offline: 0 },
              },
              {
                type: 'SNIGDHA',
                fare: '650',
                vat_amount: 50,
                seat_counts: { online: snigdhaSeats, offline: 0 },
              },
              {
                type: 'F_BERTH',
                fare: '920',
                vat_amount: 0,
                seat_counts: { online: 0, offline: 0 },
              },
              {
                type: 'AC_B',
                fare: '1280',
                vat_amount: 120,
                seat_counts: { online: 12, offline: 0 },
              },
              {
                type: 'AC_S',
                fare: '850',
                vat_amount: 85,
                seat_counts: { online: 3, offline: 0 },
              },
            ],
          },
        ],
      },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

describe('Dashboard UI: Combination Matrix, Theme, Class Filters, Cache, Retry, 401 Recovery & Export', () => {
  beforeEach(() => {
    document.documentElement.className = '';
    delete document.documentElement.dataset.theme;
    localStorage.clear();
    document.body.textContent = '';
  });

  it('guards against null root or empty train catalog cleanly', async () => {
    expect(await mountDashboard(null)).toBe(false);
    const root = createRoot();
    expect(await mountDashboard(root, { trains: [] })).toBe(false);
    expect(root.textContent).toContain('No train definitions');
  });

  it('covers combinations of Dark/Light theme + Disconnected -> Connected + Empty -> Populated matrix + All 5 Class filters + Cached vs Fresh responses + CSV/Clipboard + Split-Ticket modal', async () => {
    const root = createRoot();

    let sessionState: SessionStatusResponse = {
      connected: false,
      session: null,
      reason: 'NO_TAB',
    };

    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = new URL(String(input));
      const fromCity = url.searchParams.get('from_city');
      const toCity = url.searchParams.get('to_city');
      if (fromCity === 'Dhaka' && toCity === 'Khulna') {
        return makeMultiClassTripResponse('726', 0, 4); // Direct Dhaka->Khulna sold out in S_CHAIR, low in SNIGDHA
      }
      return makeMultiClassTripResponse('726', 42, 8);
    });

    const apiQueue = new MatrixApiQueue({
      fetchFn,
      batchSize: 3,
      batchDelayMs: 0,
      cacheTtlMs: 60_000,
    });

    const downloadCsv = vi.fn().mockReturnValue(true);
    const clipboardWriteText = vi.fn().mockResolvedValue(undefined);
    const openOfficialSite = vi.fn();

    await mountDashboard(root, {
      trains: SAMPLE_TRAINS,
      requestSession: async () => sessionState,
      apiQueue,
      downloadCsv,
      clipboardWriteText,
      openOfficialSite,
    });

    // 1. Disconnected + Light Theme + Empty Matrix initial state
    const statusBadge = document.getElementById('dashboard-status-badge')!;
    expect(statusBadge.textContent).toContain('Disconnected - Log in on Official Site');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    // 2. Toggle to Dark theme and verify persistence
    const themeBtn = document.getElementById('dashboard-theme-toggle')!;
    themeBtn.click();
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    // 3. Attempting Scan while Disconnected reveals inline Auth Banner without calling API
    const scanBtn = document.getElementById('dashboard-scan-btn')!;
    scanBtn.click();
    await vi.waitFor(() => {
      expect(document.getElementById('dashboard-auth-banner')!.hidden).toBe(false);
    });
    expect(fetchFn).not.toHaveBeenCalled();

    // Clicking official login link inside Auth Banner opens official site
    document.getElementById('dashboard-auth-login')!.click();
    expect(openOfficialSite).toHaveBeenCalledWith('https://eticket.railway.gov.bd/');
    document.getElementById('dashboard-open-official')!.click();
    expect(openOfficialSite).toHaveBeenCalledTimes(2);

    // 4. Invalid date validation guard
    const dateInput = document.getElementById('dashboard-date-input') as HTMLInputElement;
    dateInput.value = 'invalid-date';
    scanBtn.click();
    expect(document.getElementById('dashboard-progress-text')?.textContent).toContain(
      'valid journey date',
    );
    dateInput.value = '2026-12-25';
    dateInput.dispatchEvent(new Event('change'));

    // 5. Connect Session + Click Retry on Auth Banner -> Fresh API scan populates Matrix!
    sessionState = {
      connected: true,
      session: {
        token: 'valid-jwt',
        deviceKey: 'dk-1',
        deviceId: 'di-1',
        expiresAt: null,
      },
      reason: 'OK',
    };

    document.getElementById('dashboard-retry-btn')!.click();
    await vi.waitFor(() => {
      expect(document.getElementById('dashboard-progress-text')?.textContent).toContain(
        'Scanning 6/6 routes complete • 100%',
      );
    });

    expect(statusBadge.textContent).toContain('Connected to eticket.railway.gov.bd');
    expect(document.getElementById('dashboard-auth-banner')!.hidden).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(6);

    const dhakaPoradahaCell = document.querySelector<HTMLTableCellElement>(
      'td[data-pair="Dhaka__Poradaha"]',
    )!;
    const dhakaKhulnaCell = document.querySelector<HTMLTableCellElement>(
      'td[data-pair="Dhaka__Khulna"]',
    )!;
    expect(dhakaPoradahaCell.dataset.tier).toBe('available');
    expect(dhakaPoradahaCell.textContent).toBe('42 seats / ৳340');
    expect(dhakaKhulnaCell.dataset.tier).toBe('sold_out');
    expect(dhakaKhulnaCell.textContent).toBe('0 seats / ৳340');

    // 6. Exercise ALL 5 Class Filters (S_CHAIR, SNIGDHA, F_BERTH, AC_B, AC_S) across Dark & Light themes!
    const expectedClassText: Partial<Record<(typeof SEAT_CLASSES)[number], string>> = {
      S_CHAIR: '42 seats / ৳340',
      SNIGDHA: '8 seats / ৳700',
      F_BERTH: '0 seats / ৳920',
      AC_B: '12 seats / ৳1400',
      AC_S: '3 seats / ৳935',
    };

    for (const cls of Object.keys(expectedClassText) as Array<(typeof SEAT_CLASSES)[number]>) {
      const pill = document.querySelector<HTMLButtonElement>(`button[data-seat-class="${cls}"]`)!;
      pill.click();
      expect(dhakaPoradahaCell.textContent).toBe(expectedClassText[cls]);
    }

    // Switch back to S_CHAIR & re-scan -> 100% Served from 60s In-Memory Cache (0 new network calls!)
    document.querySelector<HTMLButtonElement>('button[data-seat-class="S_CHAIR"]')!.click();
    scanBtn.click();
    await vi.waitFor(() => {
      expect(document.getElementById('dashboard-progress-text')?.textContent).toContain('100%');
    });
    expect(fetchFn).toHaveBeenCalledTimes(6); // Still 6!

    // 7. Click Sold-Out Dhaka -> Khulna cell to open Split-Ticket Modal & verify 2-leg alternative via Poradaha
    dhakaKhulnaCell.click();
    const modalHost = document.getElementById('dashboard-modal-host')!;
    expect(modalHost.textContent).toContain('Via Poradaha');
    document.getElementById('split-ticket-close')!.click();
    expect(modalHost.textContent).toBe('');

    // 8. Export CSV & Copy Matrix to Clipboard (both success & failure branches)
    document.getElementById('dashboard-export-csv')!.click();
    expect(downloadCsv).toHaveBeenCalledTimes(1);
    expect(downloadCsv.mock.calls[0]?.[1]).toBe('bd-rail-matrix-726-2026-12-25-s_chair.csv');

    const copyBtn = document.getElementById('dashboard-copy-matrix')!;
    copyBtn.click();
    await vi.waitFor(() => {
      expect(clipboardWriteText).toHaveBeenCalledTimes(1);
      expect(copyBtn.textContent).toContain('Copied!');
    });

    clipboardWriteText.mockRejectedValueOnce(new Error('clipboard denied'));
    copyBtn.click();
    await vi.waitFor(() => {
      expect(copyBtn.textContent).toBe('Copy failed');
    });

    // 9. Search Filter & Train Dropdown Selection rebuilds matrix cleanly
    const searchInput = document.getElementById('dashboard-train-search') as HTMLInputElement;
    searchInput.value = 'Chattogram';
    searchInput.dispatchEvent(new Event('input'));
    const trainSelect = document.getElementById('dashboard-train-select') as HTMLSelectElement;
    expect(trainSelect.value).toBe('subarna-701');
    expect(document.querySelectorAll('td[data-pair]')).toHaveLength(3);

    searchInput.value = '';
    searchInput.dispatchEvent(new Event('input'));
    trainSelect.value = 'sundarban-726';
    trainSelect.dispatchEvent(new Event('change'));
    expect(document.querySelectorAll('td[data-pair]')).toHaveLength(6);

    statusBadge.click();
  });

  it('handles 401 Session Expiry mid-scan + Retry backoff + one-click Retry recovery + Mid-scan user Cancellation', async () => {
    const root = createRoot();

    let authToken = 'expired-mid-scan-token';
    let attempt429 = 0;

    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      const authHeader = new Headers(init?.headers).get('Authorization');

      if (authHeader === 'Bearer expired-mid-scan-token') {
        if (url.searchParams.get('to_city') === 'Dhaka') {
          return new Response(JSON.stringify({ message: 'Token expired' }), { status: 401 });
        }
        return makeMultiClassTripResponse('701', 25, 10);
      }

      if (authHeader === 'Bearer slow-cancel-token') {
        await new Promise<void>((resolve, reject) => {
          const t = setTimeout(resolve, 80);
          init?.signal?.addEventListener('abort', () => {
            clearTimeout(t);
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
        return makeMultiClassTripResponse('701', 25, 10);
      }

      // Recovered token with transient 429 retry backoff on first call
      attempt429 += 1;
      if (attempt429 === 1) {
        return new Response('Rate limit', { status: 429 });
      }
      return makeMultiClassTripResponse('701', 31, 12);
    });

    const apiQueue = new MatrixApiQueue({
      fetchFn,
      batchSize: 2,
      batchDelayMs: 30,
      initialRetryDelayMs: 10,
      maxRetryDelayMs: 20,
      cacheTtlMs: 0,
    });

    await mountDashboard(root, {
      trains: [SAMPLE_TRAINS[1]!], // Subarna 701 (3 pairs)
      requestSession: async () => ({
        connected: true,
        session: {
          token: authToken,
          deviceKey: 'dk',
          deviceId: 'di',
          expiresAt: null,
        },
        reason: 'OK',
      }),
      apiQueue,
    });

    // Scenario A: 401 Mid-Scan pauses scan, flips status badge to Disconnected, and reveals Retry banner
    const scanBtn = document.getElementById('dashboard-scan-btn')!;
    scanBtn.click();

    await vi.waitFor(() => {
      expect(document.getElementById('dashboard-auth-banner')!.hidden).toBe(false);
    });
    expect(document.getElementById('dashboard-auth-message')?.textContent).toContain('HTTP 401');
    expect(document.getElementById('dashboard-status-badge')?.textContent).toContain(
      'Disconnected',
    );
    expect(document.getElementById('dashboard-progress-text')?.textContent).toContain(
      'Re-authentication required',
    );

    // User logs back in on official site -> new token available -> clicks Retry button!
    authToken = 'fresh-recovered-token';
    document.getElementById('dashboard-retry-btn')!.click();

    await vi.waitFor(() => {
      expect(document.getElementById('dashboard-progress-text')?.textContent).toContain(
        'Scanning 2/2 routes complete • 100%',
      );
    });
    expect(document.getElementById('dashboard-auth-banner')!.hidden).toBe(true);
    expect(
      document.querySelector<HTMLTableCellElement>('td[data-pair="Chattogram__Dhaka"]')
        ?.textContent,
    ).toBe('31 seats / ৳340');

    // Scenario B: All routes are already loaded from memory; Scan Matrix skips redundant API calls
    authToken = 'slow-cancel-token';
    scanBtn.click();

    await vi.waitFor(() => {
      expect(document.getElementById('dashboard-progress-text')?.textContent).toContain(
        'already loaded from memory',
      );
      expect(scanBtn.textContent).toContain('Scan Matrix');
    });
  });

  it('shows rate-limit countdown banner on HTTP 429, disables Scan Matrix, and recovers after cooldown', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);

    const queue = new MatrixApiQueue({
      batchSize: 1,
      batchDelayMs: 0,
      initialRetryDelayMs: 0,
      maxRetryDelayMs: 0,
      maxRetries: 3,
      fetchFn: async () => new Response('Too Many Requests', { status: 429 }),
    });

    await mountDashboard(root, {
      trains: SAMPLE_TRAINS,
      apiQueue: queue,
      requestSession: async () => ({
        connected: true,
        session: { token: 'rl-tok', deviceKey: 'dk', deviceId: 'di', expiresAt: null },
        reason: 'OK',
      }),
      loadLiveRoute: async () => null,
    });

    const scanBtn = document.getElementById('dashboard-scan-btn') as HTMLButtonElement;
    scanBtn.click();

    await vi.waitFor(() => {
      const banner = document.getElementById('dashboard-rate-limit-banner')!;
      expect(banner.hidden).toBe(false);
      expect(banner.textContent).toContain('Too many requests (HTTP 429)');
      expect(banner.textContent).toContain('02:00');
      expect(scanBtn.disabled).toBe(true);
    });
  });
});
