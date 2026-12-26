import { addSolve, getState, updateSettings } from "./storage.js";
import {
  createId,
  cutTimes,
  formatTime,
  applyPenalty,
  inspectionPenaltyFor,
  isTouchDevice,
  EMPTY_SCRAMBLE,
} from "./utils.js";
import { getCubeConfig } from "./cubes.js";
import { forgetCleared, isScrambleReady, showWholeScramble } from "./scramble.js";
import { isOverlayOpen } from "./panels.js";
import { isTrainingLastLayer } from "./trainer/trainer.js";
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
// For the clock on screen
let shownStart = 0;
let inspectionFrame = null;
let inspectionPenalty = "ok";
// Seconds; nobody is still about to start after that
const INSPECTION_LIMIT = 60;
const INSPECTION_CALLS = [8, 12];
let lastCall = 0;

// Two hands or a bouncing key right after a stop must not start the next solve
const RESTART_DELAY = 500;
// Nobody solves this fast: a worn key or mouse that bounces right after the start
const SHORTEST_SOLVE = 150;
let stoppedAt = -Infinity;
let cancelledAt = -Infinity;
let stoppedByTouch = false;

// How long to hold before letting go starts the clock, so a slip does not
const HOLD_TIME = 300;
let holdTimeout = null;
let heldSince = 0;
let heldBy = null; // "key" or "pointer"; only the same one coming up counts

// A Stackmat is running; its time is the one that counts
let following = false;
// That solve was thrown away here, but the Stackmat does not know
let discarded = false;

let onSolveCallback = null;
let onCancelCallback = null;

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

// The last layer is seen at once, so there is nothing to inspect
const wantsInspection = () => getState().settings.inspectionEnabled && !isTrainingLastLayer();

// What the next press does: with inspection on, the first one only starts that
export const renderHint = () => {
  const hint = document.getElementById("timer-hint");
  if (!hint) {
    return;
  }
  document.body.classList.remove("ran-out");
  if (wantsInspection() && !inspectionActive) {
    hint.textContent = isTouchDevice() ? "Tap the timer to inspect" : "Press Space or the timer to inspect";
  } else if (getState().settings.entryMode === "stackmat") {
    hint.textContent = "Start with the Stackmat";
  } else {
    hint.textContent = isTouchDevice()
      ? "Hold the timer, let go to start"
      : "Hold Space or the timer, let go to start";
  }
};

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

// When a key was pressed, by performance.now(). A busy page hears of a key a little late, but
// in Safari key times can drift far from that clock.
const onScreenClock = (at) => {
  const now = performance.now();
  return at <= now && now - at < 1000 ? at : now;
};

const updateInspectionDisplay = () => {
  const display = inspectionDisplay();
  if (!display) {
    return;
  }

  const elapsedSeconds = (performance.now() - shownStart) / 1000;
  const inspectionSeconds =
    getCubeConfig(getState().settings.cubeType).inspectionSeconds ?? 15;
  const remaining = inspectionSeconds - elapsedSeconds;

  // The calls a judge makes in competition
  const call = INSPECTION_CALLS.findLast((seconds) => elapsedSeconds >= seconds) ?? 0;
  if (call > lastCall && remaining >= 0) {
    lastCall = call;
    playInspectionCall(call);
  }

  if (remaining >= 0) {
    display.textContent = `Inspection ${remaining.toFixed(1)}s${call ? ` (${call} seconds!)` : ""}`;
    display.classList.remove("inspection-over");
  } else if (elapsedSeconds < inspectionSeconds + 2) {
    display.textContent = `+2 (${Math.abs(remaining).toFixed(1)}s)`;
    display.classList.add("inspection-over");
  } else if (holdTimeout !== null || elapsedSeconds < INSPECTION_LIMIT) {
    display.textContent = "DNF";
    display.classList.add("inspection-over");
  } else {
    // Walked away, or a stray tap: without this the screen would stay on for good
    cancelInspection();
    const text = "Inspection ran out, start again";
    document.getElementById("timer-hint").textContent = text;
    document.body.classList.add("ran-out");
    readOut(text);
  }
};

// Some solve calmer without seeing the time
const showHiddenTime = () => {
  const { hideTime } = getState().settings;
  if (hideTime) {
    timerDisplay().textContent = "Solving";
  }
  return hideTime;
};

const animateTimer = () => {
  if (showHiddenTime()) {
    return;
  }
  const now = performance.now();
  elapsed = now - shownStart;
  if (now - lastDisplayUpdate >= DISPLAY_INTERVAL) {
    updateTimerDisplay();
    lastDisplayUpdate = now;
  }
  timerFrame = requestAnimationFrame(animateTimer);
};

const animateInspection = () => {
  updateInspectionDisplay();
  if (inspectionActive) {
    inspectionFrame = requestAnimationFrame(animateInspection);
  }
};

const stopInspection = (at) => {
  if (!inspectionActive) {
    return "ok";
  }

  const elapsedSeconds = (at - inspectionStart) / 1000;
  const inspectionSeconds =
    getCubeConfig(getState().settings.cubeType).inspectionSeconds ?? 15;
  inspectionPenalty = inspectionPenaltyFor(elapsedSeconds, inspectionSeconds);

  inspectionActive = false;
  renderHint();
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

const startTimer = (at) => {
  timerRunning = true;
  solveContext = readSolveContext();
  timerStart = at;
  shownStart = onScreenClock(at);
  lastDisplayUpdate = 0;
  timerFrame = requestAnimationFrame(animateTimer);
  document.body.classList.add("timing");
  keepScreenOn();
  playStartSound();
};

const readOut = (text) => {
  document.getElementById("saved-time").textContent = text;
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
  const [newest, ...older] = cutTimes([solve, ...existingSolves], settings.precision).map((s) =>
    applyPenalty(s)
  );
  const currentBest = older
    .filter((v) => v !== null)
    .reduce((best, value) => Math.min(best, value), Infinity);

  addSolve(solve);
  readOut(timerDisplay().textContent);

  // Visual feedback
  const display = timerDisplay();
  if (display) {
    display.classList.add("timer-flash");
    setTimeout(() => display.classList.remove("timer-flash"), 300);

    if (newest !== null && newest < currentBest) {
      display.classList.add("timer-pb");
      setTimeout(() => display.classList.remove("timer-pb"), 1500);
    }
  }

  if (typeof onSolveCallback === "function") {
    onSolveCallback(solve);
  }
};

// `at` is the time of the key or touch, as a busy page can hear of it late
export const stopTimer = (at) => {
  if (at - timerStart < SHORTEST_SOLVE) {
    return;
  }
  stoppedAt = at;
  elapsed = at - timerStart;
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
  recordSolve(Math.floor(elapsed), inspectionPenalty, context);

  inspectionPenalty = "ok";
};

// A Stackmat says how long it has been running
export const followStackmat = (timeMs) => {
  if (discarded) {
    return;
  }
  if (!following) {
    following = true;
    const inspected = performance.now() - timeMs - shownStart;
    inspectionPenalty = stopInspection(inspectionStart + inspected);
    document.body.classList.add("timing");
    keepScreenOn();
  }
  // The next scramble may still be on its way when the solve starts
  if (!solveContext && isScrambleReady()) {
    solveContext = readSolveContext();
  }
  elapsed = timeMs;
  if (!showHiddenTime()) {
    updateTimerDisplay();
  }
};

export const stopStackmat = (timeMs) => {
  if (discarded) {
    discarded = false;
    return;
  }
  const context = solveContext;
  const penalty = inspectionPenalty;
  resetTimer();
  discarded = false;
  elapsed = timeMs;
  updateTimerDisplayWithPenalty(penalty);
  // Never saved without its scramble
  if (context) {
    playStopSound();
    recordSolve(timeMs, penalty, context);
  }
};

// Often pressed during inspection, which goes on
export const resetStackmat = () => {
  if (!inspectionActive) {
    resetTimer();
  }
  discarded = false;
};

// A time from another timer, typed in, for the scramble on screen
export const addTypedSolve = ({ timeMs, penalty }) => {
  elapsed = timeMs;
  updateTimerDisplayWithPenalty(penalty);
  recordSolve(timeMs, penalty, readSolveContext());
};

export const resetTimer = () => {
  cancelHold();
  timerRunning = false;
  discarded ||= following;
  following = false;
  solveContext = null;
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
  renderHint();
  updateTimerDisplay();
  readOut("");

  const display = inspectionDisplay();
  if (display) {
    display.classList.add("hide");
  }
};

// Answers whether there was one
export const cancelInspection = () => {
  if (!inspectionActive) {
    return false;
  }
  resetTimer();
  onCancelCallback?.();
  return true;
};

const cancelHold = () => {
  clearTimeout(holdTimeout);
  holdTimeout = null;
  document.body.classList.remove("holding", "ready");
};

const startHold = (at, by) => {
  forgetCleared();
  heldSince = at;
  heldBy = by;
  document.body.classList.add("holding");
  holdTimeout = setTimeout(() => {
    elapsed = 0;
    updateTimerDisplay();
    document.body.classList.add("ready");
  }, HOLD_TIME);
};

const startInspection = (at) => {
  forgetCleared();
  elapsed = 0;
  inspectionActive = true;
  renderHint();
  inspectionPenalty = "ok";
  inspectionStart = at;
  shownStart = onScreenClock(at);
  lastCall = 0;
  document.body.classList.add("inspecting");
  keepScreenOn();
  inspectionDisplay()?.classList.remove("hide");
  inspectionFrame = requestAnimationFrame(animateInspection);
};

// Space or a touch going down: stops the clock, starts inspection, or gets ready to start.
export const pressTimer = (at, by) => {
  if (timerRunning) {
    stopTimer(at);
    return;
  }

  const { entryMode } = getState().settings;
  // Times are typed in, so nothing should start the clock
  if (entryMode === "typing" || following || holdTimeout || hasJustStopped(at) || !isScrambleReady()) {
    return;
  }
  showWholeScramble();
  if (wantsInspection() && !inspectionActive) {
    startInspection(at);
  } else if (entryMode === "timer") {
    startHold(at, by);
  }
};

// Letting go starts the clock, unless it was too soon
export const releaseTimer = (at, by) => {
  if (by !== heldBy) {
    return;
  }
  const start = holdTimeout !== null && at - heldSince >= HOLD_TIME;
  cancelHold();
  // A panel may have opened, or a new scramble been asked for, in the meantime
  if (start && isScrambleReady() && !isOverlayOpen()) {
    inspectionPenalty = stopInspection(at);
    elapsed = 0;
    startTimer(at);
  }
};

// The other hand often lands a moment after the one that stopped the clock. `at` is when
// it did: a busy page can hear of it much later.
export const hasJustStopped = (at = performance.now()) => at - stoppedAt < RESTART_DELAY;

// The buttons of the last solve take the place of Cancel, under the same finger
export const hasJustCancelled = () => performance.now() - cancelledAt < RESTART_DELAY;

export const isTimerActive = () => timerRunning || following || inspectionActive || holdTimeout !== null;

export const isTimerRunning = () => timerRunning;

export const setInspectionEnabled = (enabled) => {
  updateSettings({ inspectionEnabled: enabled });
  renderHint();
  if (!enabled && inspectionActive) {
    stopInspection(performance.now());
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
  readOut(timerDisplay().textContent);
};

export const refreshTimer = () => {
  updateTimerDisplayWithPenalty(shownPenalty);
};

export const initTimer = ({ onSolve, onCancel } = {}) => {
  onSolveCallback = onSolve ?? null;
  onCancelCallback = onCancel ?? null;
  renderHint();
  updateTimerDisplay();

  // Touch devices have no Space key, so the timer itself is the button
  timerArea()?.addEventListener("pointerdown", (event) => {
    // Two thumbs landing together are one touch
    if (event.isPrimary) {
      pressTimer(event.timeStamp, "pointer");
    }
  });
  document.addEventListener("pointerup", (event) => {
    if (event.isPrimary) {
      releaseTimer(event.timeStamp, "pointer");
    }
  });
  document.addEventListener("pointercancel", cancelHold);
  // The key or finger may come up where this page cannot see it
  window.addEventListener("blur", cancelHold);
  // A long press must not open a menu
  timerArea()?.addEventListener("contextmenu", (event) => {
    if (getState().settings.entryMode !== "typing") {
      event.preventDefault();
    }
  });

  document.getElementById("inspection-cancel")?.addEventListener("click", ({ target }) => {
    if (cancelInspection()) {
      cancelledAt = performance.now();
    }
    target.blur();
  });

  // While timing, a touch anywhere stops the clock and does nothing else
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (timerRunning && event.pointerType !== "mouse") {
        event.stopPropagation();
        // Or a menu under the finger opens
        event.preventDefault();
        // The second finger of the touch that started the clock does not stop it
        if (event.isPrimary) {
          stoppedByTouch = true;
          stopTimer(event.timeStamp);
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
