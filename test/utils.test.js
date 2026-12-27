import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createId,
  addSolveCapped,
  applyPenalty,
  formatAverage,
  formatTime,
  inspectionPenaltyFor,
  parseTypedTime,
} from "../src/js/utils.js";

test("formatTime shows seconds, then minutes", () => {
  assert.equal(formatTime(8420, 3), "8.420");
  assert.equal(formatTime(8420, 2), "8.42");
  assert.equal(formatTime(61500, 3), "1:01.500");
  assert.equal(formatTime(0, 2), "0.00");
});

test("formatTime cuts and never rounds up", () => {
  assert.equal(formatTime(9996, 2), "9.99");
  assert.equal(formatTime(59999, 2), "59.99");
  for (let ms = 0; ms < 130000; ms += 10) {
    const [seconds, minutes = 0] = formatTime(ms, 2).split(":").reverse().map(Number);
    assert.equal(Math.round((minutes * 60 + seconds) * 1000), ms);
  }
});

test("formatAverage rounds, up to the next minute too", () => {
  assert.equal(formatAverage(9995, 2), "10.00");
  assert.equal(formatAverage(9994.9, 2), "9.99");
  assert.equal(formatAverage(59999, 2), "1:00.00");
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

test("typed times read as seconds, minutes, or plain digits", () => {
  const ms = (text) => parseTypedTime(text)?.timeMs ?? null;
  assert.equal(ms("12.34"), 12340);
  assert.equal(ms(" 9.8 "), 9800);
  assert.equal(ms("9,87"), 9870);
  assert.equal(ms("12"), 12000);
  assert.equal(ms("987"), 9870);
  assert.equal(ms("1234"), 12340);
  assert.equal(ms("10250"), 62500);
  assert.equal(ms("1:02.50"), 62500);
  assert.equal(ms("1:02"), 62000);
  assert.equal(ms("83.21"), 83210);
});

test("typed penalties: a + already holds the 2 seconds, DNF may have a time", () => {
  assert.deepEqual(parseTypedTime("12.34+"), { timeMs: 10340, penalty: "plus2" });
  assert.deepEqual(parseTypedTime("DNF"), { timeMs: 0, penalty: "dnf" });
  // As a Japanese keyboard types them
  assert.equal(parseTypedTime("１２．３４")?.timeMs, 12340);
  assert.deepEqual(parseTypedTime("ＤＮＦ"), { timeMs: 0, penalty: "dnf" });
  assert.equal(parseTypedTime("１２。３４")?.timeMs, 12340);
  // A footnote is not a digit
  assert.equal(parseTypedTime("12¹"), null);
  assert.deepEqual(parseTypedTime("dnf(12.34)"), { timeMs: 12340, penalty: "dnf" });
});

test("typed text that is not a time is refused", () => {
  for (const text of ["", "abc", "1:75", "7512", "0", "0.00", "1.5+", "-5", "1:2:3", "DNF(12", "12.3456", "1e5"]) {
    assert.equal(parseTypedTime(text), null, text);
  }
});

test("a typed time under a second can leave out the zero", () => {
  assert.deepEqual(parseTypedTime(".85"), { timeMs: 850, penalty: "ok" });
  assert.deepEqual(parseTypedTime("DNF(.9)"), { timeMs: 900, penalty: "dnf" });
  assert.equal(parseTypedTime("."), null);
});

test("a typed time with hundreds of digits is not a time", () => {
  assert.equal(parseTypedTime(`${"9".repeat(400)}.1`), null);
});

test("200,000 ids are all different", () => {
  const made = new Set(Array.from({ length: 200000 }, createId));
  assert.equal(made.size, 200000);
});
