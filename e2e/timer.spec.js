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
  await expect(page.locator("#timer")).toHaveText(/^02\./);
  await page.click('[data-penalty="dnf"]');
  await expect(page.locator("#timer")).toHaveText("DNF");
  await expect.poll(async () => (await savedSolves(page))[0].penalty).toBe("dnf");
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

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  test("a tap on the timer starts it, a touch anywhere stops it", async ({ page }) => {
    await openApp(page);
    await page.locator("#timer").tap();
    await expect(page.locator("body")).toHaveClass(/timing/);
    await page.locator("#settings-toggle").tap();
    await expectSaved(page, 1);
    await expect(page.locator("#settings-panel")).toBeHidden();
    const tooWide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(tooWide).toBeLessThanOrEqual(0);
  });
});
