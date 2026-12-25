import {
  getState,
  getActiveSolves,
  updateSolvePenalty,
  changeSolve,
  clearSolvesForSelection,
} from "./storage.js";
import { crossScramble, solveCrosses } from "./cross.js";
import { formatTime, applyPenalty, isShown } from "./utils.js";
import { caseName } from "./trainer/trainer.js";
import { renderStats } from "./stats.js";
import { renderCharts } from "./charts.js";
import { deleteWithUndo, syncClock } from "./last-solve.js";

const solveList = () => document.getElementById("solve-list");
const solveEmpty = () => document.getElementById("solve-empty");
const clearButton = () => document.getElementById("clear-solves");

// Thousands of rows would freeze the page, so the list grows on request
const PAGE_SIZE = 100;
let shownCount = PAGE_SIZE;
let shownFor = "";

const moreButton = () => document.getElementById("solve-more");

const getDisplayTime = (solve, precision) => {
  const adjusted = applyPenalty(solve);
  if (adjusted === null) {
    return "DNF";
  }
  return formatTime(adjusted, precision);
};

// Shows or hides the shortest crosses of a solve, to compare with the one you did
const toggleCrosses = (item, button) => {
  const shown = item.querySelector(".solve-crosses");
  button.setAttribute("aria-expanded", String(!shown));
  if (shown) {
    shown.remove();
    return;
  }
  const { scramble } = getState().solves.find((solve) => solve.id === item.dataset.solveId);
  const list = document.createElement("ul");
  list.className = "solve-crosses";
  list.append(
    ...solveCrosses(crossScramble(scramble)).map(({ color, rotation, moves }) => {
      const line = document.createElement("li");
      const hold = rotation && `(${rotation}) `;
      line.textContent = `${color}, ${moves.length}: ${hold}${moves.join(" ") || "already done"}`;
      return line;
    })
  );
  item.append(list);
};

const formatWhen = (createdAt) => {
  const date = new Date(createdAt || NaN);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

const aboutText = (solve) =>
  [
    formatWhen(solve.createdAt),
    solve.caseId && caseName(solve.cubeType, solve.caseId),
    solve.comment,
  ]
    .filter(Boolean)
    .join(" · ");

// Opens a field to write a note on a solve; leaving it or Enter saves
const editNote = (item) => {
  if (item.querySelector(".solve-note")) {
    return;
  }
  const solve = getState().solves.find(({ id }) => id === item.dataset.solveId);
  const field = document.createElement("input");
  field.className = "solve-note";
  field.maxLength = 200;
  field.placeholder = "Note, for example: PLL skip";
  field.setAttribute("aria-label", "Note on this solve");
  field.value = solve.comment ?? "";
  item.append(field);
  field.focus();
  field.addEventListener("blur", () => {
    const comment = field.value.trim();
    if (comment !== (solve.comment ?? "")) {
      changeSolve(solve.id, { comment });
    }
    // Only this row: a new list would swallow the click that left the field
    item.querySelector(".solve-about").textContent = aboutText({ ...solve, comment });
    field.remove();
  });
  field.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      field.blur();
    }
  });
};

export const renderSolves = () => {
  const { settings } = getState();
  const list = solveList();
  const emptyState = solveEmpty();
  const clear = clearButton();
  const filteredSolves = getActiveSolves();

  if (!list || !isShown(document.getElementById("tab-history"))) {
    return;
  }

  const selection = `${settings.sessionId} ${settings.cubeType}`;
  if (selection !== shownFor) {
    shownFor = selection;
    shownCount = PAGE_SIZE;
  }
  const more = moreButton();
  if (more) {
    const left = filteredSolves.length - shownCount;
    more.classList.toggle("hide", left <= 0);
    more.textContent = `Show ${Math.min(left, PAGE_SIZE)} more of ${left.toLocaleString()}`;
  }

  list.innerHTML = "";

  if (!filteredSolves.length) {
    if (emptyState) {
      emptyState.classList.remove("hide");
    }
    if (clear) {
      clear.classList.add("hide");
    }
    return;
  }

  if (emptyState) {
    emptyState.classList.add("hide");
  }
  if (clear) {
    clear.classList.remove("hide");
  }

  filteredSolves.slice(0, shownCount).forEach((solve, index) => {
    const item = document.createElement("li");
    item.className = "solve-item";
    item.dataset.solveId = solve.id;

    const header = document.createElement("div");
    header.className = "solve-row";

    const label = document.createElement("span");
    label.className = "solve-index";
    label.textContent = `#${filteredSolves.length - index}`;

    const time = document.createElement("span");
    time.className = "solve-time";
    time.textContent = getDisplayTime(solve, settings.precision);
    time.title = formatTime(solve.timeMs, settings.precision);

    const penaltySelect = document.createElement("select");
    penaltySelect.className = "solve-penalty";
    penaltySelect.innerHTML = `
      <option value="ok">OK</option>
      <option value="plus2">+2</option>
      <option value="dnf">DNF</option>
    `;
    penaltySelect.value = solve.penalty;
    // A DNF saved without a time has nothing to fall back to
    penaltySelect.disabled = solve.penalty === "dnf" && solve.timeMs === 0;

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "solve-delete";
    deleteButton.textContent = "\u00d7";
    deleteButton.title = "Delete this solve";
    deleteButton.setAttribute("aria-label", "Delete this solve");

    const actions = document.createElement("div");
    actions.className = "solve-actions";
    if ((solve.cubeType ?? "3x3") === "3x3" && crossScramble(solve.scramble)) {
      const crossButton = document.createElement("button");
      crossButton.type = "button";
      crossButton.className = "solve-cross";
      crossButton.textContent = "Cross";
      crossButton.title = "Show the shortest cross on each colour";
      crossButton.setAttribute("aria-expanded", "false");
      actions.append(crossButton);
    }
    const noteButton = document.createElement("button");
    noteButton.type = "button";
    noteButton.className = "solve-note-button";
    noteButton.textContent = "Note";
    noteButton.title = "Write a note on this solve";
    actions.append(noteButton, penaltySelect, deleteButton);

    header.append(label, time, actions);

    const meta = document.createElement("div");
    meta.className = "solve-meta";
    meta.textContent = solve.scramble || "No scramble";

    const about = document.createElement("div");
    about.className = "solve-about";
    about.textContent = aboutText(solve);

    item.append(header, meta, about);
    list.append(item);
  });
};

export const bindHistory = () => {
  moreButton()?.addEventListener("click", () => {
    shownCount += PAGE_SIZE;
    renderSolves();
  });

  const list = solveList();
  if (list) {
    list.addEventListener("change", (event) => {
      const target = event.target;
      if (!target.classList.contains("solve-penalty")) {
        return;
      }

      const item = target.closest(".solve-item");
      if (!item || !item.dataset.solveId) {
        return;
      }

      updateSolvePenalty(item.dataset.solveId, target.value);
      syncClock(item.dataset.solveId);
      renderSolves();
      renderStats();
      renderCharts();
    });

    list.addEventListener("click", (event) => {
      const cross = event.target.closest(".solve-cross");
      if (cross) {
        toggleCrosses(cross.closest(".solve-item"), cross);
        return;
      }
      const note = event.target.closest(".solve-note-button");
      if (note) {
        editNote(note.closest(".solve-item"));
        return;
      }
      const button = event.target.closest(".solve-delete");
      const item = button?.closest(".solve-item");
      if (!item?.dataset.solveId) {
        return;
      }
      deleteWithUndo(item.dataset.solveId);
    });
  }

  const clear = clearButton();
  if (clear) {
    clear.addEventListener("click", () => {
      const { cubeType, sessionId } = getState().settings;
      const count = getActiveSolves().length;
      const confirmed = window.confirm(
        `Delete ${count} ${cubeType ?? "3x3"} solve${count === 1 ? "" : "s"} from this session?`
      );
      if (!confirmed) {
        return;
      }
      clearSolvesForSelection(cubeType ?? "3x3", sessionId);
      renderSolves();
      renderStats();
      renderCharts();
    });
  }
};
