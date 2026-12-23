# Privacy Policy — BD Rail Matrix

**Last Updated:** December 23, 2026  
**Repository:** [https://github.com/hredhayxz/BD-Rail-Matrix-EXT](https://github.com/hredhayxz/BD-Rail-Matrix-EXT)  
**Maintainer:** Md Alhaz Mondal Hredhay (`hredhayxz`)

---

## 1. Single Purpose

**BD Rail Matrix** is an unofficial, read-only, open-source browser extension with a single purpose: **locally displaying Bangladesh Railway `Origin × Destination` seat availability matrices** using the user's own active browser session on `https://eticket.railway.gov.bd/`.

It contains no auto-booking, ticket holding, payment handling, or checkout automation.

---

## 2. Zero Data Collection & Zero Backend

- **No External Servers:** BD Rail Matrix operates 100% client-side inside your browser. There is no backend server, proxy server, cloud database, or remote API operated by this project.
- **No Analytics or Telemetry:** No tracking pixels, cookies, error-reporting beacons, usage metrics, or behavioral analytics are collected or transmitted.
- **No Third-Party Sharing:** No personal or session data is sold, rented, or shared with any third party.
- **No Credential Collection:** The extension never prompts for, reads, or stores passwords, phone numbers, email addresses, NID numbers, or payment information.

---

## 3. Local Session Handling (`token`, `x-device-key`, `x-device-id`)

When you explicitly open the extension popup or click **Scan Matrix** on the Matrix Dashboard:

1. An on-demand content script reads your existing `token`, `x-device-key` (or `s_sdk`/`ssdk`), and `x-device-id` (or `uudid`) values **strictly in-memory** from your active `https://eticket.railway.gov.bd` tab's `localStorage`.
2. Those headers are attached exclusively to direct read-only requests sent from your browser to the official Bangladesh Railway ticketing API (`https://railspaapi.shohoz.com/v1.0/web/bookings/search-trips-v2`).
3. Session tokens are **never** written to disk, **never** synced via `chrome.storage.sync`, **never** logged, and **never** transmitted to any other domain.
4. All seat availability results are kept temporarily in in-memory cache (`60 seconds` TTL) and discarded when you close the dashboard tab.

---

## 4. Permission Justifications

| Permission                         | Why It Is Required                                                                                                                                                         |
| :--------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage`                          | Saves non-sensitive local UI preferences only (such as Light/Dark theme, last selected train, and seat class).                                                             |
| `activeTab`                        | Allows the extension to detect whether you currently have an active `eticket.railway.gov.bd` tab when interacting with the popup.                                          |
| `scripting`                        | Enables on-demand session check injection into an already-open `eticket.railway.gov.bd` tab if the tab was opened before the extension was installed or reloaded.          |
| `https://eticket.railway.gov.bd/*` | Required to run the on-demand read-only content script that checks whether a local session exists.                                                                         |
| `https://railspaapi.shohoz.com/*`  | Required to fetch live train routes (`POST /v1.0/web/train-routes`) and read-only seat availability (`GET /v1.0/web/bookings/search-trips-v2`) directly from your browser. |

---

## 5. Contact & Security Reporting

If you have privacy questions, security concerns, or wish to report an issue:

- **GitHub Issues:** [https://github.com/hredhayxz/BD-Rail-Matrix-EXT/issues](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/issues)
- **Security Policy:** See [SECURITY.md](./SECURITY.md)
- **Developer:** [Md Alhaz Mondal Hredhay (@hredhayxz)](https://github.com/hredhayxz)
