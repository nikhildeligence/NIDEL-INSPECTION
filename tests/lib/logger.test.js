import test from "node:test";
import assert from "node:assert/strict";
import { logError, quietly, setErrorReporter } from "../../src/lib/logger.js";

test("handled errors reach the monitoring hook with their context", () => {
  const seen = [];
  setErrorReporter((error, context) => seen.push([error.message, context]));
  logError(new Error("network down"), "saving the comment library");
  quietly("loading photo links")(new Error("timeout"));
  assert.deepEqual(seen, [
    ["network down", "saving the comment library"],
    ["timeout", "loading photo links"],
  ]);
  setErrorReporter(null);
});

test("a broken monitoring hook never breaks the page", () => {
  setErrorReporter(() => {
    throw Error("reporter failed");
  });
  assert.doesNotThrow(() => logError(new Error("x"), "test"));
  setErrorReporter(null);
  assert.doesNotThrow(() => logError(new Error("y")));
});
