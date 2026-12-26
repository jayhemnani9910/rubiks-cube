// False while the element, or anything around it, is hidden
export const isShown = (element) => Boolean(element) && element.offsetParent !== null;

// A phone or tablet: no keys to mention
export const isTouchDevice = () => window.matchMedia("(hover: none) and (pointer: coarse)").matches;

// The Latin letter on the key for keyboards that type others, like Russian or Greek ones,
// and for keys an input method (Chinese, Japanese, Korean) keeps to itself. An accented
// letter is not one of those: on a Turkish keyboard ö would become the X.
export const keyOf = ({ key, code = "", shiftKey = false }) => {
  if (code === "Space") {
    return " ";
  }
  if (key !== "Process" && !/^(?!\p{Script=Latin})[\p{L}\p{M}]+$/u.test(key)) {
    return key;
  }
  const letter = /^Key([A-Z])$/.exec(code)?.[1];
  if (letter) {
    // Caps Lock counts too, for alphabets that have capitals
    const hasCase = key !== "Process" && key.toLowerCase() !== key.toUpperCase();
    const capital = hasCase ? key === key.toUpperCase() : shiftKey;
    return capital ? letter : letter.toLowerCase();
  }
  return { Comma: ",", Period: "." }[code] ?? key;
};

// Cut to the shown decimals, not rounded, like an official result: 9.996 is 9.99
export const formatTime = (milliseconds, precision = 3) => {
  const scale = 10 ** precision;
  // The tiny bit makes up for fractions a computer cannot hold exactly
  const units = Math.floor((Math.max(0, milliseconds) * scale) / 1000 + 1e-6);
  const minutes = Math.floor(units / (60 * scale));
  const seconds = ((units - minutes * 60 * scale) / scale).toFixed(precision);
  if (!minutes) {
    return seconds;
  }
  return `${minutes}:${seconds.padStart(precision ? precision + 3 : 2, "0")}`;
};

// Averages are rounded, also in official results
export const formatAverage = (milliseconds, precision) => {
  const unit = 1000 / 10 ** precision;
  // The tiny bit is for a half that came from the charts, which count in seconds
  return formatTime(Math.round(milliseconds / unit + 1e-8) * unit, precision);
};

// Reads a typed time: 12.34, .85, 1:02.50, 1234 (12.34), 12.34+ (a +2 already counted in),
// DNF or DNF(12.34). Returns { timeMs, penalty }, or null when it is not a time.
export const parseTypedTime = (text) => {
  // Full-width characters, as a Japanese keyboard types them
  const plain = text.replace(/[！-～]/g, (character) => character.normalize("NFKC"));
  const typed = plain.trim().toLowerCase().replace(/[,。]/, ".").replace(/^(dnf\()?\./, "$10.");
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
  // Hundreds of pasted digits are not a time either
  if (timeMs <= 0 || !Number.isSafeInteger(timeMs)) {
    return null;
  }
  return { timeMs, penalty: dnf ? "dnf" : plus ? "plus2" : "ok" };
};

// Keeps a Hebrew or Persian date in order inside our left-to-right text
export const isolate = (text) => `\u2068${text}\u2069`;

export const plural = (count, word) => `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;

// Not crypto.randomUUID(), which is missing on a page opened over plain http
export const createId = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(36)).join("-");

export const EMPTY_SCRAMBLE = "\u00A0";

export const applyPenalty = (solve) => {
  if (solve.penalty === "dnf") {
    return null;
  }
  const base = solve.timeMs ?? 0;
  return solve.penalty === "plus2" ? base + 2000 : base;
};

// Official results have two decimals, and averages come from those. So with two decimals
// on screen every time is cut first, or the averages would not match the times shown.
export const cutTimes = (solves, precision) =>
  precision >= 3
    ? solves
    : solves.map((solve) => ({ ...solve, timeMs: Math.floor(solve.timeMs / 10 + 1e-6) * 10 }));

// Mo3 is the average that counts for the big cubes
export const isBigCube = (cubeType) => ["6x6", "7x7"].includes(cubeType);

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

// How many of the best and of the worst times an average leaves out: 5%, so 1 for
// Ao5 and Ao12, 5 for Ao100. A mean of 3 counts them all.
const trimOf = (count) => (count <= 3 ? 0 : Math.ceil(count * 0.05));

const LIST_KEYS = /^(Arrow.*|Enter|Escape|Tab|Home|End|Page.*)$/;

const isListOpen = (select) => CSS.supports("selector(:open)") && select.matches(":open");

// Opened with the mouse or a tap: once a pick is made, or the list is closed without one,
// give the keyboard back to the timer, or Space just reopens the list. Arrow keys on the
// list keep their focus.
export const blurAfterPointer = (select) => {
  let byPointer = false;
  select?.addEventListener("pointerdown", () => {
    byPointer = true;
  });
  select?.addEventListener("keydown", ({ key }) => {
    if (key === "Escape") {
      return;
    }
    if (byPointer && !LIST_KEYS.test(key) && !isListOpen(select)) {
      select.blur();
    }
    byPointer = false;
  });
  select?.addEventListener("blur", () => {
    byPointer = false;
  });
  select?.addEventListener("change", () => {
    if (byPointer) {
      select.blur();
    }
  });
};

export const averageName = (count) => (count === 3 ? "Mo3" : `Ao${count}`);

export const computeAverageOf = (solves, count) => {
  if (solves.length < count) {
    return null;
  }

  const recent = solves.slice(0, count);
  const numeric = recent.map((solve) => applyPenalty(solve));
  const dnfCount = numeric.filter((value) => value === null).length;
  const trim = trimOf(count);

  if (dnfCount > trim) {
    return "DNF";
  }

  const sortable = numeric.map((value) => (value === null ? Infinity : value));
  sortable.sort((a, b) => a - b);
  const trimmed = sortable.slice(trim, count - trim);
  if (!trimmed.length || trimmed.some((value) => !Number.isFinite(value))) {
    return "DNF";
  }

  return computeAverage(trimmed);
};

// Average of `count` ending at every solve: result[i] covers solves[i] and the
// count - 1 before it. Same rules as computeAverageOf, without sorting each time.
export const rollingAverages = (solves, count) => {
  const values = solves.map((solve) => applyPenalty(solve) ?? Infinity);
  const result = new Array(solves.length).fill(null);
  const trim = trimOf(count);
  const sorted = [];

  // Where `value` is, or belongs, in the sorted window
  const position = (value) => {
    let low = 0;
    let high = sorted.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (sorted[middle] < value) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    return low;
  };

  for (let i = solves.length - 1; i >= 0; i -= 1) {
    if (sorted.length === count) {
      sorted.splice(position(values[i + count]), 1);
    }
    sorted.splice(position(values[i]), 0, values[i]);
    if (sorted.length === count) {
      let total = 0;
      for (let k = trim; k < count - trim; k += 1) {
        total += sorted[k];
      }
      result[i] = Number.isFinite(total) ? total / (count - 2 * trim) : "DNF";
    }
  }
  return result;
};

// The lowest average of `count` and where it starts in the list, or null
export const bestAverageOf = (solves, count) =>
  rollingAverages(solves, count).reduce(
    (best, value, index) =>
      typeof value === "number" && (best === null || value < best.value) ? { value, index } : best,
    null
  );

// Where the next solve can take the Ao5: with a perfect solve and with a DNF
export const nextAo5 = (solves) =>
  solves.length < 4
    ? null
    : ["ok", "dnf"].map((penalty) =>
        computeAverageOf([{ timeMs: 0, penalty }, ...solves.slice(0, 4)], 5)
      );

// What the newest solve just beat: "single", "Ao5" and so on. Nothing to beat, no record,
// and neither is a time that looks the same on screen.
export const newRecords = (allSolves, counts, precision = 3) => {
  const solves = cutTimes(allSolves, precision);
  const older = solves.slice(1);
  const shown = (value) => Math.round((value * 10 ** precision) / 1000);
  const beats = (value, best) =>
    typeof value === "number" && best !== null && shown(value) < shown(best);
  const times = older.map((solve) => applyPenalty(solve)).filter((time) => time !== null);
  const bestTime = times.length ? times.reduce((a, b) => Math.min(a, b)) : null;
  return [
    ...(solves.length && beats(applyPenalty(solves[0]), bestTime) ? ["single"] : []),
    ...counts
      .filter((count) => {
        const average = computeAverageOf(solves, count);
        const beatsBestOf = (list) => beats(average, bestAverageOf(list, count)?.value ?? null);
        // Mostly one of the last few was better, which saves going through all solves
        const recent = older.slice(0, count + 50);
        return (bestAverageOf(recent, count) === null || beatsBestOf(recent)) && beatsBestOf(older);
      })
      .map(averageName),
  ];
};

export const standardDeviation = (values) => {
  if (values.length < 2) {
    return null;
  }
  const mean = computeAverage(values);
  const squares = values.reduce((sum, value) => sum + (value - mean) ** 2, 0);
  return Math.sqrt(squares / (values.length - 1));
};

// The time that counts: 14.34 for a 12.34 with +2, or DNF
export const formatResult = (solve, precision) => {
  const adjusted = applyPenalty(solve);
  return adjusted === null ? "DNF" : formatTime(adjusted, precision);
};

// The time as cubers write it: 12.34, 14.34+ or DNF(12.34)
export const formatSolve = (solve, precision) => {
  const time = formatTime(solve.timeMs, precision);
  if (solve.penalty === "dnf") {
    return solve.timeMs ? `DNF(${time})` : "DNF";
  }
  return solve.penalty === "plus2" ? `${formatTime(solve.timeMs + 2000, precision)}+` : time;
};

// The last five times, oldest first. With five of them the best and worst are in brackets.
export const lastTimes = (solves, precision) =>
  solves.length < 5
    ? solves.map((solve) => formatSolve(solve, precision)).reverse()
    : describeAverage(solves.slice(0, 5), precision).lines.map(({ time }) => time);

// An average, or a single, written out to share, first solve first, dropped times in brackets.
// `solves` holds just the solves of this average, newest first.
export const describeAverage = (solves, precision) => {
  const count = solves.length;
  const average = computeAverageOf(cutTimes(solves, precision), count);
  const trim = trimOf(count);
  const byTime = solves
    .map((solve, index) => ({ index, value: applyPenalty(solve) ?? Infinity }))
    .sort((a, b) => (a.value === b.value ? 0 : a.value - b.value));
  const dropped = new Set(
    [...byTime.slice(0, trim), ...byTime.slice(count - trim)].map(({ index }) => index)
  );
  const lines = solves
    .map((solve, index) => {
      const time = formatSolve(solve, precision);
      return { time: dropped.has(index) ? `(${time})` : time, scramble: solve.scramble ?? "" };
    })
    .reverse();
  if (count === 1) {
    return { title: `Single: ${lines[0].time}`, lines };
  }
  const value = average === "DNF" ? "DNF" : formatAverage(average, precision);
  return { title: `${averageName(count)}: ${value}`, lines };
};

const BIN_SIZES = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300, 600];

// Where times stop being normal, like a clock nobody stopped, in whole seconds. Null when
// there are none like that, too few solves to tell, or so many that they are just slow.
export const outlierLimit = (seconds) => {
  if (seconds.length < 10) {
    return null;
  }
  const sorted = Float64Array.from(seconds).sort();
  const low = sorted[Math.floor(sorted.length / 4)];
  const high = sorted[Math.floor((sorted.length * 3) / 4)];
  const limit = Math.ceil(high + 3 * Math.max(high - low, high / 10));
  const over = sorted.filter((value) => value > limit).length;
  return over > 0 && over <= Math.max(2, sorted.length / 20) ? limit : null;
};

// Counts solves per time bin. Seconds in, bins on round numbers out. Outliers share one
// last bin, marked `over`, or they would press all others into a bar or two.
export const buildHistogram = (allSeconds) => {
  if (!allSeconds.length) {
    return { size: 1, bins: [] };
  }
  const limit = outlierLimit(allSeconds) ?? Infinity;
  const seconds = allSeconds.filter((value) => value <= limit);
  const min = seconds.reduce((a, b) => Math.min(a, b));
  const max = seconds.reduce((a, b) => Math.max(a, b));
  const size = BIN_SIZES.find((step) => (max - min) / step <= 11) ?? Math.ceil((max - min) / 11);
  // Whole bin numbers, so 0.1 steps do not drift
  const first = Math.floor(min / size + 1e-9);
  const last = Math.floor(max / size + 1e-9);
  const edge = (bin) => Math.min(limit, Number((bin * size).toFixed(1)));
  const bins = Array.from({ length: last - first + 1 }, (_, i) => ({
    start: edge(first + i),
    // The last bin can reach past the limit
    end: edge(first + i + 1),
    count: 0,
  }));
  seconds.forEach((value) => {
    bins[Math.floor(value / size + 1e-9) - first].count += 1;
  });
  if (seconds.length < allSeconds.length) {
    bins.push({ start: edge(last + 1), count: allSeconds.length - seconds.length, over: true });
  }
  return { size, bins };
};

// Not the Enter that confirms a word in Japanese or Chinese, which has code 229. `isComposing`
// says too little: Safari has it off by then, and an Android keyboard on at a real Enter.
export const isEnter = ({ key, keyCode }) => key === "Enter" && keyCode !== 229;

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
