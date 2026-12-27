import assert from "node:assert/strict";
import { test } from "node:test";
import { createDecoder, createFollower } from "../src/js/stackmat/decode.js";
import { makeSignal, packetBytes } from "../e2e/stackmat-signal.js";

const decode = (signal, sampleRate = 48000, piece = 2048) => {
  const packets = [];
  const read = createDecoder(sampleRate, (packet) => packets.push(packet));
  for (let i = 0; i < signal.length; i += piece) {
    read(signal.subarray(i, i + piece));
  }
  return packets;
};

const sent = [
  packetBytes("I", "00000"),
  packetBytes(" ", "00512"),
  packetBytes(" ", "012345"),
  packetBytes("S", "10999"),
];
const heard = [
  { status: "I", timeMs: 0 },
  { status: " ", timeMs: 5120 },
  { status: " ", timeMs: 12345 },
  { status: "S", timeMs: 69990 },
];

for (const sampleRate of [44100, 48000]) {
  for (const flip of [false, true]) {
    test(`a signal at ${sampleRate} Hz is read${flip ? " upside down" : ""}`, () => {
      assert.deepEqual(decode(makeSignal(sent, { sampleRate, flip }), sampleRate), heard);
    });
  }
}

test("a quiet, noisy signal that sinks back to zero is read, in pieces of any size", () => {
  for (const flip of [false, true]) {
    const signal = makeSignal(sent, { flip, volume: 0.1, noise: 0.015, sink: 0.002, pauseBits: 80 });
    assert.deepEqual(decode(signal, 48000, 100), heard);
  }
});

test("noise, silence and damaged packets give nothing", () => {
  assert.deepEqual(decode(makeSignal([], { noise: 0.5, pauseBits: 6000 })), []);
  assert.deepEqual(decode(new Float32Array(48000)), []);
  const damaged = packetBytes("S", "01234");
  damaged[3] += 1;
  assert.deepEqual(decode(makeSignal([damaged])), []);
  assert.deepEqual(decode(makeSignal([packetBytes("I", "")])), []);
});

const follow = (packets) => {
  const events = [];
  const take = createFollower({
    onRunning: (timeMs) => events.push(`running ${timeMs}`),
    onStopped: (timeMs) => events.push(`stopped ${timeMs}`),
    onReset: () => events.push("reset"),
  });
  packets.forEach(([status, timeMs]) => take({ status, timeMs }));
  return events;
};

test("a solve is reported once, also with hands on the pads and packets missing", () => {
  assert.deepEqual(
    follow([["I", 0], ["A", 0], [" ", 100], ["L", 200], ["C", 9000], ["S", 9010], ["S", 9010], ["I", 0]]),
    ["reset", "running 100", "running 200", "running 9000", "stopped 9010", "reset"]
  );
});

test("a time already on the timer is not a solve", () => {
  assert.deepEqual(follow([["S", 9010], ["S", 9010]]), []);
  assert.deepEqual(follow([["S", 9010], ["I", 0], ["S", 0]]), ["reset"]);
});
