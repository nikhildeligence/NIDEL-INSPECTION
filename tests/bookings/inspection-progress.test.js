import test from "node:test";
import assert from "node:assert/strict";
import {
  badgeFor,
  eventName,
  inFilter,
  progressSteps,
  reviewStage,
} from "../../src/features/bookings/model/booking-model.js";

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
    labels: steps.map((s) => s.label),
    done: steps.map((s) => s.done),
    current,
    notes: steps.map((s) => s.note),
  };
};

test("client progress follows the booking from request to report", () => {
  assert.deepEqual(view({ status: "requested" }).labels, [
    "Requested",
    "Confirmed",
    "Inspection",
    "Report ready",
    "All done",
  ]);
  assert.deepEqual(view({ status: "requested" }).done, [
    true,
    false,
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
  assert.deepEqual(confirmed.done, [true, true, false, false, false]);
  assert.equal(confirmed.current, 2);
  assert.match(confirmed.notes[1], /Dec 1, 2026/);
  assert.equal(confirmed.notes[2], "On the appointment day");

  const started = view({
    status: "in_progress",
    started_at: "2026-12-01T15:28:00Z",
  });
  assert.deepEqual(started.done, [true, true, false, false, false]);
  assert.equal(started.current, 2);
  assert.match(started.notes[2], /^Started Dec 1, 2026/);

  // Report delivered: the client's next step is to say if everything is OK.
  const ready = view({
    status: "completed",
    started_at: "2026-12-01T15:28:00Z",
  });
  assert.deepEqual(ready.done, [true, true, true, true, false]);
  assert.equal(ready.current, 4);
  assert.equal(ready.notes[3], "Open it in Your reports");
  assert.equal(ready.notes[4], "Tell your inspector if everything is OK");

  const asked = view({
    status: "completed",
    question_open_at: "2026-12-02T10:00:00Z",
  });
  assert.equal(asked.current, 4);
  assert.equal(asked.notes[4], "After your question is answered");

  const done = view({
    status: "completed",
    client_done_at: "2026-12-02T12:00:00Z",
  });
  assert.deepEqual(done.done, [true, true, true, true, true]);
  assert.equal(done.current, -1);
  assert.equal(done.notes[4], "You confirmed everything is OK");
});

test("after the report: review stage, badges and the inspector's filters", () => {
  const people = { client_id: "c", inspector_id: "i" };
  const delivered = { ...people, status: "completed" },
    asked = { ...delivered, question_open_at: "2026-12-02T10:00:00Z" },
    done = {
      ...delivered,
      client_done_at: "2026-12-02T12:00:00Z",
    },
    working = { ...people, status: "in_progress" };
  assert.equal(reviewStage(working), null);
  assert.equal(reviewStage(delivered), "review");
  assert.equal(reviewStage(asked), "question");
  assert.equal(reviewStage(done), "all_done");
  // All done wins over an old question.
  assert.equal(reviewStage({ ...done, question_open_at: "x" }), "all_done");

  assert.deepEqual(badgeFor(delivered, "i"), {
    key: "completed",
    label: "Waiting for client",
  });
  assert.deepEqual(badgeFor(delivered, "c"), {
    key: "completed",
    label: "Report ready",
  });
  assert.equal(badgeFor(asked, "i").label, "Question to answer");
  assert.equal(badgeFor(asked, "c").label, "Question sent");
  assert.deepEqual(badgeFor(done, "c"), { key: "all_done", label: "All done" });
  assert.deepEqual(badgeFor(working, "c"), {
    key: "in_progress",
    label: "In progress",
  });

  const rows = [working, delivered, asked, done];
  const pick = (f) => rows.filter((r) => inFilter(r, f));
  assert.deepEqual(pick("all"), rows);
  assert.deepEqual(pick("active"), [working]);
  assert.deepEqual(pick("reports"), [delivered, asked, done]);
  assert.deepEqual(pick("questions"), [asked]);
  assert.deepEqual(pick("waiting"), [delivered]);
  assert.deepEqual(pick("all_done"), [done]);
});

test("a new proposal on a confirmed booking keeps it confirmed", () => {
  const v = view({ status: "proposed", prior_status: "confirmed" });
  assert.deepEqual(v.done, [true, true, false, false, false]);
});

test("proposals: who is waiting, progress note and the inspector's filter", () => {
  const people = { client_id: "c", inspector_id: "i" };
  // The inspector sent a time & fee: the client has to answer.
  const fromInspector = {
    ...people,
    status: "proposed",
    proposed_by: "i",
    prior_status: "requested",
  };
  assert.deepEqual(badgeFor(fromInspector, "i"), {
    key: "proposed",
    label: "Waiting for client",
  });
  assert.deepEqual(badgeFor(fromInspector, "c"), {
    key: "proposed",
    label: "Proposal to review",
  });
  assert.equal(view(fromInspector).notes[1], "Review the proposal");
  assert.equal(inFilter(fromInspector, "waiting"), true);

  // The client asked for a new time on a confirmed booking.
  const fromClient = {
    ...people,
    status: "proposed",
    proposed_by: "c",
    prior_status: "confirmed",
  };
  assert.equal(badgeFor(fromClient, "c").label, "Waiting for inspector");
  assert.equal(badgeFor(fromClient, "i").label, "Proposal to review");
  assert.equal(inFilter(fromClient, "waiting"), false);
  assert.match(view(fromClient).notes[1], /Dec 1, 2026/);

  // A new request still waits for the inspector.
  assert.equal(
    view({ ...people, status: "requested" }).notes[1],
    "Waiting for the inspector",
  );
});

test("activity names read as plain words", () => {
  assert.equal(eventName("approve"), "accepted the proposal");
  assert.equal(eventName("propose"), "proposed a time & fee");
  assert.equal(eventName("start"), "started the inspection");
  assert.equal(eventName("reject_proposal"), "declined the proposal");
  assert.equal(eventName("information_ask"), "asked for more details");
  assert.equal(eventName("client_done"), "everything is OK");
  // Names that already read well stay as they are.
  assert.equal(eventName("message"), "message");
  assert.equal(eventName("report_delivered"), "report delivered");
});
