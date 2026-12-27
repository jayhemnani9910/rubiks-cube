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

  // Training makes its own scramble until the new worker answers
  const { nextCaseScramble } = await import("../src/js/random-state/scrambler.js");
  const late = nextCaseScramble("PLL", "T");
  mock.timers.tick(20000);
  assert.ok((await late).length > 5);
  assert.ok((await nextCaseScramble("PLL", "T")).length > 5);
  assert.equal(workers.length, 3);
  workers[2].message({ data: { cubeType: "PLL", sequence: ["F"] } });
  const answered = nextCaseScramble("PLL", "T");
  workers[2].message({ data: { cubeType: "PLL", sequence: ["R"] } });
  assert.deepEqual(await answered, ["R"]);

  // One that cannot run at all is not tried again
  workers[2].error();
  await assert.rejects(nextRandomState("3x3"));
  assert.equal(workers.length, 3);
  mock.timers.reset();
});

test("the worker is fetched too when a scramble was saved, for use offline", async () => {
  let started = 0;
  globalThis.Worker = class {
    constructor() {
      started += 1;
    }
    addEventListener() {}
    postMessage() {}
  };
  globalThis.localStorage = { getItem: () => '{"3x3":["R","U"]}', setItem: () => {} };
  const { warmUp } = await import("../src/js/random-state/scrambler.js?fresh");
  warmUp("3x3");
  assert.equal(started, 1);
});

test("a saved scramble that another tab used is not given out again", async () => {
  const workers = [];
  globalThis.Worker = class {
    constructor() {
      workers.push(this);
    }
    addEventListener(type, listener) {
      this[type] = listener;
    }
    postMessage() {}
  };
  const saved = new Map();
  globalThis.localStorage = { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) };
  let changed;
  globalThis.addEventListener = (_name, listener) => {
    changed = listener;
  };
  const { nextRandomState, warmUp } = await import("../src/js/random-state/scrambler.js?tabs");
  delete globalThis.addEventListener;
  const answer = (sequence) => workers[0].message({ data: { cubeType: "3x3", sequence } });
  warmUp("3x3");
  answer(["R", "U"]);
  await new Promise(setImmediate);
  const [key, oldValue] = [...saved][0];
  await changed({ key, oldValue, newValue: '{"3x3":null}' });
  answer(["F", "D"]);
  assert.deepEqual(await nextRandomState("3x3"), ["F", "D"]);
  answer(["B"]);
});
