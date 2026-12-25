import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bestAverageOf,
  buildHistogram,
  computeAverageOf,
  describeAverage,
  lastTimes,
  newRecords,
  nextAo5,
  rollingAverages,
  standardDeviation,
} from "../src/js/utils.js";

const solves = (times) =>
  times.map((t) =>
    t === "dnf"
      ? { timeMs: 10000, penalty: "dnf" }
      : t === "+2"
      ? { timeMs: 10000, penalty: "plus2" }
      : { timeMs: t, penalty: "ok" }
  );

test("Ao5 drops the best and worst and averages the middle three", () => {
  assert.equal(computeAverageOf(solves([1000, 2000, 3000, 4000, 9000]), 5), 3000);
});

test("Ao5 with one DNF counts the DNF as the worst and drops it", () => {
  assert.equal(computeAverageOf(solves([1000, 2000, 3000, 4000, "dnf"]), 5), 3000);
});

test("Ao5 with two DNFs is a DNF", () => {
  assert.equal(computeAverageOf(solves([1000, 2000, 3000, "dnf", "dnf"]), 5), "DNF");
});

test("a +2 adds two seconds before trimming", () => {
  // 12000 (the +2) is the worst and gets dropped
  assert.equal(computeAverageOf(solves([1000, 2000, 3000, 4000, "+2"]), 5), 3000);
  // here the +2 lands in the middle three
  assert.equal(computeAverageOf(solves([1000, "+2", 13000, 14000, 20000]), 5), 13000);
});

test("Ao12 trims one from each end", () => {
  const times = [500, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 90000];
  assert.equal(computeAverageOf(solves(times), 12), 1000);
});

test("Ao100 trims five from each end and allows five DNFs", () => {
  const times = Array.from({ length: 95 }, () => 1000).concat(["dnf", "dnf", "dnf", "dnf", "dnf"]);
  assert.equal(computeAverageOf(solves(times), 100), 1000);
  const six = Array.from({ length: 94 }, () => 1000).concat(Array(6).fill("dnf"));
  assert.equal(computeAverageOf(solves(six), 100), "DNF");
});

test("an average needs enough solves and uses only the most recent ones", () => {
  assert.equal(computeAverageOf(solves([1000, 2000, 3000, 4000]), 5), null);
  assert.equal(computeAverageOf(solves([1000, 2000, 3000, 4000, 5000, 99000]), 5), 3000);
});

test("rolling averages match the plain average at every solve", () => {
  const list = Array.from({ length: 300 }, (_, i) =>
    i % 17 === 0 ? "dnf" : i % 11 === 0 ? "+2" : 8000 + ((i * 7919) % 6000)
  );
  for (const count of [5, 12, 100]) {
    const all = solves(list);
    rollingAverages(all, count).forEach((value, i) => {
      const expected = computeAverageOf(all.slice(i), count);
      if (typeof expected === "number") {
        assert.ok(Math.abs(value - expected) < 1e-6, `Ao${count} at ${i}`);
      } else {
        assert.equal(value, expected, `Ao${count} at ${i}`);
      }
    });
  }
});

test("the best average is found with its place, and DNF averages never win", () => {
  const list = solves([9000, 9000, 9000, 9000, 9000, 5000, 5000, 5000, 5000, 5000, "dnf", "dnf"]);
  assert.deepEqual(bestAverageOf(list, 5), { value: 5000, index: 4 });
  assert.equal(bestAverageOf(solves(["dnf", "dnf", 1000, 1000, 1000]), 5), null);
  assert.equal(bestAverageOf(solves([1000]), 5), null);
});

test("a shared average lists the first solve first and brackets the dropped times", () => {
  const list = [
    { timeMs: 12000, penalty: "ok", scramble: "U" },
    { timeMs: 9000, penalty: "ok" },
    { timeMs: 10000, penalty: "plus2" },
    { timeMs: 11000, penalty: "dnf" },
    { timeMs: 12000, penalty: "ok" },
  ];
  const { title, lines } = describeAverage(list, 2);
  assert.equal(title, "Ao5: 12.00");
  assert.deepEqual(
    lines.map((l) => l.time),
    ["12.00", "(DNF(11.00))", "12.00+", "(9.00)", "12.00"]
  );
  assert.equal(lines[4].scramble, "U");
});

test("the histogram uses round bins and counts every solve once", () => {
  const { size, bins } = buildHistogram([12, 12.5, 13, 16.9, 17]);
  assert.equal(size, 0.5);
  assert.deepEqual([bins[0].start, bins.at(-1).start], [12, 17]);
  assert.equal(bins.reduce((sum, bin) => sum + bin.count, 0), 5);
  assert.equal(bins[1].count, 1);
  assert.deepEqual(buildHistogram([]).bins, []);
  assert.equal(buildHistogram([7]).bins.length, 1);
  const tenths = buildHistogram([0.1, 0.2, 0.3, 0.7]);
  assert.deepEqual(tenths.bins.map((b) => b.count), [1, 1, 1, 0, 0, 0, 1]);
});

test("the deviation needs two solves", () => {
  assert.equal(standardDeviation([1000]), null);
  assert.equal(standardDeviation([1000, 3000]), Math.SQRT2 * 1000);
});

test("a mean of 3 counts all three solves", () => {
  const list = [9000, 12000, 15000, 30000].map((timeMs) => ({ timeMs, penalty: "ok" }));
  assert.equal(computeAverageOf(list, 3), 12000);
  assert.deepEqual(bestAverageOf(list, 3), { value: 12000, index: 0 });
  const { title, lines } = describeAverage(list.slice(0, 3), 2);
  assert.equal(title, "Mo3: 12.00");
  assert.ok(lines.every(({ time }) => !time.startsWith("(")));
  list[1].penalty = "dnf";
  assert.equal(computeAverageOf(list, 3), "DNF");
  assert.equal(rollingAverages(list, 3)[0], "DNF");
});

test("a record is a value that beats an older one, not the first and not a tie", () => {
  const list = (...times) => times.map((timeMs) => ({ timeMs, penalty: timeMs ? "ok" : "dnf" }));
  assert.deepEqual(newRecords([], [5]), []);
  assert.deepEqual(newRecords(list(9000), [5]), []);
  assert.deepEqual(newRecords(list(9000, 9000), [5]), []);
  assert.deepEqual(newRecords(list(8000, 9000), [5]), ["single"]);
  assert.deepEqual(newRecords(list(0, 9000), [5]), []);
  // The first Ao5 has nothing to beat; the next one does, with no record single in it
  assert.deepEqual(newRecords(list(10, 9, 12, 12, 12), [5]), []);
  assert.deepEqual(newRecords(list(10, 9, 12, 12, 12, 12), [5]), ["Ao5"]);
  assert.deepEqual(newRecords(list(5, 9, 12, 12), [3]), ["single", "Mo3"]);
  // The record can be far back
  const slow = list(5, 9, 9, 9, ...Array(80).fill(20));
  assert.deepEqual(newRecords(slow, [5]), ["single", "Ao5"]);
  assert.deepEqual(newRecords([...slow, ...list(8, 8, 8, 8, 8)], [5]), ["single"]);
  // Only DNF averages lately
  const failed = [...list(5, 9, 9, 9), ...Array(80).fill({ timeMs: 9, penalty: "dnf" })];
  assert.deepEqual(newRecords([...failed, ...list(12, 12, 12, 12, 12)], [5]), ["single", "Ao5"]);
  assert.deepEqual(newRecords([...failed, ...list(8, 8, 8, 8, 8)], [5]), ["single"]);
});

test("the next Ao5 runs from a perfect solve to a DNF", () => {
  assert.equal(nextAo5(solves([1, 2, 3])), null);
  // 9 10 11 12: without the best and worst it is 9 10 11 or 10 11 12
  assert.deepEqual(nextAo5(solves([12000, 9000, 11000, 10000, 1])), [10000, 11000]);
  assert.deepEqual(nextAo5(solves(["dnf", 9000, 11000, 10000])), [10000, "DNF"]);
});

test("the last times come oldest first, with the best and worst of five in brackets", () => {
  const list = [9000, 12000, 10000, 15000, 11000, 8000].map((timeMs) => ({ timeMs, penalty: "ok" }));
  assert.deepEqual(lastTimes(list.slice(0, 2), 2), ["12.00", "9.00"]);
  assert.deepEqual(lastTimes(list, 2), ["11.00", "(15.00)", "10.00", "12.00", "(9.00)"]);
  list[0].penalty = "dnf";
  assert.deepEqual(lastTimes(list, 2), ["11.00", "15.00", "(10.00)", "12.00", "(DNF(9.00))"]);
  assert.deepEqual(lastTimes([], 2), []);
});

test("a single is written out as a single", () => {
  const { title, lines } = describeAverage([{ timeMs: 9870, penalty: "plus2", scramble: "R U" }], 2);
  assert.equal(title, "Single: 11.87+");
  assert.deepEqual(lines, [{ time: "11.87+", scramble: "R U" }]);
});
