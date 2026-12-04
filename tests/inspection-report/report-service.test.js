import test from "node:test";
import assert from "node:assert/strict";
import {
  createReportService,
  retrySeconds,
} from "../../src/features/inspection-report/services/report-service.js";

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

test("professional report sends the login token and every section, and explains errors", async () => {
  const PRO_URL = "http://n8n.test/webhook/nidel-professional-report";
  const sections = [{ id: "a", title: "Roof", rating: "pass" }];
  await withFetch(
    { status: 200, body: { reportNumber: "NDI-2026-00042", sections: [] } },
    async (calls) => {
      const result = await createReportService(fakeClient()).professionalReport(
        "req-1",
        sections,
        PRO_URL,
      );
      assert.equal(result.reportNumber, "NDI-2026-00042");
      assert.equal(calls[0].url, PRO_URL);
      assert.equal(calls[0].init.headers.Authorization, "Bearer token-1");
      assert.deepEqual(JSON.parse(calls[0].init.body), {
        requestId: "req-1",
        sections,
      });
    },
  );
  const api = createReportService(fakeClient());
  await withFetch(
    { status: 429, body: { error: "The free AI limit was reached." } },
    async () =>
      assert.rejects(
        api.professionalReport("r", sections, PRO_URL),
        /free AI limit/,
      ),
  );
  await withFetch({ status: 404, body: {} }, async () =>
    assert.rejects(
      api.professionalReport("r", sections, PRO_URL),
      /Activate it in n8n/,
    ),
  );
  await withFetch(new TypeError("Failed to fetch"), async () =>
    assert.rejects(
      api.professionalReport("r", sections, PRO_URL),
      /professional report workflow is active/,
    ),
  );
  await assert.rejects(
    api.professionalReport("r", sections, ""),
    /VITE_PROFESSIONAL_REPORT_URL/,
  );
});

test("busy AI: the wait Groq asks for is read, and a daily limit is told apart", async () => {
  assert.equal(
    retrySeconds("Please try again in 13.077s. Need more tokens?"),
    13.077,
  );
  assert.equal(retrySeconds("Please try again in 7m12s."), 432);
  assert.equal(retrySeconds("Please try again in 1h2m"), 3720);
  assert.equal(retrySeconds("Please try again in 500ms."), 0.5);
  assert.equal(retrySeconds("Rate limit reached"), null);
  const minute =
    "Rate limit reached for model `qwen/qwen3.8-27b` in organization `org_1` service tier `on_demand` on tokens per minute (TPM): Limit 8000, Used 6970, Requested 3271. Please try again in 16.808s.";
  await withFetch(
    {
      status: 429,
      body: {
        error: "The AI is busy right now. Please try again in a minute.",
        detail: minute,
      },
    },
    async () => {
      const e = await createReportService(fakeClient())
        .aiDescription("r", section, [], URL)
        .catch((e) => e);
      assert.equal(e.status, 429);
      assert.equal(e.retryIn, 16.808);
      assert.equal(e.daily, false);
      assert.match(e.message, /busy/);
    },
  );
  const day = minute
    .replace("tokens per minute (TPM)", "tokens per day (TPD)")
    .replace("16.808s", "7m12s");
  await withFetch(
    { status: 429, body: { error: "The AI is busy right now.", detail: day } },
    async () => {
      const e = await createReportService(fakeClient())
        .aiDescription("r", section, [], URL)
        .catch((e) => e);
      assert.equal(e.daily, true);
      assert.match(e.message, /today's AI limit.*about 8 minutes/);
    },
  );
});
