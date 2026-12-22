# Contributing to BD Rail Matrix

Thank you for your interest in contributing to **BD Rail Matrix**!

## Core Project Principles (Non-Negotiable)

1. **Zero Framework & Zero Runtime Dependencies**: Keep `dependencies` empty. Use pure Vanilla TypeScript, DOM `DocumentFragment` updates, and Tailwind CSS utilities so the production JS bundle remains ultra-small (~15–25 KB).
2. **100% Client-Side & Zero Telemetry**: Never introduce external servers, analytics scripts, remote logging, or third-party trackers.
3. **Strictly Read-Only & Legal Safety**: Never submit features for automated ticket purchasing, seat holding, CAPTCHA bypassing, or credential storage. All ticket purchases must happen directly on [eticket.railway.gov.bd](https://eticket.railway.gov.bd/).
4. **Respectful Rate Limiting**: Maintain conservative concurrency and batch pacing when querying availability.

## Development Workflow

1. **Prerequisites**: Node.js 20+ (Node 22 LTS recommended) and npm 10+.
2. **Install**:
   ```bash
   npm ci
   ```
3. **One Feature = One Branch**:
   Create a short-lived feature branch from `main` (for example, `feat/csv-export` or `fix/date-validation`).
4. **Mandatory Verification Before Opening a PR**:
   Every feature or fix must include unit and/or DOM integration tests in `tests/` covering positive, negative, and boundary edge cases. Run the full verification pipeline:
   ```bash
   npm run verify
   ```
   This executes:
   - `npm run typecheck` (`tsc --noEmit`)
   - `npm run lint` (ESLint)
   - `npm run format:check` (Prettier)
   - `npm run test:coverage` (Vitest + V8 coverage thresholds)
   - `npm run build` (Dual-pass Manifest V3 production bundle)
5. **Documentation**:
   Update `README.md` whenever adding user-facing features, configuration options, or architectural modules.
