import {
  OFFICIAL_PORTAL_CONFIG,
  UI_STORAGE_KEYS,
  getTomorrowIsoDate,
  isSeatClass,
  isValidIsoDate,
} from './config/apiConfig';
import {
  SEAT_CLASSES,
  type RouteCellResult,
  type SeatClass,
  type SessionStatusResponse,
  type TrainDefinition,
} from './types/rail';
import { createDatePicker } from './ui/datePicker';
import { createEl } from './ui/dom';
import { type MatrixTableController, renderMatrixGrid } from './ui/renderMatrix';
import { createSearchableSelect } from './ui/searchableSelect';
import { renderSplitTicketModal } from './ui/splitTicketModal';
import { MatrixApiQueue } from './utils/apiQueue';
import {
  buildCsvFilename,
  buildMatrixClipboardTsv,
  buildMatrixCsv,
  triggerCsvDownload,
} from './utils/csvExport';
import { fetchLiveTrainRoute } from './utils/liveRoutes';
import { generateForwardRoutePairs } from './utils/matrixEngine';
import { applyThemeToDocument, resolveInitialTheme, toggleDocumentTheme } from './utils/theme';
import {
  formatStationLabel,
  formatTrainOptionLabel,
  getAllTrains,
  getTrainByIdOrNumber,
  searchTrains,
} from './utils/trainCatalog';
import { getAppBanner } from './version';

export interface DashboardDependencies {
  requestSession?: () => Promise<SessionStatusResponse>;
  openOfficialSite?: (url?: string) => void;
  apiQueue?: MatrixApiQueue;
  clipboardWriteText?: (text: string) => Promise<void>;
  downloadCsv?: (csv: string, filename: string) => boolean;
  loadLiveRoute?: (
    trainNumber: string,
    dateOfJourney: string,
  ) => Promise<{
    stations: string[];
    days: string[];
    stationTimes?: Record<string, { arrivalTime?: string; departureTime?: string }>;
  } | null>;
  trains?: readonly TrainDefinition[];
}

function createDefaultDependencies(): Required<DashboardDependencies> {
  return {
    async requestSession(): Promise<SessionStatusResponse> {
      if (!globalThis.chrome?.runtime?.sendMessage) {
        return { connected: false, session: null, reason: 'NO_TAB' };
      }
      try {
        const res = (await globalThis.chrome.runtime.sendMessage({
          type: 'GET_RAIL_SESSION',
        })) as SessionStatusResponse | undefined;
        return res && typeof res.connected === 'boolean'
          ? res
          : { connected: false, session: null, reason: 'NO_TAB' };
      } catch {
        return { connected: false, session: null, reason: 'SCRIPT_ERROR' };
      }
    },
    openOfficialSite(url = OFFICIAL_PORTAL_CONFIG.homeUrl): void {
      if (globalThis.chrome?.runtime?.sendMessage) {
        void globalThis.chrome.runtime.sendMessage({ type: 'OPEN_OFFICIAL_SITE', url });
      } else {
        globalThis.window?.open?.(url, '_blank', 'noopener,noreferrer');
      }
    },
    apiQueue: new MatrixApiQueue(),
    async clipboardWriteText(text: string): Promise<void> {
      await globalThis.navigator.clipboard.writeText(text);
    },
    downloadCsv: (csv, filename) => triggerCsvDownload(csv, filename),
    async loadLiveRoute(
      trainNumber: string,
      dateOfJourney: string,
    ): Promise<{
      stations: string[];
      days: string[];
      stationTimes?: Record<string, { arrivalTime?: string; departureTime?: string }>;
    } | null> {
      return await fetchLiveTrainRoute(trainNumber, dateOfJourney);
    },
    trains: getAllTrains(),
  };
}

function readPref(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writePref(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // Ignore storage sandbox errors
  }
}

export async function mountDashboard(
  root: HTMLElement | null = document.getElementById('dashboard-root'),
  customDeps: DashboardDependencies = {},
): Promise<boolean> {
  if (!root) return false;

  const deps: Required<DashboardDependencies> = {
    ...createDefaultDependencies(),
    ...customDeps,
  };
  const doc = root.ownerDocument;
  const catalog = deps.trains;

  if (catalog.length === 0) {
    root.textContent = 'No train definitions loaded.';
    return false;
  }

  const prefersDark =
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(prefers-color-scheme: dark)').matches;
  const initialTheme = resolveInitialTheme(globalThis.localStorage ?? null, prefersDark);
  applyThemeToDocument(initialTheme, doc, globalThis.localStorage ?? null);

  const savedTrainId = readPref(UI_STORAGE_KEYS.selectedTrainId);
  let selectedTrain: TrainDefinition =
    (savedTrainId ? getTrainByIdOrNumber(savedTrainId, catalog) : undefined) ?? catalog[0]!;

  const savedClass = readPref(UI_STORAGE_KEYS.selectedClass);
  let selectedClass: SeatClass = isSeatClass(savedClass) ? savedClass : 'S_CHAIR';
  let selectedDate = getTomorrowIsoDate();
  let isScanning = false;
  let currentResults = new Map<string, RouteCellResult>();
  let matrixController: MatrixTableController | null = null;

  root.textContent = '';
  root.dataset.app = getAppBanner();

  const shell = createEl(doc, 'div', 'min-h-screen flex flex-col');

  // Top Header
  const topNav = createEl(
    doc,
    'header',
    'border-b border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0F1523] px-4 sm:px-6 py-3 shadow-2xs',
  );
  const navInner = createEl(
    doc,
    'div',
    'mx-auto max-w-[1400px] flex flex-wrap items-center justify-between gap-3',
  );
  const brandGroup = createEl(doc, 'div', 'flex flex-wrap items-center gap-3');
  const logoBadge = createEl(doc, 'div', 'flex items-center gap-2');
  logoBadge.append(
    createEl(
      doc,
      'span',
      'inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold text-base',
      '🚆',
    ),
    createEl(
      doc,
      'h1',
      'text-lg font-bold tracking-tight text-slate-900 dark:text-white',
      'BD Rail Matrix',
    ),
  );

  const statusBadge = createEl(doc, 'button', 'rm-pill-disconnected', 'Checking session…');
  statusBadge.type = 'button';
  statusBadge.id = 'dashboard-status-badge';
  brandGroup.append(logoBadge, statusBadge);

  const headerActions = createEl(doc, 'div', 'flex flex-wrap items-center gap-2.5');
  const trainSearchInput = createEl(doc, 'input', 'rm-input w-48 sm:w-56 py-1.5');
  trainSearchInput.type = 'search';
  trainSearchInput.id = 'dashboard-train-search';
  trainSearchInput.placeholder = 'Filter trains or stations…';
  trainSearchInput.setAttribute('aria-label', 'Filter trains or stations');

  const themeToggleBtn = createEl(doc, 'button', 'rm-btn-secondary py-1.5');
  themeToggleBtn.type = 'button';
  themeToggleBtn.id = 'dashboard-theme-toggle';
  const syncThemeBtn = (mode: 'light' | 'dark') => {
    themeToggleBtn.textContent = mode === 'dark' ? '☀ / ☾ Dark' : '☀ / ☾ Light';
    themeToggleBtn.dataset.mode = mode;
  };
  syncThemeBtn(initialTheme);

  const openOfficialBtn = createEl(doc, 'button', 'rm-btn-primary py-1.5', '↗ Open Official Site');
  openOfficialBtn.type = 'button';
  openOfficialBtn.id = 'dashboard-open-official';
  openOfficialBtn.addEventListener('click', () =>
    deps.openOfficialSite(OFFICIAL_PORTAL_CONFIG.homeUrl),
  );

  headerActions.append(trainSearchInput, themeToggleBtn, openOfficialBtn);
  navInner.append(brandGroup, headerActions);
  topNav.appendChild(navInner);

  // Main Workspace
  const main = createEl(
    doc,
    'main',
    'mx-auto w-full max-w-[1400px] flex-1 px-4 sm:px-6 py-5 flex flex-col gap-4',
  );

  const controlsCard = createEl(doc, 'section', 'rm-card p-4 flex flex-col gap-3.5');
  const controlsRow = createEl(doc, 'div', 'flex flex-wrap items-center justify-between gap-3');
  const leftInputs = createEl(doc, 'div', 'flex flex-wrap items-center gap-2.5');

  const trainSelect = createEl(doc, 'select', 'rm-input');
  trainSelect.id = 'dashboard-train-select';
  trainSelect.setAttribute('aria-label', 'Select intercity train');

  const fromSelect = createEl(doc, 'select', 'rm-input');
  fromSelect.id = 'dashboard-from-select';
  fromSelect.setAttribute('aria-label', 'Current boarding station');

  const toSelect = createEl(doc, 'select', 'rm-input');
  toSelect.id = 'dashboard-to-select';
  toSelect.setAttribute('aria-label', 'Destination station');

  const dateWrap = createEl(doc, 'div', 'inline-flex items-center gap-1.5');
  const datePicker = createDatePicker({
    doc,
    initialDate: selectedDate,
    onSelect: (iso) => {
      if (isScanning) {
        deps.apiQueue.cancelActiveScan();
        isScanning = false;
        syncScanButtonUi();
      }
      selectedDate = iso;
      syncRunningDaysStrip();
      void syncLiveTrainRoute();
    },
  });
  const dateInput = datePicker.input;

  const dateOffTag = createEl(
    doc,
    'span',
    'rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide',
    'OFF',
  );
  dateOffTag.id = 'dashboard-date-off-tag';
  dateOffTag.hidden = true;
  dateWrap.append(datePicker.root, dateOffTag);

  const classPillsGroup = createEl(
    doc,
    'div',
    'inline-flex flex-wrap items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] p-0.5',
  );
  classPillsGroup.id = 'dashboard-class-pills';
  classPillsGroup.setAttribute('role', 'group');

  let detectedClasses = new Set<SeatClass>();
  const classButtons = new Map<SeatClass, HTMLButtonElement>();
  const syncClassPillStyles = () => {
    const restrictToDetected = detectedClasses.size > 0;
    if (restrictToDetected && !detectedClasses.has(selectedClass)) {
      const firstAvailable = SEAT_CLASSES.find((cls) => detectedClasses.has(cls));
      if (firstAvailable) {
        selectedClass = firstAvailable;
      }
    }

    const seatTotals = new Map<SeatClass, number>();
    for (const cell of currentResults.values()) {
      for (const [cls, info] of Object.entries(cell.byClass) as Array<
        [SeatClass, { seats?: number }]
      >) {
        const seats = info?.seats ?? 0;
        if (seats > 0) {
          seatTotals.set(cls, (seatTotals.get(cls) ?? 0) + seats);
        }
      }
    }

    for (const cls of SEAT_CLASSES) {
      const btn = classButtons.get(cls);
      if (!btn) continue;
      btn.hidden = restrictToDetected && !detectedClasses.has(cls);
      const active = cls === selectedClass;
      const total = seatTotals.get(cls) ?? 0;
      const label = total > 0 ? `${cls} (${total})` : cls;
      btn.setAttribute('aria-pressed', String(active));
      btn.className = active ? 'rm-pill-active' : 'rm-pill-inactive';
      btn.textContent = active ? `✓ ${label}` : label;
    }
  };

  for (const cls of SEAT_CLASSES) {
    const pill = createEl(doc, 'button');
    pill.type = 'button';
    pill.dataset.seatClass = cls;
    pill.addEventListener('click', () => {
      if (selectedClass === cls) return;
      selectedClass = cls;
      writePref(UI_STORAGE_KEYS.selectedClass, cls);
      syncClassPillStyles();
      matrixController?.applyResultsMap(currentResults, selectedClass);
    });
    classButtons.set(cls, pill);
    classPillsGroup.appendChild(pill);
  }
  syncClassPillStyles();
  const wrapControl = (labelText: string, control: HTMLElement): HTMLElement => {
    const field = createEl(doc, 'div', 'flex flex-col gap-1');
    field.append(
      createEl(
        doc,
        'label',
        'text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400',
        labelText,
      ),
      control,
    );
    return field;
  };

  const trainSearchable = createSearchableSelect({
    doc,
    select: trainSelect,
    placeholder: 'Select train',
    searchPlaceholder: 'Search train name or number...',
    onSearch: () => {
      if (trainSearchInput.value) {
        trainSearchInput.value = '';
        populateTrainOptions('');
      }
    },
    onSelect: () => {
      trainSelect.dispatchEvent(new Event('change'));
    },
  });

  const fromSearchable = createSearchableSelect({
    doc,
    select: fromSelect,
    placeholder: 'Select origin',
    searchPlaceholder: 'Search origin station...',
    onSelect: () => {
      fromSelect.dispatchEvent(new Event('change'));
    },
  });

  const toSearchable = createSearchableSelect({
    doc,
    select: toSelect,
    placeholder: 'Select destination',
    searchPlaceholder: 'Search destination station...',
    onSelect: () => {
      toSelect.dispatchEvent(new Event('change'));
    },
  });

  leftInputs.append(
    wrapControl('Select Train', trainSearchable.root),
    wrapControl('Select Origin', fromSearchable.root),
    wrapControl('Select Destination', toSearchable.root),
    wrapControl('Journey Date', dateWrap),
    wrapControl('Seat Class', classPillsGroup),
  );

  const rightButtons = createEl(doc, 'div', 'flex flex-wrap items-center gap-2');
  const exportCsvBtn = createEl(doc, 'button', 'rm-btn-secondary', '⇩ Export CSV');
  exportCsvBtn.type = 'button';
  exportCsvBtn.id = 'dashboard-export-csv';

  const copyMatrixBtn = createEl(doc, 'button', 'rm-btn-secondary', '⧉ Copy Matrix');
  copyMatrixBtn.type = 'button';
  copyMatrixBtn.id = 'dashboard-copy-matrix';

  const scanBtn = createEl(doc, 'button', 'rm-btn-primary px-4', '⟳ Scan Matrix');
  scanBtn.type = 'button';
  scanBtn.id = 'dashboard-scan-btn';

  rightButtons.append(exportCsvBtn, copyMatrixBtn, scanBtn);
  controlsRow.append(leftInputs, rightButtons);

  const progressBox = createEl(
    doc,
    'div',
    'rounded-xl bg-emerald-500/8 dark:bg-emerald-500/10 border border-emerald-500/20 px-3.5 py-2.5 flex flex-col gap-2',
  );
  const progressTrack = createEl(
    doc,
    'div',
    'h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800',
  );
  const progressFill = createEl(doc, 'div', 'h-full bg-emerald-500 transition-all duration-150');
  progressFill.id = 'dashboard-progress-fill';
  progressFill.style.width = '0%';
  progressTrack.appendChild(progressFill);

  const progressCaption = createEl(
    doc,
    'div',
    'text-xs font-medium text-emerald-800 dark:text-emerald-300',
  );
  progressCaption.id = 'dashboard-progress-text';
  const runningDaysRow = createEl(doc, 'div', 'flex flex-wrap items-center gap-1.5 text-[11px]');
  runningDaysRow.id = 'dashboard-running-days';
  runningDaysRow.hidden = true;
  runningDaysRow.setAttribute('aria-label', 'Train running and off days');

  progressBox.append(progressTrack, progressCaption);
  controlsCard.append(controlsRow, runningDaysRow, progressBox);

  // Inline 401/403 Re-Authentication Banner
  const authBanner = createEl(
    doc,
    'section',
    'rounded-2xl border border-amber-500/40 bg-amber-500/12 dark:bg-amber-500/15 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs',
  );
  authBanner.id = 'dashboard-auth-banner';
  authBanner.hidden = true;
  authBanner.setAttribute('role', 'alert');

  const authMessage = createEl(doc, 'p', 'font-medium text-amber-900 dark:text-amber-200');
  authMessage.id = 'dashboard-auth-message';

  const authActions = createEl(doc, 'div', 'flex items-center gap-2');
  const authLoginBtn = createEl(
    doc,
    'button',
    'rm-btn-secondary py-1.5',
    'Log in on eticket.railway.gov.bd ↗',
  );
  authLoginBtn.type = 'button';
  authLoginBtn.id = 'dashboard-auth-login';
  authLoginBtn.addEventListener('click', () =>
    deps.openOfficialSite(OFFICIAL_PORTAL_CONFIG.homeUrl),
  );

  const authRetryBtn = createEl(doc, 'button', 'rm-btn-primary py-1.5', 'Retry');
  authRetryBtn.type = 'button';
  authRetryBtn.id = 'dashboard-retry-btn';

  authActions.append(authLoginBtn, authRetryBtn);
  authBanner.append(authMessage, authActions);

  // Rate-Limit (HTTP 429) Cooldown Banner
  const rateLimitBanner = createEl(
    doc,
    'section',
    'rounded-2xl border border-rose-500/40 bg-rose-500/10 dark:bg-rose-500/15 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs',
  );
  rateLimitBanner.id = 'dashboard-rate-limit-banner';
  rateLimitBanner.hidden = true;
  rateLimitBanner.setAttribute('role', 'alert');

  const rateLimitMessage = createEl(doc, 'p', 'font-medium text-rose-800 dark:text-rose-200');
  rateLimitMessage.id = 'dashboard-rate-limit-message';
  rateLimitBanner.appendChild(rateLimitMessage);

  const matrixCard = createEl(doc, 'section', 'rm-card p-4 sm:p-5');
  matrixCard.id = 'dashboard-matrix-card';

  const modalHost = createEl(doc, 'div');
  modalHost.id = 'dashboard-modal-host';

  main.append(controlsCard, authBanner, rateLimitBanner, matrixCard);

  // Unofficial Read-Only Footer
  const footer = createEl(
    doc,
    'footer',
    'py-4 px-4 text-center text-xs text-slate-500 dark:text-slate-400',
  );
  const createFooterLink = (label: string, href: string) => {
    const link = createEl(
      doc,
      'a',
      'font-semibold text-emerald-600 dark:text-emerald-400 hover:underline',
      label,
    );
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  };

  const disclaimerLine = createEl(doc, 'p');
  disclaimerLine.append(
    createEl(
      doc,
      'span',
      undefined,
      'Disclaimer: This is an unofficial, open-source informational tool. Not affiliated with Bangladesh Railway or Shohoz. Purchase official tickets at ',
    ),
    createFooterLink('eticket.railway.gov.bd', OFFICIAL_PORTAL_CONFIG.homeUrl),
    createEl(doc, 'span', undefined, '. | Repo: '),
    createFooterLink(OFFICIAL_PORTAL_CONFIG.repoSlug, OFFICIAL_PORTAL_CONFIG.repoUrl),
  );

  const developerLine = createEl(doc, 'p', 'mt-1');
  developerLine.append(
    createEl(doc, 'span', undefined, `Developed by ${OFFICIAL_PORTAL_CONFIG.developerName} • `),
    createFooterLink('GitHub', OFFICIAL_PORTAL_CONFIG.developerGithubUrl),
    createEl(doc, 'span', undefined, ' • '),
    createFooterLink('LinkedIn', OFFICIAL_PORTAL_CONFIG.developerLinkedinUrl),
  );

  footer.append(disclaimerLine, developerLine);

  shell.append(topNav, main, footer, modalHost);
  root.appendChild(shell);

  const setProgressText = (text: string, pct: number) => {
    progressFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    progressCaption.textContent = text;
  };

  const syncScanButtonUi = () => {
    scanBtn.textContent = isScanning ? '✕ Cancel' : '⟳ Scan Matrix';
    scanBtn.className = isScanning ? 'rm-btn-danger' : 'rm-btn-primary px-4';
  };

  const syncSessionBadgeUi = (status: SessionStatusResponse) => {
    statusBadge.className = status.connected ? 'rm-pill-connected' : 'rm-pill-disconnected';
    statusBadge.textContent = status.connected
      ? '● Connected to eticket.railway.gov.bd'
      : '● Disconnected - Log in on Official Site';
  };

  const populateTrainOptions = (filterQuery: string) => {
    const matches = searchTrains(filterQuery, catalog);
    const list = matches.length > 0 ? matches : catalog;
    trainSelect.textContent = '';

    for (const train of list) {
      const opt = createEl(doc, 'option', undefined, formatTrainOptionLabel(train));
      opt.value = train.id;
      trainSelect.appendChild(opt);
    }

    selectedTrain = list.find((t) => t.id === selectedTrain.id) ?? list[0]!;
    trainSelect.value = selectedTrain.id;
    trainSearchable.syncFromSelect();
  };

  const getActiveStations = (): string[] => {
    const all = selectedTrain.stations;
    if (all.length < 2) return [...all];
    const fromIdx = Math.max(0, all.indexOf(fromSelect.value));
    const rawToIdx = all.indexOf(toSelect.value);
    const toIdx = rawToIdx > fromIdx ? rawToIdx : all.length - 1;
    return all.slice(fromIdx, toIdx + 1);
  };

  const populateStationRangeOptions = () => {
    const stations = selectedTrain.stations;
    fromSelect.textContent = '';
    toSelect.textContent = '';

    for (let i = 0; i < stations.length - 1; i += 1) {
      const code = stations[i]!;
      const opt = createEl(doc, 'option', undefined, `From: ${formatStationLabel(code)}`);
      opt.value = code;
      fromSelect.appendChild(opt);
    }

    for (let i = 1; i < stations.length; i += 1) {
      const code = stations[i]!;
      const opt = createEl(doc, 'option', undefined, `To: ${formatStationLabel(code)}`);
      opt.value = code;
      toSelect.appendChild(opt);
    }

    fromSelect.value = stations[0] ?? '';
    toSelect.value = stations[stations.length - 1] ?? '';
    fromSearchable.syncFromSelect();
    toSearchable.syncFromSelect();
  };

  const syncToOptionsForFrom = () => {
    const stations = selectedTrain.stations;
    const fromIdx = Math.max(0, stations.indexOf(fromSelect.value));
    const prevTo = toSelect.value;
    toSelect.textContent = '';

    for (let i = fromIdx + 1; i < stations.length; i += 1) {
      const code = stations[i]!;
      const opt = createEl(doc, 'option', undefined, `To: ${formatStationLabel(code)}`);
      opt.value = code;
      toSelect.appendChild(opt);
    }

    const stillValid = stations.indexOf(prevTo) > fromIdx;
    toSelect.value = stillValid ? prevTo : (stations[stations.length - 1] ?? '');
    toSearchable.syncFromSelect();
  };

  let liveStationTimes: Record<string, { arrivalTime?: string; departureTime?: string }> = {};

  let rateLimitTimerId: ReturnType<typeof setInterval> | null = null;
  let rateLimitRemainingSec = 0;

  const formatCountdown = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const clearRateLimitCooldown = () => {
    if (rateLimitTimerId !== null) {
      clearInterval(rateLimitTimerId);
      rateLimitTimerId = null;
    }
    rateLimitRemainingSec = 0;
    rateLimitBanner.hidden = true;
    scanBtn.disabled = false;
  };

  const startRateLimitCooldown = (cooldownSeconds: number) => {
    clearRateLimitCooldown();
    rateLimitRemainingSec = Math.max(1, Math.round(cooldownSeconds));
    scanBtn.disabled = true;
    rateLimitBanner.hidden = false;
    rateLimitMessage.textContent = `Too many requests (HTTP 429). Scanning paused to protect your session — please wait ${formatCountdown(rateLimitRemainingSec)} before trying again.`;

    rateLimitTimerId = setInterval(() => {
      rateLimitRemainingSec -= 1;
      if (rateLimitRemainingSec <= 0) {
        clearRateLimitCooldown();
        return;
      }
      rateLimitMessage.textContent = `Too many requests (HTTP 429). Scanning paused to protect your session — please wait ${formatCountdown(rateLimitRemainingSec)} before trying again.`;
    }, 1_000);
  };

  const rebuildMatrix = (resetCache = true) => {
    if (resetCache) {
      currentResults = new Map();
      detectedClasses = new Set();
    }
    syncClassPillStyles();
    const activeStations = getActiveStations();
    const pairs = generateForwardRoutePairs(activeStations);
    matrixController = renderMatrixGrid({
      container: matrixCard,
      stations: activeStations,
      seatClass: selectedClass,
      stationTimes: liveStationTimes,
      onCellSelect: ({ origin, destination }) => {
        renderSplitTicketModal({
          host: modalHost,
          train: { ...selectedTrain, stations: activeStations },
          origin,
          destination,
          dateOfJourney: selectedDate,
          seatClass: selectedClass,
          resultsMap: currentResults,
        });
      },
    });
    if (!resetCache && currentResults.size > 0) {
      matrixController.applyResultsMap(currentResults, selectedClass);
      const cachedCount = pairs.filter((p) => currentResults.has(p.key)).length;
      const missingCount = pairs.length - cachedCount;
      setProgressText(
        missingCount === 0
          ? `All ${pairs.length} routes already loaded from memory • 100%`
          : `${cachedCount}/${pairs.length} routes loaded • Click Scan Matrix to fetch ${missingCount} remaining`,
        pairs.length === 0 ? 0 : Math.round((cachedCount / pairs.length) * 100),
      );
      return;
    }
    setProgressText(
      `Ready to scan ${pairs.length} routes (${activeStations.length} stations) • Click Scan Matrix`,
      0,
    );
  };

  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
  let liveRunningDays: string[] = [];

  const getWeekdayShort = (isoDate: string): string => {
    const [y, m, d] = isoDate.split('-').map(Number);
    if (!y || !m || !d) return '';
    return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? '';
  };

  const addDaysIso = (isoDate: string, days: number): string => {
    const [y, m, d] = isoDate.split('-').map(Number);
    const next = new Date(Date.UTC(y!, m! - 1, d! + days));
    return next.toISOString().slice(0, 10);
  };

  const isRunningOn = (isoDate: string): boolean =>
    liveRunningDays.length === 0 || liveRunningDays.includes(getWeekdayShort(isoDate));

  const findNextRunningDate = (isoDate: string): string | null => {
    for (let i = 1; i <= 7; i += 1) {
      const candidate = addDaysIso(isoDate, i);
      if (isRunningOn(candidate)) return candidate;
    }
    return null;
  };

  const offDayMessage = (isoDate: string): string =>
    `⚠ ${selectedTrain.name} (${selectedTrain.number}) is OFF on ${getWeekdayShort(isoDate)} • Runs: ${liveRunningDays.join(', ')}`;

  const syncRunningDaysStrip = (highlightIso: string = selectedDate) => {
    const selectedDay = getWeekdayShort(highlightIso);
    dateOffTag.hidden = isRunningOn(highlightIso);

    if (liveRunningDays.length === 0) {
      runningDaysRow.hidden = true;
      runningDaysRow.textContent = '';
      return;
    }

    runningDaysRow.hidden = false;
    runningDaysRow.textContent = '';
    runningDaysRow.appendChild(
      createEl(doc, 'span', 'mr-1 font-medium text-slate-500 dark:text-slate-400', 'Schedule:'),
    );

    for (const day of WEEKDAYS) {
      const runs = liveRunningDays.includes(day);
      const isSelected = day === selectedDay;
      const badge = createEl(
        doc,
        'span',
        runs
          ? `rounded-md px-2 py-0.5 font-semibold ${
              isSelected
                ? 'bg-emerald-500 text-white shadow-2xs'
                : 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300'
            }`
          : 'rounded-md bg-rose-500/12 px-2 py-0.5 font-semibold text-rose-700 dark:text-rose-300 line-through',
        runs ? day : `${day} OFF`,
      );
      badge.dataset.weekday = day;
      badge.dataset.running = String(runs);
      if (!runs) badge.setAttribute('aria-disabled', 'true');
      runningDaysRow.appendChild(badge);
    }
  };

  const syncLiveTrainRoute = async () => {
    const trainIdAtStart = selectedTrain.id;
    const dateAtStart = selectedDate;
    const live = await deps.loadLiveRoute(selectedTrain.number, selectedDate);
    if (
      !live ||
      live.stations.length < 2 ||
      selectedTrain.id !== trainIdAtStart ||
      selectedDate !== dateAtStart
    ) {
      return;
    }

    liveRunningDays = live.days;
    liveStationTimes = live.stationTimes ?? {};
    datePicker.setRunningDays(liveRunningDays);
    selectedTrain = {
      ...selectedTrain,
      stations: live.stations,
      origin: live.stations[0]!,
      destination: live.stations[live.stations.length - 1]!,
    };
    populateStationRangeOptions();
    rebuildMatrix();

    if (!isRunningOn(selectedDate)) {
      const offMessage = offDayMessage(selectedDate);
      const nextDate = findNextRunningDate(selectedDate);
      if (nextDate) {
        selectedDate = nextDate;
        datePicker.setValue(nextDate);
        setProgressText(`${offMessage} → moved to next running date ${nextDate}`, 0);
      } else {
        setProgressText(offMessage, 0);
      }
    }
    syncRunningDaysStrip();
  };

  const refreshSessionState = async (): Promise<SessionStatusResponse> => {
    const latest = await deps.requestSession();
    syncSessionBadgeUi(latest);
    return latest;
  };

  const runMatrixScan = async () => {
    const candidateDate = dateInput.value.trim();
    if (rateLimitRemainingSec > 0) {
      return;
    }
    if (!isValidIsoDate(candidateDate)) {
      setProgressText('Please select a valid journey date (YYYY-MM-DD) before scanning.', 0);
      return;
    }
    if (!isRunningOn(candidateDate)) {
      setProgressText(offDayMessage(candidateDate), 0);
      return;
    }
    selectedDate = candidateDate;

    const activeSession = await refreshSessionState();
    if (!activeSession.connected || !activeSession.session) {
      authMessage.textContent =
        'Active eticket.railway.gov.bd session required. Log in on the official portal and click Retry.';
      authBanner.hidden = false;
      return;
    }

    authBanner.hidden = true;
    const allPairs = generateForwardRoutePairs(getActiveStations());
    const pendingPairs = allPairs.filter((p) => {
      const existing = currentResults.get(p.key);
      return !existing || Boolean(existing.error);
    });
    // Put the longest/direct route first, then keep all remaining pairs in station order
    let longestIdx = -1;
    let maxSpan = -1;
    for (let i = 0; i < pendingPairs.length; i += 1) {
      const span = pendingPairs[i]!.destinationIndex - pendingPairs[i]!.originIndex;
      if (span > maxSpan) {
        maxSpan = span;
        longestIdx = i;
      }
    }
    const pairs =
      longestIdx > 0
        ? [
            pendingPairs[longestIdx]!,
            ...pendingPairs.slice(0, longestIdx),
            ...pendingPairs.slice(longestIdx + 1),
          ]
        : pendingPairs;
    if (pairs.length === 0) {
      setProgressText(`All ${allPairs.length} routes already loaded from memory • 100%`, 100);
      return;
    }
    isScanning = true;
    syncScanButtonUi();
    for (const pair of pairs) {
      const cell = matrixController?.getCellElement(pair.key);
      if (cell) {
        cell.className = 'rm-cell rm-tier-loading';
        cell.textContent = '…';
      }
    }
    setProgressText(`Scanning 0/${pairs.length} routes complete • 0%`, 0);

    try {
      const outcome = await deps.apiQueue.scanMatrix({
        trainNumber: selectedTrain.number,
        dateOfJourney: selectedDate,
        seatClass: selectedClass,
        pairs,
        session: activeSession.session,
        onCellUpdate: (cellResult) => {
          currentResults.set(cellResult.key, cellResult);
          for (const cls of Object.keys(cellResult.byClass) as SeatClass[]) {
            detectedClasses.add(cls);
          }
          syncClassPillStyles();
          matrixController?.updateCell(cellResult.key, cellResult, selectedClass);
        },
        onProgress: ({ completed, total, percentage }) => {
          setProgressText(
            `Scanning ${completed}/${total} routes complete • ${percentage}%`,
            percentage,
          );
        },
        onAuthExpired: (httpStatus) => {
          syncSessionBadgeUi({ connected: false, session: null, reason: 'EXPIRED_TOKEN' });
          authMessage.textContent = `Session expired (HTTP ${httpStatus}) mid-scan. Log in again on eticket.railway.gov.bd and click Retry.`;
          authBanner.hidden = false;
        },
        onRateLimit: (cooldownSeconds) => {
          startRateLimitCooldown(cooldownSeconds);
        },
      });

      const pct = outcome.total === 0 ? 0 : Math.round((outcome.completed / outcome.total) * 100);
      if (outcome.status === 'rate_limited') {
        setProgressText(
          `Scan stopped due to rate limit (HTTP 429) at ${outcome.completed}/${outcome.total} routes • ${pct}%`,
          pct,
        );
        matrixController?.applyResultsMap(currentResults, selectedClass);
      } else if (outcome.status === 'cancelled') {
        setProgressText(
          `Scan cancelled at ${outcome.completed}/${outcome.total} routes • ${pct}%`,
          pct,
        );
        matrixController?.applyResultsMap(currentResults, selectedClass);
      } else if (outcome.status === 'auth_expired') {
        setProgressText(
          `Scan paused (${outcome.completed}/${outcome.total} routes) • Re-authentication required`,
          pct,
        );
        matrixController?.applyResultsMap(currentResults, selectedClass);
      } else {
        setProgressText(
          `✔ Scanning ${outcome.completed}/${outcome.total} routes complete • 100%`,
          100,
        );
      }
    } finally {
      isScanning = false;
      syncScanButtonUi();
    }
  };

  themeToggleBtn.addEventListener('click', () => {
    syncThemeBtn(toggleDocumentTheme(doc, globalThis.localStorage ?? null));
  });
  statusBadge.addEventListener('click', () => void refreshSessionState());

  trainSearchInput.addEventListener('input', () => {
    trainSearchable.clearSearch();
    const prevId = selectedTrain.id;
    populateTrainOptions(trainSearchInput.value);
    if (selectedTrain.id !== prevId) {
      if (isScanning) {
        deps.apiQueue.cancelActiveScan();
        isScanning = false;
        syncScanButtonUi();
      }
      writePref(UI_STORAGE_KEYS.selectedTrainId, selectedTrain.id);
      populateStationRangeOptions();
      rebuildMatrix();
    }
  });

  trainSelect.addEventListener('change', () => {
    if (isScanning) {
      deps.apiQueue.cancelActiveScan();
      isScanning = false;
      syncScanButtonUi();
    }
    const picked = getTrainByIdOrNumber(trainSelect.value, catalog);
    if (picked) {
      selectedTrain = picked;
      writePref(UI_STORAGE_KEYS.selectedTrainId, selectedTrain.id);
      populateStationRangeOptions();
      rebuildMatrix();
      void syncLiveTrainRoute();
    }
  });

  fromSelect.addEventListener('change', () => {
    if (isScanning) {
      deps.apiQueue.cancelActiveScan();
      isScanning = false;
      syncScanButtonUi();
    }
    syncToOptionsForFrom();
    rebuildMatrix(false);
  });

  toSelect.addEventListener('change', () => {
    if (isScanning) {
      deps.apiQueue.cancelActiveScan();
      isScanning = false;
      syncScanButtonUi();
    }
    rebuildMatrix(false);
  });

  dateInput.addEventListener('change', () => {
    const candidate = dateInput.value.trim();
    if (!isValidIsoDate(candidate)) return;

    if (!isRunningOn(candidate)) {
      datePicker.setValue(selectedDate);
      syncRunningDaysStrip();
      dateOffTag.hidden = false;
      setProgressText(offDayMessage(candidate), 0);
      return;
    }

    selectedDate = candidate;
    datePicker.setValue(candidate);
    syncRunningDaysStrip();
    void syncLiveTrainRoute();
  });

  scanBtn.addEventListener('click', () => {
    if (isScanning) {
      deps.apiQueue.cancelActiveScan();
      return;
    }
    void runMatrixScan();
  });

  authRetryBtn.addEventListener('click', () => {
    if (!isScanning) void runMatrixScan();
  });

  exportCsvBtn.addEventListener('click', () => {
    const csv = buildMatrixCsv({
      train: { ...selectedTrain, stations: getActiveStations() },
      dateOfJourney: selectedDate,
      seatClass: selectedClass,
      resultsMap: currentResults,
    });
    deps.downloadCsv(csv, buildCsvFilename(selectedTrain.number, selectedDate, selectedClass));
  });

  copyMatrixBtn.addEventListener('click', () => {
    const tsv = buildMatrixClipboardTsv({
      train: { ...selectedTrain, stations: getActiveStations() },
      dateOfJourney: selectedDate,
      seatClass: selectedClass,
      resultsMap: currentResults,
    });
    void deps
      .clipboardWriteText(tsv)
      .then(() => {
        copyMatrixBtn.textContent = '✓ Copied!';
        setTimeout(() => {
          copyMatrixBtn.textContent = '⧉ Copy Matrix';
        }, 1200);
      })
      .catch(() => {
        copyMatrixBtn.textContent = 'Copy failed';
      });
  });

  populateTrainOptions('');
  populateStationRangeOptions();
  rebuildMatrix();
  await refreshSessionState();
  void syncLiveTrainRoute();
  return true;
}

export function initDashboard(
  root: HTMLElement | null = document.getElementById('dashboard-root'),
): boolean {
  if (!root) return false;
  void mountDashboard(root);
  return true;
}

export function bootstrapDashboard(doc: Document | null = globalThis.document ?? null): boolean {
  if (!doc) return false;
  return initDashboard(doc.getElementById('dashboard-root'));
}

bootstrapDashboard();
