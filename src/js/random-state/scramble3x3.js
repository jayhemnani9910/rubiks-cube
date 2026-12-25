// Random-state 3x3 scrambles: pick any of the 43 quintillion positions with equal
// chance, solve it with Kociemba's two-phase method, and give the solution backwards.
//
// Phase 1 brings the cube into the group <U, D, R2, F2, L2, B2>; phase 2 solves it there.

import {
  MOVES,
  buildMoveTable,
  buildPruneTable,
  invertMoves,
  isOddPermutation,
  isRedundant,
  moveName,
  multiply,
  orientationFromIndex,
  orientationIndex,
  permutationFromIndex,
  permutationIndex,
  randomOrientation,
  randomPermutation,
} from "./cubie.js";

const MAX_LENGTH = 21;
const MAX_PHASE_2 = 10;

const ALL_MOVES = MOVES.map((_, move) => move);
const PHASE_2_MOVES = ["U", "U2", "U'", "R2", "F2", "D", "D2", "D'", "L2", "B2"].map((name) =>
  ALL_MOVES.find((move) => moveName(move) === name)
);

const TWISTS = 2187;
const FLIPS = 2048;
const SLICES = 495;
const PERMS_8 = 40320;
const PERMS_4 = 24;

// Which 4 of the 12 edge positions hold the slice edges (8-11), as a number below 495
const slicePlaces = [];
const sliceIndexByMask = new Int16Array(1 << 12).fill(-1);
for (let mask = 0; mask < 1 << 12; mask += 1) {
  const places = [];
  for (let i = 0; i < 12; i += 1) {
    if (mask & (1 << i)) {
      places.push(i);
    }
  }
  if (places.length === 4) {
    sliceIndexByMask[mask] = slicePlaces.length;
    slicePlaces.push(places);
  }
}
const sliceIndex = (ep) =>
  sliceIndexByMask[ep.reduce((mask, edge, i) => (edge >= 8 ? mask | (1 << i) : mask), 0)];
const SOLVED_SLICE = sliceIndex([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);

const edgesFromSlice = (index) => {
  const ep = new Array(12).fill(0);
  slicePlaces[index].forEach((place) => {
    ep[place] = 8;
  });
  return ep;
};

const permute = (list, move) => move.map((from) => list[from]);

let tables = null;

const buildTables = () => {
  const twistMove = buildMoveTable(
    TWISTS,
    ALL_MOVES,
    (i) => orientationFromIndex(i, 8, 3),
    (co, move) => orientationIndex(move.cp.map((from, i) => (co[from] + move.co[i]) % 3), 3)
  );
  const flipMove = buildMoveTable(
    FLIPS,
    ALL_MOVES,
    (i) => orientationFromIndex(i, 12, 2),
    (eo, move) => orientationIndex(move.ep.map((from, i) => (eo[from] + move.eo[i]) % 2), 2)
  );
  const sliceMove = buildMoveTable(SLICES, ALL_MOVES, edgesFromSlice, (ep, move) =>
    sliceIndex(permute(ep, move.ep))
  );
  const cornerMove = buildMoveTable(
    PERMS_8,
    PHASE_2_MOVES,
    (i) => permutationFromIndex(i, 8),
    (cp, move) => permutationIndex(permute(cp, move.cp))
  );
  const edgeMove = buildMoveTable(
    PERMS_8,
    PHASE_2_MOVES,
    (i) => permutationFromIndex(i, 8),
    (ep, move) => permutationIndex(permute(ep, move.ep.slice(0, 8)))
  );
  const sliceEdgeMove = buildMoveTable(
    PERMS_4,
    PHASE_2_MOVES,
    (i) => permutationFromIndex(i, 4),
    (ep, move) => permutationIndex(permute(ep, move.ep.slice(8).map((from) => from - 8)))
  );

  const phase1 = ALL_MOVES.length;
  const phase2 = PHASE_2_MOVES.length;
  return {
    twistMove,
    flipMove,
    sliceMove,
    cornerMove,
    edgeMove,
    sliceEdgeMove,
    twistPrune: buildPruneTable(twistMove, TWISTS, 0, sliceMove, SLICES, SOLVED_SLICE, phase1),
    flipPrune: buildPruneTable(flipMove, FLIPS, 0, sliceMove, SLICES, SOLVED_SLICE, phase1),
    cornerPrune: buildPruneTable(cornerMove, PERMS_8, 0, sliceEdgeMove, PERMS_4, 0, phase2),
    edgePrune: buildPruneTable(edgeMove, PERMS_8, 0, sliceEdgeMove, PERMS_4, 0, phase2),
  };
};

const faceOf = (move) => Math.floor(move / 3);

// The whole cube turned a third around its URF corner
const TURN = {
  cp: [0, 4, 5, 1, 3, 7, 6, 2],
  co: [1, 2, 1, 2, 2, 1, 2, 1],
  ep: [1, 8, 5, 9, 3, 11, 7, 10, 0, 4, 6, 2],
  eo: [1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 1],
};
const TURN_BACK = multiply(TURN, TURN);
const turned = (cube) => multiply(multiply(TURN, cube), TURN_BACK);
const isSame = (a, b) =>
  ["cp", "co", "ep", "eo"].every((part) => a[part].every((value, i) => value === b[part][i]));
// What each move looks like on the turned cube
const turnedMove = MOVES.map((move) => MOVES.findIndex((other) => isSame(other, turned(move))));

const inverse = (cube) => {
  const result = { cp: [], co: [], ep: [], eo: [] };
  cube.cp.forEach((from, i) => {
    result.cp[from] = i;
    result.co[from] = (3 - cube.co[i]) % 3;
  });
  cube.ep.forEach((from, i) => {
    result.ep[from] = i;
    result.eo[from] = cube.eo[i];
  });
  return result;
};

// The same cube seen in other ways, each with how to turn its solution back. What takes
// long in one is mostly quick in another.
const viewsOf = (cube) => {
  const twice = turned(turned(cube));
  const back = (moves) => moves.map((move) => turnedMove.indexOf(move));
  return [
    [cube, (moves) => moves],
    [turned(cube), back],
    [twice, (moves) => back(back(moves))],
  ].flatMap(([view, toOriginal]) => [
    [view, toOriginal],
    [inverse(view), (moves) => toOriginal(invertMoves(moves))],
  ]);
};

// Moves that solve the cube, at most `maxLength` of them
export const solve3x3 = (original, maxLength = MAX_LENGTH) => {
  tables ??= buildTables();
  const t = tables;
  const path = [];
  // The view being searched
  let cube;

  const phase2 = (corners, edges, slice, left, lastFace) => {
    if (left === 0) {
      return corners === 0 && edges === 0 && slice === 0;
    }
    for (let m = 0; m < PHASE_2_MOVES.length; m += 1) {
      const face = faceOf(PHASE_2_MOVES[m]);
      if (isRedundant(face, lastFace)) {
        continue;
      }
      const nextCorners = t.cornerMove[corners * PHASE_2_MOVES.length + m];
      const nextEdges = t.edgeMove[edges * PHASE_2_MOVES.length + m];
      const nextSlice = t.sliceEdgeMove[slice * PHASE_2_MOVES.length + m];
      if (
        t.cornerPrune[nextCorners * PERMS_4 + nextSlice] >= left ||
        t.edgePrune[nextEdges * PERMS_4 + nextSlice] >= left
      ) {
        continue;
      }
      path.push(PHASE_2_MOVES[m]);
      if (phase2(nextCorners, nextEdges, nextSlice, left - 1, face)) {
        return true;
      }
      path.pop();
    }
    return false;
  };

  const startPhase2 = (lastFace) => {
    const reached = path.reduce((state, move) => multiply(state, MOVES[move]), cube);
    const corners = permutationIndex(reached.cp);
    const edges = permutationIndex(reached.ep.slice(0, 8));
    const slice = permutationIndex(reached.ep.slice(8).map((edge) => edge - 8));
    const shortest = Math.max(
      t.cornerPrune[corners * PERMS_4 + slice],
      t.edgePrune[edges * PERMS_4 + slice]
    );
    const longest = Math.min(MAX_PHASE_2, maxLength - path.length);
    for (let length = shortest; length <= longest; length += 1) {
      if (phase2(corners, edges, slice, length, lastFace)) {
        return true;
      }
    }
    return false;
  };

  const phase1 = (twist, flip, slice, left, lastFace) => {
    if (left === 0) {
      return startPhase2(lastFace);
    }
    for (let move = 0; move < ALL_MOVES.length; move += 1) {
      const face = faceOf(move);
      if (isRedundant(face, lastFace)) {
        continue;
      }
      const nextTwist = t.twistMove[twist * ALL_MOVES.length + move];
      const nextFlip = t.flipMove[flip * ALL_MOVES.length + move];
      const nextSlice = t.sliceMove[slice * ALL_MOVES.length + move];
      if (
        t.twistPrune[nextTwist * SLICES + nextSlice] >= left ||
        t.flipPrune[nextFlip * SLICES + nextSlice] >= left
      ) {
        continue;
      }
      path.push(move);
      if (phase1(nextTwist, nextFlip, nextSlice, left - 1, face)) {
        return true;
      }
      path.pop();
    }
    return false;
  };

  const views = viewsOf(original).map(([view, toOriginal]) => {
    const twist = orientationIndex(view.co, 3);
    const flip = orientationIndex(view.eo, 2);
    const slice = sliceIndex(view.ep);
    const start = Math.max(
      t.twistPrune[twist * SLICES + slice],
      t.flipPrune[flip * SLICES + slice]
    );
    return { view, toOriginal, twist, flip, slice, start };
  });
  for (let length = 0; length <= maxLength; length += 1) {
    for (const { view, toOriginal, twist, flip, slice, start } of views) {
      cube = view;
      if (length >= start && phase1(twist, flip, slice, length, -1)) {
        return toOriginal(path);
      }
    }
  }
  return null;
};

export const randomCube3x3 = () => {
  const cp = randomPermutation(8);
  const ep = randomPermutation(12);
  // Corners and edges must both be odd or both be even, or no turns can reach it
  if (isOddPermutation(cp) !== isOddPermutation(ep)) {
    [ep[0], ep[1]] = [ep[1], ep[0]];
  }
  return { cp, co: randomOrientation(8, 3), ep, eo: randomOrientation(12, 2) };
};

export const scramble3x3 = (cube = randomCube3x3()) =>
  invertMoves(solve3x3(cube)).map(moveName);
