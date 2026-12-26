import { canUndo, hideToast, showToast, UNDO } from "./toast.js";
import { resetCube, applyScrambleToThreeCube, showOnThreeCube } from "./cube.js";
import { EMPTY_SCRAMBLE } from "./utils.js";
import { getState } from "./storage.js";
import { buildScramble, getCubeConfig, parseScramble } from "./cubes.js";
import { isTraining, nextTraining } from "./trainer/trainer.js";
import { RANDOM_STATE_CUBES, nextRandomState } from "./random-state/scrambler.js";

const moveElements = () => [...document.querySelectorAll("#seq .scramble-move")];

// How many moves of the scramble the cube shows; null when it is not being stepped through
let step = null;
// Turned by hand since, so the cube no longer shows the scramble
let turned = false;

// Shows the cube after the first `count` moves, to find where a scramble went wrong
const goToStep = (count) => {
  const elements = moveElements();
  if (!elements.length) {
    return;
  }
  showOnThreeCube(elements.slice(0, count).map((element) => element.textContent));
  elements.forEach((element, i) => element.classList.toggle("scramble-ahead", i >= count));
  step = count === elements.length ? null : count;
  turned = false;
};

export const stepScramble = (by) => {
  const { length } = moveElements();
  goToStep(Math.min(Math.max((step ?? length) + by, 0), length));
};

// A solve starts from the whole scramble
export const showWholeScramble = () => {
  if (step !== null || turned) {
    goToStep(moveElements().length);
  }
};

// For a cube that was not there yet when the scramble came
export const showScrambleOnCube = () => goToStep(step ?? moveElements().length);

export const turnByHand = (face, turn) => {
  turned = true;
  turn(face);
};

export const initScrambleSteps = () => {
  document.getElementById("seq")?.addEventListener("click", ({ target }) => {
    const index = moveElements().indexOf(target);
    // Not in the middle of a solve
    if (index >= 0 && !document.body.matches(".timing, .inspecting")) {
      goToStep(index + 1);
    }
  });
};

// The scramble on screen and the one before it
let shown = null;
let previous = null;

const showScramble = (sequence, cubeType, caseId = "") => {
  forgetCleared();
  const config = getCubeConfig(cubeType);
  if (sequence.join(" ") !== shown?.sequence.join(" ")) {
    previous = shown;
  }
  shown = { sequence, cubeType, caseId, crossColor: getState().settings.crossColor };

  resetCube();

  applyScrambleToThreeCube(sequence);

  const sequenceElement = document.getElementById("seq");
  if (sequenceElement) {
    sequenceElement.classList.remove("scramble-loading", "scramble-failed");
    sequenceElement.replaceChildren(
      ...sequence.flatMap((token, i) => {
        const element = document.createElement("span");
        element.className = "scramble-move";
        element.textContent = token;
        return i ? [" ", element] : [element];
      })
    );
    step = null;
    turned = false;
    sequenceElement.dataset.cube = config.label;
    sequenceElement.dataset.caseId = caseId;
  }
};

let latestRequest = 0;

// While there is no scramble yet, a solve would be saved without one
export const isScrambleReady = () =>
  !document.querySelector("#seq:is(.scramble-loading, .scramble-failed)");

const CLEARED = "Scramble cleared";

// Once a solve begins, or a new scramble is on its way
export const forgetCleared = () => hideToast(CLEARED);

// A solved cube without a scramble; also drops one that is still on its way
export const clearScramble = () => {
  latestRequest += 1;
  document.getElementById("seq")?.classList.remove("scramble-loading", "scramble-failed");
  const wasShown = moveElements().length > 0;
  resetCube();
  // Not over the Undo of a delete, which nothing else brings back
  if (wasShown && !canUndo()) {
    showToast(CLEARED, [UNDO, showPreviousScramble]);
  }
};

// Puts an earlier scramble back, for example after a false start
export const showAgain = (scramble) => {
  if (scramble?.cubeType !== getState().settings.cubeType) {
    return;
  }
  // Drops a new one that is still on its way
  latestRequest += 1;
  showScramble(scramble.sequence, scramble.cubeType, scramble.caseId);
};

// Without one on screen, the last one that was
export const showPreviousScramble = () => {
  const scramble = moveElements().length ? previous : shown;
  // Made for a cross of another colour
  if (!isTraining() || scramble?.crossColor === getState().settings.crossColor) {
    showAgain(scramble);
  }
};

export const generateScramble = async () => {
  forgetCleared();
  const { cubeType } = getState().settings;
  latestRequest += 1;
  const request = latestRequest;

  if (!isTraining() && !RANDOM_STATE_CUBES.has(cubeType)) {
    showScramble(buildScramble(cubeType), cubeType);
    return;
  }

  // The old scramble must not be saved with a solve while the new one is on its way
  resetCube();
  const sequenceElement = document.getElementById("seq");
  sequenceElement?.classList.remove("scramble-failed");
  sequenceElement?.classList.add("scramble-loading");
  let sequence;
  let caseId;
  try {
    if (isTraining()) {
      ({ sequence, caseId } = await nextTraining());
    } else {
      sequence = await nextRandomState(cubeType);
    }
  } catch (error) {
    console.warn("The scramble solver is not available.", error);
    // Random moves would not end in a last-layer case
    sequence = isTraining() ? null : buildScramble(cubeType);
  }
  // Another scramble or cube size was asked for in the meantime
  if (request !== latestRequest) {
    return;
  }
  if (!sequence) {
    sequenceElement?.classList.replace("scramble-loading", "scramble-failed");
    return;
  }
  showScramble(sequence, cubeType, caseId);
};

// Runs something that turns the cube, then puts the scramble on screen back
export const keepingScramble = async (action) => {
  const { cubeType } = getState().settings;
  const before = document.getElementById("seq")?.textContent.trim();
  const caseId = document.getElementById("seq")?.dataset.caseId;
  const request = latestRequest;
  resetCube();
  if (before) {
    // No solve may start until it is back
    document.getElementById("seq").classList.add("scramble-loading");
  }
  try {
    await action();
  } finally {
    // Unless a newer scramble is already on the cube
    if (before && request === latestRequest) {
      showScramble(before.split(/\s+/), cubeType, caseId);
    }
  }
};

// Lets you type or paste a scramble, for example from a competition
export const editScramble = () => {
  const { cubeType } = getState().settings;
  const current = document.getElementById("seq")?.textContent ?? "";
  const text = window.prompt(
    `Type or paste a ${getCubeConfig(cubeType).label} scramble`,
    current === EMPTY_SCRAMBLE ? "" : current
  );
  if (!text?.trim()) {
    return;
  }
  const sequence = parseScramble(text, cubeType);
  if (!sequence) {
    window.alert(`That is not a ${getCubeConfig(cubeType).label} scramble. Use moves like R, U' and F2.`);
    return;
  }
  // Drops a random one that is still on its way
  latestRequest += 1;
  const isSame = sequence.join(" ") === current.trim();
  showScramble(sequence, cubeType, isSame ? document.getElementById("seq").dataset.caseId : undefined);
};
