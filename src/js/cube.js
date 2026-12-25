import { EMPTY_SCRAMBLE } from "./utils.js";
import { getCubeSize } from "./cubes.js";
import { getState } from "./storage.js";

// Most of the download, so the timer does not wait for it
const loading = import("./three-cube/ThreeCube.js");
// Dealt with in initCube
loading.catch(() => {});

let three = null;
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
      three.dragCubeView((moved.clientY - clientY) * scale, (moved.clientX - clientX) * scale);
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
    const module = await loading;
    const size = getCubeSize(getState().settings.cubeType);
    await module.initThreeCube(container, size);
    three = module;
    // Another cube was picked in the meantime
    if (pendingRebuildSize && pendingRebuildSize !== size) {
      three.rebuildCube(pendingRebuildSize);
    }
    pendingRebuildSize = null;
    initDrag(container);
  } catch (error) {
    console.error("Failed to initialize Three.js cube:", error);
    container.style.display = "none";
  }
};

export const rotateFace = (key) => {
  if (three) {
    three.rotateFace(key.toLowerCase(), false);
  }
};

export const rotateFacePrime = (key) => {
  if (three) {
    three.rotateFace(key.toLowerCase(), true);
  }
};

export const rotateCube = (directionIndex) => {
  if (three) {
    const { axis, angle } = VIEW_ROTATIONS[directionIndex];
    three.rotateCubeView(axis, angle);
  }
};

export const resetCube = () => {
  const sequence = document.getElementById("seq");
  if (sequence) {
    sequence.textContent = EMPTY_SCRAMBLE;
    delete sequence.dataset.caseId;
  }

  if (three) {
    three.resetCube();
  }
};

export const applyScrambleToThreeCube = (sequence) => {
  if (three) {
    three.applyScramble(sequence);
  }
};

// Leaves the scramble text and the view alone
export const showOnThreeCube = (sequence) => {
  if (three) {
    three.showMoves(sequence);
  }
};

export const rebuildThreeCube = () => {
  const size = getCubeSize(getState().settings.cubeType);
  if (three) {
    three.rebuildCube(size);
  } else {
    pendingRebuildSize = size;
  }
};
