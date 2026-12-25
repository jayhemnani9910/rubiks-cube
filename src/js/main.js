import { handleInput } from "./input.js";
import { initCube } from "./cube.js";
import { editScramble, generateScramble, initScrambleSteps } from "./scramble.js";
import { initTimer, hasJustStopped, isTimerRunning, stopTimer } from "./timer.js";
import { initLastSolve, setLastSolve } from "./last-solve.js";
import { initTrainer } from "./trainer/trainer.js";
import { initTypedEntry } from "./typed-entry.js";
import { initSettings } from "./settings.js";
import { bindHistory, renderSolves } from "./history.js";
import { renderStats } from "./stats.js";
import { initCharts, renderCharts } from "./charts.js";
import { initSessions, refreshSessionOptions } from "./sessions.js";
import { initIO, renderBackupNote } from "./io.js";
import { initPwa } from "./pwa.js";
import { initPreview } from "./preview.js";
import { initLeaderboard } from "./leaderboard.js";
import { initTutorial } from "./tutorial.js";
import { initOnboarding } from "./onboarding.js";
import { initSolver } from "./solver.js";
import { initAverageView } from "./average-view.js";
import { initPanels, isOverlayOpen, onPanelView } from "./panels.js";
import { getState, loadSolves, onExternalChange } from "./storage.js";
import { warmUp } from "./random-state/scrambler.js";

// The solver needs a moment to set up; let it work while the page loads
warmUp(getState().settings.cubeType);

// Before the wait below: it needs the load event of the page
initPwa();

// Nothing below may run without the saved solves
await loadSolves();

// Letters, digits, Space and the big keys around them, but not volume or function keys
const STOP_KEYS = /^(.|Enter|Shift|Tab|Backspace|Control|Alt|Meta|Arrow.*)$/;

document.addEventListener("keydown", (event) => {
  const tagName = event.target.tagName;
  if (tagName === "INPUT" || tagName === "SELECT" || tagName === "TEXTAREA") {
    return;
  }
  // Leave browser shortcuts (Ctrl/Cmd/Alt + key) alone, but a palm on Ctrl
  // must not keep the clock running
  if ((event.ctrlKey || event.metaKey || event.altKey) && !isTimerRunning()) {
    return;
  }
  // Keys belong to whatever is covering the timer (Space presses its buttons),
  // except Space still stops a running solve
  if (isOverlayOpen() && !(event.code === "Space" && isTimerRunning())) {
    return;
  }
  // Any key you would hit stops the clock; Escape throws the solve away
  if (isTimerRunning() && STOP_KEYS.test(event.key)) {
    event.preventDefault();
    if (!event.repeat) {
      stopTimer();
    }
    return;
  }
  if (event.key.startsWith("Arrow") || event.code === "Space") {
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
  handleInput(event.key, event.timeStamp);
});

// Firefox presses a focused button when Space comes up, even if the timer took the key
document.addEventListener("keyup", (event) => {
  if (event.code === "Space" && event.target.tagName === "BUTTON" && !isOverlayOpen()) {
    event.preventDefault();
  }
});

document.querySelector(".generate")?.addEventListener("click", generateScramble);
document.getElementById("scramble-edit")?.addEventListener("click", editScramble);

initTimer({
  onSolve: (solve) => {
    setLastSolve(solve);
    renderSolves();
    renderStats();
    renderCharts();
    // Every solve gets a fresh scramble, like other timers
    generateScramble();
  },
});
bindHistory();
initScrambleSteps();
initTypedEntry();
initSettings();
initSessions();
initIO();
initPreview();
initLeaderboard();
initTutorial();
initOnboarding();
initSolver();
initPanels();
initAverageView();
renderSolves();
renderStats();
initCharts();
renderCharts();

// Scramble once the 3D cube exists, so it gets the moves too
initCube().then(generateScramble);

const renderAll = () => {
  renderSolves();
  renderStats();
  renderCharts();
};

initTrainer({ onChange: generateScramble });
initLastSolve({ onChange: renderAll });
onExternalChange(() => {
  refreshSessionOptions();
  renderAll();
});
onPanelView(renderAll);
onPanelView(renderBackupNote);
