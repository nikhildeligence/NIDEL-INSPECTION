import test from "node:test";
import assert from "node:assert/strict";
import {
  outsideStartWindow,
  readyToStart,
} from "../../src/features/bookings/model/start-inspection-model.js";
test("start readiness requires each check and timing acknowledgement only outside window", () => {
  const r = {
    starts_at: "2026-12-02T10:00:00Z",
    ends_at: "2026-12-02T12:00:00Z",
  };
  assert.equal(outsideStartWindow(r, Date.parse("2026-12-02T09:59:00Z")), true);
  assert.equal(
    outsideStartWindow(r, Date.parse("2026-12-02T10:30:00Z")),
    false,
  );
  assert.equal(outsideStartWindow(r, Date.parse("2026-12-02T10:31:00Z")), true);
  assert.equal(outsideStartWindow(r, Date.parse("2026-12-02T12:01:00Z")), true);
  assert.equal(readyToStart({ access: true, ready: true }, false), false);
  const checks = { access: true, ready: true, equipment: true };
  assert.equal(readyToStart(checks, false), true);
  assert.equal(readyToStart(checks, true), false);
  assert.equal(
    readyToStart({ ...checks, outsideAcknowledged: true }, true),
    true,
  );
});
