import { expect, test } from "@playwright/test";
import {
  expectSaved,
  expectScramble,
  openApp,
  savedSolves,
  solve,
  startTimer,
} from "./helpers.js";

test("a solve is timed, saved with its scramble, and still there after a reload", async ({
  page,
}) => {
  await openApp(page);
  const scramble = await page.locator("#seq").textContent();
  await startTimer(page);
  await page.waitForTimeout(300);
  await page.keyboard.press("j");
  await expectSaved(page, 1);
  const [saved] = await savedSolves(page);
  expect(saved.scramble).toBe(scramble);
  expect(saved.timeMs).toBeGreaterThan(250);
  await expect(page.locator("#seq")).not.toHaveText(scramble);
  await page.reload();
  await expect(page.locator("#stat-best")).not.toHaveText("--");
});

test("a short press does not start the clock", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    for (const type of ["keydown", "keyup"]) {
      document.dispatchEvent(new KeyboardEvent(type, { key: " ", code: "Space", bubbles: true }));
    }
  });
  await page.waitForTimeout(500);
  await expect(page.locator("body")).not.toHaveClass(/holding|timing/);
});

test("letting go behind an open panel does not start the clock", async ({ page }) => {
  await openApp(page);
  await page.keyboard.down("Space");
  await expect(page.locator("body")).toHaveClass(/ready/);
  await page.click("#settings-toggle");
  await page.keyboard.up("Space");
  await expect(page.locator("body")).not.toHaveClass(/ready|timing/);
});

test("the other hand cannot clear the next scramble", async ({ page }) => {
  await openApp(page, { settings: { cubeType: "4x4" } });
  await startTimer(page);
  await page.evaluate(() => {
    for (const key of ["j", "f", "z"]) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    }
  });
  await expectScramble(page);
  await expectSaved(page, 1);
});

test("inspection runs first, and Escape throws it away", async ({ page }) => {
  await openApp(page, { settings: { inspectionEnabled: true } });
  await page.keyboard.press("Space");
  await expect(page.locator("#inspection")).toHaveText(/Inspection 1[45]\./);
  await page.keyboard.press("Escape");
  await expect(page.locator("#inspection")).toBeHidden();
  await expectSaved(page, 0);
});

test("+2 and DNF change the last solve", async ({ page }) => {
  await openApp(page);
  await startTimer(page);
  await page.keyboard.press("Space");
  await page.click('[data-penalty="plus2"]');
  await expect(page.locator("#timer")).toHaveText(/^2\./);
  await page.click('[data-penalty="dnf"]');
  await expect(page.locator("#timer")).toHaveText("DNF");
  await expect.poll(async () => (await savedSolves(page))[0].penalty).toBe("dnf");
});

test("the clock follows a change to the last solve in the history", async ({ page }) => {
  await openApp(page);
  await startTimer(page);
  await page.keyboard.press("Space");
  await page.click("#stats-toggle");
  await page.click('[data-tab="history"]');
  await page.locator(".solve-penalty").selectOption("dnf");
  await expect(page.locator("#timer")).toHaveText("DNF");
  await page.click(".solve-delete");
  await expect(page.locator("#timer")).toHaveText("0.000");
  await expectSaved(page, 0);
  await page.click("#toast-action");
  await expect(page.locator("#timer")).toHaveText("DNF");
  await expectSaved(page, 1);
});

test("keys change the last solve, and a delete can be taken back", async ({ page }) => {
  await openApp(page);
  await startTimer(page);
  await page.keyboard.press("Space");
  // Keys are ignored for a moment after a stop
  await page.waitForTimeout(600);
  await page.keyboard.press("2");
  await expect.poll(async () => (await savedSolves(page))[0].penalty).toBe("plus2");
  await page.keyboard.press("x");
  await expect(page.locator("#timer")).toHaveText("DNF");
  await page.keyboard.press("Delete");
  await expectSaved(page, 0);
  await page.click("#toast-action");
  await expect.poll(async () => (await savedSolves(page))[0]?.penalty).toBe("dnf");
  await expect(page.locator("#toast")).toBeHidden();
});

test("a record is announced, and gone when the solve becomes a DNF", async ({ page }) => {
  await openApp(page, { solves: [solve("a", { timeMs: 60000 }), solve("b", { timeMs: 50000 })] });
  const note = page.locator("#case-note");
  await expect(note).toBeHidden();
  await startTimer(page);
  await page.keyboard.press("Space");
  await expect(note).toHaveText("New best single");
  await page.click('[data-penalty="dnf"]');
  await expect(note).toBeHidden();
  await page.click('[data-penalty="dnf"]');
  await expect(note).toBeVisible();
  await page.click("#settings-toggle");
  await page.click("#inspection-toggle");
  await page.keyboard.press("Escape");
  // Keys right after a stop are ignored
  await page.waitForTimeout(500);
  await page.keyboard.press("Space");
  await expect(note).toBeHidden();
  await expect(page.locator("#timer-hint")).toBeVisible();
});

test("Enter that only confirms a word in Japanese or Chinese keeps the note open", async ({ page }) => {
  await openApp(page, { solves: [solve("a")] });
  await page.click("#stats-toggle");
  await page.click('[data-tab="history"]');
  await page.click(".solve-note-button");
  const enter = (init) =>
    page.locator(".solve-note").evaluate(
      (field, options) => field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, ...options })),
      init
    );
  await enter({ isComposing: true, keyCode: 229 });
  // Safari is done composing by then
  await enter({ keyCode: 229 });
  await expect(page.locator(".solve-note")).toBeVisible();
  // An Android keyboard may still have the last word open at a real Enter
  await enter({ isComposing: true, keyCode: 13 });
  await expect(page.locator(".solve-note")).toHaveCount(0);
});

test("no solve starts without its scramble after a demo closed half way", async ({ page }) => {
  await openApp(page);
  const scramble = await page.locator("#seq").textContent();
  await page.click("#settings-toggle");
  await page.click("#tutorial-open");
  await expect(async () => {
    if (!(await page.locator("#tutorial-play").isVisible())) {
      await page.click("#tutorial-next");
    }
    await page.click("#tutorial-play", { timeout: 300 });
  }).toPass();
  // The timer waits for it, without saying that a new one is made
  await expect(page.locator("#seq")).toHaveClass(/scramble-loading/);
  expect(await page.locator("#seq").evaluate((e) => getComputedStyle(e, "::after").content)).toBe("none");
  await page.keyboard.press("Escape");
  await expect(page.locator("#seq")).toHaveText(scramble);
  await startTimer(page);
  await page.keyboard.press("Space");
  await expectSaved(page, 1);
  expect((await savedSolves(page))[0].scramble).toBe(scramble.trim());
});

test("a note on a solve is saved", async ({ page }) => {
  await openApp(page, { solves: [solve("a")] });
  await page.click("#stats-toggle");
  await page.click('[data-tab="history"]');
  await page.click(".solve-note-button");
  await page.fill(".solve-note", "PLL skip");
  await page.keyboard.press("Enter");
  await expect(page.locator(".solve-about")).toContainText("PLL skip");
  await expect.poll(async () => (await savedSolves(page))[0].comment).toBe("PLL skip");
  // A click elsewhere saves the note and still does its own job
  await page.click(".solve-note-button");
  await page.fill(".solve-note", "Lucky");
  await page.click(".solve-delete");
  await expectSaved(page, 0);
  await page.click("#toast-action");
  await expect(page.locator(".solve-about")).toContainText("Lucky");
});

test("the cube is drawn again after the browser took its graphics memory", async ({ page }) => {
  await openApp(page);
  const cube = page.locator("#three-cube-container");
  const before = await cube.screenshot();
  await page.evaluate(async () => {
    const canvas = document.querySelector("#three-cube-container canvas");
    const lost = canvas.getContext("webgl2").getExtension("WEBGL_lose_context");
    lost.loseContext();
    await new Promise((resolve) => setTimeout(resolve, 200));
    lost.restoreContext();
  });
  await expect.poll(async () => (await cube.screenshot()).equals(before)).toBe(true);
});

test("a typed time is saved", async ({ page }) => {
  await openApp(page, { settings: { entryMode: "typing" } });
  await page.fill("#typed-time", "1:02.50+");
  await page.keyboard.press("Enter");
  await expectSaved(page, 1);
  expect((await savedSolves(page))[0]).toMatchObject({ timeMs: 60500, penalty: "plus2" });
});

test("the PLL trainer saves which case it was", async ({ page }) => {
  await openApp(page, { settings: { cubeType: "PLL" } });
  await startTimer(page);
  await page.keyboard.press("Space");
  await expect(page.locator("#case-note")).toContainText("perm");
  await expectSaved(page, 1);
  expect((await savedSolves(page))[0].caseId).toBeTruthy();
});

test("training skips inspection and lists the algorithms", async ({ page }) => {
  await openApp(page, { settings: { inspectionEnabled: true } });
  await page.selectOption("#cube-select", "PLL");
  await expect(page.locator("#seq")).toHaveAttribute("data-case-id", /./);
  await expect(page.locator("#timer-hint")).toHaveText("Hold Space or the timer, let go to start");
  await page.evaluate(() => document.activeElement.blur());
  await startTimer(page);
  await page.keyboard.press("Space");
  await expectSaved(page, 1);
  await page.click("#stats-toggle");
  await page.click('[data-tab="cases"]');
  await expect(page.locator(".case-alg").first()).toBeVisible();
});

test("your own algorithm for a case takes the place of ours, and empty brings ours back", async ({ page }) => {
  await openApp(page, {
    settings: { cubeType: "PLL", entryMode: "typing", skippedCases: ["PLL H"], algorithms: { "PLL H": "<img src=x onerror=alert(1)>" } },
  });
  await page.fill("#typed-time", "3.21");
  await page.press("#typed-time", "Enter");
  const note = page.locator("#case-note");
  await expect(note).toContainText(" perm: ");
  const [name, ours] = (await note.textContent()).split(": ");
  await page.click("#stats-toggle");
  await page.click('[data-tab="cases"]');
  const row = page.locator("#case-rows tr", { hasText: name });
  const field = row.locator("input.case-own");
  // Whatever an imported file holds stays text
  await expect(page.locator("#case-rows")).toContainText("<img src=x onerror=alert(1)>");
  await expect(page.locator("#case-rows img")).toHaveCount(0);
  await row.locator(".case-alg").click();
  await expect(field).toBeFocused();
  // Typed, as a filled field sends other events
  await field.fill("");
  await field.pressSequentially("  R U2 R' U'  ");
  await field.press("Enter");
  const settings = () => page.evaluate(() => JSON.parse(localStorage.rubiksCubeSettings).settings);
  expect((await settings()).skippedCases).toEqual(["PLL H"]);
  await expect(row.locator(".case-alg")).toHaveText("R U2 R' U'");
  await expect(row.locator(".case-alg")).toBeFocused();
  await expect(note).toHaveText(`${name}: R U2 R' U'`);
  await page.reload();
  await page.click("#stats-toggle");
  await page.click('[data-tab="cases"]');
  await expect(row.locator(".case-alg")).toHaveText("R U2 R' U'");
  await row.locator(".case-alg").click();
  await field.fill("");
  await field.press("Enter");
  await expect(row.locator(".case-alg")).toHaveText(ours);
});

test("a training scramble confirmed as it is keeps its case", async ({ page }) => {
  await openApp(page, { settings: { cubeType: "PLL" } });
  const caseId = await page.locator("#seq").getAttribute("data-case-id");
  page.once("dialog", (dialog) => dialog.accept(dialog.defaultValue()));
  await page.click("#scramble-edit");
  await expect(page.locator("#seq")).toHaveAttribute("data-case-id", caseId);
});

test("an own algorithm and the cases switched off survive another tab, and one without spaces fits a phone", async ({ page, context }) => {
  await openApp(page, { settings: { cubeType: "PLL" } });
  const other = await context.newPage();
  await other.goto(page.url());
  await expectScramble(other, 6);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.click("#stats-toggle");
  await page.click('[data-tab="cases"]');
  await page.locator(".case-alg").first().click();
  await page.fill(".case-own", "R2UR'UR'U'RU'R2U'DR'URD'R2UR'UR'U'RU'R2U'DR'URD'");
  await page.press(".case-own", "Enter");
  await page.locator('#case-rows input[value="T"]').uncheck();
  const tooWide = await page.locator("#stats-panel .panel-content").evaluate((e) => e.scrollWidth - e.clientWidth);
  expect(tooWide).toBeLessThanOrEqual(0);
  await page.keyboard.press("Escape");
  await page.click("#settings-toggle");
  await Promise.all([page.waitForEvent("download"), page.click("#export-json")]);
  await other.bringToFront();
  await startTimer(other);
  await other.keyboard.press("Space");
  await expectSaved(other, 1);
  const saved = await other.evaluate(() => JSON.parse(localStorage.rubiksCubeSettings).settings);
  expect(Object.values(saved.algorithms)).toHaveLength(1);
  expect(saved.skippedCases).toEqual(["PLL T"]);
  expect(saved.lastExportAt).toBeTruthy();
});

test("a cleared scramble can be taken back, until there is a new one", async ({ page }) => {
  await openApp(page, { settings: { cubeType: "PLL" } });
  const seq = page.locator("#seq");
  await expectScramble(page, 6);
  const [scramble, caseId] = [await seq.textContent(), await seq.getAttribute("data-case-id")];
  await page.keyboard.press("z");
  await expect(seq).toHaveText("");
  await expect(page.locator("#toast")).toContainText("Scramble cleared");
  await page.keyboard.press("Control+z");
  await expect(seq).toHaveText(scramble);
  await expect(seq).toHaveAttribute("data-case-id", caseId);
  await page.keyboard.press("z");
  await page.keyboard.press("g");
  await expectScramble(page, 6);
  await expect(page.locator("#toast")).toBeHidden();
});

test("clearing the scramble leaves the Undo of a delete, and its own goes when a solve begins", async ({ page }) => {
  await openApp(page);
  await startTimer(page);
  await page.keyboard.press("j");
  await expectSaved(page, 1);
  await expectScramble(page);
  // Keys right after a stop are ignored
  await page.waitForTimeout(600);
  await page.keyboard.press("Delete");
  await expectSaved(page, 0);
  await page.keyboard.press("z");
  await expect(page.locator("#seq")).toHaveText("");
  await page.keyboard.press("Control+z");
  await expectSaved(page, 1);
  await page.keyboard.press("p");
  await expectScramble(page);
  await page.keyboard.press("z");
  await expect(page.locator("#toast")).toContainText("Scramble cleared");
  await page.keyboard.down("Space");
  await expect(page.locator("#toast")).toBeHidden();
});

test("a cancelled inspection puts the last time back on the clock", async ({ page }) => {
  await openApp(page, { settings: { entryMode: "typing", inspectionEnabled: true } });
  await page.fill("#typed-time", "12.34");
  await page.press("#typed-time", "Enter");
  await expectSaved(page, 1);
  await expectScramble(page);
  await page.click("#settings-toggle");
  await page.selectOption("#entry-select", "timer");
  await page.keyboard.press("Escape");
  await page.evaluate(() => document.activeElement.blur());
  for (const cancel of [() => page.keyboard.press("Escape"), () => page.click("#inspection-cancel")]) {
    await page.keyboard.press("Space");
    await expect(page.locator("body")).toHaveClass(/inspecting/);
    await cancel();
    await expect(page.locator("body")).not.toHaveClass(/inspecting/);
    await expect(page.locator("#timer")).toHaveText("12.340");
  }
  // Only a second click on Cancel is ignored there, not one after Escape
  await page.waitForTimeout(600);
  await page.keyboard.press("Space");
  await page.keyboard.press("Escape");
  await page.click('[data-penalty="dnf"]');
  await expect(page.locator("#timer")).toHaveText("DNF");
});

test("S opens the statistics", async ({ page }) => {
  await openApp(page);
  await page.keyboard.press("s");
  await expect(page.locator("#stats-panel")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#stats-panel")).toBeHidden();
});

test("the hint says what the next press does", async ({ page }) => {
  await openApp(page, { settings: { inspectionEnabled: true } });
  await expect(page.locator("#timer-hint")).toHaveText("Press Space or the timer to inspect");
  await page.keyboard.press("Space");
  await expect(page.locator("#timer-hint")).toHaveText("Hold Space or the timer, let go to start");
  await page.keyboard.press("Escape");
  await expect(page.locator("#timer-hint")).toHaveText("Press Space or the timer to inspect");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  test("holding the timer starts it, a touch anywhere stops it", async ({ page }) => {
    await openApp(page);
    const client = await page.context().newCDPSession(page);
    const touch = (type, touchPoints) =>
      client.send("Input.dispatchTouchEvent", { type, touchPoints });
    const box = await page.locator("#timer").boundingBox();
    await touch("touchStart", [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }]);
    await expect(page.locator("body")).toHaveClass(/ready/);
    await touch("touchEnd", []);
    await expect(page.locator("body")).toHaveClass(/timing/);
    // A stop within 150 ms counts as a bounce
    await page.waitForTimeout(160);
    await page.locator("#settings-toggle").tap();
    await expectSaved(page, 1);
    await expect(page.locator("#settings-panel")).toBeHidden();
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(page.viewportSize().width);
  });

  test("a stop on the cube picker does not open it, and there is room beside the digits to start", async ({ page }) => {
    await openApp(page);
    const client = await page.context().newCDPSession(page);
    const touch = (type, touchPoints) => client.send("Input.dispatchTouchEvent", { type, touchPoints });
    const middle = ({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 });
    const digits = middle(await page.locator("#timer").boundingBox());
    await touch("touchStart", [{ x: 60, y: digits.y }]);
    await expect(page.locator("body")).toHaveClass(/ready/);
    await touch("touchEnd", []);
    await expect(page.locator("body")).toHaveClass(/timing/);
    await page.waitForTimeout(160);
    await touch("touchStart", [middle(await page.locator("#cube-select").boundingBox())]);
    await touch("touchEnd", []);
    await expectSaved(page, 1);
    expect(await page.evaluate(() => document.activeElement.id)).not.toBe("cube-select");
  });

  test("inspection can be cancelled by touch, and its scramble cannot be swapped", async ({ page }) => {
    await openApp(page, { settings: { inspectionEnabled: true } });
    const scramble = await page.locator("#seq").textContent();
    await page.locator("#timer").tap();
    await expect(page.locator("body")).toHaveClass(/inspecting/);
    await page.locator(".generate").tap();
    await expect(page.locator("#seq")).toHaveText(scramble);
    await page.locator("#inspection-cancel").tap();
    await expect(page.locator("body")).not.toHaveClass(/inspecting/);
    await expect(page.locator("#inspection-cancel")).toBeHidden();
    await expectSaved(page, 0);
  });

  test("long times and every Settings button fit a 320 px screen", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openApp(page, { settings: { entryMode: "typing" } });
    for (let count = 1; count <= 12; count += 1) {
      await expect(page.locator("#seq .scramble-move").first()).toBeVisible();
      await page.fill("#typed-time", "12:34.567");
      await page.keyboard.press("Enter");
      await expectSaved(page, count);
    }
    await expect(page.locator("#timer")).toHaveText("12:34.567");
    await expect(page.locator("#stat-ao12")).toHaveText("12:34.567");
    // Not innerWidth: a phone makes that as wide as what is on the page
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(320);
    const bar = await page.locator(".stats-bar").evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(bar).toBeLessThanOrEqual(0);
    await page.click("#settings-toggle");
    const cutOff = await page
      .locator("#settings-panel button")
      .evaluateAll((all) => all.filter((b) => b.getBoundingClientRect().right > innerWidth).length);
    expect(cutOff).toBe(0);
  });

  test("the hint fits on one line and names no keys", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openApp(page);
    const hint = page.locator("#timer-hint");
    await expect(hint).toHaveText("Hold the timer, let go to start");
    const lines = await hint.evaluate(
      (element) => element.offsetHeight / parseFloat(getComputedStyle(element).fontSize)
    );
    expect(lines).toBeLessThan(2);
  });
});

// Numpad5 is the Clear key while Num Lock is off
for (const key of ["Delete", "End", "CapsLock", "Numpad5"]) {
  test(`${key} stops the clock too, and changes nothing else`, async ({ page }) => {
    await openApp(page);
    await startTimer(page);
    await page.keyboard.press(key);
    await expect(page.locator("body")).not.toHaveClass(/timing/);
    await page.waitForTimeout(300);
    await expectSaved(page, 1);
  });
}

test("a key or mouse that bounces does not stop the clock it just started", async ({ page }) => {
  await openApp(page);
  // By hand, as real presses cannot come this close together
  const send = (type, extra) =>
    page.evaluate(
      ([name, init]) => document.body.dispatchEvent(new KeyboardEvent(name, { bubbles: true, key: " ", ...init })),
      [type, { code: "Space", ...extra }]
    );
  await send("keydown");
  await expect(page.locator("body")).toHaveClass(/ready/);
  await page.evaluate(() => {
    const press = (type) =>
      document.body.dispatchEvent(new KeyboardEvent(type, { bubbles: true, key: " ", code: "Space" }));
    press("keyup");
    press("keydown");
    press("keyup");
  });
  await expect(page.locator("body")).toHaveClass(/timing/);
  await page.waitForTimeout(250);
  await expect(page.locator("body")).toHaveClass(/timing/);
  await send("keydown");
  await send("keyup");
  await expectSaved(page, 1);
  expect((await savedSolves(page))[0].timeMs).toBeGreaterThan(240);
});

test("a Space key that reports another code starts the clock too", async ({ page }) => {
  await openApp(page);
  const send = (type) =>
    page.evaluate(
      (name) => document.body.dispatchEvent(new KeyboardEvent(name, { bubbles: true, key: " ", code: "" })),
      type
    );
  await send("keydown");
  await expect(page.locator("body")).toHaveClass(/ready/);
  await send("keyup");
  await expect(page.locator("body")).toHaveClass(/timing/);
  // And stops it, also with a panel open
  await page.waitForTimeout(160);
  await page.evaluate(() => document.getElementById("settings-panel").classList.remove("hide"));
  await send("keydown");
  await expectSaved(page, 1);
});

test("the cube stays sharp when the page is zoomed", async ({ page }) => {
  await openApp(page);
  const canvas = page.locator("#three-cube-container canvas");
  await expect(canvas).toBeVisible();
  const cdp = await page.context().newCDPSession(page);
  // The same window: more zoom is less room, with more dots for each pixel
  const zoom = (factor) =>
    cdp.send("Emulation.setDeviceMetricsOverride", {
      width: Math.round(2560 / factor),
      height: Math.round(1300 / factor),
      deviceScaleFactor: factor,
      mobile: false,
    });
  const size = () => canvas.evaluate((c) => [c.clientWidth, c.width]);
  await zoom(1);
  await expect.poll(size).toEqual([400, 400]);
  // On a big screen the cube keeps its size
  await zoom(1.25);
  await expect.poll(size).toEqual([400, 500]);
  await zoom(2);
  await expect.poll(async () => (([shown, dots]) => dots / shown)(await size())).toBe(2);
});

test("a double click on Cancel does not change the last solve", async ({ page }) => {
  await openApp(page, { settings: { inspectionEnabled: true } });
  await page.keyboard.press("Space");
  await startTimer(page);
  await page.keyboard.press("Space");
  await expectSaved(page, 1);
  await page.waitForTimeout(600);
  const dnf = page.locator('.last-solve [data-penalty="dnf"]');
  const spot = await dnf.boundingBox();
  await page.keyboard.press("Space");
  await expect(page.locator("#inspection-cancel")).toBeVisible();
  await page.mouse.dblclick(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await expect(page.locator("#inspection-cancel")).toBeHidden();
  await page.waitForTimeout(600);
  await expectSaved(page, 1);
  expect((await savedSolves(page))[0].penalty).toBe("ok");
  await dnf.click();
  await expect.poll(async () => (await savedSolves(page))[0].penalty).toBe("dnf");
});

test("a start after 17 seconds of inspection is a DNF, not lost", async ({ page }) => {
  await openApp(page, { settings: { inspectionEnabled: true } });
  await page.clock.install();
  await page.keyboard.press("Space");
  await page.clock.runFor(18000);
  await expect(page.locator("#inspection")).toHaveText("DNF");
  await page.keyboard.down("Space");
  await page.clock.runFor(400);
  await page.keyboard.up("Space");
  await expect(page.locator("body")).toHaveClass(/timing/);
  await page.clock.runFor(1000);
  await page.keyboard.press("Space");
  await expectSaved(page, 1);
  expect((await savedSolves(page))[0].penalty).toBe("dnf");
});

test("a forgotten inspection ends by itself after a minute, without a solve", async ({ page }) => {
  await openApp(page, { settings: { inspectionEnabled: true } });
  await page.clock.install();
  await page.keyboard.press("Space");
  await page.clock.runFor(16500);
  await expect(page.locator("#inspection")).toContainText("+2");
  await page.clock.fastForward(44000);
  await expect(page.locator("body")).not.toHaveClass(/inspecting/);
  await expect(page.locator("#inspection")).toBeHidden();
  await expect(page.locator("#timer-hint")).toHaveText("Inspection ran out, start again");
  await expect(page.locator("#saved-time")).toHaveText("Inspection ran out, start again");
  await expectSaved(page, 0);
  await page.keyboard.press("Space");
  await expect(page.locator("#timer-hint")).not.toContainText("ran out");
});

test("inspection that ran out says so in place of the note on the last solve", async ({ page }) => {
  await openApp(page, { settings: { inspectionEnabled: true, entryMode: "typing" }, solves: [solve("a", { timeMs: 20000 })] });
  await page.fill("#typed-time", "10.00");
  await page.press("#typed-time", "Enter");
  const note = page.locator("#case-note");
  await expect(note).toContainText("New best single");
  await page.click("#settings-toggle");
  await page.selectOption("#entry-select", "timer");
  await page.keyboard.press("Escape");
  await expect(note).toBeVisible();
  await page.clock.install();
  await page.locator("body").press("Space");
  await page.clock.fastForward(60500);
  await expect(page.locator("#timer-hint")).toBeVisible();
  await expect(note).toBeHidden();
});

test("a solve starts from the scramble, also after turning the cube by hand", async ({ page }) => {
  await openApp(page, { settings: { inspectionEnabled: true } });
  const cube = page.locator("#three-cube-container");
  const before = await cube.screenshot();
  await page.keyboard.press("r");
  await expect.poll(async () => (await cube.screenshot()).equals(before)).toBe(false);
  await page.keyboard.press("Space");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await cube.screenshot()).equals(before)).toBe(true);
});

test("Tab stays inside an open dialog, and the page works again after it", async ({ page }) => {
  await openApp(page);
  await page.keyboard.press("?");
  for (let i = 0; i < 20; i += 1) {
    await page.keyboard.press("Tab");
    const outside = await page.evaluate(
      () => document.activeElement !== document.body && !document.activeElement.closest("#shortcuts-modal")
    );
    expect(outside).toBe(false);
  }
  await page.keyboard.press("Escape");
  await expect(page.locator("#shortcuts-modal")).toBeHidden();
  await startTimer(page);
});

test("the running time can be hidden", async ({ page }) => {
  await openApp(page, { settings: { hideTime: true } });
  await startTimer(page);
  await expect(page.locator("#timer")).toHaveText("Solving");
  await page.keyboard.press("Space");
  await expect(page.locator("#timer")).toHaveText(/^\d+\.\d{3}$/);
  await expectSaved(page, 1);
});

test("Back closes what is open and stays in the app", async ({ page }) => {
  await openApp(page);
  const settings = page.locator("#settings-panel");
  await page.click("#settings-toggle");
  await expect(settings).toBeVisible();
  await page.goBack();
  await expect(settings).toBeHidden();
  // Closed in the usual way, no step is left behind
  await page.click("#settings-toggle");
  await page.click("#shortcuts-open");
  await expect(page.locator("#shortcuts-modal")).toBeVisible();
  await page.click("#shortcuts-close");
  await expect.poll(() => page.evaluate(() => history.state)).toBe(null);
  await page.click("#stats-toggle");
  await expect(page.locator("#stats-panel")).toBeVisible();
});

test("the timer is on the screen for every cube, also with 100 moves on a phone", async ({ page }) => {
  await openApp(page);
  for (const [width, height, fits] of [[320, 568, false], [390, 664, true], [844, 390, true], [1280, 800, true]]) {
    await page.setViewportSize({ width, height });
    for (const cube of ["3x3", "5x5", "7x7"]) {
      await page.selectOption("#cube-select", cube);
      await expect(page.locator(`#seq[data-cube="${cube}"]:not(.scramble-loading)`)).toBeVisible();
      const [below, tooTall] = await page.evaluate(() => [
        document.getElementById("timer").getBoundingClientRect().bottom - innerHeight,
        document.documentElement.scrollHeight - innerHeight,
      ]);
      expect(below, `${cube} at ${width}x${height}`).toBeLessThan(0);
      if (fits) {
        expect(tooTall, `${cube} at ${width}x${height}`).toBeLessThanOrEqual(0);
      }
    }
  }
});

test("cross training plans in the inspection and shows a shortest cross", async ({ page }) => {
  await openApp(page, { settings: { inspectionEnabled: true } });
  await page.selectOption("#cube-select", "CROSS");
  await expect(page.locator("#seq")).toHaveAttribute("data-case-id", /[2-7]/);
  await page.click("#stats-toggle");
  await page.click('[data-tab="cases"]');
  await page.selectOption("#cross-color", "Green");
  await page.click('[data-cases="none"]');
  await page.locator('#case-rows input[value="4"]').check();
  await expect(page.locator("#seq")).toHaveAttribute("data-case-id", "4");
  await page.keyboard.press("Escape");
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press("Space");
  await expect(page.locator("body")).toHaveClass(/inspecting/);
  await startTimer(page);
  await page.keyboard.press("Space");
  await expect(page.locator("#case-note")).toHaveText(/^4-move cross: x'( [URFDLB][2']?){4}$/);
});

test("the screen stays on between solves, until nobody touched it for five minutes", async ({ page }) => {
  await page.addInitScript(() => {
    window.held = 0;
    Object.defineProperty(navigator, "wakeLock", {
      value: {
        request: async () => {
          const lock = new EventTarget();
          window.held += 1;
          lock.release = () => {
            window.held -= 1;
            lock.dispatchEvent(new Event("release"));
          };
          return lock;
        },
      },
    });
  });
  await page.clock.install();
  await openApp(page);
  const held = () => page.evaluate(() => window.held);
  expect(await held()).toBe(0);
  await page.keyboard.down("Space");
  await page.clock.runFor(400);
  await page.keyboard.up("Space");
  await page.clock.runFor(1000);
  await page.keyboard.press("Space");
  await expectSaved(page, 1);
  await page.clock.runFor(30_000);
  expect(await held()).toBe(1);
  await page.clock.fastForward(5 * 60_000);
  expect(await held()).toBe(0);
  await page.click("#stats-bar");
  expect(await held()).toBe(1);
});

test("the last five times and the count follow every change", async ({ page }) => {
  const times = [10000, 14000, 12000, 11000, 13000];
  await openApp(page, { solves: times.map((timeMs, i) => solve(`s${i}`, { timeMs })) });
  const line = page.locator("#last-times");
  await expect(line).toHaveText("5 solves: 13.000  11.000  12.000  (14.000)  (10.000)", { useInnerText: true });
  await startTimer(page);
  await page.keyboard.press("Space");
  await expect(line).toContainText("6 solves: 11.000  12.000  (14.000)  10.000  (0.");
  await page.click('[data-penalty="dnf"]');
  await expect(line).toContainText("(10.000)  (DNF(0.");
  await page.locator("#last-solve").getByRole("button", { name: "Delete" }).click();
  await expect(line).toContainText("5 solves:");
});

test("after a false start the same scramble can come back", async ({ page }) => {
  await openApp(page);
  const seq = page.locator("#seq");
  const first = await seq.textContent();
  await startTimer(page);
  await page.keyboard.press("Space");
  await expectSaved(page, 1);
  await expect(seq).not.toHaveText(first);
  await expectScramble(page);
  const second = await seq.textContent();
  await page.waitForTimeout(500);
  await page.keyboard.press("Delete");
  await page.getByRole("button", { name: "Same scramble" }).click();
  await expect(seq).toHaveText(first);
  await page.keyboard.press("p");
  await expect(seq).toHaveText(second);
  await startTimer(page);
  await page.keyboard.press("Space");
  await expectSaved(page, 1);
  expect((await savedSolves(page))[0].scramble).toBe(second);
});

test("the app runs without what iOS 15 does not have", async ({ page }) => {
  await page.addInitScript(() => {
    ["toReversed", "toSorted", "toSpliced", "with"].forEach((name) => delete Array.prototype[name]);
  });
  await openApp(page, { settings: { cubeType: "PLL" } });
  await startTimer(page);
  await page.keyboard.press("Space");
  await expectSaved(page, 1);
  await page.waitForTimeout(500);
  await page.keyboard.press("Delete");
  await page.click("#toast-action");
  await expectSaved(page, 1);
  await page.click("#stats-bar");
  await page.click('[data-tab="cases"]');
  await expect(page.locator("#case-rows tr")).toHaveCount(21);
});

test("the scramble is big enough to read from the table", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await openApp(page);
  expect(await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById("seq")).fontSize))).toBeGreaterThanOrEqual(18);
});

test("a cross belongs to its colour, and Z does not lose the scramble", async ({ page }) => {
  await openApp(page, { settings: { cubeType: "CROSS" } });
  const seq = page.locator("#seq");
  const first = await seq.textContent();
  await page.keyboard.press("z");
  await expect(seq).not.toHaveText(first);
  await page.keyboard.press("p");
  await expect(seq).toHaveText(first);

  await startTimer(page);
  await page.keyboard.press("Space");
  await expect(page.locator("#case-note")).toContainText(/^\d-move cross: \S/);
  await expectScramble(page);
  await page.locator("#last-solve").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("button", { name: "Same scramble" })).toBeVisible();
  const white = await seq.textContent();
  await page.click("#stats-bar");
  await page.click('[data-tab="cases"]');
  await expect(page.locator("#case-order")).toBeHidden();
  await page.selectOption("#cross-color", "Green");
  await expect(page.locator("#toast")).toBeHidden();
  await page.keyboard.press("Escape");
  await expectScramble(page);
  await expect(seq).not.toHaveText(white);
  const green = await seq.textContent();
  await page.keyboard.press("p");
  await expect(seq).toHaveText(green);
});

test("a slow cross length does not come up more often", async ({ page }) => {
  const times = { 2: 900000, 3: 900000, 4: 1, 5: 1, 6: 1, 7: 1 };
  await openApp(page, {
    settings: { cubeType: "CROSS" },
    solves: Object.entries(times).map(([caseId, timeMs]) => solve(caseId, { cubeType: "CROSS", caseId, timeMs })),
  });
  const seen = new Set();
  const seq = page.locator("#seq");
  for (let i = 0; i < 20; i += 1) {
    const before = await seq.textContent();
    await page.keyboard.press("g");
    await expect(seq).not.toHaveText(before);
    await expectScramble(page);
    seen.add(await seq.getAttribute("data-case-id"));
  }
  expect(seen.size).toBeGreaterThan(2);
});

test("the timer works before the 3D cube is there, and without it", async ({ page }) => {
  let letGo;
  const held = new Promise((resolve) => {
    letGo = resolve;
  });
  await page.route(/\/three-.*\.js/i, async (route) => {
    await held;
    await route.continue();
  });
  await openApp(page);
  await expect(page.locator("canvas")).toHaveCount(2);
  await startTimer(page);
  await page.keyboard.press("Space");
  await expectSaved(page, 1);
  await page.selectOption("#cube-select", "2x2");
  letGo();
  await expect(page.locator("#three-cube-container canvas")).toBeVisible();

  await page.unroute(/\/three-.*\.js/i);
  await page.route(/\/three-.*\.js/i, (route) => route.abort());
  await page.reload();
  await page.selectOption("#cube-select", "3x3");
  await expectScramble(page);
  await startTimer(page);
  await page.keyboard.press("Space");
  await expectSaved(page, 2);
});

test("a time typed after a click elsewhere goes into the field", async ({ page }) => {
  await openApp(page, { settings: { entryMode: "typing" } });
  await page.fill("#typed-time", "1234");
  await page.keyboard.press("Enter");
  await expectSaved(page, 1);
  await expectScramble(page);
  await page.click('[data-penalty="plus2"]');
  await page.keyboard.type("21250");
  await expect(page.locator("#typed-time")).toHaveValue("21250");
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press("Backspace");
  await expect(page.locator("#typed-time")).toHaveValue("2125");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await savedSolves(page)).map((one) => [one.timeMs, one.penalty])).toEqual([
    [21250, "ok"],
    [12340, "plus2"],
  ]);
});

test("the big cubes show their Mo3 beside the stats", async ({ page }) => {
  const list = [60000, 61000, 62000].map((timeMs, i) => solve(`s${i}`, { timeMs, cubeType: "7x7" }));
  await openApp(page, { solves: list });
  await page.selectOption("#cube-select", "7x7");
  await expect(page.locator("#stat-mo3")).toHaveText("1:01.000");
  await expect(page.locator("#stat-ao12")).toBeHidden();
  await page.selectOption("#cube-select", "3x3");
  await expect(page.locator("#stat-mo3")).toBeHidden();
  await expect(page.locator("#stat-ao12")).toBeVisible();
});

test("the letter keys work with Caps Lock on, and old records show their year", async ({ page }) => {
  await openApp(page, { solves: [solve("a", { createdAt: "2020-03-03T12:00:00.000Z" })] });
  const before = await page.locator("#seq").textContent();
  await page.keyboard.press("G");
  await expect(page.locator("#seq")).not.toHaveText(before);
  await expectScramble(page);
  await page.click("#stats-toggle");
  await expect(page.locator("#pb-list")).toContainText("2020");
});

test("keys work on a keyboard with other letters or an input method", async ({ page }) => {
  await openApp(page, { settings: { precision: 2 } });
  const press = (key, code, extra) =>
    page.evaluate(
      (init) => {
        for (const type of ["keydown", "keyup"]) {
          document.body.dispatchEvent(new KeyboardEvent(type, { ...init, bubbles: true }));
        }
      },
      { key, code, ...extra }
    );
  const seq = page.locator("#seq");
  const before = await seq.textContent();
  await press("п", "KeyG");
  await expect(seq).not.toHaveText(before);
  await expectScramble(page);
  await startTimer(page);
  await press("Process", "KeyG");
  await expectSaved(page, 1);
  await page.waitForTimeout(500);
  // The 2 of a French keyboard types this one without Shift
  await press("é", "Digit2");
  await expect(page.locator('[data-penalty="plus2"]')).toHaveAttribute("aria-pressed", "false");
  await press("ч", "KeyX");
  await expect.poll(async () => (await savedSolves(page))[0].penalty).toBe("dnf");
});

test("the way to hold the cube is told for the last layer only", async ({ page }) => {
  await openApp(page);
  const advice = page.locator("#yellow-top");
  for (const [cube, shown] of [["OLL", true], ["PLL", true], ["CROSS", false]]) {
    await page.selectOption("#cube-select", cube);
    await page.click("#stats-toggle");
    await page.click('[data-tab="cases"]');
    await expect(page.locator("#case-rows tr").first()).toBeVisible();
    await expect(advice).toBeVisible({ visible: shown });
    await page.keyboard.press("Escape");
  }
});

test("a solve is saved with sounds on in a browser that cannot play them", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    delete window.AudioContext;
    delete window.webkitAudioContext;
  });
  await openApp(page, { settings: { soundEnabled: true } });
  await startTimer(page);
  await page.keyboard.press("Space");
  await expectSaved(page, 1);
  expect(errors).toEqual([]);
});

test("a personal best opens its solve", async ({ page }) => {
  await openApp(page, {
    solves: [solve("b", { timeMs: 9000, scramble: "L2 D F" }), solve("a", { scramble: "R U F2" })],
  });
  await page.click("#stats-toggle");
  await page.locator("#pb-list button").first().click();
  await expect(page.locator("#average-title")).toHaveText("Single: 9.000");
  await expect(page.locator("#average-list")).toContainText("L2 D F");
  await page.click("#average-close");
  await expect(page.locator("#average-modal")).toBeHidden();
  await expect(page.locator("#pb-list button").first()).toBeFocused();
});

test("a list closed without a pick gives the keyboard back", async ({ page }) => {
  await openApp(page);
  await startTimer(page);
  await page.keyboard.press("Space");
  await expectSaved(page, 1);
  // Keys are ignored for a moment after a stop
  await page.waitForTimeout(600);
  const cube = page.locator("#cube-select");
  await cube.click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("2");
  await expect.poll(async () => (await savedSolves(page))[0].penalty).toBe("plus2");
  await expect(cube).toHaveValue("3x3");

  await cube.click();
  await page.keyboard.press("Escape");
  await startTimer(page);
  await page.keyboard.press("Space");
  await expectSaved(page, 2);

  // Reached with Tab after that, the list takes its keys again
  await page.waitForTimeout(600);
  await cube.click();
  await page.keyboard.press("Escape");
  await page.evaluate(() => document.activeElement.blur());
  await cube.focus();
  await page.keyboard.press("2");
  await expect(cube).toHaveValue("2x2");
  await expect(cube).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(cube).toHaveValue("3x3");
  await page.keyboard.press("ArrowDown");
  await expect(cube).toHaveValue("4x4");
  await expect(cube).toBeFocused();
});

test("clearing the history names the cube", async ({ page }) => {
  await openApp(page, {
    solves: [solve("a", { cubeType: "CROSS" })],
    settings: { cubeType: "CROSS" },
  });
  let message = "";
  page.on("dialog", (dialog) => {
    message = dialog.message();
    return dialog.dismiss();
  });
  await page.click("#stats-toggle");
  await page.click('[data-tab="history"]');
  await page.click("#clear-solves");
  await expect.poll(() => message).toBe("Delete 1 3x3 Cross solve from this session?");
});

test("the clock shows the last solve of the cube on screen", async ({ page }) => {
  await openApp(page);
  await startTimer(page);
  await page.waitForTimeout(200);
  await page.keyboard.press("Space");
  await expectSaved(page, 1);
  const time = await page.locator("#timer").textContent();
  await expect(page.locator("#saved-time")).toHaveText(time);
  await page.selectOption("#cube-select", "PLL");
  await expect(page.locator("#timer")).toHaveText("0.000");
  await page.selectOption("#cube-select", "3x3");
  await expect(page.locator("#timer")).toHaveText(time);
  await expect(page.locator('#last-solve [data-penalty="plus2"]')).toBeVisible();

  await page.click('#last-solve [data-penalty="dnf"]');
  await expect(page.locator("#saved-time")).toHaveText("DNF");
  page.on("dialog", (dialog) => dialog.accept("Evening"));
  await page.click("#settings-toggle");
  await page.click("#session-new");
  await expect(page.locator("#timer")).toHaveText("0.000");
  await expect(page.locator("#saved-time")).toBeEmpty();
});

test("Ctrl+Z takes back a delete, also with the history open", async ({ page }) => {
  await openApp(page, { solves: [solve("a")] });
  await startTimer(page);
  await page.keyboard.press("Space");
  await expectSaved(page, 2);
  await page.waitForTimeout(600);
  await page.keyboard.press("Backspace");
  await expectSaved(page, 1);
  await page.keyboard.press("Control+z");
  await expectSaved(page, 2);
  // Nothing left to take back
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Backspace");
  await expectSaved(page, 1);
  // Redo elsewhere, and the letter with Caps Lock on
  await page.keyboard.press("Control+Shift+Z");
  await page.waitForTimeout(300);
  await expectSaved(page, 1);
  await page.evaluate(() =>
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Z", code: "KeyZ", ctrlKey: true, bubbles: true })
    )
  );
  await expectSaved(page, 2);
  await page.click("#stats-toggle");
  await page.click('[data-tab="history"]');
  await page.locator(".solve-delete").last().click();
  await expectSaved(page, 1);
  await page.keyboard.press("Control+z");
  await expectSaved(page, 2);
});

test.describe("on the smallest phones", () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });

  test("the shortcuts close, and buttons are big enough to tap", async ({ page }) => {
    await openApp(page, { solves: Array.from({ length: 5 }, (_, i) => solve(`s${i}`)) });
    await page.click("#settings-toggle");
    await page.click("#shortcuts-open");
    await expect(page.locator("#shortcuts-title")).toBeInViewport();
    await page.locator("#shortcuts-close").tap({ timeout: 5000 });
    await expect(page.locator("#shortcuts-modal")).toBeHidden();
    await page.click("#stats-toggle");
    const heightOf = async (selector) => (await page.locator(selector).first().boundingBox()).height;
    expect(await heightOf(".average-button")).toBeGreaterThanOrEqual(44);
    await page.click('[data-tab="history"]');
    const box = await page.locator(".solve-delete").first().boundingBox();
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    await page.locator(".solve-delete").first().click();
    expect(await heightOf("#toast-action")).toBeGreaterThanOrEqual(44);
  });
});

test("switching all cases on or off can be taken back, and keeps the scramble it can", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openApp(page, { settings: { cubeType: "PLL" } });
  const scramble = page.locator("#seq");
  const count = page.locator("#case-count");
  const box = (id) => page.locator(`#case-rows input[value="${id}"]`);
  const shown = await scramble.getAttribute("data-case-id");
  const before = await scramble.textContent();
  const other = shown === "T" ? "Y" : "T";
  await page.click("#stats-toggle");
  await page.click('[data-tab="cases"]');
  // The case on screen can still come up
  await box(other).uncheck();
  await expect(count).toHaveText("20 of 21 on");
  await expect(scramble).toHaveText(before);

  await page.click('[data-cases="none"]');
  await expect(count).toHaveText("None on, so all come up");
  await page.click("#toast-action");
  await expect(count).toHaveText("20 of 21 on");
  await expect(box(other)).not.toBeChecked();
  await page.click('[data-cases="all"]');
  await expect(count).toHaveText("21 of 21 on");
  await page.keyboard.press("Control+z");
  await expect(count).toHaveText("20 of 21 on");
  await expect(scramble).toHaveText(before);

  // Now it cannot
  await box(shown).uncheck();
  await expect(scramble).toHaveAttribute("data-case-id", /./);
  expect([shown, other]).not.toContain(await scramble.getAttribute("data-case-id"));

  // Taken back from another cube
  await page.click('[data-cases="none"]');
  await page.keyboard.press("Escape");
  await page.selectOption("#cube-select", "3x3");
  await page.keyboard.press("Control+z");
  await page.selectOption("#cube-select", "PLL");
  await page.click("#stats-toggle");
  await page.click('[data-tab="cases"]');
  await expect(count).toHaveText("19 of 21 on");
  expect(errors).toEqual([]);
});

test("switching a case off leaves the undo of a delete alone", async ({ page }) => {
  await openApp(page, { settings: { cubeType: "PLL" } });
  await startTimer(page);
  await page.keyboard.press("Space");
  await expectSaved(page, 1);
  await expect(page.locator("#seq")).toHaveAttribute("data-case-id", /./);
  const shown = await page.locator("#seq").getAttribute("data-case-id");
  await page.locator("#last-solve").getByRole("button", { name: "Delete" }).click();
  await page.click("#stats-toggle");
  await page.click('[data-tab="cases"]');
  await page.locator(`#case-rows input[value="${shown}"]`).uncheck();
  await page.click("#toast-action");
  await expectSaved(page, 1);
});

test("a cross scramble does not come back for another colour", async ({ page }) => {
  await openApp(page, { settings: { cubeType: "CROSS" } });
  await page.click("#stats-toggle");
  await page.click('[data-tab="cases"]');
  // Hardly ever that short on the opposite colour too
  await page.click('[data-cases="none"]');
  await page.locator('#case-rows input[value="2"]').check();
  await expect(page.locator("#seq")).toHaveAttribute("data-case-id", "2");
  await page.keyboard.press("Escape");
  await page.evaluate(() => document.activeElement.blur());
  await startTimer(page);
  // With the mouse, while the clock runs
  await page.click("#stats-toggle");
  await page.selectOption("#cross-color", "Yellow");
  await page.keyboard.press("Space");
  await expectSaved(page, 1);
  await page.keyboard.press("Escape");
  await expect(page.locator("#seq")).toHaveAttribute("data-case-id", /\d/);
  await page.locator("#last-solve").getByRole("button", { name: "Delete" }).click();
  await expect(page.locator("#toast-action")).toBeVisible();
  await expect(page.locator("#toast-other")).toBeHidden();
});
