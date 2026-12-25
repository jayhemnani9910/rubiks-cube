import {
  getState,
  getSessions,
  addSession,
  renameSession,
  deleteSession,
  setActiveSession,
} from "./storage.js";
import { renderSolves } from "./history.js";
import { renderStats } from "./stats.js";
import { renderCharts } from "./charts.js";
import { hideToast } from "./toast.js";
import { blurAfterPointer } from "./utils.js";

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

const renderAll = () => {
  renderSolves();
  renderStats();
  renderCharts();
};

export const initSessions = () => {
  refreshSessionOptions();

  sessionSelects().forEach((select) =>
    select.addEventListener("change", (event) => {
      setActiveSession(event.target.value);
      refreshSessionOptions();
      renderAll();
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
      const confirmed = window.confirm(
        `Delete session "${current?.name ?? "Session"}"? This removes its solves.`
      );
      if (!confirmed) {
        return;
      }
      deleteSession(sessionId);
      // Nothing to put a solve back into
      hideToast();
      refreshSessionOptions();
      renderAll();
    });
  }
};
