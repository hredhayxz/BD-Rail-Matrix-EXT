# BD Rail Matrix (`BD-Rail-Matrix-EXT`)

[![CI](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/actions/workflows/ci.yml/badge.svg)](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/actions/workflows/ci.yml)
[![Release](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/actions/workflows/release.yml/badge.svg)](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-10B981.svg)](./LICENSE)
[![Manifest V3](https://img.shields.io/badge/Chrome%20%2F%20Edge-Manifest%20V3-059669.svg)](./public/manifest.json)

Ultra-lightweight, zero-framework, open-source **Manifest V3** browser extension (Chrome & Microsoft Edge) for inspecting live Bangladesh Railway intercity `Origin × Destination` seat availability matrices locally using your own active browser session.

---

## 1. Privacy, Security & Legal Safety Guarantees

- **100% Client-Side & Zero Backend**: No remote servers, no proxy APIs, no databases, no analytics, and zero telemetry. Every computation runs exclusively inside your local browser memory.
- **Zero Credential Collection**: Never prompts for, reads, or stores passwords, phone numbers, NIDs, or payment details. Active session headers (`token`, `x-device-key`, `x-device-id`) are read strictly on demand from `https://eticket.railway.gov.bd` and sent solely to the official `https://railspaapi.shohoz.com` endpoint.
- **Read-Only & Informational**: Contains **no** auto-booking, ticket-holding, seat-locking, or checkout automation. Always purchase tickets directly on the official Bangladesh Railway portal: **[https://eticket.railway.gov.bd/](https://eticket.railway.gov.bd/)**.
- **Zero Runtime Supply-Chain Surface**: Built with **0 runtime npm dependencies** (pure Vanilla TypeScript + Tailwind CSS static utilities), strict Manifest V3 CSP (`script-src 'self'; object-src 'self'`), pure DOM text rendering (`textContent`), and OWASP CSV formula-injection neutralization.

---

## 2. Key Engineering Highlights

- **Ultra-Small Footprint (~17.5 KB Gzipped Core JS)**: Instant popup and full-page dashboard startup without React, Preact, or virtual-DOM runtime overhead.
- **Fully Dynamic Live Routes, Classes & Schedule Sync**:
  - Fetches ordered station stops and running weekdays dynamically from the public `POST /v1.0/web/train-routes` endpoint (no hardcoded station names or off-days; offline fallback via `src/data/trains.json`).
  - Displays a live 7-day **Schedule strip** marking `OFF` days clearly, shows an inline **`OFF` tag** next to the date picker when an off-day is blocked, auto-advances to the next running date on load, and prevents wasted API scans on off-days.
  - Supports **From / To sub-route slicing** so users can scan only the exact corridor they care about (reducing API calls drastically).
  - Supports all **10 official seat classes** (`S_CHAIR`, `SNIGDHA`, `F_BERTH`, `F_SEAT`, `F_CHAIR`, `AC_B`, `AC_S`, `AC_CHAIR`, `SHOVAN`, `SHULOV`) and dynamically hides classes absent on the selected train.
- **Dual-Sticky Material Design 3 Matrix Grid**:
  - Sticky left `Origin` station column + sticky top `Destination` header row + dual-sticky corner cell (omits redundant first destination column and final origin row).
  - Built once via `DocumentFragment` and updated incrementally in `O(1)` per route cell via `data-pair` attributes without full-table re-renders.
  - Clean Light & Dark MD3 themes (`#10B981` emerald primary, `#0B0F19` deep dark surface) persisted locally.
- **Smart Multi-Class 60s Cache & Polite Rate-Limited Queue**:
  - Uses sequential pacing (`1` request at a time, `1200 ms` delay) to avoid Shohoz HTTP `429` rate limits.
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
        DASH --> Q["MatrixApiQueue (1 req / 1200ms + 60s Cache)"]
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

### Option A — Chrome / Edge / Brave (From GitHub Releases)

1. Download the latest `bd-rail-matrix-chrome-v0.0.1.zip` from [GitHub Releases](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/releases).
2. Extract the `.zip` archive to a folder on your computer.
3. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge) and enable **Developer mode**.
4. Click **Load unpacked** and select the extracted folder.
5. Sign in to your account on [https://eticket.railway.gov.bd/](https://eticket.railway.gov.bd/), click the **BD Rail Matrix** toolbar icon, and click **Open Matrix Dashboard**.

### Option B — Firefox (From GitHub Releases)

1. Download `bd-rail-matrix-firefox-v0.0.1.zip` from [GitHub Releases](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/releases).
2. Open `about:debugging#/runtime/this-firefox` in Firefox.
3. Click **Load Temporary Add-on…** and select `bd-rail-matrix-firefox-v0.0.1.zip` (or the `manifest.json` inside `dist-firefox/`).
4. Sign in to [https://eticket.railway.gov.bd/](https://eticket.railway.gov.bd/) and open **BD Rail Matrix** from the toolbar.

### Option C — Build Locally from Source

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

```mermaid
flowchart LR
    A["🔐 1. Sign in on eticket.railway.gov.bd"] --> B["🧩 2. Open BD Rail Matrix"]
    B --> C["🚆 3. Pick Train, From / To & Date"]
    C --> D["⚡ 4. Click Scan Matrix"]
    D --> E["🟩🟨🟥 5. View Seats, Split-Ticket & CSV"]
```

### English Guide

1. **🔐 Sign In First**: Open [eticket.railway.gov.bd](https://eticket.railway.gov.bd/) and log into your account (keep the tab open).
2. **🧩 Launch Dashboard**: Click the **BD Rail Matrix** icon in your toolbar → confirm **● Connected** → click **Open Matrix Dashboard**.
3. **🚆 Choose Route & Date**:
   - Select your train (routes & running days sync live from the API).
   - Pick **From** and **To** stations to scan only the sub-route you need (saves API calls!).
   - Choose a date inside the **10-day advance booking window** (`OFF` days are visually marked and disabled).
4. **⚡ Scan Matrix**: Click **Scan Matrix** (requests are paced safely to avoid HTTP `429`). Toggle any available seat class pill instantly with zero extra API calls.
5. **🟩🟨🟥 Explore & Export**:
   - **Green**: 10+ seats • **Amber**: 1–9 seats • **Red**: 0 seats (Sold Out)
   - Click any cell for **2-leg Split-Ticket** suggestions & direct official booking links.
   - Use **Export CSV** or **Copy Matrix** anytime.

### বাংলা নির্দেশিকা (How to Use)

1. **🔐 আগে লগইন করুন**: [eticket.railway.gov.bd](https://eticket.railway.gov.bd/) ওপেন করে আপনার অ্যাকাউন্টে লগইন করুন (ট্যাবটি খোলা রাখুন)।
2. **🧩 ড্যাশবোর্ড খুলুন**: ব্রাউজার টুলবার থেকে **BD Rail Matrix** আইকনে ক্লিক করে **`● Connected`** দেখে **Open Matrix Dashboard** চাপুন।
3. **🚆 ট্রেন, স্টেশন ও তারিখ বেছে নিন**:
   - আপনার ট্রেন সিলেক্ট করুন (রুট ও অফ-ডে API থেকে লাইভ চলে আসে)।
   - শুধু প্রয়োজনীয় **From** ও **To** স্টেশন সিলেক্ট করলে API কল অনেক কমে যাবে।
   - আজ থেকে সর্বোচ্চ **১০ দিনের** মধ্যে রানিং তারিখ বেছে নিন (`OFF` দিনগুলো ক্যালেন্ডারেই লাল ও **disabled** থাকে)।
4. **⚡ স্ক্যান করুন**: **Scan Matrix** বাটনে ক্লিক করুন (রেট-লিমিট এড়াতে রিকোয়েস্ট ধীরে ও নিরাপদে যায়)। স্ক্যান শেষে ক্লাস পিল বদলালে নতুন কোনো API কল ছাড়াই সাথে সাথে দেখাবে।
5. **🟩🟨🟥 সিট দেখুন ও এক্সপোর্ট করুন**:
   - **সবুজ**: ১০+ সিট • **হলুদ**: ১–৯ সিট • **লাল**: ০ সিট (Sold Out)
   - যেকোনো সেলে ক্লিক করে **Split-Ticket** বিকল্প ও অফিসিয়াল বুকিং লিংক দেখুন।
   - প্রয়োজনে **Export CSV** বা **Copy Matrix** ব্যবহার করুন।

---

## 5. Quality Verification & CI/CD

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
