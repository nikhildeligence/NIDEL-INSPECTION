/*
PHOTO UPLOAD QUEUE for the camera flow. Each photo is kept on the device first
(IndexedDB) and uploaded in the background, one at a time. If the signal drops,
photos wait and upload when the connection returns, even after the page reloads.
A photo is removed from the device only after the server has recorded it.
*/
import { quietly } from "../../../lib/logger.js";
const DB_NAME = "nidel-inspect-uploads",
  STORE = "photos";

function request(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

// Device storage. Falls back to memory where IndexedDB isn't available.
export function createUploadStore() {
  if (typeof indexedDB === "undefined") {
    const memory = new Map();
    return {
      put: async (item) => void memory.set(item.id, item),
      remove: async (id) => void memory.delete(id),
      list: async (requestId) =>
        [...memory.values()].filter((i) => i.requestId === requestId),
    };
  }
  let opening;
  const db = () =>
    (opening ||= new Promise((resolve, reject) => {
      const open = indexedDB.open(DB_NAME, 1);
      open.onupgradeneeded = () =>
        open.result.createObjectStore(STORE, { keyPath: "id" });
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    }));
  const store = async (mode) =>
    (await db()).transaction(STORE, mode).objectStore(STORE);
  return {
    put: async (item) =>
      void (await request((await store("readwrite")).put(item))),
    remove: async (id) =>
      void (await request((await store("readwrite")).delete(id))),
    list: async (requestId) =>
      (await request((await store("readonly")).getAll())).filter(
        (i) => i.requestId === requestId,
      ),
  };
}

// Errors that retrying won't fix: wrong file, no permission, inspection closed.
const PERMANENT =
  /does not match|choose a JPG|can be up to|unavailable|row-level security|Start the inspection|not valid/i;

export function createUploadQueue({ store, upload, onChange, retryMs = 8000 }) {
  let items = [],
    running = false,
    timer = null,
    disposed = false;
  const emit = (uploaded) => !disposed && onChange([...items], uploaded);
  const online = () => run();
  if (typeof window !== "undefined") window.addEventListener("online", online);

  async function run() {
    if (running || disposed) return;
    running = true;
    clearTimeout(timer);
    try {
      for (;;) {
        const next = items.find((i) => i.status === "waiting");
        if (!next) break;
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          timer = setTimeout(run, retryMs);
          break;
        }
        next.status = "uploading";
        emit();
        try {
          const media = await upload(next);
          items = items.filter((i) => i.id !== next.id);
          await store
            .remove(next.id)
            .catch(quietly("clearing an uploaded photo from the device"));
          emit(media);
        } catch (e) {
          next.error = e?.message || "Upload failed";
          if (PERMANENT.test(next.error)) {
            next.status = "failed";
            emit();
          } else {
            next.status = "waiting";
            emit();
            timer = setTimeout(run, retryMs);
            break;
          }
        }
      }
    } finally {
      running = false;
    }
  }

  return {
    // Resume photos left on this device from an earlier visit.
    async resume(requestId) {
      const saved = await store.list(requestId).catch(() => []);
      const known = new Set(items.map((i) => i.id));
      items.push(
        ...saved
          .filter((i) => !known.has(i.id))
          .map((i) => ({ ...i, status: "waiting", error: "" })),
      );
      emit();
      run();
    },
    async add({ id, requestId, sectionId, blob, name, type }) {
      const item = {
        id,
        requestId,
        sectionId,
        blob,
        name,
        type,
        createdAt: Date.now(),
      };
      items.push({ ...item, status: "waiting", error: "" });
      emit();
      await store.put(item).catch(quietly("keeping a photo on the device"));
      run();
    },
    async discard(id) {
      items = items.filter((i) => i.id !== id);
      await store
        .remove(id)
        .catch(quietly("removing a discarded photo from the device"));
      emit();
    },
    retry(id) {
      const item = items.find((i) => i.id === id);
      if (item) {
        item.status = "waiting";
        item.error = "";
        emit();
        run();
      }
    },
    items: () => [...items],
    dispose() {
      disposed = true;
      clearTimeout(timer);
      if (typeof window !== "undefined")
        window.removeEventListener("online", online);
    },
  };
}
