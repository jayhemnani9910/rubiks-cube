const SHOWN_FOR = 8000;
const BACK_AFTER = 1000;

export const UNDO = "Undo";

const toast = () => document.getElementById("toast");

let hideTimer = null;
// The message on screen and its first button; not read from the page, which a browser may
// have translated
let shown = { text: "", label: "" };
// The message that waits for an answer
let staying = null;
const setStaying = (message) => {
  staying = message;
  // Keeps room for it on the page
  toast()?.classList.toggle("toast-waits", Boolean(message));
};

export const isToastOpen = () => !toast()?.classList.contains("hide");

// With a text, only a message that starts with it
export const hideToast = (start = "") => {
  if (!shown.text.startsWith(start)) {
    return;
  }
  clearTimeout(hideTimer);
  toast()?.classList.add("hide");
  // Not at once: it has the same buttons, and a late click was meant for the short one
  if (staying) {
    hideTimer = setTimeout(() => staying && showToast(...staying), BACK_AFTER);
  }
};

// For one that waits for an answer nobody needs any more
export const forgetToast = (text) => {
  if (staying?.[0] !== text) {
    return;
  }
  setStaying(null);
  if (shown.text === text) {
    hideToast();
  }
};

export const canUndo = () => isToastOpen() && shown.label === UNDO;

// Answers whether there was something to take back
export const pressUndo = () => {
  if (!canUndo()) {
    return false;
  }
  document.getElementById("toast-action").click();
  return true;
};

const setButton = (id, label, action, stays) => {
  const button = document.getElementById(id);
  button.classList.toggle("hide", !label);
  button.textContent = label;
  button.onclick = () => {
    if (stays) {
      setStaying(null);
    }
    hideToast();
    // Space belongs to the timer again
    button.blur();
    action();
  };
};

// A short message with one or two buttons, for example to take back a delete. One that
// stays comes back after a short one, until one of its buttons is pressed.
export const showToast = (
  text,
  [label, action],
  [otherLabel, otherAction] = ["", null],
  { stays = false } = {}
) => {
  shown = { text, label };
  document.getElementById("toast-text").textContent = text;
  setButton("toast-action", label, action, stays);
  setButton("toast-other", otherLabel, otherAction, stays);
  toast().classList.remove("hide");
  toast().classList.toggle("toast-stays", stays);
  clearTimeout(hideTimer);
  if (stays) {
    setStaying([text, [label, action], [otherLabel, otherAction], { stays }]);
  } else {
    hideTimer = setTimeout(() => hideToast(), SHOWN_FOR);
  }
};
