import { getState } from "./storage.js";
import { hideDialog, showDialog } from "./panels.js";
import { describeAverage } from "./utils.js";

const modal = () => document.getElementById("average-modal");
const copyButton = () => document.getElementById("average-copy");

let shareText = "";
let focusBefore = null;

// Shows the solves behind an average; `solves` are exactly those, newest first. The focus
// goes back to `opener`, as Safari does not focus a button you click.
export const openAverage = (solves, opener) => {
  const { title, lines } = describeAverage(solves, getState().settings.precision);
  document.getElementById("average-title").textContent = title;
  document.getElementById("average-list").replaceChildren(
    ...lines.map(({ time, scramble }) => {
      const item = document.createElement("li");
      const value = document.createElement("span");
      value.className = "solve-time";
      value.textContent = time;
      const meta = document.createElement("div");
      meta.className = "solve-meta";
      meta.textContent = scramble || "No scramble";
      item.append(value, meta);
      return item;
    })
  );
  shareText = [title, ...lines.map((l, i) => `${i + 1}. ${l.time}   ${l.scramble}`.trimEnd())].join("\n");
  copyButton().textContent = "Copy";
  focusBefore = opener;
  showDialog(modal());
  copyButton().focus();
};

const close = () => {
  hideDialog(modal());
  focusBefore?.focus();
};

export const initAverageView = () => {
  if (!modal()) {
    return;
  }
  copyButton().addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      copyButton().textContent = "Copied";
    } catch {
      copyButton().textContent = "Copy failed";
    }
  });
  document.getElementById("average-close").addEventListener("click", close);
  modal().addEventListener("click", (event) => {
    if (event.target === modal()) {
      close();
    }
  });
  // Before the panel's own Escape handler, which would close the panel behind this
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && !modal().classList.contains("hide")) {
        event.stopPropagation();
        close();
      }
    },
    true
  );
};
