import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { readCsTimer, writeCsTimer } from "../src/js/cstimer.js";

// Just enough of IndexedDB for solve-db.js: a store with counting keys and one for
// settings. Transactions run one after another, each on a copy that replaces the records
// only when it succeeds.
let records;
let meta;
let nextKey;
let openFails;
let writeFails;
let closed;
let lastTransaction = Promise.resolve();
const runTransaction = (transaction, steps) => {
  const draft = new Map(records);
  draft.meta = new Map(meta);
  try {
    while (steps.length) {
      steps.shift()(draft);
    }
  } catch (error) {
    transaction.error = error;
    transaction.onabort?.();
    return;
  }
  // "when growing" is a full disk, which still takes deletes
  if (writeFails === "when growing" && draft.size > records.size) {
    transaction.error = new DOMException("full", "QuotaExceededError");
    transaction.onabort?.();
    return;
  }
  if (writeFails === true) {
    transaction.error = new Error("full");
    transaction.onabort?.();
    return;
  }
  records = draft;
  meta = draft.meta;
  transaction.oncomplete?.();
};
const fakeDb = {
  close: () => {},
  transaction: () => {
    if (closed) {
      throw new DOMException("closing", "InvalidStateError");
    }
    const steps = [];
    const request = (work) => {
      const pending = {};
      steps.push((draft) => {
        pending.result = work(draft);
        pending.onsuccess?.();
      });
      return pending;
    };
    const transaction = {
      objectStore: (name) =>
        name === "meta"
          ? {
              get: (key) => request((draft) => draft.meta.get(key)),
              put: (value, key) => request((draft) => draft.meta.set(key, structuredClone(value))),
              delete: (key) => request((draft) => draft.meta.delete(key)),
            }
          : {
              getAll: () => request((draft) => [...draft].sort(([a], [b]) => a - b).map(([, value]) => value)),
              clear: () => request((draft) => draft.clear()),
              add: (value) => request((draft) => draft.set((nextKey += 1), structuredClone(value))),
              put: (value, key) => request((draft) => draft.set(key, structuredClone(value))),
              delete: (key) => request((draft) => draft.delete(key)),
              index: () => ({
                getKey: (id) =>
                  request((draft) => [...draft].find(([, value]) => value.id === id)?.[0]),
              }),
            },
    };
    lastTransaction = lastTransaction.then(() => runTransaction(transaction, steps));
    return transaction;
  },
};
globalThis.indexedDB = {
  open: () => {
    if (openFails) {
      throw new Error("blocked");
    }
    const request = { result: fakeDb };
    closed = closed === "for good" ? closed : false;
    queueMicrotask(() => request.onsuccess());
    return request;
  },
};

let local;
let quota;
globalThis.localStorage = {
  getItem: (key) => local.get(key) ?? null,
  removeItem: (key) => local.delete(key),
  setItem: (key, value) => {
    const others = [...local].reduce((sum, [k, v]) => sum + (k === key ? 0 : v.length), 0);
    if (others + value.length > quota) {
      throw new DOMException("full", "QuotaExceededError");
    }
    local.set(key, value);
  },
};
let alerts;
globalThis.alert = (message) => alerts.push(message);
console.warn = () => {};
console.error = () => {};

let loads = 0;
// A page load: a new copy of the module, reading whatever is saved now
const load = async () => {
  loads += 1;
  const storage = await import(`../src/js/storage.js?load=${loads}`);
  await storage.loadSolves();
  return storage;
};
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));
const ids = (storage) => storage.getState().solves.map((solve) => solve.id);
const saved = () => [...records.values()].map((solve) => solve.id).reverse();
const solve = (id, extra) => ({
  id,
  timeMs: 9000,
  penalty: "ok",
  cubeType: "3x3",
  sessionId: "s",
  ...extra,
});
const oldSave = (solves) =>
  local.set(
    "rubiksCubeState",
    JSON.stringify({ settings: { sessionId: "s" }, sessions: [{ id: "s", name: "Main" }], solves })
  );

beforeEach(() => {
  records = new Map();
  meta = new Map();
  nextKey = 0;
  openFails = false;
  writeFails = false;
  closed = false;
  local = new Map();
  quota = Infinity;
  alerts = [];
});

test("old solves move to the database in order, and the old copy stays", async () => {
  oldSave([solve("c"), solve("b"), solve("a")]);
  const before = local.get("rubiksCubeState");
  assert.deepEqual(ids(await load()), ["c", "b", "a"]);
  assert.deepEqual(saved(), ["c", "b", "a"]);
  assert.equal(local.get("rubiksCubeState"), before);
});

test("solves, penalties and deletes are there after a reload", async () => {
  oldSave([solve("b"), solve("a")]);
  const first = await load();
  first.addSolve(solve("c"));
  first.updateSolvePenalty("b", "dnf");
  first.deleteSolve("a");
  await settled();
  const second = await load();
  assert.deepEqual(ids(second), ["c", "b"]);
  assert.equal(second.getState().solves[1].penalty, "dnf");
});

test("solves survive when only localStorage is cleared", async () => {
  oldSave([solve("a")]);
  const first = await load();
  first.addSolve(solve("b", { cubeType: "4x4", createdAt: "2026-01-01T00:00:00.000Z" }));
  await settled();
  local.clear();
  const second = await load();
  assert.deepEqual(ids(second), ["b", "a"]);
  assert.deepEqual(saved(), ["b", "a"]);
  // They must also be in a session that can be opened
  assert.deepEqual(
    second.getActiveSolves().map((s) => s.id),
    ["b"]
  );
  assert.deepEqual(
    second.getSessions().map((s) => s.id),
    ["s"]
  );
});

test("losing only the settings key keeps newer solves next to the old copy", async () => {
  oldSave([solve("a")]);
  const first = await load();
  first.addSolve(solve("b", { createdAt: "2026-01-01T00:00:00.000Z" }));
  await settled();
  local.delete("rubiksCubeSettings");
  assert.deepEqual(ids(await load()), ["b", "a"]);
  assert.deepEqual(saved(), ["b", "a"]);
});

test("a full localStorage still moves over, by giving up the old copy", async () => {
  const old = Array.from({ length: 50 }, (_, i) => solve(`a${i}`));
  oldSave(old);
  quota = local.get("rubiksCubeState").length + 10;
  const storage = await load();
  storage.addSolve(solve("b"));
  await settled();
  assert.equal(local.has("rubiksCubeState"), false);
  assert.deepEqual(ids(await load()), ["b", ...old.map((s) => s.id)]);
});

test("a database that will not open after the move is reported and nothing is lost", async () => {
  oldSave([solve("a")]);
  const first = await load();
  first.addSolve(solve("b"));
  await settled();
  const before = local.get("rubiksCubeState");
  openFails = true;
  const second = await load();
  assert.equal(alerts.length, 1);
  second.addSolve(solve("lost"));
  assert.equal(second.replaceState({ solves: [] }), false);
  assert.equal(local.get("rubiksCubeState"), before);
  openFails = false;
  assert.deepEqual(ids(await load()), ["b", "a"]);
});

test("without a database everything is saved the old way", async () => {
  openFails = true;
  oldSave([solve("a")]);
  const storage = await load();
  storage.addSolve(solve("b"));
  assert.deepEqual(ids(await load()), ["b", "a"]);
  assert.equal(alerts.length, 0);
});

test("an import that the database refuses changes nothing", async () => {
  oldSave([solve("a")]);
  const storage = await load();
  writeFails = true;
  assert.equal(await storage.replaceState({ solves: [solve("x")] }), false);
  writeFails = false;
  assert.deepEqual(ids(storage), ["a"]);
  assert.deepEqual(ids(await load()), ["a"]);
});

const session = (name, ...solves) => ({
  name,
  solves: solves.map(([timeMs, createdAt]) => ({
    timeMs,
    createdAt,
    penalty: "ok",
    cubeType: "3x3",
    scramble: "R U",
  })),
});

test("two tabs that move the old solves at the same time do not double them", async () => {
  oldSave([solve("b"), solve("a")]);
  const [one, two] = await Promise.all([load(), load()]);
  assert.deepEqual(saved(), ["b", "a"]);
  assert.deepEqual([ids(one), ids(two)], [["b", "a"], ["b", "a"]]);
  one.addSolve(solve("c"));
  await settled();
  assert.deepEqual(saved(), ["c", "b", "a"]);
});

test("a trip through csTimer brings no solve twice", async () => {
  const createdAt = "2026-01-01T10:00:00.789Z";
  oldSave([
    solve("a", { createdAt, scramble: "R U" }),
    solve("b", { createdAt, scramble: "R2", cubeType: "7x7" }),
    solve("c", { createdAt, scramble: "F2", cubeType: "PLL", caseId: "T" }),
  ]);
  const storage = await load();
  const file = JSON.parse(JSON.stringify(writeCsTimer(storage.getState())));
  assert.equal((await storage.addImportedSessions(readCsTimer(file).sessions)).added, 0);
  file.session2.push([[0, 99000], "U2", "", 1800000000]);
  assert.equal((await storage.addImportedSessions(readCsTimer(file).sessions)).added, 1);
  assert.equal(storage.getSessions().length, 1);
});

test("old csTimer solves without a date do not come twice after a move", async () => {
  const storage = await load();
  const file = (count) => [
    {
      name: "Old",
      solves: Array.from({ length: count }, (_, i) =>
        solve(`x${i}`, { timeMs: 9000 + i, scramble: `R U${"'".repeat(i % 2)} F${i}`, createdAt: "" })
      ),
    },
  ];
  assert.equal((await storage.addImportedSessions(file(5))).added, 5);
  const ids = storage.getState().solves.slice(0, 2).map(({ id }) => id);
  storage.moveSolves(ids, storage.getSessions()[0].id);
  await settled();
  assert.equal((await storage.addImportedSessions(file(5))).added, 0);
  assert.equal((await storage.addImportedSessions(file(7))).added, 2);
});

test("a first import keeps a solve that another tab saved meanwhile", async () => {
  const storage = await load();
  records.set((nextKey += 1), solve("other-tab"));
  assert.equal(await storage.replaceState({ solves: [solve("x")] }), true);
  assert.deepEqual([...saved()].sort(), ["other-tab", "x"]);
  assert.equal((await load()).getState().solves.length, 2);
});

test("a csTimer session of 200,000 solves gets as far as the database", async () => {
  const storage = await load();
  const solves = Array.from({ length: 200_000 }, (_, i) =>
    solve(`x${i}`, { createdAt: new Date(1.6e12 + i * 1000).toISOString(), scramble: "" })
  );
  // The one made up here is too slow to take them
  closed = "for good";
  assert.equal(await storage.addImportedSessions([{ name: "Big", solves }]), null);
});

test("own algorithms are written again after a tab of an older version saved without them", async () => {
  let changed;
  globalThis.addEventListener = (_name, listener) => {
    changed = listener;
  };
  const storage = await load();
  storage.onExternalChange(() => {});
  delete globalThis.addEventListener;
  storage.updateSettings({ algorithms: { "PLL T": "R U" } });
  const head = JSON.parse(local.get("rubiksCubeSettings"));
  delete head.settings.algorithms;
  local.set("rubiksCubeSettings", JSON.stringify(head));
  await changed({ key: "rubiksCubeSettings" });
  assert.deepEqual((await load()).getState().settings.algorithms, { "PLL T": "R U" });
});

test("a solve in one tab leaves a setting from another tab alone", async () => {
  oldSave([solve("a")]);
  const [one, two] = [await load(), await load()];
  one.updateSettings({ precision: 2, skippedCases: ["PLL T"] });
  two.updateSettings({ cubeType: "4x4" });
  two.addSolve(solve("b", { cubeType: "4x4" }));
  await settled();
  const { settings } = (await load()).getState();
  assert.deepEqual(
    [settings.precision, settings.skippedCases, settings.cubeType],
    [2, ["PLL T"], "4x4"]
  );
});

test("an import brings its settings, also one that another tab changed", async () => {
  const one = await load();
  const two = await load();
  one.updateSettings({ precision: 2 });
  const { settings } = two.getState();
  assert.equal(await two.replaceState({ settings, solves: [solve("x")] }), true);
  assert.equal((await load()).getState().settings.precision, 3);
});

test("a csTimer import keeps a solve that another tab saved meanwhile", async () => {
  oldSave([solve("a")]);
  const storage = await load();
  records.set((nextKey += 1), solve("other-tab"));
  const result = await storage.addImportedSessions([
    session("OH", [9000, "2020-01-01T00:00:00.000Z"]),
  ]);
  assert.deepEqual(result, { added: 1, overLimit: 0 });
  assert.ok(saved().includes("other-tab"));
  assert.equal(records.size, 3);
});

test("older solves from an import still come after newer ones on the next visit", async () => {
  oldSave([solve("a", { createdAt: "2026-01-01T00:00:00.000Z" })]);
  const first = await load();
  await first.addImportedSessions([session("OH", [9000, "2020-01-01T00:00:00.000Z"])]);
  const second = await load();
  assert.deepEqual(
    second.getState().solves.map((s) => s.createdAt.slice(0, 4)),
    ["2026", "2020"]
  );
});

test("two csTimer sessions that share a solve stay two sessions", async () => {
  const storage = await load();
  const shared = [9000, "2020-01-01T00:00:00.000Z"];
  const file = [session("A", shared), session("B", shared, [8000, "2020-01-02T00:00:00.000Z"])];
  assert.equal((await storage.addImportedSessions(file)).added, 3);
  assert.deepEqual(
    storage
      .getSessions()
      .slice(1)
      .map((s) => s.name),
    ["A", "B"]
  );
  assert.equal((await storage.addImportedSessions(file)).added, 0);
});

test("an import cut off before the settings were saved is finished on the next visit", async () => {
  oldSave([solve("a")]);
  const first = await load();
  const before = new Map(local);
  await first.replaceState({
    sessions: [{ id: "new", name: "New" }],
    solves: [solve("x", { sessionId: "new" })],
  });
  await settled();
  // As if the page closed right after the database was done
  local = before;
  meta.set("head", { settings: { sessionId: "new" }, sessions: [{ id: "new", name: "New" }] });
  const second = await load();
  assert.deepEqual(
    second.getActiveSolves().map((s) => s.id),
    ["x"]
  );
  assert.deepEqual(
    second.getSessions().map((s) => s.name),
    ["New"]
  );
  await settled();
  assert.equal(meta.size, 0);
  assert.equal(JSON.parse(local.get("rubiksCubeSettings")).sessions[0].name, "New");
});

test("solves of a session that is gone get a session of their own", async () => {
  oldSave([solve("a")]);
  await load();
  records.set((nextKey += 1), solve("orphan", { sessionId: "gone" }));
  const storage = await load();
  assert.deepEqual(
    storage.getSessions().map((s) => s.name),
    ["Main", "Recovered 1"]
  );
  assert.equal(storage.getState().settings.sessionId, "s");
});

test("a session that another tab deleted cannot be picked", async () => {
  const storage = await load();
  const { sessionId } = storage.getState().settings;
  storage.setActiveSession("deleted");
  assert.equal(storage.getState().settings.sessionId, sessionId);
});

test("a solve is saved after the browser closed the database", async () => {
  const storage = await load();
  closed = true;
  storage.addSolve(solve("a"));
  storage.updateSolvePenalty("a", "dnf");
  await settled();
  assert.deepEqual([...records.values()].map(({ id, penalty }) => id + penalty), ["adnf"]);
  assert.equal(alerts.length, 0);
});

test("a database that stays closed says to export and reload", async () => {
  const storage = await load();
  closed = "for good";
  storage.addSolve(solve("a"));
  await settled();
  assert.equal(alerts.length, 1);
  assert.match(alerts[0], /reload/);
});

test("solves the old version saved after the move are added once", async () => {
  oldSave([solve("a", { createdAt: "2026-01-01T00:00:00.000Z" })]);
  const first = await load();
  first.deleteSolve("a");
  await settled();
  const later = new Date(Date.now() + 60000).toISOString();
  oldSave([solve("late", { createdAt: later }), solve("a", { createdAt: "2026-01-01T00:00:00.000Z" })]);
  const second = await load();
  assert.deepEqual(ids(second), ["late"]);
  await settled();
  const third = await load();
  assert.deepEqual(ids(third), ["late"]);
  third.deleteSolve("late");
  await settled();
  assert.deepEqual(ids(await load()), []);
});

test("importing an export of this app adds only what is missing", async () => {
  oldSave([solve("b", { createdAt: "2026-01-02" }), solve("a", { createdAt: "2026-01-01" })]);
  const storage = await load();
  const file = {
    settings: { sessionId: "p", theme: "light" },
    sessions: [{ id: "p", name: "Main" }],
    solves: [
      solve("c", { sessionId: "p", createdAt: "2026-01-03" }),
      solve("b", { sessionId: "p", createdAt: "2026-01-02" }),
    ],
  };
  assert.equal(await storage.addFromExport(file), 1);
  assert.equal(await storage.addFromExport(file), 0);
  assert.deepEqual(storage.getActiveSolves().map(({ id }) => id), ["c", "b", "a"]);
  assert.equal(storage.getState().settings.theme, "dark");
  assert.deepEqual(ids(await load()), ["c", "b", "a"]);
});

test("importing an export brings sessions that are not here", async () => {
  oldSave([solve("a")]);
  const storage = await load();
  const file = { sessions: [{ id: "oh", name: "One hand" }], solves: [solve("b", { sessionId: "oh" })] };
  assert.equal(await storage.addFromExport(file), 1);
  assert.deepEqual(storage.getSessions().map(({ name }) => name), ["Main", "One hand"]);
  assert.equal(storage.getActiveSolves().length, 1);
});

test("an export that cannot be saved changes nothing", async () => {
  oldSave([solve("a")]);
  const storage = await load();
  writeFails = true;
  assert.equal(await storage.addFromExport({ solves: [solve("b")] }), null);
  assert.deepEqual(ids(storage), ["a"]);
});

test("a delete that is taken back keeps its place after a reload, also without dates", async () => {
  oldSave([solve("c"), solve("b"), solve("a")]);
  const storage = await load();
  const undo = storage.deleteSolve("b");
  assert.deepEqual(ids(storage), ["c", "a"]);
  storage.addSolve(solve("d"));
  undo();
  assert.deepEqual(ids(storage), ["d", "c", "b", "a"]);
  await settled();
  assert.deepEqual(ids(await load()), ["d", "c", "b", "a"]);
});

test("a file with the wrong kinds of values cannot break the history", async () => {
  const storage = await load();
  const { solves } = storage.mergeState({
    solves: [
      { id: "a", timeMs: 1, scramble: 5, createdAt: 7, comment: {}, penalty: "ok" },
      { id: "b", timeMs: 1, cubeType: "pyraminx" },
      { id: "c", timeMs: 1, cubeType: ["3x3"] },
    ],
  });
  // A cube from a newer version stays, so an older one cannot delete its solves
  assert.deepEqual(solves.map(({ id }) => id), ["a", "b"]);
  assert.deepEqual([solves[0].scramble, solves[0].createdAt, solves[0].comment], ["", "", ""]);
});

test("solves move to another session and keep their order, also after a reload", async () => {
  oldSave([solve("c"), solve("b"), solve("a")]);
  const storage = await load();
  storage.moveSolves(["c", "a"], "other");
  storage.updateState((state) => ({
    ...state,
    sessions: [...state.sessions, { id: "other", name: "Other" }],
  }));
  await settled();
  const { solves } = (await load()).getState();
  assert.deepEqual(solves.map(({ id, sessionId }) => id + ":" + sessionId), ["c:other", "b:s", "a:other"]);
});

test("before an import every new solve is counted, also those without a session", async () => {
  oldSave([solve("a")]);
  const storage = await load();
  const { fresh, joins } = storage.newInExport({
    sessions: [{ id: "x", name: "Feet" }, { id: "y", name: "Feet" }, { id: "z", name: "Main" }],
    solves: [
      solve("b", { sessionId: "x" }),
      solve("c", { sessionId: "y" }),
      solve("d", { sessionId: "z" }),
      solve("e", { sessionId: "gone" }),
    ],
  });
  assert.equal(fresh.length, 4);
  assert.deepEqual(joins, [
    { name: "Feet", count: 2, into: undefined },
    { name: "Main", count: 1, into: "Main" },
    { name: "Without a session", count: 1, into: undefined },
  ]);
});

test("the browser is asked once a week to keep the data, from 50 solves on", async (t) => {
  let asked = 0;
  // Node 20 has no navigator
  const real = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { storage: { persist: async () => (asked += 1) } },
  });
  t.after(() => {
    delete globalThis.navigator;
    if (real) {
      Object.defineProperty(globalThis, "navigator", real);
    }
  });
  const many = (count, name) => Array.from({ length: count }, (_, i) => solve(`${name}${i}`));

  let storage = await load();
  many(49, "a").forEach(storage.addSolve);
  assert.equal(asked, 0);
  many(11, "b").forEach(storage.addSolve);
  assert.equal(asked, 1);
  await settled();

  // Visits after that, with more than 50 from the start
  const now = Date.now();
  const visitAfter = async (days, name) => {
    t.mock.method(Date, "now", () => now + days * 24 * 60 * 60 * 1000);
    storage = await load();
    many(10, name).forEach(storage.addSolve);
    await settled();
  };
  await visitAfter(6, "c");
  assert.equal(asked, 1);
  await visitAfter(8, "d");
  assert.equal(asked, 2);
  await visitAfter(9, "e");
  assert.equal(asked, 2);
});

test("a session is named after one that has new solves", async () => {
  oldSave([solve("a")]);
  const storage = await load();
  const { joins } = storage.newInExport({
    sessions: [{ id: "s", name: "Renamed there" }, { id: "x", name: "Main" }],
    solves: [solve("a"), solve("b", { sessionId: "x" })],
  });
  assert.deepEqual(joins, [{ name: "Main", count: 1, into: "Main" }]);
});

test("the same csTimer file on two devices does not double when one is added to the other", async () => {
  const file = {
    session1: [
      [[0, 10000], "R U", "", 1700000000],
      [[0, 11000], "F2 D", "", 1700000100],
    ],
    properties: {},
  };
  const phone = await load();
  await phone.addImportedSessions(readCsTimer(file).sessions);
  const { sessions, solves } = phone.getState();
  records = new Map();
  meta = new Map();
  local = new Map();
  const laptop = await load();
  await laptop.addImportedSessions(readCsTimer(file).sessions);
  assert.equal(laptop.getState().solves.length, 2);
  assert.equal(await laptop.addFromExport({ sessions, solves }), 0);
  assert.equal(laptop.getState().solves.length, 2);
  // One made on the phone since then does come along
  const made = solve("new", { sessionId: sessions[0].id, createdAt: "2026-01-05T10:00:00.000Z" });
  assert.equal(await laptop.addFromExport({ sessions, solves: [made, ...solves] }), 1);
});

test("undated solves of the same csTimer file do not double either", async () => {
  const undated = { createdAt: "", scramble: "R U F2" };
  oldSave([solve("a", undated)]);
  const storage = await load();
  const file = { sessions: [{ id: "s", name: "Main" }], solves: [solve("other", undated)] };
  assert.equal(await storage.addFromExport(file), 0);
  // Without a date or a scramble there is no telling
  const bare = { sessions: file.sessions, solves: [solve("b", { createdAt: "", scramble: "" })] };
  assert.equal(await storage.addFromExport(bare), 1);
});

test("doubles on another device do not come along", async () => {
  const twin = { createdAt: "2026-01-05T10:00:00.000Z", scramble: "R U F2" };
  oldSave([solve("a", twin)]);
  const storage = await load();
  const theirs = { sessions: [{ id: "s", name: "Main" }], solves: [solve("a", twin), solve("b", twin)] };
  assert.equal(await storage.addFromExport(theirs), 0);
});

test("solves made while the database was away are saved once it is back", async () => {
  const storage = await load();
  storage.addSolve(solve("a", { createdAt: "2026-01-01T00:00:01.000Z" }));
  await settled();
  writeFails = true;
  openFails = true;
  storage.addSolve(solve("b", { createdAt: "2026-01-01T00:00:02.000Z" }));
  storage.addSolve(solve("c", { createdAt: "2026-01-01T00:00:03.000Z" }));
  storage.updateSolvePenalty("b", "plus2");
  await settled();
  assert.equal(alerts.length, 1);
  assert.deepEqual(saved(), ["a"]);
  writeFails = false;
  openFails = false;
  storage.addSolve(solve("d", { createdAt: "2026-01-01T00:00:04.000Z" }));
  await settled();
  assert.deepEqual(saved(), ["d", "c", "b", "a"]);
  const again = await load();
  assert.deepEqual(ids(again), ["d", "c", "b", "a"]);
  assert.equal(again.getState().solves[2].penalty, "plus2");
});

test("a solve that does not fit on a full disk does not hold up later changes", async () => {
  const storage = await load();
  storage.addSolve(solve("a"));
  await settled();
  writeFails = "when growing";
  storage.addSolve(solve("b"));
  await settled();
  assert.equal(alerts.length, 1);
  storage.deleteSolve("a");
  await settled();
  assert.deepEqual(saved(), []);
});

test("news from another tab keeps the solves that could not be saved yet", async () => {
  let changed;
  globalThis.addEventListener = (_name, listener) => {
    changed = listener;
  };
  const storage = await load();
  storage.onExternalChange(() => {});
  delete globalThis.addEventListener;
  writeFails = true;
  openFails = true;
  storage.addSolve(solve("mine", { createdAt: "2026-01-01T00:00:01.000Z" }));
  await settled();
  writeFails = false;
  openFails = false;
  records.set((nextKey += 1), solve("theirs", { createdAt: "2026-01-01T00:00:02.000Z" }));
  await changed({ key: "rubiksCubeSolvesChanged" });
  assert.deepEqual(ids(storage), ["theirs", "mine"]);
  assert.deepEqual([...saved()].sort(), ["mine", "theirs"]);
});

test("a solve made while an import replaces everything is kept", async () => {
  const storage = await load();
  storage.addSolve(solve("old"));
  await settled();
  const replaced = storage.replaceState({ solves: [solve("x")] });
  storage.addSolve(solve("new"));
  await replaced;
  await settled();
  assert.deepEqual(saved(), ["new", "x"]);
});

test("a change that a fresh database refuses too does not hold up the others", async () => {
  const storage = await load();
  storage.addSolve(solve("a"));
  await settled();
  storage.addSolve(solve("odd", { comment: () => {} }));
  await settled();
  storage.addSolve(solve("b"));
  storage.deleteSolve("a");
  await settled();
  assert.deepEqual(saved(), ["b"]);
});

test("a solve that is in the database already is not added again", async () => {
  const storage = await load();
  writeFails = true;
  openFails = true;
  storage.addSolve(solve("a"));
  await settled();
  // Another tab imported the export this tab asked for
  records.set((nextKey += 1), solve("a"));
  writeFails = false;
  openFails = false;
  storage.addSolve(solve("b"));
  await settled();
  assert.deepEqual(saved(), ["b", "a"]);
});

test("the last solve is saved without another one, and other tabs hear of it", async (t) => {
  const realTimeout = setTimeout;
  const wait = () => new Promise((resolve) => realTimeout(resolve, 20));
  const storage = await load();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  writeFails = true;
  openFails = true;
  storage.addSolve(solve("a"));
  await wait();
  t.mock.timers.tick(5000);
  await wait();
  assert.deepEqual(saved(), []);
  writeFails = false;
  openFails = false;
  local.delete("rubiksCubeSolvesChanged");
  t.mock.timers.tick(5000);
  await wait();
  assert.deepEqual(saved(), ["a"]);
  assert.ok(local.has("rubiksCubeSolvesChanged"));
});
