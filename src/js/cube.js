import { EMPTY_SCRAMBLE } from "./utils.js";
import { syncPreview } from "./preview.js";
import { getCubeSize, resetCubeState, applyMoveToState } from "./dynamic-cube.js";
import { initThreeCube, rotateFace as threeRotateFace, resetCube as threeResetCube, rotateCubeView, dragCubeView, applyScramble as threeApplyScramble, showMoves, rebuildCube } from "./three-cube/ThreeCube.js";

let threeCube = null;
let pendingRebuildSize = null;

const VIEW_ROTATIONS = [
  { axis: 'y', angle: -Math.PI / 6 },  // left
  { axis: 'x', angle: -Math.PI / 6 },  // up
  { axis: 'y', angle: Math.PI / 6 },   // right
  { axis: 'x', angle: Math.PI / 6 },   // down
];

// A full swipe across the cube turns it about half way round
const DRAG_RADIANS = Math.PI;

const initDrag = (container) => {
  container.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || container.dataset.dragging) {
      return;
    }
    let { clientX, clientY } = event;
    const { pointerId } = event;
    const scale = DRAG_RADIANS / container.clientWidth;
    container.dataset.dragging = "true";
    container.setPointerCapture(pointerId);

    const move = (moved) => {
      if (moved.pointerId !== pointerId) {
        return;
      }
      dragCubeView((moved.clientY - clientY) * scale, (moved.clientX - clientX) * scale);
      ({ clientX, clientY } = moved);
    };
    const end = (ended) => {
      if (ended.pointerId !== pointerId) {
        return;
      }
      delete container.dataset.dragging;
      container.removeEventListener("pointermove", move);
      container.removeEventListener("pointerup", end);
      container.removeEventListener("pointercancel", end);
    };
    container.addEventListener("pointermove", move);
    container.addEventListener("pointerup", end);
    container.addEventListener("pointercancel", end);
  });
};

export const initCube = async () => {
  const container = document.getElementById("three-cube-container");
  if (!container) {
    console.warn("Three.js cube container not found");
    return;
  }

  try {
    const size = getCubeSize();
    const initSize = pendingRebuildSize ?? size;
    pendingRebuildSize = null;
    threeCube = await initThreeCube(container, initSize);
    initDrag(container);
  } catch (error) {
    console.error("Failed to initialize Three.js cube:", error);
    container.style.display = "none";
  }
};

export const rotateFace = (key) => {
  if (threeCube) {
    threeRotateFace(key.toLowerCase(), false);
  }
  applyMoveToState(key.toUpperCase());
  syncPreview();
};

export const rotateFacePrime = (key) => {
  if (threeCube) {
    threeRotateFace(key.toLowerCase(), true);
  }
  applyMoveToState(`${key.toUpperCase()}'`);
  syncPreview();
};

export const rotateCube = (directionIndex) => {
  if (threeCube) {
    const { axis, angle } = VIEW_ROTATIONS[directionIndex];
    rotateCubeView(axis, angle);
  }
};

export const resetCube = () => {
  const sequence = document.getElementById("seq");
  if (sequence) {
    sequence.textContent = EMPTY_SCRAMBLE;
    delete sequence.dataset.caseId;
  }

  if (threeCube) {
    threeResetCube();
  }

  resetCubeState();
  syncPreview();
};

export const applyScrambleToThreeCube = (sequence) => {
  if (threeCube) {
    threeApplyScramble(sequence);
  }
};

// Leaves the scramble text and the view alone
export const showOnThreeCube = (sequence) => {
  if (threeCube) {
    showMoves(sequence);
  }
};

export const rebuildThreeCube = () => {
  const size = getCubeSize();
  if (threeCube) {
    rebuildCube(size);
  } else {
    pendingRebuildSize = size;
  }
};
