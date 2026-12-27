import { expect, test } from "@playwright/test";
import { expectSaved, expectScramble, openApp, savedSolves, startTimer } from "./helpers.js";
import { makeSignal, packetBytes } from "./stackmat-signal.js";

const RATE = 48000;

// Stands in for the microphone, and plays what window.playSignal gets
const fakeMicrophone = () => {
  navigator.mediaDevices.getUserMedia = async (wanted) => {
    window.askedFor = wanted;
    const context = new AudioContext({ sampleRate: 48000 });
    const out = context.createMediaStreamDestination();
    let free = 0;
    // One after the other: two at once would be noise
    window.playSignal = (samples) => {
      context.resume();
      const buffer = context.createBuffer(1, samples.length, 48000);
      buffer.copyToChannel(Float32Array.from(samples), 0);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(out);
      const at = Math.max(free, context.currentTime);
      source.start(at);
      free = at + buffer.duration;
    };
    window.microphone = out.stream.getTracks()[0];
    return out.stream;
  };
};

// Each packet three times, as a real timer never stops sending
const play = (page, packets) =>
  page.evaluate(
    (samples) => window.playSignal(samples),
    [
      ...makeSignal(
        packets.flatMap(([status, digits]) => Array(3).fill(packetBytes(status, digits))),
        { sampleRate: RATE, pauseBits: 40 }
      ),
    ]
  );

test("a solve on a Stackmat is saved with its scramble, once", async ({ page }) => {
  await page.addInitScript(fakeMicrophone);
  await openApp(page);
  await page.click("#settings-toggle");
  await page.selectOption("#entry-select", "stackmat");
  await page.keyboard.press("Escape");
  const status = page.locator("#stackmat-status");
  await expect(status).toContainText("No signal");
  expect((await page.evaluate(() => window.askedFor)).audio.autoGainControl).toBe(false);
  const scramble = await page.locator("#seq").textContent();

  await play(page, [["I", "00000"], ["A", "00000"], [" ", "00010"], [" ", "00520"]]);
  await expect(status).toHaveText("Stackmat connected");
  await expect(page.locator("#timer")).toHaveText("5.200");
  await expect(page.locator("body")).toHaveClass(/timing/);
  // A lost signal does not end the solve
  await expect(status).toContainText("No signal");
  await expect(page.locator("body")).toHaveClass(/timing/);

  await play(page, [["S", "01234"], ["S", "01234"], ["S", "01234"]]);
  await expect(page.locator("#timer")).toHaveText("12.340");
  await expect(page.locator("body")).not.toHaveClass(/timing/);
  await expectSaved(page, 1);
  const [saved] = await savedSolves(page);
  expect([saved.timeMs, saved.scramble]).toEqual([12340, scramble]);
  await expectScramble(page);
  await play(page, [["I", "00000"], ["I", "00000"]]);
  await expect(page.locator("#timer")).toHaveText("0.000");
  await expectSaved(page, 1);

  // Lets go of the microphone, and Space works again
  await page.click("#settings-toggle");
  await page.selectOption("#entry-select", "timer");
  await expect(status).toBeHidden();
  expect(await page.evaluate(() => window.microphone.readyState)).toBe("ended");
  await page.keyboard.press("Escape");
  await startTimer(page);
});

test("a blocked microphone is explained", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("no", "NotAllowedError");
    };
  });
  await openApp(page, { settings: { entryMode: "stackmat" } });
  await expect(page.locator("#stackmat-status")).toContainText("The microphone is blocked");
});

test("with a Stackmat inspection survives its reset button, and counts from its start", async ({ page }) => {
  await page.addInitScript(fakeMicrophone);
  await openApp(page, { settings: { entryMode: "stackmat", inspectionEnabled: true } });
  await page.keyboard.press("Space");
  await expect(page.locator("body")).toHaveClass(/inspecting/);
  await expect(page.locator("#stackmat-status")).toContainText("No signal");
  await play(page, [["S", "00900"], ["I", "00000"], ["I", "00000"]]);
  await expect(page.locator("#stackmat-status")).toHaveText("Stackmat connected");
  await expect(page.locator("body")).toHaveClass(/inspecting/);
  await play(page, [[" ", "00010"], [" ", "00020"]]);
  await expect(page.locator("body")).toHaveClass(/timing/);
  await expect(page.locator("body")).not.toHaveClass(/inspecting/);

  // Escape throws this solve away, also when the Stackmat stops later
  await page.keyboard.press("Escape");
  await play(page, [[" ", "00100"], ["S", "00200"], ["I", "00000"], [" ", "00010"], ["S", "00300"]]);
  await expectSaved(page, 1);
  expect((await savedSolves(page))[0].timeMs).toBe(3000);
});

test("with a Stackmat an inspection left alone ends", async ({ page }) => {
  await page.addInitScript(fakeMicrophone);
  await openApp(page, { settings: { entryMode: "stackmat", inspectionEnabled: true } });
  await page.clock.install();
  await page.keyboard.press("Space");
  await page.clock.fastForward(18_000);
  await expect(page.locator("body")).toHaveClass(/inspecting/);
  await page.clock.fastForward(45_000);
  await expect(page.locator("body")).not.toHaveClass(/inspecting/);
});

test("two open tabs save a solve on a Stackmat once, in the one you look at", async ({ page, context }) => {
  await context.addInitScript(fakeMicrophone);
  await openApp(page, { settings: { entryMode: "stackmat" } });
  const other = await context.newPage();
  await openApp(other);
  // A browser listens only after a first tap or key
  for (const tab of [page, other]) {
    await expect(tab.locator("#stackmat-status")).toHaveText(/press a key|No signal/);
    await tab.keyboard.press("Shift");
  }
  const hear = async (packets) => {
    for (const tab of [page, other]) {
      await expect(tab.locator("#stackmat-status")).toHaveText(/No signal|connected/);
      await play(tab, packets);
    }
  };
  const start = [["I", "00000"], [" ", "00010"], [" ", "00020"]];
  const scramble = await other.locator("#seq").textContent();
  await hear(start);
  await expect(other.locator("body")).toHaveClass(/timing/);
  await hear([["S", "01234"], ["S", "01234"]]);
  await expect(other.locator("#timer")).toHaveText("12.340");
  await page.waitForTimeout(500);
  expect((await savedSolves(page)).map((solve) => solve.scramble)).toEqual([scramble]);

  // Back to the first one, which hears of it twice: visible, and in focus
  const show = (tab, isShown) =>
    tab.evaluate((shown) => {
      Object.defineProperty(document, "visibilityState", { get: () => (shown ? "visible" : "hidden"), configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      if (shown) {
        window.dispatchEvent(new Event("focus"));
      }
    }, isShown);
  for (const [tab, away, count] of [[page, other, 2], [other, page, 3]]) {
    await show(away, false);
    await show(tab, true);
    await hear(start);
    await expect(tab.locator("body")).toHaveClass(/timing/);
    await expect(away.locator("body")).not.toHaveClass(/timing/);
    const own = await tab.locator("#seq").textContent();
    await hear([["S", "00800"], ["S", "00800"]]);
    await expect(tab.locator("#timer")).toHaveText("8.000");
    await page.waitForTimeout(500);
    const saved = await savedSolves(page);
    expect([saved.length, saved[0].scramble]).toEqual([count, own]);
  }

  // Taken away in the middle of a solve
  await play(other, start);
  await expect(other.locator("body")).toHaveClass(/timing/);
  await show(page, true);
  await expect(other.locator("body")).not.toHaveClass(/timing/);
  await show(page, false);
  await show(other, true);
  await play(other, [["S", "00900"], ["S", "00900"]]);

  // The one that is left takes over
  await other.close();
  await play(page, start);
  await expect(page.locator("body")).toHaveClass(/timing/);
  await play(page, [["S", "00900"], ["S", "00900"]]);
  await expectSaved(page, 4);

  // Nothing is held once the Stackmat is off
  await page.click("#settings-toggle");
  await page.selectOption("#entry-select", "timer");
  const held = () => page.evaluate(async () => (await navigator.locks.query()).held.length);
  await expect.poll(held).toBe(0);
});
