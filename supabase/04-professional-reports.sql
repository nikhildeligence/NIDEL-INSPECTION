-- NIDEL professional reports. Run after 01-bookings.sql, 02-inspection-reports.sql and 03-report-numbers.sql.
-- Safe to run again. If you ever run 01-bookings.sql again, run this file again afterwards.
-- An inspection can have two reports for the client: the basic report (report_path) and the
-- professional report (professional_report_path). Either one being delivered marks the inspection Completed.
-- The AI-written professional draft is private to the inspector until the PDF is sent.

alter table public.inspection_requests add column if not exists professional_report_path text;

-- The inspector's working copy of the AI-written professional report (reviewed and edited before sending).
create table if not exists public.inspection_professional_drafts (
  request_id uuid primary key references public.inspection_requests(id) on delete cascade,
  inspector_id uuid not null references public.profiles(id),
  data jsonb not null check(jsonb_typeof(data)='object'),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.inspection_professional_drafts enable row level security;
revoke all on public.inspection_professional_drafts from anon,authenticated;
grant select on public.inspection_professional_drafts to authenticated;
drop policy if exists professional_draft_owner_read on public.inspection_professional_drafts;
create policy professional_draft_owner_read on public.inspection_professional_drafts for select to authenticated using(inspector_id=auth.uid());

create or replace function public.save_professional_draft(request_id uuid,payload jsonb)
returns public.inspection_professional_drafts language plpgsql security definer set search_path='' as $$
declare r public.inspection_requests; d public.inspection_professional_drafts;
begin
 select * into r from public.inspection_requests where id=request_id and inspector_id=auth.uid();
 if not found then raise exception 'Only the assigned inspector can save the professional report'; end if;
 if r.status not in('in_progress','completed') then raise exception 'Start the inspection before writing the report'; end if;
 if payload is null or jsonb_typeof(payload)<>'object' or octet_length(payload::text)>600000 then raise exception 'The professional report is too large or not valid'; end if;
 insert into public.inspection_professional_drafts(request_id,inspector_id,data) values(r.id,auth.uid(),payload)
 on conflict on constraint inspection_professional_drafts_pkey do update set data=excluded.data,version=public.inspection_professional_drafts.version+1,updated_at=now()
 returning * into d;
 return d;
end $$;
revoke all on function public.save_professional_draft(uuid,jsonb) from public,anon;
grant execute on function public.save_professional_draft(uuid,jsonb) to authenticated;

-- Report files: the client can open whichever reports were delivered to them; the inspector can
-- delete old files of their own inspection, but never a report the client currently sees.
drop policy if exists inspection_report_read on storage.objects;
create policy inspection_report_read on storage.objects for select to authenticated using(bucket_id='inspection-reports' and exists(select 1 from public.inspection_requests r where r.id::text=(storage.foldername(name))[1] and (r.inspector_id=auth.uid() or (r.client_id=auth.uid() and r.status='completed' and (r.report_path=name or r.professional_report_path=name)))));
drop policy if exists inspection_report_delete on storage.objects;
create policy inspection_report_delete on storage.objects for delete to authenticated using(bucket_id='inspection-reports' and exists(select 1 from public.inspection_requests r where r.id::text=(storage.foldername(name))[1] and r.inspector_id=auth.uid() and r.report_path is distinct from name and r.professional_report_path is distinct from name));

-- Basic report (from 01-bookings.sql), updated so a professional report is taken into account:
-- "replaced" means a basic report was already delivered, and removing the basic report keeps the
-- inspection Completed while a professional report is still delivered.
create or replace function public.deliver_inspection_report(request_id uuid,expected_version integer,object_path text)
returns public.inspection_requests language plpgsql security definer set search_path='' as $$
declare r public.inspection_requests; replacing boolean;
begin
 select * into r from public.inspection_requests where id=request_id and inspector_id=auth.uid() for update;
 if not found then raise exception 'Request unavailable'; end if;
 if r.version is distinct from expected_version or r.status not in('in_progress','completed') then raise exception 'Refresh this inspection before delivering a report'; end if;
 if split_part(object_path,'/',1)<>r.id::text or not exists(select 1 from storage.objects where bucket_id='inspection-reports' and name=object_path) then raise exception 'Upload a report for this inspection first'; end if;
 if r.report_path=object_path or r.professional_report_path=object_path then raise exception 'This report is already delivered'; end if;
 replacing:=r.report_path is not null;
 update public.inspection_requests set report_path=object_path,status='completed',version=version+1,updated_at=now() where id=r.id returning * into r;
 insert into public.inspection_events(request_id,actor_id,action,note) values(r.id,auth.uid(),case when replacing then 'report_replaced' else 'report_delivered' end,case when replacing then 'The inspector replaced the report. The client now sees the new PDF.' else 'Inspection completed. The private PDF report is ready.' end);
 return r;
end $$;
revoke all on function public.deliver_inspection_report(uuid,integer,text) from public,anon;
grant execute on function public.deliver_inspection_report(uuid,integer,text) to authenticated;

create or replace function public.remove_inspection_report(request_id uuid,expected_version integer,note_text text default '')
returns public.inspection_requests language plpgsql security definer set search_path='' as $$
declare r public.inspection_requests;
begin
 select * into r from public.inspection_requests where id=request_id and inspector_id=auth.uid() for update;
 if not found then raise exception 'Request unavailable'; end if;
 if r.version is distinct from expected_version then raise exception 'Refresh this inspection before removing the report'; end if;
 if r.status<>'completed' or r.report_path is null then raise exception 'There is no delivered report to remove'; end if;
 if length(coalesce(note_text,''))>2000 then raise exception 'Keep the reason under 2000 characters'; end if;
 update public.inspection_requests set report_path=null,status=case when professional_report_path is null then 'in_progress' else 'completed' end,version=version+1,updated_at=now() where id=r.id returning * into r;
 insert into public.inspection_events(request_id,actor_id,action,note) values(r.id,auth.uid(),'report_removed',coalesce(nullif(trim(note_text),''),'The inspector removed the delivered report. A new report will follow.'));
 return r;
end $$;
revoke all on function public.remove_inspection_report(uuid,integer,text) from public,anon;
grant execute on function public.remove_inspection_report(uuid,integer,text) to authenticated;

-- Professional report: deliver (or replace) and withdraw.
create or replace function public.deliver_professional_report(request_id uuid,expected_version integer,object_path text)
returns public.inspection_requests language plpgsql security definer set search_path='' as $$
declare r public.inspection_requests; replacing boolean;
begin
 select * into r from public.inspection_requests where id=request_id and inspector_id=auth.uid() for update;
 if not found then raise exception 'Request unavailable'; end if;
 if r.version is distinct from expected_version or r.status not in('in_progress','completed') then raise exception 'Refresh this inspection before delivering a report'; end if;
 if split_part(object_path,'/',1)<>r.id::text or not exists(select 1 from storage.objects where bucket_id='inspection-reports' and name=object_path) then raise exception 'Upload a report for this inspection first'; end if;
 if r.report_path=object_path or r.professional_report_path=object_path then raise exception 'This report is already delivered'; end if;
 replacing:=r.professional_report_path is not null;
 update public.inspection_requests set professional_report_path=object_path,status='completed',version=version+1,updated_at=now() where id=r.id returning * into r;
 insert into public.inspection_events(request_id,actor_id,action,note) values(r.id,auth.uid(),case when replacing then 'professional_report_replaced' else 'professional_report_delivered' end,case when replacing then 'The inspector replaced the professional report. The client now sees the new PDF.' else 'The professional PDF report is ready.' end);
 return r;
end $$;
revoke all on function public.deliver_professional_report(uuid,integer,text) from public,anon;
grant execute on function public.deliver_professional_report(uuid,integer,text) to authenticated;

create or replace function public.remove_professional_report(request_id uuid,expected_version integer,note_text text default '')
returns public.inspection_requests language plpgsql security definer set search_path='' as $$
declare r public.inspection_requests;
begin
 select * into r from public.inspection_requests where id=request_id and inspector_id=auth.uid() for update;
 if not found then raise exception 'Request unavailable'; end if;
 if r.version is distinct from expected_version then raise exception 'Refresh this inspection before removing the report'; end if;
 if r.status<>'completed' or r.professional_report_path is null then raise exception 'There is no delivered professional report to remove'; end if;
 if length(coalesce(note_text,''))>2000 then raise exception 'Keep the reason under 2000 characters'; end if;
 update public.inspection_requests set professional_report_path=null,status=case when report_path is null then 'in_progress' else 'completed' end,version=version+1,updated_at=now() where id=r.id returning * into r;
 insert into public.inspection_events(request_id,actor_id,action,note) values(r.id,auth.uid(),'professional_report_removed',coalesce(nullif(trim(note_text),''),'The inspector removed the professional report.'));
 return r;
end $$;
revoke all on function public.remove_professional_report(uuid,integer,text) from public,anon;
grant execute on function public.remove_professional_report(uuid,integer,text) to authenticated;
