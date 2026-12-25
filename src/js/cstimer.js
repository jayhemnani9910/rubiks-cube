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

// csTimer names its scrambles "333", "222so", "444wca", "333oh"; no name means 3x3
const cubeTypeFor = (scrambleType) => {
  if (!scrambleType) {
    return "3x3";
  }
  const match = /^([2-7])\1\1(?!\d)/.exec(scrambleType);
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

// -> { sessions: [{ id, name, solves }], skipped: [{ name, count }] }, solves newest first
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
      sessions.push({ id: `cstimer-${number}`, name, solves: solves.reverse() });
    }
  });

  return { sessions, skipped };
};
