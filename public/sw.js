const CACHE_PREFIX = "rubiks-cube-";
const CACHE_NAME = `${CACHE_PREFIX}v25`;
// How long to wait for the network when there is a saved page
const NETWORK_WAIT = 3000;
// Static assets that don't change (images, icons)
const STATIC_ASSETS = [
  "./manifest.json",
  "./favicon.ico",
  "./assets/main.png",
  "./assets/cube.png",
  "./assets/flat.png",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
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
  return pathname.includes("/assets/") && /-[A-Za-z0-9_-]{8}\.(js|css|woff2)$/.test(pathname);
};

// The scripts and styles a page or script of this app names
const namedFiles = (text) =>
  [...new Set([...text.matchAll(/["'`](?:\.\/)?(?:assets\/)?([\w-]+-[\w-]{8}\.(?:js|css))["'`]/g)].map(([, name]) => `./assets/${name}`))];

// Saves the page once all files of that version are saved. A page without its files is a
// dead app offline; until then the saved page of the version before still works.
const savePage = async (response) => {
  const cache = await caches.open(CACHE_NAME);
  const page = await response.clone().text();
  const saved = await cache.match("./index.html");
  if (saved && (await saved.text()) === page) {
    return;
  }
  const readFile = async (name) => {
    const saved = await cache.match(name, { ignoreVary: true });
    if (saved) {
      return saved.text();
    }
    const file = await fetch(name);
    if (!file.ok) {
      throw new Error(`${name} is not there`);
    }
    await cache.put(name, file.clone());
    return file.text();
  };
  const files = namedFiles(page);
  // Not the app but, say, a notice of the host
  if (!files.length) {
    throw new Error("No scripts in this page");
  }
  const texts = await Promise.all(files.map(readFile));
  // What the scripts load later: the cube, the charts, the solver
  const later = texts.flatMap(namedFiles).filter((name) => !files.includes(name));
  await Promise.all([...new Set(later)].map(readFile));
  await cache.put("./index.html", response);
};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => fetch("./index.html", { cache: "no-cache" }))
      .then((response) => {
        if (!response.ok) {
          throw new Error("No page to save");
        }
        return savePage(response);
      })
      .then(() => self.skipWaiting())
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
  // Leave other origins to the browser
  if (url.origin !== self.location.origin) {
    return;
  }
  if (url.pathname.endsWith("/sw.js") || url.pathname.endsWith("sw.js")) {
    return;
  }

  const accepts = event.request.headers.get("accept") || "";
  const isHtml = event.request.mode === "navigate" || accepts.includes("text/html");

  // Network-first for HTML (ensures fresh content), but bad wifi can keep you waiting forever
  if (isHtml) {
    const fromNetwork = fetch(event.request);
    // A failure is dealt with below, but maybe only after a look in the cache
    fromNetwork.catch(() => {});
    // The app also asks for the page, to see if it is still the newest: no saved one then
    if (event.request.mode !== "navigate") {
      event.respondWith(fromNetwork);
      return;
    }
    if (APP_SHELL.includes(url.pathname)) {
      event.waitUntil(
        fromNetwork
          .then((response) => (response.ok ? savePage(response.clone()) : undefined))
          .catch(() => {})
      );
    }
    event.respondWith(
      caches
        .open(CACHE_NAME)
        .then((cache) => cache.match("./index.html"))
        // Cache storage can fail; the network still works
        .catch(() => undefined)
        .then((saved) =>
          saved
            ? Promise.race([
                // The host can be down, or answer that it has trouble
                fromNetwork.then(
                  (response) => (response.status >= 500 ? saved : response),
                  () => saved
                ),
                new Promise((resolve) => setTimeout(resolve, NETWORK_WAIT, saved)),
              ])
            : fromNetwork
        )
    );
    return;
  }

  // Network-first for data files, so tutorial updates show at once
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
