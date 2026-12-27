import assert from "node:assert/strict";
import { test } from "node:test";
import { practiceByDay, practiceByMonth, solvesToBackUp } from "../src/js/practice.js";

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

test("practice is also grouped by month", () => {
  const february = { timeMs: 8000, penalty: "ok", createdAt: new Date(2026, 1, 1, 0).toISOString() };
  assert.deepEqual(
    practiceByMonth(practiceByDay([february, at(31, 23, 10000), at(1, 0, 12000)])).map(({ key, count, mean }) => [key, count, mean]),
    [
      ["2026-02", 1, 8000],
      ["2026-01", 2, 11000],
    ]
  );
});

test("a clock that was wrong for a while does not silence the backup reminder, or keep it on", () => {
  const now = new Date(2026, 0, 5).getTime();
  const solves = Array.from({ length: 150 }, () => at(2, 12, 9000));
  const ahead = new Date(2029, 0, 1).toISOString();
  assert.equal(solvesToBackUp(solves, ahead, now), 150);
  const future = solves.map((solve) => ({ ...solve, createdAt: ahead }));
  assert.equal(solvesToBackUp(future, new Date(2026, 0, 4).toISOString(), now), 0);
  assert.equal(solvesToBackUp(future, null, now), 150);
});
