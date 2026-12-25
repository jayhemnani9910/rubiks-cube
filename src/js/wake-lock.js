// Keeps a phone screen on while a solve is under way
let lock = null;
let wanted = false;

export const keepScreenOn = async () => {
  wanted = true;
  if (lock || !navigator.wakeLock) {
    return;
  }
  try {
    const granted = await navigator.wakeLock.request("screen");
    // The solve ended while the browser was still answering
    if (!wanted || lock) {
      granted.release();
      return;
    }
    lock = granted;
    lock.addEventListener("release", () => {
      lock = null;
    });
  } catch {
    // Refused, for example on low battery; the solve goes on without it
  }
};

export const letScreenSleep = () => {
  wanted = false;
  lock?.release();
};

// Browsers let go of the lock when you switch apps; take it back when you return
globalThis.document?.addEventListener("visibilitychange", () => {
  if (wanted && document.visibilityState === "visible") {
    keepScreenOn();
  }
});
