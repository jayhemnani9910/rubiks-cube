import test from "node:test";
import assert from "node:assert/strict";
import {
  buildHistogram,
  computeAverageOf,
  cutTimes,
  describeAverage,
  formatAverage,
  newRecords,
  outlierLimit,
} from "../src/js/utils.js";

const solves = (times) => times.map((timeMs) => ({ timeMs, penalty: "ok" }));

test("with two decimals an average is the average of the times on screen", () => {
  const list = solves([10009, 10009, 10009]);
  assert.equal(formatAverage(computeAverageOf(cutTimes(list, 2), 3), 2), "10.00");
  assert.equal(describeAverage(list, 2).title, "Mo3: 10.00");
  assert.equal(describeAverage(list, 3).title, "Mo3: 10.009");
  assert.equal(list[0].timeMs, 10009);
});

test("a time that looks the same is no record", () => {
  const list = solves([9991, 9998]);
  assert.deepEqual(newRecords(list, [], 2), []);
  assert.deepEqual(newRecords(list, [], 3), ["single"]);
  assert.deepEqual(newRecords(solves([9980, 9998]), [], 2), ["single"]);
});

test("a clock nobody stopped does not flatten the charts", () => {
  const normal = Array.from({ length: 200 }, (_, i) => 10 + (i * 7 % 60) / 10);
  const { bins } = buildHistogram([...normal, 1800]);
  assert.ok(bins.length >= 7);
  assert.deepEqual([bins.at(-1).over, bins.at(-1).count], [true, 1]);
  assert.equal(bins.reduce((sum, bin) => sum + bin.count, 0), 201);
  const limit = outlierLimit([...normal, 1800]);
  assert.ok(limit > 16 && limit < 32);
  assert.equal(outlierLimit(normal), null);
  assert.equal(outlierLimit([10, 11, 1800]), null);
});

test("an average that looks the same is no record either", () => {
  // 10.003 before, 10.000 now
  assert.deepEqual(newRecords(solves([10000, 10000, 10000, 10010]), [3], 2), []);
  assert.deepEqual(newRecords(solves([10000, 10000, 10000, 10010]), [3], 3), ["Mo3"]);
});

test("a slower group of times is not taken for outliers", () => {
  const group = (count, from) => Array.from({ length: count }, (_, i) => from + (i % 20) / 10);
  assert.equal(outlierLimit([...group(80, 12), ...group(20, 30)]), null);
  assert.equal(outlierLimit([...group(400, 17), ...group(100, 45)]), null);
  assert.ok(outlierLimit([...group(98, 12), 600, 700]));
  assert.ok(outlierLimit([...group(18, 12), 500, 600]));
});

test("the last bar never claims a time is over more than it is", () => {
  const times = [3, ...Array(8).fill(10), ...Array(6).fill(10.5), ...Array(8).fill(11), 14.5, 15.5];
  const last = buildHistogram(times).bins.at(-1);
  assert.ok(last.over);
  assert.ok(last.start < 15.5);
});

test("an average is the same on the chart, which counts in seconds", () => {
  const list = solves([7060, 11060, ...Array(9).fill(8060), 8110]);
  const average = computeAverageOf(list, 12);
  assert.equal(formatAverage(average, 2), "8.07");
  assert.equal(formatAverage((average / 1000) * 1000, 2), "8.07");
  // Just below the half stays below it
  assert.equal(formatAverage(8384.49999954823, 3), "8.384");
});

test("a bar ends where the bar of the outliers begins", () => {
  const { bins } = buildHistogram([...Array(19).fill(3.5), ...Array(5).fill(5), 5.1]);
  assert.deepEqual([bins.at(-1).start, bins.at(-1).over], [5, true]);
  assert.deepEqual([bins.at(-2).start, bins.at(-2).end, bins.at(-2).count], [5, 5, 5]);
  assert.ok(bins.slice(0, -2).every(({ start, end }) => end > start));
});
