import { getState } from "../storage.js";
import { followStackmat, resetTimer, stopStackmat } from "../timer.js";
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
  missing: "No microphone input found. Plug the Stackmat in, then pick Stackmat again.",
  unsupported: "This browser cannot listen to a Stackmat.",
};

const show = (key) => {
  const line = statusLine();
  if (line.textContent !== TEXTS[key]) {
    line.textContent = TEXTS[key];
  }
};

// Closes what start() opened; null when not listening
let stopListening = null;

const listen = (context, stream) => {
  let lostTimer = null;
  const takePacket = createFollower({
    onRunning: followStackmat,
    onStopped: stopStackmat,
    onReset: resetTimer,
  });
  const decode = createDecoder(context.sampleRate, (packet) => {
    show("connected");
    clearTimeout(lostTimer);
    lostTimer = setTimeout(show, LOST_AFTER, "waiting");
    takePacket(packet);
  });
  const node = new AudioWorkletNode(context, "stackmat-listener");
  node.port.onmessage = ({ data }) => decode(data);
  // It plays nothing, but only what leads to the speakers is run
  context.createMediaStreamSource(stream).connect(node).connect(context.destination);
  return () => clearTimeout(lostTimer);
};

const start = async () => {
  if (!navigator.mediaDevices?.getUserMedia || !globalThis.AudioWorkletNode) {
    show("unsupported");
    return;
  }
  let stopped = false;
  const closers = [];
  stopListening = () => {
    stopped = true;
    closers.forEach((close) => close());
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
      closers.forEach((close) => close());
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
    if (stopped) {
      return;
    }
    console.warn("Could not listen to the Stackmat.", error);
    closers.forEach((close) => close());
    show(error?.name === "NotFoundError" ? "missing" : error?.name === "NotAllowedError" ? "refused" : "unsupported");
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
