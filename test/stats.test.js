import assert from "node:assert/strict";
import { test } from "node:test";
import { computeAverageOf } from "../src/js/utils.js";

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
