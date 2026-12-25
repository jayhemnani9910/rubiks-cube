const SHOWN_FOR = 8000;

let hideTimer = null;

const toast = () => document.getElementById("toast");

export const isToastOpen = () => !toast()?.classList.contains("hide");

export const hideToast = () => {
  clearTimeout(hideTimer);
  toast()?.classList.add("hide");
};

const setButton = (id, label, action) => {
  const button = document.getElementById(id);
  button.classList.toggle("hide", !label);
  button.textContent = label;
  button.onclick = () => {
    hideToast();
    // Space belongs to the timer again
    button.blur();
    action();
  };
};

// A short message with one or two buttons, for example to take back a delete
export const showToast = (
  text,
  [label, action],
  [otherLabel, otherAction] = ["", null],
  { stays = false } = {}
) => {
  document.getElementById("toast-text").textContent = text;
  setButton("toast-action", label, action);
  setButton("toast-other", otherLabel, otherAction);
  toast().classList.remove("hide");
  clearTimeout(hideTimer);
  if (!stays) {
    hideTimer = setTimeout(hideToast, SHOWN_FOR);
  }
};
