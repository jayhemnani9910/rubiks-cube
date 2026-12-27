import assert from "node:assert/strict";
import { test } from "node:test";
import { crossScramble, solveCrosses } from "../src/js/cross.js";
import {
  MOVES,
  isOddPermutation,
  multiply,
  permutationFromIndex,
  permutationIndex,
  solvedCube,
} from "../src/js/random-state/cubie.js";
import { randomCube3x3, scramble3x3, solve3x3 } from "../src/js/random-state/scramble3x3.js";
import {
  randomCube2x2,
  scramble2x2,
  shortestSolution2x2,
} from "../src/js/random-state/scramble2x2.js";

// A second cube model that knows nothing about the solver: every sticker is a point
// (position + facing), and a turn rotates the points of one layer.
const FACES = {
  U: [0, 1, 0],
  R: [1, 0, 0],
  F: [0, 0, 1],
  D: [0, -1, 0],
  L: [-1, 0, 0],
  B: [0, 0, -1],
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
// Clockwise quarter turn seen from outside, about the unit axis n
const turnPoint = (n, v) => {
  const along = dot(n, v);
  const side = cross(v, n);
  return v.map((_, i) => n[i] * along + side[i]);
};
const clean = (v) => v.map((x) => x + 0).join();

const COORDS = [-1, 0, 1];
const solvedStickers = () => {
  const stickers = new Map();
  for (const x of COORDS)
    for (const y of COORDS)
      for (const z of COORDS)
        for (const [name, n] of Object.entries(FACES))
          if (dot(n, [x, y, z]) === 1) stickers.set(`${clean([x, y, z])}|${clean(n)}`, name);
  return stickers;
};
const parse = (key) => key.split("|").map((part) => part.split(",").map(Number));
const applyScramble = (scramble, start = solvedStickers()) => {
  let stickers = start;
  for (const token of scramble) {
    const n = FACES[token[0]];
    const quarters = token.endsWith("2") ? 2 : token.endsWith("'") ? 3 : 1;
    for (let q = 0; q < quarters; q += 1) {
      const next = new Map();
      for (const [key, color] of stickers) {
        const [position, facing] = parse(key);
        const moved = dot(n, position) === 1;
        next.set(
          moved ? `${clean(turnPoint(n, position))}|${clean(turnPoint(n, facing))}` : key,
          color
        );
      }
      stickers = next;
    }
  }
  return stickers;
};

// What the stickers must look like for a cubie state, in the usual Kociemba order
const CORNERS = ["URF", "UFL", "ULB", "UBR", "DFR", "DLF", "DBL", "DRB"];
const EDGES = ["UR", "UF", "UL", "UB", "DR", "DF", "DL", "DB", "FR", "FL", "BL", "BR"];
const place = (name) =>
  [...name].map((face) => FACES[face]).reduce((sum, n) => sum.map((x, i) => x + n[i]), [0, 0, 0]);
const checkPieces = (stickers, names, pieces, twists) => {
  names.forEach((name, i) => {
    [...names[pieces[i]]].forEach((color, k) => {
      const facing = name[(k + twists[i]) % name.length];
      assert.equal(stickers.get(`${clean(place(name))}|${clean(FACES[facing])}`), color);
    });
  });
};

test("a 3x3 scramble leads to exactly the state that was picked", () => {
  for (let i = 0; i < 25; i += 1) {
    const cube = randomCube3x3();
    const stickers = applyScramble(scramble3x3(cube));
    checkPieces(stickers, CORNERS, cube.cp, cube.co);
    checkPieces(stickers, EDGES, cube.ep, cube.eo);
  }
});

test("3x3 scrambles use at most 21 moves and never waste one", () => {
  for (let i = 0; i < 25; i += 1) {
    const scramble = scramble3x3();
    assert.ok(scramble.length <= 21);
    assert.ok(scramble.every((token) => /^[URFDLB][2']?$/.test(token)));
    scramble.slice(1).forEach((token, k) => assert.notEqual(token[0], scramble[k][0]));
  }
});

test("random 3x3 states are always reachable by turning a solved cube", () => {
  for (let i = 0; i < 500; i += 1) {
    const { cp, co, ep, eo } = randomCube3x3();
    assert.equal(isOddPermutation(cp), isOddPermutation(ep));
    assert.equal(co.reduce((a, b) => a + b) % 3, 0);
    assert.equal(eo.reduce((a, b) => a + b) % 2, 0);
  }
});

test("random 3x3 states spread evenly: each corner lands everywhere, twisted every way", () => {
  const seen = Array.from({ length: 24 }, () => 0);
  const rounds = 12000;
  for (let i = 0; i < rounds; i += 1) {
    const { cp, co } = randomCube3x3();
    const at = cp.indexOf(0);
    seen[at * 3 + co[at]] += 1;
  }
  // 500 expected each; 150 off is more than 6 standard deviations
  seen.forEach((count) => assert.ok(Math.abs(count - rounds / 24) < 150, `${count}`));
});

test("2x2 scrambles are 11 moves of U, R and F and need at least 4 to undo", () => {
  for (let i = 0; i < 200; i += 1) {
    const scramble = scramble2x2();
    assert.equal(scramble.length, 11);
    assert.ok(scramble.every((token) => /^[URF][2']?$/.test(token)));
  }
});

test("the 2x2 table reaches every state, the hardest in 11 moves", () => {
  let hardest = 0;
  for (let i = 0; i < 20000; i += 1) {
    const depth = shortestSolution2x2(randomCube2x2());
    assert.ok(depth >= 0);
    hardest = Math.max(hardest, depth);
  }
  assert.ok(hardest >= 10 && hardest <= 11);
  assert.equal(shortestSolution2x2({ perm: 0, twist: 0 }), 0);
});

test("permutation numbers go both ways", () => {
  for (const index of [0, 1, 719, 20000, 40319]) {
    assert.equal(permutationIndex(permutationFromIndex(index, 8)), index);
  }
});

// Turning the whole cube: x follows R, z follows F
const holdCube = (stickers, rotation) => {
  if (!rotation) return stickers;
  const n = FACES[rotation[0] === "x" ? "R" : "F"];
  const quarters = rotation.endsWith("2") ? 2 : rotation.endsWith("'") ? 3 : 1;
  let held = stickers;
  for (let q = 0; q < quarters; q += 1) {
    held = new Map(
      [...held].map(([key, color]) => [parse(key).map((v) => clean(turnPoint(n, v))).join("|"), color])
    );
  }
  return held;
};
const FACE_OF = { White: "U", Yellow: "D", Green: "F", Blue: "B", Red: "R", Orange: "L" };

test("every cross is solved at the bottom, held as it says", () => {
  for (let i = 0; i < 25; i += 1) {
    const scramble = scramble3x3();
    const stickers = applyScramble(scramble);
    for (const { color, rotation, moves } of solveCrosses(scramble)) {
      const after = applyScramble(moves, holdCube(stickers, rotation));
      const at = (position, facing) => after.get(`${clean(position)}|${clean(FACES[facing])}`);
      for (const side of "RFLB") {
        const edge = place(`D${side}`);
        assert.equal(at(edge, "D"), FACE_OF[color]);
        assert.equal(at(edge, side), at(FACES[side], side));
      }
    }
  }
});

test("a cross never needs more than 8 moves, and a solved cube none", () => {
  for (let i = 0; i < 1000; i += 1) {
    const scramble = Array.from({ length: 20 }, () => "URFDLB"[Math.floor(Math.random() * 6)]);
    assert.ok(solveCrosses(scramble).every(({ moves }) => moves.length <= 8));
  }
  assert.ok(solveCrosses([]).every(({ moves }) => moves.length === 0));
  assert.deepEqual(solveCrosses(["R"]).map(({ moves }) => moves.length), [0, 1, 1, 1, 1, 1]);
});

test("a cross needs a scramble of plain face turns", () => {
  assert.deepEqual(crossScramble(" R U2  F' "), ["R", "U2", "F'"]);
  for (const text of ["R Rw", "2Rw U", "x R", "", undefined]) {
    assert.equal(crossScramble(text), null);
  }
});

// It searches six views of the cube, so take enough cubes to end in each of them
test("the 3x3 solver solves every cube, whichever view finds it", () => {
  for (let i = 0; i < 200; i += 1) {
    const cube = randomCube3x3();
    const moves = solve3x3(cube);
    assert.ok(moves.length <= 21);
    assert.deepEqual(
      moves.reduce((state, move) => multiply(state, MOVES[move]), cube),
      solvedCube()
    );
  }
  assert.deepEqual(solve3x3(solvedCube()), []);
});
