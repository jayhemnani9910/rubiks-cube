// Makes the sound a Stackmat timer sends, for the tests

export const packetBytes = (status, digits) => [
  ...`${status}${digits}`.split("").map((char) => char.charCodeAt(0)),
  64 + [...digits].reduce((sum, digit) => sum + Number(digit), 0),
  10,
  13,
];

// -> samples between -1 and 1, each packet followed by a pause
export const makeSignal = (
  packets,
  { sampleRate = 48000, flip = false, noise = 0, volume = 0.5, sink = 0, pauseBits = 24 } = {}
) => {
  const bits = Array(pauseBits).fill(1);
  packets.forEach((bytes) => {
    bytes.forEach((byte) => {
      bits.push(0, ...Array.from({ length: 8 }, (_, i) => (byte >> i) & 1), 1);
    });
    bits.push(...Array(pauseBits).fill(1));
  });
  const samplesPerBit = sampleRate / 1200;
  let seed = 1;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647 - 0.5;
  };
  // What a sound input does to a level that stays the same
  let average = 0;
  return Float32Array.from({ length: Math.floor(bits.length * samplesPerBit) }, (_, i) => {
    const level = (bits[Math.floor(i / samplesPerBit)] ? 1 : -1) * (flip ? -1 : 1) * volume;
    average += (level - average) * sink;
    return level - average + random() * 2 * noise;
  });
};
