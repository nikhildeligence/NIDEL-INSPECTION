import { test } from "node:test";
import assert from "node:assert/strict";
import {
  blankProfile,
  validateStep,
  validateAll,
  completion,
  normalizePostal,
  validPostal,
  validateDocument,
} from "../../src/features/inspector-profile/inspector-model.js";
function filled() {
  const d = blankProfile({ name: "Test Inspector" });
  Object.assign(d, {
    phone: "+1 416 555 0123",
    province: "Ontario",
    city: "Toronto",
    postal: "M5V 2T6",
    services: ["Pre-purchase home inspection"],
    propertyTypes: ["Detached home"],
    serviceAreas: ["Toronto, Ontario"],
    experience: { "Pre-purchase home inspection": "11–50 inspections" },
    pricing: { "Pre-purchase home inspection": { mode: "quote" } },
    licenceStatus: "not-required",
    insuranceStatus: "pending",
    attestation: true,
  });
  d.schedule.Monday.enabled = true;
  return d;
}
test("completion measures actual details, not navigation", () => {
  assert.equal(completion(blankProfile()), 0);
  assert.equal(completion(filled()), 100);
  assert.deepEqual(validateAll(filled()), []);
});
test("Canadian postal validation and formatting", () => {
  assert.equal(normalizePostal("m5v2t6"), "M5V 2T6");
  assert.ok(validPostal("V6B 1A1"));
  assert.ok(!validPostal("37203"));
  assert.ok(!validPostal("D1D 1D1"));
});
test("selected specialties require an experience range", () => {
  const d = filled();
  d.services.push("Radon measurement");
  assert.match(validateStep(d, 1).join(), /Radon/);
  d.experience["Radon measurement"] = "Expert";
  assert.match(validateStep(d, 1).join(), /experience range/);
});
test("area pricing and working hours fail invalid values", () => {
  const d = filled();
  d.pricing[d.services[0]] = {
    mode: "area",
    base: "-20",
    included: "0",
    extra: "",
    unit: "sq ft",
  };
  d.schedule.Monday.end = "08:00";
  assert.ok(validateStep(d, 3).length >= 4);
  d.availability = "paused";
  d.pricing[d.services[0]] = { mode: "quote" };
  assert.deepEqual(validateStep(d, 3), []);
});
test("expired licence and insurance cannot complete as current", () => {
  const d = filled();
  Object.assign(d, {
    licenceStatus: "licensed",
    licenceNumber: "123",
    licenceIssuer: "Test authority",
    licenceExpiry: "2020-01-01",
    insuranceStatus: "insured",
    insurer: "Test provider",
    eoCoverage: "1000000",
    liabilityCoverage: "1000000",
    insuranceExpiry: "2020-01-01",
  });
  assert.equal(validateStep(d, 4, "2026-11-25").length, 2);
});
test("confirmation is needed without claiming verification", () => {
  const d = filled();
  d.attestation = false;
  assert.deepEqual(
    validateAll(d).map((x) => x.step),
    [5],
  );
});
test("file size and content checks reject disguised uploads", async () => {
  const pdf = new File(["%PDF-1.7\nexample"], "sample.pdf", {
    type: "application/pdf",
  });
  await validateDocument(pdf);
  await assert.rejects(
    validateDocument(
      new File(["not a PDF"], "sample.pdf", { type: "application/pdf" }),
    ),
    /actual PDF/,
  );
  await assert.rejects(
    validateDocument(new File([], "empty.pdf", { type: "application/pdf" })),
    /non-empty/,
  );
  await assert.rejects(validateDocument({ size: 11 * 1024 * 1024 }), /10 MB/);
});
