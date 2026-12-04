// Run after: npm install --prefix .local-data/booking-test --no-save @electric-sql/pglite
import { PGlite } from "../../.local-data/booking-test/node_modules/@electric-sql/pglite/dist/index.js";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";
import {
  blankProfile,
  DAYS,
} from "../../src/features/inspector-profile/inspector-model.js";

test("Postgres permissions, publication, request lifecycle, conflicts and private reports", async () => {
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
    ])
      await db.exec(
        await readFile(
          new URL("../../supabase/" + file, import.meta.url),
          "utf8",
        ),
      );
    const client = "00000000-0000-4000-8000-000000000001",
      inspector = "00000000-0000-4000-8000-000000000002",
      stranger = "00000000-0000-4000-8000-000000000003";
    await db.query(
      "insert into profiles values($1,$2,$3),($4,$5,$6),($7,$8,$3)",
      [
        client,
        "Client",
        "client",
        inspector,
        "Inspector",
        "inspector",
        stranger,
        "Other client",
      ],
    );
    const p = {
      ...blankProfile(),
      name: "Inspector",
      city: "Toronto",
      province: "Ontario",
      services: ["Pre-purchase home inspection"],
      propertyTypes: ["Detached home"],
      phone: "PRIVATE",
      address: "PRIVATE",
      schedule: Object.fromEntries(
        DAYS.map((day) => [
          day,
          { enabled: true, start: "08:00", end: "19:00" },
        ]),
      ),
    };
    await db.query("insert into inspector_profiles values($1,$2,'complete')", [
      inspector,
      p,
    ]);
    async function as(id, role = "authenticated") {
      await db.exec("reset role");
      await db.query("select set_config('app.user',$1,false)", [id || ""]);
      await db.exec("set role " + role);
    }
    async function directory() {
      return (
        await db.query("select * from inspector_directory($1)", [inspector])
      ).rows;
    }
    await as(client);
    assert.equal((await directory()).length, 0);
    await assert.rejects(
      () => db.query("select set_inspector_listing(true)"),
      /Inspector account/,
    );
    await as(inspector);
    await db.query("select set_inspector_listing(true)");
    await as(null, "anon");
    const publicRows = await directory();
    assert.equal(publicRows.length, 1);
    assert.equal(publicRows[0].profile.phone, undefined);
    assert.equal(publicRows[0].profile.address, undefined);
    assert.equal(
      (await db.query("select * from inspector_directory()")).rows.length,
      0,
    );
    await as(inspector);
    const photo = inspector + "/portrait.jpg";
    await db.query(
      "insert into storage.objects(bucket_id,name) values('inspector-photos',$1)",
      [photo],
    );
    await db.query("select set_inspector_photo($1)", [photo]);
    await as(client);
    await assert.rejects(
      () => db.query("select set_inspector_photo($1)", [photo]),
      /Inspector account/,
    );
    await as(null, "anon");
    assert.equal(
      (
        await db.query(
          "select name from storage.objects where bucket_id='inspector-photos'",
        )
      ).rows.length,
      1,
    );
    assert.equal((await directory())[0].profile.photoPath, photo);
    const month = new Date().toISOString().slice(0, 7) + "-01";
    const calendar = (
      await db.query(
        "select day::text,status from public_inspector_calendar($1,$2)",
        [inspector, month],
      )
    ).rows;
    assert.ok(calendar.length >= 28 && calendar.length <= 31);
    assert.deepEqual(Object.keys(calendar[0]).sort(), ["day", "status"]);
    await assert.rejects(
      () =>
        db.query(
          "select day::text,status from public_inspector_calendar($1,'2000-01-01')",
          [inspector],
        ),
      /within the next year/,
    );
    const start = new Date(Date.now() + 3 * 86400000);
    start.setUTCHours(15, 0, 0, 0);
    const end = new Date(+start + 3 * 3600000);
    const details = {
      address: "123 Example Avenue",
      city: "Toronto",
      province: "Ontario",
      postal: "M5V 2T6",
      contactName: "Client",
      phone: "4165550100",
      service: p.services[0],
      propertyType: p.propertyTypes[0],
    };
    const id = "00000000-0000-4000-8000-000000000010",
      id2 = "00000000-0000-4000-8000-000000000011";
    async function create(rid) {
      return (
        await db.query(
          "select * from create_inspection_request($1,$2,$3,$4,$5,$6)",
          [
            rid,
            inspector,
            details,
            start.toISOString(),
            end.toISOString(),
            "America/Toronto",
          ],
        )
      ).rows[0];
    }
    async function act(r, a, extra = {}) {
      return (
        await db.query(
          "select * from act_on_inspection($1,$2,$3,$4,$5,$6,$7)",
          [
            r.id,
            r.version,
            a,
            extra.note || "",
            extra.start || null,
            extra.end || null,
            extra.price ?? null,
          ],
        )
      ).rows[0];
    }
    await as(client);
    details.services = [details.service, "Roof inspection"];
    await assert.rejects(() => create(id), /does not match/);
    details.services = [];
    await assert.rejects(() => create(id), /does not match/);
    details.services = [details.service];
    let r = await create(id);
    assert.equal(r.status, "requested");
    assert.equal(r.report_number, null);
    const attachment = "00000000-0000-4000-8000-000000000090",
      path = id + "/" + attachment + ".pdf";
    const question = "00000000-0000-4000-8000-000000000091";
    const addFile = () =>
      db.query(
        "select * from add_inspection_attachment($1,$2,$3,$4,$5,$6,$7)",
        [
          id,
          attachment,
          path,
          "Floor plan",
          "plan.pdf",
          "application/pdf",
          1024,
        ],
      );
    await assert.rejects(addFile, /Upload this file/);
    await db.query(
      "insert into storage.objects(bucket_id,name) values('inspection-attachments',$1)",
      [path],
    );
    assert.equal((await addFile()).rows[0].label, "Floor plan");
    await addFile();
    assert.equal(
      (await db.query("select * from inspection_attachments")).rows.length,
      1,
    );
    await assert.rejects(
      () =>
        db.query("select inspection_information($1,$2,$3,$4)", [
          id,
          question,
          "ask",
          "Please upload the house map.",
        ]),
      /Only the inspector/,
    );
    await as(inspector);
    assert.equal(
      (
        await db.query(
          "select * from storage.objects where bucket_id='inspection-attachments'",
        )
      ).rows.length,
      1,
    );
    await assert.rejects(addFile, /Client request unavailable/);
    await db.query("select inspection_information($1,$2,$3,$4)", [
      id,
      question,
      "ask",
      "Please confirm attic access.",
    ]);
    await as(stranger);
    assert.equal(
      (await db.query("select * from inspection_attachments")).rows.length,
      0,
    );
    assert.equal(
      (await db.query("select * from inspection_questions")).rows.length,
      0,
    );
    assert.equal(
      (
        await db.query(
          "select * from storage.objects where bucket_id='inspection-attachments'",
        )
      ).rows.length,
      0,
    );
    await assert.rejects(
      () =>
        db.query("select inspection_information($1,$2,$3,$4)", [
          id,
          question,
          "reply",
          "Not allowed",
        ]),
      /Request unavailable/,
    );
    await assert.rejects(
      () =>
        db.query(
          "insert into storage.objects(bucket_id,name) values('inspection-attachments',$1)",
          [id + "/other.pdf"],
        ),
      /row-level security/,
    );
    await as(client);
    await db.query("select inspection_information($1,$2,$3,$4)", [
      id,
      question,
      "reply",
      "Access is through the upstairs hallway.",
    ]);
    await assert.rejects(
      () =>
        db.query("select inspection_information($1,$2,$3,$4)", [
          id,
          question,
          "resolve",
          "",
        ]),
      /Only this inspector/,
    );
    await as(inspector);
    await db.query("select inspection_information($1,$2,$3,$4)", [
      id,
      question,
      "resolve",
      "",
    ]);
    assert.equal(
      (await db.query("select * from inspection_questions")).rows[0].resolved,
      true,
    );
    await as(client);
    assert.equal((await create(id)).version, 1);
    await assert.rejects(
      () => db.query("update inspection_requests set status='confirmed'"),
      /permission denied/,
    );
    await assert.rejects(
      () =>
        act(r, "propose", {
          start: start.toISOString(),
          end: end.toISOString(),
          price: 425,
        }),
      /not allowed/,
    );
    await as(stranger);
    assert.equal(
      (await db.query("select * from inspection_requests")).rows.length,
      0,
    );
    await assert.rejects(
      () => act(r, "cancel", { note: "No thanks" }),
      /unavailable/,
    );
    const competing = await create(id2);
    await as(inspector);
    r = await act(r, "propose", {
      start: start.toISOString(),
      end: end.toISOString(),
      price: 425,
    });
    assert.equal(r.status, "proposed");
    await assert.rejects(() => act(r, "approve"), /other participant/);
    const stale = r;
    await as(client);
    r = await act(r, "approve");
    assert.equal(r.status, "confirmed");
    // Report number: given once, when the inspection is first confirmed.
    const year = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Toronto",
      year: "numeric",
    }).format(new Date());
    const reportNo = r.report_number;
    assert.equal(reportNo, "NDI-" + year + "-00001");
    const bookedDay = start.toISOString().slice(0, 10);
    const publicStatus = (
      await db.query(
        "select day::text,status from public_inspector_calendar($1,$2)",
        [inspector, bookedDay.slice(0, 7) + "-01"],
      )
    ).rows.find((x) => x.day === bookedDay);
    assert.equal(publicStatus.status, "limited");
    await db.exec("reset role");
    await db.query(
      "update inspector_profiles set data=jsonb_set(data,'{capacity}',$2::jsonb) where user_id=$1",
      [inspector, "1"],
    );
    await as(null, "anon");
    assert.equal(
      (
        await db.query(
          "select day::text,status from public_inspector_calendar($1,$2)",
          [inspector, bookedDay],
        )
      ).rows[0].status,
      "booked",
    );
    await db.exec("reset role");
    await db.query(
      "update inspector_profiles set data=jsonb_set(data,'{capacity}',$2::jsonb) where user_id=$1",
      [inspector, "2"],
    );
    await as(client);
    assert.equal(Number(r.price), 425);
    await assert.rejects(
      () => act(stale, "message", { note: "Stale update" }),
      /changed/,
    );
    await as(inspector);
    await assert.rejects(
      () =>
        act(competing, "propose", {
          start: start.toISOString(),
          end: end.toISOString(),
          price: 400,
        }),
      /overlaps/,
    );
    const newStart = new Date(+start + 86400000).toISOString(),
      newEnd = new Date(+end + 86400000).toISOString();
    await as(client);
    await assert.rejects(
      () => act(r, "propose", { start: newStart, end: newEnd, price: 1 }),
      /Only the inspector/,
    );
    r = await act(r, "propose", { start: newStart, end: newEnd, price: 425 });
    assert.equal(new Date(r.starts_at).toISOString(), start.toISOString());
    await as(inspector);
    assert.equal(r.report_number, reportNo);
    r = await act(r, "reject_proposal");
    assert.equal(r.status, "confirmed");
    assert.equal(r.report_number, reportNo);
    await assert.rejects(() => act(r, "start"), /checklist/);
    const readiness = { access: true, ready: true, equipment: true };
    const beginInspection = (checks, version = r.version) =>
      db.query("select * from start_inspection($1,$2,$3)", [
        id,
        version,
        checks,
      ]);
    await assert.rejects(
      () => beginInspection({ access: true }),
      /three readiness/,
    );
    await assert.rejects(
      () => beginInspection(readiness),
      /outside the scheduled/,
    );
    await as(client);
    await assert.rejects(
      () => beginInspection({ ...readiness, outsideAcknowledged: true }),
      /assigned inspector/,
    );
    await as(inspector);
    // Move only the fixture clock-relative appointment into the start window as the DB owner.
    await db.exec("reset role");
    await db.query(
      "update inspection_requests set starts_at=now()-interval '1 minute',ends_at=now()+interval '2 hours' where id=$1",
      [id],
    );
    await as(inspector);
    const beforeStart = r.version;
    r = (await beginInspection(readiness)).rows[0];
    assert.equal(r.status, "in_progress");
    assert.equal(r.report_number, reportNo);
    assert.ok(r.started_at);
    assert.deepEqual(r.start_checklist, {
      ...readiness,
      outsideAcknowledged: false,
    });
    await assert.rejects(
      () => beginInspection(readiness, beforeStart),
      /changed/,
    );
    await assert.rejects(() => beginInspection(readiness), /Only a confirmed/);
    await db.query(
      "insert into storage.objects(bucket_id,name) values('inspection-reports',$1)",
      [id + "/report.pdf"],
    );
    await as(client);
    assert.equal(
      (
        await db.query(
          "select * from storage.objects where bucket_id='inspection-reports'",
        )
      ).rows.length,
      0,
    );
    await assert.rejects(
      () =>
        db.query("select deliver_inspection_report($1,$2,$3)", [
          id,
          r.version,
          id + "/report.pdf",
        ]),
      /unavailable/,
    );
    await as(inspector);
    r = (
      await db.query("select * from deliver_inspection_report($1,$2,$3)", [
        id,
        r.version,
        id + "/report.pdf",
      ])
    ).rows[0];
    assert.equal(r.status, "completed");
    await as(client);
    assert.equal(
      (
        await db.query(
          "select * from storage.objects where bucket_id='inspection-reports'",
        )
      ).rows.length,
      1,
    );
    await as(stranger);
    assert.equal(
      (
        await db.query(
          "select * from storage.objects where bucket_id='inspection-reports'",
        )
      ).rows.length,
      0,
    );
    // Replace a delivered report: the client keeps the old one until the new one is delivered.
    const reports = async () =>
      (
        await db.query(
          "select name from storage.objects where bucket_id='inspection-reports' order by name",
        )
      ).rows.map((x) => x.name);
    const deliver = (path, version = r.version) =>
      db.query("select * from deliver_inspection_report($1,$2,$3)", [
        id,
        version,
        path,
      ]);
    const removeReport = (version = r.version, note = "") =>
      db.query("select * from remove_inspection_report($1,$2,$3)", [
        id,
        version,
        note,
      ]);
    await as(inspector);
    await db.query(
      "insert into storage.objects(bucket_id,name) values('inspection-reports',$1)",
      [id + "/report-2.pdf"],
    );
    await assert.rejects(
      () => deliver(id + "/report.pdf"),
      /already delivered/,
    );
    await assert.rejects(
      () => deliver(id + "/report-2.pdf", r.version - 1),
      /Refresh/,
    );
    r = (await deliver(id + "/report-2.pdf")).rows[0];
    assert.equal(r.status, "completed");
    assert.equal(r.report_number, reportNo);
    assert.equal(r.report_path, id + "/report-2.pdf");
    await as(client);
    assert.deepEqual(await reports(), [id + "/report-2.pdf"]);
    // The live report file cannot be deleted directly; the replaced one can.
    await as(inspector);
    assert.equal(
      (
        await db.query(
          "delete from storage.objects where bucket_id='inspection-reports' and name=$1 returning name",
          [id + "/report-2.pdf"],
        )
      ).rows.length,
      0,
    );
    assert.equal(
      (
        await db.query(
          "delete from storage.objects where bucket_id='inspection-reports' and name=$1 returning name",
          [id + "/report.pdf"],
        )
      ).rows.length,
      1,
    );
    // Only the assigned inspector can withdraw a delivered report.
    await as(client);
    await assert.rejects(() => removeReport(), /unavailable/);
    await as(stranger);
    await assert.rejects(() => removeReport(), /unavailable/);
    await as(inspector);
    await assert.rejects(() => removeReport(r.version - 1), /Refresh/);
    r = (await removeReport(r.version, "Wrong property photos")).rows[0];
    assert.equal(r.status, "in_progress");
    assert.equal(r.report_number, reportNo);
    assert.equal(r.report_path, null);
    await assert.rejects(() => removeReport(), /no delivered report/);
    await as(client);
    assert.deepEqual(await reports(), []);
    const latest = (
      await db.query(
        "select action,note from inspection_events where request_id=$1 order by id desc limit 2",
        [id],
      )
    ).rows;
    assert.deepEqual(
      latest.map((e) => e.action),
      ["report_removed", "report_replaced"],
    );
    assert.equal(latest[0].note, "Wrong property photos");
    // After removal the inspector can delete the file and deliver a new report.
    await as(inspector);
    assert.equal(
      (
        await db.query(
          "delete from storage.objects where bucket_id='inspection-reports' and name=$1 returning name",
          [id + "/report-2.pdf"],
        )
      ).rows.length,
      1,
    );
    await db.query(
      "insert into storage.objects(bucket_id,name) values('inspection-reports',$1)",
      [id + "/report-3.pdf"],
    );
    r = (await deliver(id + "/report-3.pdf")).rows[0];
    assert.equal(r.status, "completed");
    assert.equal(r.report_number, reportNo);
    await as(client);
    // The client sees the same number; the other client's unconfirmed request has none.
    assert.deepEqual(
      (await db.query("select report_number from inspection_requests")).rows,
      [{ report_number: reportNo }],
    );
    await db.exec("reset role");
    assert.equal(
      (
        await db.query(
          "select report_number from inspection_requests where id=$1",
          [id2],
        )
      ).rows[0].report_number,
      null,
    );
    await as(client);
    assert.deepEqual(await reports(), [id + "/report-3.pdf"]);
    await as(stranger);
    assert.deepEqual(await reports(), []);
    await as(inspector);
    await db.query("select set_inspector_listing(false)");
    await as(null, "anon");
    assert.equal(
      (
        await db.query(
          "select name from storage.objects where bucket_id='inspector-photos'",
        )
      ).rows.length,
      0,
    );
    assert.equal(
      (
        await db.query(
          "select day::text,status from public_inspector_calendar($1,$2)",
          [inspector, month],
        )
      ).rows.length,
      0,
    );
    await as(inspector);
    await db.query("select set_inspector_photo(null)");
    assert.equal(
      (await db.query("select photo_path from inspector_listings")).rows[0]
        .photo_path,
      null,
    );
    assert.equal((await directory()).length, 0);
  } finally {
    await db.close();
  }
});

test("report numbers: yearly format, backfill of older inspections, never changed, private counter", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth; create schema storage;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.user',true),'')::uuid$$;
 grant usage on schema public,auth,storage to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;
 create table public.profiles(id uuid primary key,full_name text,role text);
 create table public.inspector_profiles(user_id uuid primary key,data jsonb,status text);
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id bigint generated always as identity,bucket_id text,name text);
 alter table storage.objects enable row level security;
 create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;`);
    const sql = (file) =>
      readFile(new URL("../../supabase/" + file, import.meta.url), "utf8");
    await db.exec(await sql("01-bookings.sql"));
    const client = "00000000-0000-4000-8000-000000000001",
      inspector = "00000000-0000-4000-8000-000000000002";
    await db.query(
      "insert into profiles values($1,'Client','client'),($2,'Inspector','inspector')",
      [client, inspector],
    );
    // Inspections that existed before report numbers were added.
    const id = (n) =>
      "00000000-0000-4000-8000-0000000001" + String(n).padStart(2, "0");
    const add = (n, status, prior, createdAt) =>
      db.query(
        `insert into inspection_requests(id,client_id,inspector_id,client_name,inspector_name,details,starts_at,ends_at,timezone,status,prior_status,created_at)
         values($1,$2,$3,'Client','Inspector','{}',now(),now()+interval '2 hours','America/Toronto',$4,$5,$6)`,
        [id(n), client, inspector, status, prior, createdAt],
      );
    await add(1, "completed", null, "2026-03-01T15:00:00Z");
    await add(2, "requested", null, "2026-03-02T15:00:00Z");
    await add(3, "in_progress", null, "2026-03-03T15:00:00Z");
    await add(4, "proposed", "confirmed", "2026-03-04T15:00:00Z");
    await add(5, "cancelled", null, "2026-03-05T15:00:00Z");
    // Confirmed late on 31 Dec 2025 in Toronto (already 1 Jan 2026 in UTC).
    await add(6, "confirmed", null, "2025-12-20T15:00:00Z");
    await db.query(
      "insert into inspection_events(request_id,actor_id,action,note,created_at) values($1,$2,'approve','',$3)",
      [id(6), client, "2026-01-01T03:00:00Z"],
    );
    await db.exec(await sql("03-report-numbers.sql"));
    const numbers = async () =>
      Object.fromEntries(
        (
          await db.query(
            "select right(id::text,2)::int as n,report_number from inspection_requests order by id",
          )
        ).rows.map((x) => [x.n, x.report_number]),
      );
    const expected = {
      1: "NDI-2026-00001",
      2: null,
      3: "NDI-2026-00002",
      4: "NDI-2026-00003",
      5: null,
      6: "NDI-2025-00001",
    };
    assert.deepEqual(await numbers(), expected);
    // Running the file again changes nothing.
    await db.exec(await sql("03-report-numbers.sql"));
    assert.deepEqual(await numbers(), expected);
    // Confirming later gives the next number of the current year (Toronto time).
    await db.query(
      "update inspection_requests set status='confirmed' where id=$1",
      [id(2)],
    );
    const year = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Toronto",
      year: "numeric",
    }).format(new Date());
    const given = (await numbers())[2];
    assert.match(given, new RegExp("^NDI-" + year + "-\\d{5}$"));
    // Once given, a number cannot be changed or removed, whatever the status.
    await db.query(
      "update inspection_requests set report_number='NDI-1999-99999',status='requested' where id=$1",
      [id(1)],
    );
    assert.equal((await numbers())[1], "NDI-2026-00001");
    // A request that is not confirmed cannot be given a number by hand.
    await db.query(
      "update inspection_requests set report_number='NDI-2026-77777' where id=$1",
      [id(5)],
    );
    assert.equal((await numbers())[5], null);
    // Formatting: grows past five digits instead of cutting; unknown time zone uses UTC.
    await db.query(
      "insert into report_number_counters values(2031,99999) on conflict(year) do update set last_value=99999",
    );
    assert.equal(
      (
        await db.query(
          "select next_report_number('America/Toronto','2031-06-01T12:00:00Z') as n",
        )
      ).rows[0].n,
      "NDI-2031-100000",
    );
    assert.equal(
      (
        await db.query(
          "select next_report_number('Not/AZone','2032-01-01T02:00:00Z') as n",
        )
      ).rows[0].n,
      "NDI-2032-00001",
    );
    // Clients and inspectors can read their own number but not the counter.
    await db.query("select set_config('app.user',$1,false)", [client]);
    await db.exec("set role authenticated");
    assert.equal(
      (
        await db.query(
          "select report_number from inspection_requests where id=$1",
          [id(1)],
        )
      ).rows[0].report_number,
      "NDI-2026-00001",
    );
    await assert.rejects(
      () => db.query("select * from report_number_counters"),
      /permission denied/,
    );
    await assert.rejects(
      () => db.query("select next_report_number('UTC')"),
      /permission denied/,
    );
    await assert.rejects(
      () =>
        db.query(
          "update inspection_requests set report_number='NDI-2026-00009'",
        ),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});

test("professional reports: private draft, delivery next to the basic report, replace and remove", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth; create schema storage;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.user',true),'')::uuid$$;
 grant usage on schema public,auth,storage to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;
 create table public.profiles(id uuid primary key,full_name text,role text);
 create table public.inspector_profiles(user_id uuid primary key,data jsonb,status text);
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id bigint generated always as identity,bucket_id text,name text);
 alter table storage.objects enable row level security; grant select,insert,delete on storage.objects to authenticated; grant usage on sequence storage.objects_id_seq to authenticated;
 create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;`);
    for (const file of [
      "01-bookings.sql",
      "03-report-numbers.sql",
      "04-professional-reports.sql",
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
      id = "00000000-0000-4000-8000-000000000201";
    await db.query(
      "insert into profiles values($1,'Client','client'),($2,'Inspector','inspector'),($3,'Other','client')",
      [client, inspector, stranger],
    );
    await db.query(
      `insert into inspection_requests(id,client_id,inspector_id,client_name,inspector_name,details,starts_at,ends_at,timezone,status)
       values($1,$2,$3,'Client','Inspector','{}',now(),now()+interval '2 hours','America/Toronto','in_progress')`,
      [id, client, inspector],
    );
    async function as(user) {
      await db.exec("reset role");
      await db.query("select set_config('app.user',$1,false)", [user]);
      await db.exec("set role authenticated");
    }
    const row = async () =>
      (await db.query("select * from inspection_requests where id=$1", [id]))
        .rows[0];
    const files = async () =>
      (
        await db.query(
          "select name from storage.objects where bucket_id='inspection-reports' order by name",
        )
      ).rows.map((x) => x.name.split("/")[1]);
    const call = (fn, version, path) =>
      db.query(`select * from ${fn}($1,$2,$3)`, [id, version, path]);
    const upload = (name) =>
      db.query(
        "insert into storage.objects(bucket_id,name) values('inspection-reports',$1)",
        [id + "/" + name],
      );
    const lastEvent = async () =>
      (
        await db.query(
          "select action from inspection_events where request_id=$1 order by id desc limit 1",
          [id],
        )
      ).rows[0].action;

    // The AI draft is private to the assigned inspector.
    await as(inspector);
    const saved = (
      await db.query("select * from save_professional_draft($1,$2)", [
        id,
        { summary: { overview: "Fair condition." } },
      ])
    ).rows[0];
    assert.equal(saved.version, 1);
    assert.equal(
      (
        await db.query("select * from save_professional_draft($1,$2)", [
          id,
          { summary: { overview: "Edited." } },
        ])
      ).rows[0].version,
      2,
    );
    await assert.rejects(
      () =>
        db.query("select save_professional_draft($1,$2)", [
          id,
          { big: "x".repeat(700000) },
        ]),
      /too large/,
    );
    await as(client);
    assert.equal(
      (await db.query("select * from inspection_professional_drafts")).rows
        .length,
      0,
    );
    await assert.rejects(
      () => db.query("select save_professional_draft($1,$2)", [id, {}]),
      /assigned inspector/,
    );
    await assert.rejects(
      () =>
        db.query("update inspection_requests set professional_report_path='x'"),
      /permission denied/,
    );

    // Deliver the professional report first: the inspection is completed.
    await as(inspector);
    await upload("pro-1.pdf");
    let r = await row();
    await assert.rejects(
      () => call("deliver_professional_report", r.version, id + "/missing.pdf"),
      /Upload a report/,
    );
    r = (
      await call("deliver_professional_report", r.version, id + "/pro-1.pdf")
    ).rows[0];
    assert.equal(r.status, "completed");
    assert.equal(r.professional_report_path, id + "/pro-1.pdf");
    assert.equal(r.report_path, null);
    assert.equal(await lastEvent(), "professional_report_delivered");
    assert.match(r.report_number, /^NDI-\d{4}-00001$/);
    await as(client);
    assert.deepEqual(await files(), ["pro-1.pdf"]);
    await assert.rejects(
      () => call("deliver_professional_report", r.version, id + "/pro-1.pdf"),
      /unavailable/,
    );
    await as(stranger);
    assert.deepEqual(await files(), []);

    // The basic report can follow; it counts as delivered, not replaced.
    await as(inspector);
    await upload("basic-1.pdf");
    await assert.rejects(
      () => call("deliver_inspection_report", r.version, id + "/pro-1.pdf"),
      /already delivered/,
    );
    r = (
      await call("deliver_inspection_report", r.version, id + "/basic-1.pdf")
    ).rows[0];
    assert.equal(await lastEvent(), "report_delivered");
    await as(client);
    assert.deepEqual(await files(), ["basic-1.pdf", "pro-1.pdf"]);

    // Delivered files cannot be deleted while the client can see them.
    await as(inspector);
    assert.equal(
      (
        await db.query(
          "delete from storage.objects where bucket_id='inspection-reports' returning name",
        )
      ).rows.length,
      0,
    );

    // Removing the basic report keeps the inspection completed (professional still delivered).
    r = (
      await db.query("select * from remove_inspection_report($1,$2,$3)", [
        id,
        r.version,
        "",
      ])
    ).rows[0];
    assert.equal(r.status, "completed");
    assert.equal(r.report_path, null);
    await as(client);
    assert.deepEqual(await files(), ["pro-1.pdf"]);

    // Replace the professional report; the old file can then be deleted.
    await as(inspector);
    await upload("pro-2.pdf");
    await assert.rejects(
      () =>
        call("deliver_professional_report", r.version - 1, id + "/pro-2.pdf"),
      /Refresh/,
    );
    r = (
      await call("deliver_professional_report", r.version, id + "/pro-2.pdf")
    ).rows[0];
    assert.equal(await lastEvent(), "professional_report_replaced");
    assert.equal(
      (
        await db.query(
          "delete from storage.objects where bucket_id='inspection-reports' and name=$1 returning name",
          [id + "/pro-1.pdf"],
        )
      ).rows.length,
      1,
    );
    await as(client);
    assert.deepEqual(await files(), ["pro-2.pdf"]);

    // Removing the only delivered report returns the inspection to In progress.
    await as(client);
    await assert.rejects(
      () =>
        db.query("select remove_professional_report($1,$2,$3)", [
          id,
          r.version,
          "",
        ]),
      /unavailable/,
    );
    await as(inspector);
    r = (
      await db.query("select * from remove_professional_report($1,$2,$3)", [
        id,
        r.version,
        "Wrong photos",
      ])
    ).rows[0];
    assert.equal(r.status, "in_progress");
    assert.equal(r.professional_report_path, null);
    assert.equal(await lastEvent(), "professional_report_removed");
    await assert.rejects(
      () =>
        db.query("select remove_professional_report($1,$2,$3)", [
          id,
          r.version,
          "",
        ]),
      /no delivered professional report/,
    );
    await as(client);
    assert.deepEqual(await files(), []);
    // The report number never changed.
    await db.exec("reset role");
    assert.match((await row()).report_number, /^NDI-\d{4}-00001$/);
  } finally {
    await db.close();
  }
});
