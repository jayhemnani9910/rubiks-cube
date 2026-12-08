# rubiks-cube

Browser speedcubing timer: 3D cube (2x2 to 7x7), scrambles, WCA inspection, stats, charts.
Static Vite app, no backend, data in `localStorage`. Live on GitHub Pages from `main`.

## Commands (verified)
- `npm ci` install (Node 20.19+ or 22.12+, CI uses 20)
- `npm run dev` dev server
- `npm run lint` ESLint on `src/**/*.js`
- `npm test` `node --test`, runs `test/*.test.js` (17 tests, all pass)
- `npm run build` to `dist/` (warns three chunk >500 kB, harmless)
- `npm run build:wasm` (not verified: needs emcc). Output is gitignored and not built in CI.

## Layout
- `src/js/main.js` entry, wires every `init*` module and the global keydown handler
- `src/js/state.js` + `storage.js` app state, persisted to `localStorage` key `rubiksCubeState`
- `src/js/three-cube/ThreeCube.js` Three.js cube; `dynamic-cube.js` sizes; `cube.js` move bridge
- `src/js/cubes.js` + `scramble.js` scramble generation per size
- `src/js/timer.js` inspection, +2/DNF; `stats.js` averages; `charts.js` Chart.js
- `src/wasm/` optional C++ solver, `solver-loader.js` returns null when absent, JS fallback in `src/js/solver.js`
- `public/` copied as is: `sw.js` service worker, manifest, `data/`
- `test/` node:test files importing from `src/js/` (only pure modules, no DOM)

## Conventions
- ES modules, arrow functions, `init*()` per feature module, DOM looked up by id.
- Code uses double quotes; `.prettierrc.json` says single. Do not run `npm run format` on the whole tree, it would rewrite every file.
- Tests: `node:test` + `node:assert/strict`, plain sentence names.

## Gotchas
- `public/data/` and `data/` hold the same JSON; the app fetches `public/data/`.
- `public/sw.js` keeps its own cache list; changing asset names or adding files may need it updated.
- Good-first-issue items (#16 to #20) are left for outside contributors; do not fix them yourself.

## Do not touch
- `.github/workflows/pages.yml` (deploy), `.env*`, `dist/`.

After a change that alters how to run it, the layout, or behaviour, update this file,
.claude/agents/ and README in the same commit.
