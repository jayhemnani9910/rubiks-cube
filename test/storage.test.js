import assert from "node:assert/strict";
import { test } from "node:test";

// storage.js reads localStorage when it loads, so give it an empty one first
const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
};
const { addImportedSessions, addSolve, getState, mergeState, replaceState } = await import("../src/js/storage.js");

test("mergeState resets a precision that would break toFixed", () => {
  assert.equal(mergeState({ settings: { precision: 999 } }).settings.precision, 3);
  assert.equal(mergeState({ settings: { precision: 2 } }).settings.precision, 2);
});

test("mergeState turns the old custom theme, or any unknown one, into dark", () => {
  assert.equal(mergeState({ settings: { theme: "custom" } }).settings.theme, "dark");
  assert.equal(mergeState({ settings: { theme: "light" } }).settings.theme, "light");
});

test("mergeState drops solves without a usable time and fixes unknown penalties", () => {
  const state = mergeState({
    solves: [null, { id: "a" }, { id: "b", timeMs: -5 }, { id: "c", timeMs: 9000, penalty: "x" }],
  });
  assert.deepEqual(
    state.solves.map((s) => [s.id, s.penalty]),
    [["c", "ok"]]
  );
});

test("mergeState drops sessions without an id and falls back to a default one", () => {
  const state = mergeState({ sessions: [null, { name: "no id" }] });
  assert.equal(state.sessions.length, 1);
  assert.equal(state.settings.sessionId, state.sessions[0].id);
});

test("an unknown cube type falls back to 3x3", () => {
  assert.equal(mergeState({ settings: { cubeType: "99x99" } }).settings.cubeType, "3x3");
});

test("a full storage drops no solves and warns only once", () => {
  const realSet = globalThis.localStorage.setItem;
  const realError = console.error;
  console.error = () => {};
  const alerts = [];
  globalThis.alert = (message) => alerts.push(message);
  globalThis.localStorage.setItem = () => {
    throw new DOMException("full", "QuotaExceededError");
  };
  try {
    const before = getState().solves.length;
    for (let i = 0; i < 60; i += 1) {
      addSolve({ id: `q${i}`, timeMs: 1000 + i, penalty: "ok", cubeType: "3x3", sessionId: "s" });
    }
    assert.equal(getState().solves.length, before + 60);
    assert.equal(alerts.length, 1);
  } finally {
    globalThis.localStorage.setItem = realSet;
    console.error = realError;
    delete globalThis.alert;
  }
});

test("mergeState gives every solve its own string id", () => {
  const state = mergeState({
    solves: [
      { id: "a", timeMs: 1000 },
      { id: "a", timeMs: 2000 },
      { id: 7, timeMs: 3000 },
      { timeMs: 4000 },
    ],
  });
  const ids = state.solves.map((s) => s.id);
  assert.equal(ids[0], "a");
  assert.equal(new Set(ids).size, 4);
  assert.ok(ids.every((id) => typeof id === "string"));
});

test("replaceState keeps the old data when the new data cannot be saved", () => {
  const realSet = globalThis.localStorage.setItem;
  const before = getState();
  globalThis.localStorage.setItem = () => {
    throw new DOMException("full", "QuotaExceededError");
  };
  try {
    assert.equal(replaceState({ solves: [{ id: "new", timeMs: 1 }] }), false);
    assert.equal(getState(), before);
  } finally {
    globalThis.localStorage.setItem = realSet;
  }
});

test("replaceState saves the new data", () => {
  assert.equal(replaceState({ solves: [{ id: "imported", timeMs: 5000 }] }), true);
  assert.deepEqual(
    getState().solves.map((s) => s.id),
    ["imported"]
  );
  assert.deepEqual(
    JSON.parse(store.get("rubiksCubeState")).solves.map((s) => s.id),
    ["imported"]
  );
});

test("a session keeps its oldest solve past 1000 solves", () => {
  const { sessionId, cubeType } = getState().settings;
  const solves = Array.from({ length: 1500 }, (_, i) => ({ id: `s${i}`, timeMs: 9000, sessionId, cubeType }));
  replaceState({ solves });
  addSolve({ id: "new", timeMs: 8000, sessionId, cubeType });
  const ids = getState().solves.map((s) => s.id);
  assert.equal(ids.length, 1501);
  assert.ok(ids.includes("s1499"));
});

const imported = (count, start = 1.7e12) => [
  {
    name: "OH",
    solves: Array.from({ length: count }, (_, i) => ({
      timeMs: 10000 + i,
      penalty: "ok",
      cubeType: "3x3",
      scramble: "R U",
      createdAt: new Date(start - i * 1000).toISOString(),
    })),
  },
];

test("imported sessions sit next to the old ones, and a second import adds nothing", () => {
  replaceState({ solves: [{ id: "mine", timeMs: 5000 }] });
  assert.deepEqual(addImportedSessions(imported(3)), { added: 3, overLimit: 0 });
  const state = getState();
  assert.deepEqual(state.sessions.map((s) => s.name), ["Session 1", "OH"]);
  assert.equal(state.settings.sessionId, state.sessions[1].id);
  assert.ok(state.solves.some((s) => s.id === "mine"));
  assert.deepEqual(addImportedSessions(imported(3)), { added: 0, overLimit: 0 });
  assert.equal(getState().solves.length, 4);
});

test("a later import adds only the new solves and keeps newest first", () => {
  replaceState({ solves: [] });
  const [session] = imported(4);
  addImportedSessions([{ ...session, solves: session.solves.slice(2) }]);
  assert.deepEqual(addImportedSessions([session]), { added: 2, overLimit: 0 });
  assert.deepEqual(getState().solves.map((s) => s.timeMs), [10000, 10001, 10002, 10003]);
});

test("an import over the limit keeps the newest solves and says how many were left out", () => {
  replaceState({ solves: [] });
  assert.deepEqual(addImportedSessions(imported(10005)), { added: 10000, overLimit: 5 });
  assert.equal(getState().solves[0].timeMs, 10000);
});

test("an import that cannot be saved changes nothing", () => {
  replaceState({ solves: [{ id: "mine", timeMs: 5000 }] });
  const before = getState();
  const realSet = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = () => {
    throw new DOMException("full", "QuotaExceededError");
  };
  const realError = console.error;
  console.error = () => {};
  try {
    assert.equal(addImportedSessions(imported(2)), null);
    assert.equal(getState(), before);
  } finally {
    globalThis.localStorage.setItem = realSet;
    console.error = realError;
  }
});

test("sessions from two devices stay apart, even with the same name", () => {
  replaceState({ solves: [] });
  addImportedSessions(imported(3));
  addImportedSessions(imported(2, 1.6e12));
  const { sessions, solves } = getState();
  assert.deepEqual(sessions.slice(1).map((s) => s.name), ["OH", "OH (2)"]);
  assert.deepEqual(sessions.slice(1).map((s) => solves.filter((x) => x.sessionId === s.id).length), [3, 2]);
});

test("one new solve for a full session counts as added, and says one was left out", () => {
  replaceState({ solves: [] });
  const [session] = imported(10001);
  addImportedSessions([{ ...session, solves: session.solves.slice(1) }]);
  assert.deepEqual(addImportedSessions([session]), { added: 1, overLimit: 1 });
});

test("mergeState keeps a cross colour it knows, and only that", () => {
  assert.equal(mergeState({ settings: { crossColor: "Green" } }).settings.crossColor, "Green");
  assert.equal(mergeState({ settings: { crossColor: "Pink" } }).settings.crossColor, "White");
});

test("mergeState keeps own algorithms only when they are text", () => {
  const own = (algorithms) => mergeState({ settings: { algorithms } }).settings.algorithms;
  assert.deepEqual(own({ "PLL T": "R U R'", "PLL H": 5, "OLL 1": null }), { "PLL T": "R U R'" });
  assert.deepEqual(own("R U"), {});
  assert.deepEqual(own({ "PLL T": "   ", "PLL H": " M2 U " }), { "PLL H": "M2 U" });
  assert.equal(own({ "PLL T": "R".repeat(3000) })["PLL T"].length, 120);
  assert.deepEqual(own(null), {});
  assert.deepEqual(mergeState({}).settings.algorithms, {});
});
