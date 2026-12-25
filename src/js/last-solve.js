import { getActiveSolves, updateSolvePenalty, deleteSolve } from "./storage.js";
import { showCaseNote } from "./trainer/trainer.js";
import { showSolve, resetTimer } from "./timer.js";

const bar = () => document.getElementById("last-solve");

let lastId = null;

// The solve just made, while its cube and session are still the ones on screen
const lastSolve = () => {
  const newest = getActiveSolves()[0];
  return newest && newest.id === lastId ? newest : null;
};

export const renderLastSolve = () => {
  if (!bar()) {
    return;
  }
  const solve = lastSolve();
  showCaseNote(solve);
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
};

// The clock shows the last solve, so it follows a change made in the history
export const syncClock = (id) => {
  if (id !== lastId) {
    return;
  }
  const solve = lastSolve();
  if (solve) {
    showSolve(solve);
  } else {
    resetTimer();
  }
};

export const initLastSolve = ({ onChange }) => {
  bar()?.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    const solve = lastSolve();
    if (!button || !solve) {
      return;
    }
    const { penalty } = button.dataset;
    if (penalty) {
      // Pressing the active one again takes it back
      updateSolvePenalty(solve.id, solve.penalty === penalty ? "ok" : penalty);
      showSolve(lastSolve());
    } else {
      if (!window.confirm("Delete this solve?")) {
        return;
      }
      deleteSolve(solve.id);
      resetTimer();
    }
    // Space belongs to the timer again
    button.blur();
    onChange();
  });
};
