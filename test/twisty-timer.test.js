import assert from "node:assert/strict";
import { test } from "node:test";
import { isTwistyTimerBackup, readTwistyTimer } from "../src/js/twisty-timer.js";

const HEADER = "Puzzle,Category,Time(millis),Date(millis),Scramble,Penalty,Comment\n";
const at = 1700000000000;
const backup =
  HEADER +
  `"333";"Normal";"12340";"${at}";"R U R'";"0";""\n` +
  `"333";"Normal";"12000";"${at + 60000}";"F2 D";"1";"said ""no""; then\nyes"\r\n` +
  `"222";"Normal";"4000";"${at + 120000}";"R U2";"2";\n` +
  `"333";"OH";"20000";"${at}";"L2";"0";""\n` +
  `"333";"OH";"1";"${at}";"";"10";""\n` +
  `"mega";"Normal";"90000";"${at}";"R++";"0";""\n`;

test("a Twisty Timer backup is recognised by its first line", () => {
  assert.equal(isTwistyTimerBackup(backup), true);
  assert.equal(isTwistyTimerBackup("\uFEFF" + backup), true);
  assert.equal(isTwistyTimerBackup('{"solves":[]}'), false);
});

test("Twisty Timer solves keep everything, newest first, a category becomes a session", () => {
  const { sessions, skipped } = readTwistyTimer(backup);
  assert.deepEqual(sessions, [
    {
      name: "Twisty Timer",
      solves: [
        { timeMs: 4000, penalty: "dnf", cubeType: "2x2", scramble: "R U2", createdAt: "2023-11-14T22:15:20.000Z" },
        {
          // The +2 is part of the time in the file
          timeMs: 10000,
          penalty: "plus2",
          cubeType: "3x3",
          scramble: "F2 D",
          createdAt: "2023-11-14T22:14:20.000Z",
          comment: 'said "no"; then\nyes',
        },
        { timeMs: 12340, penalty: "ok", cubeType: "3x3", scramble: "R U R'", createdAt: "2023-11-14T22:13:20.000Z" },
      ],
    },
    {
      name: "OH",
      solves: [{ timeMs: 20000, penalty: "ok", cubeType: "3x3", scramble: "L2", createdAt: "2023-11-14T22:13:20.000Z" }],
    },
  ]);
  assert.deepEqual(skipped, [{ name: "mega", count: 1 }]);
});

test("quotes in a note are read whole, though Twisty Timer does not mark them", () => {
  const row = (note) => `"333";"Normal";"9000";"${at}";"R U";"0";"${note}"\n`;
  const notes = ['said "no" twice', '"no"', 'twice "no"', 'a "b"; c', "", "plain"];
  const { sessions } = readTwistyTimer(HEADER + notes.map(row).join(""));
  assert.deepEqual(
    sessions[0].solves.map(({ comment }) => comment ?? ""),
    notes
  );
});

test("broken rows are left out", () => {
  assert.deepEqual(readTwistyTimer(HEADER), { sessions: [], skipped: [] });
  const broken = `"333";"Normal"\n"333";"Normal";"abc";"1";"R";"0";""\n"333";"Normal";"";"1";"R";"0";""\n"333";"Normal";"9";"1";"R";"toString";""\n`;
  assert.deepEqual(readTwistyTimer(HEADER + broken).sessions, []);
});
