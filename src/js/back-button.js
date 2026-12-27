// On a phone, Back should close what is open, not leave the app. While something is open
// there is one extra step in the browser history to go back from.

let isOpen = () => false;
let closeTop = () => {};
let goingBack = false;
let waiting = false;

const update = () => {
  waiting = false;
  const hasStep = Boolean(history.state?.overlay);
  if (isOpen() && !hasStep) {
    history.pushState({ overlay: true }, "");
  } else if (!isOpen() && hasStep && !goingBack) {
    goingBack = true;
    history.back();
  }
};

// Waits for the click to finish, as one window may close to open another
export const updateBackButton = () => {
  if (!waiting) {
    waiting = true;
    queueMicrotask(update);
  }
};

export const initBackButton = (options) => {
  ({ isOpen, closeTop } = options);
  window.addEventListener("popstate", () => {
    if (!goingBack && isOpen()) {
      closeTop();
    }
    goingBack = false;
    updateBackButton();
  });
  // A reload with something open leaves its step behind
  updateBackButton();
};
