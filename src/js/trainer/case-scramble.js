// Turns a training case into a scramble that ends in it. The solver finds the moves,
// so they do not give the case away.
import {
  MOVES,
  invertMoves,
  isOddPermutation,
  moveName,
  multiply,
  randomInt,
  randomPermutation,
  solvedCube,
} from "../random-state/cubie.js";
import { crossLength, recolorScramble } from "../cross.js";
import { randomCube3x3, solve3x3 } from "../random-state/scramble3x3.js";
import { CASES } from "./cases.js";

const U = MOVES.findIndex((_, move) => moveName(move) === "U");
const digits = (text) => [...text].map(Number);

const withTopLayer = ({ cp, co, ep, eo }) => {
  const cube = solvedCube();
  Object.entries({ cp, co, ep, eo }).forEach(([part, top]) => {
    if (top) {
      cube[part].splice(0, 4, ...top);
    }
  });
  return cube;
};

// 0 to 3 turns of the top layer
const topTurns = (count) =>
  Array.from({ length: count }).reduce((cube) => multiply(cube, MOVES[U]), solvedCube());

export const caseCube = (type, id) => {
  const { corners, edges } = CASES[type].find((item) => item.id === id);
  let top;
  if (type === "PLL") {
    top = { cp: digits(corners), ep: digits(edges) };
  } else {
    const cp = randomPermutation(4);
    const ep = randomPermutation(4);
    // Both must be odd or both even, or no turns can reach it
    if (isOddPermutation(cp) !== isOddPermutation(ep)) {
      [ep[0], ep[1]] = [ep[1], ep[0]];
    }
    top = { cp, ep, co: digits(corners), eo: digits(edges) };
  }
  // The case shows up from a random side, and the finished layer needs a random last turn
  return multiply(
    multiply(topTurns(randomInt(4)), withTopLayer(top)),
    topTurns(randomInt(4))
  );
};

const scrambleTo = (cube) => invertMoves(solve3x3(cube)).map(moveName);

const crossCaseScramble = (id, color) => {
  let cube;
  // Two moves is 1 cube in 10,000, and looking at one takes no time
  do {
    cube = randomCube3x3();
  } while (crossLength(cube) !== Number(id));
  return recolorScramble(scrambleTo(cube), color);
};

// `color` is that of the cross, for cross training
export const caseScramble = (type, id, color) =>
  type === "CROSS" ? crossCaseScramble(id, color) : scrambleTo(caseCube(type, id));
