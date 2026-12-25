import { getActiveSolves, getState, updateSettings } from "../storage.js";
import { cutTimes, formatAverage, formatTime, isShown } from "../utils.js";
import { randomInt } from "../random-state/cubie.js";
import { nextCaseScramble } from "../random-state/scrambler.js";
import { CROSS_COLORS, crossScramble, solveCrosses } from "../cross.js";
import { CASES } from "./cases.js";
import { casePicture } from "./case-picture.js";
import { caseStats, pickCase } from "./pick.js";

export const isTraining = () => Object.hasOwn(CASES, getState().settings.cubeType);

// There the case should be seen at once; a cross is planned first
export const isTrainingLastLayer = () => isTraining() && getState().settings.cubeType !== "CROSS";

const NAMES = {
  PLL: (id) => `${id} perm`,
  OLL: (id) => `OLL ${id}`,
  CROSS: (id) => `${id}-move cross`,
};

// An imported solve can name a case on a cube that has none
export const caseName = (type, id) => NAMES[type]?.(id) ?? "";

// Skipped cases are saved, so a case is on until it is switched off
const isOn = (type, id) => !getState().settings.skippedCases.includes(`${type} ${id}`);

const activeIds = (type) => CASES[type].map(({ id }) => id).filter((id) => isOn(type, id));

let lastId = null;

// -> { sequence, caseId } for a case that needs the practice
export const nextTraining = async () => {
  const { cubeType: type, crossColor } = getState().settings;
  const chosen = activeIds(type);
  // With all of them off there is nothing to pick from, so use every case
  const ids = chosen.length ? chosen : CASES[type].map(({ id }) => id);
  // A long cross is slower without being known less well, so there each length is as likely
  const stats = caseStats(type === "CROSS" ? [] : getActiveSolves());
  const caseId = pickCase(ids, stats, lastId, randomInt(2 ** 30) / 2 ** 30);
  lastId = caseId;
  const sequence = await nextCaseScramble(type, caseId, crossColor);
  if (type === "CROSS") {
    // Sets up the solver now, as the first time takes a moment and would come right at a stop
    solveCrosses(sequence);
  }
  return { caseId, sequence };
};

// Nothing when the colour was changed since, as it was for a cross of `length` moves
const shortestCross = (scramble, length) => {
  const moves = crossScramble(scramble);
  const { crossColor } = getState().settings;
  const cross =
    moves &&
    solveCrosses(moves).find((one) => one.color === crossColor && one.moves.length === Number(length));
  return cross ? [cross.rotation, ...cross.moves].join(" ").trim() : "";
};

// Tells what the case just solved was, and an algorithm for it
export const showCaseNote = (solve) => {
  const note = document.getElementById("case-note");
  if (!note) {
    return;
  }
  const item = solve?.caseId && CASES[solve.cubeType]?.find(({ id }) => id === solve.caseId);
  note.classList.toggle("hide", !item);
  note.classList.remove("record-note");
  note.textContent = item
    ? [caseName(solve.cubeType, item.id), item.alg ?? shortestCross(solve.scramble, item.id)]
        .filter(Boolean)
        .join(": ")
    : "";
};

const caseRow = (type, item, stats, precision) => {
  const row = document.createElement("tr");
  const name = caseName(type, item.id);
  const time = (value, format) => (value ? format(value, precision) : "--");
  row.innerHTML = `
    <th scope="row"><label>
      <input type="checkbox" value="${item.id}" ${isOn(type, item.id) ? "checked" : ""}>
      ${item.alg ? casePicture(type, item) : ""}<span>${name}</span>
    </label>${item.alg ? `<div class="case-alg">${item.alg}</div>` : ""}</th>
    <td>${stats?.count ?? 0}</td><td>${time(stats?.average, formatAverage)}</td><td>${time(stats?.best, formatTime)}</td>`;
  return row;
};

export const renderTrainer = () => {
  const training = isTraining();
  const button = document.querySelector('[data-tab="cases"]');
  button?.classList.toggle("hide", !training);
  if (!training) {
    // Its tab is gone, so go back to the first one
    if (button?.classList.contains("active")) {
      document.querySelector('[data-tab="stats"]')?.click();
    }
    return;
  }
  const rows = document.getElementById("case-rows");
  if (!rows || !isShown(document.getElementById("tab-cases"))) {
    return;
  }
  const { cubeType: type, precision, crossColor } = getState().settings;
  document.getElementById("cross-color-row").classList.toggle("hide", type !== "CROSS");
  document.getElementById("cross-color").value = crossColor;
  document.getElementById("case-order").classList.toggle("hide", type === "CROSS");
  document.getElementById("yellow-top").classList.toggle("hide", type === "CROSS");
  const stats = caseStats(cutTimes(getActiveSolves(), precision));
  const slowness = ({ id }) => stats.get(id)?.average ?? 0;
  const slowestFirst = [...CASES[type]].sort((a, b) => slowness(b) - slowness(a));
  rows.replaceChildren(...slowestFirst.map((item) => caseRow(type, item, stats.get(item.id), precision)));
  document.getElementById("case-count").textContent =
    `${activeIds(type).length} of ${CASES[type].length} on`;
};

const setCases = (type, ids, on) => {
  const keys = new Set(ids.map((id) => `${type} ${id}`));
  const others = getState().settings.skippedCases.filter((key) => !keys.has(key));
  updateSettings({ skippedCases: on ? others : [...others, ...keys] });
};

// `onChange` runs when other cases may come up than before
export const initTrainer = ({ onChange }) => {
  const color = document.getElementById("cross-color");
  color?.replaceChildren(...CROSS_COLORS.map((name) => new Option(name, name)));
  color?.addEventListener("change", ({ target }) => {
    updateSettings({ crossColor: target.value });
    onChange();
  });
  document.getElementById("case-rows")?.addEventListener("change", ({ target }) => {
    const { cubeType } = getState().settings;
    setCases(cubeType, [target.value], target.checked);
    document.getElementById("case-count").textContent =
      `${activeIds(cubeType).length} of ${CASES[cubeType].length} on`;
    onChange();
  });
  document.querySelectorAll("[data-cases]").forEach((button) => {
    button.addEventListener("click", () => {
      const { cubeType } = getState().settings;
      setCases(cubeType, CASES[cubeType].map(({ id }) => id), button.dataset.cases === "all");
      renderTrainer();
      onChange();
    });
  });
};
