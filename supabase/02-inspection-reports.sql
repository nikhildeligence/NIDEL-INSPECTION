-- NIDEL report builder. Run after supabase/01-bookings.sql. Safe to run again.
-- A report is stored in three parts so a phone and a computer can work on the
-- same inspection at the same time without overwriting each other:
--   inspection_report_drafts   the plan: categories, sections and their order
--   inspection_report_sections one row per section: rating, answers, comments
--   inspection_report_media    one row per photo or video
-- Only the assigned inspector can read or change them. Clients never see drafts
-- or raw media: they receive the finished PDF through deliver_inspection_report.

-- The plan (categories, sections, order). Version-checked.
create table if not exists public.inspection_report_drafts (
  request_id uuid primary key references public.inspection_requests(id) on delete cascade,
  inspector_id uuid not null references public.profiles(id),
  data jsonb not null check(jsonb_typeof(data)='object'),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.inspection_report_drafts enable row level security;
revoke all on public.inspection_report_drafts from anon,authenticated;
grant select on public.inspection_report_drafts to authenticated;
drop policy if exists report_draft_owner_read on public.inspection_report_drafts;
create policy report_draft_owner_read on public.inspection_report_drafts for select to authenticated using(inspector_id=auth.uid());

-- Shared permission check: the caller is the assigned inspector and the inspection has started.
create or replace function public.report_request_for_inspector(request_id uuid) returns public.inspection_requests
language plpgsql stable security definer set search_path='' as $$
declare r public.inspection_requests;
begin
 select * into r from public.inspection_requests where id=request_id and inspector_id=auth.uid();
 if not found then raise exception 'Request unavailable'; end if;
 if r.status not in('in_progress','completed') then raise exception 'Start the inspection before writing the report'; end if;
 return r;
end $$;
revoke all on function public.report_request_for_inspector(uuid) from public,anon,authenticated;

-- Save the plan. expected_version is 0 for a new plan.
create or replace function public.save_report_draft(request_id uuid,expected_version integer,payload jsonb)
returns public.inspection_report_drafts language plpgsql security definer set search_path='' as $$
declare r public.inspection_requests; d public.inspection_report_drafts;
begin
 r:=public.report_request_for_inspector(request_id);
 if payload is null or jsonb_typeof(payload)<>'object' then raise exception 'Report data is not valid'; end if;
 if octet_length(payload::text)>1000000 then raise exception 'This report plan is too large to save. Remove some sections.'; end if;
 select * into d from public.inspection_report_drafts where inspection_report_drafts.request_id=r.id for update;
 if not found then
  if coalesce(expected_version,0)<>0 then raise exception 'This report changed in another window. Reload to continue.'; end if;
  insert into public.inspection_report_drafts(request_id,inspector_id,data) values(r.id,auth.uid(),payload)
  on conflict on constraint inspection_report_drafts_pkey do nothing returning * into d;
  if d.request_id is null then raise exception 'This report changed in another window. Reload to continue.'; end if;
 else
  if d.version is distinct from expected_version then raise exception 'This report changed in another window. Reload to continue.'; end if;
  update public.inspection_report_drafts set data=payload,version=version+1,updated_at=now() where inspection_report_drafts.request_id=r.id returning * into d;
 end if;
 return d;
end $$;
revoke all on function public.save_report_draft(uuid,integer,jsonb) from public,anon;
grant execute on function public.save_report_draft(uuid,integer,jsonb) to authenticated;

-- One row per section. Saves merge only the keys sent, so the phone saving
-- comments and the computer saving a description never undo each other.
create table if not exists public.inspection_report_sections (
  request_id uuid not null references public.inspection_requests(id) on delete cascade,
  section_id text not null check(length(section_id) between 1 and 120),
  value jsonb not null default '{}'::jsonb check(jsonb_typeof(value)='object'),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id),
  primary key(request_id,section_id)
);
alter table public.inspection_report_sections enable row level security;
revoke all on public.inspection_report_sections from anon,authenticated;
grant select on public.inspection_report_sections to authenticated;
drop policy if exists report_section_owner_read on public.inspection_report_sections;
create policy report_section_owner_read on public.inspection_report_sections for select to authenticated using(exists(select 1 from public.inspection_requests r where r.id=request_id and r.inspector_id=auth.uid()));

create or replace function public.save_report_section(request_id uuid,section_id text,patch jsonb)
returns public.inspection_report_sections language plpgsql security definer set search_path='' as $$
declare r public.inspection_requests; s public.inspection_report_sections;
begin
 r:=public.report_request_for_inspector(request_id);
 if section_id is null or length(section_id) not between 1 and 120 then raise exception 'Section is not valid'; end if;
 if patch is null or jsonb_typeof(patch)<>'object' then raise exception 'Section data is not valid'; end if;
 if octet_length(patch::text)>200000 then raise exception 'This section is too large to save. Shorten the text.'; end if;
 insert into public.inspection_report_sections as t(request_id,section_id,value,updated_by) values(r.id,section_id,patch,auth.uid())
 on conflict on constraint inspection_report_sections_pkey do update set value=t.value||excluded.value,updated_at=now(),updated_by=auth.uid()
 returning * into s;
 if octet_length(s.value::text)>400000 then raise exception 'This section is too large to save. Shorten the text.'; end if;
 return s;
end $$;
revoke all on function public.save_report_section(uuid,text,jsonb) from public,anon;
grant execute on function public.save_report_section(uuid,text,jsonb) to authenticated;

-- One row per photo or video. The file goes to storage first, then this records it.
create table if not exists public.inspection_report_media (
  id uuid primary key,
  request_id uuid not null references public.inspection_requests(id) on delete cascade,
  section_id text not null check(length(section_id) between 1 and 120),
  object_path text not null unique,
  file_name text not null check(length(file_name) between 1 and 200),
  content_type text not null check(content_type in('image/jpeg','image/png','image/webp','video/mp4')),
  byte_size integer not null check(byte_size between 1 and 20971520),
  caption text not null default '' check(length(caption)<=200),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id)
);
create index if not exists inspection_report_media_request on public.inspection_report_media(request_id,created_at);
alter table public.inspection_report_media enable row level security;
revoke all on public.inspection_report_media from anon,authenticated;
grant select on public.inspection_report_media to authenticated;
drop policy if exists report_media_owner_read on public.inspection_report_media;
create policy report_media_owner_read on public.inspection_report_media for select to authenticated using(exists(select 1 from public.inspection_requests r where r.id=request_id and r.inspector_id=auth.uid()));

-- Repeating the same media_id is harmless, so uploads can be retried safely.
create or replace function public.add_report_media(request_id uuid,media_id uuid,section_id text,object_path text,file_name text,content_type text,byte_size integer)
returns public.inspection_report_media language plpgsql security definer set search_path='' as $$
declare r public.inspection_requests; m public.inspection_report_media;
begin
 r:=public.report_request_for_inspector(request_id);
 select * into m from public.inspection_report_media where id=media_id;
 if found then
  if m.request_id<>r.id then raise exception 'Photo unavailable'; end if;
  return m;
 end if;
 if split_part(object_path,'/',1)<>r.id::text or not exists(select 1 from storage.objects where bucket_id='inspection-media' and name=object_path) then raise exception 'Upload the photo before saving it'; end if;
 insert into public.inspection_report_media(id,request_id,section_id,object_path,file_name,content_type,byte_size,created_by)
 values(media_id,r.id,section_id,object_path,left(coalesce(nullif(trim(file_name),''),'photo'),200),content_type,byte_size,auth.uid()) returning * into m;
 return m;
end $$;
revoke all on function public.add_report_media(uuid,uuid,text,text,text,text,integer) from public,anon;
grant execute on function public.add_report_media(uuid,uuid,text,text,text,text,integer) to authenticated;

create or replace function public.caption_report_media(media_id uuid,caption_text text)
returns public.inspection_report_media language plpgsql security definer set search_path='' as $$
declare m public.inspection_report_media;
begin
 select * into m from public.inspection_report_media where id=media_id;
 if not found then raise exception 'Photo unavailable'; end if;
 perform public.report_request_for_inspector(m.request_id);
 update public.inspection_report_media set caption=left(trim(coalesce(caption_text,'')),200) where id=media_id returning * into m;
 return m;
end $$;
revoke all on function public.caption_report_media(uuid,text) from public,anon;
grant execute on function public.caption_report_media(uuid,text) to authenticated;

-- Removes the record and returns the storage path; the app then deletes the file.
create or replace function public.remove_report_media(media_id uuid)
returns text language plpgsql security definer set search_path='' as $$
declare m public.inspection_report_media;
begin
 select * into m from public.inspection_report_media where id=media_id;
 if not found then return null; end if;
 perform public.report_request_for_inspector(m.request_id);
 delete from public.inspection_report_media where id=media_id;
 return m.object_path;
end $$;
revoke all on function public.remove_report_media(uuid) from public,anon;
grant execute on function public.remove_report_media(uuid) to authenticated;

-- Dropdown options, comments and the default order an inspector saved for future reports.
create table if not exists public.inspector_report_library (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  data jsonb not null default '{}'::jsonb check(jsonb_typeof(data)='object'),
  updated_at timestamptz not null default now()
);
alter table public.inspector_report_library enable row level security;
revoke all on public.inspector_report_library from anon,authenticated;
grant select on public.inspector_report_library to authenticated;
drop policy if exists report_library_owner_read on public.inspector_report_library;
create policy report_library_owner_read on public.inspector_report_library for select to authenticated using(user_id=auth.uid());

create or replace function public.save_report_library(payload jsonb)
returns public.inspector_report_library language plpgsql security definer set search_path='' as $$
declare l public.inspector_report_library;
begin
 if not exists(select 1 from public.profiles where id=auth.uid() and role='inspector') then raise exception 'Only inspectors can save report options'; end if;
 if payload is null or jsonb_typeof(payload)<>'object' or octet_length(payload::text)>300000 then raise exception 'Saved options are not valid'; end if;
 insert into public.inspector_report_library(user_id,data) values(auth.uid(),payload)
 on conflict(user_id) do update set data=excluded.data,updated_at=now() returning * into l;
 return l;
end $$;
revoke all on function public.save_report_library(jsonb) from public,anon;
grant execute on function public.save_report_library(jsonb) to authenticated;

-- Private photos and videos, stored as <request id>/<file id>.<ext>.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('inspection-media','inspection-media',false,20971520,array['image/jpeg','image/png','image/webp','video/mp4'])
on conflict(id) do update set public=false,file_size_limit=20971520,allowed_mime_types=excluded.allowed_mime_types;
create or replace function public.can_use_inspection_media(object_path text,for_upload boolean) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.inspection_requests r
  where r.id::text=split_part(object_path,'/',1) and r.inspector_id=auth.uid()
  and (not for_upload or r.status in('in_progress','completed')));
$$;
revoke all on function public.can_use_inspection_media(text,boolean) from public,anon;
grant execute on function public.can_use_inspection_media(text,boolean) to authenticated;
drop policy if exists inspection_media_upload on storage.objects;
create policy inspection_media_upload on storage.objects for insert to authenticated with check(bucket_id='inspection-media' and public.can_use_inspection_media(name,true));
drop policy if exists inspection_media_read on storage.objects;
create policy inspection_media_read on storage.objects for select to authenticated using(bucket_id='inspection-media' and public.can_use_inspection_media(name,false));
drop policy if exists inspection_media_delete on storage.objects;
create policy inspection_media_delete on storage.objects for delete to authenticated using(bucket_id='inspection-media' and public.can_use_inspection_media(name,false));

-- Live updates: the computer sees photos and comments from the phone as they arrive.
-- Supabase Realtime only sends rows the signed-in inspector is allowed to read.
do $$
declare t text;
begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  foreach t in array array['inspection_report_drafts','inspection_report_sections','inspection_report_media'] loop
   if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
    execute format('alter publication supabase_realtime add table public.%I',t);
   end if;
  end loop;
 end if;
end $$;
