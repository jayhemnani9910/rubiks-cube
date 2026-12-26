import {
  rotateFace,
  rotateFacePrime,
  rotateCube,
} from "./cube.js";
import { clearScramble, generateScramble, showPreviousScramble, stepScramble, turnByHand } from "./scramble.js";
import { cancelInspection, pressTimer, resetTimer, isTimerActive } from "./timer.js";
import { deleteLastSolve, toggleLastPenalty } from "./last-solve.js";
import { openShortcuts, openStats } from "./panels.js";

const CUBE_ROTATION_KEYS = {
  ArrowLeft: 0,
  ArrowUp: 1,
  ArrowRight: 2,
  ArrowDown: 3,
};

export const handleInput = (eventKey, at) => {
  if (eventKey === " " || eventKey === "Spacebar") {
    pressTimer(at, "key");
    return;
  }

  if (eventKey === "Escape" || eventKey === "Esc") {
    if (!cancelInspection()) {
      resetTimer();
    }
    return;
  }

  if (isTimerActive()) {
    return;
  }

  if (eventKey in CUBE_ROTATION_KEYS) {
    rotateCube(CUBE_ROTATION_KEYS[eventKey]);
    return;
  }

  // Caps Lock only matters for the turns, where a capital is the other way round
  switch (/^[GPSXZ]$/.test(eventKey) ? eventKey.toLowerCase() : eventKey) {
    case "r":
    case "l":
    case "u":
    case "d":
    case "f":
    case "b":
      turnByHand(eventKey, rotateFace);
      break;
    case "R":
    case "L":
    case "U":
    case "D":
    case "F":
    case "B":
      turnByHand(eventKey, rotateFacePrime);
      break;
    case "g":
      generateScramble();
      break;
    case "p":
      showPreviousScramble();
      break;
    case "z":
      clearScramble();
      break;
    case ",":
      stepScramble(-1);
      break;
    case ".":
      stepScramble(1);
      break;
    case "2":
      toggleLastPenalty("plus2");
      break;
    case "x":
      toggleLastPenalty("dnf");
      break;
    case "Delete":
    case "Backspace":
      deleteLastSolve();
      break;
    case "s":
      openStats();
      break;
    case "?":
      openShortcuts();
      break;
    default:
      break;
  }
};
