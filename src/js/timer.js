import { addSolve, getState, updateSettings } from "./storage.js";
import {
  createId,
  formatTime,
  applyPenalty,
  inspectionPenaltyFor,
  EMPTY_SCRAMBLE,
} from "./utils.js";
import { getCubeConfig } from "./cubes.js";
import { isScrambleReady, showWholeScramble } from "./scramble.js";
import { keepScreenOn, letScreenSleep } from "./wake-lock.js";
import { playInspectionCall, playStartSound, playStopSound } from "./sound.js";

let timerRunning = false;
let timerStart = 0;
let elapsed = 0;
// Of the solve on the clock
let shownPenalty = "ok";
let timerFrame = null;
let lastDisplayUpdate = 0;
const DISPLAY_INTERVAL = 33; // ~30fps throttle for timer text updates

let inspectionActive = false;
let inspectionStart = 0;
let inspectionFrame = null;
let inspectionPenalty = "ok";
const INSPECTION_CALLS = [8, 12];
let lastCall = 0;

// Two hands or a bouncing key right after a stop must not start the next solve
const RESTART_DELAY = 500;
let stoppedAt = -Infinity;
let stoppedByTouch = false;

let onSolveCallback = null;

// What the solve belongs to, read when the timer starts. The scramble, cube and
// session controls can still be clicked mid-solve.
let solveContext = null;

const readSolveContext = () => {
  const sequence = document.getElementById("seq");
  const scramble = sequence?.textContent?.trim();
  const caseId = sequence?.dataset.caseId;
  const { cubeType, sessionId } = getState().settings;
  return {
    scramble: scramble && scramble !== EMPTY_SCRAMBLE ? scramble : "",
    cubeType,
    sessionId,
    ...(caseId && { caseId }),
  };
};

const timerDisplay = () => document.getElementById("timer");
const inspectionDisplay = () => document.getElementById("inspection");
const timerArea = () => document.querySelector(".timer-area");

const updateTimerDisplay = () => {
  const display = timerDisplay();
  if (!display) {
    return;
  }

  shownPenalty = "ok";
  const precision = getState().settings.precision;
  display.textContent = formatTime(elapsed, precision);
};

const updateTimerDisplayWithPenalty = (penalty) => {
  shownPenalty = penalty;
  const display = timerDisplay();
  if (!display) {
    return;
  }

  if (penalty === "dnf") {
    display.textContent = "DNF";
    return;
  }

  const precision = getState().settings.precision;
  const adjusted = penalty === "plus2" ? elapsed + 2000 : elapsed;
  display.textContent = formatTime(adjusted, precision);
};

const updateInspectionDisplay = () => {
  const display = inspectionDisplay();
  if (!display) {
    return;
  }

  const elapsedSeconds = (performance.now() - inspectionStart) / 1000;
  const inspectionSeconds =
    getCubeConfig(getState().settings.cubeType).inspectionSeconds ?? 15;
  const remaining = inspectionSeconds - elapsedSeconds;

  // The calls a judge makes in competition
  const call = INSPECTION_CALLS.findLast((seconds) => elapsedSeconds >= seconds) ?? 0;
  if (call > lastCall && remaining >= 0) {
    lastCall = call;
    playInspectionCall();
  }

  if (remaining >= 0) {
    display.textContent = `Inspection ${remaining.toFixed(1)}s${call ? ` (${call} seconds!)` : ""}`;
    display.classList.remove("inspection-over");
  } else if (elapsedSeconds < inspectionSeconds + 2) {
    display.textContent = `+2 (${Math.abs(remaining).toFixed(1)}s)`;
    display.classList.add("inspection-over");
  } else {
    display.textContent = "DNF";
    display.classList.add("inspection-over");
  }
};

const animateTimer = () => {
  elapsed = performance.now() - timerStart;
  const now = performance.now();
  if (now - lastDisplayUpdate >= DISPLAY_INTERVAL) {
    updateTimerDisplay();
    lastDisplayUpdate = now;
  }
  timerFrame = requestAnimationFrame(animateTimer);
};

const animateInspection = () => {
  updateInspectionDisplay();
  inspectionFrame = requestAnimationFrame(animateInspection);
};

const stopInspection = () => {
  if (!inspectionActive) {
    return "ok";
  }

  const elapsedSeconds = (performance.now() - inspectionStart) / 1000;
  const inspectionSeconds =
    getCubeConfig(getState().settings.cubeType).inspectionSeconds ?? 15;
  inspectionPenalty = inspectionPenaltyFor(elapsedSeconds, inspectionSeconds);

  inspectionActive = false;
  document.body.classList.remove("inspecting");
  if (inspectionFrame) {
    cancelAnimationFrame(inspectionFrame);
  }

  const display = inspectionDisplay();
  if (display) {
    display.classList.add("hide");
  }

  return inspectionPenalty;
};

export const startTimer = () => {
  timerRunning = true;
  solveContext = readSolveContext();
  timerStart = performance.now() - elapsed;
  lastDisplayUpdate = 0;
  timerFrame = requestAnimationFrame(animateTimer);
  document.body.classList.add("timing");
  keepScreenOn();
  playStartSound();
};

// Saves a solve and shows whether it is a personal best
const recordSolve = (timeMs, penalty, context) => {
  const solve = {
    id: createId(),
    timeMs,
    penalty,
    ...context,
    createdAt: new Date().toISOString(),
  };

  // Its session was deleted mid-solve: file it under the one now selected
  const { sessions, settings } = getState();
  if (!sessions.some((session) => session.id === solve.sessionId)) {
    solve.sessionId = settings.sessionId;
  }

  // Check for PB before adding solve, against the solve's own cube and session
  const existingSolves = getState().solves.filter(
    (s) => (s.cubeType ?? "3x3") === solve.cubeType && s.sessionId === solve.sessionId
  );
  const currentBest = existingSolves
    .map((s) => applyPenalty(s))
    .filter((v) => v !== null)
    .reduce((best, value) => Math.min(best, value), Infinity);
  const solveAdjusted = applyPenalty(solve);

  addSolve(solve);

  // Visual feedback
  const display = timerDisplay();
  if (display) {
    display.classList.add("timer-flash");
    setTimeout(() => display.classList.remove("timer-flash"), 300);

    if (solveAdjusted !== null && solveAdjusted < currentBest) {
      display.classList.add("timer-pb");
      setTimeout(() => display.classList.remove("timer-pb"), 1500);
    }
  }

  if (typeof onSolveCallback === "function") {
    onSolveCallback(solve);
  }
};

export const stopTimer = () => {
  stoppedAt = performance.now();
  elapsed = stoppedAt - timerStart;
  timerRunning = false;
  letScreenSleep();
  document.body.classList.remove("timing");
  if (timerFrame) {
    cancelAnimationFrame(timerFrame);
  }
  updateTimerDisplayWithPenalty(inspectionPenalty);
  playStopSound();

  const context = solveContext;
  solveContext = null;
  recordSolve(Math.round(elapsed), inspectionPenalty, context);

  inspectionPenalty = "ok";
};

// A time from another timer, typed in, for the scramble on screen
export const addTypedSolve = ({ timeMs, penalty }) => {
  elapsed = timeMs;
  updateTimerDisplayWithPenalty(penalty);
  recordSolve(timeMs, penalty, readSolveContext());
};

export const resetTimer = () => {
  timerRunning = false;
  elapsed = 0;
  inspectionPenalty = "ok";
  letScreenSleep();
  document.body.classList.remove("timing", "inspecting");

  if (timerFrame) {
    cancelAnimationFrame(timerFrame);
  }
  if (inspectionFrame) {
    cancelAnimationFrame(inspectionFrame);
  }

  inspectionActive = false;
  updateTimerDisplay();

  const display = inspectionDisplay();
  if (display) {
    display.classList.add("hide");
  }
};

// `at` is the time of the event, as a busy page can hear of it late
export const toggleTimer = (at) => {
  if (timerRunning) {
    stopTimer();
    return;
  }

  const { inspectionEnabled, entryMode } = getState().settings;
  // Times are typed in, so nothing should start the clock
  if (entryMode === "typing") {
    return;
  }
  if (hasJustStopped(at)) {
    return;
  }
  if (!isScrambleReady()) {
    return;
  }
  showWholeScramble();
  if (inspectionEnabled) {
    if (!inspectionActive) {
      elapsed = 0;
      inspectionActive = true;
      inspectionPenalty = "ok";
      inspectionStart = performance.now();
      lastCall = 0;
      document.body.classList.add("inspecting");
      keepScreenOn();
      const display = inspectionDisplay();
      if (display) {
        display.classList.remove("hide");
      }
      inspectionFrame = requestAnimationFrame(animateInspection);
      return;
    }

    inspectionPenalty = stopInspection();
  } else {
    inspectionPenalty = "ok";
  }

  elapsed = 0;
  startTimer();
};

// The other hand often lands a moment after the one that stopped the clock. `at` is when
// it did: a busy page can hear of it much later.
export const hasJustStopped = (at = performance.now()) => at - stoppedAt < RESTART_DELAY;

export const isTimerActive = () => timerRunning || inspectionActive;

export const isTimerRunning = () => timerRunning;

export const setInspectionEnabled = (enabled) => {
  updateSettings({ inspectionEnabled: enabled });
  if (!enabled && inspectionActive) {
    stopInspection();
    letScreenSleep();
  }
};

// Puts a saved solve back on the clock, for example after its penalty changed
export const showSolve = ({ timeMs, penalty }) => {
  if (isTimerActive()) {
    return;
  }
  elapsed = timeMs;
  updateTimerDisplayWithPenalty(penalty);
};

export const refreshTimer = () => {
  updateTimerDisplayWithPenalty(shownPenalty);
};

export const initTimer = ({ onSolve } = {}) => {
  onSolveCallback = onSolve ?? null;
  updateTimerDisplay();

  // Touch devices have no Space key, so tapping the timer toggles it
  timerArea()?.addEventListener("pointerdown", (event) => {
    // Two thumbs landing together are one touch
    if (event.isPrimary) {
      toggleTimer(event.timeStamp);
    }
  });

  // While timing, a touch anywhere stops the clock and does nothing else
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (timerRunning && event.pointerType !== "mouse") {
        event.stopPropagation();
        // The second finger of the touch that started the clock does not stop it
        if (event.isPrimary) {
          stoppedByTouch = true;
          stopTimer();
        }
      } else {
        stoppedByTouch = false;
      }
    },
    true
  );
  document.addEventListener(
    "click",
    (event) => {
      // Only the click that belongs to that touch; one from the keyboard has no detail
      const secondThumb = hasJustStopped(event.timeStamp) && event.pointerType !== "mouse";
      if ((stoppedByTouch || secondThumb) && event.detail) {
        event.preventDefault();
        event.stopPropagation();
      }
      stoppedByTouch = false;
    },
    true
  );
};
