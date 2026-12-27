import { applyPenalty, computeAverage } from "../utils.js";

// Only recent times count, so a case that got faster comes up less
const RECENT = 12;
const NEW_CASE_WEIGHT = 3;

// Per case id: { count, average, best } from solves that are newest first. A DNF counts
// as a try but has no time.
export const caseStats = (solves) => {
  const byCase = new Map();
  solves.forEach((solve) => {
    if (!solve.caseId) {
      return;
    }
    const entry = byCase.get(solve.caseId) ?? { count: 0, times: [] };
    entry.count += 1;
    const time = applyPenalty(solve);
    if (time !== null) {
      entry.times.push(time);
    }
    byCase.set(solve.caseId, entry);
  });
  return new Map(
    [...byCase].map(([id, { count, times }]) => [
      id,
      {
        count,
        average: computeAverage(times.slice(0, RECENT)),
        best: times.length ? times.reduce((a, b) => Math.min(a, b)) : null,
      },
    ])
  );
};

// Per case id: the average of its first tries, once the recent ones are all newer
export const firstAverages = (solves) => {
  const byCase = new Map();
  solves.forEach((solve) => {
    const time = solve.caseId ? applyPenalty(solve) : null;
    if (time !== null) {
      const times = byCase.get(solve.caseId) ?? [];
      times.push(time);
      byCase.set(solve.caseId, times);
    }
  });
  return new Map(
    [...byCase]
      .filter(([, times]) => times.length >= 2 * RECENT)
      .map(([id, times]) => [id, computeAverage(times.slice(-RECENT))])
  );
};

// With fewer than this many cases, one that cannot come again gives the next one away
const ENOUGH_TO_GUESS = 4;

// How likely each case is to come next: slow ones more, and not the same twice in a row
export const caseWeights = (ids, stats, lastId) => {
  const averages = ids.map((id) => stats.get(id)?.average).filter(Boolean);
  const typical = computeAverage(averages);
  return ids.map((id) => {
    if (id === lastId && ids.length >= ENOUGH_TO_GUESS) {
      return 0;
    }
    const average = stats.get(id)?.average;
    return average ? (average / typical) ** 2 : NEW_CASE_WEIGHT;
  });
};

// `random` is a number from 0 up to 1
export const pickCase = (ids, stats, lastId, random) => {
  const weights = caseWeights(ids, stats, lastId);
  let left = random * weights.reduce((sum, weight) => sum + weight, 0);
  const index = weights.findIndex((weight) => {
    left -= weight;
    return left < 0;
  });
  return ids[index === -1 ? ids.length - 1 : index];
};
