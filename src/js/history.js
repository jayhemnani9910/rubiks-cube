import {
  getState,
  getActiveSolves,
  updateSolvePenalty,
  changeSolve,
  clearSolvesForSelection,
  getSessions,
  moveSolves,
} from "./storage.js";
import { crossScramble, solveCrosses } from "./cross.js";
import { formatResult, formatTime, isEnter, isolate, isShown } from "./utils.js";
import { caseName } from "./trainer/trainer.js";
import { renderStats } from "./stats.js";
import { renderCharts } from "./charts.js";
import { deleteWithUndo, showOwnTime, syncClock } from "./last-solve.js";
import { showToast, UNDO } from "./toast.js";
import { getCubeConfig } from "./cubes.js";

const DOUBLE_CLICK = 500;
let deletedAt = -Infinity;

const solveList = () => document.getElementById("solve-list");
const solveEmpty = () => document.getElementById("solve-empty");
const clearButton = () => document.getElementById("clear-solves");

// Thousands of rows would freeze the page, so the list grows on request
const PAGE_SIZE = 100;
let shownCount = PAGE_SIZE;
let shownFor = "";

const moreButton = () => document.getElementById("solve-more");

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

export const renderAll = () => {
  renderSolves();
  renderStats();
  renderCharts();
};

const moveTo = (ids, sessionId) => {
  const from = getState().settings.sessionId;
  const move = (target) => {
    moveSolves(ids, target);
    ids.forEach(syncClock);
    renderAll();
  };
  move(sessionId);
  const name = getSessions().find(({ id }) => id === sessionId)?.name;
  const what = ids.length === 1 ? "Solve" : `${ids.length.toLocaleString()} solves`;
  showToast(`${what} moved to ${name}`, [UNDO, () => move(from)]);
};

// Asks where to, for solves timed in the wrong session
const toggleMove = (item) => {
  const open = item.querySelector(".solve-move");
  if (open) {
    open.remove();
    return;
  }
  const { solveId } = item.dataset;
  const ids = getActiveSolves().map(({ id }) => id);
  const withNewer = ids.slice(0, ids.indexOf(solveId) + 1);

  const target = document.createElement("select");
  target.className = "session-select";
  target.setAttribute("aria-label", "Move to session");
  target.append(
    ...getSessions()
      .filter(({ id }) => id !== getState().settings.sessionId)
      .map(({ id, name }) => new Option(name, id))
  );
  const button = (text, moved) => {
    const element = document.createElement("button");
    element.type = "button";
    element.textContent = text;
    element.addEventListener("click", () => moveTo(moved, target.value));
    return element;
  };
  const row = document.createElement("div");
  row.className = "solve-move";
  row.append(target, button("Move this", [solveId]));
  if (withNewer.length > 1) {
    row.append(button(`This and ${(withNewer.length - 1).toLocaleString()} newer`, withNewer));
  }
  item.append(row);
  target.focus();
};

const formatWhen = (createdAt) => {
  const date = new Date(createdAt || NaN);
  return Number.isNaN(date.getTime())
    ? ""
    : isolate(date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }));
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
  // One line here, though a note from another timer can have more
  field.value = (solve.comment ?? "").replace(/\s*\n\s*/g, " ");
  const untouched = field.value;
  item.append(field);
  field.focus();
  field.addEventListener("blur", () => {
    const comment = field.value === untouched ? (solve.comment ?? "") : field.value.trim();
    if (comment !== (solve.comment ?? "")) {
      changeSolve(solve.id, { comment });
    }
    // Only this row: a new list would swallow the click that left the field
    item.querySelector(".solve-about").textContent = aboutText({ ...solve, comment });
    field.remove();
  });
  field.addEventListener("keydown", (event) => {
    if (isEnter(event)) {
      field.blur();
    }
  });
};

// Where the keyboard is in the list, to put it back in a new one; null after a click, as
// Space would then press the button of another solve
const rememberFocus = (list) => {
  const { activeElement } = document;
  const item = activeElement?.closest(".solve-item");
  if (!item || !activeElement.matches(":focus-visible")) {
    return () => {};
  }
  const index = [...list.children].indexOf(item);
  const control = activeElement.closest(".solve-move") ? "solve-move-button" : activeElement.classList[0];
  return () => {
    const next = list.children[Math.min(index, list.children.length - 1)];
    (next?.querySelector(`.${control}`) ?? document.querySelector('[data-tab="history"]')).focus();
  };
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

  const restoreFocus = rememberFocus(list);
  list.innerHTML = "";

  if (!filteredSolves.length) {
    if (emptyState) {
      emptyState.classList.remove("hide");
    }
    if (clear) {
      clear.classList.add("hide");
    }
    restoreFocus();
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
    time.textContent = formatResult(solve, settings.precision);
    time.title = formatTime(solve.timeMs, settings.precision);

    const penaltySelect = document.createElement("select");
    penaltySelect.className = "solve-penalty";
    penaltySelect.setAttribute("aria-label", `Penalty of solve ${filteredSolves.length - index}`);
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
    deleteButton.setAttribute("aria-label", `Delete solve ${filteredSolves.length - index}`);

    const actions = document.createElement("div");
    actions.className = "solve-actions";
    if (["3x3", "CROSS"].includes(solve.cubeType ?? "3x3") && crossScramble(solve.scramble)) {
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
    actions.append(noteButton);
    if (getSessions().length > 1) {
      const moveButton = document.createElement("button");
      moveButton.type = "button";
      moveButton.className = "solve-move-button";
      moveButton.textContent = "Move";
      moveButton.title = "Move to another session";
      actions.append(moveButton);
    }
    actions.append(penaltySelect, deleteButton);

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
  restoreFocus();
};

export const bindHistory = () => {
  moreButton()?.addEventListener("click", () => {
    shownCount += PAGE_SIZE;
    renderSolves();
  });

  const list = solveList();
  if (list) {
    // Focus moves on to the next solve, so a held Enter would delete them all
    list.addEventListener("keydown", (event) => {
      if (event.repeat && event.key === "Enter") {
        event.preventDefault();
      }
    });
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
      renderAll();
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
      const move = event.target.closest(".solve-move-button");
      if (move) {
        toggleMove(move.closest(".solve-item"));
        return;
      }
      const button = event.target.closest(".solve-delete");
      const item = button?.closest(".solve-item");
      if (!item?.dataset.solveId) {
        return;
      }
      // The next solve moves up under the second click, and Undo brings back only one.
      // With Enter `detail` is 0, and each press is meant.
      if (event.detail && performance.now() - deletedAt < DOUBLE_CLICK) {
        return;
      }
      deletedAt = performance.now();
      deleteWithUndo(item.dataset.solveId);
    });
  }

  const clear = clearButton();
  if (clear) {
    clear.addEventListener("click", () => {
      const { cubeType, sessionId } = getState().settings;
      const count = getActiveSolves().length;
      const confirmed = window.confirm(
        `Delete ${count} ${getCubeConfig(cubeType).label} solve${count === 1 ? "" : "s"} from this session?`
      );
      if (!confirmed) {
        return;
      }
      clearSolvesForSelection(cubeType ?? "3x3", sessionId);
      showOwnTime();
      renderAll();
    });
  }
};
