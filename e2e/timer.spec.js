import { expect, test } from "@playwright/test";
import { expectSaved, expectScramble, openApp, savedSolves, startTimer } from "./helpers.js";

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
  page.on("dialog", (dialog) => dialog.accept());
  await page.click(".solve-delete");
  await expect(page.locator("#timer")).toHaveText("0.000");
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
    await page.locator("#settings-toggle").tap();
    await expectSaved(page, 1);
    await expect(page.locator("#settings-panel")).toBeHidden();
    const tooWide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(tooWide).toBeLessThanOrEqual(0);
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
    await page.fill("#typed-time", "12:34.567");
    await page.keyboard.press("Enter");
    await expect(page.locator("#timer")).toHaveText("12:34.567");
    const tooWide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(tooWide).toBeLessThanOrEqual(0);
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
