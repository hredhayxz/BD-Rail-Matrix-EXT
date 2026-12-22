# BD Rail Matrix

Ultra-lightweight, zero-framework, open-source **Manifest V3** browser extension (Chrome & Edge) for exploring live Bangladesh Railway intercity seat availability matrices locally using your own active session.

## Privacy & Safety Pledge

- **100% Client-Side & Zero Backend**: No external servers, databases, analytics, or remote token storage. Everything executes strictly inside your local browser memory.
- **Read-Only & Informational**: Never performs auto-booking, seat holding, or payment actions. Purchase official tickets exclusively on [eticket.railway.gov.bd](https://eticket.railway.gov.bd/).
- **Zero Runtime Dependencies**: Built with pure Vanilla TypeScript, Vite, and Tailwind CSS for instant startup and an ultra-small production bundle (~15–25 KB JS).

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
