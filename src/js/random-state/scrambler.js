// Hands out random-state scrambles, always keeping the next one ready

export const RANDOM_STATE_CUBES = new Set(["2x2", "3x3"]);

let worker = null;
let broken = false;
// The last one did not answer in time, for example as the phone put the page to sleep.
// Nobody waits for the new one until it has answered.
let recovering = false;
const waiting = new Map(); // cubeType -> callbacks, oldest first
const ready = new Map(); // cubeType -> the next scramble, as a promise

// Setting up takes a second or two, on a slow phone several
const WORKER_TIMEOUT = 20000;

const giveUp = () => {
  worker?.terminate();
  worker = null;
  waiting.forEach((queue) => queue.forEach(({ reject }) => reject(new Error("Scramble worker failed"))));
  waiting.clear();
  ready.clear();
};

const ask = (cubeType, caseId, color) =>
  new Promise((resolve, reject) => {
    ensureWorker();
    if (broken) {
      reject(new Error("The scramble worker is not available"));
      return;
    }
    const queue = waiting.get(cubeType) ?? [];
    const timer = setTimeout(() => {
      recovering = true;
      giveUp();
    }, WORKER_TIMEOUT);
    const settle = (done) => (value) => {
      clearTimeout(timer);
      done(value);
    };
    queue.push({ resolve: settle(resolve), reject: settle(reject) });
    waiting.set(cubeType, queue);
    worker.postMessage({ cubeType, caseId, color });
  });

const startWorker = () => {
  try {
    worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  } catch {
    broken = true;
    return;
  }
  worker.addEventListener("message", ({ data }) => {
    recovering = false;
    waiting.get(data.cubeType)?.shift()?.resolve(data.sequence);
  });
  worker.addEventListener("error", () => {
    broken = true;
    giveUp();
  });
};

const ensureWorker = () => {
  if (!worker && !broken) {
    startWorker();
  }
};

// The prepared scramble is also saved, so the next visit does not wait for the solver
const SAVED_KEY = "rubiksCubeNextScrambles";

const readSaved = () => {
  try {
    return JSON.parse(localStorage.getItem(SAVED_KEY)) ?? {};
  } catch {
    return {};
  }
};

const writeSaved = (cubeType, sequence) => {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify({ ...readSaved(), [cubeType]: sequence }));
  } catch {
    // Storage full or blocked: the next visit just waits for the solver
  }
};

const isSequence = (sequence) =>
  Array.isArray(sequence) &&
  sequence.length > 0 &&
  sequence.every((token) => /^[URFDLB][2']?$/.test(token));

const prepare = (cubeType) => {
  const next = ask(cubeType);
  // A failure is dealt with by whoever asks for this scramble
  next.then((sequence) => writeSaved(cubeType, sequence)).catch(() => {});
  ready.set(cubeType, next);
  return next;
};

// Another tab that starts takes the saved scramble, which may be the next one here too
globalThis.addEventListener?.("storage", async ({ key, oldValue, newValue }) => {
  if (key !== SAVED_KEY) {
    return;
  }
  const before = JSON.parse(oldValue) ?? {};
  const after = JSON.parse(newValue) ?? {};
  for (const [cubeType, next] of [...ready]) {
    const sequence = await next.catch(() => null);
    const isUsed = !after[cubeType] && sequence && String(before[cubeType]) === String(sequence);
    if (isUsed && ready.get(cubeType) === next) {
      prepare(cubeType);
    }
  }
});

// Starts on the first scramble before the page needs it
export const warmUp = (cubeType) => {
  if (!RANDOM_STATE_CUBES.has(cubeType)) {
    return;
  }
  // Also with a saved scramble: the file must be here before the network is gone
  ensureWorker();
  if (ready.has(cubeType)) {
    return;
  }
  const saved = readSaved()[cubeType];
  if (isSequence(saved) && !recovering) {
    ready.set(cubeType, Promise.resolve(saved));
  } else {
    prepare(cubeType);
  }
};

// Rejects when the worker cannot run; the caller then uses random moves
export const nextRandomState = async (cubeType) => {
  warmUp(cubeType);
  if (recovering) {
    throw new Error("The scramble worker is starting again");
  }
  const next = ready.get(cubeType);
  const sequence = await next;
  // Used up, so make another. Of several requests while it was being made only the last
  // one shows it, and one new scramble is enough.
  if (ready.get(cubeType) === next) {
    writeSaved(cubeType, null);
    prepare(cubeType);
  }
  return sequence;
};

// A scramble that ends in one training case
export const nextCaseScramble = async (type, caseId, color) => {
  try {
    const answer = ask(type, caseId, color);
    if (!recovering) {
      return await answer;
    }
    answer.catch(() => {});
    throw new Error("The scramble worker is starting again");
  } catch {
    // No worker: a short freeze is better than a scramble for another case
    const { caseScramble } = await import("../trainer/case-scramble.js");
    return caseScramble(type, caseId, color);
  }
};
