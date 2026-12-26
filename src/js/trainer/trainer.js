import { getActiveSolves, getState, updateSettings } from "../storage.js";
import { cutTimes, formatAverage, formatTime, isShown } from "../utils.js";
import { randomInt } from "../random-state/cubie.js";
import { nextCaseScramble } from "../random-state/scrambler.js";
import { CROSS_COLORS, crossScramble, solveCrosses } from "../cross.js";
import { CASES } from "./cases.js";
import { casePicture } from "./case-picture.js";
import { caseStats, firstAverages, pickCase } from "./pick.js";
import { hideToast, showToast, UNDO } from "../toast.js";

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

// With all of them off there is nothing to pick from, so use every case
const pickedFrom = (type) => {
  const chosen = activeIds(type);
  return chosen.length ? chosen : CASES[type].map(({ id }) => id);
};

// None for a cross, which is another one each time
const algorithmFor = (type, { id, alg }) =>
  alg && (getState().settings.algorithms[`${type} ${id}`] ?? alg);

let lastId = null;

// -> { sequence, caseId } for a case that needs the practice
export const nextTraining = async () => {
  const { cubeType: type, crossColor } = getState().settings;
  // A long cross is slower without being known less well, so there each length is as likely
  const stats = caseStats(type === "CROSS" ? [] : getActiveSolves());
  const caseId = pickCase(pickedFrom(type), stats, lastId, randomInt(2 ** 30) / 2 ** 30);
  lastId = caseId;
  const sequence = await nextCaseScramble(type, caseId, crossColor);
  if (type === "CROSS") {
    // Sets up the solver now, as the first time takes a moment and would come right at a stop
    solveCrosses(sequence);
  }
  return { caseId, sequence };
};

// Nothing when the colour was changed since, as it was for a cross of `length` moves
export const shortestCross = (scramble, length) => {
  const moves = crossScramble(scramble);
  const { crossColor } = getState().settings;
  const cross =
    moves &&
    solveCrosses(moves).find((one) => one.color === crossColor && one.moves.length === Number(length));
  return cross ? [cross.rotation, ...cross.moves].join(" ").trim() : "";
};

let notedSolve = null;

// Tells what the case just solved was, and an algorithm for it
export const showCaseNote = (solve) => {
  notedSolve = solve;
  const note = document.getElementById("case-note");
  if (!note) {
    return;
  }
  const item = solve?.caseId && CASES[solve.cubeType]?.find(({ id }) => id === solve.caseId);
  note.classList.toggle("hide", !item);
  note.classList.remove("record-note");
  note.textContent = item
    ? [caseName(solve.cubeType, item.id), algorithmFor(solve.cubeType, item) ?? shortestCross(solve.scramble, item.id)]
        .filter(Boolean)
        .join(": ")
    : "";
};

const algorithmButton = (type, item) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "case-alg";
  button.title = "Use your own algorithm";
  // As text: it can come from an imported file
  button.textContent = algorithmFor(type, item);
  button.addEventListener("click", () => editAlgorithm(button, type, item));
  return button;
};

const editAlgorithm = (button, type, item) => {
  const field = document.createElement("input");
  field.className = "case-own";
  field.maxLength = 120;
  field.placeholder = item.alg;
  field.setAttribute("aria-label", `Your algorithm for ${caseName(type, item.id)}`);
  field.value = button.textContent;
  button.replaceWith(field);
  field.focus();
  field.addEventListener("blur", () => {
    const { [`${type} ${item.id}`]: _old, ...others } = getState().settings.algorithms;
    const own = field.value.trim();
    // Empty brings ours back
    const isOwn = own && own !== item.alg;
    updateSettings({ algorithms: isOwn ? { ...others, [`${type} ${item.id}`]: own } : others });
    field.replaceWith(algorithmButton(type, item));
    if (notedSolve?.cubeType === type && notedSolve.caseId === item.id) {
      showCaseNote(notedSolve);
    }
  });
  field.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      // Or it would press the button that comes back
      event.preventDefault();
      const cell = field.parentElement;
      field.blur();
      cell.querySelector("button").focus();
    }
  });
};

const caseRow = (type, item, stats, first, precision) => {
  const row = document.createElement("tr");
  const name = caseName(type, item.id);
  const time = (value, format) => (value ? format(value, precision) : "--");
  row.innerHTML = `
    <th scope="row"><label>
      <input type="checkbox" value="${item.id}" ${isOn(type, item.id) ? "checked" : ""}>
      ${item.alg ? casePicture(type, item) : ""}<span>${name}</span>
    </label></th>
    <td>${stats?.count ?? 0}</td><td>${time(stats?.average, formatAverage)}${
      first ? `<div class="case-first">was ${formatAverage(first, precision)}</div>` : ""
    }</td><td>${time(stats?.best, formatTime)}</td>`;
  if (item.alg) {
    row.querySelector("th").append(algorithmButton(type, item));
  }
  return row;
};

const renderCount = (type) => {
  const on = activeIds(type).length;
  document.getElementById("case-count").textContent = on
    ? `${on} of ${CASES[type].length} on`
    : "None on, so all come up";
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
  document.getElementById("own-algorithm").classList.toggle("hide", type === "CROSS");
  const solves = cutTimes(getActiveSolves(), precision);
  const stats = caseStats(solves);
  const firsts = firstAverages(solves);
  const slowness = ({ id }) => stats.get(id)?.average ?? 0;
  const slowestFirst = [...CASES[type]].sort((a, b) => slowness(b) - slowness(a));
  rows.replaceChildren(
    ...slowestFirst.map((item) =>
      caseRow(type, item, stats.get(item.id), firsts.get(item.id), precision)
    )
  );
  renderCount(type);
};

const setCases = (type, ids, on) => {
  const keys = new Set(ids.map((id) => `${type} ${id}`));
  const others = getState().settings.skippedCases.filter((key) => !keys.has(key));
  updateSettings({ skippedCases: on ? others : [...others, ...keys] });
};

const ALL_CASES = "All cases";

// `onChange` runs when the scramble on screen is no longer one to train
export const initTrainer = ({ onChange }) => {
  const color = document.getElementById("cross-color");
  color?.replaceChildren(...CROSS_COLORS.map((name) => new Option(name, name)));
  color?.addEventListener("change", ({ target }) => {
    updateSettings({ crossColor: target.value });
    // Its "Same scramble" may be for another colour
    hideToast();
    onChange();
  });
  const casesChanged = () => {
    // It could take back an older choice
    hideToast(ALL_CASES);
    const { cubeType } = getState().settings;
    if (isTraining() && !pickedFrom(cubeType).includes(document.getElementById("seq")?.dataset.caseId)) {
      onChange();
    }
  };
  document.getElementById("case-rows")?.addEventListener("change", ({ target }) => {
    if (target.type !== "checkbox") {
      return;
    }
    const { cubeType } = getState().settings;
    setCases(cubeType, [target.value], target.checked);
    renderCount(cubeType);
    casesChanged();
  });
  document.querySelectorAll("[data-cases]").forEach((button) => {
    button.addEventListener("click", () => {
      const { cubeType, skippedCases } = getState().settings;
      const allOn = button.dataset.cases === "all";
      const change = (action) => {
        action();
        renderTrainer();
        casesChanged();
      };
      change(() => setCases(cubeType, CASES[cubeType].map(({ id }) => id), allOn));
      showToast(`${ALL_CASES} ${allOn ? "on" : "off"}`, [
        UNDO,
        () => change(() => updateSettings({ skippedCases })),
      ]);
    });
  });
};
