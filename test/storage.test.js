import assert from "node:assert/strict";
import { test } from "node:test";

// storage.js reads localStorage when it loads, so give it an empty one first
const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
};
const { addSolve, getState, mergeState } = await import("../src/js/storage.js");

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
    delete globalThis.alert;
  }
});
