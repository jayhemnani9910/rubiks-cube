import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import { devices, expect, test } from "@playwright/test";
import {
  expectSaved,
  expectScramble,
  importFile,
  openApp,
  savedSolves,
  solve,
  startTimer,
} from "./helpers.js";

test("solves of the old version move to the database, and the old copy stays", async ({ page }) => {
  await openApp(page, { solves: [solve("b", { timeMs: 9000 }), solve("a")] });
  await expect(page.locator("#stat-best")).toHaveText("9.000");
  await expectSaved(page, 2);
  const old = await page.evaluate(() => JSON.parse(localStorage.rubiksCubeState).solves.length);
  expect(old).toBe(2);
});

test("the session is switched above the stats, and shows only with more than one", async ({ page }) => {
  await openApp(page, { solves: [solve("a", { timeMs: 9000 })] });
  const quick = page.locator("#session-quick");
  await expect(quick).toBeHidden();
  page.on("dialog", (dialog) => dialog.accept("One-handed"));
  await page.click("#settings-toggle");
  await page.click("#session-new");
  await page.keyboard.press("Escape");
  await expect(quick).toHaveText(/Main/);
  await expect(page.locator("#stat-best")).toHaveText("--");
  await quick.dispatchEvent("pointerdown");
  await quick.selectOption({ label: "Main" });
  await expect(page.locator("#stat-best")).toHaveText("9.000");
  await expect(page.locator("#session-select")).toHaveValue("s");
  await startTimer(page);
});

test("two tabs keep each other's solves", async ({ page, context }) => {
  await openApp(page);
  const other = await context.newPage();
  await openApp(other);
  for (const tab of [page, other]) {
    await tab.bringToFront();
    await startTimer(tab);
    await tab.keyboard.press("Space");
  }
  await expectSaved(page, 2);
  await page.bringToFront();
  await page.click("#stats-toggle");
  await expect(page.locator("#stat-count")).toHaveText("2 solves");
});

test("a csTimer file is added next to your own solves", async ({ page }) => {
  await openApp(page, { solves: [solve("a")] });
  page.on("dialog", (dialog) => dialog.accept());
  const sessionData = JSON.stringify({ 1: { name: "Home", opt: { scrType: "333" } } });
  await importFile(page, {
    session1: [
      [[2000, 10000], "R U", "", 1700000000],
      [[-1, 11000], "F2", "", 1700000100],
    ],
    properties: { sessionData },
  });
  await expectSaved(page, 3);
  await expect(page.locator("#session-select")).toContainText("Home");
});

test("an export of this app adds only what is missing", async ({ page }) => {
  await openApp(page, { solves: [solve("b"), solve("a")] });
  page.on("dialog", (dialog) => dialog.accept());
  await importFile(page, {
    sessions: [{ id: "phone", name: "Main" }],
    solves: [
      solve("c", { sessionId: "phone", createdAt: "2026-01-02T00:00:00.000Z" }),
      solve("b", { sessionId: "phone" }),
    ],
  });
  await expectSaved(page, 3);
  const solves = await savedSolves(page);
  expect(solves.every(({ sessionId }) => sessionId === "s")).toBe(true);
});

test("50,000 solves import and show", async ({ page }) => {
  await openApp(page);
  page.on("dialog", (dialog) => dialog.accept());
  const session1 = Array.from({ length: 50000 }, (_, i) => [
    [0, 10000 + (i % 5000)],
    "R U",
    "",
    1.6e9 + i,
  ]);
  await importFile(page, { session1 });
  await expectSaved(page, 50000);
  await expect(page.locator("#stat-best")).toHaveText("10.000");
});

test("the app works offline after one visit, and asks no other site for anything", async ({
  page,
  context,
}) => {
  const outside = [];
  page.on("request", (request) => {
    if (!/^(http:\/\/127\.0\.0\.1:|data:|blob:)/.test(request.url())) {
      outside.push(request.url());
    }
  });
  await openApp(page, { settings: { cubeType: "4x4" } });
  // Until the solver, the last file to load, is in the cache
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const urls = [];
        for (const name of await caches.keys()) {
          urls.push(...(await (await caches.open(name)).keys()).map(({ url }) => url));
        }
        return (
          urls.some((url) => /\/worker-.*\.js$/.test(url)) &&
          urls.some((url) => /\/three-/.test(url)) &&
          urls.some((url) => /\/outfit-.*\.woff2$/.test(url))
        );
      })
    )
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expectScramble(page);
  await page.selectOption("#cube-select", "3x3");
  await expectScramble(page);
  await page.selectOption("#cube-select", "PLL");
  await expect(page.locator("#seq")).toHaveAttribute("data-case-id", /./);
  await expect(page.locator("#three-cube-container canvas")).toBeVisible();
  expect(await page.evaluate(() => document.fonts.check("16px 'Outfit Variable'"))).toBe(true);
  expect(outside).toEqual([]);
});

test("a Twisty Timer backup is added next to your own solves", async ({ page }) => {
  await openApp(page, { solves: [solve("own")] });
  page.on("dialog", (dialog) => dialog.accept());
  await importFile(
    page,
    "Puzzle,Category,Time(millis),Date(millis),Scramble,Penalty,Comment\n" +
      '"333";"Normal";"12340";"1700000000000";"R U";"0";"lucky"\n' +
      '"222";"Normal";"6000";"1700000060000";"R U2";"1";""\n'
  );
  await expectSaved(page, 3);
  await expect(page.locator("#session-select")).toContainText("Twisty Timer");
  const plus2 = (await savedSolves(page)).find(({ cubeType }) => cubeType === "2x2");
  expect([plus2.timeMs, plus2.penalty]).toEqual([4000, "plus2"]);
});

test("solves timed in the wrong session move to the right one, and back", async ({ page }) => {
  await openApp(page, {
    sessions: [
      { id: "s", name: "Main" },
      { id: "oh", name: "One hand" },
    ],
    solves: [solve("c"), solve("b"), solve("a")],
  });
  await page.click("#stats-toggle");
  await page.click('[data-tab="history"]');
  await page.locator(".solve-move-button").nth(1).click();
  await page.getByRole("button", { name: "This and 1 newer" }).click();
  await expect(page.locator(".solve-item")).toHaveCount(1);
  const inHand = async () =>
    (await savedSolves(page)).filter(({ sessionId }) => sessionId === "oh").map(({ id }) => id).sort();
  await expect.poll(inHand).toEqual(["b", "c"]);
  await page.click("#toast-action");
  await expect(page.locator(".solve-item")).toHaveCount(3);
  await expect.poll(inHand).toEqual([]);
});

test("the stats say which session and cube they are about", async ({ page }) => {
  await openApp(page, {
    sessions: [
      { id: "s", name: "Ann" },
      { id: "ben", name: "Ben ".repeat(20).trim() },
    ],
  });
  const title = page.locator("#stats-title");
  await page.click("#stats-toggle");
  await expect(title).toBeVisible();
  await expect(title).toHaveText("3x3, Ann");
  await expect(page.getByRole("dialog", { name: "3x3, Ann" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.selectOption("#session-quick", "ben");
  await page.selectOption("#cube-select", "PLL");
  await page.click("#stats-toggle");
  await expect(title).toContainText(/^3x3 PLL, Ben /);
  // A long name leaves room for the close button
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(page.locator("#stats-panel .panel-close")).toBeInViewport({ ratio: 1 });
  expect((await title.boundingBox()).height).toBeLessThan(30);
});

test("a page translated by the browser keeps its scrambles, and Ctrl+Z works", async ({ page }) => {
  await openApp(page, { solves: [solve("a"), solve("b")] });
  // What a translator does to text it may touch
  await page.evaluate(() => {
    const translate = (element) => {
      if (!element.closest('[translate="no"]')) {
        element.innerHTML = "<font>Sie</font>";
      }
    };
    document.querySelectorAll("#seq .scramble-move, #timer").forEach(translate);
    new MutationObserver(() => {
      ["toast-text", "toast-action"]
        .map((id) => document.getElementById(id))
        .filter((element) => element.textContent && !element.querySelector("font"))
        .forEach(translate);
    }).observe(document.getElementById("toast"), { childList: true, subtree: true });
  });
  await expect(page.locator("#seq")).not.toContainText("Sie");
  await expect(page.locator("#timer")).not.toContainText("Sie");
  await page.click("#stats-toggle");
  await page.click('[data-tab="history"]');
  await page.locator(".solve-delete").first().click();
  await expect(page.locator("#toast-action")).toHaveText("Sie");
  await expectSaved(page, 1);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  await expectSaved(page, 2);
});

test("a double click deletes one solve, not the next one too", async ({ page }) => {
  await openApp(page, { solves: ["a", "b", "c", "d"].map((id) => solve(id)) });
  await page.click("#stats-toggle");
  await page.click('[data-tab="history"]');
  const buttons = page.locator(".solve-delete");
  await buttons.first().dblclick();
  await expect(buttons).toHaveCount(3);
  await expectSaved(page, 3);
  await page.waitForTimeout(600);
  await buttons.first().click();
  await expectSaved(page, 2);
});

test("deleting a session takes the undo of its solves away", async ({ page }) => {
  await openApp(page, {
    sessions: [
      { id: "s", name: "Main" },
      { id: "oh", name: "One hand" },
    ],
    solves: [solve("a")],
  });
  page.on("dialog", (dialog) => dialog.accept());
  await page.click("#stats-toggle");
  await page.click('[data-tab="history"]');
  await page.click(".solve-delete");
  await expect(page.locator("#toast")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.click("#settings-toggle");
  await page.click("#session-delete");
  await expect(page.locator("#toast")).toBeHidden();
});

test("the keyboard keeps its place in the history after a change", async ({ page }) => {
  await openApp(page, { solves: [solve("c"), solve("b"), solve("a")] });
  await page.click("#stats-toggle");
  await page.click('[data-tab="history"]');
  const at = () =>
    page.evaluate(() => {
      const { activeElement } = document;
      return `${activeElement.closest(".solve-item")?.dataset.solveId} ${activeElement.className}`;
    });
  await page.keyboard.press("Tab");
  await page.locator(".solve-penalty").nth(1).focus();
  await page.keyboard.press("d");
  await expect.poll(async () => (await savedSolves(page))[1].penalty).toBe("dnf");
  expect(await at()).toBe("b solve-penalty");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expectSaved(page, 2);
  expect(await at()).toBe("a solve-delete");
});

test("solves in no export yet bring up a reminder, once a month", async ({ page }) => {
  const solves = Array.from({ length: 120 }, (_, i) =>
    solve(`s${i}`, { timeMs: 81234, createdAt: new Date(Date.now() - i * 864e5).toISOString() })
  );
  await openApp(page, { solves });
  const toast = page.locator("#toast");
  await expect(toast).toContainText("120 solves are only in this browser");
  await page.click("#toast-other");
  await page.reload();
  await expectScramble(page);
  await expect(toast).toBeHidden();
  await page.evaluate(() => (localStorage.rubiksCubeRemindedToExport = Date.now() - 31 * 864e5));
  await page.reload();
  await Promise.all([page.waitForEvent("download"), page.click("#toast-action")]);
  await page.evaluate(() => localStorage.removeItem("rubiksCubeRemindedToExport"));
  await page.reload();
  await expectScramble(page);
  await expect(toast).toBeHidden();
  await page.click("#stats-toggle");
  await expect(page.locator("#month-rows tr").nth(3)).toBeVisible();
  // A small phone, with times of over a minute
  await page.setViewportSize({ width: 320, height: 568 });
  const tooWide = await page.locator("#stats-panel .panel-content").evaluate((e) => e.scrollWidth - e.clientWidth);
  expect(tooWide).toBeLessThanOrEqual(0);
});

test("practice of less than shown is not called more than it was", async ({ page }) => {
  const solves = [
    solve("a", { penalty: "dnf", timeMs: 0, createdAt: new Date(Date.now() - 50 * 864e5).toISOString() }),
    solve("b", { timeMs: 1000 * 12, createdAt: new Date().toISOString() }),
  ];
  await openApp(page, { solves });
  await page.click("#stats-toggle");
  await expect(page.locator("#month-rows td:last-child")).toHaveText(["<0.1", "0.0"]);
  await expect(page.locator("#day-rows td:last-child")).toHaveText(["0.2", "0.0"]);
});

test("the clock follows a penalty from another tab", async ({ page, context }) => {
  await openApp(page, { settings: { entryMode: "typing" } });
  await page.fill("#typed-time", "12.34");
  await page.press("#typed-time", "Enter");
  await expect(page.locator("#timer")).toHaveText("12.340");
  const other = await context.newPage();
  await openApp(other);
  await other.click("#stats-toggle");
  await other.click('[data-tab="history"]');
  await other.selectOption(".solve-penalty", "plus2");
  await expect(page.locator("#timer")).toHaveText(/^14\.340/);
});

test("the export reminder goes with an export in Settings", async ({ page }) => {
  const dated = (count) =>
    Array.from({ length: count }, (_, i) => solve(`s${i}`, { createdAt: new Date(Date.now() - i * 6e4).toISOString() }));
  await openApp(page, { solves: dated(120) });
  const toast = page.locator("#toast");
  await expect(toast).toContainText("only in this browser");
  await page.click("#settings-toggle");
  await Promise.all([page.waitForEvent("download"), page.click("#export-json")]);
  // Settings hides it too, so look without
  await page.keyboard.press("Escape");
  await expect(toast).toBeHidden();
  // One that waits for an answer would be back by now
  await page.waitForTimeout(1300);
  await expect(toast).toBeHidden();
});

const coversNothing = async (page, element) => {
  for (const [width, height] of [[1280, 720], [820, 1180], [390, 844], [375, 667], [320, 568], [667, 375]]) {
    await page.setViewportSize({ width, height });
    const stats = page.locator("#stats-bar");
    await stats.scrollIntoViewIfNeeded();
    const [bar, message] = [await stats.boundingBox(), await element.boundingBox()];
    // Above it, or beside it on a phone on its side
    const isClear = bar.y + bar.height <= message.y || message.x + message.width <= bar.x;
    expect(isClear, `${width}x${height}`).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
  }
};

test("a message that waits for an answer covers nothing", async ({ page }) => {
  const solves = Array.from({ length: 120 }, (_, i) => solve(`s${i}`, { createdAt: new Date(Date.now() - i * 6e4).toISOString() }));
  await openApp(page, { solves });
  const toast = page.locator("#toast");
  await expect(toast).toBeVisible();
  await coversNothing(page, toast);
  await page.click("#stats-bar");
  await expect(page.locator("#stats-panel")).toBeVisible();
  // Nor the last buttons of a panel
  await expect(toast).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(toast).toBeVisible();
  // The page keeps still when a short message takes its place
  await page.setViewportSize({ width: 1280, height: 720 });
  await startTimer(page);
  await page.keyboard.press("Space");
  await page.waitForTimeout(600);
  const clock = async () => (await page.locator("#timer").boundingBox()).y;
  const before = await clock();
  await page.keyboard.press("Delete");
  await expect(toast).toContainText("deleted");
  // The digits still shrink back a little after a stop; the room for the message is 88
  expect(Math.abs((await clock()) - before)).toBeLessThan(10);
});

test("the title of a long window is not squeezed away", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await openApp(page, { solves: Array.from({ length: 120 }, (_, i) => solve(`s${i}`)) });
  const isWhole = (id) => page.locator(id).evaluate((title) => title.scrollHeight <= title.clientHeight + 1);
  await page.click("#stats-toggle");
  await page.click("#stat-ao100-best");
  await expect(page.locator("#average-title")).toContainText("Ao100");
  expect(await isWhole("#average-title")).toBe(true);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.click("#settings-toggle");
  await page.click("#shortcuts-open");
  await expect(page.locator("#shortcuts-title")).toBeVisible();
  expect(await isWhole("#shortcuts-title")).toBe(true);
});

test("the offer to install covers nothing", async ({ page }) => {
  await openApp(page, { solves: [solve("a")] });
  await page.evaluate(() => window.dispatchEvent(new Event("beforeinstallprompt")));
  const banner = page.locator("#install-banner");
  await expect(banner).toBeVisible();
  await coversNothing(page, banner);
  await page.click("#settings-toggle");
  await expect(banner).toBeHidden();
});

test("a new user hears of the export without a reload", async ({ page }) => {
  const solves = Array.from({ length: 99 }, (_, i) => solve(`s${i}`, { createdAt: new Date(Date.now() - (i + 1) * 6e4).toISOString() }));
  await openApp(page, { settings: { entryMode: "typing" }, solves });
  await page.fill("#typed-time", "12.34");
  await page.press("#typed-time", "Enter");
  await expectSaved(page, 100);
  await expect(page.locator("#toast")).toBeHidden();
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator("#toast")).toContainText("100 solves are only in this browser");
});

test("an app left open offers the new version, and only when there is one", async ({ page, context }) => {
  await page.clock.install();
  await openApp(page);
  // The service worker saves the page last
  await expect
    .poll(() => page.evaluate(async () => Boolean(await caches.match("./index.html"))))
    .toBe(true);
  const comeBack = () =>
    page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  const looked = () => page.waitForResponse(/index\.html/);
  await page.clock.fastForward(61 * 60_000);
  let answer = looked();
  await comeBack();
  await answer;
  await expect(page.locator("#toast")).toBeHidden();

  await context.route(/index\.html/, (route) =>
    route.fulfill({ contentType: "text/html", body: '<script type="module" src="./new.js"></script>' })
  );
  await page.clock.fastForward(61 * 60_000);
  answer = looked();
  await comeBack();
  await answer;
  await expect(page.locator("#toast")).toContainText("A new version is ready");
  await page.clock.fastForward(60_000);
  await expect(page.locator("#toast")).toBeVisible();
  // Left alone and seen again an hour later, it is still one question
  await page.clock.fastForward(61 * 60_000);
  await comeBack();
  await page.getByRole("button", { name: "Later" }).click();
  await page.clock.runFor(15_000);
  await expect(page.locator("#toast")).toBeHidden();
  // The answer names a file that is not there, so it must not be what opens offline
  await context.setOffline(true);
  await page.reload();
  await expectScramble(page);
});

test("the new version message waits for an undo that came up while it looked", async ({ page, context }) => {
  await page.clock.install();
  await openApp(page, { solves: [solve("a")] });
  // The hour starts once the app is saved for offline use
  await expect
    .poll(() => page.evaluate(async () => Boolean(await caches.match("./index.html"))))
    .toBe(true);
  let isAsked = false;
  let letGo;
  const held = new Promise((resolve) => {
    letGo = resolve;
  });
  await context.route(/index\.html/, async (route) => {
    isAsked = true;
    await held;
    await route.fulfill({ contentType: "text/html", body: '<script type="module" src="./new.js"></script>' });
  });
  await page.clock.fastForward(61 * 60_000);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => isAsked).toBe(true);
  await page.click("#stats-toggle");
  await page.click('[data-tab="history"]');
  await page.click(".solve-delete");
  await expect(page.locator("#toast")).toContainText("Undo");
  letGo();
  await page.waitForTimeout(700);
  await expect(page.locator("#toast")).toContainText("Undo");
  await page.getByRole("button", { name: "Undo" }).click();
  await expectSaved(page, 1);
  await page.clock.runFor(11_000);
  await expect(page.locator("#toast")).toContainText("A new version is ready");
});

test("a note with several lines stays as it is when you only look at it", async ({ page }) => {
  await openApp(page, { solves: [solve("a", { comment: "lucky\nPLL skip" })] });
  await page.click("#stats-toggle");
  await page.click('[data-tab="history"]');
  await page.click(".solve-note-button");
  await expect(page.locator(".solve-note")).toHaveValue("lucky PLL skip");
  await page.keyboard.press("Enter");
  await expect(page.locator(".solve-note")).toHaveCount(0);
  await expect(page.locator(".solve-about")).toContainText("lucky");
  await page.waitForTimeout(300);
  expect((await savedSolves(page))[0].comment).toBe("lucky\nPLL skip");
});

test("a case name on a cube without cases does not empty the history", async ({ page }) => {
  await openApp(page, { solves: [solve("b", { caseId: "T" }), solve("a")] });
  await page.click("#stats-toggle");
  await page.click('[data-tab="history"]');
  await expect(page.locator(".solve-item")).toHaveCount(2);
});

test("a held Enter deletes one solve, and focus stays in the panel after the last one", async ({ page }) => {
  await openApp(page, { solves: ["d", "c", "b", "a"].map((id) => solve(id)) });
  await page.click("#stats-toggle");
  await page.click('[data-tab="history"]');
  await page.keyboard.press("Tab");
  await page.locator(".solve-delete").first().focus();
  // Without an up in between, each one after the first is a repeat
  for (let i = 0; i < 4; i += 1) {
    await page.keyboard.down("Enter");
  }
  await page.keyboard.up("Enter");
  await expectSaved(page, 3);
  await expect(page.locator(".solve-item")).toHaveCount(3);
  for (let left = 2; left >= 0; left -= 1) {
    await page.keyboard.press("Enter");
    await expect(page.locator(".solve-item")).toHaveCount(left);
  }
  await expect(page.locator('[data-tab="history"]')).toBeFocused();
});

test("every export downloads, and the app's own file imports back", async ({ page }) => {
  await openApp(page, {
    solves: [
      solve("b", { comment: "good", createdAt: "2026-01-02T00:00:00.000Z" }),
      solve("a", { penalty: "plus2" }),
    ],
  });
  page.on("dialog", (dialog) => dialog.accept());
  await page.click("#settings-toggle");
  const save = async (button) => {
    const download = page.waitForEvent("download");
    await page.click(button);
    const file = await download;
    return [file.suggestedFilename(), await readFile(await file.path(), "utf8")];
  };
  const [csvName, csv] = await save("#export-csv");
  expect(csvName).toMatch(/\.csv$/);
  expect(csv).toContain("good");
  expect(csv.startsWith("\uFEFF")).toBe(true);
  const [, forCsTimer] = await save("#export-cstimer");
  expect(JSON.parse(forCsTimer).session1).toHaveLength(2);
  const [name, own] = await save("#export-json");
  expect(name).toBe("rubiks-cube-data.json");
  expect(JSON.parse(own).solves).toHaveLength(2);

  await page.keyboard.press("Escape");
  await page.click("#stats-toggle");
  await page.click('[data-tab="history"]');
  await page.locator(".solve-delete").first().click();
  await expectSaved(page, 1);
  await page.keyboard.press("Escape");
  await importFile(page, own);
  await expectSaved(page, 2);
});

test.describe("on an iPhone", () => {
  test.use({ userAgent: devices["iPhone 14"].userAgent });

  test("the tenth solve brings the Home Screen advice, until it is dismissed", async ({ page }) => {
    await openApp(page, { solves: Array.from({ length: 8 }, (_, i) => solve(`s${i}`)) });
    const banner = page.locator("#install-banner");
    const oneSolve = async () => {
      await startTimer(page);
      await page.keyboard.press("Space");
      await page.waitForTimeout(600);
      await expectScramble(page);
    };
    await oneSolve();
    await expect(banner).toBeHidden();
    await oneSolve();
    await expect(banner).toContainText("Home Screen");
    await expect(banner).toContainText("Settings says how");
    await expect(page.locator("#install-note")).toContainText("import them there");
    await expect(page.locator("#install-button")).toBeHidden();
    const size = page.viewportSize();
    await coversNothing(page, banner);
    await page.setViewportSize(size);
    await page.locator("#last-solve").getByRole("button", { name: "Delete" }).click();
    await expect(banner).toBeHidden();
    await page.click("#toast-action");
    await expect(banner).toBeVisible();
    await page.click("#install-dismiss");
    await page.reload();
    await expectScramble(page);
    await oneSolve();
    await expect(banner).toBeHidden();
  });

  test("the advice can be dismissed in a browser without service workers", async ({ page }) => {
    await page.addInitScript(() => {
      delete Navigator.prototype.serviceWorker;
    });
    await openApp(page, { solves: Array.from({ length: 9 }, (_, i) => solve(`s${i}`)) });
    await startTimer(page);
    await page.keyboard.press("Space");
    await expect(page.locator("#install-banner")).toBeVisible();
    await page.click("#install-dismiss");
    await expect(page.locator("#install-banner")).toBeHidden();
  });
});

test("a session of another cube brings its cube along", async ({ page }) => {
  await openApp(page, {
    sessions: [{ id: "s", name: "Main" }, { id: "big", name: "Big" }, { id: "none", name: "New" }],
    solves: [solve("a"), solve("b", { sessionId: "big", cubeType: "4x4", timeMs: 60000 })],
  });
  const cube = page.locator("#cube-select");
  await page.selectOption("#session-quick", "big");
  await expect(cube).toHaveValue("4x4");
  await expect(page.locator("#stat-best")).toHaveText("1:00.000");
  await expect(page.locator("#seq")).toHaveText(/w/);
  await page.selectOption("#session-quick", "none");
  await expect(cube).toHaveValue("4x4");
  await page.selectOption("#session-quick", "s");
  await expect(cube).toHaveValue("3x3");
  await expectScramble(page);
});

test("deleting a session and adding an export first say what is in them", async ({ page }) => {
  await openApp(page, {
    solves: [solve("a"), solve("b", { cubeType: "4x4" }), solve("cross", { cubeType: "CROSS" })],
  });
  const messages = [];
  page.on("dialog", (dialog) => {
    messages.push(dialog.message());
    return dialog.dismiss();
  });
  await page.click("#settings-toggle");
  await page.click("#session-delete");
  await expect.poll(() => messages[0]).toContain("3x3: 1 solve, 4x4: 1 solve, 3x3 Cross: 1 solve");
  await page.setInputFiles("#import-file", {
    name: "export.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        sessions: [{ id: "x", name: "Main" }, { id: "y", name: "Feet" }],
        solves: [
          solve("c", { sessionId: "x", createdAt: "2026-01-02T00:00:00.000Z" }),
          solve("d", { sessionId: "y", createdAt: "2026-01-03T00:00:00.000Z" }),
        ],
      })
    ),
  });
  await expect.poll(() => messages[1]).toContain('Main: 1 solve, joins your "Main"');
  expect(messages[1]).toContain("Feet: 1 solve, a new session");
  await expectSaved(page, 3);
});

test("after deleting a session the one that is left shows its own cube", async ({ page }) => {
  await openApp(page, {
    sessions: [{ id: "s", name: "Main" }, { id: "big", name: "Big" }],
    solves: [solve("a"), solve("b", { sessionId: "big", cubeType: "4x4" })],
  });
  page.on("dialog", (dialog) => dialog.accept());
  await page.selectOption("#session-quick", "big");
  await expect(page.locator("#cube-select")).toHaveValue("4x4");
  await page.click("#settings-toggle");
  await page.click("#session-delete");
  await expect(page.locator("#cube-select")).toHaveValue("3x3");
  await expect(page.locator("#stat-best")).toHaveText("12.000");
});

test("the history stays where it is when a solve changes", async ({ page }) => {
  await openApp(page, {
    solves: Array.from({ length: 100 }, (_, i) =>
      solve(`s${i}`, { scramble: "R U F2 D' L B2 ".repeat(1 + (i % 9)).trim(), timeMs: 12000 + i })
    ),
  });
  await page.click("#stats-toggle");
  await page.click('[data-tab="history"]');
  const row = page.locator(".solve-item").nth(60);
  await row.scrollIntoViewIfNeeded();
  const before = (await row.boundingBox()).y;
  await row.locator("select").selectOption("plus2");
  await expect.poll(async () => (await savedSolves(page))[60].penalty).toBe("plus2");
  expect(Math.abs((await row.boundingBox()).y - before)).toBeLessThan(5);
});

test("at two decimals a time that looks the same does not flash as a record", async ({ page }) => {
  await openApp(page, { settings: { precision: 2, entryMode: "typing" }, solves: [solve("a", { timeMs: 9998 })] });
  // The flash is short, so keep count of it
  await page.evaluate(() => {
    window.flashes = 0;
    const timer = document.getElementById("timer");
    new MutationObserver(() => {
      window.flashes += timer.classList.contains("timer-pb") ? 1 : 0;
    }).observe(timer, { attributeFilter: ["class"] });
  });
  const flashes = () => page.evaluate(() => window.flashes);
  await page.fill("#typed-time", "9.991");
  await page.keyboard.press("Enter");
  await expectSaved(page, 2);
  expect(await flashes()).toBe(0);
  await expectScramble(page);
  await page.fill("#typed-time", "9.98");
  await page.keyboard.press("Enter");
  await expect.poll(flashes).toBeGreaterThan(0);
});
