# Testing, building and linting

## Node

Production runs Node 24 (`.nvmrc`). Run `nvm use` (or install Node 24) before
working in this repo. `package.json` declares `"engines": { "node": ">=20" }`, but
the build and test tooling (Vite 8, ESLint 10, jsdom 29) needs Node 20.19 or newer.

```bash
npm ci
```

## Tests (Vitest 4, jsdom)

```bash
npm test                                    # whole suite, once
npm run test:watch                          # watch mode
npx vitest run src/pages/Checkout           # one folder
npx vitest run src/utils/airports.test.js   # one file
npx vitest run -t "part of a test name"     # tests whose name matches
```

Expected result on a clean checkout (December 2026):

| | Files | Tests |
|---|---|---|
| Passed | 212 | 2483 |
| Skipped | 3 | 11 |
| Failed | 0 | 0 |

The 11 skipped tests are the server tests in `server/badRequest.test.js`,
`server/compression.test.js` and `server/securityHeaders.test.js`. They need a
build: run `npm run build` first and they run too (all 2494 pass).

The suite takes about 5 minutes. `vite.config.js` caps it at 4 workers on
purpose: the page-level suites (Results, HotelDetail, Checkout) render whole pages
and fail on timeouts when they compete for CPU. A test that fails in the full run
but passes on its own (`npx vitest run <file>`) is usually a busy machine, not a
defect; run the file alone before investigating.

## Build

```bash
npm run build       # vite build, output in dist/
npm start           # serve dist/ with server/index.js (PORT, default 8080)
```

The build takes a few seconds. The "Some chunks are larger than 500 kB" warning
is known and does not fail the build.

## Lint

```bash
npm run lint        # eslint .
```

Takes about a minute. Current result: **115 errors, 12 warnings** in 486 files.
These are existing findings, not new ones; `npm run lint` exits non-zero until
they are fixed or baselined.

| Rule | Count |
|---|---|
| react-refresh/only-export-components | 41 errors |
| react-hooks/set-state-in-effect | 24 errors |
| no-unused-vars | 19 errors |
| no-irregular-whitespace | 13 errors |
| react-hooks/refs | 11 errors |
| react-hooks/purity | 2 errors |
| no-useless-assignment | 2 errors |
| react-hooks/globals | 1 error |
| no-control-regex | 1 error |
| no-loss-of-precision | 1 error |
| react-hooks/exhaustive-deps | 9 warnings |
| unused eslint-disable directive | 3 warnings |

Lint one area while working on it: `npx eslint src/pages/Checkout`.

Note on `HotelDetail.jsx`: the React Compiler rules of eslint-plugin-react-hooks 7
run out of memory on a file that size (over 500 KB), so `eslint.config.js` turns
off only those rules for it. The classic hook rules and all other rules still
apply. See the comment in `eslint.config.js`.
