// Run after: npm install --prefix .local-data/booking-test --no-save @electric-sql/pglite
import { PGlite } from "../../.local-data/booking-test/node_modules/@electric-sql/pglite/dist/index.js";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";

test("report drafts, saved options and inspection media are private to the assigned inspector", async () => {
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
      "02-inspection-reports.sql",
      "03-report-numbers.sql",
      "04-professional-reports.sql",
    ])
      await db.exec(
        await readFile(
          new URL("../../supabase/" + file, import.meta.url),
          "utf8",
        ),
      );
    const client = "00000000-0000-4000-8000-000000000001",
      inspector = "00000000-0000-4000-8000-000000000002",
      other = "00000000-0000-4000-8000-000000000003",
      active = "10000000-0000-4000-8000-000000000001",
      upcoming = "10000000-0000-4000-8000-000000000002";
    await db.query(
      "insert into profiles values($1,'Client','client'),($2,'Inspector','inspector'),($3,'Other','inspector')",
      [client, inspector, other],
    );
    await db.query(
      `insert into inspection_requests(id,client_id,inspector_id,client_name,inspector_name,details,starts_at,ends_at,timezone,status)
       values($1,$3,$4,'Client','Inspector','{}','2026-05-01T12:00Z','2026-05-01T15:00Z','America/Toronto','in_progress'),
             ($2,$3,$4,'Client','Inspector','{}','2026-06-01T12:00Z','2026-06-01T15:00Z','America/Toronto','confirmed')`,
      [active, upcoming, client, inspector],
    );
    async function as(id, role = "authenticated") {
      await db.exec("reset role");
      await db.query("select set_config('app.user',$1,false)", [id || ""]);
      await db.exec("set role " + role);
    }
    const save = (request, version, data) =>
      db.query("select * from save_report_draft($1,$2,$3)", [
        request,
        version,
        JSON.stringify(data),
      ]);
    const drafts = async () =>
      (await db.query("select * from inspection_report_drafts")).rows;
    const media = async () =>
      (
        await db.query(
          "select name from storage.objects where bucket_id='inspection-media'",
        )
      ).rows;

    // Plan: version-checked, only after the inspection starts, owner only.
    await as(inspector);
    let d = (await save(active, 0, { schema: 2 })).rows[0];
    assert.equal(d.version, 1);
    await assert.rejects(
      () => save(active, 0, { schema: 2 }),
      /another window/,
    );
    d = (await save(active, 1, { schema: 2, categories: [] })).rows[0];
    assert.equal(d.version, 2);
    await assert.rejects(() => save(upcoming, 0, {}), /Start the inspection/);
    await assert.rejects(
      () => save(active, 2, { big: "x".repeat(1000001) }),
      /too large/,
    );
    await assert.rejects(
      () => db.query("update inspection_report_drafts set data='{}'"),
      /permission denied/,
    );

    // Sections: saves merge only the keys sent (phone comments + computer description).
    const section = (patch, request = active, id = "plumbing.supply") =>
      db.query("select * from save_report_section($1,$2,$3)", [
        request,
        id,
        JSON.stringify(patch),
      ]);
    await section({
      comments: ["Corrosion"],
      captured: "2026-05-01T12:30:00Z",
    });
    await section({ description: "Valve drips", rating: "defective" });
    await section({ comments: ["Corrosion", "Active leak"] });
    const merged = (
      await db.query("select value from inspection_report_sections")
    ).rows[0].value;
    assert.deepEqual(merged, {
      comments: ["Corrosion", "Active leak"],
      captured: "2026-05-01T12:30:00Z",
      description: "Valve drips",
      rating: "defective",
    });
    await assert.rejects(() => section({}, upcoming), /Start the inspection/);
    await assert.rejects(() => section({}, active, ""), /not valid/);
    await assert.rejects(
      () => section({ description: "x".repeat(200001) }),
      /too large/,
    );
    await assert.rejects(
      () => db.query("delete from inspection_report_sections"),
      /permission denied/,
    );

    await as(client);
    await assert.rejects(() => save(active, 2, {}), /unavailable/);
    await assert.rejects(() => section({ rating: "pass" }), /unavailable/);
    assert.equal((await drafts()).length, 0);
    assert.equal(
      (await db.query("select * from inspection_report_sections")).rows.length,
      0,
    );
    await as(other);
    assert.equal((await drafts()).length, 0);
    await assert.rejects(() => section({ rating: "pass" }), /unavailable/);
    await as(null, "anon");
    await assert.rejects(() => drafts(), /permission denied/);

    // Saved options: inspectors only, each sees their own.
    await as(inspector);
    await db.query("select save_report_library($1)", [
      JSON.stringify({ options: { "roof.covering.material": ["Slate"] } }),
    ]);
    await db.query("select save_report_library($1)", [
      JSON.stringify({
        options: { "roof.covering.material": ["Slate", "Cedar"] },
      }),
    ]);
    assert.deepEqual(
      (await db.query("select data from inspector_report_library")).rows[0].data
        .options["roof.covering.material"],
      ["Slate", "Cedar"],
    );
    await as(other);
    assert.equal(
      (await db.query("select * from inspector_report_library")).rows.length,
      0,
    );
    await as(client);
    await assert.rejects(
      () => db.query("select save_report_library('{}')"),
      /Only inspectors/,
    );

    // Media: file first, then the record; retries are harmless; others see nothing.
    const photo = "20000000-0000-4000-8000-000000000001";
    const record = (id = photo, path = active + "/photo.jpg") =>
      db.query(
        "select * from add_report_media($1,$2,'plumbing.supply',$3,'IMG_1.jpg','image/jpeg',2048)",
        [active, id, path],
      );
    await as(inspector);
    await assert.rejects(() => record(), /Upload the photo/);
    await db.query(
      "insert into storage.objects(bucket_id,name) values('inspection-media',$1)",
      [active + "/photo.jpg"],
    );
    await assert.rejects(
      () =>
        db.query(
          "insert into storage.objects(bucket_id,name) values('inspection-media',$1)",
          [upcoming + "/early.jpg"],
        ),
      /row-level security/,
    );
    assert.equal((await record()).rows[0].section_id, "plumbing.supply");
    assert.equal((await record()).rows[0].id, photo);
    await assert.rejects(
      () => record("20000000-0000-4000-8000-000000000002", upcoming + "/x.jpg"),
      /Upload the photo/,
    );
    await db.query("select caption_report_media($1,$2)", [
      photo,
      "  Leak at valve  ",
    ]);
    assert.equal(
      (await db.query("select caption from inspection_report_media")).rows[0]
        .caption,
      "Leak at valve",
    );
    assert.equal((await media()).length, 1);
    for (const who of [client, other]) {
      await as(who);
      assert.equal((await media()).length, 0);
      assert.equal(
        (await db.query("select * from inspection_report_media")).rows.length,
        0,
      );
      await assert.rejects(
        () => db.query("select remove_report_media($1)", [photo]),
        /unavailable/,
      );
      await assert.rejects(
        () =>
          db.query(
            "insert into storage.objects(bucket_id,name) values('inspection-media',$1)",
            [active + "/intruder.jpg"],
          ),
        /row-level security/,
      );
      assert.equal(
        (
          await db.query(
            "delete from storage.objects where bucket_id='inspection-media' returning name",
          )
        ).rows.length,
        0,
      );
    }
    await as(inspector);
    assert.equal(
      (await db.query("select remove_report_media($1) as path", [photo]))
        .rows[0].path,
      active + "/photo.jpg",
    );
    assert.equal(
      (await db.query("select * from inspection_report_media")).rows.length,
      0,
    );
    assert.equal(
      (
        await db.query(
          "delete from storage.objects where bucket_id='inspection-media' and name=$1 returning name",
          [active + "/photo.jpg"],
        )
      ).rows.length,
      1,
    );

    // Running the file again keeps existing drafts.
    await as(null);
    await db.exec("reset role");
    await db.exec(
      await readFile(
        new URL("../../supabase/02-inspection-reports.sql", import.meta.url),
        "utf8",
      ),
    );
    assert.equal((await drafts()).length, 1);
    assert.equal(
      (await db.query("select * from inspection_report_sections")).rows.length,
      1,
    );
  } finally {
    await db.close();
  }
});
