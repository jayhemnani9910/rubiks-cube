export const formatTime = (milliseconds, precision = 3) => {
  const safePrecision = Number.isFinite(precision) ? precision : 3;
  // Round once to the shown precision so seconds never display as 60
  const scale = 10 ** safePrecision;
  const totalUnits = Math.round((Math.max(0, milliseconds) / 1000) * scale);
  const minutes = Math.floor(totalUnits / (60 * scale));
  const secondsText = ((totalUnits - minutes * 60 * scale) / scale).toFixed(safePrecision);
  const paddedSeconds = secondsText.padStart(
    safePrecision > 0 ? 3 + safePrecision : 2,
    "0"
  );

  if (minutes > 0) {
    return `${minutes}:${paddedSeconds}`;
  }

  return paddedSeconds;
};

// Reads a typed time: 12.34, 1:02.50, 1234 (12.34), 12.34+ (a +2 already counted in),
// DNF or DNF(12.34). Returns { timeMs, penalty }, or null when it is not a time.
export const parseTypedTime = (text) => {
  const typed = text.trim().toLowerCase().replace(",", ".");
  if (typed === "dnf") {
    return { timeMs: 0, penalty: "dnf" };
  }
  const match = /^(dnf\()?(?:(\d{1,3}):)?(\d+)(?:\.(\d{1,3}))?(\+)?(\))?$/.exec(typed);
  if (!match) {
    return null;
  }
  const [, dnf, minutes, whole, fraction, plus, close] = match;
  if (Boolean(dnf) !== Boolean(close) || (dnf && plus)) {
    return null;
  }

  let timeMs;
  if (minutes === undefined && fraction === undefined && whole.length > 2) {
    // Digits only: the last two are hundredths, the two before them seconds
    const seconds = Number(whole.slice(-4, -2));
    if (seconds > 59 || whole.length > 7) {
      return null;
    }
    timeMs = Number(whole.slice(0, -4)) * 60000 + seconds * 1000 + Number(whole.slice(-2)) * 10;
  } else {
    if (minutes !== undefined && (whole.length > 2 || Number(whole) > 59)) {
      return null;
    }
    timeMs =
      Number(minutes ?? 0) * 60000 +
      Number(whole) * 1000 +
      Number((fraction ?? "").padEnd(3, "0"));
  }
  if (plus) {
    timeMs -= 2000;
  }
  if (timeMs <= 0) {
    return null;
  }
  return { timeMs, penalty: dnf ? "dnf" : plus ? "plus2" : "ok" };
};

export const createId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const EMPTY_SCRAMBLE = "\u00A0";

export const applyPenalty = (solve) => {
  if (solve.penalty === "dnf") {
    return null;
  }
  const base = solve.timeMs ?? 0;
  return solve.penalty === "plus2" ? base + 2000 : base;
};

export const parseTokens = (scramble) =>
  scramble
    .trim()
    .split(/\s+/)
    .filter(Boolean);

export const normalizeToken = (token) => {
  const modifier = token.endsWith("'")
    ? "'"
    : token.endsWith("2")
    ? "2"
    : "";
  const base = modifier ? token.slice(0, -1) : token;
  return { base, modifier };
};

export const validateScramble = (scramble, moves, scrambleLength) => {
  if (!scramble) {
    return false;
  }

  const tokens = parseTokens(scramble);
  if (tokens.length < scrambleLength) {
    return false;
  }

  const moveSet = new Set(moves);
  return tokens.every((token) => {
    const { base, modifier } = normalizeToken(token);
    if (!moveSet.has(base)) {
      return false;
    }
    return modifier === "" || modifier === "2" || modifier === "'";
  });
};

// Adds a solve at the front and keeps at most `limit` solves for its cube and
// session. Other cubes and sessions are left alone.
export const addSolveCapped = (solves, solve, limit) => {
  const cube = solve.cubeType ?? "3x3";
  let kept = 0;
  return [solve, ...solves].filter((s) => {
    if ((s.cubeType ?? "3x3") !== cube || s.sessionId !== solve.sessionId) {
      return true;
    }
    kept += 1;
    return kept <= limit;
  });
};

export const computeAverage = (values) => {
  if (!values.length) {
    return null;
  }
  const total = values.reduce((sum, value) => sum + value, 0);
  return total / values.length;
};

export const computeAverageOf = (solves, count) => {
  if (solves.length < count) {
    return null;
  }

  const recent = solves.slice(0, count);
  const numeric = recent.map((solve) => applyPenalty(solve));
  const dnfCount = numeric.filter((value) => value === null).length;
  // Trim 5% from each end: 1 for ao5/ao12, 5 for ao100
  const trim = Math.ceil(count * 0.05);

  if (dnfCount > trim) {
    return "DNF";
  }

  const sortable = numeric.map((value) => (value === null ? Infinity : value));
  sortable.sort((a, b) => a - b);
  const trimmed = sortable.slice(trim, -trim);
  if (!trimmed.length || trimmed.some((value) => !Number.isFinite(value))) {
    return "DNF";
  }

  return computeAverage(trimmed);
};

// WCA inspection: over the limit is +2, more than 2 seconds over is DNF
export const inspectionPenaltyFor = (elapsedSeconds, inspectionSeconds) => {
  if (elapsedSeconds > inspectionSeconds + 2) {
    return "dnf";
  }
  if (elapsedSeconds > inspectionSeconds) {
    return "plus2";
  }
  return "ok";
};
