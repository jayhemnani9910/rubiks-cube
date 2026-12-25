import {
  rotateFace,
  rotateFacePrime,
  rotateCube,
} from "./cube.js";
import { clearScramble, generateScramble, showPreviousScramble, stepScramble, turnByHand } from "./scramble.js";
import { pressTimer, resetTimer, isTimerActive } from "./timer.js";
import { deleteLastSolve, toggleLastPenalty } from "./last-solve.js";
import { isAnyPanelOpen, openShortcuts } from "./panels.js";

const CUBE_ROTATION_KEYS = {
  ArrowLeft: 0,
  ArrowUp: 1,
  ArrowRight: 2,
  ArrowDown: 3,
};

// The Latin letter on the key for keyboards that type others, like Russian or Greek ones,
// and for keys an input method (Chinese, Japanese, Korean) keeps to itself
export const keyOf = ({ key, code = "", shiftKey }) => {
  if (code === "Space") {
    return " ";
  }
  if (key !== "Process" && !/^[^\0-\x7f]$/.test(key)) {
    return key;
  }
  const letter = /^Key([A-Z])$/.exec(code)?.[1];
  if (letter) {
    return shiftKey ? letter : letter.toLowerCase();
  }
  return { Comma: ",", Period: "." }[code] ?? key;
};

export const handleInput = (eventKey, at) => {
  if (eventKey === " " || eventKey === "Spacebar") {
    pressTimer(at, "key");
    return;
  }

  if (eventKey === "Escape" || eventKey === "Esc") {
    if (!isAnyPanelOpen()) {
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
  switch (/^[GPXZ]$/.test(eventKey) ? eventKey.toLowerCase() : eventKey) {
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
    case "?":
      openShortcuts();
      break;
    default:
      break;
  }
};
