import test from "node:test";
import assert from "node:assert/strict";
import { progressSteps } from "../../src/features/bookings/model/booking-model.js";

const base = {
  inspector_name: "Alex Morgan",
  timezone: "America/Toronto",
  starts_at: "2026-12-01T15:30:00Z",
  started_at: null,
  prior_status: null,
};
const view = (r) => {
  const { steps, current } = progressSteps({ ...base, ...r });
  return {
    done: steps.map((s) => s.done),
    current,
    notes: steps.map((s) => s.note),
  };
};

test("client progress follows the booking from request to report", () => {
  assert.deepEqual(view({ status: "requested" }).done, [
    true,
    false,
    false,
    false,
  ]);
  assert.equal(view({ status: "requested" }).current, 1);
  assert.equal(
    view({ status: "requested" }).notes[1],
    "Waiting for the inspector",
  );

  const confirmed = view({ status: "confirmed" });
  assert.deepEqual(confirmed.done, [true, true, false, false]);
  assert.equal(confirmed.current, 2);
  assert.match(confirmed.notes[1], /Dec 1, 2026/);
  assert.equal(confirmed.notes[2], "On the appointment day");

  const started = view({
    status: "in_progress",
    started_at: "2026-12-01T15:28:00Z",
  });
  assert.deepEqual(started.done, [true, true, false, false]);
  assert.equal(started.current, 2);
  assert.match(started.notes[2], /^Started Dec 1, 2026/);

  const done = view({
    status: "completed",
    started_at: "2026-12-01T15:28:00Z",
  });
  assert.deepEqual(done.done, [true, true, true, true]);
  assert.equal(done.current, -1);
  assert.equal(done.notes[3], "Open it in Your reports");
});

test("a new proposal on a confirmed booking keeps it confirmed", () => {
  const v = view({ status: "proposed", prior_status: "confirmed" });
  assert.deepEqual(v.done, [true, true, false, false]);
});
