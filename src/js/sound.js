import { getState } from "./storage.js";

let audioContext = null;

// Null in a browser that cannot play sounds, like Tor Browser: a solve must be saved anyway
const getContext = () => {
  if (!audioContext) {
    try {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return null;
    }
  }
  if (audioContext.state !== "running") {
    audioContext.resume();
  }
  return audioContext;
};

// Phones only allow sound that began with a key or a touch. The inspection calls come
// from the clock, so get ready on the touch before them.
["pointerup", "keydown"].forEach((type) =>
  globalThis.document?.addEventListener(type, () => {
    if (getState().settings.soundEnabled) {
      getContext();
    }
  })
);

const playTone = (frequency, duration = 0.12, delay = 0) => {
  if (!getState().settings.soundEnabled) {
    return;
  }
  const context = getContext();
  if (!context) {
    return;
  }
  const oscillator = context.createOscillator();
  const gain = context.createGain();

  oscillator.type = "sine";
  oscillator.frequency.value = frequency;
  gain.gain.value = 0.15;

  oscillator.connect(gain);
  gain.connect(context.destination);

  const start = context.currentTime + delay;
  oscillator.start(start);
  oscillator.stop(start + duration);
};

export const playStartSound = () => playTone(660);
export const playStopSound = () => playTone(440, 0.2);

// One beep at 8 seconds, two at 12, so you can tell without looking up from the cube
export const playInspectionCall = (seconds) => {
  playTone(880, 0.2);
  if (seconds === 12) {
    playTone(880, 0.2, 0.3);
  }
};
