const CACHE_PREFIX = "rubiks-cube-";
const CACHE_NAME = `${CACHE_PREFIX}v22`;
// Static assets that don't change (images, icons)
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./favicon.ico",
  "./assets/main.png",
  "./assets/cube.png",
  "./assets/flat.png",
  "./assets/icons/icon-192.svg",
  "./assets/icons/icon-512.svg",
  "./data/leaderboard.json",
  "./data/tutorial.json"
];

// The only HTML worth keeping for offline use
const APP_SHELL = [
  new URL("./", self.location).pathname,
  new URL("./index.html", self.location).pathname,
];

// Check if request is for a hashed asset (Vite-generated)
const isHashedAsset = (url) => {
  const pathname = new URL(url).pathname;
  return pathname.includes("/assets/") && /-[A-Za-z0-9_-]{8}\.(js|css)$/.test(pathname);
};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      // Cache storage is shared by every project on this origin; only remove our own old caches
      Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") {
    return;
  }

  const url = new URL(event.request.url);
  // Leave other origins (fonts) to the browser
  if (url.origin !== self.location.origin) {
    return;
  }
  if (url.pathname.endsWith("/sw.js") || url.pathname.endsWith("sw.js")) {
    return;
  }

  const accepts = event.request.headers.get("accept") || "";
  const isHtml = event.request.mode === "navigate" || accepts.includes("text/html");

  // Network-first for HTML (ensures fresh content)
  if (isHtml) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response.ok && APP_SHELL.includes(url.pathname)) {
            const responseClone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("./index.html", responseClone));
          }
          return response;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  // Network-first for data files, so leaderboard and tutorial updates show at once
  if (url.pathname.includes("/data/") && url.pathname.endsWith(".json")) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response.ok) {
            const responseClone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseClone));
            return response;
          }
          // Server error: the cached copy is better than an error page
          return caches.match(event.request).then((cached) => cached || response);
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // Hashed assets are immutable - cache-first is perfect
  // (the name says it all, so a Vary header from the server does not matter)
  if (isHashedAsset(event.request.url)) {
    event.respondWith(
      caches.match(event.request, { ignoreVary: true }).then((cached) => {
        if (cached) {
          return cached;
        }
        return fetch(event.request).then((response) => {
          if (response.ok) {
            const responseClone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseClone));
          }
          return response;
        });
      })
    );
    return;
  }

  // Stale-while-revalidate for other assets (images, data files)
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fetchPromise = fetch(event.request)
        .then((response) => {
          if (response.ok) {
            const responseClone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseClone));
          }
          return response;
        })
        .catch(() => cached || Response.error());

      return cached || fetchPromise;
    })
  );
});
