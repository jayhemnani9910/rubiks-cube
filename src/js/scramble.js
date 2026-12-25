import { resetCube, applyScrambleToThreeCube } from "./cube.js";
import { EMPTY_SCRAMBLE } from "./utils.js";
import { getState } from "./storage.js";
import { buildScramble, getCubeConfig, parseScramble } from "./cubes.js";
import {
  applyMoveToState,
  syncPreviewFromState,
  getCubeSize,
} from "./dynamic-cube.js";
import { isTraining, nextTraining } from "./trainer/trainer.js";
import { RANDOM_STATE_CUBES, nextRandomState } from "./random-state/scrambler.js";

export const updateCubeNote = () => {
  const cubeNote = document.getElementById("cube-note");
  if (cubeNote) {
    cubeNote.classList.toggle("hide", getCubeSize() <= 3);
  }
};

const showScramble = (sequence, cubeType, caseId = "") => {
  const config = getCubeConfig(cubeType);

  resetCube();

  // Apply moves to logical state
  sequence.forEach((token) => {
    applyMoveToState(token);
  });

  // Apply scramble to Three.js cube
  applyScrambleToThreeCube(sequence);

  syncPreviewFromState();

  updateCubeNote();

  const sequenceElement = document.getElementById("seq");
  if (sequenceElement) {
    sequenceElement.classList.remove("scramble-loading");
    sequenceElement.textContent = sequence.join(" ");
    sequenceElement.dataset.cube = config.label;
    sequenceElement.dataset.caseId = caseId;
  }

  const cubeLabel = document.getElementById("cube-label");
  if (cubeLabel) {
    cubeLabel.textContent = config.label;
  }
};

let latestRequest = 0;

export const generateScramble = async () => {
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
    console.warn("Random-state scrambles unavailable, using random moves.", error);
    sequence = buildScramble(cubeType);
  }
  // Another scramble or cube size was asked for in the meantime
  if (request !== latestRequest) {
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
  await action();
  // A newer scramble is already on the cube
  if (before && request === latestRequest) {
    showScramble(before.split(/\s+/), cubeType, caseId);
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
  showScramble(sequence, cubeType);
};
