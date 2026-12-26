import { getState, getActiveSolves } from "./storage.js";
import {
  formatAverage,
  formatTime,
  applyPenalty,
  averageName,
  bestAverageOf,
  computeAverage,
  computeAverageOf,
  cutTimes,
  isBigCube,
  isolate,
  isShown,
  lastTimes,
  nextAo5,
  plural,
  standardDeviation,
} from "./utils.js";
import { getCubeConfig } from "./cubes.js";
import { renderLastSolve } from "./last-solve.js";
import { renderTrainer } from "./trainer/trainer.js";
import { practiceByDay, practiceByMonth } from "./practice.js";
import { openAverage } from "./average-view.js";

const AVERAGES = [3, 5, 12, 50, 100, 1000];

const statValue = (id) => document.getElementById(id);
const pbList = () => document.getElementById("pb-list");
const pbEmpty = () => document.getElementById("pb-empty");

const formatStat = (value, precision, format = formatTime) => {
  if (value === "DNF") {
    return "DNF";
  }

  if (value === null || value === undefined) {
    return "--";
  }

  return format(value, precision);
};

const ELEVEN_MONTHS = 330 * 24 * 60 * 60 * 1000;

const formatDate = (isoString) => {
  if (!isoString) {
    return "";
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  // Without its year while that is clear anyway
  const isRecent = Math.abs(Date.now() - date) < ELEVEN_MONTHS;
  return isolate(
    date.toLocaleDateString(undefined, {
      month: "short",
      day: "2-digit",
      year: isRecent ? undefined : "numeric",
    })
  );
};

// They are counted by our calendar, so they are named by it too
const formatMonth = (date) =>
  isolate(
    date.toLocaleDateString(undefined, { month: "short", year: "numeric", calendar: "gregory" })
  );

const renderPbHistory = (solves, precision) => {
  const list = pbList();
  const empty = pbEmpty();

  if (!list) {
    return;
  }

  list.innerHTML = "";

  let best = Infinity;
  const history = [];
  const chronological = solves.slice().reverse();

  chronological.forEach((solve) => {
    const value = applyPenalty(solve);
    if (value === null) {
      return;
    }
    if (value < best) {
      best = value;
      history.push({
        time: value,
        solve,
      });
    }
  });

  if (!history.length) {
    if (empty) {
      empty.classList.remove("hide");
    }
    return;
  }

  if (empty) {
    empty.classList.add("hide");
  }

  history
    .slice(-10)
    .reverse()
    .forEach((entry) => {
      const item = document.createElement("li");
      item.className = "pb-item";

      const time = document.createElement("button");
      time.type = "button";
      time.className = "average-button pb-time";
      time.title = "Show this solve";
      time.addEventListener("click", () => openAverage([entry.solve], time));
      time.textContent = formatTime(entry.time, precision);

      const meta = document.createElement("span");
      meta.className = "pb-meta";
      meta.textContent = formatDate(entry.solve.createdAt);

      item.append(time, meta);
      list.append(item);
    });
};

const averageCell = (id, text, solves) => {
  const cell = document.createElement("td");
  if (!solves) {
    cell.id = id;
    cell.textContent = text;
    return cell;
  }
  const button = document.createElement("button");
  button.type = "button";
  button.id = id;
  button.className = "average-button";
  button.textContent = text;
  button.title = "Show these solves";
  button.addEventListener("click", () => openAverage(solves, button));
  cell.append(button);
  return cell;
};

const renderAverages = (solves, precision) => {
  const body = document.getElementById("average-rows");
  if (!body) {
    return;
  }
  body.replaceChildren(
    ...AVERAGES.map((count) => {
      const now = computeAverageOf(solves, count);
      const best = bestAverageOf(solves, count);
      const row = document.createElement("tr");
      const name = document.createElement("th");
      name.scope = "row";
      name.textContent = averageName(count);
      row.append(
        name,
        averageCell(
          `stat-ao${count}-full`,
          formatStat(now, precision, formatAverage),
          now === null ? null : solves.slice(0, count)
        ),
        averageCell(
          `stat-ao${count}-best`,
          formatStat(best?.value, precision, formatAverage),
          best && solves.slice(best.index, best.index + count)
        )
      );
      return row;
    })
  );
};

const renderNextAverage = (solves, precision) => {
  const note = document.getElementById("next-average");
  const range = nextAo5(solves);
  note?.classList.toggle("hide", !range);
  if (note && range) {
    const [best, worst] = range.map((value) => formatStat(value, precision, formatAverage));
    note.textContent = `After your next solve the Ao5 is ${best} at best and ${worst} at worst.`;
  }
};

const SHOWN_DAYS = 14;

const SHOWN_MONTHS = 24;
const MINUTE = 60_000;

const showPractice = (id, practice, formatName, unitMs, precision) =>
  document.getElementById(id)?.replaceChildren(
    ...practice.map(({ date, count, mean, best, spentMs }) => {
      const row = document.createElement("tr");
      const name = document.createElement("th");
      name.scope = "row";
      name.textContent = formatName(date);
      const cells = [
        count.toLocaleString(),
        formatStat(mean, precision, formatAverage),
        formatStat(best, precision),
        // Never none, as there were solves
        Math.max(0.1, spentMs / unitMs).toFixed(1),
      ].map((text) => {
        const cell = document.createElement("td");
        cell.textContent = text;
        return cell;
      });
      row.append(name, ...cells);
      return row;
    })
  );

const renderPractice = (solves, precision) => {
  const days = practiceByDay(solves);
  document.getElementById("day-empty")?.classList.toggle("hide", days.length > 0);
  document.getElementById("day-table")?.classList.toggle("hide", !days.length);
  showPractice("day-rows", days.slice(0, SHOWN_DAYS), formatDate, MINUTE, precision);
  // One month says no more than its days
  const months = practiceByMonth(days).slice(0, SHOWN_MONTHS);
  document.getElementById("months")?.classList.toggle("hide", months.length < 2);
  showPractice("month-rows", months, formatMonth, 60 * MINUTE, precision);
};

const setTexts = (texts) =>
  Object.entries(texts).forEach(([id, text]) => {
    const element = statValue(id);
    if (element) {
      element.textContent = text;
    }
  });

export const renderStats = () => {
  const { settings, sessions } = getState();
  const { cubeType, sessionId, precision } = settings;
  const solves = cutTimes(getActiveSolves(), precision);
  const times = solves.map((solve) => applyPenalty(solve)).filter((value) => value !== null);
  const best = times.length ? times.reduce((a, b) => Math.min(a, b)) : null;

  // With one session its name says nothing
  const session = sessions.length > 1 ? sessions.find(({ id }) => id === sessionId) : null;

  // Compact stats bar
  setTexts({
    "stats-title": `${getCubeConfig(cubeType).label}, ${session?.name || "statistics"}`,
    "stat-best": formatStat(best, precision),
    "stat-mo3": formatStat(computeAverageOf(solves, 3), precision, formatAverage),
    "stat-ao5": formatStat(computeAverageOf(solves, 5), precision, formatAverage),
    "stat-ao12": formatStat(computeAverageOf(solves, 12), precision, formatAverage),
  });

  const big = isBigCube(cubeType);
  document.getElementById("pill-mo3")?.classList.toggle("hide", !big);
  document.getElementById("pill-ao12")?.classList.toggle("hide", big);

  const last = document.getElementById("last-times");
  last?.classList.toggle("hide", !solves.length);
  setTexts({ "last-times": `${plural(solves.length, "solve")}: ${lastTimes(solves, precision).join("  ")}` });

  renderLastSolve();
  renderTrainer();

  if (!isShown(document.getElementById("tab-stats"))) {
    return;
  }

  // Full stats panel
  const worst = times.length ? times.reduce((a, b) => Math.max(a, b)) : null;
  const dnfs = solves.length - times.length;
  setTexts({
    "stat-best-full": formatStat(best, precision),
    "stat-worst": formatStat(worst, precision),
    "stat-mean": formatStat(computeAverage(times), precision, formatAverage),
    "stat-deviation": formatStat(standardDeviation(times), precision, formatAverage),
    "stat-count": `${plural(solves.length, "solve")}${
      dnfs ? `, ${dnfs.toLocaleString()} DNF` : ""
    }`,
  });
  renderAverages(solves, precision);
  renderNextAverage(solves, precision);
  renderPractice(solves, precision);
  renderPbHistory(solves, precision);
};
