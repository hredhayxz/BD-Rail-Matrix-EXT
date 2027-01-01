# Release Notes — BD Rail Matrix v0.0.3

**Release Date:** January 1, 2027  
**Repository:** [https://github.com/hredhayxz/BD-Rail-Matrix-EXT](https://github.com/hredhayxz/BD-Rail-Matrix-EXT)

## Download the Right File (Do NOT download Source code)

- **Chrome / Edge / Brave / Opera / Vivaldi / Arc / Android (Kiwi, Lemur):** `bd-rail-matrix-chrome-edge-brave-v0.0.3.zip`
- **Firefox:** `bd-rail-matrix-firefox-v0.0.3.zip`

> Ignore GitHub's automatic `Source code (zip)` and `Source code (tar.gz)` files—they are unbuilt source code and will not load as an extension.

## What's Changed in v0.0.3

- **7-Day Advance Booking Window**: Reduced calendar advance booking window from **10 days** to **7 days** (`maxAdvanceDays: 7`) to align with updated Bangladesh Railway / government rules. Dates beyond 7 days from today are now disabled and labeled `Outside 7-day booking window`.
- **Dynamic Calendar Boundary Tests**: Updated `tests/dashboardOffDays.test.ts` to compute dates dynamically relative to today and verify both `day +7` (within window) and `day +8` (disabled outside window) plus month navigation.
- **Updated Documentation**: Synced `7-day` booking window and `v0.0.3` archive references across `README.md`, `HOW_TO_USE.md` (English & বাংলা), and `STORE_LISTING.md`.

## Previous Releases

- **[v0.0.2](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/releases/tag/v0.0.2)**: Compact searchable dropdowns, Direct-First + station order scanning, smart incremental scan, live class seat totals, 2× HTTP `429` cooldown guard, Next-month calendar fix, control labels, privacy policy, store listing draft, and theme previews.
- **[v0.0.1](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/releases/tag/v0.0.1)**: Initial release (all 164 official trains, live routes, Dep/Arr times, OFF-day calendar, and root-folder-wrapped zips).
