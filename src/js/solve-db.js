// Solves in IndexedDB, one record each. localStorage only holds about 5 MB, too little
// for years of practice. Keys count up, so the highest key is the newest solve.
const DB_NAME = "rubiksCube";
const STORE = "solves";
// Holds the settings and sessions that belong to an import, until localStorage has them
const META = "meta";
const PENDING = "head";
const OPEN_TIMEOUT = 5000;

export const openSolveDb = () =>
  new Promise((resolve, reject) => {
    // Some browsers never answer when storage is blocked
    const timer = setTimeout(() => reject(new Error("The database did not open")), OPEN_TIMEOUT);
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { autoIncrement: true });
      store.createIndex("id", "id");
      request.result.createObjectStore(META);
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

// Newest first; solves without a date count as the oldest
export const newestFirst = (a, b) => {
  const [dateA, dateB] = [a.createdAt ?? "", b.createdAt ?? ""];
  if (dateA === dateB) {
    return 0;
  }
  return dateA < dateB ? 1 : -1;
};

// -> { solves, head }; `head` is what an unfinished import left behind, if anything
export const readDb = (db) =>
  new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE, META]);
    const solves = transaction.objectStore(STORE).getAll();
    const head = transaction.objectStore(META).get(PENDING);
    transaction.oncomplete = () =>
      resolve({ solves: solves.result.reverse().sort(newestFirst), head: head.result });
    transaction.onabort = () => reject(transaction.error);
  });

// Runs all of `change` or none of it
const write = (db, change) =>
  new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE, META], "readwrite");
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    change(transaction.objectStore(STORE), transaction.objectStore(META));
  });

const addIfNew = (store, solve) => {
  const request = store.index("id").getKey(solve.id);
  request.onsuccess = () => {
    if (request.result === undefined) {
      store.add(solve);
    }
  };
};

export const insertSolve = (db, solve) => write(db, (store) => addIfNew(store, solve));

// Puts a solve back under the key it had, as the keys are the order
export const putBackSolve = (db, solve, key) => write(db, (store) => store.put(solve, key));

export const updateSolves = (db, solves) =>
  write(db, (store) => {
    solves.forEach((solve) => {
      const request = store.index("id").getKey(solve.id);
      request.onsuccess = () => {
        // Gone when another tab deleted it
        if (request.result !== undefined) {
          store.put(solve, request.result);
        }
      };
    });
  });

// Answers with the keys the solves had
export const removeSolves = async (db, ids) => {
  const keys = [];
  await write(db, (store) => {
    ids.forEach((id) => {
      const request = store.index("id").getKey(id);
      request.onsuccess = () => {
        if (request.result !== undefined) {
          keys.push(request.result);
          store.delete(request.result);
        }
      };
    });
  });
  return keys;
};

// Adds the `solves` that are not there yet, which another tab may have done a moment
// ago, or puts them in place of everything, together with the settings and
// sessions they belong to. Call forgetHead() once those are in localStorage.
export const importSolves = (db, solves, head, { replace }) =>
  write(db, (store, meta) => {
    if (replace) {
      store.clear();
    }
    [...solves].reverse().forEach((solve) => addIfNew(store, solve));
    meta.put(head, PENDING);
  });

export const forgetHead = (db) => write(db, (_store, meta) => meta.delete(PENDING));
