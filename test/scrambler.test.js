import assert from "node:assert/strict";
import { mock, test } from "node:test";

test("a scramble worker that never answers is given up after a while", async () => {
  let stopped = false;
  globalThis.Worker = class {
    addEventListener() {}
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
  mock.timers.reset();
});
