# Security Policy

## Privacy & Zero-Backend Guarantee

**BD Rail Matrix** is engineered from the ground up with strict security and privacy boundaries:

1. **100% Client-Side Execution**: No backend servers, databases, proxies, telemetry, or analytics exist in this project.
2. **Zero Credential Harvesting**: The extension never reads, prompts for, or stores user passwords, phone numbers, NIDs, or payment details.
3. **In-Memory Session Scope**: Your active session headers (`token`, `x-device-key`, `x-device-id`) are read strictly on demand from `https://eticket.railway.gov.bd` when you open the Matrix Dashboard or initiate a scan, held only in transient browser memory, and sent exclusively to `https://railspaapi.shohoz.com`.
4. **Read-Only Informational Design**: The extension only performs read-only availability queries (`GET`) and never initiates seat locking, booking, holding, or payment mutations.
5. **Defense-in-Depth Hardening**:
   - Strict Manifest V3 Content Security Policy (`script-src 'self'; object-src 'self'`).
   - Zero runtime third-party npm dependencies (eliminating runtime supply-chain risk).
   - Pure DOM text rendering (`textContent`) preventing Cross-Site Scripting (XSS).
   - Formula neutralization in CSV exports preventing Spreadsheet Formula Injection.

## Supported Versions

| Version | Supported          |
| ------- | ------------------ |
| 1.x     | :white_check_mark: |

## Reporting a Vulnerability

If you discover a security or privacy issue in **BD Rail Matrix**:

1. **Do not** open a public GitHub issue containing sensitive exploit details.
2. Report it privately via [GitHub Security Advisories](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/security/advisories/new) on this repository.
3. Include clear reproduction steps, affected files, and impact assessment.

Maintainer (`@hredhayxz`) reviews all security reports promptly and aims to publish a verified patch within 72 hours.
