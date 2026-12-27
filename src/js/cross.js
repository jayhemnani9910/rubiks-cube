// The shortest cross on each colour for a 3x3 scramble
import { MOVES, isRedundant, moveName, randomInt } from "./random-state/cubie.js";

// How to hold the cube, from white on top and green in front, so that the colour is at
// the bottom, and what each face is called then: `faces` lists U R F D L B in that order
const HOLDS = [
  { color: "White", rotation: "z2", faces: "DLFURB" },
  { color: "Yellow", rotation: "", faces: "URFDLB" },
  { color: "Green", rotation: "x'", faces: "FRDBLU" },
  { color: "Blue", rotation: "x", faces: "BRUFLD" },
  { color: "Red", rotation: "z", faces: "RDFLUB" },
  { color: "Orange", rotation: "z'", faces: "LUFRDB" },
];

export const CROSS_COLORS = HOLDS.map(({ color }) => color);

const FACE_ORDER = "URFDLB";
const PLACES = 12;
const FIRST_EDGE = 4; // DR DF DL DB are the edges 4 to 7
const FLIPS = 16;

// Where a move takes the edge in each place, and whether it flips it
const EDGE_MOVES = MOVES.map(({ ep, eo }) => {
  const to = [];
  const flip = [];
  ep.forEach((from, place) => {
    to[from] = place;
    flip[from] = eo[place];
  });
  return { to, flip };
});

// A state is the place of each cross edge, then one bit each for a flipped one
const turn = (state, move) => {
  const { to, flip } = EDGE_MOVES[move];
  let places = Math.floor(state / FLIPS);
  let next = 0;
  let flips = state % FLIPS;
  for (let edge = 0, weight = 1; edge < 4; edge += 1, weight *= PLACES) {
    const place = places % PLACES;
    places = Math.floor(places / PLACES);
    next += to[place] * weight;
    flips ^= flip[place] << edge;
  }
  return next * FLIPS + flips;
};

const SOLVED = [3, 2, 1, 0].reduce((places, edge) => places * PLACES + FIRST_EDGE + edge, 0) * FLIPS;

let distances = null;

// Moves needed from every state, found breadth first from the solved cross
const getDistances = () => {
  if (distances) {
    return distances;
  }
  const table = new Int8Array(PLACES ** 4 * FLIPS).fill(-1);
  table[SOLVED] = 0;
  const found = [SOLVED];
  for (let read = 0; read < found.length; read += 1) {
    for (let move = 0; move < MOVES.length; move += 1) {
      const next = turn(found[read], move);
      if (table[next] === -1) {
        table[next] = table[found[read]] + 1;
        found.push(next);
      }
    }
  }
  distances = table;
  return table;
};

const statesByLength = new Map();

// The place and flip of the four yellow cross edges, for a random cross of `length` moves
export const randomCross = (length) => {
  if (!statesByLength.has(length)) {
    const states = [];
    getDistances().forEach((distance, state) => {
      if (distance === length) {
        states.push(state);
      }
    });
    statesByLength.set(length, states);
  }
  const states = statesByLength.get(length);
  const state = states[randomInt(states.length)];
  return [0, 1, 2, 3].map((edge) => ({
    edge: FIRST_EDGE + edge,
    place: Math.floor(state / FLIPS / PLACES ** edge) % PLACES,
    flip: (state >> edge) & 1,
  }));
};

// The same scramble with another colour where yellow was
export const recolorScramble = (sequence, color) => {
  const { faces } = HOLDS.find((hold) => hold.color === color);
  return sequence.map((token) => FACE_ORDER[faces.indexOf(token[0])] + token.slice(1));
};

const toMove = (token, faces) =>
  FACE_ORDER.indexOf(faces[FACE_ORDER.indexOf(token[0])]) * 3 +
  (token.endsWith("2") ? 1 : token.endsWith("'") ? 2 : 0);

// The moves of a scramble text, or null when it has more than plain face turns: wide moves
// and rotations would need the whole cube
export const crossScramble = (text) => {
  const tokens = text?.trim().split(/\s+/) ?? [];
  return tokens.length && tokens.every((token) => /^[URFDLB][2']?$/.test(token)) ? tokens : null;
};

// -> [{ color, rotation, moves }], shortest first; `moves` is one of the shortest ways
export const solveCrosses = (scramble) => {
  const table = getDistances();
  return HOLDS.map(({ color, rotation, faces }) => {
    let state = scramble.reduce((from, token) => turn(from, toMove(token, faces)), SOLVED);
    const moves = [];
    let lastFace = -1;
    while (table[state] > 0) {
      const closer = MOVES.findIndex(
        (_, move) =>
          !isRedundant(Math.floor(move / 3), lastFace) && table[turn(state, move)] < table[state]
      );
      state = turn(state, closer);
      lastFace = Math.floor(closer / 3);
      moves.push(moveName(closer));
    }
    return { color, rotation, moves };
  }).sort((a, b) => a.moves.length - b.moves.length);
};
