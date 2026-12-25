import { getActiveSolves, getState, updateSolvePenalty, deleteSolve } from "./storage.js";
import { showCaseNote } from "./trainer/trainer.js";
import { isTimerActive, showSolve, resetTimer } from "./timer.js";
import { showAgain } from "./scramble.js";
import { showToast, UNDO } from "./toast.js";
import { isBigCube, newRecords } from "./utils.js";

const bar = () => document.getElementById("last-solve");

let lastId = null;
// The colour its cross was for
let lastCrossColor = null;

// The solve just made, while its cube and session are still the ones on screen
const lastSolve = () => {
  const newest = getActiveSolves()[0];
  return newest && newest.id === lastId ? newest : null;
};

const showRecordNote = (solve) => {
  const note = document.getElementById("case-note");
  if (!note || solve?.caseId) {
    return;
  }
  const { cubeType, precision } = getState().settings;
  const counts = isBigCube(cubeType) ? [3, 5, 12] : [5, 12, 100];
  const records = solve ? newRecords(getActiveSolves(), counts, precision) : [];
  note.classList.toggle("record-note", records.length > 0);
  if (records.length) {
    note.classList.remove("hide");
    note.textContent = `New best ${records.join(", ")}`;
  }
};

export const renderLastSolve = () => {
  if (!bar()) {
    return;
  }
  const solve = lastSolve();
  showCaseNote(solve);
  showRecordNote(solve);
  bar().classList.toggle("last-solve-empty", !solve);
  bar()
    .querySelectorAll("[data-penalty]")
    .forEach((button) => {
      button.setAttribute("aria-pressed", String(solve?.penalty === button.dataset.penalty));
      // A DNF typed without a time has no time to go back to
      button.disabled = Boolean(solve) && solve.timeMs === 0;
    });
};

export const setLastSolve = (solve) => {
  lastId = solve.id;
  lastCrossColor = getState().settings.crossColor;
};

// The clock shows the last solve, so it follows a change made in the history
export const syncClock = (id) => {
  if (id !== lastId || isTimerActive()) {
    return;
  }
  const solve = lastSolve();
  if (solve) {
    showSolve(solve);
  } else {
    resetTimer();
  }
};

// After a switch to another cube or session
export const showOwnTime = () => syncClock(lastId);

let onChange = () => {};

// Deletes at once; the message brings it back
export const deleteWithUndo = (id, ...other) => {
  const undo = deleteSolve(id);
  syncClock(id);
  onChange();
  const takeBack = () => {
    undo();
    syncClock(id);
    onChange();
  };
  showToast("Solve deleted", [UNDO, takeBack], ...other);
};

export const deleteLastSolve = () => {
  const solve = lastSolve();
  if (!solve) {
    return;
  }
  // After a false start the cube in your hands still has that scramble
  const { cubeType, caseId } = solve;
  const sequence = solve.scramble?.split(/\s+/).filter(Boolean) ?? [];
  const isOtherCross =
    cubeType === "CROSS" && getState().settings.crossColor !== lastCrossColor;
  const again = () => {
    if (!isTimerActive()) {
      showAgain({ sequence, cubeType, caseId });
    }
  };
  deleteWithUndo(solve.id, ...(sequence.length && !isOtherCross ? [["Same scramble", again]] : []));
};

// Asking for the same penalty again takes it back
export const toggleLastPenalty = (penalty) => {
  const solve = lastSolve();
  // A DNF typed without a time has no time to go back to
  if (!solve || solve.timeMs === 0) {
    return;
  }
  updateSolvePenalty(solve.id, solve.penalty === penalty ? "ok" : penalty);
  syncClock(solve.id);
  onChange();
};

export const initLastSolve = (options) => {
  onChange = options.onChange;
  bar()?.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) {
      return;
    }
    if (button.dataset.penalty) {
      toggleLastPenalty(button.dataset.penalty);
    } else {
      deleteLastSolve();
    }
    // Space belongs to the timer again
    button.blur();
  });
};
