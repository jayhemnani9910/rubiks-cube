import { Buffer } from "node:buffer";
import { expect } from "@playwright/test";

export const solve = (id, extra) => ({
  id,
  timeMs: 12000,
  penalty: "ok",
  cubeType: "3x3",
  sessionId: "s",
  scramble: "R U F2",
  createdAt: "2026-01-01T00:00:00.000Z",
  ...extra,
});

// Opens the app with data saved by an older version, which kept everything in one key
export const openApp = async (
  page,
  { settings, sessions = [{ id: "s", name: "Main" }], solves = [] } = {}
) => {
  const saved = {
    tutorial: { onboardingSeen: true },
    settings: { inspectionEnabled: false, sessionId: "s", ...settings },
    sessions,
    solves,
  };
  await page.addInitScript((state) => {
    localStorage.rubiksCubeState ??= state;
  }, JSON.stringify(saved));
  await page.goto("./");
  await expectScramble(page, ["PLL", "OLL"].includes(settings?.cubeType) ? 6 : 10);
};

// The shortest last-layer cases take fewer moves than a whole scramble
export const expectScramble = (page, least = 10) =>
  expect(page.locator("#seq")).toHaveText(new RegExp(`^([URFDLB]\\S* ?){${least},}$`));

export const startTimer = async (page) => {
  await page.keyboard.down("Space");
  await expect(page.locator("body")).toHaveClass(/ready/);
  await page.keyboard.up("Space");
  await expect(page.locator("body")).toHaveClass(/timing/);
  // A stop within 150 ms counts as a bounce
  await page.waitForTimeout(160);
};

// Asks the solve store for "getAll" or "count"
const askStore = (page, request) =>
  page.evaluate(
    (name) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open("rubiksCube");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const answer = open.result.transaction("solves").objectStore("solves")[name]();
          answer.onsuccess = () => {
            open.result.close();
            resolve(answer.result);
          };
        };
      }),
    request
  );

// The solves in the database, newest first
export const savedSolves = async (page) => (await askStore(page, "getAll")).reverse();

export const expectSaved = (page, count) => expect.poll(() => askStore(page, "count")).toBe(count);

// The app reloads once the solves are in
export const importFile = async (page, data) => {
  await page.click("#settings-toggle");
  const reloaded = page.waitForEvent("load");
  await page.setInputFiles("#import-file", {
    name: "export.json",
    mimeType: "application/json",
    buffer: Buffer.from(typeof data === "string" ? data : JSON.stringify(data)),
  });
  await reloaded;
  await expectScramble(page);
};
