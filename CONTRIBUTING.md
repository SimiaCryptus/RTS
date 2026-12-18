# Contributing to Observatory (RTS)

## Prerequisites

- **Node.js >= 22.0.0**
- **npm >= 10**

## Local Workflow

```bash
npm install
npm run dev          # Local Observatory web + node dev environment
npm run check        # Run full fail-at-end quality gate (typecheck, test, build)
```

## Quality Gates

Every pull request must pass `npm run check`:

- **Type Safety**: `npm run typecheck` (`tsc -b` across all workspace packages)
- **Testing**: `npm test` (`tsx --test` across `app-node`, `embed`, `cli`, and `app-web`)
- **Build**: `npm run build` (packages, semantic catalog, and `app-web` PWA bundle)
- **ThemeCAD**: `npm run theme:solve` (`--strict --json`)

## Architecture Guidelines

- Keep core runtime packages (`@observatory/shared`, `@observatory/query-planner`, `@observatory/register-runtime`, `@observatory/embed`) decoupled from React UI chrome.
- Isolate heavy WASM / webR execution behind worker boundaries and keep `embed.html` chromeless.
- Use structured logging (`createLogger`) instead of ad-hoc `console.log` calls in production code.
