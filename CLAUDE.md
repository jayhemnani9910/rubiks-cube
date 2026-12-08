# rubiks-cube

Browser speedcubing timer: 3D cube (2x2 to 7x7), scrambles, WCA inspection, stats, charts.
Static Vite app, no backend, data in `localStorage`. Live on GitHub Pages from `main`.

## Commands (verified)
- `npm ci` install (Node 20.19+ or 22.12+; CI uses 24, the Pages deploy still 20)
- `npm run dev` dev server
- `npm run lint` ESLint on `src/**/*.js`
- `npm test` `node --test`, runs `test/*.test.js` (35 tests, all pass)
- `npm run build` to `dist/` (warns three chunk >500 kB, harmless)
- `npm run build:wasm` (not verified: needs emcc). Output is gitignored and not built in CI.

## Layout
- `src/js/main.js` entry, wires every `init*` module and the global keydown handler
- `src/js/state.js` + `storage.js` app state, persisted to `localStorage` key `rubiksCubeState`.
  `mergeState` cleans every load and import (precision, theme, solve ids, bad solves).
  Other tabs' saves come in through the `storage` event; each tab keeps its own settings.
- `src/js/three-cube/ThreeCube.js` Three.js cube; `dynamic-cube.js` sizes; `cube.js` move bridge
- `src/js/cubes.js` + `scramble.js` scramble generation per size
- `src/js/timer.js` inspection, +2/DNF; `stats.js` averages; `charts.js` Chart.js
- `src/wasm/` optional C++ solver, `solver-loader.js` returns null when absent, JS fallback in `src/js/solver.js`
- `public/` copied as is: `sw.js` service worker, manifest, `data/`
- `test/` node:test files. Pure helpers live in `utils.js` so they can be tested;
  `storage.test.js` stubs `localStorage` before importing `storage.js`.

## Conventions
- ES modules, arrow functions, `init*()` per feature module, DOM looked up by id.
- Code uses double quotes; `.prettierrc.json` says single. Do not run `npm run format` on the whole tree, it would rewrite every file.
- Tests: `node:test` + `node:assert/strict`, plain sentence names.

## Gotchas
- `public/sw.js`: bump `CACHE_NAME` when you change it. Cleanup only touches `rubiks-cube-*` caches,
  because every GitHub Pages project on the origin shares cache storage.
- `main.js` keydown ignores keys while a panel, the onboarding or the tutorial is open (`isOverlayOpen`).
- `public/data/` and `data/` hold the same JSON; the app fetches `public/data/`.
- `public/sw.js` keeps its own precache list; adding static files may need it updated.
- Issues #16 to #20 are kept as first issues for new contributors; maintainers and agents leave them alone.

## Do not touch
- `.github/workflows/pages.yml` (deploy), `.env*`, `dist/`.

After a change that alters how to run it, the layout, or behaviour, update this file,
.claude/agents/ and README in the same commit.
