# Release Notes — BD Rail Matrix v0.0.1

**Release Date:** December 23, 2026  
**Repository:** [https://github.com/hredhayxz/BD-Rail-Matrix-EXT](https://github.com/hredhayxz/BD-Rail-Matrix-EXT)

## Highlights

- **All 164 Official Bangladesh Railway Trains**: Complete catalog synced with live routes, running days, and off-day markers from `POST /v1.0/web/train-routes`.
- **Origin × Destination Matrix Grid**: Color-coded heat-map (`Green` 10+, `Amber` 1–9, `Red` 0 seats, `—` no allocation, `✕` invalid/reverse route) with sticky row and column headers.
- **Departure & Arrival Times**: Displays `Dep <time>` and `Arr <time>` directly in station headers with zero extra API calls.
- **2-Leg Split-Ticket Helper**: Click any route cell to view split-ticket combinations and direct official booking links on `https://eticket.railway.gov.bd/`.
- **Dynamic OFF-Day & 10-Day Booking Window**: Custom calendar picker disables weekly off-days and enforces the 10-day advance booking window.
- **Multi-Browser Release Packaging**:
  - `bd-rail-matrix-chrome-edge-brave-v0.0.1.zip` — Chrome, Edge, Brave, Opera, Vivaldi, Arc, and Android (Kiwi/Lemur Browser)
  - `bd-rail-matrix-firefox-v0.0.1.zip` — Mozilla Firefox
  - Clean root-folder-wrapped `.zip` archives for WinRAR, 7-Zip, macOS, and Linux.
- **Privacy & Security**: 100% client-side, zero backend, zero analytics, zero credential collection, and read-only.

## Verification Status

- TypeScript (`tsc --noEmit`): Passed
- ESLint & Prettier: Passed
- Vitest + `happy-dom` Suite: `14/14` test files (`57/57` tests) passed
- Production Bundle: Core JS `53.77 KB` (`19.28 KB` gzipped, excluding static train data)

## Legal Disclaimer

Unofficial, open-source informational tool not affiliated with Bangladesh Railway or Shohoz-Synesis-Vincen JV. Always purchase tickets on [https://eticket.railway.gov.bd/](https://eticket.railway.gov.bd/).
