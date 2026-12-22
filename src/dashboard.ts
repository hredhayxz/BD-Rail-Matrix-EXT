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
import { createEl } from './ui/dom';
import { type MatrixTableController, renderMatrixGrid } from './ui/renderMatrix';
import { renderSplitTicketModal } from './ui/splitTicketModal';
import { MatrixApiQueue } from './utils/apiQueue';
import {
  buildCsvFilename,
  buildMatrixClipboardTsv,
  buildMatrixCsv,
  triggerCsvDownload,
} from './utils/csvExport';
import { generateForwardRoutePairs } from './utils/matrixEngine';
import { applyThemeToDocument, resolveInitialTheme, toggleDocumentTheme } from './utils/theme';
import {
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

  const dateInput = createEl(doc, 'input', 'rm-input');
  dateInput.type = 'date';
  dateInput.id = 'dashboard-date-input';
  dateInput.value = selectedDate;
  dateInput.setAttribute('aria-label', 'Journey date');

  const classPillsGroup = createEl(
    doc,
    'div',
    'inline-flex flex-wrap items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] p-0.5',
  );
  classPillsGroup.id = 'dashboard-class-pills';
  classPillsGroup.setAttribute('role', 'group');

  const classButtons = new Map<SeatClass, HTMLButtonElement>();
  const syncClassPillStyles = () => {
    for (const cls of SEAT_CLASSES) {
      const btn = classButtons.get(cls);
      if (!btn) continue;
      const active = cls === selectedClass;
      btn.setAttribute('aria-pressed', String(active));
      btn.className = active ? 'rm-pill-active' : 'rm-pill-inactive';
      btn.textContent = active ? `✓ ${cls}` : cls;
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
  leftInputs.append(trainSelect, dateInput, classPillsGroup);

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
  progressBox.append(progressTrack, progressCaption);
  controlsCard.append(controlsRow, progressBox);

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

  const matrixCard = createEl(doc, 'section', 'rm-card p-4 sm:p-5');
  matrixCard.id = 'dashboard-matrix-card';

  const modalHost = createEl(doc, 'div');
  modalHost.id = 'dashboard-modal-host';

  main.append(controlsCard, authBanner, matrixCard);

  // Unofficial Read-Only Footer
  const footer = createEl(
    doc,
    'footer',
    'py-4 px-4 text-center text-xs text-slate-500 dark:text-slate-400',
  );
  const officialLink = createEl(
    doc,
    'a',
    'font-semibold text-emerald-600 dark:text-emerald-400 hover:underline',
    'eticket.railway.gov.bd',
  );
  officialLink.href = OFFICIAL_PORTAL_CONFIG.homeUrl;
  officialLink.target = '_blank';
  officialLink.rel = 'noopener noreferrer';

  const repoLink = createEl(
    doc,
    'a',
    'font-semibold text-emerald-600 dark:text-emerald-400 hover:underline',
    OFFICIAL_PORTAL_CONFIG.repoSlug,
  );
  repoLink.href = OFFICIAL_PORTAL_CONFIG.repoUrl;
  repoLink.target = '_blank';
  repoLink.rel = 'noopener noreferrer';

  footer.append(
    createEl(
      doc,
      'span',
      undefined,
      'Disclaimer: This is an unofficial, open-source informational tool. Not affiliated with Bangladesh Railway or Shohoz. Purchase official tickets at ',
    ),
    officialLink,
    createEl(doc, 'span', undefined, '. | GitHub: '),
    repoLink,
  );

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
  };

  const rebuildMatrix = () => {
    currentResults = new Map();
    const pairs = generateForwardRoutePairs(selectedTrain.stations);
    matrixController = renderMatrixGrid({
      container: matrixCard,
      stations: selectedTrain.stations,
      seatClass: selectedClass,
      onCellSelect: ({ origin, destination }) => {
        renderSplitTicketModal({
          host: modalHost,
          train: selectedTrain,
          origin,
          destination,
          dateOfJourney: selectedDate,
          seatClass: selectedClass,
          resultsMap: currentResults,
        });
      },
    });
    setProgressText(`Ready to scan ${pairs.length} routes • Select date & click Scan Matrix`, 0);
  };

  const refreshSessionState = async (): Promise<SessionStatusResponse> => {
    const latest = await deps.requestSession();
    syncSessionBadgeUi(latest);
    return latest;
  };

  const runMatrixScan = async () => {
    const candidateDate = dateInput.value.trim();
    if (!isValidIsoDate(candidateDate)) {
      setProgressText('Please select a valid journey date (YYYY-MM-DD) before scanning.', 0);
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
    const pairs = generateForwardRoutePairs(selectedTrain.stations);
    currentResults = new Map();
    isScanning = true;
    syncScanButtonUi();
    matrixController?.markAllPendingLoading();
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
      });

      const pct = outcome.total === 0 ? 0 : Math.round((outcome.completed / outcome.total) * 100);
      if (outcome.status === 'cancelled') {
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
    const prevId = selectedTrain.id;
    populateTrainOptions(trainSearchInput.value);
    if (selectedTrain.id !== prevId) {
      writePref(UI_STORAGE_KEYS.selectedTrainId, selectedTrain.id);
      rebuildMatrix();
    }
  });

  trainSelect.addEventListener('change', () => {
    if (isScanning) deps.apiQueue.cancelActiveScan();
    const picked = getTrainByIdOrNumber(trainSelect.value, catalog);
    if (picked) {
      selectedTrain = picked;
      writePref(UI_STORAGE_KEYS.selectedTrainId, selectedTrain.id);
      rebuildMatrix();
    }
  });

  dateInput.addEventListener('change', () => {
    if (isValidIsoDate(dateInput.value.trim())) selectedDate = dateInput.value.trim();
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
      train: selectedTrain,
      dateOfJourney: selectedDate,
      seatClass: selectedClass,
      resultsMap: currentResults,
    });
    deps.downloadCsv(csv, buildCsvFilename(selectedTrain.number, selectedDate, selectedClass));
  });

  copyMatrixBtn.addEventListener('click', () => {
    const tsv = buildMatrixClipboardTsv({
      train: selectedTrain,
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
  rebuildMatrix();
  await refreshSessionState();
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
