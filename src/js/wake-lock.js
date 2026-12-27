// Keeps a phone screen on during a solve, and for a while after the last touch: applying
// a scramble takes longer than a phone waits
const IDLE_TIME = 5 * 60 * 1000;

let lock = null;
let wanted = false;
let solving = false;
let idleTimer = null;

const request = async () => {
  wanted = true;
  if (lock || !navigator.wakeLock) {
    return;
  }
  try {
    const granted = await navigator.wakeLock.request("screen");
    // No longer needed by the time the browser answered
    if (!wanted || lock) {
      granted.release();
      return;
    }
    lock = granted;
    granted.addEventListener("release", () => {
      if (lock === granted) {
        lock = null;
      }
    });
  } catch {
    // Refused, for example on low battery; it goes on without
  }
};

export const keepScreenOn = () => {
  solving = true;
  clearTimeout(idleTimer);
  request();
};

export const letScreenSleep = () => {
  solving = false;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    wanted = false;
    const held = lock;
    lock = null;
    held?.release();
  }, IDLE_TIME);
};

["pointerdown", "keydown"].forEach((type) =>
  globalThis.document?.addEventListener(type, () => {
    if (!solving) {
      request();
      letScreenSleep();
    }
  })
);

// Browsers let go of the lock when you switch apps; take it back when you return
globalThis.document?.addEventListener("visibilitychange", () => {
  if (wanted && document.visibilityState === "visible") {
    request();
  }
});
