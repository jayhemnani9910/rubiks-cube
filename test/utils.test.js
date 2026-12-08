import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addSolveCapped,
  applyPenalty,
  formatTime,
  inspectionPenaltyFor,
} from "../src/js/utils.js";

test("formatTime shows seconds, then minutes", () => {
  assert.equal(formatTime(8420, 3), "08.420");
  assert.equal(formatTime(8420, 2), "08.42");
  assert.equal(formatTime(61500, 3), "1:01.500");
});

test("formatTime rounds up to the next minute instead of showing 60 seconds", () => {
  assert.equal(formatTime(59999, 2), "1:00.00");
});

test("applyPenalty adds 2 seconds for +2 and returns null for DNF", () => {
  assert.equal(applyPenalty({ timeMs: 1000, penalty: "ok" }), 1000);
  assert.equal(applyPenalty({ timeMs: 1000, penalty: "plus2" }), 3000);
  assert.equal(applyPenalty({ timeMs: 1000, penalty: "dnf" }), null);
});

test("addSolveCapped trims only the new solve's cube and session", () => {
  const old = [
    { id: "a", cubeType: "3x3", sessionId: "s1" },
    { id: "b", cubeType: "3x3", sessionId: "s1" },
    { id: "c", cubeType: "2x2", sessionId: "s1" },
    { id: "d", cubeType: "3x3", sessionId: "s2" },
  ];
  const next = addSolveCapped(old, { id: "n", cubeType: "3x3", sessionId: "s1" }, 2);
  assert.deepEqual(
    next.map((s) => s.id),
    ["n", "a", "c", "d"]
  );
});

test("inspection is OK up to 15 seconds, +2 up to 17, then DNF", () => {
  assert.equal(inspectionPenaltyFor(14.9, 15), "ok");
  assert.equal(inspectionPenaltyFor(15, 15), "ok");
  assert.equal(inspectionPenaltyFor(15.01, 15), "plus2");
  assert.equal(inspectionPenaltyFor(17, 15), "plus2");
  assert.equal(inspectionPenaltyFor(17.01, 15), "dnf");
});
