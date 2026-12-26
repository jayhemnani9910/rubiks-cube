// Reads a Twisty Timer backup (Android, "Export" then "Backup"), a text file:
//   Puzzle,Category,Time(millis),Date(millis),Scramble,Penalty,Comment
//   "333";"Normal";"12340";"1700000000000";"R U";"0";"note"
// The rows use semicolons, the first line does not.

const HEADER = "Puzzle,Category,Time(millis),Date(millis),Scramble,Penalty,Comment";
// The app puts quotes around everything and leaves those inside a note as they are, so a
// value ends at a quote with the next value, the next row or nothing after it
const FIELD = /(?:"([^]*?)"(?=;(?:["\r\n]|$)|\s*(?:\n"|$))|([^;"\r\n]*))(;|\r?\n|$)/g;
const IS_FROM_APP = /^\s*"[^"]*";"[^"]*";"\d/;
// A spreadsheet that saved the file again doubles the quotes inside
const SHEET_FIELD = /(?:"((?:[^"]|"")*)"|([^;"\r\n]*))(;|\r?\n|$)/g;

const PUZZLES = { 222: "2x2", 333: "3x3", 444: "4x4", 555: "5x5", 666: "6x6", 777: "7x7" };
const PENALTIES = { 0: "ok", 1: "plus2", 2: "dnf" };

export const isTwistyTimerBackup = (text) => text.replace(/^\uFEFF/, "").startsWith(HEADER);

const parseRows = (text) => {
  const rows = [[]];
  for (const [, quoted, plain, end] of text.matchAll(IS_FROM_APP.test(text) ? FIELD : SHEET_FIELD)) {
    rows.at(-1).push(quoted?.replaceAll('""', '"') ?? plain);
    if (end !== ";") {
      rows.push([]);
    }
  }
  return rows;
};

const toSolve = ([puzzle, , time, date, scramble, penaltyCode, comment]) => {
  const penalty = Object.hasOwn(PENALTIES, penaltyCode) && PENALTIES[penaltyCode];
  // A +2 is already in the time there
  const timeMs = Number(time || NaN) - (penalty === "plus2" ? 2000 : 0);
  // Anything else is a hidden row that is not a solve
  if (!penalty || !Number.isFinite(timeMs) || timeMs < 0) {
    return null;
  }
  const at = new Date(Number(date || NaN));
  return {
    timeMs: Math.round(timeMs),
    penalty,
    cubeType: PUZZLES[puzzle],
    scramble: (scramble ?? "").trim(),
    createdAt: Number.isNaN(at.getTime()) ? "" : at.toISOString(),
    ...(comment?.trim() && { comment: comment.trim() }),
  };
};

// Same answer as readCsTimer. A category becomes a session.
export const readTwistyTimer = (text) => {
  const sessions = new Map();
  const skipped = new Map();
  parseRows(text.slice(text.indexOf("\n") + 1))
    .filter((row) => row.length >= 6)
    .forEach((row) => {
      const [puzzle, category] = row;
      if (!Object.hasOwn(PUZZLES, puzzle)) {
        skipped.set(puzzle, (skipped.get(puzzle) ?? 0) + 1);
        return;
      }
      const solve = toSolve(row);
      if (solve) {
        const name = category === "Normal" ? "Twisty Timer" : category.trim() || "Twisty Timer";
        if (!sessions.has(name)) {
          sessions.set(name, []);
        }
        sessions.get(name).push(solve);
      }
    });
  return {
    sessions: [...sessions].map(([name, solves]) => ({
      name,
      solves: solves.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    })),
    skipped: [...skipped].map(([name, count]) => ({ name, count })),
  };
};
