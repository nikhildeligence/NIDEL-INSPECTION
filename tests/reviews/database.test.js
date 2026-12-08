// Run after: npm install --prefix .local-data/booking-test --no-save @electric-sql/pglite
// Inspector reviews (supabase/07-inspector-reviews.sql): only the client, only after "Everything is
// OK", one review per inspection, edit and delete for 30 days, public replies and reports by the
// inspector, and a public list and average that leave hidden reviews out.
import { PGlite } from "../../.local-data/booking-test/node_modules/@electric-sql/pglite/dist/index.js";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";

test("inspector reviews: rules, replies, reports and the public profile", async () => {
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
      // Review lines in Messages & activity must not upset the email alerts.
      "06-email-alerts.sql",
      "07-inspector-reviews.sql",
      // Safe to run again.
      "07-inspector-reviews.sql",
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
      done = "00000000-0000-4000-8000-000000000010",
      waiting = "00000000-0000-4000-8000-000000000011",
      old = "00000000-0000-4000-8000-000000000012";
    await db.query(
      "insert into profiles values($1,'Jamie Chen','client'),($2,'Alex Morgan','inspector'),($3,'Other','client')",
      [client, inspector, stranger],
    );
    const details = JSON.stringify({
      address: "48 Maple Avenue",
      city: "Toronto",
      services: ["Pre-purchase home inspection"],
    });
    // All done today, report delivered but not confirmed yet, all done 61 days ago.
    await db.query(
      `insert into inspection_requests(id,client_id,inspector_id,client_name,inspector_name,details,starts_at,ends_at,timezone,status,price,client_done_at)
       values($1,$4,$5,'Jamie Chen','Alex Morgan',$6,'2026-12-01T15:00Z','2026-12-01T18:00Z','America/Toronto','completed',425,now()),
             ($2,$4,$5,'Jamie Chen','Alex Morgan',$6,'2026-12-02T15:00Z','2026-12-02T18:00Z','America/Toronto','completed',425,null),
             ($3,$4,$5,'Jamie Chen','Alex Morgan',$6,'2026-09-01T15:00Z','2026-09-01T18:00Z','America/Toronto','completed',425,now()-interval '61 days')`,
      [done, waiting, old, client, inspector, details],
    );
    async function as(who, role = "authenticated") {
      await db.exec("reset role");
      await db.query("select set_config('app.user',$1,false)", [who || ""]);
      await db.exec("set role " + role);
    }
    const one = async (sql, params = []) =>
      Object.values((await db.query(sql, params)).rows[0])[0];
    const save = (id, stars, comment = "") =>
      one("select save_inspector_review($1,$2,$3)", [id, stars, comment]);
    const events = async (action) => {
      await db.exec("reset role");
      return (
        await db.query(
          "select actor_id,note from inspection_events where action=$1 order by id",
          [action],
        )
      ).rows;
    };

    // Only the client, only after "Everything is OK", only within 60 days.
    await as(client);
    await assert.rejects(() => save(waiting, 5), /everything is OK/);
    await assert.rejects(() => save(old, 5), /60 days/);
    await as(inspector);
    await assert.rejects(() => save(done, 5), /Only the client/);
    await as(stranger);
    await assert.rejects(() => save(done, 5), /Only the client/);
    await as(client);
    await assert.rejects(() => save(done, 0), /1 to 5 stars/);
    await assert.rejects(() => save(done, 6), /1 to 5 stars/);
    await assert.rejects(() => save(done, 5, "x".repeat(1001)), /1000/);

    // Posting: the public name, city and service are filled in, and the activity gets a line.
    let review = await save(done, 5, "  Thorough and clear.  ");
    assert.equal(review.rating, 5);
    assert.equal(review.body, "Thorough and clear.");
    assert.equal(review.reviewer_name, "Jamie C.");
    assert.equal(review.reviewer_city, "Toronto");
    assert.equal(review.service, "Pre-purchase home inspection");
    assert.equal(review.request_id, done);
    assert.deepEqual(await events("review_posted"), [
      { actor_id: client, note: "5 stars" },
    ]);
    // One review per inspection: saving again changes it.
    await as(client);
    review = await save(done, 4, "Thorough, a little late.");
    assert.equal(review.rating, 4);
    assert.equal((await events("review_updated")).length, 1);
    await as(client);
    await save(done, 4, "Thorough, a little late.");
    assert.equal(
      (await events("review_updated")).length,
      1,
      "no change, no line",
    );

    // Who can read it.
    await as(client);
    assert.equal(
      (await one("select my_inspector_review($1)", [done])).rating,
      4,
    );
    assert.deepEqual(await one("select my_inspector_reviews()"), [
      { request_id: done, rating: 4 },
    ]);
    await as(inspector);
    assert.equal(
      (await one("select my_inspector_review($1)", [done])).rating,
      4,
    );
    await as(stranger);
    assert.equal(await one("select my_inspector_review($1)", [done]), null);
    assert.deepEqual(await one("select my_inspector_reviews()"), []);
    // Nobody reads or changes the table directly.
    await as(client);
    await assert.rejects(
      () => db.query("select * from inspector_reviews"),
      /permission denied/,
    );
    await as(inspector);
    await assert.rejects(
      () => db.query("update inspector_reviews set rating=5"),
      /permission denied/,
    );
    await assert.rejects(
      () => db.query("delete from inspector_reviews"),
      /permission denied/,
    );

    // The inspector replies in public; only the first reply is a new activity line.
    const id = review.id;
    await as(client);
    await assert.rejects(
      () => one("select reply_to_inspector_review($1,$2)", [id, "Hi"]),
      /not found/,
    );
    await as(inspector);
    await assert.rejects(
      () =>
        one("select reply_to_inspector_review($1,$2)", [id, "x".repeat(601)]),
      /600/,
    );
    let replied = await one("select reply_to_inspector_review($1,$2)", [
      id,
      "Thank you, Jamie!",
    ]);
    assert.equal(replied.reply, "Thank you, Jamie!");
    assert.ok(replied.replied_at);
    await as(inspector);
    replied = await one("select reply_to_inspector_review($1,$2)", [
      id,
      "Thank you, Jamie! Sorry about the traffic.",
    ]);
    assert.deepEqual(await events("review_replied"), [
      { actor_id: inspector, note: "Thank you, Jamie!" },
    ]);

    // Reporting: the reason stays private to NiDel.
    await as(inspector);
    await assert.rejects(
      () => one("select report_inspector_review($1,$2)", [id, "no"]),
      /5 to 500/,
    );
    const reported = await one("select report_inspector_review($1,$2)", [
      id,
      "Wrong property",
    ]);
    assert.ok(reported.reported_at);
    assert.equal(reported.report_reason, undefined);
    const mine = await one("select inspector_reviews_for_me()");
    assert.equal(mine.length, 1);
    assert.equal(mine[0].address, "48 Maple Avenue");
    assert.ok(mine[0].reported_at);
    await as(client);
    const seen = await one("select my_inspector_review($1)", [done]);
    assert.equal(seen.reported_at, undefined);
    assert.equal(seen.report_reason, undefined);
    assert.equal(seen.reply, "Thank you, Jamie! Sorry about the traffic.");
    await as(stranger);
    assert.deepEqual(await one("select inspector_reviews_for_me()"), []);

    // The public profile shows reviews only for a published listing, without private fields.
    await as("", "anon");
    let page = await one("select public_inspector_reviews($1)", [inspector]);
    assert.deepEqual(page, { reviews: [], has_more: false });
    await db.exec("reset role");
    await db.query(
      "insert into inspector_listings(user_id,published) values($1,true)",
      [inspector],
    );
    await as("", "anon");
    page = await one("select public_inspector_reviews($1)", [inspector]);
    assert.equal(page.reviews.length, 1);
    assert.equal(page.has_more, false);
    const shown = page.reviews[0];
    assert.equal(shown.reviewer_name, "Jamie C.");
    for (const key of [
      "client_id",
      "request_id",
      "report_reason",
      "reported_at",
      "hidden",
    ])
      assert.equal(shown[key], undefined, key);
    let summary = (
      await db.query("select * from inspector_review_summary($1)", [
        [inspector],
      ])
    ).rows[0];
    assert.equal(Number(summary.average), 4);
    assert.equal(summary.total, 1);
    assert.deepEqual(summary.stars, [0, 1, 0, 0, 0]);

    // NiDel hides it: gone from the profile and the average, still visible to both people.
    await db.exec("reset role");
    await db.query("update inspector_reviews set hidden=true where id=$1", [
      id,
    ]);
    await as("", "anon");
    page = await one("select public_inspector_reviews($1)", [inspector]);
    assert.equal(page.reviews.length, 0);
    assert.equal(
      (
        await db.query("select * from inspector_review_summary($1)", [
          [inspector],
        ])
      ).rows.length,
      0,
    );
    await as(client);
    assert.equal(
      (await one("select my_inspector_review($1)", [done])).hidden,
      true,
    );
    await db.exec("reset role");
    await db.query("update inspector_reviews set hidden=false where id=$1", [
      id,
    ]);

    // After 30 days the review can no longer be changed or deleted.
    await db.query(
      "update inspector_reviews set created_at=now()-interval '31 days' where id=$1",
      [id],
    );
    await as(client);
    await assert.rejects(() => save(done, 5), /30 days/);
    await assert.rejects(
      () => one("select delete_inspector_review($1)", [done]),
      /30 days/,
    );
    await db.exec("reset role");
    await db.query(
      "update inspector_reviews set created_at=now() where id=$1",
      [id],
    );
    await as(stranger);
    await assert.rejects(
      () => one("select delete_inspector_review($1)", [done]),
      /not found/,
    );
    await as(client);
    assert.equal(await one("select delete_inspector_review($1)", [done]), true);
    assert.equal(await one("select my_inspector_review($1)", [done]), null);

    // Pages of reviews on the public profile.
    await db.exec("reset role");
    for (let i = 0; i < 12; i++) {
      const rid = `00000000-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`;
      await db.query(
        `insert into inspection_requests(id,client_id,inspector_id,client_name,inspector_name,details,starts_at,ends_at,timezone,status,price,client_done_at)
         values($1,$2,$3,'Jamie Chen','Alex Morgan','{}','2026-11-01T15:00Z','2026-11-01T18:00Z','America/Toronto','completed',425,now())`,
        [rid, client, inspector],
      );
      await db.query(
        `insert into inspector_reviews(request_id,inspector_id,client_id,rating,reviewer_name,created_at)
         values($1,$2,$3,$4,'Jamie C.',now()-make_interval(mins=>$5))`,
        [rid, inspector, client, (i % 5) + 1, i],
      );
    }
    await as("", "anon");
    page = await one("select public_inspector_reviews($1,null,10)", [
      inspector,
    ]);
    assert.equal(page.reviews.length, 10);
    assert.equal(page.has_more, true);
    const next = await one("select public_inspector_reviews($1,$2,10)", [
      inspector,
      page.reviews[9].created_at,
    ]);
    assert.equal(next.reviews.length, 2);
    assert.equal(next.has_more, false);
    summary = (
      await db.query("select * from inspector_review_summary($1)", [
        [inspector],
      ])
    ).rows[0];
    assert.equal(summary.total, 12);
    assert.deepEqual(summary.stars, [2, 2, 2, 3, 3]);
  } finally {
    await db.close();
  }
});
