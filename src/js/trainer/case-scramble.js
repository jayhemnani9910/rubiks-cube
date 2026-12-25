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
import { randomCross, recolorScramble } from "../cross.js";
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

// The cross edges as wanted, everything else random
const crossCube = (length) => {
  const cube = randomCube3x3();
  randomCross(length).forEach(({ edge, place, flip }) => {
    const from = cube.ep.indexOf(edge);
    [cube.ep[from], cube.ep[place]] = [cube.ep[place], edge];
    cube.eo[place] = flip;
  });
  // Two other edges and one flip put right what turns could not reach
  const [a, b] = cube.ep.flatMap((edge, place) => (edge < 4 || edge > 7 ? [place] : []));
  if (isOddPermutation(cube.cp) !== isOddPermutation(cube.ep)) {
    [cube.ep[a], cube.ep[b]] = [cube.ep[b], cube.ep[a]];
  }
  if (cube.eo.reduce((sum, flip) => sum + flip, 0) % 2) {
    cube.eo[a] = 1 - cube.eo[a];
  }
  return cube;
};

// `color` is that of the cross, for cross training
export const caseScramble = (type, id, color) =>
  type === "CROSS"
    ? recolorScramble(scrambleTo(crossCube(Number(id))), color)
    : scrambleTo(caseCube(type, id));
