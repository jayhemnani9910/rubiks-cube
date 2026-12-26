import { addSolveCapped, createId } from "./utils.js";
import { CROSS_COLORS } from "./cross.js";
import { CUBE_CONFIG } from "./cubes.js";
import {
  forgetHead,
  importSolves,
  insertSolve,
  newestFirst,
  openSolveDb,
  putBackSolve,
  readDb,
  removeSolves,
  updateSolves,
} from "./solve-db.js";

// Everything in one, where older versions saved. Still used when there is no IndexedDB.
// After the move to IndexedDB it stays behind, untouched, as a backup.
const STORAGE_KEY = "rubiksCubeState";
// Settings, sessions and tutorial, once the solves live in IndexedDB
const HEAD_KEY = "rubiksCubeSettings";
// Written after each change to the solves, so other tabs hear about it
const CHANGED_KEY = "rubiksCubeSolvesChanged";

const DEFAULT_STATE = {
  settings: {
    cubeType: "3x3",
    sessionId: null,
    theme: "dark",
    inspectionEnabled: true,
    soundEnabled: false,
    hideTime: false,
    precision: 3,
    entryMode: "timer",
    skippedCases: [],
    // The user's own, by cube type and case: "PLL T"
    algorithms: {},
    crossColor: "White",
    lastExportAt: null,
  },
  tutorial: {
    completed: {},
    lastLessonId: null,
    onboardingSeen: false,
  },
  sessions: [],
  solves: [],
};

const createDefaultSession = (id) => ({
  id,
  name: "Session 1",
  createdAt: new Date().toISOString(),
});

const cubeOf = (solve) => solve.cubeType ?? "3x3";

const PENALTIES = new Set(["ok", "plus2", "dnf"]);

// Old saves and imported files can hold anything; keep only solves the stats can use
const isUsableSolve = (solve) =>
  solve !== null &&
  typeof solve === "object" &&
  Number.isFinite(solve.timeMs) &&
  solve.timeMs >= 0 &&
  // One this version does not know is kept, though not shown
  typeof cubeOf(solve) === "string";

const textOf = (value) => (typeof value === "string" ? value : "");

export const mergeState = (state) => {
  const settings = {
    ...DEFAULT_STATE.settings,
    ...(state?.settings ?? {}),
  };
  // Left over from the removed custom theme
  delete settings.customTheme;
  // A bad saved or imported cubeType breaks the cube on every load
  if (!Object.hasOwn(CUBE_CONFIG, settings.cubeType)) {
    settings.cubeType = DEFAULT_STATE.settings.cubeType;
  }
  // Any other precision throws in toFixed and breaks every load
  if (settings.precision !== 2 && settings.precision !== 3) {
    settings.precision = DEFAULT_STATE.settings.precision;
  }
  // Only dark and light exist now; the old "custom" theme becomes dark
  if (settings.theme !== "dark" && settings.theme !== "light") {
    settings.theme = DEFAULT_STATE.settings.theme;
  }
  if (!["timer", "typing", "stackmat"].includes(settings.entryMode)) {
    settings.entryMode = DEFAULT_STATE.settings.entryMode;
  }
  if (!CROSS_COLORS.includes(settings.crossColor)) {
    settings.crossColor = DEFAULT_STATE.settings.crossColor;
  }
  if (!Array.isArray(settings.skippedCases)) {
    settings.skippedCases = [];
  }
  const { algorithms } = settings;
  settings.algorithms = Object.fromEntries(
    Object.entries(typeof algorithms === "object" && algorithms ? algorithms : {})
      .map(([key, alg]) => [key, textOf(alg).trim().slice(0, 120)])
      .filter(([, alg]) => alg)
  );
  const tutorial = {
    ...DEFAULT_STATE.tutorial,
    ...(state?.tutorial ?? {}),
  };

  const incomingSessions = Array.isArray(state?.sessions)
    ? state.sessions.filter((session) => session?.id)
    : [];
  const fallbackSessionId =
    settings.sessionId ?? incomingSessions[0]?.id ?? createId();
  const sessions = incomingSessions.length
    ? incomingSessions
    : [createDefaultSession(fallbackSessionId)];
  const sessionIds = new Set(sessions.map((session) => session.id));
  const activeSessionId = sessionIds.has(settings.sessionId)
    ? settings.sessionId
    : sessions[0].id;

  const solves = Array.isArray(state?.solves) ? state.solves : [];
  // Delete works by id, so every solve needs its own string id
  const seenIds = new Set();
  const normalizedSolves = solves.filter(isUsableSolve).map((solve) => {
    const id = typeof solve.id === "string" && !seenIds.has(solve.id) ? solve.id : createId();
    seenIds.add(id);
    return {
      ...solve,
      id,
      scramble: textOf(solve.scramble),
      createdAt: textOf(solve.createdAt),
      ...(solve.comment !== undefined && { comment: textOf(solve.comment) }),
      penalty: PENALTIES.has(solve.penalty) ? solve.penalty : "ok",
      sessionId: solve.sessionId ?? activeSessionId,
    };
  });

  return {
    ...DEFAULT_STATE,
    ...state,
    settings: {
      ...settings,
      sessionId: activeSessionId,
    },
    tutorial,
    sessions,
    solves: normalizedSolves,
  };
};

const readKey = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch (error) {
    // Storage can be blocked (privacy settings, sandboxed iframes) or hold bad data
    console.warn("Failed to read saved state, resetting.", error);
    return null;
  }
};

const loadedAt = new Date().toISOString();
let cachedState = mergeState(readKey(HEAD_KEY) ?? readKey(STORAGE_KEY) ?? {});

// null until loadSolves() has opened it, and for good when the browser has none
let db = null;
// The solves are in IndexedDB but it will not open
let solvesMissing = false;
// Counts changes made in this tab
let changes = 0;

export const getState = () => cachedState;

const isFull = (error) => error?.name === "QuotaExceededError";

// Changes to solves that are not in the database yet, oldest first
const unsaved = [];

// Saves them up to and with `last`. One that a full disk or a fresh database refuses is
// dropped: it would hold up the later ones, also a delete that makes room.
const saveUnsaved = async (last, isFresh) => {
  let refused = null;
  while (unsaved.includes(last)) {
    try {
      await unsaved[0](db);
    } catch (error) {
      if (!isFresh && !isFull(error)) {
        throw error;
      }
      refused = error ?? new Error("The change was not saved");
    }
    unsaved.shift();
  }
  if (refused) {
    throw refused;
  }
};

// Writes run one after another. Browsers can close a database under an open page, mostly
// on phones; then open it again and repeat. A write that failed has saved nothing, and
// runs again before the next use.
let lastWrite = Promise.resolve();
const useDb = (work) => {
  // Later changes wait for their turn: an import that replaces everything would wipe them
  const last = unsaved.at(-1);
  const run = lastWrite
    .then(() => saveUnsaved(last))
    .then(() => work?.(db))
    .catch(async (error) => {
      // A full disk stays full
      if (isFull(error)) {
        throw error;
      }
      const reopened = await openSolveDb().catch(() => {
        throw error;
      });
      db.close();
      db = reopened;
      await saveUnsaved(last, true);
      return work?.(db);
    });
  lastWrite = run.catch(() => {});
  return run;
};

const headOf = (state) => {
  const head = { ...state };
  delete head.solves;
  return head;
};

const ASKED_KEY = "rubiksCubeAskedToKeep";
const WEEK = 7 * 24 * 60 * 60 * 1000;

// Asks the browser not to clear the data when space runs low
let askedToKeepData = false;
const askToKeepData = () => {
  if (askedToKeepData) {
    return;
  }
  askedToKeepData = true;
  // It may have said no the last time, but Firefox shows a question for it
  try {
    if (Math.abs(Date.now() - Number(localStorage.getItem(ASKED_KEY))) < WEEK) {
      return;
    }
    localStorage.setItem(ASKED_KEY, Date.now());
  } catch {
    // Not remembered: once a visit
  }
  globalThis.navigator?.storage?.persist?.().catch(() => {});
};

// Solves whose session is not known, because localStorage was cleared or a delete was
// cut short: put them in a session that can be opened
const withRecoveredSessions = (state) => {
  const known = new Set(state.sessions.map((session) => session.id));
  const used = new Set(state.solves.map((solve) => solve.sessionId));
  const lost = [...used].filter((id) => !known.has(id));
  if (!lost.length) {
    return state;
  }
  const recovered = lost.map((id, i) => ({
    id,
    name: `Recovered ${i + 1}`,
    createdAt: new Date().toISOString(),
  }));
  if (state.sessions.some((session) => used.has(session.id))) {
    return { ...state, sessions: [...state.sessions, ...recovered] };
  }
  // Nothing else to show, so open the newest of them
  const newest =
    state.solves.find((solve) => Object.hasOwn(CUBE_CONFIG, cubeOf(solve))) ?? state.solves[0];
  return mergeState({
    ...state,
    sessions: recovered,
    settings: { ...state.settings, sessionId: newest.sessionId, cubeType: cubeOf(newest) },
  });
};

const saveFirstHead = (state) => {
  const head = JSON.stringify(headOf(state));
  try {
    localStorage.setItem(HEAD_KEY, head);
  } catch {
    // Full: the solves are safely copied by now, so the old copy can make room
    const old = localStorage.getItem(STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);
    try {
      localStorage.setItem(HEAD_KEY, head);
    } catch (error) {
      if (old !== null) {
        localStorage.setItem(STORAGE_KEY, old);
      }
      throw error;
    }
  }
};

// First visit since solves moved to the database, or localStorage was cleared since.
// Solves already in the database always stay.
const moveIntoDb = async (opened, stored) => {
  const ids = new Set(stored.map((solve) => solve.id));
  const missing = cachedState.solves.filter((solve) => !ids.has(solve.id));
  const solves = [...stored, ...missing].sort(newestFirst);
  const state = withRecoveredSessions(mergeState({ ...cachedState, solves, movedAt: loadedAt }));
  if (missing.length) {
    await importSolves(opened, missing, headOf(state), { replace: false });
    const copied = new Set((await readDb(opened)).solves.map((solve) => solve.id));
    if (!missing.every((solve) => copied.has(solve.id))) {
      throw new Error("Not every solve was copied");
    }
  }
  saveFirstHead(state);
  await forgetHead(opened);
  return state;
};

// A tab still on the old version, or that version put back for a while, saves to the old
// key. Take the solves made there since the move, once.
const takeLateSolves = async (state) => {
  const old = readKey(STORAGE_KEY);
  const known = new Set(state.solves.map((solve) => solve.id));
  const late = (old?.solves ?? []).filter(
    (solve) => solve?.createdAt > state.movedAt && !known.has(solve.id)
  );
  if (!late.length) {
    return state;
  }
  const { solves } = mergeState({ ...state, solves: late });
  const used = new Set(solves.map((solve) => solve.sessionId));
  const here = new Set(state.sessions.map((session) => session.id));
  const sessions = (old.sessions ?? []).filter(({ id }) => used.has(id) && !here.has(id));
  const next = withRecoveredSessions({
    ...state,
    // Past the newest one, so a deleted solve does not come back if the clock was off
    movedAt: late.reduce((last, { createdAt }) => (createdAt > last ? createdAt : last), loadedAt),
    sessions: [...state.sessions, ...sessions],
    solves: [...solves, ...state.solves].sort(newestFirst),
  });
  return (await importIntoDb(next, solves, { replace: false })) ? next : state;
};

// Opens the solve database, and moves the solves of older versions into it
export const loadSolves = async () => {
  const moved = readKey(HEAD_KEY) !== null;
  let opened = null;
  try {
    opened = await openSolveDb();
    const { solves, head } = await readDb(opened);
    if (moved) {
      cachedState = withRecoveredSessions(mergeState({ ...cachedState, ...head, solves }));
      db = opened;
      if (head) {
        finishImport();
      }
      cachedState = await takeLateSolves(cachedState);
    } else {
      cachedState = await moveIntoDb(opened, solves);
      db = opened;
    }
  } catch (error) {
    console.warn("The solve database is not available.", error);
    opened?.close();
    if (moved) {
      solvesMissing = true;
      globalThis.alert?.(
        "Your saved solves could not be opened. They are not deleted: close other tabs of this timer and reload. New solves are not saved until then."
      );
    }
  }
};

// Another open tab saved; take its data so the next save here does not overwrite it
export const onExternalChange = (callback) => {
  globalThis.addEventListener?.("storage", async ({ key }) => {
    // Each tab keeps its own cube, session and looks. The rest comes across, or the next save
    // here would undo it.
    const take = (state) => {
      const {
        // A tab still on an older version saves none
        algorithms = cachedState.settings.algorithms,
        skippedCases,
        lastExportAt = null,
      } = state?.settings ?? {};
      cachedState = mergeState({
        ...state,
        settings: { ...cachedState.settings, algorithms, skippedCases, lastExportAt },
      });
      savedSettings = cachedState.settings;
      if (state?.settings && !state.settings.algorithms && Object.keys(algorithms).length) {
        // Or they are gone on the next reload
        saveState({ warn: false });
      }
      callback();
    };
    if (!db) {
      if (key === STORAGE_KEY) {
        take(readKey(STORAGE_KEY));
      }
      return;
    }
    if (key !== HEAD_KEY && key !== CHANGED_KEY) {
      return;
    }
    let solves = cachedState.solves;
    if (key === CHANGED_KEY) {
      let before;
      do {
        // A solve made here while reading would be missing from what was read
        before = changes;
        try {
          ({ solves } = await useDb(readDb));
        } catch (error) {
          console.warn("Could not read what another tab saved.", error);
          return;
        }
      } while (before !== changes);
    }
    take({ ...readKey(HEAD_KEY), solves });
  });
};

// Each tab has its own copy of the settings. Only what changed here since the last save is
// written, or a solve in this tab would undo a setting made in another one.
let savedSettings = cachedState.settings;
const headToSave = () => {
  const head = headOf(cachedState);
  const isChanged = ([key, value]) => JSON.stringify(value) !== JSON.stringify(savedSettings[key]);
  const changed = Object.fromEntries(Object.entries(head.settings).filter(isChanged));
  return { ...head, settings: { ...head.settings, ...readKey(HEAD_KEY)?.settings, ...changed } };
};

let warnedSaveFailed = false;

const saveFailed = (error, warn = true) => {
  console.error("Failed to save state:", error);
  // Never delete solves to make room; tell the user once so they can export
  if (warn && !warnedSaveFailed) {
    warnedSaveFailed = true;
    globalThis.alert?.(
      error?.name === "InvalidStateError"
        ? "The browser closed its storage, so new solves are not being saved. Export your data from Settings, then reload this page."
        : "Browser storage is full or blocked, so new solves are not being saved. Export your data from Settings to keep it."
    );
  }
};

// Returns whether the data reached storage. With a database this is everything but the solves.
const saveState = ({ warn = true } = {}) => {
  try {
    if (db || solvesMissing) {
      localStorage.setItem(HEAD_KEY, JSON.stringify(headToSave()));
      savedSettings = cachedState.settings;
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cachedState));
    }
    return true;
  } catch (error) {
    saveFailed(error, warn);
    return false;
  }
};

const tellOtherTabs = () => {
  try {
    localStorage.setItem(CHANGED_KEY, createId());
  } catch {
    // They catch up on their next reload
  }
};

// The solves of an import are in; now localStorage gets the settings and sessions
const finishImport = () => {
  if (saveState({ warn: false })) {
    useDb(forgetHead).catch(() => {});
  }
  tellOtherTabs();
};

const importIntoDb = async (state, solves, options) => {
  try {
    await useDb((solveDb) => importSolves(solveDb, solves, headOf(state), options));
  } catch (error) {
    saveFailed(error, false);
    return false;
  }
  cachedState = state;
  changes += 1;
  finishImport();
  askToKeepData();
  return true;
};

// Replaces everything with imported data. Nothing changes if it cannot be saved.
// Answers with a promise when the solves go to the database.
export const replaceState = (state) => {
  const next = mergeState({ ...state, movedAt: cachedState.movedAt });
  if (solvesMissing) {
    return false;
  }
  if (db) {
    // All settings of the file count, not only those that differ from the ones here
    savedSettings = {};
    // With none here there is nothing to replace, but another tab may just have saved one
    return importIntoDb(next, next.solves, { replace: cachedState.solves.length > 0 });
  }
  const previous = cachedState;
  cachedState = next;
  if (!saveState({ warn: false })) {
    cachedState = previous;
    return false;
  }
  return true;
};

// The solves in an export of another copy of this app that are not here yet, and where they
// go. A session with the same name counts as the same one.
export const newInExport = (data) => {
  const theirs = mergeState(data);
  const mine = cachedState;
  const known = new Set(mine.solves.map((solve) => solve.id));
  // Both may have read the same csTimer file, which gave the solves other ids
  const everywhere = knownKeys(mine.solves);
  const fresh = theirs.solves.filter(
    (solve) => !known.has(solve.id) && !everywhere.has(solveKey(solve))
  );
  const used = new Set(fresh.map((solve) => solve.sessionId));
  const sessions = [...mine.sessions];
  const place = new Map();
  theirs.sessions
    .filter(({ id }) => used.has(id))
    .forEach((session) => {
      const same =
        sessions.find(({ id }) => id === session.id) ??
        sessions.find(({ name }) => name === session.name);
      place.set(session.id, same?.id ?? session.id);
      if (!same) {
        sessions.push(session);
      }
    });
  const added = fresh.map((solve) => ({
    ...solve,
    sessionId: place.get(solve.sessionId) ?? solve.sessionId,
  }));
  // One line for each session they end up in
  const names = new Map(
    theirs.sessions
      .filter(({ id }) => place.has(id))
      .map(({ id, name }) => [place.get(id), name])
      .reverse()
  );
  const counts = new Map([...place.values()].map((id) => [id, 0]));
  added.forEach(({ sessionId }) => counts.set(sessionId, (counts.get(sessionId) ?? 0) + 1));
  const joins = [...counts].map(([id, count]) => ({
    name: names.get(id) ?? "Without a session",
    count,
    into: mine.sessions.find((session) => session.id === id)?.name,
  }));
  return { sessions, joins, fresh: added };
};

// Answers with how many were added, or null
export const addFromExport = async (data) => {
  if (solvesMissing) {
    return null;
  }
  const mine = cachedState;
  const { sessions, fresh: added } = newInExport(data);
  if (!added.length) {
    return 0;
  }
  const state = withRecoveredSessions({
    ...mine,
    sessions,
    solves: [...added, ...mine.solves].sort(newestFirst),
  });
  const saved = db ? await importIntoDb(state, added, { replace: false }) : replaceState(state);
  return saved ? added.length : null;
};

const RETRY_AFTER = 5000;
let retryTimer;
const retryLater = () => {
  if (unsaved.length) {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => useDb().then(tellOtherTabs, retryLater), RETRY_AFTER);
  }
};

// `writeSolves` makes the same change in the database; leave it out when no solve changes
export const updateState = (updater, writeSolves) => {
  cachedState = updater(cachedState);
  changes += 1;
  saveState();
  if (db && writeSolves) {
    unsaved.push(writeSolves);
    useDb().then(tellOtherTabs, (error) => {
      saveFailed(error);
      retryLater();
    });
  }
  return cachedState;
};

export const getActiveSolves = () => {
  const { solves, settings } = cachedState;
  const activeCube = settings.cubeType ?? "3x3";
  const activeSession = settings.sessionId;
  return solves.filter(
    (solve) =>
      (solve.cubeType ?? "3x3") === activeCube &&
      solve.sessionId === activeSession
  );
};

export const updateSettings = (partialSettings) =>
  updateState((state) => ({
    ...state,
    settings: {
      ...state.settings,
      ...partialSettings,
    },
  }));

export const updateTutorial = (partialTutorial) =>
  updateState((state) => ({
    ...state,
    tutorial: {
      ...state.tutorial,
      ...partialTutorial,
    },
  }));

export const setActiveSession = (sessionId) => {
  // Another tab may have deleted it a moment ago
  if (cachedState.sessions.some((session) => session.id === sessionId)) {
    updateSettings({ sessionId });
  }
};

export const newestCubeOf = (sessionId) => {
  const known = (solve) => solve.sessionId === sessionId && Object.hasOwn(CUBE_CONFIG, cubeOf(solve));
  const newest = cachedState.solves.find(known);
  return newest ? cubeOf(newest) : null;
};

export const getSessions = () => getState().sessions;

export const addSession = (name) =>
  updateState((state) => {
    const id = createId();
    const label = name?.trim() || `Session ${state.sessions.length + 1}`;
    const session = {
      id,
      name: label,
      createdAt: new Date().toISOString(),
    };
    return {
      ...state,
      sessions: [...state.sessions, session],
      settings: {
        ...state.settings,
        sessionId: id,
      },
    };
  });

export const renameSession = (sessionId, name) =>
  updateState((state) => ({
    ...state,
    sessions: state.sessions.map((session) =>
      session.id === sessionId
        ? { ...session, name: name?.trim() || session.name }
        : session
    ),
  }));

const idsWhere = (matches) => cachedState.solves.filter(matches).map((solve) => solve.id);

export const deleteSession = (sessionId) => {
  const ids = idsWhere((solve) => solve.sessionId === sessionId);
  return updateState((state) => {
    let sessions = state.sessions.filter((session) => session.id !== sessionId);
    let activeSessionId = state.settings.sessionId;

    if (!sessions.length) {
      const newId = createId();
      sessions = [createDefaultSession(newId)];
      activeSessionId = newId;
    } else if (!sessions.find((session) => session.id === activeSessionId)) {
      activeSessionId = sessions[0].id;
    }

    return {
      ...state,
      sessions,
      solves: state.solves.filter((solve) => solve.sessionId !== sessionId),
      settings: {
        ...state.settings,
        sessionId: activeSessionId,
      },
    };
  }, (solveDb) => removeSolves(solveDb, ids));
};

// Per cube and session, only where everything has to fit in localStorage
const MAX_LOCAL_SOLVES = 10000;
const maxSolves = () => (db ? Infinity : MAX_LOCAL_SOLVES);

// By now there is something worth keeping
const KEEP_DATA_AT = 50;

export const addSolve = (solve) => {
  updateState(
    (state) => ({ ...state, solves: addSolveCapped(state.solves, solve, maxSolves()) }),
    (solveDb) => insertSolve(solveDb, solve)
  );
  if (cachedState.solves.length >= KEEP_DATA_AT) {
    askToKeepData();
  }
};

// The same solve, also after a trip through csTimer: that keeps whole seconds only, and
// an import before knew a PLL as a 3x3
const solveKey = (solve) =>
  [(solve.createdAt ?? "").slice(0, 19), solve.timeMs, solve.scramble].join("|");

// Only a time says too little: two solves can share it
const knownKeys = (solves) =>
  new Set(solves.filter((solve) => solve.createdAt || solve.scramble).map(solveKey));

// Adds sessions read from another timer next to the ones already here. A session that
// shares solves with one here is that same session from an earlier import, so only its
// new solves are added. Returns null, with nothing changed, when it does not fit in storage.
// Answers with a promise when the solves go to the database.
export const addImportedSessions = (imported) => {
  const previous = cachedState;
  const sessions = [...previous.sessions];
  let solves = previous.solves;
  const everywhere = knownKeys(previous.solves);
  // Sessions of this file that already have a place. Each gets its own, but a csTimer
  // session has one cube, so several can belong to one session here.
  const taken = new Set();
  const additions = [];
  let firstId = null;
  let added = 0;
  let overLimit = 0;

  imported.forEach(({ name, solves: incoming }) => {
    const place = (sessionId) => `${sessionId} ${cubeOf(incoming[0])}`;
    const keys = new Set(incoming.map(solveKey));
    const shared = {};
    previous.solves.forEach((solve) => {
      if (!taken.has(place(solve.sessionId)) && keys.has(solveKey(solve))) {
        shared[solve.sessionId] = (shared[solve.sessionId] ?? 0) + 1;
      }
    });
    // The most solves in common, and of equals the one with the same name
    const nameOf = (id) => sessions.find((session) => session.id === id)?.name;
    const [match] = Object.entries(shared).sort(
      ([idA, countA], [idB, countB]) =>
        countB - countA || (nameOf(idB) === name) - (nameOf(idA) === name)
    );
    let sessionId = match?.[0];
    if (!sessions.some((session) => session.id === sessionId)) {
      sessionId = createId();
    }
    taken.add(place(sessionId));
    const here = solves.filter((solve) => solve.sessionId === sessionId);
    const known = new Set(here.map(solveKey));
    const fresh = incoming
      .filter((solve) => !known.has(solveKey(solve)) && !everywhere.has(solveKey(solve)))
      .map((solve) => ({ ...solve, id: createId(), sessionId }));
    if (!fresh.length) {
      return;
    }

    if (!sessions.some((session) => session.id === sessionId)) {
      const names = new Set(sessions.map((session) => session.name));
      let label = name;
      for (let number = 2; names.has(label); number += 1) {
        label = `${name} (${number})`;
      }
      sessions.push({ id: sessionId, name: label, createdAt: new Date().toISOString() });
    }
    const own = [...fresh, ...here].sort(newestFirst);
    const perCube = {};
    const kept = own.filter((solve) => {
      const cube = cubeOf(solve);
      perCube[cube] = (perCube[cube] ?? 0) + 1;
      return perCube[cube] <= maxSolves();
    });
    const freshIds = new Set(fresh.map((solve) => solve.id));
    const keptFresh = kept.filter((solve) => freshIds.has(solve.id));
    // Too many for push(...)
    keptFresh.forEach((solve) => additions.push(solve));
    added += keptFresh.length;
    overLimit += own.length - kept.length;
    firstId ??= sessionId;
    solves = [...kept, ...solves.filter((solve) => solve.sessionId !== sessionId)];
  });

  const result = { added, overLimit };
  if (added) {
    const settings = {
      ...previous.settings,
      sessionId: firstId,
      cubeType: cubeOf(solves.find((solve) => solve.sessionId === firstId)),
    };
    const state = { ...previous, sessions, solves, settings };
    if (db) {
      // Only adds, so a solve another tab saves meanwhile is safe
      return importIntoDb(state, additions, { replace: false }).then((done) => (done ? result : null));
    }
    if (!replaceState(state)) {
      return null;
    }
  }
  return result;
};

// Answers with a function that takes it back
export const deleteSolve = (id) => {
  const index = cachedState.solves.findIndex((solve) => solve.id === id);
  if (index < 0) {
    return () => {};
  }
  const solve = cachedState.solves[index];
  const newer = cachedState.solves[index - 1]?.id;
  let key;
  updateState(
    (state) => ({ ...state, solves: state.solves.filter((other) => other !== solve) }),
    async (solveDb) => {
      [key] = await removeSolves(solveDb, [id]);
    }
  );
  return () =>
    updateState(
      (state) => {
        const place = state.solves.findIndex((other) => other.id === newer) + 1;
        const solves = [...state.solves];
        solves.splice(place, 0, solve);
        return { ...state, solves: solves.sort(newestFirst) };
      },
      // Without a key another tab had deleted it too
      (solveDb) =>
        key === undefined ? insertSolve(solveDb, solve) : putBackSolve(solveDb, solve, key)
    );
};

export const changeSolve = (id, fields) => {
  const old = cachedState.solves.find((solve) => solve.id === id);
  if (!old) {
    return;
  }
  const changed = { ...old, ...fields };
  updateState(
    (state) => ({ ...state, solves: state.solves.map((solve) => (solve === old ? changed : solve)) }),
    (solveDb) => updateSolves(solveDb, [changed])
  );
};

// Puts solves in another session
export const moveSolves = (ids, sessionId) => {
  const wanted = new Set(ids);
  const moved = [];
  const solves = cachedState.solves.map((solve) => {
    if (!wanted.has(solve.id)) {
      return solve;
    }
    moved.push({ ...solve, sessionId });
    return moved.at(-1);
  });
  updateState(
    (state) => ({ ...state, solves }),
    (solveDb) => updateSolves(solveDb, moved)
  );
};

export const updateSolvePenalty = (id, penalty) => changeSolve(id, { penalty });

export const clearSolvesForSelection = (cubeType, sessionId) => {
  const isSelected = (solve) => cubeOf(solve) === cubeType && solve.sessionId === sessionId;
  const ids = idsWhere(isSelected);
  updateState(
    (state) => ({ ...state, solves: state.solves.filter((solve) => !isSelected(solve)) }),
    (solveDb) => removeSolves(solveDb, ids)
  );
};
