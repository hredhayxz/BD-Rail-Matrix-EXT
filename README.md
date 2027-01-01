# BD Rail Matrix (`BD-Rail-Matrix-EXT`)

[![CI](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/actions/workflows/ci.yml/badge.svg)](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/actions/workflows/ci.yml)
[![Release](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/actions/workflows/release.yml/badge.svg)](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-10B981.svg)](./LICENSE)
[![Manifest V3](https://img.shields.io/badge/Chrome%20%7C%20Edge%20%7C%20Brave%20%7C%20Firefox-Manifest%20V3-059669.svg)](./public/manifest.json)
[![Trains](https://img.shields.io/badge/Official%20Trains-164-10B981.svg)](./TRAIN_LIST.md)
[![How to Use](https://img.shields.io/badge/Docs-How%20to%20Use-10B981.svg)](./HOW_TO_USE.md)

Ultra-lightweight, zero-framework, open-source **Manifest V3** browser extension for **Google Chrome, Microsoft Edge, Brave, Opera, Vivaldi, Arc (Chromium)** and **Mozilla Firefox** for inspecting live Bangladesh Railway `Origin × Destination` seat availability matrices locally using your own active browser session.

> **Disclaimer:** This is an **unofficial, open-source informational tool** not affiliated with, endorsed by, or connected to **Bangladesh Railway** or **Shohoz-Synesis-Vincen JV**. It is strictly read-only—always book tickets directly on [https://eticket.railway.gov.bd/](https://eticket.railway.gov.bd/).

---

## Light & Dark Theme Preview

|                            Light Theme                            |                           Dark Theme                            |
| :---------------------------------------------------------------: | :-------------------------------------------------------------: |
| ![BD Rail Matrix Light Theme](./docs/screenshots/light-theme.jpg) | ![BD Rail Matrix Dark Theme](./docs/screenshots/dark-theme.jpg) |

---

## 1. Privacy, Security & Legal Safety Guarantees

- **100% Client-Side & Zero Backend**: No remote servers, no proxy APIs, no databases, no analytics, and zero telemetry. Every computation runs exclusively inside your local browser memory.
- **Zero Credential Collection**: Never prompts for, reads, or stores passwords, phone numbers, NIDs, or payment details. Active session headers (`token`, `x-device-key`, `x-device-id`) are read strictly on demand from `https://eticket.railway.gov.bd` and sent solely to the official `https://railspaapi.shohoz.com` endpoint.
- **Read-Only & Informational**: Contains **no** auto-booking, ticket-holding, seat-locking, or checkout automation. Always purchase tickets directly on the official Bangladesh Railway portal: **[https://eticket.railway.gov.bd/](https://eticket.railway.gov.bd/)**.
- **Zero Runtime Supply-Chain Surface**: Built with **0 runtime npm dependencies** (pure Vanilla TypeScript + Tailwind CSS static utilities), strict Manifest V3 CSP (`script-src 'self'; object-src 'self'`), pure DOM text rendering (`textContent`), and OWASP CSV formula-injection neutralization.
- **Chrome Web Store Listing Draft**: See **[STORE_LISTING.md](./STORE_LISTING.md)** for ready-to-paste store metadata.
- **Full Privacy Policy**: See **[PRIVACY.md](./PRIVACY.md)** for the Chrome Web Store-ready privacy policy and permission justifications.

---

## 2. Key Engineering Highlights

- **Ultra-Small Footprint (~19 KB Gzipped Core JS)**: Instant popup and full-page dashboard startup without React, Preact, or virtual-DOM runtime overhead.
- **Complete Official Catalog (All 164 Trains Included)**:
  - Ships with all **164** official Bangladesh Railway trains listed on `eticket.railway.gov.bd/train-information` — see **[TRAIN_LIST.md](./TRAIN_LIST.md)** for the full table.
  - Fetches ordered station stops and running weekdays dynamically from the public `POST /v1.0/web/train-routes` endpoint (offline fallback via `src/data/trains.json`, gzipped to just `7.04 KB`).
  - Displays a live 7-day **Schedule strip** marking `OFF` days clearly, shows an inline **`OFF` tag** next to the date picker when an off-day is blocked, enforces the **7-day advance booking window**, auto-advances to the next running date on load, and prevents wasted API scans on off-days.
  - Supports **From / To sub-route slicing** so users can scan only the exact corridor they care about (reducing API calls drastically).
  - Supports all **10 official seat classes** (`S_CHAIR`, `SNIGDHA`, `F_BERTH`, `F_SEAT`, `F_CHAIR`, `AC_B`, `AC_S`, `AC_CHAIR`, `SHOVAN`, `SHULOV`) and dynamically hides classes absent on the selected train.
- **Dual-Sticky Material Design 3 Matrix Grid**:
  - Sticky left `Origin` station column + sticky top `Destination` header row + dual-sticky corner cell (omits redundant first destination column and final origin row).
  - Built once via `DocumentFragment` and updated incrementally in `O(1)` per route cell via `data-pair` attributes without full-table re-renders.
  - Clean Light & Dark MD3 themes (`#10B981` emerald primary, `#0B0F19` deep dark surface) persisted locally.
- **Smart Multi-Class 60s Cache & Polite Rate-Limited Queue**:
  - Uses sequential pacing (`1` request at a time, `1100 ms` delay) to avoid Shohoz HTTP `429` rate limits.
  - **2× HTTP `429` Auto-Stop Guard**: Immediately halts scanning after 2 rate-limit responses and displays a live countdown timer (`Retry-After + 10s` safety buffer, or `02:00` default) until ready to retry.
  - **Incremental Sub-Route Scanning**: Changing `From` / `To` on the same train and date keeps already-loaded route data in memory and fetches only missing pairs.
  - **Live Seat Class Totals**: Displays total available seats on class filter pills (e.g., `S_CHAIR (42)`) as scan data arrives (never shows `(0)` before scanning).
  - Caches multi-class `seat_types` responses in memory for `60 s`, allowing instant `O(1)` toggling across available seat classes with zero redundant network traffic.
  - Exponential backoff (`maxRetries: 3`, starting at `2500 ms`) on HTTP `429`/`5xx` and transient timeouts, plus instant `AbortController` cancellation.
- **Graceful Mid-Scan `401`/`403` Recovery**: Automatically pauses remaining batches if a railway session expires mid-scan and displays an inline re-login banner with a one-click `Retry` action.
- **2-Leg Split-Ticket Solver**: Clicking any route cell opens a lightweight split-ticket panel showing direct availability alongside ranked `Origin → Via → Destination` combinations on the same train, with direct official booking links.
- **Excel-Ready CSV & Clipboard TSV Export**: Exports UTF-8 BOM CSV files (preserving `৳` Taka symbols in Excel) and tab-separated clipboard tables with OWASP formula-injection protection.

---

## 3. Architecture

```mermaid
flowchart LR
    subgraph Official["eticket.railway.gov.bd Tab"]
        LS[("localStorage")] -->|"On-demand GET_RAIL_SESSION"| CS["content.js (IIFE)"]
    end

    subgraph Extension["BD Rail Matrix (Manifest V3)"]
        POP["popup.ts"] --> BG["background.ts (Service Worker)"]
        DASH["dashboard.ts"] --> BG
        BG --> CS
        DASH --> LR["liveRoutes.ts (train-routes API)"]
        DASH --> ENG["matrixEngine.ts + csvExport.ts"]
        DASH --> Q["MatrixApiQueue (1 req / 1100ms + 60s Cache)"]
        Q -->|"O(1) data-pair update"| UI["renderMatrix.ts + splitTicketModal.ts"]
    end

    LR -->|"Public POST train-routes"| API["railspaapi.shohoz.com"]
    Q -->|"Read-only GET search-trips-v2"| API
```

### Project Structure

```text
├── .github/workflows/
│   ├── ci.yml                     # PR & push quality gate (tsc, eslint, prettier, vitest coverage, build)
│   └── release.yml                # Automated bd-rail-matrix-v<version>.zip packaging & GitHub Release
├── public/
│   ├── icons/                     # 16x16, 48x48, 128x128 PNGs + vector icon.svg
│   └── manifest.json              # Strict Manifest V3 configuration
├── scripts/
│   ├── build.mjs                  # Dual-pass Vite MV3 builder + JS bundle reporter
│   └── generate-icons.mjs         # Deterministic anti-aliased PNG icon generator
├── src/
│   ├── config/apiConfig.ts        # Isolated endpoints, headers, rate limits, date & URL builders
│   ├── data/trains.json           # Ordered intercity train stoppages & seat classes
│   ├── styles/main.css            # Tailwind CSS v4 MD3 Light/Dark component styles
│   ├── types/rail.ts              # Shared strict TypeScript domain models
│   ├── ui/                        # Pure DOM DocumentFragment matrix & split-ticket modal renderers
│   ├── utils/                     # Live routes, matrix engine, API queue, session validator, CSV exporter
│   ├── background.ts              # MV3 service worker session & tab coordinator
│   ├── content.ts                 # On-demand eticket.railway.gov.bd session reader
│   ├── dashboard.ts               # Full-page MD3 Matrix Dashboard controller
│   └── popup.ts                   # Quick-launch extension popup controller
└── tests/                         # Exhaustive Vitest + happy-dom unit & combination integration suite
```

---

## 4. Installation (Chrome / Edge / Brave / Firefox)

### Option A — Chrome / Edge / Brave / Opera / Vivaldi / Arc (Chromium)

1. Download the latest `bd-rail-matrix-chrome-edge-brave-v0.0.3.zip` from [GitHub Releases](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/releases).
2. Extract the `.zip` archive (it extracts cleanly into a single `bd-rail-matrix-chrome-edge-brave-v0.0.3/` folder on Windows WinRAR/7-Zip, macOS, and Linux).
3. Open `chrome://extensions`, `edge://extensions`, or `brave://extensions` and enable **Developer mode**.
4. Click **Load unpacked** and select the extracted `bd-rail-matrix-chrome-edge-brave-v0.0.3/` folder.
5. Sign in to your account on [https://eticket.railway.gov.bd/](https://eticket.railway.gov.bd/), click the **BD Rail Matrix** toolbar icon, and click **Open Matrix Dashboard**.

### Option B — Firefox (From GitHub Releases)

1. Download `bd-rail-matrix-firefox-v0.0.3.zip` from [GitHub Releases](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/releases).
2. Open `about:debugging#/runtime/this-firefox` in Firefox.
3. Click **Load Temporary Add-on…** and select `bd-rail-matrix-firefox-v0.0.3.zip` (or the `manifest.json` inside `dist-firefox/`).
4. Sign in to [https://eticket.railway.gov.bd/](https://eticket.railway.gov.bd/) and open **BD Rail Matrix** from the toolbar.

### Option C — Mobile Usage (Android via Kiwi Browser / Lemur Browser)

Desktop Chrome on Android does not support extensions, so use **Kiwi Browser** or **Lemur Browser** (both support Manifest V3 `.zip` extensions):

1. Download `bd-rail-matrix-chrome-edge-brave-v0.0.3.zip` on your Android phone from [GitHub Releases](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/releases).
2. Open **Kiwi Browser** (or **Lemur Browser**) → go to the **Extensions** menu (`chrome://extensions`).
3. Toggle **Developer mode** ON.
4. Tap **+(from .zip/.crx/.user.js)** and select the downloaded `bd-rail-matrix-chrome-edge-brave-v0.0.3.zip` file.
5. Sign in to [https://eticket.railway.gov.bd/](https://eticket.railway.gov.bd/) in a tab, open the browser menu, tap **BD Rail Matrix**, and launch **Open Matrix Dashboard**.

### Option D — Build Locally from Source

```bash
git clone https://github.com/hredhayxz/BD-Rail-Matrix-EXT.git
cd BD-Rail-Matrix-EXT
npm ci
npm run verify
```

Then load:

- **Chrome / Edge / Brave**: `dist/` via **Load unpacked**.
- **Firefox**: `dist-firefox/manifest.json` via `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…**.

---

## 5. How to Use (English & বাংলা)

![BD Rail Matrix Install Walkthrough](./docs/how-to-install.svg)

![BD Rail Matrix Usage Preview](./docs/how-to-use.svg)

See the complete icon-free bilingual guide in **[HOW_TO_USE.md](./HOW_TO_USE.md)**.

---

## 5. Quality Verification & CI/CD

Verified on `v0.0.3` (`15/15` test suites, `60/60` tests passing, core JS `21.01 KB` gzipped). See **[RELEASE_NOTES.md](./RELEASE_NOTES.md)** for full release details.

Every Pull Request enforces zero-error execution across static analysis, coverage thresholds, and production bundling:

```bash
npm run typecheck      # Strict TypeScript compiler check (tsc --noEmit)
npm run lint           # ESLint flat-config static analysis
npm run format:check   # Prettier code style verification
npm run test:coverage  # Vitest + happy-dom unit/DOM suite with V8 coverage thresholds
npm run build          # Dual-pass Manifest V3 production bundle + size report
```

---

## Legal Disclaimer

**BD Rail Matrix** is an independent, unofficial, open-source informational utility created for educational and route-planning convenience. It is **not** affiliated with, endorsed by, sponsored by, or connected to **Bangladesh Railway** or **Shohoz-Synesis-Vincen JV**. Always purchase official railway tickets directly on [https://eticket.railway.gov.bd/](https://eticket.railway.gov.bd/).

## Developer

**Md Alhaz Mondal Hredhay** — [GitHub (@hredhayxz)](https://github.com/hredhayxz) • [LinkedIn](https://www.linkedin.com/in/hredhayxz/)

## License

MIT © [Md Alhaz Mondal Hredhay (`hredhayxz`)](https://github.com/hredhayxz)
