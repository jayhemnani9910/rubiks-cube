import { getState, updateSettings } from "./storage.js";
import { refreshTimer, setInspectionEnabled } from "./timer.js";
import { renderSolves } from "./history.js";
import { renderStats } from "./stats.js";
import { renderCharts } from "./charts.js";
import { refreshLeaderboard } from "./leaderboard.js";
import { resetCube, rebuildThreeCube } from "./cube.js";
import { generateScramble, updateCubeNote } from "./scramble.js";
import { CUBE_TYPES, getCubeConfig } from "./cubes.js";
import { rebuildPreview } from "./preview.js";

const themeSelect = () => document.getElementById("theme-select");
const inspectionToggle = () => document.getElementById("inspection-toggle");
const soundToggle = () => document.getElementById("sound-toggle");
const precisionSelect = () => document.getElementById("precision-select");
const cubeSelect = () => document.getElementById("cube-select");
const cubeLabel = () => document.getElementById("cube-label");
const cubeScramble = () => document.getElementById("cube-scramble");
const cubeInspection = () => document.getElementById("cube-inspection");

const applyTheme = (theme) => {
  document.documentElement.dataset.theme = theme;
};

const updateCubeLabel = (cubeType) => {
  const label = cubeLabel();
  if (!label) {
    return;
  }

  label.textContent = cubeType;
};

const updateCubeMeta = (cubeType) => {
  const config = getCubeConfig(cubeType);
  const scramble = cubeScramble();
  const inspection = cubeInspection();

  if (scramble) {
    scramble.textContent = `Scramble: ${config.scrambleLength} moves`;
  }
  if (inspection) {
    inspection.textContent = `Inspection: ${config.inspectionSeconds ?? 15}s`;
  }
};

export const initSettings = () => {
  const { settings } = getState();

  const inspection = inspectionToggle();
  if (inspection) {
    inspection.checked = settings.inspectionEnabled;
    inspection.addEventListener("change", (event) => {
      setInspectionEnabled(event.target.checked);
    });
  }

  const sound = soundToggle();
  if (sound) {
    sound.checked = settings.soundEnabled;
    sound.addEventListener("change", (event) => {
      updateSettings({ soundEnabled: event.target.checked });
    });
  }

  const precision = precisionSelect();
  if (precision) {
    precision.value = String(settings.precision);
    precision.addEventListener("change", (event) => {
      const value = Number(event.target.value);
      updateSettings({ precision: value });
      refreshTimer();
      renderSolves();
      renderStats();
      renderCharts();
    });
  }

  const theme = themeSelect();
  if (theme) {
    theme.value = settings.theme;
    theme.addEventListener("change", (event) => {
      const value = event.target.value;
      updateSettings({ theme: value });
      applyTheme(value);
      renderCharts();
    });
  }

  const cube = cubeSelect();
  if (cube) {
    cube.innerHTML = CUBE_TYPES.map(
      (type) => `<option value="${type.id}">${type.label}</option>`
    ).join("");
    cube.value = settings.cubeType ?? "3x3";
    // Picked with the mouse or a tap: give the keyboard back to the timer, or
    // Space just reopens the list. Arrow keys on the list keep their focus.
    let pickedByPointer = false;
    cube.addEventListener("pointerdown", () => {
      pickedByPointer = true;
    });
    cube.addEventListener("keydown", () => {
      pickedByPointer = false;
    });
    cube.addEventListener("change", (event) => {
      const value = event.target.value;
      if (pickedByPointer) {
        event.target.blur();
      }
      updateSettings({ cubeType: value });
      rebuildPreview(); // Rebuild preview for new cube size
      rebuildThreeCube(); // Rebuild 3D cube for new size
      resetCube();
      generateScramble();
      renderSolves();
      renderStats();
      renderCharts();
      refreshLeaderboard();
      updateCubeLabel(value);
      updateCubeMeta(value);
    });
  }

  applyTheme(settings.theme);
  updateCubeNote();
  updateCubeLabel(settings.cubeType ?? "3x3");
  updateCubeMeta(settings.cubeType ?? "3x3");
};
