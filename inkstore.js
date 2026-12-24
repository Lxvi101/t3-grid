// Saves drawings to IndexedDB, one record per object. A change stays in
// `dirty` until the database confirms it. A failed or closed connection is
// reopened and the change written again, so ink is never on screen only.
const DB = "fleet.drawing",
  STORE = "objects",
  JOURNAL = "fleet.drawing.unsaved";

export function inkStore({ onStatus = () => {} } = {}) {
  const dirty = new Map();
  let db = null,
    opening = null,
    writing = false,
    failures = 0,
    timer = 0,
    status = "saved";

  function connect() {
    if (db) return Promise.resolve(db);
    opening ??= new Promise((ok, fail) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
      req.onerror = () => fail(req.error);
      req.onsuccess = () => {
        const connection = req.result;
        const forget = () => {
          if (db === connection) db = null;
        };
        connection.onclose = forget;
        connection.onversionchange = () => {
          forget();
          connection.close();
        };
        ok((db = connection));
      };
    }).finally(() => (opening = null));
    return opening;
  }
  function report() {
    // One failed attempt is retried within the second. Only tell people
    // about a problem that lasts.
    const next = !dirty.size ? "saved" : failures > 2 ? "failing" : "saving";
    if (next !== status) onStatus((status = next));
  }
  async function flush() {
    if (writing || !dirty.size) return;
    writing = true;
    clearTimeout(timer);
    const batch = new Map(dirty);
    try {
      const connection = await connect();
      await new Promise((ok, fail) => {
        const tx = connection.transaction(STORE, "readwrite"),
          objects = tx.objectStore(STORE);
        tx.oncomplete = ok;
        tx.onabort = () => fail(tx.error || Error("The save was cancelled"));
        for (const [id, value] of batch) value ? objects.put(value) : objects.delete(id);
      });
      // Keep whatever changed again while this batch was being written.
      for (const [id, value] of batch) if (dirty.get(id) === value) dirty.delete(id);
      failures = 0;
      if (!dirty.size) clearJournal();
    } catch {
      try {
        db?.close();
      } catch {}
      db = null;
      failures++;
      timer = setTimeout(flush, Math.min(8000, 100 * 2 ** failures));
    }
    writing = false;
    report();
    if (dirty.size && !failures) flush();
  }
  const clearJournal = () => {
    try {
      localStorage.removeItem(JOURNAL);
    } catch {}
  };
  return {
    // Every saved record, with changes the last visit couldn't finish saving.
    async load() {
      const connection = await connect();
      const saved = await new Promise((ok, fail) => {
        const read = connection.transaction(STORE).objectStore(STORE).getAll();
        read.onsuccess = () => ok(read.result);
        read.onerror = () => fail(read.error);
      });
      const records = new Map(saved.map((s) => [s.id, s]));
      try {
        for (const [id, value] of JSON.parse(localStorage.getItem(JOURNAL) || "[]"))
          if (!dirty.has(id)) dirty.set(id, value);
      } catch {}
      for (const [id, value] of dirty) value ? records.set(id, value) : records.delete(id);
      flush();
      return [...records.values()];
    },
    write(records, removed = []) {
      for (const s of records) dirty.set(s.id, s);
      for (const id of removed) dirty.set(id, null);
      flush();
      report();
    },
    retry() {
      failures = 0;
      flush();
    },
    // The page is going away, perhaps before a write finishes. Local storage
    // is synchronous, so it can hold the last changes for the next visit.
    journal() {
      if (!dirty.size) return;
      try {
        localStorage.setItem(JOURNAL, JSON.stringify([...dirty]));
      } catch {}
    },
    get status() {
      return status;
    },
  };
}
