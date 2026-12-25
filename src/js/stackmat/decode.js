// Reads the signal of a Stackmat timer, which it sends as sound through its data jack.
// It is a serial line at 1200 baud: a start bit, eight data bits (lowest first) and a stop
// bit. A packet is
//   status, digits (m ss hh, or m ss mmm on newer timers), 64 + the sum of the digits, LF, CR
// Some cables turn the signal upside down, so both ways up are read.

const BAUD = 1200;
const STATUSES = "IASLRC ";
// Quieter than this is noise
const FLOOR = 0.02;

const isDigit = (byte) => byte >= 48 && byte <= 57;

// -> { status, timeMs }, or null when these bytes are not a whole packet
const readPacket = (bytes) => {
  const [status, ...rest] = bytes;
  const digits = rest.slice(0, -3);
  const [checksum, ...end] = rest.slice(-3);
  if (
    digits.length < 5 ||
    !STATUSES.includes(String.fromCharCode(status)) ||
    !digits.every(isDigit) ||
    [...end].sort((a, b) => a - b).join() !== "10,13"
  ) {
    return null;
  }
  const [minutes, tens, seconds, ...fraction] = digits.map((byte) => byte - 48);
  const sum = digits.reduce((total, byte) => total + byte - 48, 0);
  if (checksum !== 64 + sum) {
    return null;
  }
  const milliseconds = Number(fraction.join("").padEnd(3, "0"));
  return {
    status: String.fromCharCode(status),
    timeMs: (minutes * 60 + tens * 10 + seconds) * 1000 + milliseconds,
  };
};

// Puts bits together; `line` is 1 when idle
const createByteReader = (samplesPerBit, onPacket) => {
  let age = -1; // samples since the start bit began, -1 when waiting for one
  let bit = 0;
  let byte = 0;
  let last = 1;
  let bytes = [];
  return (line) => {
    if (age < 0) {
      if (last === 1 && line === 0) {
        [age, bit, byte] = [0, 0, 0];
      }
      last = line;
      return;
    }
    last = line;
    age += 1;
    // The middle of the next bit; the first one is the start bit
    if (age < (bit + 0.5) * samplesPerBit) {
      return;
    }
    if (bit === 0 ? line === 1 : bit === 9) {
      age = -1;
      if (bit === 9 && line === 1) {
        bytes = [...bytes.slice(-9), byte];
        const packet = readPacket(bytes.slice(-9)) ?? readPacket(bytes);
        if (packet) {
          bytes = [];
          onPacket(packet);
        }
      }
      return;
    }
    if (bit > 0) {
      byte |= line << (bit - 1);
    }
    bit += 1;
  };
};

// Give it sound in pieces of any size; calls `onPacket` for each good packet
export const createDecoder = (sampleRate, onPacket) => {
  const samplesPerBit = sampleRate / BAUD;
  // A sound input lets a steady level sink back to zero, so look for jumps, not levels
  const reach = Math.round(samplesPerBit / 4);
  const before = new Float32Array(reach);
  const fade = Math.exp(-1 / (sampleRate / 2));
  const readers = [
    createByteReader(samplesPerBit, onPacket),
    createByteReader(samplesPerBit, onPacket),
  ];
  let place = 0;
  let loudest = 0;
  let level = 1;

  return (samples) => {
    for (const sample of samples) {
      const jump = sample - before[place];
      before[place] = sample;
      place = (place + 1) % reach;
      loudest = Math.max(loudest * fade, Math.abs(jump));
      if (Math.abs(jump) > Math.max(loudest / 2, FLOOR)) {
        level = jump > 0 ? 1 : 0;
      }
      readers[0](level);
      readers[1](1 - level);
    }
  };
};

// Turns packets into what happened: "running" with the time so far, and "stopped" once
// per solve. A time that was already on the timer when it was plugged in is not a solve.
export const createFollower = ({ onRunning, onStopped, onReset }) => {
  let running = false;
  let lastTime = null;
  return ({ status, timeMs }) => {
    if (status === "I") {
      if (running || lastTime !== 0) {
        onReset();
      }
      running = false;
    } else if (status === "S") {
      if (running) {
        running = false;
        onStopped(timeMs);
      }
    } else if (lastTime !== null && timeMs > lastTime) {
      // The hands can rest on the pads while it runs, so go by the time
      running = true;
      onRunning(timeMs);
    }
    lastTime = timeMs;
  };
};
