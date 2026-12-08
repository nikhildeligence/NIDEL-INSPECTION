import test from "node:test";
import assert from "node:assert/strict";
import {
  activityItems,
  newCount,
  newestTime,
  previewActivity,
  readSeen,
  saveSeen,
  timeAgo,
} from "../../src/features/top-menus/activity-feed.js";

const request = {
  client_id: "c1",
  inspector_id: "i1",
  client_name: "Jamie Chen",
  inspector_name: "Alex Morgan",
  address: "48 Maple Avenue, Toronto, ON",
};
const row = (id, actor, action, minutesAgo, note = "") => ({
  id,
  request_id: "r1",
  actor_id: actor,
  action,
  note,
  created_at: new Date(
    Date.UTC(2026, 11, 8, 12, 0) - minutesAgo * 60000,
  ).toISOString(),
  request,
});

test("notifications show what the other person did, newest first", () => {
  const items = activityItems(
    [
      row(1, "c1", "requested", 90, "Inspection request sent."),
      row(2, "i1", "propose", 30),
      row(3, "c1", "message", 5, "Can we   start\nat 9:30?"),
      row(4, "c1", "something_new", 1),
    ],
    { userId: "i1", role: "inspector" },
  );
  // The inspector's own proposal is not a notification.
  assert.deepEqual(
    items.map((i) => i.id),
    [4, 3, 1],
  );
  assert.equal(items[1].who, "Jamie Chen");
  assert.equal(items[1].text, "sent you a message");
  assert.equal(items[1].note, "Can we start at 9:30?");
  assert.equal(items[1].place, request.address);
  assert.equal(items[1].link, "/inspector/inspections/r1");
  assert.equal(items[1].kind, "message");
  // The request's own system note is not repeated.
  assert.equal(items[2].note, "");
  // Unknown steps still read sensibly.
  assert.equal(items[0].text, "something new");
});

test("clients open their own inspection page", () => {
  const [item] = activityItems([row(1, "i1", "report_delivered", 1)], {
    userId: "c1",
    role: "client",
  });
  assert.equal(item.who, "Alex Morgan");
  assert.equal(item.text, "delivered your report");
  assert.equal(item.link, "/client/inspections/r1");
  assert.deepEqual(activityItems(null, { userId: "c1", role: "client" }), []);
});

test("new means newer than the last time the list was opened", () => {
  const items = activityItems(
    [row(1, "c1", "message", 60), row(2, "c1", "message", 5)],
    { userId: "i1", role: "inspector" },
  );
  const between = items[1].time + 1;
  assert.equal(newCount(items, between), 1);
  assert.equal(newCount(items, newestTime(items)), 0);
  assert.equal(newestTime([]), 0);
});

test("the last-seen time is kept per person, with a week as the first look", () => {
  const store = {};
  globalThis.localStorage = {
    getItem: (k) => store[k] ?? null,
    setItem: (k, v) => (store[k] = String(v)),
  };
  const now = 1_800_000_000_000;
  assert.equal(readSeen("u1", now), now - 7 * 24 * 60 * 60 * 1000);
  saveSeen("u1", 1234);
  assert.equal(readSeen("u1", now), 1234);
  assert.equal(readSeen("u2", now), now - 7 * 24 * 60 * 60 * 1000);
  delete globalThis.localStorage;
  // Blocked storage still gives an answer.
  assert.equal(readSeen("u1", now), now - 7 * 24 * 60 * 60 * 1000);
});

test("times read naturally", () => {
  const now = Date.UTC(2026, 11, 8, 12, 0);
  assert.equal(timeAgo(now - 20 * 1000, now), "just now");
  assert.equal(timeAgo(now - 5 * 60000, now), "5 min ago");
  assert.equal(timeAgo(now - 3 * 3600000, now), "3 hr ago");
  assert.equal(timeAgo(now - 26 * 3600000, now), "yesterday");
  assert.equal(timeAgo(now - 3 * 86400000, now), "3 days ago");
  assert.match(timeAgo(now - 30 * 86400000, now), /Nov/);
});

test("previews have sample notifications from the other person", async () => {
  const rows = await previewActivity("inspector").recentActivity("preview");
  const items = activityItems(rows, { userId: "preview", role: "inspector" });
  assert.equal(items.length, 4);
  assert.ok(items.every((i) => i.who === "Jamie Chen"));
  const client = activityItems(
    await previewActivity("client").recentActivity("preview"),
    { userId: "preview", role: "client" },
  );
  assert.ok(client.every((i) => i.who === "Alex Morgan"));
});
