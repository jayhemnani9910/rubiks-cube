import assert from "node:assert/strict";
import { test } from "node:test";
import { multiply, solvedCube, MOVES, moveName } from "../src/js/random-state/cubie.js";
import { CROSS_COLORS, solveCrosses } from "../src/js/cross.js";
import { CASES } from "../src/js/trainer/cases.js";
import { caseCube, caseScramble } from "../src/js/trainer/case-scramble.js";
import { topStickers } from "../src/js/trainer/case-picture.js";
import { caseStats, caseWeights, firstAverages, pickCase } from "../src/js/trainer/pick.js";

// Stickers as points, so wide, slice and whole-cube turns in the algorithms work too
const FACES = { U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1], D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1] };
const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const quarter = (n, v) => {
  const side = [v[1] * n[2] - v[2] * n[1], v[2] * n[0] - v[0] * n[2], v[0] * n[1] - v[1] * n[0]];
  return v.map((_, i) => n[i] * dot(n, v) + side[i] + 0);
};
// [axis, the layers that turn]
const TURNS = {
  ...Object.fromEntries(Object.keys(FACES).map((face) => [face, [face, [1]]])),
  ...Object.fromEntries(Object.keys(FACES).map((face) => [face.toLowerCase(), [face, [1, 0]]])),
  M: ["L", [0]],
  x: ["R", [-1, 0, 1]],
};
const apply = (stickers, moves) =>
  moves.reduce((now, token) => {
    const [axis, layers] = TURNS[token[0]];
    const n = FACES[axis];
    const times = token.endsWith("2") ? 2 : token.endsWith("'") ? 3 : 1;
    let result = now;
    for (let i = 0; i < times; i += 1) {
      result = result.map((s) =>
        layers.includes(dot(n, s.at)) ? { ...s, at: quarter(n, s.at), side: quarter(n, s.side) } : s
      );
    }
    return result;
  }, stickers);

const place = (name) =>
  [...name].reduce((sum, face) => sum.map((x, i) => x + FACES[face][i]), [0, 0, 0]);
const LOWER = ["DFR", "DLF", "DBL", "DRB", "DR", "DF", "DL", "DB", "FR", "FL", "BL", "BR"];
const caseStickers = (type, item) => [
  ...topStickers(type, item).map(([name, side, color]) => ({ at: place(name), side: FACES[side], color })),
  ...LOWER.flatMap((name) => [...name].map((face) => ({ at: place(name), side: FACES[face], color: face }))),
  ...Object.keys(FACES).map((face) => ({ at: FACES[face], side: FACES[face], color: face })),
];
const wrong = (stickers, matters) =>
  stickers.filter((s) => matters(s) && String(s.side) !== String(FACES[s.color])).length;

test("there are 21 PLL and 57 OLL cases, each different", () => {
  assert.equal(new Set(CASES.PLL.map((c) => c.id)).size, 21);
  assert.equal(new Set(CASES.OLL.map((c) => c.id)).size, 57);
});

test("every PLL algorithm solves its case, up to a turn of the top", () => {
  CASES.PLL.forEach((item) => {
    const start = caseStickers("PLL", item);
    assert.ok(wrong(start, () => true) > 0, item.id);
    const ends = ["", "U", "U2", "U'"].map((turn) =>
      wrong(apply(start, [...item.alg.split(" "), ...(turn ? [turn] : [])]), () => true)
    );
    assert.ok(ends.includes(0), `${item.id}: ${ends}`);
  });
});

test("every OLL algorithm turns the whole top the right way and keeps the rest", () => {
  CASES.OLL.forEach((item) => {
    const end = apply(caseStickers("OLL", item), item.alg.split(" "));
    assert.equal(wrong(end, (s) => s.color === "U" || s.at[1] < 1), 0, item.id);
  });
});

const TOP = MOVES[MOVES.findIndex((_, move) => moveName(move) === "U")];
// The same case after any turn of the top, before or after it
const looksOf = (cube, parts) => {
  const turns = [solvedCube()];
  while (turns.length < 4) turns.push(multiply(turns.at(-1), TOP));
  return turns.flatMap((a) =>
    turns.map((b) => {
      const turned = multiply(multiply(a, cube), b);
      return parts.map((part) => turned[part].slice(0, 4).join("")).join(" ");
    })
  );
};

test("the cases cover every possible last layer exactly once", () => {
  const seen = (type, parts) =>
    CASES[type].map(({ id }) => [...looksOf(caseCube(type, id), parts)].sort()[0]);
  assert.equal(new Set(seen("PLL", ["cp", "ep"])).size, 21);
  assert.equal(new Set(seen("OLL", ["co", "eo"])).size, 57);
});

test("a case scramble ends in that case, with the first two layers solved", () => {
  for (const [type, parts] of [["PLL", ["cp", "ep"]], ["OLL", ["co", "eo"]]]) {
    CASES[type].forEach((item) => {
      const cube = caseScramble(type, item.id).reduce(
        (state, name) => multiply(state, MOVES[MOVES.findIndex((_, m) => moveName(m) === name)]),
        solvedCube()
      );
      assert.deepEqual(cube.cp.slice(4), [4, 5, 6, 7]);
      assert.deepEqual(cube.ep.slice(4), [4, 5, 6, 7, 8, 9, 10, 11]);
      assert.equal([...cube.co.slice(4), ...cube.eo.slice(4)].some(Boolean), false);
      assert.ok(looksOf(cube, parts).includes(`${item.corners} ${item.edges}`), `${type} ${item.id}`);
    });
  }
});

test("case times are averaged per case, and a DNF only counts as a try", () => {
  const stats = caseStats([
    { caseId: "T", timeMs: 2000, penalty: "ok" },
    { caseId: "T", timeMs: 1000, penalty: "plus2" },
    { caseId: "T", timeMs: 900, penalty: "dnf" },
    { caseId: "H", timeMs: 900, penalty: "dnf" },
    { timeMs: 500, penalty: "ok" },
  ]);
  assert.deepEqual(stats.get("T"), { count: 3, average: 2500, best: 2000 });
  assert.deepEqual(stats.get("H"), { count: 1, average: null, best: null });
  assert.equal(stats.size, 2);
});

test("slow and new cases come up more, and the same one twice in a row only when few are on", () => {
  const stats = new Map([["A", { average: 1000 }], ["B", { average: 3000 }]]);
  const [a, b, fresh] = caseWeights(["A", "B", "C"], stats, null);
  assert.equal(b / a, 9);
  assert.ok(fresh > b);
  const four = ["A", "B", "C", "D"];
  assert.deepEqual(caseWeights(four, stats, "B"), [0.25, 0, 3, 3]);
  assert.equal(pickCase(four, stats, "D", 0.999), "C");
  assert.equal(pickCase(["A", "B", "C"], stats, "C", 0.999), "C");
  assert.equal(pickCase(["A"], stats, "A", 0.5), "A");
  assert.equal(pickCase(["A", "B"], stats, null, 0), "A");
  assert.equal(pickCase(["A", "B"], stats, null, 0.999), "B");
});

test("a cross scramble needs just that many moves on that colour", () => {
  CASES.CROSS.forEach(({ id }) => {
    CROSS_COLORS.forEach((color) => {
      const cross = solveCrosses(caseScramble("CROSS", id, color)).find((c) => c.color === color);
      assert.equal(cross.moves.length, Number(id), `${id} ${color}`);
    });
  });
});

test("a case tried 24 times also knows the average of its first 12", () => {
  const tries = (count, timeMs) =>
    Array.from({ length: count }, () => ({ caseId: "T", timeMs, penalty: "ok" }));
  // Newest first
  assert.equal(caseStats([...tries(12, 2000), ...tries(12, 5000)]).get("T").average, 2000);
  assert.equal(firstAverages([...tries(12, 2000), ...tries(12, 5000)]).get("T"), 5000);
  assert.equal(firstAverages([...tries(11, 2000), ...tries(12, 5000)]).get("T"), undefined);
  const dnf = { caseId: "T", timeMs: 1, penalty: "dnf" };
  assert.equal(firstAverages([...tries(11, 2000), dnf, ...tries(12, 5000)]).get("T"), undefined);
});
