# Release Notes — BD Rail Matrix v0.0.2

**Release Date:** December 24, 2026  
**Repository:** [https://github.com/hredhayxz/BD-Rail-Matrix-EXT](https://github.com/hredhayxz/BD-Rail-Matrix-EXT)

## Download the Right File (Do NOT download Source code)

- **Chrome / Edge / Brave / Opera / Vivaldi / Arc / Android (Kiwi, Lemur):** `bd-rail-matrix-chrome-edge-brave-v0.0.2.zip`
- **Firefox:** `bd-rail-matrix-firefox-v0.0.2.zip`

> Ignore GitHub's automatic `Source code (zip)` and `Source code (tar.gz)` files—they are unbuilt source code and will not load as an extension.

## What's New in v0.0.2

- **Compact Searchable Dropdowns**: Replaced native oversized `<select>` menus with sleek `240px` scrollable searchable dropdowns for **Select Train**, **Select Origin**, and **Select Destination** (with mutual auto-clear against the top search bar).
- **Direct-First + Station Order Scanning**: Checks the longest/direct `From → To` route on API call #1, then fills remaining pairs neatly in station order.
- **Smart Incremental Scan**: Changing `From` / `To` on the same train and date keeps already-loaded route data in memory and fetches only missing pairs.
- **Live Total Seat Count on Class Pills**: Displays live total available seats per class (e.g., `✓ S_CHAIR (539)`, `SNIGDHA (82)`)—never shows `(0)` before scanning.
- **2× HTTP 429 Auto-Stop Guard**: Safe `1100 ms` pacing + immediate auto-stop after 2 HTTP `429` responses with live `MM:SS` cooldown banner (`Retry-After + 10s` safety buffer, or `02:00` default).
- **Next-Month Calendar Fix**: Clicking **Next month** no longer closes the popover, smoothly reaching **January 2027** within the 10-day booking window.
- **Control Labels & Auto-Cancel**: Clear labels above every control (`Select Train`, `Select Origin`, `Select Destination`, `Journey Date`, `Seat Class`) and immediate scan cancellation on change.
- **Documentation & Store Readiness**: Added `PRIVACY.md`, `STORE_LISTING.md`, `docs/screenshots/` Light & Dark theme previews, Android install guide (Kiwi/Lemur Browser), and one-click copy URL blocks in `HOW_TO_USE.md`.

## Previous Release (v0.0.1)

Initial release (all 164 official trains, live routes, Dep/Arr times, OFF-day calendar, and root-folder-wrapped zips).
