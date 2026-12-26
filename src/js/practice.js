import { applyPenalty, computeAverage } from "./utils.js";

const dayKey = (date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");

const summed = (rows) =>
  [...rows.values()]
    .sort((a, b) => b.key.localeCompare(a.key))
    .map((row) => ({
      ...row,
      mean: computeAverage(row.times),
      best: row.times.length ? row.times.reduce((a, b) => Math.min(a, b)) : null,
    }));

// One row per day with solves, newest first, in local time. A DNF counts as a solve but
// not in the mean; solves without a date are left out.
export const practiceByDay = (solves) => {
  const rows = new Map();
  solves.forEach((solve) => {
    const date = new Date(solve.createdAt ?? NaN);
    if (Number.isNaN(date.getTime())) {
      return;
    }
    const key = dayKey(date);
    const row = rows.get(key) ?? { key, date, count: 0, spentMs: 0, times: [] };
    row.count += 1;
    row.spentMs += solve.timeMs;
    const time = applyPenalty(solve);
    if (time !== null) {
      row.times.push(time);
    }
    rows.set(key, row);
  });
  return summed(rows);
};

// The same per month, from all rows of practiceByDay
export const practiceByMonth = (days) => {
  const rows = new Map();
  days.forEach(({ key: day, date, count, spentMs, times }) => {
    const key = day.slice(0, -3);
    const row = rows.get(key) ?? { key, date, count: 0, spentMs: 0, times: [] };
    row.count += count;
    row.spentMs += spentMs;
    times.forEach((time) => row.times.push(time));
    rows.set(key, row);
  });
  return summed(rows);
};

const REMIND_AFTER_SOLVES = 100;

// How many solves are in no export yet, or 0 while there are too few to mention
export const solvesToBackUp = (solves, lastExportAt, now = Date.now()) => {
  const exported = Date.parse(lastExportAt);
  // One in the future was made while the clock was wrong
  const since = exported <= now ? exported : -Infinity;
  const count = solves.filter((solve) => {
    const made = Date.parse(solve.createdAt);
    // Without a date there is no telling, unless nothing was ever exported
    return since === -Infinity || (made > since && made <= now);
  }).length;
  return count >= REMIND_AFTER_SOLVES ? count : 0;
};
