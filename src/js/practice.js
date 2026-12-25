import { applyPenalty, computeAverage } from "./utils.js";

const dayKey = (date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");

// One row per day with solves, newest day first, in local time. A DNF counts as a solve
// but not in the mean; solves without a date are left out.
export const practiceByDay = (solves) => {
  const days = new Map();
  solves.forEach((solve) => {
    const date = new Date(solve.createdAt ?? NaN);
    if (Number.isNaN(date.getTime())) {
      return;
    }
    const key = dayKey(date);
    const day = days.get(key) ?? { key, date, count: 0, spentMs: 0, times: [] };
    day.count += 1;
    day.spentMs += solve.timeMs;
    const time = applyPenalty(solve);
    if (time !== null) {
      day.times.push(time);
    }
    days.set(key, day);
  });
  return [...days.values()]
    .sort((a, b) => b.key.localeCompare(a.key))
    .map(({ times, ...day }) => ({
      ...day,
      mean: computeAverage(times),
      best: times.length ? times.reduce((a, b) => Math.min(a, b)) : null,
    }));
};

const REMIND_AFTER_SOLVES = 100;

// How many solves are in no export yet, or 0 while there are too few to mention
export const solvesToBackUp = (solves, lastExportAt) => {
  const since = lastExportAt ? Date.parse(lastExportAt) : -Infinity;
  const count = solves.filter((solve) => {
    const made = Date.parse(solve.createdAt);
    // Without a date there is no telling, unless nothing was ever exported
    return Number.isNaN(made) ? since === -Infinity : made > since;
  }).length;
  return count >= REMIND_AFTER_SOLVES ? count : 0;
};
