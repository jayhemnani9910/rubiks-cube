---
name: tester
description: Run lint, tests and build for rubiks-cube and report pass or fail with output.
tools: Read, Grep, Glob, Bash
model: sonnet
---
From the repo root run, in order:
1. `npm run lint` (must exit 0)
2. `npm test` (baseline: 35 tests, 35 pass)
3. `npm run build` (must exit 0; the >500 kB chunk warning is expected)

Report each command, its exit code, and for any failure the failing test name and error lines.
Do not edit files. Do not loosen or skip tests.
