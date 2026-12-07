// Run after: npm install --prefix .local-data/booking-test --no-save @electric-sql/pglite
// Email alerts (supabase/06-email-alerts.sql): each Messages & activity line becomes alerts for the
// right people, settings and the "turn off" link are respected, messages are grouped, a booking step
// never fails because of an alert, alerts are sent with Resend once set up, Resend's answers mark
// them sent / tried again / failed, and reminders go out at 10 a.m. the day before.
import { PGlite } from "../../.local-data/booking-test/node_modules/@electric-sql/pglite/dist/index.js";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";

const client = "00000000-0000-4000-8000-000000000001",
  inspector = "00000000-0000-4000-8000-000000000002",
  stranger = "00000000-0000-4000-8000-000000000003",
  id = "00000000-0000-4000-8000-000000000010";

async function setup() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth; create schema storage;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.user',true),'')::uuid$$;
 grant usage on schema public,auth,storage to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;
 create table auth.users(id uuid primary key,email text);
 create table public.profiles(id uuid primary key,full_name text,role text);
 create table public.inspector_profiles(user_id uuid primary key,data jsonb,status text);
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id bigint generated always as identity,bucket_id text,name text);
 alter table storage.objects enable row level security; grant select on storage.objects to anon; grant select,insert,delete on storage.objects to authenticated; grant usage on sequence storage.objects_id_seq to authenticated;
 create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;`);
  for (const file of [
    "01-bookings.sql",
    "03-report-numbers.sql",
    "04-professional-reports.sql",
    "05-client-review.sql",
    "06-email-alerts.sql",
    // Safe to run again.
    "06-email-alerts.sql",
  ])
    await db.exec(
      await readFile(
        new URL("../../supabase/" + file, import.meta.url),
        "utf8",
      ),
    );
  await db.query(
    "insert into profiles values($1,'Jamie Chen','client'),($2,'Alex Morgan','inspector'),($3,'Other Person','client')",
    [client, inspector, stranger],
  );
  await db.query(
    "insert into auth.users values($1,'jamie@example.com'),($2,'alex@example.com'),($3,'other@example.com')",
    [client, inspector, stranger],
  );
  await db.query(
    `insert into inspection_requests(id,client_id,inspector_id,client_name,inspector_name,details,starts_at,ends_at,timezone,status)
     values($1,$2,$3,'Jamie Chen','Alex Morgan','{"address":"48 Maple Crescent","city":"Oakville","province":"Ontario"}',
       '2026-12-15T15:00Z','2026-12-15T18:00Z','America/Toronto','requested')`,
    [id, client, inspector],
  );
  return db;
}

test("email alerts: who gets what, settings, grouping, turn-off link", async () => {
  const db = await setup();
  try {
    async function as(who) {
      await db.exec("reset role");
      await db.query("select set_config('app.user',$1,false)", [who || ""]);
      await db.exec(who ? "set role authenticated" : "set role anon");
    }
    const asOwner = () => db.exec("reset role");
    const row = async () => {
      await asOwner();
      return (
        await db.query("select * from inspection_requests where id=$1", [id])
      ).rows[0];
    };
    const act = async (who, action, note = "") => {
      const r = await row();
      await as(who);
      return (
        await db.query(
          "select * from act_on_inspection($1,$2,$3,$4,null,null,null)",
          [id, r.version, action, note],
        )
      ).rows[0];
    };
    // A step written straight into Messages & activity (for steps whose own
    // functions need storage or an inspector schedule, tested elsewhere).
    const event = async (actor, action, note = "") => {
      await asOwner();
      await db.query(
        "insert into inspection_events(request_id,actor_id,action,note) values($1,$2,$3,$4)",
        [id, actor, action, note],
      );
    };
    let seen = 0;
    // The alerts added since the last call: [kind, who, group].
    const fresh = async () => {
      await asOwner();
      const rows = (
        await db.query(
          "select kind,recipient_id,alert_group,email,payload,status,attempts from email_alerts order by created_at,email",
        )
      ).rows;
      const out = rows.slice(seen);
      seen = rows.length;
      return out;
    };
    const short = (rows) =>
      rows.map((a) => [
        a.kind,
        a.recipient_id === client ? "client" : "inspector",
        a.alert_group,
      ]);

    // New request: the inspector is told, with everything the email needs.
    await event(client, "requested", "Inspection request sent.");
    let got = await fresh();
    assert.deepEqual(short(got), [["request_new", "inspector", "bookings"]]);
    const first = got[0];
    assert.equal(first.email, "alex@example.com");
    assert.equal(first.status, "waiting");
    assert.equal(first.payload.role, "inspector");
    assert.equal(first.payload.name, "Alex");
    assert.equal(first.payload.otherName, "Jamie Chen");
    assert.equal(first.payload.address, "48 Maple Crescent");
    assert.equal(first.payload.city, "Oakville, Ontario");
    assert.equal(first.payload.timezone, "America/Toronto");
    // The report number is given at confirmation (03-report-numbers.sql).
    assert.equal(first.payload.reportNumber, null);
    assert.equal(first.payload.path, "/inspector/inspections/" + id);
    assert.match(
      first.payload.turnOffPath,
      /^\/alerts\?t=[0-9a-f-]{36}&g=bookings$/,
    );
    // Files sent with the new request are part of it: no separate email.
    await event(client, "file_added", "Client added: Floor plan");
    assert.deepEqual(await fresh(), []);

    // A proposal goes to the other person, with the proposed time and fee.
    await asOwner();
    await db.query(
      `update inspection_requests set status='proposed',prior_status='requested',proposed_by=$2,
       proposal='{"starts_at":"2026-12-16T15:00:00Z","ends_at":"2026-12-16T18:00:00Z","price":450}' where id=$1`,
      [id, inspector],
    );
    await event(inspector, "propose", "Proposed appointment");
    got = await fresh();
    assert.deepEqual(short(got), [["proposal", "client", "bookings"]]);
    assert.equal(got[0].payload.proposedStart, "2026-12-16T15:00:00Z");
    assert.equal(got[0].payload.price, 450);
    assert.equal(got[0].payload.path, "/client/inspections/" + id);

    // Confirmed: both people get it (a record of the booking).
    await asOwner();
    await db.query(
      `update inspection_requests set status='confirmed',proposal=null,proposed_by=null,prior_status=null,price=450,
       starts_at='2026-12-16T15:00Z',ends_at='2026-12-16T18:00Z' where id=$1`,
      [id],
    );
    await event(client, "approve", "Confirmed appointment");
    got = await fresh();
    assert.deepEqual(short(got), [
      ["confirmed", "inspector", "bookings"],
      ["confirmed", "client", "bookings"],
    ]);
    assert.match(got[0].payload.reportNumber, /^NDI-2026-\d{5}$/);
    assert.equal(got[0].payload.price, 450);

    // Messages go to the other person; more within 15 minutes are grouped.
    await act(client, "message", "Is the attic accessible?");
    assert.deepEqual(short(await fresh()), [
      ["message", "inspector", "messages"],
    ]);
    await act(client, "message", "Also, the gate code is 1234.");
    assert.deepEqual(await fresh(), []);
    await act(inspector, "message", "Yes, see you then.");
    assert.deepEqual(short(await fresh()), [["message", "client", "messages"]]);
    // Message text is never stored in the alert.
    await asOwner();
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from email_alerts where payload::text like '%gate code%'",
        )
      ).rows[0].n,
      0,
    );

    // The client's settings: off by group, and only their own.
    await as(client);
    assert.deepEqual((await db.query("select my_email_alerts() s")).rows[0].s, {
      bookings: true,
      reports: true,
      messages: true,
      reminders: true,
    });
    assert.deepEqual(
      (await db.query("select save_email_alerts(true,true,false,true) s"))
        .rows[0].s,
      { bookings: true, reports: true, messages: false, reminders: true },
    );
    await asOwner();
    await db.query(
      "update email_alerts set created_at=created_at-interval '1 hour'",
    );
    await act(inspector, "message", "Running 10 minutes late.");
    assert.deepEqual(await fresh(), [], "messages are off for the client");
    await as(client);
    await db.query("select save_email_alerts(true,true,true,true)");
    await assert.rejects(
      () => db.query("select save_email_alerts(true,null,true,true)"),
      /on or off/,
    );
    // Settings and alerts can't be read or changed directly.
    await assert.rejects(
      () => db.query("select * from notification_settings"),
      /permission denied/,
    );
    await assert.rejects(
      () => db.query("select * from email_alerts"),
      /permission denied/,
    );
    await as(null);
    await assert.rejects(
      () => db.query("select my_email_alerts()"),
      /permission denied/,
    );

    // The "turn off" link works without logging in, for one group only.
    await asOwner();
    const token = (
      await db.query(
        "select unsubscribe_token t from notification_settings where user_id=$1",
        [client],
      )
    ).rows[0].t;
    await as(null);
    assert.deepEqual(
      (await db.query("select email_alerts_by_link($1) s", [token])).rows[0].s,
      { bookings: true, reports: true, messages: true, reminders: true },
    );
    assert.deepEqual(
      (
        await db.query("select turn_off_email_alerts($1,'reminders') s", [
          token,
        ])
      ).rows[0].s,
      { bookings: true, reports: true, messages: true, reminders: false },
    );
    await assert.rejects(
      () =>
        db.query("select turn_off_email_alerts($1,'reminders')", [
          "00000000-0000-4000-8000-0000000000ff",
        ]),
      /not valid/,
    );
    await assert.rejects(
      () => db.query("select turn_off_email_alerts($1,'everything')", [token]),
      /Choose which/,
    );

    // Started: the client is told; the inspector who started it is not.
    await event(inspector, "start", "Inspection started.");
    assert.deepEqual(short(await fresh()), [["started", "client", "bookings"]]);
    // Reports go to the client, saying which report.
    await asOwner();
    await db.query(
      "update inspection_requests set status='completed',report_path=$2 where id=$1",
      [id, id + "/basic.pdf"],
    );
    await event(inspector, "report_delivered", "Report ready.");
    await event(inspector, "professional_report_delivered", "Report ready.");
    await event(inspector, "professional_report_replaced", "Replaced.");
    got = await fresh();
    assert.deepEqual(short(got), [
      ["report_ready", "client", "reports"],
      ["report_ready", "client", "reports"],
      ["report_updated", "client", "reports"],
    ]);
    assert.deepEqual(
      got.map((a) => a.payload.report),
      ["basic", "professional", "professional"],
    );
    // The client's review goes to the inspector.
    await act(client, "question", "What does granule loss mean?");
    assert.deepEqual(short(await fresh()), [
      ["question", "inspector", "messages"],
    ]);
    await act(client, "client_done");
    assert.deepEqual(short(await fresh()), [
      ["all_done", "inspector", "bookings"],
    ]);
    // Additional details: the ask goes to the client, the reply to the inspector.
    await event(inspector, "information_ask", "Please upload the floor plan.");
    await event(client, "information_reply", "Uploaded.");
    await event(inspector, "information_resolve", "Reviewed.");
    assert.deepEqual(short(await fresh()), [
      ["details_needed", "client", "messages"],
      ["details_added", "inspector", "messages"],
    ]);

    // No email address: no alert, and nothing breaks.
    await asOwner();
    await db.query("update auth.users set email=null where id=$1", [client]);
    await act(inspector, "message", "Report questions? Ask here.");
    assert.deepEqual(await fresh(), []);
    // Even if alerts can't be saved at all, the booking step still works.
    await asOwner();
    await db.exec("alter table auth.users rename to users_hidden");
    const r = await act(inspector, "message", "Still works.");
    assert.equal(r.status, "completed");
    await asOwner();
    assert.equal(
      (
        await db.query(
          "select action from inspection_events order by id desc limit 1",
        )
      ).rows[0].action,
      "message",
    );
    assert.deepEqual(await fresh(), []);
    await db.exec("alter table auth.users_hidden rename to users");
  } finally {
    await db.close();
  }
});

test("email alerts: cancellations and declines carry the reason", async () => {
  const db = await setup();
  try {
    const event = (actor, action, note) =>
      db.query(
        "insert into inspection_events(request_id,actor_id,action,note) values($1,$2,$3,$4)",
        [id, actor, action, note],
      );
    await event(inspector, "decline", "Fully booked that week");
    await event(client, "cancel", "Found another date");
    await event(inspector, "reject_proposal", "");
    await event(client, "withdraw_proposal", "");
    const rows = (
      await db.query(
        "select kind,recipient_id,payload->>'reason' reason from email_alerts order by created_at",
      )
    ).rows;
    assert.deepEqual(
      rows.map((a) => [
        a.kind,
        a.recipient_id === client ? "client" : "inspector",
        a.reason,
      ]),
      [
        ["declined", "client", "Fully booked that week"],
        ["cancelled", "inspector", "Found another date"],
        ["proposal_declined", "client", null],
        ["proposal_withdrawn", "inspector", null],
      ],
    );
  } finally {
    await db.close();
  }
});

test("email alerts: setup, sent with Resend, answers, retries, test email, reminders", async () => {
  const db = await setup();
  try {
    const alerts = async () =>
      (
        await db.query(
          "select id,kind,status,attempts,last_error,provider_id,send_request_id from email_alerts order by created_at",
        )
      ).rows;
    const sent = async () =>
      (await db.query("select * from net.sent order by id")).rows;
    const retry = async () =>
      (await db.query("select retry_email_alerts() n")).rows[0].n;
    const answer = (request, code, content) =>
      db.query(
        "insert into net._http_response(id,status_code,content) values($1,$2,$3)",
        [request, code, content],
      );
    const setupEmails = (overrides = {}) =>
      db.query("select setup_email_alerts($1,$2,$3,$4) s", [
        overrides.site ?? "https://nidel-phi.vercel.app/",
        overrides.from ?? "NiDel Inspect <onboarding@resend.dev>",
        overrides.address ?? "100 King St W, Toronto, ON M5X 1A9",
        overrides.contact ?? "hello@nidel.app",
      ]);

    // Not set up yet (no pg_net, no key, no details): the alert waits and says what is missing.
    await db.query(
      "insert into inspection_events(request_id,actor_id,action,note) values($1,$2,'requested','')",
      [id, client],
    );
    let [a] = await alerts();
    assert.equal(a.status, "waiting");
    assert.equal(a.attempts, 0);
    assert.match(a.last_error, /pg_net.*Resend key.*email details/);
    assert.equal(await retry(), 0);

    // The details are checked before they are saved.
    await assert.rejects(
      () => setupEmails({ site: "nidel-phi.vercel.app" }),
      /site_url/,
    );
    await assert.rejects(
      () => setupEmails({ address: "Your business mailing address" }),
      /mailing_address/,
    );
    await assert.rejects(
      () => setupEmails({ contact: "hello" }),
      /contact_email/,
    );
    await assert.rejects(
      () => setupEmails({ from: "NiDel Inspect" }),
      /from_address/,
    );

    // Stand-ins for pg_net (requests and Resend's answers) and Supabase Vault.
    await db.exec(`create schema net;
 create table net.sent(id bigint generated always as identity, url text, body jsonb, headers jsonb, timeout_milliseconds int);
 create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
   returns bigint language sql as $$insert into net.sent(url,body,headers,timeout_milliseconds) values(url,body,headers,timeout_milliseconds) returning id$$;
 create table net._http_response(id bigint, status_code int, content text, error_msg text, created timestamptz default now());
 create schema vault; create table vault.decrypted_secrets(name text, decrypted_secret text);`);
    assert.match(
      (await setupEmails()).rows[0].s,
      /^Saved\. Still missing: the Resend key in Vault \(name: nidel_resend_key\)$/,
    );
    assert.deepEqual(await sent(), []);
    await db.query(
      "insert into vault.decrypted_secrets values('nidel_resend_key','re_test_123')",
    );
    // With the key in Vault, setup sends what was waiting.
    assert.match((await setupEmails()).rows[0].s, /^Saved\. Emails are on\./);
    let calls = await sent();
    assert.equal(calls.length, 1);
    const [call] = calls;
    assert.equal(call.url, "https://api.resend.com/emails");
    assert.equal(call.headers.Authorization, "Bearer re_test_123");
    assert.equal(call.headers["Idempotency-Key"], "nidel-alert/" + a.id);
    assert.ok(call.headers["User-Agent"]);
    assert.equal(call.body.from, "NiDel Inspect <onboarding@resend.dev>");
    assert.deepEqual(call.body.to, ["alex@example.com"]);
    assert.equal(
      call.body.subject,
      "New inspection request: 48 Maple Crescent",
    );
    assert.match(call.body.html, /Hi Alex,/);
    assert.match(call.body.html, /Tue, Dec 15, 2026, 10:00 a\.m\./);
    assert.match(
      call.body.text,
      new RegExp(
        "Review the request: https://nidel-phi\\.vercel\\.app/inspector/inspections/" +
          id,
      ),
    );
    assert.match(
      call.body.text,
      /100 King St W, Toronto, ON M5X 1A9 · hello@nidel\.app$/,
    );
    assert.match(
      call.body.headers["List-Unsubscribe"],
      /^<https:\/\/nidel-phi\.vercel\.app\/alerts\?t=[0-9a-f-]{36}&g=bookings>$/,
    );
    [a] = await alerts();
    assert.equal(a.attempts, 1);
    assert.equal(Number(a.send_request_id), Number(call.id));

    // Waiting for Resend's answer: not sent again.
    assert.equal(await retry(), 0);
    assert.equal((await sent()).length, 1);
    // Resend accepted it.
    await answer(call.id, 200, '{"id":"email_1"}');
    await retry();
    [a] = await alerts();
    assert.equal(a.status, "sent");
    assert.equal(a.provider_id, "email_1");
    assert.equal(a.last_error, null);

    // New alerts go out straight away. A busy or broken Resend: tried again later,
    // with the same Idempotency-Key, so it is never sent twice.
    await db.query(
      "insert into inspection_events(request_id,actor_id,action,note) values($1,$2,'message','Hi <b>there</b>')",
      [id, client],
    );
    calls = await sent();
    assert.equal(calls.length, 2);
    assert.equal(calls[1].body.subject, "New message from Jamie Chen");
    assert.doesNotMatch(
      JSON.stringify(calls[1].body),
      /there<\/b>/,
      "message text is never emailed",
    );
    await answer(
      calls[1].id,
      500,
      '{"statusCode":500,"message":"Internal error","name":"internal_server_error"}',
    );
    await retry();
    let [, b] = await alerts();
    assert.equal(b.status, "waiting");
    assert.equal(b.last_error, "Resend 500: Internal error");
    assert.equal(b.send_request_id, null);
    assert.equal((await sent()).length, 2, "not before its next try");
    await db.query(
      "update email_alerts set next_try_at=now()-interval '1 second' where id=$1",
      [b.id],
    );
    assert.equal(await retry(), 1);
    calls = await sent();
    assert.equal(calls.length, 3);
    assert.equal(calls[2].headers["Idempotency-Key"], "nidel-alert/" + b.id);
    // A problem with the email itself (here: Resend's test address, someone else's inbox) is final.
    await answer(
      calls[2].id,
      403,
      '{"statusCode":403,"message":"You can only send testing emails to your own email address (you@example.com).","name":"validation_error"}',
    );
    await retry();
    [, b] = await alerts();
    assert.equal(b.status, "failed");
    assert.match(b.last_error, /^Resend 403: You can only send testing emails/);

    // No answer at all for 15 minutes: tried again.
    await db.query(
      "insert into inspection_events(request_id,actor_id,action,note) values($1,$2,'information_ask','Floor plan?')",
      [id, inspector],
    );
    await db.query(
      "update email_alerts set send_started_at=now()-interval '20 minutes' where kind='details_needed'",
    );
    await db.query("select check_email_alerts()");
    let c = (await alerts()).find((x) => x.kind === "details_needed");
    assert.equal(c.send_request_id, null);
    assert.equal(c.last_error, "No answer from Resend");
    // After 5 tries the timer gives up.
    await db.query(
      "update email_alerts set attempts=5,next_try_at=now()-interval '1 minute' where kind='details_needed'",
    );
    await retry();
    c = (await alerts()).find((x) => x.kind === "details_needed");
    assert.equal(c.status, "failed");

    // An address Resend can't use is marked failed without sending.
    await db.query("update auth.users set email='not-an-email' where id=$1", [
      inspector,
    ]);
    await db.query(
      "insert into inspection_events(request_id,actor_id,action,note) values($1,$2,'client_done','')",
      [id, client],
    );
    c = (await alerts()).find((x) => x.kind === "all_done");
    assert.equal(c.status, "failed");
    assert.equal(c.last_error, "Not a valid email address");
    await db.query(
      "update auth.users set email='alex@example.com' where id=$1",
      [inspector],
    );

    // Test email (setup step 5): any kind, marked as a test.
    const before = (await sent()).length;
    assert.match(
      (
        await db.query(
          "select send_test_email('me@example.com','report_ready') s",
        )
      ).rows[0].s,
      /^Handed to Resend\. Check the inbox of me@example\.com/,
    );
    calls = await sent();
    assert.equal(calls.length, before + 1);
    assert.equal(
      calls.at(-1).body.subject,
      "Test: Your basic inspection report is ready",
    );
    assert.deepEqual(calls.at(-1).body.to, ["me@example.com"]);
    await assert.rejects(
      () => db.query("select send_test_email('me@example.com','hello')"),
      /Unknown sample/,
    );
    await assert.rejects(
      () => db.query("select send_test_email('me')"),
      /full email address/,
    );
    // Real alerts still need an inspection and a person.
    await assert.rejects(
      () =>
        db.query(
          "insert into email_alerts(kind,alert_group,email,payload) values('message','messages','x@example.com','{}')",
        ),
      /email_alerts_real_or_test/,
    );

    // Nobody else can set up, send, read the key or call the timers.
    await db.exec("set role anon");
    for (const sql of [
      "select retry_email_alerts()",
      "select check_email_alerts()",
      "select send_email_alert('" + a.id + "')",
      "select setup_email_alerts('https://a.b','a@b.co','1 Main St','a@b.co')",
      "select send_test_email('a@b.co')",
      "select email_alert_secret('nidel_resend_key')",
      "select * from email_alert_config",
    ])
      await assert.rejects(() => db.query(sql), /permission denied/, sql);
    await db.exec("reset role");
    // The old n8n report-back is gone.
    assert.equal(
      (
        await db.query(
          "select to_regprocedure('public.email_alert_result(uuid,boolean,text,text,boolean)') f",
        )
      ).rows[0].f,
      null,
    );

    // Reminders: 10 a.m. the day before, in the inspection's time zone, once.
    await db.query(
      "update inspection_requests set status='confirmed',starts_at='2026-12-16T15:00Z',ends_at='2026-12-16T18:00Z' where id=$1",
      [id],
    );
    const remind = async (at) =>
      (await db.query("select queue_email_reminders($1) n", [at])).rows[0].n;
    assert.equal(await remind("2026-12-15T14:30Z"), 0, "9:30 a.m. Toronto");
    assert.equal(await remind("2026-12-15T15:30Z"), 1, "10:30 a.m. Toronto");
    assert.equal(await remind("2026-12-15T15:45Z"), 1);
    assert.equal(await remind("2026-12-14T15:30Z"), 0, "two days before");
    const reminders = (
      await db.query(
        "select recipient_id,alert_group from email_alerts where kind='reminder'",
      )
    ).rows;
    assert.equal(reminders.length, 2, "one each, never twice");
    assert.deepEqual(
      reminders.map((x) => x.alert_group),
      ["reminders", "reminders"],
    );
    // Cancelled inspections get no reminder.
    await db.query(
      "update inspection_requests set status='cancelled' where id=$1",
      [id],
    );
    await db.query("delete from email_alerts where kind='reminder'");
    assert.equal(await remind("2026-12-15T15:30Z"), 0);
  } finally {
    await db.close();
  }
});
