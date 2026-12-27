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

test("empty lines and a spreadsheet that saved the file again do not cost a solve", () => {
  const row = (note) => `"333";"Normal";"9000";"${at}";"R U";"0";"${note}"`;
  const { sessions } = readTwistyTimer(`${HEADER}${row("one")}\n\n${row("two")}\r\n\r\n${row("three")}\n\n`);
  assert.deepEqual(sessions[0].solves.map(({ comment }) => comment), ["one", "two", "three"]);
  const read = (rows) =>
    readTwistyTimer(HEADER + rows).sessions.flatMap(({ solves }) => solves.map(({ timeMs, comment }) => [timeMs, comment]));
  const wanted = [[9000, 'said "no"; ok'], [8000, undefined], [7000, "last"]];
  const note = '"said ""no""; ok"';
  assert.deepEqual(read(`333;OH;9000;${at};R U;0;${note}\n333;OH;8000;${at};R;0;\n333;OH;7000;${at};R;0;"last"`), wanted);
  assert.deepEqual(read(`"333";"OH";9000;${at};"R U";0;${note}\n"333";"OH";8000;${at};"R";0;\n"333";"OH";7000;${at};"R";0;"last"\n`), wanted);
});

test("broken rows are left out", () => {
  assert.deepEqual(readTwistyTimer(HEADER), { sessions: [], skipped: [] });
  const broken = `"333";"Normal"\n"333";"Normal";"abc";"1";"R";"0";""\n"333";"Normal";"";"1";"R";"0";""\n"333";"Normal";"9";"1";"R";"toString";""\n`;
  assert.deepEqual(readTwistyTimer(HEADER + broken).sessions, []);
});
