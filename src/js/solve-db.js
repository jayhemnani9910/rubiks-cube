// Solves in IndexedDB, one record each. localStorage only holds about 5 MB, too little
// for years of practice. Keys count up, so the highest key is the newest solve.
const DB_NAME = "rubiksCube";
const STORE = "solves";
const OPEN_TIMEOUT = 5000;

export const openSolveDb = () =>
  new Promise((resolve, reject) => {
    // Some browsers never answer when storage is blocked
    const timer = setTimeout(() => reject(new Error("The database did not open")), OPEN_TIMEOUT);
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { autoIncrement: true });
      store.createIndex("id", "id");
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      resolve(request.result);
    };
    request.onerror = () => {
      clearTimeout(timer);
      reject(request.error);
    };
  });

// Newest first
export const readSolves = (db) =>
  new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result.reverse());
    request.onerror = () => reject(request.error);
  });

// Runs all of `change` or none of it
const write = (db, change) =>
  new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, "readwrite");
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    change(transaction.objectStore(STORE));
  });

export const insertSolve = (db, solve) => write(db, (store) => store.add(solve));

export const updateSolve = (db, solve) =>
  write(db, (store) => {
    const request = store.index("id").getKey(solve.id);
    request.onsuccess = () => {
      // Gone when another tab deleted it
      if (request.result !== undefined) {
        store.put(solve, request.result);
      }
    };
  });

export const removeSolves = (db, ids) =>
  write(db, (store) => {
    ids.forEach((id) => {
      const request = store.index("id").getKey(id);
      request.onsuccess = () => {
        if (request.result !== undefined) {
          store.delete(request.result);
        }
      };
    });
  });

export const rewriteSolves = (db, solves) =>
  write(db, (store) => {
    store.clear();
    solves.toReversed().forEach((solve) => store.add(solve));
  });
