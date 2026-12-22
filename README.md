# BD Rail Matrix

Ultra-lightweight, zero-framework, open-source **Manifest V3** browser extension (Chrome & Edge) for exploring live Bangladesh Railway intercity seat availability matrices locally using your own active session.

## Privacy & Safety Pledge

- **100% Client-Side & Zero Backend**: No external servers, databases, analytics, or remote token storage. Everything executes strictly inside your local browser memory.
- **Read-Only & Informational**: Never performs auto-booking, seat holding, or payment actions. Purchase official tickets exclusively on [eticket.railway.gov.bd](https://eticket.railway.gov.bd/).
- **Zero Runtime Dependencies**: Built with pure Vanilla TypeScript, Vite, and Tailwind CSS for instant startup and an ultra-small production bundle (~15–25 KB JS).

## Material Design 3 Matrix Dashboard (`dashboard.html` + `src/dashboard.ts`)

- **Live Header & Quick Filter**: Real-time session connection pill (`Connected to eticket.railway.gov.bd` / `Disconnected - Log in on Official Site`), instant train/station filter input, persistent Light/Dark theme toggle, and one-click `Open Official Site` launcher.
- **Interactive Route Controls**: Searchable intercity train selector, journey date picker (defaulting to tomorrow), segmented class pills (`S_CHAIR`, `SNIGDHA`, `F_BERTH`, `AC_B`, `AC_S`) with zero-network `O(1)` matrix re-projection, `Scan Matrix` / `Cancel` button, `Export CSV`, `Copy Matrix`, and live progress bar (`Scanning X/Y routes complete • X%`).
- **Graceful `401`/`403` Mid-Scan Recovery**: Automatically pauses active scans when a railway token expires mid-scan, surfaces an inline re-authentication banner, and resumes with a one-click `Retry` button.

## RFC-4180 CSV & Clipboard Matrix Export

`src/utils/csvExport.ts` provides one-click local matrix exporting:

- **Excel-Ready UTF-8 CSV Export**: Prepends a UTF-8 BOM on download so Bangladeshi Taka (`৳`) fare symbols render cleanly in Excel, LibreOffice, and Numbers.
- **Clipboard TSV Copy**: Formats tab-separated tables ready to paste directly into Google Sheets, Notion, or chat apps.
- **Spreadsheet Formula-Injection Defense**: Neutralizes fields beginning with `=`, `+`, `-`, `@`, `\t`, or `\r` per OWASP CSV security guidelines.

## Dual-Sticky Matrix Grid & Split-Ticket Helper Panel

- **Dual-Sticky Table (`src/ui/renderMatrix.ts`)**: Renders `Origin × Destination` grids via `DocumentFragment` with both a sticky left `Origin` column and a sticky top `Destination` header row. Incremental batch updates target individual `<td data-pair="...">` elements in `O(1)` via an in-memory `Map` without re-rendering the table.
- **MD3 Heat-Map Color Coding**: Soft emerald (`10+` available seats), amber (`1–9` low seats), coral/rose (`0` sold out), and neutral gray (`—` diagonal / reverse / N/A), paired with an inline color legend.
- **Interactive Split-Ticket Drawer (`src/ui/splitTicketModal.ts`)**: Clicking or pressing `Enter` on any route cell displays direct segment status alongside ranked 2-leg split-ticket alternatives and direct official booking links to `eticket.railway.gov.bd`.

## Batched API Queue, Smart Multi-Class Cache & Resilience

`src/utils/apiQueue.ts` implements a polite, fault-tolerant request scheduler (`MatrixApiQueue`):

- **Controlled Concurrency**: Executes at most `3` requests concurrently with a `350 ms` pause between batches.
- **60-Second Multi-Class In-Memory Cache**: Reuses parsed `seat_types` responses across seat-class filter toggles (`S_CHAIR`, `SNIGDHA`, `F_BERTH`, `AC_B`, `AC_S`) within `60 s` with zero redundant network requests.
- **Exponential Backoff & Timeout Protection**: Retries transient `429` (honoring `Retry-After`) and `5xx` or network timeouts up to `2` times while avoiding useless retries on deterministic `4xx` or malformed JSON responses.
- **Mid-Scan `401`/`403` Halt & Instant `AbortController` Cancellation**: Immediately stops remaining batches if a session expires mid-scan or when the user clicks `Cancel`.

## Matrix Engine & Split-Ticket Solver

`src/utils/matrixEngine.ts` powers the core route computation and multi-schema parsing pipeline:

- **Forward-Only Station Pair Generator**: Produces strictly ordered `(originIndex < destinationIndex)` route pairs (`N × (N − 1) / 2`) while eliminating empty, duplicate, self, and reverse pairs.
- **Multi-Schema Shohoz Response Parser**: Supports both nested `seat_types[]` (`online + offline` seat counts + `fare + vat_amount`) and flat `seat_class` trip responses with exact word-boundary train-number matching and non-negative numeric clamping.
- **2-Leg Split-Ticket Helper**: Automatically identifies intermediate `Origin → Via → Destination` combinations when direct seats are sold out, ranking options by highest bottleneck seat count and lowest combined fare.

## Popup Launcher & Background Session Coordinator

- **Quick-Launch Popup (`popup.html` + `src/popup.ts`)**: Displays live session connection status (`Connected to eticket.railway.gov.bd` vs `Disconnected - Log in on Official Site`), actionable troubleshooting hints, a persistent Light/Dark theme switch, a direct button to open `eticket.railway.gov.bd`, and a one-click launcher for the full-page Matrix Dashboard.
- **MV3 Service Worker (`src/background.ts`)**: Coordinates `GET_RAIL_SESSION` across open official railway tabs (with automatic `chrome.scripting.executeScript` fallback for pre-existing tabs), focuses or opens `dashboard.html`, and enforces origin-whitelisted navigation.

## On-Demand Local Session Reader

`src/content.ts` and `src/utils/sessionValidator.ts` inspect `localStorage` on `https://eticket.railway.gov.bd` **only** when explicitly queried via `GET_RAIL_SESSION`:

- Enforces strict origin validation (`https://eticket.railway.gov.bd`).
- Extracts `token`, `x-device-key` (`ssdk`), and `x-device-id` (`uuid`) without persisting them to disk or external servers.
- Verifies JWT `exp` claims locally to detect expired sessions upfront and rejects any malformed or control-character values.

## Bundled Intercity Train Catalog

`src/data/trains.json` bundles ordered route stoppages and supported seat classes (`S_CHAIR`, `SNIGDHA`, `F_BERTH`, `AC_B`, `AC_S`) for major Bangladesh Railway intercity trains, isolated into a separate static data chunk during build:

- **Dhaka ↔ Khulna / Benapole**: Sundarban Express (`725`/`726`), Chitra Express (`763`/`764`), Benapole Express (`796`)
- **Dhaka ↔ Rajshahi**: Silkcity Express (`753`/`754`), Padma Express (`759`/`760`)
- **Dhaka ↔ Chattogram**: Subarna Express (`701`/`702`), Sonar Bangla Express (`787`/`788`), Mahanagar Provati (`704`)
- **Dhaka ↔ Sylhet & Rangpur**: Parabat Express (`709`), Rangpur Express (`771`)

## Manifest V3 Permissions & Security Scope

BD Rail Matrix requests the minimum Chrome/Edge permissions required to function locally:

| Permission / Host                  | Purpose                                                                                                               |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `storage`                          | Persists local UI preferences (such as Light/Dark theme selection).                                                   |
| `activeTab` & `scripting`          | Reads your active `eticket.railway.gov.bd` session headers on demand when opening or refreshing the Matrix Dashboard. |
| `https://eticket.railway.gov.bd/*` | Detects whether you are signed in on the official railway portal.                                                     |
| `https://railspaapi.shohoz.com/*`  | Executes read-only route seat-availability queries directly from your browser.                                        |

Content Security Policy (`script-src 'self'; object-src 'self'`) prevents remote code execution and unauthorized external network script loading.

## Isolated API & Rate-Limit Configuration

All endpoint URLs, header names (`Authorization`, `x-device-key`, `x-device-id`), and polite rate-limiting defaults are strictly isolated in `src/config/apiConfig.ts`:

- **Concurrency Limit**: Max `3` requests per batch
- **Inter-Batch Delay**: `350 ms` between batches
- **In-Memory Cache TTL**: `60 s` per `(origin, destination, date)` tuple
- **Retry Policy**: Up to `2` exponential-backoff retries on transient `429`/`5xx` responses

## Tech Stack & Tooling

- **Language**: TypeScript (strict mode)
- **Bundler**: Vite dual-pass Manifest V3 builder (ES modules for UI/Service Worker + isolated IIFE for Content Script)
- **Styling**: Tailwind CSS (Material Design 3 Light & Dark themes)
- **Quality & Testing**: Vitest + `happy-dom` + V8 coverage thresholds, ESLint, Prettier, and GitHub Actions CI

## Local Development

```bash
# Install dependencies
npm ci

# Run type-check, lint, format check, unit/DOM coverage suite, and production build
npm run verify
```

## Legal Disclaimer

This is an unofficial, open-source informational tool and is **not** affiliated with, endorsed by, or connected to Bangladesh Railway or Shohoz. Always purchase official tickets directly at [https://eticket.railway.gov.bd/](https://eticket.railway.gov.bd/).

## License

MIT © [Md Alhaz Mondal Hredhay (hredhayxz)](https://github.com/hredhayxz)
