import { getState } from "../storage.js";
import { followStackmat, resetStackmat, stopStackmat } from "../timer.js";
import { createDecoder, createFollower } from "./decode.js";
import workletUrl from "./worklet.js?url&no-inline";

// A timer sends several packets a second, also when nothing happens
const LOST_AFTER = 1500;

const statusLine = () => document.getElementById("stackmat-status");

const TEXTS = {
  asking: "Allow the microphone to hear the Stackmat.",
  waiting: "No signal. Plug the Stackmat into the microphone input and switch it on.",
  tap: "Tap or press a key to listen to the Stackmat.",
  connected: "Stackmat connected",
  refused: "The microphone is blocked. Allow it for this site, then pick Stackmat again.",
  missing: "No microphone input found. Plug the Stackmat in.",
  busy: "Another app is using the microphone. Close it, then pick Stackmat again.",
  failed: "Could not start listening. Check your connection, then pick Stackmat again.",
  unsupported: "This browser cannot listen to a Stackmat.",
};

const PROBLEMS = {
  NotFoundError: "missing",
  NotAllowedError: "refused",
  NotReadableError: "busy",
  AbortError: "failed",
};

const show = (key) => {
  const line = statusLine();
  if (line.textContent !== TEXTS[key]) {
    line.textContent = TEXTS[key];
  }
};

// Closes what start() opened; null when not listening
let stopListening = null;

const TURN = "rubiks-cube-stackmat";

// With two tabs open both hear the timer, and each would save the solve. So only the tab
// that came to the front last has the turn, and the next one gets it when that closes.
const takeTurns = ({ onTurn, onLost }) => {
  if (!navigator.locks) {
    onTurn();
    return () => {};
  }
  let current = null;
  const ask = ({ steal = false } = {}) => {
    current?.giveUp();
    const waiting = new AbortController();
    const request = { steal, hasTurn: false, isOver: false };
    const kept = new Promise((resolve) => {
      request.giveUp = () => {
        request.isOver = true;
        waiting.abort();
        resolve();
      };
    });
    current = request;
    navigator.locks
      .request(TURN, steal ? { steal } : { signal: waiting.signal }, () => {
        if (request.isOver) {
          return undefined;
        }
        request.hasTurn = true;
        onTurn();
        return kept;
      })
      .catch((error) => {
        if (request.isOver) {
          return;
        }
        if (error.name !== "AbortError") {
          // No turns in this browser
          onTurn();
          return;
        }
        // Another tab took it
        if (request.hasTurn) {
          onLost();
        }
        ask();
      });
  };
  const comeToFront = () => {
    // Coming back to a tab sends both events
    if (!current.hasTurn && !current.steal && document.visibilityState === "visible") {
      ask({ steal: true });
    }
  };
  document.addEventListener("visibilitychange", comeToFront);
  window.addEventListener("focus", comeToFront);
  ask({ steal: document.visibilityState === "visible" });
  return () => {
    document.removeEventListener("visibilitychange", comeToFront);
    window.removeEventListener("focus", comeToFront);
    current.giveUp();
  };
};

const listen = (context, stream) => {
  let lostTimer = null;
  let takePacket = null;
  const giveTurnBack = takeTurns({
    onTurn: () => {
      takePacket = createFollower({
        onRunning: followStackmat,
        onStopped: stopStackmat,
        onReset: resetStackmat,
      });
    },
    onLost: () => {
      takePacket = null;
      // That tab saves the solve now
      if (document.body.matches(".timing")) {
        resetStackmat();
      }
    },
  });
  const decode = createDecoder(context.sampleRate, (packet) => {
    show("connected");
    clearTimeout(lostTimer);
    lostTimer = setTimeout(show, LOST_AFTER, "waiting");
    takePacket?.(packet);
  });
  const node = new AudioWorkletNode(context, "stackmat-listener");
  node.port.onmessage = ({ data }) => decode(data);
  // It plays nothing, but only what leads to the speakers is run
  context.createMediaStreamSource(stream).connect(node).connect(context.destination);
  return () => {
    // A last piece of sound may still be on its way
    node.port.onmessage = null;
    clearTimeout(lostTimer);
    giveTurnBack();
  };
};

const start = async () => {
  if (!navigator.mediaDevices?.getUserMedia || !globalThis.AudioWorkletNode) {
    show("unsupported");
    return;
  }
  let stopped = false;
  const closers = [];
  // Each one once, also when stopped while still starting
  const closeAll = () => closers.splice(0).forEach((close) => close());
  stopListening = () => {
    stopped = true;
    closeAll();
  };

  show("asking");
  try {
    // Anything that makes a voice clearer ruins the signal
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    closers.push(() => stream.getTracks().forEach((track) => track.stop()));
    const context = new AudioContext();
    closers.push(() => context.close());
    await context.audioWorklet.addModule(workletUrl);
    // Another way to enter times was picked meanwhile
    if (stopped) {
      closeAll();
      return;
    }
    closers.push(listen(context, stream));

    // After a reload the browser waits for a touch or a key before it lets sound through
    const wake = () => context.resume();
    const update = () => show(context.state === "running" ? "waiting" : "tap");
    context.addEventListener("statechange", update);
    ["pointerup", "keydown"].forEach((type) => document.addEventListener(type, wake));
    closers.unshift(() => {
      context.removeEventListener("statechange", update);
      ["pointerup", "keydown"].forEach((type) => document.removeEventListener(type, wake));
    });
    update();
  } catch (error) {
    closeAll();
    if (!stopped) {
      console.warn("Could not listen to the Stackmat.", error);
      show(PROBLEMS[error?.name] ?? "unsupported");
    }
  }
};

// Listens only while the Stackmat is the way to enter times
export const updateStackmat = () => {
  const wanted = getState().settings.entryMode === "stackmat";
  statusLine().classList.toggle("hide", !wanted);
  document.body.classList.toggle("using-stackmat", wanted);
  stopListening?.();
  stopListening = null;
  if (wanted) {
    start();
  }
};

// A sound input was plugged in or pulled out
navigator.mediaDevices?.addEventListener?.("devicechange", () => {
  if (getState().settings.entryMode === "stackmat" && !document.body.matches(".timing")) {
    updateStackmat();
  }
});
