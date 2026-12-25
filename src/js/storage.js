import { addSolveCapped, createId } from "./utils.js";
import { CUBE_CONFIG } from "./cubes.js";

const STORAGE_KEY = "rubiksCubeState";

const DEFAULT_STATE = {
  settings: {
    cubeType: "3x3",
    sessionId: null,
    theme: "dark",
    inspectionEnabled: true,
    soundEnabled: false,
    precision: 3,
    entryMode: "timer",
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

const PENALTIES = new Set(["ok", "plus2", "dnf"]);

// Old saves and imported files can hold anything; keep only solves the stats can use
const isUsableSolve = (solve) =>
  solve !== null &&
  typeof solve === "object" &&
  Number.isFinite(solve.timeMs) &&
  solve.timeMs >= 0;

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
  if (settings.entryMode !== "timer" && settings.entryMode !== "typing") {
    settings.entryMode = DEFAULT_STATE.settings.entryMode;
  }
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

const loadState = () => {
  let stored;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    // Storage can be blocked (privacy settings, sandboxed iframes); start fresh
    console.warn("Failed to read saved state, resetting.", error);
    return mergeState({});
  }
  if (!stored) {
    return mergeState({});
  }

  try {
    const parsed = JSON.parse(stored);
    return mergeState(parsed);
  } catch (error) {
    console.warn("Failed to parse saved state, resetting.", error);
    return mergeState({});
  }
};

let cachedState = loadState();

export const getState = () => cachedState;

// Another open tab saved; take its data so the next save here does not overwrite it
export const onExternalChange = (callback) => {
  globalThis.addEventListener?.("storage", (event) => {
    if (event.key !== STORAGE_KEY) {
      return;
    }
    // Each tab keeps its own settings; only the solves and sessions come across
    cachedState = mergeState({ ...loadState(), settings: cachedState.settings });
    callback();
  });
};

let warnedSaveFailed = false;

// Returns whether the data reached storage
const saveState = ({ warn = true } = {}) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cachedState));
    return true;
  } catch (error) {
    console.error("Failed to save state:", error);
    // Never delete solves to make room; tell the user once so they can export
    if (warn && !warnedSaveFailed) {
      warnedSaveFailed = true;
      globalThis.alert?.(
        "Browser storage is full or blocked, so new solves are not being saved. Export your data from Settings to keep it."
      );
    }
    return false;
  }
};

// Replaces everything with imported data. Nothing changes if it cannot be saved.
export const replaceState = (state) => {
  const previous = cachedState;
  cachedState = mergeState(state);
  if (!saveState({ warn: false })) {
    cachedState = previous;
    return false;
  }
  return true;
};

export const updateState = (updater) => {
  cachedState = mergeState(updater(cachedState));
  saveState();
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

export const setActiveSession = (sessionId) =>
  updateSettings({ sessionId });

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

export const deleteSession = (sessionId) =>
  updateState((state) => {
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
  });

// Per cube and session. High enough that a personal best is not dropped.
const MAX_SOLVES = 10000;

export const addSolve = (solve) =>
  updateState((state) => ({
    ...state,
    solves: addSolveCapped(state.solves, solve, MAX_SOLVES),
  }));

const cubeOf = (solve) => solve.cubeType ?? "3x3";
const solveKey = (solve) => [solve.createdAt, solve.timeMs, solve.scramble, cubeOf(solve)].join("|");

// Adds sessions read from another timer next to the ones already here. A session that
// shares solves with one here is that same session from an earlier import, so only its
// new solves are added. Returns null, with nothing changed, when it does not fit in storage.
export const addImportedSessions = (imported) => {
  const previous = cachedState;
  const sessions = [...previous.sessions];
  let solves = previous.solves;
  let firstId = null;
  let added = 0;
  let overLimit = 0;

  imported.forEach(({ name, solves: incoming }) => {
    const keys = new Set(incoming.map(solveKey));
    const shared = {};
    solves.forEach((solve) => {
      if (keys.has(solveKey(solve))) {
        shared[solve.sessionId] = (shared[solve.sessionId] ?? 0) + 1;
      }
    });
    const [match] = Object.entries(shared).sort((a, b) => b[1] - a[1]);
    let sessionId = match?.[0];
    if (!sessions.some((session) => session.id === sessionId)) {
      sessionId = createId();
    }
    const here = solves.filter((solve) => solve.sessionId === sessionId);
    const known = new Set(here.map(solveKey));
    const fresh = incoming
      .filter((solve) => !known.has(solveKey(solve)))
      .map((solve) => ({ ...solve, id: createId(), sessionId }));
    if (!fresh.length) {
      return;
    }

    if (!sessions.some((session) => session.id === sessionId)) {
      const taken = new Set(sessions.map((session) => session.name));
      let label = name;
      for (let number = 2; taken.has(label); number += 1) {
        label = `${name} (${number})`;
      }
      sessions.push({ id: sessionId, name: label, createdAt: new Date().toISOString() });
    }
    // Newest first, like every solve list; solves without a date count as the oldest
    const own = [...fresh, ...here].sort((a, b) =>
      (b.createdAt ?? "").localeCompare(a.createdAt ?? "")
    );
    const perCube = {};
    const kept = own.filter((solve) => {
      const cube = cubeOf(solve);
      perCube[cube] = (perCube[cube] ?? 0) + 1;
      return perCube[cube] <= MAX_SOLVES;
    });
    const freshIds = new Set(fresh.map((solve) => solve.id));
    added += kept.filter((solve) => freshIds.has(solve.id)).length;
    overLimit += own.length - kept.length;
    firstId ??= sessionId;
    solves = [...kept, ...solves.filter((solve) => solve.sessionId !== sessionId)];
  });

  if (added) {
    const settings = {
      ...previous.settings,
      sessionId: firstId,
      cubeType: cubeOf(solves.find((solve) => solve.sessionId === firstId)),
    };
    if (!replaceState({ ...previous, sessions, solves, settings })) {
      return null;
    }
  }
  return { added, overLimit };
};

export const deleteSolve = (id) =>
  updateState((state) => ({
    ...state,
    solves: state.solves.filter((solve) => solve.id !== id),
  }));

export const updateSolvePenalty = (id, penalty) =>
  updateState((state) => ({
    ...state,
    solves: state.solves.map((solve) =>
      solve.id === id ? { ...solve, penalty } : solve
    ),
  }));

export const clearSolvesForSelection = (cubeType, sessionId) =>
  updateState((state) => ({
    ...state,
    solves: state.solves.filter(
      (solve) =>
        (solve.cubeType ?? "3x3") !== cubeType ||
        solve.sessionId !== sessionId
    ),
  }));
