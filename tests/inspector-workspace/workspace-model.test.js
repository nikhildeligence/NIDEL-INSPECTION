import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dateKey,
  calendarDays,
  availabilityOn,
  credentialReminders,
} from "../../src/features/inspector-workspace/workspace-model.js";
import { blankProfile } from "../../src/features/inspector-profile/inspector-model.js";

test("calendar handles leap years and adjacent years with Monday first", () => {
  const feb = calendarDays(2028, 1);
  assert.equal(feb.length, 42);
  assert.equal(feb[0].weekday, "Monday");
  assert.equal(feb.filter((x) => x.current).length, 29);
  assert.ok(feb.some((x) => x.key === "2028-02-29"));
  assert.equal(calendarDays(2027, 0)[0].key, "2026-12-28");
});
test("today follows the inspector time zone across midnight and DST", () => {
  const instant = new Date("2026-11-26T02:00:00Z");
  assert.equal(dateKey(instant, "America/Toronto"), "2026-11-25");
  assert.equal(
    dateKey(new Date("2026-07-01T04:30:00Z"), "America/Toronto"),
    "2026-07-01",
  );
  assert.equal(
    dateKey(new Date("2026-01-01T04:30:00Z"), "America/Toronto"),
    "2025-12-31",
  );
});
test("time off overrides weekly hours, and paused requests override working days", () => {
  const d = blankProfile();
  d.schedule.Monday.enabled = true;
  assert.equal(availabilityOn(d, "2026-11-30").kind, "working");
  d.blockedDates = [
    { from: "2026-11-30", to: "2026-12-01", reason: "Training" },
  ];
  assert.equal(availabilityOn(d, "2026-11-30").detail, "Training");
  assert.equal(availabilityOn(d, "2026-12-01").kind, "away");
  d.availability = "paused";
  assert.equal(availabilityOn(d, "2026-12-07").label, "Requests paused");
});
test("expiry reminders include expired, today and 30-day boundary, excluding pending credentials", () => {
  const d = blankProfile();
  Object.assign(d, {
    licenceStatus: "licensed",
    licenceExpiry: "2026-11-25",
    insuranceStatus: "insured",
    insuranceExpiry: "2026-12-26",
  });
  const reminders = credentialReminders(d, "2026-11-26");
  assert.equal(reminders.length, 2);
  assert.equal(reminders[0].expired, true);
  d.insuranceExpiry = "2026-12-27";
  assert.equal(credentialReminders(d, "2026-11-26").length, 1);
  d.licenceExpiry = "2026-11-26";
  assert.match(credentialReminders(d, "2026-11-26")[0].message, /today/);
  d.licenceStatus = "pending";
  assert.equal(credentialReminders(d, "2026-11-26").length, 0);
});
