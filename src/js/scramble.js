import { resetCube, applyScrambleToThreeCube } from "./cube.js";
import { getState } from "./storage.js";
import { buildScramble, getCubeConfig } from "./cubes.js";
import {
  applyMoveToState,
  syncPreviewFromState,
  getCubeSize,
} from "./dynamic-cube.js";
import { RANDOM_STATE_CUBES, nextRandomState } from "./random-state/scrambler.js";

export const updateCubeNote = () => {
  const cubeNote = document.getElementById("cube-note");
  if (cubeNote) {
    cubeNote.classList.toggle("hide", getCubeSize() <= 3);
  }
};

const showScramble = (sequence, cubeType) => {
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

  if (!RANDOM_STATE_CUBES.has(cubeType)) {
    showScramble(buildScramble(cubeType), cubeType);
    return;
  }

  // The old scramble must not be saved with a solve while the new one is on its way
  resetCube();
  const sequenceElement = document.getElementById("seq");
  sequenceElement?.classList.add("scramble-loading");
  let sequence;
  try {
    sequence = await nextRandomState(cubeType);
  } catch (error) {
    console.warn("Random-state scrambles unavailable, using random moves.", error);
    sequence = buildScramble(cubeType);
  }
  // Another scramble or cube size was asked for in the meantime
  if (request !== latestRequest) {
    return;
  }
  showScramble(sequence, cubeType);
};
