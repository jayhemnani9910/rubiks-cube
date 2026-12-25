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
