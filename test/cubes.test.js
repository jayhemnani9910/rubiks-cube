import assert from "node:assert/strict";
import { test } from "node:test";
import { CUBE_CONFIG, buildScramble, parseScramble } from "../src/js/cubes.js";

const parseTokens = (scramble) =>
  scramble
    .trim()
    .split(/\s+/)
    .filter(Boolean);

const normalizeToken = (token) => {
  const modifier = token.endsWith("'")
    ? "'"
    : token.endsWith("2")
    ? "2"
    : "";
  const base = modifier ? token.slice(0, -1) : token;
  return { base, modifier };
};

const validateScramble = (scramble, moves, scrambleLength) => {
  if (!scramble) {
    return false;
  }

  const tokens = parseTokens(scramble);
  if (tokens.length < scrambleLength) {
    return false;
  }

  const moveSet = new Set(moves);
  return tokens.every((token) => {
    const { base, modifier } = normalizeToken(token);
    if (!moveSet.has(base)) {
      return false;
    }
    return modifier === "" || modifier === "2" || modifier === "'";
  });
};

const AXIS = { R: "x", L: "x", U: "y", D: "y", F: "z", B: "z" };
const axisOf = (token) => AXIS[token.match(/[RLUDFB]/)[0]];

for (const [cubeType, config] of Object.entries(CUBE_CONFIG)) {
  test(`${cubeType} scramble has the right length and passes validation`, () => {
    const scramble = buildScramble(cubeType);
    assert.equal(scramble.length, config.scrambleLength);
    assert.ok(validateScramble(scramble.join(" "), config.moves, config.scrambleLength));
  });

  test(`${cubeType} scramble never repeats an axis twice in a row`, () => {
    const scramble = buildScramble(cubeType);
    scramble.slice(1).forEach((token, index) => {
      assert.notEqual(axisOf(token), axisOf(scramble[index]));
    });
  });
}

test("an unknown cube type falls back to 3x3", () => {
  assert.equal(buildScramble("9x9").length, CUBE_CONFIG["3x3"].scrambleLength);
});

test("validateScramble rejects a short or unknown scramble", () => {
  const { moves, scrambleLength } = CUBE_CONFIG["3x3"];
  assert.equal(validateScramble("R U", moves, scrambleLength), false);
  assert.equal(validateScramble(Array(20).fill("X").join(" "), moves, scrambleLength), false);
});

test("a pasted scramble is cleaned up", () => {
  assert.deepEqual(parseScramble("  R U2'  F\u2019\nD2 ", "3x3"), ["R", "U2", "F'", "D2"]);
  assert.deepEqual(parseScramble("Rw 3Uw2 F'", "6x6"), ["Rw", "3Uw2", "F'"]);
});

test("a pasted scramble with moves this cube cannot make is refused", () => {
  for (const [text, cube] of [["", "3x3"], ["R Q", "3x3"], ["r u", "3x3"], ["3R", "7x7"], ["Rw", "2x2"], ["3Rw", "3x3"], ["R3", "3x3"], ["0Rw", "4x4"]]) {
    assert.equal(parseScramble(text, cube), null, `${cube}: ${text}`);
  }
});
