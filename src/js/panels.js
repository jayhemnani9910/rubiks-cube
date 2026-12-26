/**
 * Panel interactions - slide panels, tabs, overlay
 */

import { initBackButton, updateBackButton } from "./back-button.js";
import { openTutorial } from "./tutorial.js";

const settingsPanel = () => document.getElementById("settings-panel");
const statsPanel = () => document.getElementById("stats-panel");
const menuPanel = () => document.getElementById("menu-panel");
const overlay = () => document.getElementById("panel-overlay");

const panels = () => [settingsPanel(), statsPanel(), menuPanel()].filter(Boolean);

export const isAnyPanelOpen = () =>
  panels().some((p) => !p.classList.contains("hide"));

const dialogs = () =>
  ["onboarding", "tutorial-modal", "shortcuts-modal", "average-modal"]
    .map((id) => document.getElementById(id))
    .filter(Boolean);

// A panel, the onboarding or the tutorial is covering the timer
export const isDialogOpen = () => dialogs().some((d) => !d.classList.contains("hide"));

export const isOverlayOpen = () => isAnyPanelOpen() || isDialogOpen();

// The panels only draw what can be seen, so tell them when that changes
const VIEW_EVENT = "panel-view-changed";
const viewChanged = () => document.dispatchEvent(new Event(VIEW_EVENT));

export const onPanelView = (callback) => document.addEventListener(VIEW_EVENT, callback);

// What is behind an open panel or dialog must not take the Tab key or be read out
const updateInert = () => {
  document.querySelectorAll(".header, .hero").forEach((element) => {
    element.inert = isOverlayOpen();
  });
  [...panels(), document.getElementById("toast")].forEach((element) => {
    element.inert = isDialogOpen();
  });
  updateBackButton();
};

export const showDialog = (dialog) => {
  dialog?.classList.remove("hide");
  updateInert();
};

export const hideDialog = (dialog) => {
  dialog?.classList.add("hide");
  updateInert();
};

// Where the keyboard was before a panel opened; null when it was opened with a pointer
let focusBeforePanel = null;

const closeAllPanels = () => {
  const wasOpen = isAnyPanelOpen();
  panels().forEach((panel) => panel.classList.add("hide"));
  updateInert();
  if (wasOpen) {
    // After a click, Space belongs to the timer again
    if (focusBeforePanel) {
      focusBeforePanel.focus();
    } else {
      document.activeElement?.blur();
    }
  }
  const o = overlay();
  if (o) {
    o.classList.add("hide");
  }
};

const openPanel = (panel) => {
  if (!panel) {
    return;
  }
  closeAllPanels();
  const { activeElement } = document;
  focusBeforePanel = activeElement?.matches(":focus-visible") ? activeElement : null;
  panel.classList.remove("hide");
  updateInert();
  panel.focus();
  const o = overlay();
  if (o) {
    o.classList.remove("hide");
  }
  viewChanged();
};

export const openStats = () => openPanel(statsPanel());

const togglePanel = (panel) => {
  if (!panel) {
    return;
  }
  const isOpen = !panel.classList.contains("hide");
  if (isOpen) {
    closeAllPanels();
  } else {
    openPanel(panel);
  }
};

const shortcutsModal = () => document.getElementById("shortcuts-modal");
let focusBeforeShortcuts = null;

export const openShortcuts = () => {
  focusBeforeShortcuts = document.activeElement;
  closeAllPanels();
  showDialog(shortcutsModal());
  document.getElementById("shortcuts-close")?.focus();
};

const closeShortcuts = () => {
  hideDialog(shortcutsModal());
  // Falls through to the page when the button that opened it is now hidden
  focusBeforeShortcuts?.focus();
};

const initShortcuts = () => {
  document.getElementById("menu-keyboard")?.addEventListener("click", openShortcuts);
  document.getElementById("shortcuts-open")?.addEventListener("click", openShortcuts);
  document.getElementById("shortcuts-close")?.addEventListener("click", closeShortcuts);
  shortcutsModal()?.addEventListener("click", (event) => {
    if (event.target === shortcutsModal()) {
      closeShortcuts();
    }
  });
};

const initTabs = () => {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tabId = btn.dataset.tab;
      const panel = btn.closest(".slide-panel");
      if (!panel || !tabId) {
        return;
      }

      // Update tab buttons
      panel.querySelectorAll(".tab-btn").forEach((b) => {
        b.classList.toggle("active", b === btn);
        b.setAttribute("aria-selected", String(b === btn));
      });

      // Update tab content
      panel.querySelectorAll(".tab-content").forEach((content) => {
        const isTarget = content.id === `tab-${tabId}`;
        content.classList.toggle("active", isTarget);
        content.classList.toggle("hide", !isTarget);
      });
      viewChanged();
    });
  });
};

export const initPanels = () => {
  initBackButton({
    // The welcome opens by itself and has its own buttons
    isOpen: () => isOverlayOpen() && document.getElementById("onboarding").classList.contains("hide"),
    closeTop: () =>
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  });
  // Also opened by tutorial.js; the panel must not hide the demo
  document.getElementById("tutorial-open")?.addEventListener("click", closeAllPanels);
  // Settings toggle
  const settingsToggle = document.getElementById("settings-toggle");
  if (settingsToggle) {
    settingsToggle.addEventListener("click", () => togglePanel(settingsPanel()));
  }

  // Stats toggles (header button and stats bar "More" button)
  const statsToggle = document.getElementById("stats-toggle");
  if (statsToggle) {
    statsToggle.addEventListener("click", () => togglePanel(statsPanel()));
  }

  document
    .getElementById("stats-bar")
    ?.addEventListener("click", () => togglePanel(statsPanel()));

  // Menu toggle (mobile)
  const menuToggle = document.getElementById("menu-toggle");
  if (menuToggle) {
    menuToggle.addEventListener("click", () => togglePanel(menuPanel()));
  }

  // Close buttons
  document.querySelectorAll(".panel-close").forEach((btn) => {
    btn.addEventListener("click", () => closeAllPanels());
  });

  // Overlay click to close
  const o = overlay();
  if (o) {
    o.addEventListener("click", closeAllPanels);
  }

  // Menu items that open tutorial modal (tutorial.js owns the #tutorial-open listener)
  const menuTutorial = document.getElementById("menu-tutorial");
  if (menuTutorial) {
    menuTutorial.addEventListener("click", () => {
      closeAllPanels();
      openTutorial();
    });
  }

  // Escape key to close panels
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!shortcutsModal()?.classList.contains("hide")) {
        closeShortcuts();
        return;
      }
      const anyOpen = panels().some((p) => !p.classList.contains("hide"));
      if (anyOpen) {
        closeAllPanels();
        e.preventDefault();
      }
    }
  });

  initShortcuts();

  // Initialize tabs
  initTabs();
};
