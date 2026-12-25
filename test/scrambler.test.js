import assert from "node:assert/strict";
import { mock, test } from "node:test";

test("a scramble worker that never answers is given up after a while", async () => {
  let stopped = false;
  const workers = [];
  globalThis.Worker = class {
    constructor() {
      workers.push(this);
    }
    addEventListener(type, listener) {
      this[type] = listener;
    }
    postMessage() {}
    terminate() {
      stopped = true;
    }
  };
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  mock.timers.enable({ apis: ["setTimeout"] });
  const { nextRandomState } = await import("../src/js/random-state/scrambler.js");
  const next = nextRandomState("3x3");
  mock.timers.tick(20000);
  // The caller then uses random moves
  await assert.rejects(next, /failed/);
  assert.ok(stopped);
  await assert.rejects(nextRandomState("3x3"));
  // A phone that slept looks the same, so a new worker started, and once it answers it is used
  assert.equal(workers.length, 2);
  workers[1].message({ data: { cubeType: "3x3", sequence: ["R", "U"] } });
  assert.deepEqual(await nextRandomState("3x3"), ["R", "U"]);
  mock.timers.reset();
});
