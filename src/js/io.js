import { solvesToBackUp } from "./practice.js";
import { getState, getActiveSolves, updateSettings, replaceState, addFromExport, addImportedSessions, newInExport } from "./storage.js";
import { isCsTimerExport, readCsTimer, writeCsTimer } from "./cstimer.js";
import { isTwistyTimerBackup, readTwistyTimer } from "./twisty-timer.js";
import { formatResult, plural } from "./utils.js";
import { forgetToast, isToastOpen, showToast } from "./toast.js";

// The text of the monthly reminder, once shown
let reminder = "";

const exportJsonButton = () => document.getElementById("export-json");
const exportCsvButton = () => document.getElementById("export-csv");
const importButton = () => document.getElementById("import-json");
const importFile = () => document.getElementById("import-file");

const downloadFile = (content, filename, type) => {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Safari can still be reading it
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

// These solves are only in this browser, and browsers do clear old data
export const renderBackupNote = () => {
  const note = document.getElementById("backup-note");
  const { solves, settings } = getState();
  const count = solvesToBackUp(solves, settings.lastExportAt);
  note?.classList.toggle("hide", !count);
  if (!count) {
    forgetToast(reminder);
  }
  if (note && count) {
    note.textContent = `${count.toLocaleString()} solves are only in this browser. Export them to keep a copy.`;
  }
};

const exportJson = () => {
  // First, so the file itself also says when it was made
  updateSettings({ lastExportAt: new Date().toISOString() });
  const data = JSON.stringify(getState(), null, 2);
  downloadFile(data, "rubiks-cube-data.json", "application/json");
  renderBackupNote();
};

const REMINDED_KEY = "rubiksCubeRemindedToExport";
const MONTH = 30 * 24 * 60 * 60 * 1000;

let remindedAt = -Infinity;

const rememberReminder = () => {
  remindedAt = Date.now();
  try {
    localStorage.setItem(REMINDED_KEY, remindedAt);
  } catch {
    // Not remembered: once a visit
  }
};

const isReminded = () => {
  let at = remindedAt;
  try {
    at = Math.max(at, Number(localStorage.getItem(REMINDED_KEY)));
  } catch {
    // Storage is blocked, so only this visit counts
  }
  return Math.abs(Date.now() - at) < MONTH;
};

// Once a month on the main screen: the note in Settings is easy to miss
export const remindToExport = () => {
  // Not over an undo
  if (isReminded() || isToastOpen()) {
    return;
  }
  const { solves, settings } = getState();
  const count = solvesToBackUp(solves, settings.lastExportAt);
  if (!count) {
    return;
  }
  rememberReminder();
  reminder = `${count.toLocaleString()} solves are only in this browser`;
  showToast(
    reminder,
    ["Export", exportJson],
    ["Later", () => {}],
    { stays: true }
  );
};

const exportCsTimer = () => {
  const confirmed = window.confirm(
    "Make a file for csTimer?\n\ncsTimer replaces all of its own solves and settings with the file you import there. If you have solves in csTimer, import those here first."
  );
  if (confirmed) {
    downloadFile(JSON.stringify(writeCsTimer(getState())), "cstimer-import.txt", "text/plain");
  }
};

const escapeCsv = (value) => {
  if (value === null || value === undefined) {
    return "";
  }
  // Normalize line endings and escape double quotes. A leading = + - or @ would make
  // a spreadsheet run the text as a formula, so it gets a quote mark in front.
  const text = String(value)
    .replace(/^[=+\-@\t]/, "'$&")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/"/g, '""');
  return `"${text}"`;
};

const exportCsv = () => {
  const { settings, sessions } = getState();
  const activeSessionName =
    sessions.find((session) => session.id === settings.sessionId)?.name ??
    "Session";
  const precision = settings.precision;

  const filtered = getActiveSolves();

  const header = [
    "session",
    "cube",
    "time_ms",
    "time_display",
    "penalty",
    "scramble",
    "created_at",
    "comment",
    "case",
  ];

  const rows = filtered.map((solve) => [
    activeSessionName,
    solve.cubeType ?? "3x3",
    solve.timeMs ?? "",
    formatResult(solve, precision),
    solve.penalty ?? "ok",
    solve.scramble ?? "",
    solve.createdAt ?? "",
    solve.comment ?? "",
    solve.caseId ?? "",
  ]);

  const csv = [header, ...rows]
    .map((row) => row.map(escapeCsv).join(","))
    .join("\n");

  // Without this mark Excel shows an é in a note as Ã©
  downloadFile(`\uFEFF${csv}`, "rubiks-cube-solves.csv", "text/csv");
};

const NOTHING_NEW = "Nothing new: these solves are already here.";
const NO_ROOM = "Import failed: there is not enough browser storage for this file.";

// Returns whether anything was imported
const importSessions = async ({ sessions, skipped }, from) => {
  const skippedText = skipped.length
    ? `\n\nLeft out, because this app has no such scrambles: ${skipped
        .map(({ name, count }) => `${name} (${plural(count, "solve")})`)
        .join(", ")}.`
    : "";
  if (!sessions.length) {
    window.alert(`No solves to import from this ${from} file.${skippedText}`);
    return false;
  }

  const total = sessions.reduce((sum, session) => sum + session.solves.length, 0);
  const names = sessions.map(({ name, solves }) => `${name}: ${plural(solves.length, "solve")}`);
  const confirmed = window.confirm(
    `Add ${plural(total, "solve")} from ${from}? Your own solves stay.\n\n${names.join("\n")}${skippedText}`
  );
  if (!confirmed) {
    return false;
  }

  const result = await addImportedSessions(sessions);
  if (!result) {
    window.alert(NO_ROOM);
    return false;
  }
  if (!result.added) {
    window.alert(NOTHING_NEW);
    return false;
  }
  const overLimit = result.overLimit
    ? ` The oldest ${plural(result.overLimit, "solve")} did not fit the 10,000 per cube and session.`
    : "";
  window.alert(`Added ${plural(result.added, "solve")}.${overLimit}`);
  return true;
};

const importOwn = async (data) => {
  // Nothing to lose here, so take the settings and sessions too
  if (!getState().solves.length) {
    if (!window.confirm(`Import ${plural(data.solves.length, "solve")} and the settings from this file?`)) {
      return false;
    }
    if (!(await replaceState(data))) {
      window.alert(NO_ROOM);
      return false;
    }
    return true;
  }
  const { fresh, joins } = newInExport(data);
  if (!fresh.length) {
    window.alert(NOTHING_NEW);
    return false;
  }
  const names = joins.map(
    ({ name, count, into }) =>
      `${name}: ${plural(count, "solve")}, ${into ? `joins your "${into}"` : "a new session"}`
  );
  if (!window.confirm(`Add ${plural(fresh.length, "solve")}? Your own solves and settings stay.\n\n${names.join("\n")}`)) {
    return false;
  }
  const added = await addFromExport(data);
  if (added === null) {
    window.alert(NO_ROOM);
    return false;
  }
  window.alert(added ? `Added ${plural(added, "solve")}.` : NOTHING_NEW);
  return added > 0;
};

const importText = (text) => {
  if (isTwistyTimerBackup(text)) {
    return importSessions(readTwistyTimer(text), "Twisty Timer");
  }
  const parsed = JSON.parse(text);
  if (isCsTimerExport(parsed)) {
    return importSessions(readCsTimer(parsed), "csTimer");
  }
  if (!Array.isArray(parsed?.solves)) {
    throw new Error("Not a solves export");
  }
  return importOwn(parsed);
};

const importFrom = async (file) => {
  try {
    if (await importText(await file.text())) {
      // Those are still in that file, so not at once
      rememberReminder();
      window.location.reload();
    }
  } catch (error) {
    console.error("Import failed.", error);
    window.alert("Import failed. Please pick an export from this app, csTimer or Twisty Timer.");
  }
};

export const initIO = () => {
  const jsonButton = exportJsonButton();
  if (jsonButton) {
    jsonButton.addEventListener("click", exportJson);
  }

  const csvButton = exportCsvButton();
  if (csvButton) {
    csvButton.addEventListener("click", exportCsv);
  }

  document.getElementById("export-cstimer")?.addEventListener("click", exportCsTimer);

  const importTrigger = importButton();
  const fileInput = importFile();

  if (importTrigger && fileInput) {
    importTrigger.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async (event) => {
      const file = event.target.files?.[0];
      if (!file) {
        return;
      }
      await importFrom(file);
      // So the same file can be picked again
      fileInput.value = "";
    });
  }
};
