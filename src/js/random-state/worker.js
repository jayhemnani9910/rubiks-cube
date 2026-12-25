// Runs the solvers off the main thread so the page never stutters
import { scramble3x3 } from "./scramble3x3.js";
import { scramble2x2 } from "./scramble2x2.js";

const SCRAMBLERS = { "2x2": scramble2x2, "3x3": scramble3x3 };

self.addEventListener("message", ({ data: cubeType }) => {
  self.postMessage({ cubeType, sequence: SCRAMBLERS[cubeType]() });
});
