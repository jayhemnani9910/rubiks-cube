import { handleInput } from "./input.js";
import { initCube } from "./cube.js";
import { editScramble, generateScramble, initScrambleSteps, showScrambleOnCube } from "./scramble.js";
import { initTimer, hasJustStopped, isTimerActive, isTimerRunning, releaseTimer, stopTimer } from "./timer.js";
import { initLastSolve, renderLastSolve, setLastSolve, showOwnTime } from "./last-solve.js";
import { initTrainer } from "./trainer/trainer.js";
import { focusTypedEntry, initTypedEntry } from "./typed-entry.js";
import { initSettings } from "./settings.js";
import { bindHistory, renderAll, renderSolves } from "./history.js";
import { renderStats } from "./stats.js";
import { initCharts, renderCharts } from "./charts.js";
import { initSessions, refreshSessionOptions } from "./sessions.js";
import { initIO, remindToExport, renderBackupNote } from "./io.js";
import { initPwa, suggestHomeScreen } from "./pwa.js";
import { hideToast, pressUndo } from "./toast.js";
import { initTutorial } from "./tutorial.js";
import { initOnboarding } from "./onboarding.js";
import { initAverageView } from "./average-view.js";
import { isDialogOpen, initPanels, isOverlayOpen, onPanelView } from "./panels.js";
import { getState, loadSolves, onExternalChange } from "./storage.js";
import { warmUp } from "./random-state/scrambler.js";
import { keyOf } from "./utils.js";

// The solver needs a moment to set up; let it work while the page loads
warmUp(getState().settings.cubeType);

// Before the wait below: it needs the load event of the page
initPwa();

// Nothing below may run without the saved solves
await loadSolves();

// Letters, digits, Space and the big keys around them, but not volume or function keys
const STOP_KEYS =
  /^(.|Enter|Shift|Tab|CapsLock|Backspace|Delete|Insert|Home|End|Page.*|Clear|Control|Alt|AltGraph|Meta|Dead|Process|Arrow.*)$/;

document.addEventListener("keydown", (event) => {
  // Not the target: a list may just have given the keyboard back
  const { tagName } = document.activeElement;
  if (tagName === "INPUT" || tagName === "SELECT" || tagName === "TEXTAREA") {
    return;
  }
  const key = keyOf(event);
  const isUndoKey =
    (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && key.toLowerCase() === "z";
  if (isUndoKey && !isTimerActive() && !isDialogOpen() && pressUndo()) {
    event.preventDefault();
    return;
  }
  // Leave browser shortcuts (Ctrl/Cmd/Alt + key) alone, but a palm on Ctrl
  // must not keep the clock running
  if ((event.ctrlKey || event.metaKey || event.altKey) && !isTimerRunning()) {
    return;
  }
  // Keys belong to whatever is covering the timer (Space presses its buttons),
  // except Space still stops a running solve
  if (isOverlayOpen() && !(key === " " && isTimerRunning())) {
    return;
  }
  // Any key you would hit stops the clock; Escape throws the solve away
  if (isTimerRunning() && STOP_KEYS.test(key)) {
    event.preventDefault();
    if (!event.repeat) {
      stopTimer(event.timeStamp);
    }
    return;
  }
  // A time typed after a click elsewhere: the key goes on into the field
  if (/^(\d|Backspace)$/.test(event.key) && focusTypedEntry()) {
    return;
  }
  if (event.key.startsWith("Arrow") || key === " ") {
    event.preventDefault();
  }
  // Must not turn or clear the next scramble
  if (hasJustStopped(event.timeStamp)) {
    return;
  }
  // Held keys auto-repeat; only the arrow keys (view rotation) should
  if (event.repeat && !event.key.startsWith("Arrow")) {
    return;
  }
  handleInput(key, event.timeStamp);
});

// Firefox presses a focused button when Space comes up, even if the timer took the key
document.addEventListener("keyup", (event) => {
  const isSpace = keyOf(event) === " ";
  if (isSpace) {
    releaseTimer(event.timeStamp, "key");
  }
  if (isSpace && event.target.tagName === "BUTTON" && !isOverlayOpen()) {
    event.preventDefault();
  }
});

// A slip on these must not swap the scramble you are looking at or solving
const unlessTiming = (action) => () => {
  if (!isTimerActive()) {
    action();
  }
};
document.querySelector(".generate")?.addEventListener("click", unlessTiming(generateScramble));
document.getElementById("scramble-edit")?.addEventListener("click", unlessTiming(editScramble));

initTimer({
  onSolve: (solve) => {
    setLastSolve(solve);
    renderAll();
    suggestHomeScreen(getState().solves.length);
    // Every solve gets a fresh scramble, like other timers
    generateScramble();
  },
  // The buttons under the clock still belong to the last solve
  onCancel: showOwnTime,
});
bindHistory();
initScrambleSteps();
initTypedEntry();
initSettings();
initSessions();
initIO();
initTutorial();
initOnboarding();
initPanels();
initAverageView();
renderSolves();
renderStats();
initCharts();
renderCharts();

initCube().then(showScrambleOnCube);
generateScramble()
  // After a first visit on a bigger cube, 3x3 and the trainer must work offline too
  .then(() => warmUp("3x3"));

initTrainer({
  onChange: () => {
    generateScramble();
    renderLastSolve();
  },
});
initLastSolve({ onChange: renderAll });
onExternalChange(() => {
  // What it would take back may be gone
  hideToast();
  refreshSessionOptions();
  showOwnTime();
  renderAll();
  renderBackupNote();
});
onPanelView(renderAll);
onPanelView(renderBackupNote);
remindToExport();
// An installed app can stay open for weeks
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    remindToExport();
  }
});
