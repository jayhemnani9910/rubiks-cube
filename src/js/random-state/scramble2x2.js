// Random-state 2x2 scrambles: all 3,674,160 positions are equally likely, and every
// scramble is 11 moves of U, R and F, like the ones used in competition.

import {
  buildMoveTable,
  buildPruneTable,
  invertMoves,
  isRedundant,
  moveName,
  orientationFromIndex,
  orientationIndex,
  permutationFromIndex,
  permutationIndex,
  randomOrientation,
  randomPermutation,
} from "./cubie.js";

const SCRAMBLE_LENGTH = 11;
// Competition scrambles leave out states that need fewer than 4 moves
const MIN_SOLUTION = 4;

// U, R and F never move the DBL corner (6), so the other seven describe the cube
const URF_MOVES = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const MOVING = [0, 1, 2, 3, 4, 5, 7];
const PERMS = 5040;
const TWISTS = 729;

const toSeven = (corner) => (corner === 7 ? 6 : corner);

let tables = null;

const buildTables = () => {
  const permMove = buildMoveTable(
    PERMS,
    URF_MOVES,
    (i) => permutationFromIndex(i, 7),
    (perm, move) => permutationIndex(MOVING.map((place) => perm[toSeven(move.cp[place])]))
  );
  const twistMove = buildMoveTable(
    TWISTS,
    URF_MOVES,
    (i) => orientationFromIndex(i, 7, 3),
    (twists, move) =>
      orientationIndex(
        MOVING.map((place) => (twists[toSeven(move.cp[place])] + move.co[place]) % 3),
        3
      )
  );
  const prune = buildPruneTable(permMove, PERMS, 0, twistMove, TWISTS, 0, URF_MOVES.length);
  return { permMove, twistMove, prune };
};

// Moves that solve the state in exactly `length` moves, or null
export const solve2x2 = ({ perm, twist }, length) => {
  tables ??= buildTables();
  const { permMove, twistMove, prune } = tables;
  const path = [];

  const search = (p, o, left, lastFace) => {
    if (left === 0) {
      return p === 0 && o === 0;
    }
    for (const move of URF_MOVES) {
      const face = Math.floor(move / 3);
      if (isRedundant(face, lastFace)) {
        continue;
      }
      const nextPerm = permMove[p * URF_MOVES.length + move];
      const nextTwist = twistMove[o * URF_MOVES.length + move];
      if (prune[nextPerm * TWISTS + nextTwist] >= left) {
        continue;
      }
      path.push(move);
      if (search(nextPerm, nextTwist, left - 1, face)) {
        return true;
      }
      path.pop();
    }
    return false;
  };

  return search(perm, twist, length, -1) ? path : null;
};

export const randomCube2x2 = () => ({
  perm: permutationIndex(randomPermutation(7)),
  twist: orientationIndex(randomOrientation(7, 3), 3),
});

export const shortestSolution2x2 = ({ perm, twist }) => {
  tables ??= buildTables();
  return tables.prune[perm * TWISTS + twist];
};

export const scramble2x2 = () => {
  for (;;) {
    const cube = randomCube2x2();
    if (shortestSolution2x2(cube) < MIN_SOLUTION) {
      continue;
    }
    const solution = solve2x2(cube, SCRAMBLE_LENGTH);
    if (solution) {
      return invertMoves(solution).map(moveName);
    }
  }
};
