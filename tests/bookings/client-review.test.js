// Run after: npm install --prefix .local-data/booking-test --no-save @electric-sql/pglite
// The client's review after the report (supabase/05-client-review.sql): a question waits for the
// inspector's answer, "Everything is OK" makes the inspection All done, and removing every report
// starts the review again.
import { PGlite } from "../../.local-data/booking-test/node_modules/@electric-sql/pglite/dist/index.js";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";

test("client review: question, answer, Everything is OK, All done", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth; create schema storage;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.user',true),'')::uuid$$;
 grant usage on schema public,auth,storage to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;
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
      // Safe to run again.
      "05-client-review.sql",
    ])
      await db.exec(
        await readFile(
          new URL("../../supabase/" + file, import.meta.url),
          "utf8",
        ),
      );
    const client = "00000000-0000-4000-8000-000000000001",
      inspector = "00000000-0000-4000-8000-000000000002",
      stranger = "00000000-0000-4000-8000-000000000003",
      id = "00000000-0000-4000-8000-000000000010";
    await db.query(
      "insert into profiles values($1,'Client','client'),($2,'Inspector','inspector'),($3,'Other','client')",
      [client, inspector, stranger],
    );
    // An inspection with a delivered report (the earlier steps are tested in database.test.js).
    await db.query(
      `insert into inspection_requests(id,client_id,inspector_id,client_name,inspector_name,details,starts_at,ends_at,timezone,status,price)
       values($1,$2,$3,'Client','Inspector','{}','2026-12-01T15:00Z','2026-12-01T18:00Z','America/Toronto','in_progress',425)`,
      [id, client, inspector],
    );
    await db.query(
      "insert into storage.objects(bucket_id,name) values('inspection-reports',$1),('inspection-reports',$2)",
      [id + "/basic.pdf", id + "/pro.pdf"],
    );
    async function as(who) {
      await db.exec("reset role");
      await db.query("select set_config('app.user',$1,false)", [who || ""]);
      await db.exec("set role authenticated");
    }
    const row = async () => {
      await db.exec("reset role");
      return (
        await db.query("select * from inspection_requests where id=$1", [id])
      ).rows[0];
    };
    const act = async (r, action, note = "") =>
      (
        await db.query(
          "select * from act_on_inspection($1,$2,$3,$4,null,null,null)",
          [id, r.version, action, note],
        )
      ).rows[0];
    const lastEvent = async () => {
      await db.exec("reset role");
      return (
        await db.query(
          "select action,note,actor_id from inspection_events where request_id=$1 order by id desc limit 1",
          [id],
        )
      ).rows[0];
    };
    let r = await row();
    assert.equal(r.client_done_at, null);
    assert.equal(r.question_open_at, null);

    // Before the report: no review yet, and messages work as before.
    await as(client);
    await assert.rejects(() => act(r, "client_done"), /not been delivered/);
    await assert.rejects(
      () => act(r, "question", "Hi?"),
      /once it is delivered/,
    );
    r = await act(r, "message", "When is the report coming?");
    assert.equal(r.question_open_at, null);

    // The inspector delivers the professional report: their part is done.
    await as(inspector);
    r = (
      await db.query("select * from deliver_professional_report($1,$2,$3)", [
        id,
        r.version,
        id + "/pro.pdf",
      ])
    ).rows[0];
    assert.equal(r.status, "completed");
    assert.equal(r.client_done_at, null);
    // Only the client reviews.
    await assert.rejects(() => act(r, "client_done"), /Only the client/);
    await assert.rejects(() => act(r, "question", "?"), /Only the client/);
    await as(stranger);
    await assert.rejects(() => act(r, "client_done"), /unavailable/);

    // The client asks a question: it waits for the inspector's answer.
    await as(client);
    await assert.rejects(
      () => act(r, "question", "   "),
      /Write your question/,
    );
    r = await act(r, "question", "What does granule loss mean?");
    assert.ok(r.question_open_at);
    const asked = r.question_open_at;
    assert.equal((await lastEvent()).action, "question");
    // A second message keeps the first time the question was asked.
    r = await act(r, "message", "Also, is the furnace OK?");
    assert.equal(String(r.question_open_at), String(asked));
    // The inspector answers with a message.
    await as(inspector);
    r = await act(r, "message", "Granule loss means the shingles are wearing.");
    assert.equal(r.question_open_at, null);
    // Any client message after the report waits for an answer too.
    await as(client);
    r = await act(r, "message", "Thanks, one more thing…");
    assert.ok(r.question_open_at);

    // Everything is OK: All done, the open question is closed.
    await assert.rejects(
      () => act({ ...r, version: r.version - 1 }, "client_done"),
      /changed/,
    );
    r = await act(r, "client_done", "Thank you!");
    assert.ok(r.client_done_at);
    assert.equal(r.question_open_at, null);
    assert.equal(r.status, "completed");
    const done = await lastEvent();
    assert.equal(done.action, "client_done");
    assert.equal(done.actor_id, client);
    assert.equal(
      done.note,
      "Everything is OK. The inspection is all done. Thank you!",
    );
    await as(client);
    await assert.rejects(() => act(r, "client_done"), /already all done/);
    await assert.rejects(() => act(r, "question", "?"), /all done/);
    // Messages still work after All done, without opening a question.
    r = await act(r, "message", "Sent the report to my bank.");
    assert.equal(r.question_open_at, null);
    assert.ok(r.client_done_at);
    await as(inspector);
    r = await act(r, "message", "Great.");
    assert.ok(r.client_done_at);
    // The client can read the new columns; a stranger cannot read the row.
    await as(client);
    assert.equal(
      (
        await db.query(
          "select client_done_at is not null as done from inspection_requests",
        )
      ).rows[0].done,
      true,
    );
    await as(stranger);
    assert.equal(
      (await db.query("select * from inspection_requests")).rows.length,
      0,
    );
    // Columns are only changed through the functions.
    await as(client);
    await assert.rejects(
      () =>
        db.query(
          "update inspection_requests set client_done_at=null where id=$1",
          [id],
        ),
      /permission denied/,
    );

    // A second report (basic) keeps All done; removing every report starts the review again.
    await as(inspector);
    r = (
      await db.query("select * from deliver_inspection_report($1,$2,$3)", [
        id,
        r.version,
        id + "/basic.pdf",
      ])
    ).rows[0];
    assert.ok(r.client_done_at);
    r = (
      await db.query("select * from remove_inspection_report($1,$2,$3)", [
        id,
        r.version,
        "",
      ])
    ).rows[0];
    assert.equal(r.status, "completed");
    assert.ok(r.client_done_at);
    r = (
      await db.query("select * from remove_professional_report($1,$2,$3)", [
        id,
        r.version,
        "Wrong house",
      ])
    ).rows[0];
    assert.equal(r.status, "in_progress");
    assert.equal(r.client_done_at, null);
    assert.equal(r.question_open_at, null);
    await as(client);
    await assert.rejects(() => act(r, "client_done"), /not been delivered/);
  } finally {
    await db.close();
  }
});
