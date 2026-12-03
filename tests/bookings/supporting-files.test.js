import test from "node:test";
import assert from "node:assert/strict";
import { validateSupportingFile } from "../../src/features/bookings/model/supporting-files.js";
test("supporting files accept PDFs and images, reject mismatched or oversized files", async () => {
  assert.equal(
    await validateSupportingFile(
      new File(["%PDF-1.4 test"], "plan.pdf", { type: "application/pdf" }),
    ),
    "pdf",
  );
  assert.equal(
    await validateSupportingFile(
      new File([new Uint8Array([255, 216, 255, 0])], "photo.jpg", {
        type: "image/jpeg",
      }),
    ),
    "jpg",
  );
  await assert.rejects(
    () =>
      validateSupportingFile(
        new File(["plain text"], "fake.pdf", { type: "application/pdf" }),
      ),
    /does not match/,
  );
  await assert.rejects(
    () =>
      validateSupportingFile(
        new File(["<svg/>"], "drawing.svg", { type: "image/svg+xml" }),
      ),
    /Choose a PDF/,
  );
  await assert.rejects(
    () => validateSupportingFile({ type: "application/pdf", size: 10485761 }),
    /10 MB/,
  );
  await assert.rejects(
    () =>
      validateSupportingFile(
        new File([], "empty.pdf", { type: "application/pdf" }),
      ),
    /Choose a PDF/,
  );
});
