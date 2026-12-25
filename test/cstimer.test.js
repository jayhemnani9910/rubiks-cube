import assert from "node:assert/strict";
import { test } from "node:test";
import { isCsTimerExport, readCsTimer } from "../src/js/cstimer.js";

// Same shape as a real export: sessionData is a JSON string inside properties
const exported = {
  session1: [
    [[0, 12340], "R U R' U'", "", 1700000000],
    [[2000, 10000], "F2 D", "messed up the PLL", 1700000060],
    [[-1, 15000], "B2 L", "", 1700000120],
  ],
  session2: JSON.stringify([[[0, 3210], "R U2 F", "", 1700000200]]),
  session3: [[[0, 5000], "U L R'", "", 1700000300]],
  session4: [],
  properties: {
    sessionN: 4,
    sessionData: JSON.stringify({
      1: { name: 1, opt: {}, rank: 1 },
      2: { name: "Pocket", opt: { scrType: "222so" }, rank: 2 },
      3: { name: "Pyra", opt: { scrType: "pyrso" }, rank: 3 },
      4: { name: 4, opt: {}, rank: 4 },
    }),
  },
};

test("a csTimer export is told apart from this app's own", () => {
  assert.equal(isCsTimerExport(exported), true);
  assert.equal(isCsTimerExport({ solves: [], sessions: [] }), false);
  assert.equal(isCsTimerExport(null), false);
  assert.equal(isCsTimerExport([1]), false);
});

test("csTimer solves keep time, penalty, scramble, comment and date, newest first", () => {
  const { sessions } = readCsTimer(exported);
  assert.deepEqual(sessions[0], {
    name: "csTimer 1",
    solves: [
      { timeMs: 15000, penalty: "dnf", cubeType: "3x3", scramble: "B2 L", createdAt: "2023-11-14T22:15:20.000Z" },
      {
        timeMs: 10000,
        penalty: "plus2",
        cubeType: "3x3",
        scramble: "F2 D",
        createdAt: "2023-11-14T22:14:20.000Z",
        comment: "messed up the PLL",
      },
      { timeMs: 12340, penalty: "ok", cubeType: "3x3", scramble: "R U R' U'", createdAt: "2023-11-14T22:13:20.000Z" },
    ],
  });
});

test("the csTimer scramble type picks the cube, and other puzzles are skipped", () => {
  const { sessions, skipped } = readCsTimer(exported);
  assert.deepEqual(
    sessions.map((s) => [s.name, s.solves[0].cubeType]),
    [["csTimer 1", "3x3"], ["Pocket", "2x2"]]
  );
  assert.deepEqual(skipped, [{ name: "Pyra", count: 1 }]);
});

test("one-handed and big-cube csTimer sessions land on the right cube", () => {
  const cubeFor = (scrType) =>
    readCsTimer({
      session1: [[[0, 1000], "", "", 1]],
      properties: { sessionData: { 1: { name: "x", opt: { scrType } } } },
    }).sessions[0]?.solves[0].cubeType;
  assert.equal(cubeFor("333oh"), "3x3");
  assert.equal(cubeFor("777wca"), "7x7");
  assert.equal(cubeFor("pll"), "3x3");
  assert.equal(cubeFor("2223"), "2x2");
  assert.equal(cubeFor("mgmp"), undefined);
  assert.equal(cubeFor("888"), undefined);
});

test("broken csTimer solves are left out and missing details do not stop the import", () => {
  const { sessions } = readCsTimer({
    session1: [null, [], [[0, "x"]], [[0, -4]], [[0, 9000]], [[4000, 9000], 5, null, "late"]],
  });
  assert.deepEqual(sessions[0].solves, [
    { timeMs: 11000, penalty: "plus2", cubeType: "3x3", scramble: "", createdAt: "" },
    { timeMs: 9000, penalty: "ok", cubeType: "3x3", scramble: "", createdAt: "" },
  ]);
});
