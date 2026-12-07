import test from "node:test";
import assert from "node:assert/strict";
import {
  alertError,
  alertLink,
  createAlertService,
  groupLabel,
  groupsFor,
  previewAlertService,
} from "../../src/features/notifications/alert-groups.js";

test("each person sees the email groups that apply to them", () => {
  assert.deepEqual(
    groupsFor("client").map((g) => g.key),
    ["bookings", "reports", "messages", "reminders"],
  );
  // Inspectors deliver reports, so they get no report emails.
  assert.deepEqual(
    groupsFor("inspector").map((g) => g.key),
    ["bookings", "messages", "reminders"],
  );
  assert.ok(groupsFor("client").every((g) => g.title && g.text));
  assert.equal(groupLabel("messages"), "message alerts");
  assert.equal(groupLabel("nope"), "these emails");
});

test("the turn-off link must be complete", () => {
  const t = "9a7c1f2e-0000-4000-8000-00000000abcd";
  assert.deepEqual(alertLink(`?t=${t}&g=reminders`), {
    token: t,
    group: "reminders",
    valid: true,
  });
  assert.equal(alertLink(`?t=${t}`).valid, false);
  assert.equal(alertLink(`?t=${t}&g=everything`).valid, false);
  assert.equal(alertLink("?t=abc&g=bookings").valid, false);
  assert.equal(alertLink("").valid, false);
});

test("Supabase calls and plain-word errors", async () => {
  const calls = [];
  const client = {
    rpc: async (name, args) => {
      calls.push([name, args]);
      if (name === "email_alerts_by_link")
        return {
          data: null,
          error: {
            message:
              "Could not find the function public.email_alerts_by_link(token) in the schema cache",
          },
        };
      return { data: { bookings: true }, error: null };
    },
  };
  const api = createAlertService(client);
  assert.deepEqual(await api.mine(), { bookings: true });
  await api.save({ bookings: 1, reports: 0, messages: true });
  await api.turnOff("t", "messages");
  await assert.rejects(() => api.byLink("t"), /not set up yet/);
  assert.deepEqual(calls, [
    ["my_email_alerts", undefined],
    [
      "save_email_alerts",
      { bookings: true, reports: false, messages: true, reminders: false },
    ],
    ["turn_off_email_alerts", { token: "t", alert_group: "messages" }],
    ["email_alerts_by_link", { token: "t" }],
  ]);
  await assert.rejects(() => createAlertService(null).mine(), /not connected/);
  assert.match(alertError(new Error("Failed to fetch")), /couldn't reach/);
  assert.equal(
    alertError(new Error("Sign in to continue")),
    "Sign in to continue",
  );
});

test("the development preview remembers choices", async () => {
  const api = previewAlertService();
  assert.equal((await api.mine()).messages, true);
  await api.save({
    bookings: true,
    reports: true,
    messages: false,
    reminders: true,
  });
  assert.equal((await api.byLink()).messages, false);
  assert.equal((await api.turnOff("t", "reminders")).reminders, false);
  assert.deepEqual(await api.mine(), {
    bookings: true,
    reports: true,
    messages: false,
    reminders: false,
  });
});
