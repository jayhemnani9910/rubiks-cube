import { getState, updateTutorial } from "./storage.js";
import { hideDialog, showDialog } from "./panels.js";
import { isTouchDevice } from "./utils.js";

const overlay = () => document.getElementById("onboarding");

const HOW_TO_TIME = isTouchDevice()
  ? "Tap the timer to look at the cube for up to 15 seconds. Then hold the timer until it turns green and let go to start. A touch anywhere stops it."
  : "Press Space to look at the cube for up to 15 seconds. Then hold Space until the time turns green and let go to start. Any key stops it. Press G for a new scramble.";

const closeOnEscape = (event) => {
  if (event.key === "Escape") {
    close();
  }
};

const close = () => {
  document.removeEventListener("keydown", closeOnEscape);
  hideDialog(overlay());
  updateTutorial({ onboardingSeen: true });
};

export const initOnboarding = () => {
  if (getState().tutorial.onboardingSeen || !overlay()) {
    return;
  }
  document.getElementById("onboarding-text").textContent =
    `${HOW_TO_TIME} ${isTouchDevice() ? "Tap" : "Click"} a move of the scramble to see the cube up to there.`;
  const button = document.getElementById("onboarding-close");
  button.addEventListener("click", close);
  document.addEventListener("keydown", closeOnEscape);
  showDialog(overlay());
  button.focus();
};
