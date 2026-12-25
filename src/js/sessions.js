import {
  getState,
  getActiveSolves,
  getSessions,
  newestCubeOf,
  addSession,
  renameSession,
  deleteSession,
  setActiveSession,
} from "./storage.js";
import { renderSolves } from "./history.js";
import { renderStats } from "./stats.js";
import { renderCharts } from "./charts.js";
import { hideToast } from "./toast.js";
import { CUBE_CONFIG } from "./cubes.js";
import { switchCube } from "./settings.js";
import { showOwnTime } from "./last-solve.js";
import { blurAfterPointer, plural } from "./utils.js";

// The one in Settings, and the one above the stats
const quickSelect = () => document.getElementById("session-quick");
const sessionSelects = () =>
  [document.getElementById("session-select"), quickSelect()].filter(Boolean);
const newButton = () => document.getElementById("session-new");
const renameButton = () => document.getElementById("session-rename");
const deleteButton = () => document.getElementById("session-delete");

export const refreshSessionOptions = () => {
  const sessions = getSessions();
  sessionSelects().forEach((select) => {
    select.replaceChildren(
      ...sessions.map((session) => {
        const option = document.createElement("option");
        option.value = session.id;
        option.textContent = session.name;
        return option;
      })
    );
    select.value = getState().settings.sessionId ?? sessions[0]?.id ?? "";
  });
  quickSelect()?.classList.toggle("hide", sessions.length < 2);
};

// "3x3: 30 solves, 3x3 Cross: 1 solve"
const cubeCounts = (sessionId) => {
  const counts = new Map();
  getState()
    .solves.filter((solve) => solve.sessionId === sessionId)
    .forEach(({ cubeType = "3x3" }) => counts.set(cubeType, (counts.get(cubeType) ?? 0) + 1));
  return [...counts]
    .map(([cube, count]) => `${CUBE_CONFIG[cube]?.label ?? cube}: ${plural(count, "solve")}`)
    .join(", ");
};

const renderAll = () => {
  renderSolves();
  renderStats();
  renderCharts();
};

const showSession = () => {
  refreshSessionOptions();
  // A session of another cube would look empty
  const cube = getActiveSolves().length ? null : newestCubeOf(getState().settings.sessionId);
  if (cube) {
    switchCube(cube);
  } else {
    showOwnTime();
    renderAll();
  }
};

export const initSessions = () => {
  refreshSessionOptions();

  sessionSelects().forEach((select) =>
    select.addEventListener("change", (event) => {
      setActiveSession(event.target.value);
      showSession();
    })
  );
  blurAfterPointer(quickSelect());

  const create = newButton();
  if (create) {
    create.addEventListener("click", () => {
      const name = window.prompt("Session name", "New Session");
      if (name === null) {
        return;
      }
      addSession(name);
      refreshSessionOptions();
      renderAll();
    });
  }

  const rename = renameButton();
  if (rename) {
    rename.addEventListener("click", () => {
      const { sessionId } = getState().settings;
      if (!sessionId) {
        return;
      }
      const current = getSessions().find((session) => session.id === sessionId);
      const name = window.prompt("Rename session", current?.name ?? "Session");
      if (name === null) {
        return;
      }
      renameSession(sessionId, name);
      refreshSessionOptions();
      renderAll();
    });
  }

  const remove = deleteButton();
  if (remove) {
    remove.addEventListener("click", () => {
      const { sessionId } = getState().settings;
      if (!sessionId) {
        return;
      }
      const current = getSessions().find((session) => session.id === sessionId);
      const counts = cubeCounts(sessionId);
      const confirmed = window.confirm(
        `Delete session "${current?.name ?? "Session"}"? ${
          counts ? `This removes its solves for good:\n\n${counts}` : "It has no solves."
        }`
      );
      if (!confirmed) {
        return;
      }
      deleteSession(sessionId);
      // Nothing to put a solve back into
      hideToast();
      showSession();
    });
  }
};
