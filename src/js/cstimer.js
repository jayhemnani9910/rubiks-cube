// Reads a csTimer export ("Export to file"). Its shape:
//   { session1: [solve, ...], ..., properties: { sessionData: { 1: { name, opt } } } }
//   solve = [[penalty, milliseconds, ...], scramble, comment, unix seconds]
// Sessions and sessionData may also be JSON strings. Solves run oldest first.

const asObject = (value) => {
  if (typeof value !== "string") {
    return value;
  }
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

const sessionKeys = (data) =>
  Object.keys(data)
    .filter((key) => /^session\d+$/.test(key))
    .sort((a, b) => Number(a.slice(7)) - Number(b.slice(7)));

export const isCsTimerExport = (data) =>
  data !== null &&
  typeof data === "object" &&
  !Array.isArray(data) &&
  !Array.isArray(data.solves) &&
  sessionKeys(data).length > 0;

// The csTimer sessions this app trains too
const TRAINERS = { pll: "PLL", oll: "OLL", easyc: "CROSS" };

// csTimer's other 3x3 training scrambles do not have the cube in their name
const TRAINING_3X3 = new Set(
  (
    "edges corners pllx2 ollx2 lsll2 ll zbll zbllx2 coll cll ell 2gll zzll zbls eols wvls vls " +
    "f2l eoline eocross easyxc sbrx cmll lse lsemu mt3qb mteole mttdr mt6cp mtcdrll mtl5ep ttll r3ni"
  ).split(" ")
);

// The others are named "333", "222so", "2223", "444wca", "333oh"; no name means 3x3
const cubeTypeFor = (scrambleType) => {
  if (Object.hasOwn(TRAINERS, scrambleType ?? "")) {
    return TRAINERS[scrambleType];
  }
  if (!scrambleType || TRAINING_3X3.has(scrambleType)) {
    return "3x3";
  }
  const match = /^([2-7])\1\1/.exec(scrambleType);
  return match ? `${match[1]}x${match[1]}` : null;
};

const toSolve = (entry, cubeType) => {
  const [penalty, milliseconds] = Array.isArray(entry?.[0]) ? entry[0] : [];
  if (!Number.isFinite(milliseconds) || milliseconds < 0) {
    return null;
  }
  const seconds = entry[3];
  const createdAt =
    Number.isFinite(seconds) && seconds > 0 && seconds < 1e11
      ? new Date(seconds * 1000).toISOString()
      : "";
  const solve = {
    // More than one +2 is rare; the extra seconds go into the time itself
    timeMs: Math.round(milliseconds + Math.max(0, (penalty || 0) - 2000)),
    penalty: penalty < 0 ? "dnf" : penalty > 0 ? "plus2" : "ok",
    cubeType,
    scramble: typeof entry[1] === "string" ? entry[1].trim() : "",
    createdAt,
  };
  if (typeof entry[2] === "string" && entry[2].trim()) {
    solve.comment = entry[2].trim();
  }
  return solve;
};

// -> { sessions: [{ name, solves }], skipped: [{ name, count }] }, solves newest first
export const readCsTimer = (data) => {
  const info = asObject(asObject(data.properties)?.sessionData) ?? {};
  const sessions = [];
  const skipped = [];

  sessionKeys(data).forEach((key) => {
    const entries = asObject(data[key]);
    if (!Array.isArray(entries) || !entries.length) {
      return;
    }
    const number = key.slice(7);
    const label = String(info[number]?.name ?? number).trim() || number;
    // Unnamed csTimer sessions are just numbers, which say nothing here
    const name = /^\d+$/.test(label) ? `csTimer ${label}` : label;
    const cubeType = cubeTypeFor(info[number]?.opt?.scrType ?? info[number]?.scr);
    if (!cubeType) {
      skipped.push({ name, count: entries.length });
      return;
    }
    const solves = entries.map((entry) => toSolve(entry, cubeType)).filter(Boolean);
    if (solves.length) {
      sessions.push({ name, solves: solves.reverse() });
    }
  });

  return { sessions, skipped };
};

const SCRAMBLE_TYPES = {
  "2x2": "222so",
  "3x3": "333",
  "4x4": "444wca",
  "5x5": "555wca",
  "6x6": "666wca",
  "7x7": "777wca",
  PLL: "pll",
  OLL: "oll",
  CROSS: "easyc",
};

const PENALTIES = { ok: 0, plus2: 2000, dnf: -1 };

// Writes a file csTimer can import. A csTimer session has one kind of scramble, so a
// session here becomes one for each cube used in it.
export const writeCsTimer = ({ sessions, solves }) => {
  const data = {};
  const info = {};
  sessions.forEach((session) => {
    const own = solves
      .filter((solve) => solve.sessionId === session.id)
      .map((solve) => ({ ...solve, cubeType: solve.cubeType ?? "3x3" }));
    const cubes = new Set(own.map((solve) => solve.cubeType));
    cubes.forEach((cubeType) => {
      const number = Object.keys(info).length + 1;
      info[number] = {
        name: cubes.size > 1 ? `${session.name} ${cubeType}` : session.name,
        opt: { scrType: SCRAMBLE_TYPES[cubeType] ?? "333" },
        rank: number,
      };
      data[`session${number}`] = own
        .filter((solve) => solve.cubeType === cubeType)
        .map(({ penalty, timeMs, scramble, comment, createdAt }) => [
          [PENALTIES[penalty] ?? 0, timeMs],
          scramble ?? "",
          comment ?? "",
          Math.floor(Date.parse(createdAt) / 1000) || 0,
        ])
        .reverse();
    });
  });
  data.properties = { sessionData: JSON.stringify(info), sessionN: Object.keys(info).length };
  return data;
};
