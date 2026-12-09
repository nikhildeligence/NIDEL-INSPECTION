import test from "node:test";
import assert from "node:assert/strict";
import {
  allowedActions,
  estimatePrice,
  matchInspector,
  newRequest,
  rankInspectors,
  rebookingDetails,
  validateRequest,
  zonedInstant,
} from "../../src/features/bookings/model/booking-model.js";
import {
  blankProfile,
  DAYS,
} from "../../src/features/inspector-profile/inspector-model.js";
import { createBookingService } from "../../src/features/bookings/services/booking-service.js";
const request = {
  ...newRequest({ name: "Alex Client" }),
  address: "123 Example Avenue",
  city: "Toronto",
  postal: "M5V 2T6",
  phone: "4165550100",
  date: "2027-01-05",
  area: "2000",
};
const profile = {
  ...blankProfile(),
  city: "Toronto",
  province: "Ontario",
  services: [request.service],
  propertyTypes: [request.propertyType],
  schedule: Object.fromEntries(
    DAYS.map((day) => [day, { enabled: true, start: "08:00", end: "17:00" }]),
  ),
  pricing: { [request.service]: { mode: "fixed", base: 425 } },
  experience: { [request.service]: "201+ inspections" },
};
test("rebooking preserves client details and uses the saved appointment without mutating the original", () => {
  const original = {
    id: "declined-request",
    inspector_id: "previous-inspector",
    details: {
      ...request,
      services: [request.service, "Pre-listing home inspection"],
      notes: "Please use the side entrance.",
      budget: "600",
    },
    starts_at: "2027-01-06T15:00:00Z",
    ends_at: "2027-01-06T17:30:00Z",
    timezone: "America/Toronto",
  };
  const copied = rebookingDetails(original);
  assert.equal(copied.address, request.address);
  assert.equal(copied.phone, request.phone);
  assert.equal(copied.contactName, request.contactName);
  assert.equal(copied.notes, original.details.notes);
  assert.equal(copied.budget, "600");
  assert.deepEqual(copied.services, original.details.services);
  assert.equal(copied.date, "2027-01-06");
  assert.equal(copied.time, "10:00");
  assert.equal(copied.duration, "2.5");
  assert.equal(copied.id, undefined);
  assert.equal(copied.inspector_id, undefined);
  copied.services.push("Another service");
  assert.equal(original.details.services.length, 2);
  assert.deepEqual(
    rebookingDetails({ ...original, details: request }).services,
    [request.service],
  );
});
test("time zones respect winter, summer and half-hour offsets, and reject DST gaps", () => {
  assert.equal(
    zonedInstant("2027-01-05", "09:00", "America/Toronto"),
    "2027-01-05T14:00:00.000Z",
  );
  assert.equal(
    zonedInstant("2027-07-05", "09:00", "America/Toronto"),
    "2027-07-05T13:00:00.000Z",
  );
  assert.equal(
    zonedInstant("2027-01-05", "09:00", "America/St_Johns"),
    "2027-01-05T12:30:00.000Z",
  );
  assert.throws(
    () => zonedInstant("2027-03-14", "02:30", "America/Toronto"),
    /does not exist/,
  );
});
test("request validation catches deadlines and missing required contact fields", () => {
  assert.deepEqual(validateRequest(request, Date.parse("2026-12-01")), []);
  assert.ok(
    validateRequest(
      { ...request, deadline: "2027-01-04", phone: "" },
      Date.parse("2026-12-01"),
    ).length >= 2,
  );
});
test("ranking excludes wrong services and cities, prioritizes working availability, respects time off", () => {
  const list = [
    { id: "paused", profile: { ...profile, availability: "paused" } },
    { id: "fit", profile },
    { id: "other-city", profile: { ...profile, city: "Ottawa" } },
    {
      id: "wrong-service",
      profile: { ...profile, services: ["Roof inspection"] },
    },
  ];
  assert.deepEqual(
    rankInspectors(list, request).map((x) => x.id),
    ["fit", "paused"],
  );
  assert.equal(
    matchInspector(
      {
        id: "away",
        profile: {
          ...profile,
          blockedDates: [{ from: "2027-01-05", to: "2027-01-06" }],
        },
      },
      request,
    ).available,
    false,
  );
});
test("area quotes convert units and missing area never becomes a fabricated price", () => {
  const p = {
    ...profile,
    pricing: {
      [request.service]: {
        mode: "area",
        base: 300,
        included: 1000,
        extra: 0.1,
        unit: "sq ft",
      },
    },
  };
  assert.equal(estimatePrice(p, request), 400);
  assert.equal(estimatePrice(p, { ...request, area: "" }), null);
  assert.equal(
    estimatePrice(p, { ...request, area: "185.80608", unit: "m²" }),
    400,
  );
});
test("only other participant can approve; inspector delivers in-progress reports", () => {
  const r = {
    client_id: "c",
    inspector_id: "i",
    status: "proposed",
    proposed_by: "i",
  };
  assert.ok(allowedActions(r, "c").includes("approve"));
  assert.ok(!allowedActions(r, "i").includes("approve"));
  assert.deepEqual(allowedActions(r, "stranger"), []);
  assert.deepEqual(allowedActions({ ...r, status: "in_progress" }, "i"), [
    "deliver",
  ]);
  // A professional report alone also completes the inspection.
  assert.deepEqual(
    allowedActions(
      {
        ...r,
        status: "completed",
        report_path: null,
        professional_report_path: "x/pro.pdf",
      },
      "i",
    ),
    ["replace_report", "delete_report"],
  );
  assert.deepEqual(
    allowedActions({ ...r, status: "completed", report_path: null }, "i"),
    [],
  );
});
test("service forwards concurrency version and fails clearly without connection", async () => {
  let args;
  const api = createBookingService({
    rpc: async (name, payload) => {
      args = { name, payload };
      return { data: { id: "r" }, error: null };
    },
  });
  await api.act({ id: "r", version: 7 }, "approve");
  assert.equal(args.payload.expected_version, 7);
  assert.equal(args.name, "act_on_inspection");
  await assert.rejects(
    () => createBookingService(null).list(),
    /not connected/,
  );
});

test("multiple services require all capabilities and combine fees; quote-only stays unknown", () => {
  const multi = { ...request, services: [request.service, "Roof inspection"] };
  assert.equal(
    matchInspector({ id: "single", profile }, multi).eligible,
    false,
  );
  const both = {
    ...profile,
    services: multi.services,
    pricing: {
      ...profile.pricing,
      "Roof inspection": { mode: "fixed", base: 150 },
    },
  };
  assert.equal(
    matchInspector({ id: "both", profile: both }, multi).eligible,
    true,
  );
  assert.equal(estimatePrice(both, multi), 575);
  assert.equal(
    estimatePrice(
      {
        ...both,
        pricing: { ...both.pricing, "Roof inspection": { mode: "quote" } },
      },
      multi,
    ),
    null,
  );
  assert.ok(
    validateRequest({ ...request, services: [] }, Date.parse("2026-12-01"))
      .length,
  );
});

test("inspector can replace or delete a delivered report; client cannot", () => {
  const r = {
    client_id: "c",
    inspector_id: "i",
    status: "completed",
    report_path: "x/report.pdf",
  };
  assert.deepEqual(allowedActions(r, "i"), ["replace_report", "delete_report"]);
  assert.deepEqual(allowedActions(r, "c"), []);
  assert.deepEqual(allowedActions({ ...r, report_path: null }, "i"), []);
  assert.deepEqual(
    allowedActions({ ...r, status: "in_progress", report_path: null }, "i"),
    ["deliver"],
  );
});

test("delete withdraws the report before deleting its file; replace deletes the old file", async () => {
  const calls = [];
  const storage = {
    upload: async (path) => {
      calls.push(["upload", path]);
      return { data: {}, error: null };
    },
    remove: async (paths) => {
      calls.push(["remove", ...paths]);
      return { data: [], error: null };
    },
  };
  const api = createBookingService({
    rpc: async (name, payload) => {
      calls.push([name, payload.expected_version]);
      return { data: { id: "r", status: "x" }, error: null };
    },
    storage: { from: () => storage },
  });
  const delivered = { id: "r", version: 4, report_path: "r/old.pdf" };
  await api.removeReport(delivered, "  Wrong photos  ");
  assert.deepEqual(calls, [
    ["remove_inspection_report", 4],
    ["remove", "r/old.pdf"],
  ]);
  calls.length = 0;
  const pdf = new File(["%PDF-1.4 test"], "new.pdf", {
    type: "application/pdf",
  });
  await api.uploadReport(delivered, pdf);
  assert.equal(calls[0][0], "upload");
  assert.deepEqual(calls[1], ["deliver_inspection_report", 4]);
  assert.deepEqual(calls[2], ["remove", "r/old.pdf"]);
});
