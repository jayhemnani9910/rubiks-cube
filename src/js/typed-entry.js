import { isScrambleReady } from "./scramble.js";
import { getState, updateSettings } from "./storage.js";
import { formatTime, applyPenalty, parseTypedTime } from "./utils.js";
import { updateStackmat } from "./stackmat/stackmat.js";
import { addTypedSolve, renderHint, resetTimer } from "./timer.js";

const form = () => document.getElementById("typed-entry");
const input = () => document.getElementById("typed-time");
const preview = () => document.getElementById("typed-preview");
const modeSelect = () => document.getElementById("entry-select");

const HELP = "12.34 or 1234. Add + for a +2, or type DNF.";

const showPreview = () => {
  const text = input().value;
  const parsed = parseTypedTime(text);
  input().setAttribute("aria-invalid", String(Boolean(text.trim()) && !parsed));
  if (!text.trim()) {
    preview().textContent = HELP;
  } else if (!parsed) {
    preview().textContent = `Not a time yet. ${HELP}`;
  } else {
    const total = applyPenalty(parsed);
    const { precision } = getState().settings;
    preview().textContent =
      total === null
        ? "Enter saves a DNF"
        : `Enter saves ${formatTime(total, precision)}${parsed.penalty === "plus2" ? " with the +2" : ""}`;
  }
};

const applyMode = (mode) => {
  const typing = mode === "typing";
  document.body.classList.toggle("typing-times", typing);
  form().classList.toggle("hide", !typing);
  renderHint();
  updateStackmat();
};

// Answers whether times are typed in now
export const focusTypedEntry = () => {
  const typing = getState().settings.entryMode === "typing";
  if (typing) {
    input()?.focus();
  }
  return typing;
};

export const initTypedEntry = () => {
  const select = modeSelect();
  if (!form() || !select) {
    return;
  }

  const { entryMode } = getState().settings;
  select.value = entryMode;
  applyMode(entryMode);
  showPreview();

  select.addEventListener("change", (event) => {
    resetTimer();
    updateSettings({ entryMode: event.target.value });
    applyMode(event.target.value);
  });

  input().addEventListener("input", showPreview);
  form().addEventListener("submit", (event) => {
    event.preventDefault();
    const parsed = parseTypedTime(input().value);
    if (!parsed) {
      showPreview();
      return;
    }
    // Keeps what was typed; Enter works again a moment later
    if (!isScrambleReady()) {
      preview().textContent = "The next scramble is not ready yet. Press Enter again in a moment.";
      return;
    }
    addTypedSolve(parsed);
    input().value = "";
    showPreview();
  });
};
