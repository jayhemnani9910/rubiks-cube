import { showToast } from "./toast.js";

const HOUR = 60 * 60 * 1000;

// An open app keeps running the version it started with, and the server no longer has the
// files of that one
const offerNewVersion = async () => {
  const running = document.querySelector("script[type=module][src]")?.getAttribute("src");
  try {
    const response = await fetch("./index.html", {
      cache: "no-cache",
      headers: { accept: "text/html" },
    });
    if (response.ok && !(await response.text()).includes(running)) {
      showToast(
        "A new version is ready",
        ["Reload", () => location.reload()],
        ["Later", () => {}],
        { stays: true }
      );
    }
  } catch {
    // Offline: next time
  }
};

export const initPwa = () => {
  if (!("serviceWorker" in navigator)) {
    return;
  }

  if (window.location.protocol === "file:") {
    return;
  }

  const banner = document.getElementById("install-banner");
  const installButton = document.getElementById("install-button");
  const dismissButton = document.getElementById("install-dismiss");
  const installNote = document.getElementById("install-note");

  let deferredPrompt = null;
  const dismissedKey = "rubiksCubeInstallDismissed";

  const hideBanner = () => {
    if (banner) {
      banner.classList.add("hide");
    }
  };

  // Storage can be blocked; then the banner just shows each visit
  const wasDismissed = () => {
    try {
      return Boolean(localStorage.getItem(dismissedKey));
    } catch {
      return false;
    }
  };

  const showBanner = () => {
    const dismissed = wasDismissed();
    if (!banner || dismissed) {
      return;
    }
    banner.classList.remove("hide");
  };

  const isIos = () => /iphone|ipad|ipod/i.test(window.navigator.userAgent);
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;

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
      try {
        localStorage.setItem(dismissedKey, "true");
      } catch {
        // Not remembered, but still hidden for this visit
      }
      hideBanner();
    });
  }

  if (installNote) {
    installNote.classList.toggle("hide", !(isIos() && !isStandalone));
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
