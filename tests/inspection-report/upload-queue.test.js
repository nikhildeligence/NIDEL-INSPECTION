import test from "node:test";
import assert from "node:assert/strict";
import {
  createUploadQueue,
  createUploadStore,
} from "../../src/features/inspection-report/services/upload-queue.js";

test("photos wait on the device, retry after a network error and are removed once recorded", async () => {
  const store = createUploadStore();
  let attempts = 0;
  const uploaded = [];
  let resolveDone;
  const done = new Promise((r) => (resolveDone = r));
  const queue = createUploadQueue({
    store,
    retryMs: 10,
    upload: async (item) => {
      attempts++;
      if (attempts === 1) throw Error("Failed to fetch");
      if (item.name === "bad.gif")
        throw Error("bad.gif: choose a JPG, PNG, WebP or MP4 file.");
      return { id: item.id, sectionId: item.sectionId };
    },
    onChange: (items, media) => {
      if (media) uploaded.push(media.id);
      if (uploaded.length === 1 && items.every((i) => i.status === "failed"))
        resolveDone(items);
    },
  });
  await queue.add({
    id: "a",
    requestId: "r",
    sectionId: "s",
    blob: new Blob(["x"]),
    name: "a.jpg",
    type: "image/jpeg",
  });
  await queue.add({
    id: "b",
    requestId: "r",
    sectionId: "s",
    blob: new Blob(["x"]),
    name: "bad.gif",
    type: "image/gif",
  });
  const left = await done;
  assert.deepEqual(uploaded, ["a"]);
  assert.equal(left.length, 1);
  assert.equal(left[0].id, "b");
  assert.deepEqual(
    (await store.list("r")).map((i) => i.id),
    ["b"],
  );
  await queue.discard("b");
  assert.equal((await store.list("r")).length, 0);
  queue.dispose();
});

test("photos left on the device are resumed", async () => {
  const store = createUploadStore();
  await store.put({
    id: "old",
    requestId: "r",
    sectionId: "s",
    blob: new Blob(["x"]),
    name: "o.jpg",
    type: "image/jpeg",
  });
  await store.put({
    id: "other",
    requestId: "x",
    sectionId: "s",
    blob: new Blob(["x"]),
    name: "o.jpg",
    type: "image/jpeg",
  });
  const sent = [];
  const finished = new Promise((resolve) => {
    const queue = createUploadQueue({
      store,
      upload: async (item) => {
        sent.push(item.id);
        return { id: item.id };
      },
      onChange: (items, media) => media && !items.length && resolve(queue),
    });
    queue.resume("r");
  });
  (await finished).dispose();
  assert.deepEqual(sent, ["old"]);
});
