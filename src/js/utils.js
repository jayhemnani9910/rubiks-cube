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
