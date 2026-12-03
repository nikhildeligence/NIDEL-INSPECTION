import test from "node:test";
import assert from "node:assert/strict";
import { openPendingTab } from "../../src/lib/new-tab.js";

function fakeTab() {
  const body = [];
  return {
    opener: { page: "the app" },
    closed: false,
    location: { href: "about:blank" },
    document: {
      title: "",
      body: { append: (el) => body.push(el) },
      createElement: () => ({ style: {} }),
    },
    body,
    close() {
      this.closed = true;
    },
  };
}

test("the report tab is cut off from the app, shows a message, then the file", () => {
  const tab = fakeTab();
  globalThis.window = { open: () => tab };
  const pending = openPendingTab({
    title: "Basic report",
    message: "Preparing…",
  });
  assert.equal(tab.opener, null);
  assert.equal(tab.document.title, "Basic report");
  assert.equal(tab.body[0].textContent, "Preparing…");
  assert.equal(pending.show("blob:report"), true);
  assert.equal(tab.location.href, "blob:report");
  delete globalThis.window;
});

test("a blocked or closed tab is reported so the page can fall back", () => {
  globalThis.window = { open: () => null };
  assert.equal(openPendingTab().show("blob:x"), false);
  const tab = fakeTab();
  globalThis.window = { open: () => tab };
  const pending = openPendingTab();
  pending.close();
  assert.equal(tab.closed, true);
  assert.equal(pending.show("blob:y"), false);
  delete globalThis.window;
});
