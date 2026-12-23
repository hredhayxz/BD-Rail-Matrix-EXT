# Chrome Web Store Listing Draft — Unofficial BD Rail Matrix

Ready-to-paste metadata for submitting **BD Rail Matrix** to the Chrome Web Store.

---

## 1. Store Title

`Unofficial BD Rail Matrix`

---

## 2. Short Summary (Max 132 characters)

`Read-only Bangladesh Railway seat availability matrix viewer using your own active session. Zero backend, zero tracking.`

---

## 3. Detailed Description

Unofficial BD Rail Matrix helps Bangladesh Railway passengers view live `Origin × Destination` seat availability for any train in a single, color-coded matrix grid—directly inside their own browser.

### Key Features

- **All 164 Official Trains Included**: Search by train name, number, or station across Bangladesh Railway's complete intercity, mail, and commuter train list.
- **Color-Coded Seat Matrix**: Instantly see Available (`10+` seats, green), Low (`1–9` seats, amber), and Sold Out (`0` seats, red) combinations with live fares.
- **Departure & Arrival Times**: Displays station departure (`Dep`) and arrival (`Arr`) times right inside the sticky matrix headers with zero extra API calls.
- **2-Leg Split-Ticket Suggestions**: Click any route cell to inspect split-ticket combinations (`Origin → Via → Destination`) when direct tickets are sold out, complete with direct official booking links.
- **Dynamic OFF-Day & 10-Day Window Protection**: Automatically detects weekly off-days from the live API and enforces the 10-day advance booking window.
- **Sub-Route Filtering**: Narrow down scanning to your exact `From` and `To` stations to minimize API requests.
- **Export CSV & Copy Matrix**: Save Excel-ready UTF-8 CSV reports or copy tab-separated tables to your clipboard.
- **Light & Dark Themes**: Clean Material Design 3 interface with persistent theme toggle.

### Privacy & Unofficial Disclaimer

- **100% Client-Side & Zero Backend**: No external servers, no analytics, no telemetry, and no password/credential collection.
- **Read-Only & Informational**: Contains no auto-booking, ticket holding, or payment features. Always purchase tickets directly on `https://eticket.railway.gov.bd/`.
- **Unofficial Open-Source Utility**: Not affiliated with, endorsed by, or connected to Bangladesh Railway or Shohoz-Synesis-Vincen JV. Source code is publicly auditable under the MIT License at `https://github.com/hredhayxz/BD-Rail-Matrix-EXT`.

---

## 4. Single-Purpose Statement

`Locally fetches and displays read-only Bangladesh Railway Origin × Destination seat availability matrices using the user's own active eticket.railway.gov.bd browser session.`

---

## 5. Permission Justifications

- **`storage`**: Stores non-sensitive local UI preferences only (Light/Dark theme, selected train, and preferred seat class).
- **`activeTab`**: Detects whether the user currently has an active `eticket.railway.gov.bd` tab when opening the extension popup.
- **`scripting`**: Enables on-demand session detection in an already-open `eticket.railway.gov.bd` tab if it was opened before installing or reloading the extension.
- **`https://eticket.railway.gov.bd/*`**: Runs the read-only content script strictly on demand to check if an active local session exists in `localStorage`.
- **`https://railspaapi.shohoz.com/*`**: Sends direct read-only requests from the user's browser to fetch train routes (`POST /v1.0/web/train-routes`) and seat availability (`GET /v1.0/web/bookings/search-trips-v2`).

---

## 6. Privacy Policy URL

`https://github.com/hredhayxz/BD-Rail-Matrix-EXT/blob/main/PRIVACY.md`
