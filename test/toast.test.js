import assert from "node:assert/strict";
import { test } from "node:test";

const element = () => {
  const classes = new Set(["hide"]);
  return {
    textContent: "",
    blur: () => {},
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
      toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
    },
  };
};

test("a message that stays comes back after a short one, until it is answered", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const ids = ["toast", "toast-text", "toast-action", "toast-other"];
  const page = Object.fromEntries(ids.map((id) => [id, element()]));
  globalThis.document = { getElementById: (id) => page[id] };
  t.after(() => delete globalThis.document);
  const { hideToast, isToastOpen, showToast } = await import("../src/js/toast.js");
  const text = () => (isToastOpen() ? page["toast-text"].textContent : null);
  let reloads = 0;
  let undone = 0;

  showToast("New version", ["Reload", () => (reloads += 1)], ["Later", () => {}], { stays: true });
  showToast("Solve deleted", ["Undo", () => (undone += 1)]);
  assert.equal(text(), "Solve deleted");
  const has = (name) => page.toast.classList.contains(name);
  // An open panel hides only the one that stays; the page keeps room for it
  assert.deepEqual([has("toast-stays"), has("toast-waits")], [false, true]);
  t.mock.timers.tick(8000);
  // A late click on Undo must not hit Reload
  assert.equal(text(), null);
  t.mock.timers.tick(1000);
  assert.equal(text(), "New version");
  assert.deepEqual([has("toast-stays"), has("toast-waits")], [true, true]);

  showToast("Solve deleted", ["Undo", () => (undone += 1)]);
  page["toast-action"].onclick();
  assert.deepEqual([undone, reloads, text()], [1, 0, null]);
  t.mock.timers.tick(1000);
  assert.equal(text(), "New version");

  hideToast();
  t.mock.timers.tick(1000);
  assert.equal(text(), "New version");
  page["toast-other"].onclick();
  assert.equal(text(), null);
  assert.ok(!has("toast-waits"));
  showToast("Solve deleted", ["Undo", () => {}]);
  t.mock.timers.tick(8000);
  assert.equal(text(), null);
});
