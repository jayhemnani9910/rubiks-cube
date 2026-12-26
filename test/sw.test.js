import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const BASE = "https://example.test/rubiks-cube/";
const code = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const STATIC = [...code.match(/STATIC_ASSETS = \[([^\]]*)\]/)[1].matchAll(/"\.\/([^"]*)"/g)].map(
  ([, name]) => name
);

// Runs the real worker against a server, a network and a cache that are made up
const makePhone = () => {
  const phone = { files: new Map(), network: "on" };
  const stores = new Map();
  const full = (request) => new URL(request.url ?? request, BASE).href;
  const fetch = async (request) => {
    if (phone.network === "hangs") {
      return new Promise(() => {});
    }
    if (phone.network === "off") {
      throw new TypeError("offline");
    }
    if (phone.network === "broken") {
      return new Response("Service unavailable", { status: 503 });
    }
    const body = phone.files.get(full(request).slice(BASE.length).split("?")[0] || "index.html");
    return new Response(body ?? "", { status: body === undefined ? 404 : 200 });
  };
  const open = async (name) => {
    const store = stores.get(name) ?? stores.set(name, new Map()).get(name);
    const cache = {
      match: async (request) => store.get(full(request))?.clone(),
      put: async (request, response) => store.set(full(request), response),
      addAll: async (list) => {
        for (const item of list) {
          const response = await fetch(item);
          assert.ok(response.ok, item);
          store.set(full(item), response);
        }
      },
    };
    return cache;
  };
  const caches = {
    open,
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
    match: async (request) => {
      for (const store of stores.values()) {
        const hit = store.get(full(request));
        if (hit) {
          return hit.clone();
        }
      }
      return undefined;
    },
  };

  let listeners;
  const waitFor = async (type) => {
    let work;
    listeners[type]({ waitUntil: (promise) => (work = promise) });
    await work;
  };
  phone.install = async (version) => {
    const before = listeners;
    listeners = {};
    const self = {
      location: new URL("sw.js", BASE),
      addEventListener: (type, listener) => (listeners[type] = listener),
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
    };
    new Function("self", "caches", "fetch", code.replace(/v\d+`/, `${version}\``))(self, caches, fetch);
    try {
      await waitFor("install");
    } catch (error) {
      listeners = before;
      throw error;
    }
    await waitFor("activate");
  };
  // -> the text of the answer, or null when it failed
  phone.ask = async (path, mode = "no-cors") => {
    const work = [];
    let answer;
    const headers = new Headers({ accept: mode === "no-cors" ? "*/*" : "text/html" });
    listeners.fetch({
      request: { method: "GET", url: BASE + path, mode, headers },
      respondWith: (promise) => (answer = promise),
      waitUntil: (promise) => work.push(promise),
    });
    const text = await answer.then((response) => (response?.ok ? response.text() : null), () => null);
    if (phone.network === "on") {
      await Promise.all(work);
    }
    return text;
  };
  phone.release = (version) => {
    phone.files = new Map([
      ...STATIC.map((name) => [name, "static"]),
      ["index.html", `<script src="./assets/index-${version}.js"></script>`],
      [`assets/index-${version}.js`, `import("./three-${version}.js")`],
      [`assets/three-${version}.js`, `cube ${version}`],
    ]);
  };
  // -> the version that starts, or null for a page without its files
  phone.start = async () => {
    const page = await phone.ask("", "navigate");
    const [, version] = page?.match(/index-(\w{8})/) ?? [];
    const works =
      version &&
      (await phone.ask(`assets/index-${version}.js`)) &&
      (await phone.ask(`assets/three-${version}.js`));
    return works ? version : null;
  };
  return phone;
};

const installed = async () => {
  const phone = makePhone();
  phone.release("AAAAAAAA");
  await phone.install("v1");
  return phone;
};

test("the app starts offline after the first visit", async () => {
  const phone = await installed();
  phone.network = "off";
  assert.equal(await phone.start(), "AAAAAAAA");
});

test("asking whether there is a new version does not break an offline start", async () => {
  const phone = await installed();
  phone.release("BBBBBBBB");
  assert.match(await phone.ask("index.html", "cors"), /BBBBBBBB/);
  phone.network = "off";
  assert.equal(await phone.start(), "AAAAAAAA");
});

test("a new service worker under an open app brings all files of its version", async () => {
  const phone = await installed();
  phone.release("BBBBBBBB");
  await phone.install("v2");
  phone.network = "off";
  assert.equal(await phone.start(), "BBBBBBBB");
});

test("a release without a new service worker works offline once it was opened", async () => {
  const phone = await installed();
  phone.release("BBBBBBBB");
  assert.match(await phone.ask("?source=pwa", "navigate"), /BBBBBBBB/);
  phone.network = "off";
  assert.equal(await phone.start(), "BBBBBBBB");
});

test("offline there is no answer to whether there is a new version", async () => {
  const phone = await installed();
  phone.network = "off";
  assert.equal(await phone.ask("index.html", "cors"), null);
});

test("the saved app opens while the server has trouble", async () => {
  const phone = await installed();
  phone.network = "broken";
  assert.equal(await phone.start(), "AAAAAAAA");
});

test("a page that is not the app does not take the place of the saved one", async () => {
  const phone = await installed();
  phone.files.set("index.html", "<h1>Back in a moment</h1>");
  await phone.ask("", "navigate");
  phone.network = "off";
  assert.equal(await phone.start(), "AAAAAAAA");
});

test("a release that is only half there leaves the version that works", async () => {
  const phone = await installed();
  phone.release("BBBBBBBB");
  phone.files.delete("assets/three-BBBBBBBB.js");
  await assert.rejects(phone.install("v2"));
  await phone.ask("", "navigate").catch(() => {});
  phone.network = "off";
  assert.equal(await phone.start(), "AAAAAAAA");
});

test("the saved page opens when the network never answers", async (t) => {
  const phone = await installed();
  phone.network = "hangs";
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const page = phone.ask("", "navigate");
  await new Promise(setImmediate);
  t.mock.timers.tick(3000);
  assert.match(await page, /AAAAAAAA/);
});
