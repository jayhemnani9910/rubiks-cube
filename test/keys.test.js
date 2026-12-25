import assert from "node:assert/strict";
import { test } from "node:test";
import { keyOf } from "../src/js/utils.js";

const key = (typed, code, shiftKey) => keyOf({ key: typed, code, shiftKey });

test("other alphabets and input methods give the letter on the key", () => {
  assert.equal(key("п", "KeyG"), "g");
  assert.equal(key("К", "KeyR"), "R");
  assert.equal(key("Process", "KeyX"), "x");
  assert.equal(key("Process", "KeyR", true), "R");
  assert.equal(key("म", "KeyC"), "c");
  assert.equal(key("б", "Comma"), ",");
  assert.equal(key("\u0644\u0627", "KeyB"), "b");
  assert.equal(key("Process", "Space"), " ");
});

test("Latin keyboards keep the letter that is typed", () => {
  for (const [typed, code] of [
    ["ö", "KeyX"],
    ["ı", "KeyR"],
    ["ç", "Comma"],
    ["»", "KeyX"],
    ["é", "Digit2"],
    ["z", "KeyY"],
    ["Escape", "Escape"],
    ["Dead", "KeyG"],
  ]) {
    assert.equal(key(typed, code), typed);
  }
});
