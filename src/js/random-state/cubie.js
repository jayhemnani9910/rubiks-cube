// Cubie-level cube model shared by the 2x2 and 3x3 random-state scramblers.
//
// Corners: URF UFL ULB UBR DFR DLF DBL DRB (0-7)
// Edges:   UR UF UL UB DR DF DL DB FR FL BL BR (0-11)
// cp[i] is the corner now sitting in position i, co[i] its twist; same for edges.

const FACES = ["U", "R", "F", "D", "L", "B"];
const SUFFIXES = ["", "2", "'"];

const NO_TWIST = [0, 0, 0, 0, 0, 0, 0, 0];
const NO_FLIP = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

const FACE_TURNS = [
  // U
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: NO_TWIST, ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: NO_FLIP },
  // R
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: NO_FLIP },
  // F
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  // D
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: NO_TWIST, ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: NO_FLIP },
  // L
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: NO_FLIP },
  // B
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

export const solvedCube = () => ({
  cp: [0, 1, 2, 3, 4, 5, 6, 7],
  co: [...NO_TWIST],
  ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  eo: [...NO_FLIP],
});

export const multiply = (a, b) => ({
  cp: b.cp.map((from) => a.cp[from]),
  co: b.cp.map((from, i) => (a.co[from] + b.co[i]) % 3),
  ep: b.ep.map((from) => a.ep[from]),
  eo: b.ep.map((from, i) => (a.eo[from] + b.eo[i]) % 2),
});

// Move m is face floor(m / 3), turned m % 3 + 1 quarters clockwise
export const MOVES = FACE_TURNS.flatMap((turn) => {
  const half = multiply(turn, turn);
  return [turn, half, multiply(half, turn)];
});

export const moveName = (move) => FACES[Math.floor(move / 3)] + SUFFIXES[move % 3];

// The moves that undo a solution are the scramble that leads to that state
export const invertMoves = (moves) =>
  moves.map((move) => move - (move % 3) + (2 - (move % 3))).reverse();

// Skip a repeated face, and R L vs L R: only one order of opposite faces
export const isRedundant = (face, lastFace) => face === lastFace || face + 3 === lastFace;

// Uniform integer in [0, limit) from the browser's secure random source
export const randomInt = (limit) => {
  const buffer = new Uint32Array(1);
  const usable = 2 ** 32 - (2 ** 32 % limit);
  do {
    globalThis.crypto.getRandomValues(buffer);
  } while (buffer[0] >= usable);
  return buffer[0] % limit;
};

export const randomPermutation = (count) => {
  const list = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
};

// Random twists or flips whose sum is a multiple of `base`, as on a real cube
export const randomOrientation = (count, base) => {
  const list = Array.from({ length: count - 1 }, () => randomInt(base));
  const sum = list.reduce((total, value) => total + value, 0);
  return [...list, (base - (sum % base)) % base];
};

export const isOddPermutation = (list) => {
  let odd = false;
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      if (list[i] > list[j]) {
        odd = !odd;
      }
    }
  }
  return odd;
};

// Rank of a permutation of 0..n-1 among all n! of them, and back
export const permutationIndex = (list) => {
  let index = 0;
  for (let i = 0; i < list.length; i += 1) {
    let smaller = 0;
    for (let j = i + 1; j < list.length; j += 1) {
      if (list[j] < list[i]) {
        smaller += 1;
      }
    }
    index = index * (list.length - i) + smaller;
  }
  return index;
};

export const permutationFromIndex = (index, count) => {
  const digits = [];
  for (let base = 1; base <= count; base += 1) {
    digits.unshift(index % base);
    index = Math.floor(index / base);
  }
  const left = Array.from({ length: count }, (_, i) => i);
  return digits.map((digit) => left.splice(digit, 1)[0]);
};

// The last twist or flip follows from the others, so it is left out of the index
export const orientationIndex = (list, base) =>
  list.slice(0, -1).reduce((index, value) => index * base + value, 0);

export const orientationFromIndex = (index, count, base) => {
  const list = new Array(count).fill(0);
  let sum = 0;
  for (let i = count - 2; i >= 0; i -= 1) {
    list[i] = index % base;
    sum += list[i];
    index = Math.floor(index / base);
  }
  list[count - 1] = (base - (sum % base)) % base;
  return list;
};

// table[state * moves.length + m] = the state after moves[m]
export const buildMoveTable = (size, moves, toCube, toIndex) => {
  const count = moves.length;
  const table = new Uint16Array(size * count);
  const cubes = Array.from({ length: size }, (_, state) => toCube(state));
  moves.forEach((move, m) => {
    // Half and reverse turns are the quarter turn before them, done again
    if (move % 3 > 0 && moves[m - 1] === move - 1) {
      const quarter = m - (move % 3);
      for (let state = 0; state < size; state += 1) {
        table[state * count + m] = table[table[state * count + m - 1] * count + quarter];
      }
      return;
    }
    for (let state = 0; state < size; state += 1) {
      table[state * count + m] = toIndex(cubes[state], MOVES[move]);
    }
  });
  return table;
};

// Fewest moves that solve both coordinates at once, for every pair of them
export const buildPruneTable = (tableA, sizeA, startA, tableB, sizeB, startB, moveCount) => {
  const depths = new Int8Array(sizeA * sizeB).fill(-1);
  // Breadth first: states are read in the order they were found
  const found = new Uint32Array(sizeA * sizeB);
  found[0] = startA * sizeB + startB;
  depths[found[0]] = 0;
  let foundCount = 1;
  for (let read = 0; read < foundCount; read += 1) {
    const state = found[read];
    const a = Math.floor(state / sizeB);
    const rowA = a * moveCount;
    const rowB = (state - a * sizeB) * moveCount;
    const depth = depths[state] + 1;
    for (let m = 0; m < moveCount; m += 1) {
      const target = tableA[rowA + m] * sizeB + tableB[rowB + m];
      if (depths[target] === -1) {
        depths[target] = depth;
        found[foundCount] = target;
        foundCount += 1;
      }
    }
  }
  return depths;
};
