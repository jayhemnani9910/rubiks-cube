import { isToastOpen, showToast } from "./toast.js";

const HOUR = 60 * 60 * 1000;

// An open app keeps running the version it started with, and the server no longer has the
// files of that one
let offering = false;
const lookAgainSoon = () =>
  setTimeout(() => {
    offering = false;
    offerNewVersion();
  }, 10_000);

const offerNewVersion = async () => {
  if (offering) {
    return;
  }
  offering = true;
  if (isToastOpen()) {
    // Not over an undo
    lookAgainSoon();
    return;
  }
  const running = document.querySelector("script[type=module][src]")?.getAttribute("src");
  try {
    const response = await fetch("./index.html", {
      cache: "no-cache",
      headers: { accept: "text/html" },
    });
    if (response.ok && !(await response.text()).includes(running)) {
      // One may have come up meanwhile
      if (isToastOpen()) {
        lookAgainSoon();
        return;
      }
      showToast(
        "A new version is ready",
        ["Reload", () => location.reload()],
        ["Later", () => (offering = false)],
        { stays: true }
      );
      return;
    }
  } catch {
    // Offline: next time
  }
  offering = false;
};

// iPads say they are a Mac
const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

const DISMISSED_KEY = "rubiksCubeInstallDismissed";

let dismissed = false;

// Storage can be blocked; then the banner just shows each visit
const wasDismissed = () => {
  try {
    return dismissed || Boolean(localStorage.getItem(DISMISSED_KEY));
  } catch {
    return dismissed;
  }
};

const showBanner = () => {
  if (!wasDismissed()) {
    document.getElementById("install-banner")?.classList.remove("hide");
  }
};

const ENOUGH_TO_LOSE = 10;

// Safari has no install question of its own, and can delete the solves
export const suggestHomeScreen = (solveCount) => {
  if (solveCount < ENOUGH_TO_LOSE || !isIos() || isStandalone()) {
    return;
  }
  document.getElementById("install-text").textContent =
    "Safari can delete your times after a week without a visit. Settings says how to move them to the Home Screen.";
  document.getElementById("install-button").classList.add("hide");
  showBanner();
};

export const initPwa = () => {
  const banner = document.getElementById("install-banner");
  const installButton = document.getElementById("install-button");
  const dismissButton = document.getElementById("install-dismiss");
  const installNote = document.getElementById("install-note");

  let deferredPrompt = null;

  const hideBanner = () => {
    if (banner) {
      banner.classList.add("hide");
    }
  };

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    showBanner();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    hideBanner();
  });

  if (installButton) {
    installButton.addEventListener("click", async () => {
      if (!deferredPrompt) {
        return;
      }
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      hideBanner();
    });
  }

  if (dismissButton) {
    dismissButton.addEventListener("click", () => {
      dismissed = true;
      try {
        localStorage.setItem(DISMISSED_KEY, "true");
      } catch {
        // Not remembered, but still hidden for this visit
      }
      hideBanner();
    });
  }

  if (installNote) {
    installNote.classList.toggle("hide", !(isIos() && !isStandalone()));
  }

  if (!("serviceWorker" in navigator) || window.location.protocol === "file:") {
    return;
  }

  // On the first visit the page loads before the worker is there to cache it, and a new
  // version of the worker starts with an empty cache. Ask for the same files again once
  // it is in charge, so the app keeps working offline.
  const cacheThisVisit = () => {
    const seen = new Set();
    // Also sees files that were still loading when the worker took charge
    new PerformanceObserver((list) => {
      list
        .getEntries()
        .map(({ name }) => new URL(name))
        .filter((url) => url.origin === location.origin && /\.(js|css|woff2)$/.test(url.pathname))
        .filter((url) => !url.pathname.endsWith("/sw.js") && !seen.has(url.href))
        .forEach((url) => {
          seen.add(url.href);
          fetch(url).catch(() => {});
        });
    }).observe({ type: "resource", buffered: true });
  };

  // An installed app can stay open for weeks
  let lookedAt = Date.now();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() - lookedAt > HOUR) {
      lookedAt = Date.now();
      offerNewVersion();
    }
  });

  window.addEventListener("load", () => {
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      cacheThisVisit();
      offerNewVersion();
    });
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.warn("Service worker registration failed", error);
    });
  });
};
