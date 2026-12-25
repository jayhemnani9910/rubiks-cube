const SHOWN_FOR = 8000;

let hideTimer = null;

const toast = () => document.getElementById("toast");

export const hideToast = () => {
  clearTimeout(hideTimer);
  toast()?.classList.add("hide");
};

// A short message with one button, for example to take back a delete
export const showToast = (text, label, action) => {
  document.getElementById("toast-text").textContent = text;
  const button = document.getElementById("toast-action");
  button.textContent = label;
  button.onclick = () => {
    hideToast();
    // Space belongs to the timer again
    button.blur();
    action();
  };
  toast().classList.remove("hide");
  clearTimeout(hideTimer);
  hideTimer = setTimeout(hideToast, SHOWN_FOR);
};
