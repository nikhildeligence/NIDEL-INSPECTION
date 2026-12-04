-- NIDEL report numbers. Run after supabase/01-bookings.sql and 02-inspection-reports.sql. Safe to run again.
-- Every inspection gets one report number when it is first confirmed, for example NDI-2026-00042:
-- the year it was confirmed (in the inspection's time zone) and a running number that starts at 1 each year.
-- The number never changes afterwards: starting, delivering, replacing, deleting or re-creating a report keeps it.
-- Client and inspector read it from inspection_requests.report_number (same access rules as the rest of the row).

alter table public.inspection_requests add column if not exists report_number text;
create unique index if not exists inspection_requests_report_number on public.inspection_requests(report_number);

-- One counter per year. Only the database itself can read or change it.
create table if not exists public.report_number_counters (
  year integer primary key check(year between 2000 and 9999),
  last_value integer not null check(last_value>0)
);
alter table public.report_number_counters enable row level security;
revoke all on public.report_number_counters from public,anon,authenticated;

-- Next number for the year of "at_time" in the given time zone (an unknown zone falls back to UTC).
create or replace function public.next_report_number(zone text,at_time timestamptz default now())
returns text language plpgsql security definer set search_path='' as $$
declare y integer; n integer;
begin
 begin
  y:=extract(year from (at_time at time zone coalesce(nullif(zone,''),'America/Toronto')))::integer;
 exception when others then
  y:=extract(year from (at_time at time zone 'UTC'))::integer;
 end;
 insert into public.report_number_counters(year,last_value) values(y,1)
 on conflict(year) do update set last_value=public.report_number_counters.last_value+1
 returning last_value into n;
 return 'NDI-'||y||'-'||case when n<100000 then lpad(n::text,5,'0') else n::text end;
end $$;
revoke all on function public.next_report_number(text,timestamptz) from public,anon,authenticated;

-- Give the number on first confirmation and never change or remove it afterwards.
create or replace function public.keep_report_number() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and old.report_number is not null then
  new.report_number:=old.report_number;
 elsif new.status in('confirmed','in_progress','completed') or (new.status='proposed' and new.prior_status='confirmed') then
  new.report_number:=coalesce(new.report_number,public.next_report_number(new.timezone));
 else
  new.report_number:=null;
 end if;
 return new;
end $$;
revoke all on function public.keep_report_number() from public,anon,authenticated;

-- Inspections confirmed before this file was run get their numbers now, in the order they were confirmed.
drop trigger if exists inspection_requests_report_number on public.inspection_requests;
do $$
declare rec record;
begin
 for rec in
  select r.id,r.timezone,coalesce((select min(e.created_at) from public.inspection_events e where e.request_id=r.id and e.action='approve'),r.created_at) as confirmed_at
  from public.inspection_requests r
  where r.report_number is null and (r.status in('confirmed','in_progress','completed') or (r.status='proposed' and r.prior_status='confirmed'))
  order by 3,r.id
 loop
  update public.inspection_requests set report_number=public.next_report_number(rec.timezone,rec.confirmed_at) where id=rec.id;
 end loop;
end $$;
create trigger inspection_requests_report_number before insert or update on public.inspection_requests
for each row execute function public.keep_report_number();
