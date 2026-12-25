import assert from "node:assert/strict";
import { test } from "node:test";
import { practiceByDay, solvesToBackUp } from "../src/js/practice.js";

const at = (day, hour, timeMs, penalty = "ok") => ({
  timeMs,
  penalty,
  createdAt: new Date(2026, 0, day, hour).toISOString(),
});

test("practice is grouped by local day, newest first", () => {
  const days = practiceByDay([
    at(3, 0, 10000),
    at(2, 23, 12000, "plus2"),
    at(2, 1, 10000),
    at(2, 1, 9000, "dnf"),
    { timeMs: 5000, penalty: "ok" },
  ]);
  assert.deepEqual(
    days.map(({ key, count, spentMs, mean, best }) => [key, count, spentMs, mean, best]),
    [
      ["2026-01-03", 1, 10000, 10000, 10000],
      ["2026-01-02", 3, 31000, 12000, 10000],
    ]
  );
});

test("a day with only DNFs has no mean", () => {
  assert.equal(practiceByDay([at(1, 1, 9000, "dnf")])[0].mean, null);
});

test("the backup reminder counts solves made since the last export", () => {
  const solves = Array.from({ length: 150 }, (_, i) => at(1 + Math.floor(i / 50), 12, 9000));
  assert.equal(solvesToBackUp(solves, null), 150);
  assert.equal(solvesToBackUp(solves, new Date(2026, 0, 1, 20).toISOString()), 100);
  assert.equal(solvesToBackUp(solves, new Date(2026, 0, 2, 20).toISOString()), 0);
  assert.equal(solvesToBackUp(solves.slice(0, 99), null), 0);
});
