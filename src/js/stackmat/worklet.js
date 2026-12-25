// Runs next to the sound hardware and passes on what it hears, in bigger pieces
const PIECE = 2048;

class Listener extends globalThis.AudioWorkletProcessor {
  piece = new Float32Array(PIECE);
  filled = 0;

  process([input]) {
    const samples = input[0];
    if (samples) {
      this.piece.set(samples, this.filled);
      this.filled += samples.length;
      if (this.filled === PIECE) {
        this.port.postMessage(this.piece.slice());
        this.filled = 0;
      }
    }
    return true;
  }
}

globalThis.registerProcessor("stackmat-listener", Listener);
