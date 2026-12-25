import { getState, updateSettings } from "./storage.js";
import { cancelInspection, refreshTimer, renderHint, setInspectionEnabled } from "./timer.js";
import { renderSolves } from "./history.js";
import { renderStats } from "./stats.js";
import { renderCharts } from "./charts.js";
import { resetCube, rebuildThreeCube } from "./cube.js";
import { generateScramble } from "./scramble.js";
import { CUBE_TYPES } from "./cubes.js";

const themeSelect = () => document.getElementById("theme-select");
const inspectionToggle = () => document.getElementById("inspection-toggle");
const soundToggle = () => document.getElementById("sound-toggle");
const precisionSelect = () => document.getElementById("precision-select");
const cubeSelect = () => document.getElementById("cube-select");

const applyTheme = (theme) => {
  document.documentElement.dataset.theme = theme;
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

  const hideTime = document.getElementById("hide-time-toggle");
  if (hideTime) {
    hideTime.checked = settings.hideTime;
    hideTime.addEventListener("change", (event) => {
      updateSettings({ hideTime: event.target.checked });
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
      // It was for the other cube
      cancelInspection();
      updateSettings({ cubeType: value });
      renderHint();
      rebuildThreeCube(); // Rebuild 3D cube for new size
      resetCube();
      generateScramble();
      renderSolves();
      renderStats();
      renderCharts();
    });
  }

  applyTheme(settings.theme);
};
