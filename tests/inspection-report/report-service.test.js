import test from "node:test";
import assert from "node:assert/strict";
import { createReportService } from "../../src/features/inspection-report/services/report-service.js";

const URL = "http://n8n.test/webhook/nidel-ai-description";
const SIGNED =
  "https://ref.supabase.co/storage/v1/object/sign/inspection-media/";
const fakeClient = (token = "token-1") => ({
  auth: {
    getSession: async () => ({
      data: { session: token ? { access_token: token } : null },
    }),
  },
  storage: {
    from: (bucket) => ({
      createSignedUrls: async (paths, expires) => ({
        data: paths.map((p) => ({
          path: p,
          signedUrl: `${SIGNED}${p}?e=${expires}&b=${bucket}`,
        })),
        error: null,
      }),
    }),
  },
});
function withFetch(reply, run) {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    if (reply instanceof Error) throw reply;
    return {
      ok: reply.status >= 200 && reply.status < 300,
      status: reply.status,
      json: async () => reply.body,
    };
  };
  return run(calls).finally(() => (globalThis.fetch = original));
}
const section = {
  section: "Property overview",
  fields: {},
  comments: ["Loose handrail"],
  description: "",
};

test("AI description sends the login token, section and 10-minute photo links", () =>
  withFetch(
    { status: 200, body: { description: "Fair overall.", model: "m" } },
    async (calls) => {
      const api = createReportService(fakeClient());
      const result = await api.aiDescription(
        "req-1",
        section,
        ["req-1/a.jpg"],
        URL,
      );
      assert.deepEqual(result, { description: "Fair overall.", model: "m" });
      assert.equal(calls[0].url, URL);
      assert.equal(calls[0].init.headers.Authorization, "Bearer token-1");
      const sent = JSON.parse(calls[0].init.body);
      assert.equal(sent.requestId, "req-1");
      assert.equal(sent.section, "Property overview");
      assert.deepEqual(sent.photos, [
        `${SIGNED}req-1/a.jpg?e=600&b=inspection-media`,
      ]);
    },
  ));

test("AI description shows the workflow's own error message", () =>
  withFetch(
    {
      status: 403,
      body: {
        error: "Only the inspector assigned to this inspection can use this.",
      },
    },
    async () => {
      const api = createReportService(fakeClient());
      await assert.rejects(
        api.aiDescription("req-1", section, [], URL),
        /assigned to this inspection/,
      );
    },
  ));

test("AI description explains an inactive workflow, n8n being off and a missing login", async () => {
  await withFetch(
    { status: 404, body: { message: "not registered" } },
    async () => {
      await assert.rejects(
        createReportService(fakeClient()).aiDescription("r", section, [], URL),
        /Publish \(activate\) it in n8n/,
      );
    },
  );
  await withFetch(new TypeError("Failed to fetch"), async () => {
    await assert.rejects(
      createReportService(fakeClient()).aiDescription("r", section, [], URL),
      /Check that n8n is running/,
    );
  });
  await withFetch({ status: 200, body: {} }, async (calls) => {
    await assert.rejects(
      createReportService(fakeClient(null)).aiDescription(
        "r",
        section,
        [],
        URL,
      ),
      /sign in again/,
    );
    assert.equal(calls.length, 0);
  });
  await assert.rejects(
    createReportService(fakeClient()).aiDescription("r", section, [], ""),
    /VITE_AI_DESCRIPTION_URL/,
  );
});
