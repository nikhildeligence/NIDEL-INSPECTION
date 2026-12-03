-- NIDEL booking migration. Run after the existing profiles/inspector_profiles setup.
-- No existing private inspector profile is published automatically.
begin;
create table if not exists public.inspector_listings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  published boolean not null default false
);
alter table public.inspector_listings add column if not exists photo_path text;
alter table public.inspector_listings enable row level security;
revoke all on public.inspector_listings from anon, authenticated;
grant select on public.inspector_listings to authenticated;
drop policy if exists listing_owner_read on public.inspector_listings;
create policy listing_owner_read on public.inspector_listings for select to authenticated using(user_id=auth.uid());

create table if not exists public.inspection_requests (
  id uuid primary key,
  client_id uuid not null references public.profiles(id),
  inspector_id uuid not null references public.profiles(id),
  client_name text not null,
  inspector_name text not null,
  details jsonb not null check(jsonb_typeof(details)='object'),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  timezone text not null,
  status text not null default 'requested' check(status in ('requested','proposed','confirmed','in_progress','completed','declined','cancelled')),
  prior_status text,
  proposal jsonb,
  proposed_by uuid,
  price numeric(12,2),
  report_path text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(ends_at>starts_at), check(client_id<>inspector_id)
);
create index if not exists inspection_requests_client on public.inspection_requests(client_id,created_at desc);
create index if not exists inspection_requests_inspector on public.inspection_requests(inspector_id,starts_at);
alter table public.inspection_requests enable row level security;
revoke all on public.inspection_requests from anon, authenticated;
grant select on public.inspection_requests to authenticated;
drop policy if exists request_participant_read on public.inspection_requests;
create policy request_participant_read on public.inspection_requests for select to authenticated using(auth.uid() in (client_id,inspector_id));
create table if not exists public.inspection_events (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.inspection_requests(id) on delete cascade,
  actor_id uuid not null references public.profiles(id),
  action text not null,
  note text not null default '',
  created_at timestamptz not null default now()
);
alter table public.inspection_events enable row level security;
revoke all on public.inspection_events from anon, authenticated;
grant select on public.inspection_events to authenticated;
drop policy if exists event_participant_read on public.inspection_events;
create policy event_participant_read on public.inspection_events for select to authenticated using(exists(select 1 from public.inspection_requests r where r.id=request_id and auth.uid() in(r.client_id,r.inspector_id)));

create or replace function public.set_inspector_listing(visible boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles where id=auth.uid() and role='inspector') then raise exception 'Inspector account required'; end if;
 if visible and not exists(select 1 from public.inspector_profiles where user_id=auth.uid() and status='complete') then raise exception 'Finish your profile before publishing'; end if;
 insert into public.inspector_listings(user_id,published) values(auth.uid(),visible) on conflict(user_id) do update set published=excluded.published;
 return visible;
end $$;
revoke all on function public.set_inspector_listing(boolean) from public,anon;
grant execute on function public.set_inspector_listing(boolean) to authenticated;

-- Explicit allowlist: never expose street address, email, phone, insurance documents,
-- licence numbers, blocked-date notes or the entire private profile JSON.
create or replace function public.inspector_directory(profile_id uuid default null, province_filter text default null)
returns table(id uuid, profile jsonb)
language sql stable security definer set search_path='' as $$
 select p.user_id, jsonb_build_object(
 'photoPath',to_jsonb(l.photo_path),'name',p.data->'name','company',p.data->'company','bio',p.data->'bio',
 'city',p.data->'city','province',p.data->'province','languages',p.data->'languages',
 'services',p.data->'services','propertyTypes',p.data->'propertyTypes',
 'experience',p.data->'experience','years',p.data->'years','serviceAreas',p.data->'serviceAreas',
 'pricing',p.data->'pricing','turnaround',p.data->'turnaround','availability',p.data->'availability',
 'schedule',p.data->'schedule','timezone',p.data->'timezone',
 'blockedDates',coalesce((select jsonb_agg(jsonb_build_object('from',x->'from','to',x->'to')) from jsonb_array_elements(coalesce(p.data->'blockedDates','[]')) x),'[]'::jsonb)
 ) from public.inspector_profiles p join public.inspector_listings l on l.user_id=p.user_id
 join public.profiles a on a.id=p.user_id and a.role='inspector'
 where l.published and p.status='complete'
 and (profile_id is null or p.user_id=profile_id)
 and (province_filter is null or p.data->>'province'=province_filter)
 and (profile_id is not null or auth.uid() is not null)
 order by p.user_id limit 500;
$$;
revoke all on function public.inspector_directory(uuid,text) from public;
grant execute on function public.inspector_directory(uuid,text) to anon,authenticated;

-- Internal only. Authoritative availability checks run again when either party approves.
create or replace function public.check_inspection_slot(who uuid, beginning timestamptz, ending timestamptz, excluding uuid)
returns void language plpgsql security definer set search_path='' as $$
declare d jsonb; local_start timestamp; local_end timestamp; hours jsonb; cap integer; padding interval;
begin
 select data into d from public.inspector_profiles where user_id=who;
 if d is null then raise exception 'Inspector profile unavailable'; end if;
 if beginning is null or ending is null or beginning<=now() or ending-beginning<interval '30 minutes' or ending-beginning>interval '12 hours' or beginning>now()+interval '1 year' then raise exception 'Choose a future appointment of 30 minutes to 12 hours within one year'; end if;
 if coalesce(d->>'availability','paused')<>'accepting' then raise exception 'Inspector is not accepting requests'; end if;
 local_start:=beginning at time zone coalesce(d->>'timezone','America/Toronto');
 local_end:=ending at time zone coalesce(d->>'timezone','America/Toronto');
 hours:=d->'schedule'->(array['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'])[extract(dow from local_start)::integer+1];
 if local_start::date<>local_end::date or coalesce((hours->>'enabled')::boolean,false)=false or local_start::time<(hours->>'start')::time or local_end::time>(hours->>'end')::time then raise exception 'Appointment is outside inspector working hours'; end if;
 if exists(select 1 from jsonb_array_elements(coalesce(d->'blockedDates','[]')) x where local_start::date between (x->>'from')::date and (x->>'to')::date) then raise exception 'Inspector has time off on this date'; end if;
 padding:=make_interval(mins=>least(480,greatest(0,coalesce(nullif(d->>'buffer','')::integer,60))));
 if exists(select 1 from public.inspection_requests r where r.inspector_id=who and r.id is distinct from excluding and (r.status in('confirmed','in_progress') or (r.status='proposed' and r.prior_status='confirmed')) and r.starts_at<ending+padding and r.ends_at+padding>beginning) then raise exception 'This time overlaps another confirmed inspection or its travel buffer'; end if;
 cap:=least(20,greatest(1,coalesce(nullif(d->>'capacity','')::integer,2)));
 if (select count(*) from public.inspection_requests r where r.inspector_id=who and r.id is distinct from excluding and (r.status in('confirmed','in_progress') or(r.status='proposed' and r.prior_status='confirmed')) and (r.starts_at at time zone coalesce(d->>'timezone','America/Toronto'))::date=local_start::date)>=cap then raise exception 'Inspector has reached daily capacity'; end if;
end $$;
revoke all on function public.check_inspection_slot(uuid,timestamptz,timestamptz,uuid) from public,anon,authenticated;

create or replace function public.create_inspection_request(request_id uuid, inspector uuid, payload jsonb, beginning timestamptz, ending timestamptz, zone text)
returns public.inspection_requests language plpgsql security definer set search_path='' as $$
declare d jsonb; r public.inspection_requests; client_name_value text; requested_services jsonb;
begin
 select full_name into client_name_value from public.profiles where id=auth.uid() and role='client';
 if client_name_value is null then raise exception 'Client account required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(inspector::text,0));
 select * into r from public.inspection_requests where id=request_id;
 if found then
   if r.client_id=auth.uid() then
     if r.inspector_id=inspector and r.details=payload and r.starts_at=beginning and r.ends_at=ending and r.timezone=zone then return r; end if;
     raise exception 'This request was already sent with different details. Refresh your inbox before sending another';
   end if;
   raise exception 'Request ID already used';
 end if;
 if payload is null or jsonb_typeof(payload)<>'object' or octet_length(payload::text)>16000 then raise exception 'Invalid request details'; end if;
 if length(trim(coalesce(payload->>'address','')))<5 or length(trim(coalesce(payload->>'city','')))<2 or length(trim(coalesce(payload->>'contactName','')))<2 or length(regexp_replace(coalesce(payload->>'phone',''),'\D','','g')) not between 10 and 15 then raise exception 'Complete the property and contact details'; end if;
 if coalesce(payload->>'postal','') !~* '^[ABCEGHJ-NPRSTVXY][0-9][ABCEGHJ-NPRSTVWXYZ] ?[0-9][ABCEGHJ-NPRSTVWXYZ][0-9]$' then raise exception 'Enter a Canadian postal code'; end if;
 if not exists(select 1 from pg_timezone_names where name=zone and name like 'America/%') then raise exception 'Select a valid time zone'; end if;
 select p.data into d from public.inspector_profiles p join public.inspector_listings l on l.user_id=p.user_id where p.user_id=inspector and p.status='complete' and l.published;
 if d is null or inspector=auth.uid() then raise exception 'Inspector is not available for booking'; end if;
 requested_services:=coalesce(payload->'services',jsonb_build_array(payload->>'service'));
 if jsonb_typeof(requested_services)<>'array' then raise exception 'Select inspection services'; end if;
 if jsonb_array_length(requested_services)=0 or exists(select 1 from jsonb_array_elements_text(requested_services) s where s is null or not coalesce((d->'services') ? s,false)) or not coalesce((d->'propertyTypes') ? (payload->>'propertyType'),false) or d->>'province' is distinct from payload->>'province' then raise exception 'Inspector does not match this service, property type or province'; end if;
 if lower(trim(d->>'city'))<>lower(trim(payload->>'city')) and not exists(select 1 from jsonb_array_elements_text(coalesce(d->'serviceAreas','[]')) a where lower(trim(split_part(a,',',1)))=lower(trim(payload->>'city'))) then raise exception 'Choose an inspector who lists this city as a service area'; end if;
 if coalesce(payload->>'deadline','')<>'' and (ending at time zone zone)::date>(payload->>'deadline')::date then raise exception 'Appointment is after your requested deadline'; end if;
 perform public.check_inspection_slot(inspector,beginning,ending,request_id);
 if exists(select 1 from public.inspection_requests where client_id=auth.uid() and inspector_id=inspector and starts_at=beginning and status not in('cancelled','declined','completed')) then raise exception 'You already have an active request with this inspector at this time'; end if;
 insert into public.inspection_requests(id,client_id,inspector_id,client_name,inspector_name,details,starts_at,ends_at,timezone)
 values(request_id,auth.uid(),inspector,client_name_value,d->>'name',payload,beginning,ending,zone) returning * into r;
 insert into public.inspection_events(request_id,actor_id,action,note) values(r.id,auth.uid(),'requested','Inspection request sent. Awaiting an inspector response.');
 return r;
end $$;
revoke all on function public.create_inspection_request(uuid,uuid,jsonb,timestamptz,timestamptz,text) from public,anon;
grant execute on function public.create_inspection_request(uuid,uuid,jsonb,timestamptz,timestamptz,text) to authenticated;

create or replace function public.act_on_inspection(request_id uuid, expected_version integer, action_name text, note_text text default '', beginning timestamptz default null, ending timestamptz default null, quote numeric default null)
returns public.inspection_requests language plpgsql security definer set search_path='' as $$
declare r public.inspection_requests; who uuid:=auth.uid(); inspector uuid; is_inspector boolean;
begin
 if who is null then raise exception 'Sign in to continue'; end if;
 select inspector_id into inspector from public.inspection_requests where id=request_id and who in(client_id,inspector_id);
 if inspector is null then raise exception 'Request unavailable'; end if;
 perform pg_advisory_xact_lock(hashtextextended(inspector::text,0));
 select * into r from public.inspection_requests where id=request_id for update;
 if expected_version is distinct from r.version then raise exception 'This request changed. Refresh before trying again'; end if;
 is_inspector:=who=r.inspector_id;
 if length(coalesce(note_text,''))>2000 then raise exception 'Keep notes within 2000 characters'; end if;
 if action_name='propose' then
   if not ((is_inspector and r.status in('requested','confirmed')) or (not is_inspector and r.status='confirmed')) then raise exception 'A proposal is not allowed at this stage'; end if;
   if beginning is null or ending is null or quote is null or quote<0 or quote>1000000 or quote='NaN'::numeric then raise exception 'Enter valid appointment times and a CAD quote'; end if;
   if not is_inspector and quote is distinct from r.price then raise exception 'Only the inspector can change the fee'; end if;
   if coalesce(r.details->>'deadline','')<>'' and (ending at time zone r.timezone)::date>(r.details->>'deadline')::date then raise exception 'The proposed appointment is after the requested deadline'; end if;
   perform public.check_inspection_slot(inspector,beginning,ending,r.id);
   r.prior_status:=r.status;r.status:='proposed';r.proposed_by:=who;
   r.proposal:=jsonb_build_object('starts_at',beginning,'ends_at',ending,'price',round(quote,2));
   note_text:=concat('Proposed appointment: ',beginning,' to ',ending,'. Total CAD ',round(quote,2),'. ',note_text);
 elsif action_name='approve' then
   if r.status<>'proposed' or r.proposed_by=who then raise exception 'Only the other participant can approve this proposal'; end if;
   perform public.check_inspection_slot(inspector,(r.proposal->>'starts_at')::timestamptz,(r.proposal->>'ends_at')::timestamptz,r.id);
   r.starts_at:=(r.proposal->>'starts_at')::timestamptz;r.ends_at:=(r.proposal->>'ends_at')::timestamptz;r.price:=(r.proposal->>'price')::numeric;r.status:='confirmed';r.proposal:=null;r.proposed_by:=null;r.prior_status:=null;
   note_text:=concat('Confirmed appointment: ',r.starts_at,' to ',r.ends_at,'. Total CAD ',r.price,'. ',note_text);
 elsif action_name='reject_proposal' then
   if r.status<>'proposed' or r.proposed_by=who then raise exception 'Only the other participant can decline this proposal'; end if;
   r.status:=r.prior_status;r.proposal:=null;r.proposed_by:=null;r.prior_status:=null;
 elsif action_name='withdraw_proposal' then
   if r.status<>'proposed' or r.proposed_by<>who then raise exception 'Only the proposer can withdraw this proposal'; end if;
   r.status:=r.prior_status;r.proposal:=null;r.proposed_by:=null;r.prior_status:=null;
 elsif action_name='decline' then
   if not is_inspector or r.status<>'requested' then raise exception 'Only a pending request can be declined by its inspector'; end if;
   if length(trim(coalesce(note_text,'')))<3 then raise exception 'Please give a reason'; end if;r.status:='declined';
 elsif action_name='cancel' then
   if r.status not in('requested','proposed','confirmed') then raise exception 'This inspection cannot be cancelled at this stage'; end if;
   if length(trim(coalesce(note_text,'')))<3 then raise exception 'Please give a cancellation reason'; end if;r.status:='cancelled';r.proposal:=null;r.proposed_by:=null;
 elsif action_name='start' then
   raise exception 'Use the start inspection checklist to begin';
 elsif action_name='message' then
   if length(trim(coalesce(note_text,'')))<1 then raise exception 'Write a message'; end if;
 else raise exception 'Unsupported action'; end if;
 update public.inspection_requests set status=r.status,prior_status=r.prior_status,proposal=r.proposal,proposed_by=r.proposed_by,starts_at=r.starts_at,ends_at=r.ends_at,price=r.price,version=version+1,updated_at=now() where id=r.id returning * into r;
 insert into public.inspection_events(request_id,actor_id,action,note) values(r.id,who,action_name,coalesce(note_text,''));
 return r;
end $$;
revoke all on function public.act_on_inspection(uuid,integer,text,text,timestamptz,timestamptz,numeric) from public,anon;
grant execute on function public.act_on_inspection(uuid,integer,text,text,timestamptz,timestamptz,numeric) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('inspection-reports','inspection-reports',false,10485760,array['application/pdf']) on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=array['application/pdf'];
drop policy if exists inspection_report_insert on storage.objects;
create policy inspection_report_insert on storage.objects for insert to authenticated with check(bucket_id='inspection-reports' and exists(select 1 from public.inspection_requests r where r.id::text=(storage.foldername(name))[1] and r.inspector_id=auth.uid() and r.status in('in_progress','completed')));
drop policy if exists inspection_report_read on storage.objects;
create policy inspection_report_read on storage.objects for select to authenticated using(bucket_id='inspection-reports' and exists(select 1 from public.inspection_requests r where r.id::text=(storage.foldername(name))[1] and (r.inspector_id=auth.uid() or (r.client_id=auth.uid() and r.report_path=name and r.status='completed'))));
-- Inspectors may delete report files from their own inspection, but never the report currently delivered to the client.
-- To withdraw a delivered report, call remove_inspection_report first; the file can then be deleted.
drop policy if exists inspection_report_delete on storage.objects;
create policy inspection_report_delete on storage.objects for delete to authenticated using(bucket_id='inspection-reports' and exists(select 1 from public.inspection_requests r where r.id::text=(storage.foldername(name))[1] and r.inspector_id=auth.uid() and r.report_path is distinct from name));

create or replace function public.deliver_inspection_report(request_id uuid,expected_version integer,object_path text)
returns public.inspection_requests language plpgsql security definer set search_path='' as $$
declare r public.inspection_requests; replacing boolean;
begin
 select * into r from public.inspection_requests where id=request_id and inspector_id=auth.uid() for update;
 if not found then raise exception 'Request unavailable'; end if;
 if r.version is distinct from expected_version or r.status not in('in_progress','completed') then raise exception 'Refresh this inspection before delivering a report'; end if;
 if split_part(object_path,'/',1)<>r.id::text or not exists(select 1 from storage.objects where bucket_id='inspection-reports' and name=object_path) then raise exception 'Upload a report for this inspection first'; end if;
 if r.report_path=object_path then raise exception 'This report is already delivered'; end if;
 replacing:=r.status='completed';
 update public.inspection_requests set report_path=object_path,status='completed',version=version+1,updated_at=now() where id=r.id returning * into r;
 insert into public.inspection_events(request_id,actor_id,action,note) values(r.id,auth.uid(),case when replacing then 'report_replaced' else 'report_delivered' end,case when replacing then 'The inspector replaced the report. The client now sees the new PDF.' else 'Inspection completed. The private PDF report is ready.' end);
 return r;
end $$;
revoke all on function public.deliver_inspection_report(uuid,integer,text) from public,anon;
grant execute on function public.deliver_inspection_report(uuid,integer,text) to authenticated;

-- Withdraw a delivered report. The client loses access at once and the inspection returns to In progress,
-- so the inspector can add a new report. The old file is deleted afterwards through the Storage API.
create or replace function public.remove_inspection_report(request_id uuid,expected_version integer,note_text text default '')
returns public.inspection_requests language plpgsql security definer set search_path='' as $$
declare r public.inspection_requests;
begin
 select * into r from public.inspection_requests where id=request_id and inspector_id=auth.uid() for update;
 if not found then raise exception 'Request unavailable'; end if;
 if r.version is distinct from expected_version then raise exception 'Refresh this inspection before removing the report'; end if;
 if r.status<>'completed' or r.report_path is null then raise exception 'There is no delivered report to remove'; end if;
 if length(coalesce(note_text,''))>2000 then raise exception 'Keep the reason under 2000 characters'; end if;
 update public.inspection_requests set report_path=null,status='in_progress',version=version+1,updated_at=now() where id=r.id returning * into r;
 insert into public.inspection_events(request_id,actor_id,action,note) values(r.id,auth.uid(),'report_removed',coalesce(nullif(trim(note_text),''),'The inspector removed the delivered report. A new report will follow.'));
 return r;
end $$;
revoke all on function public.remove_inspection_report(uuid,integer,text) from public,anon;
grant execute on function public.remove_inspection_report(uuid,integer,text) to authenticated;
-- Private photo storage. Only the current published photo can be read publicly.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('inspector-photos','inspector-photos',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;
create or replace function public.can_read_inspector_photo(object_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.inspector_listings l join public.inspector_profiles p on p.user_id=l.user_id
 join public.profiles a on a.id=l.user_id and a.role='inspector'
 where l.photo_path=object_path and l.published and p.status='complete');
$$;
revoke all on function public.can_read_inspector_photo(text) from public;
grant execute on function public.can_read_inspector_photo(text) to anon,authenticated;
drop policy if exists inspector_photo_read on storage.objects;
create policy inspector_photo_read on storage.objects for select to anon,authenticated using(bucket_id='inspector-photos' and (split_part(name,'/',1)=auth.uid()::text or public.can_read_inspector_photo(name)));
create or replace function public.can_upload_inspector_photo(object_path text) returns boolean
language sql stable security definer set search_path='' as $$
select split_part(object_path,'/',1)=auth.uid()::text and exists(select 1 from public.profiles where id=auth.uid() and role='inspector');
$$;
revoke all on function public.can_upload_inspector_photo(text) from public,anon;
grant execute on function public.can_upload_inspector_photo(text) to authenticated;
drop policy if exists inspector_photo_upload on storage.objects;
create policy inspector_photo_upload on storage.objects for insert to authenticated with check(bucket_id='inspector-photos' and public.can_upload_inspector_photo(name));
create or replace function public.set_inspector_photo(object_path text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles where id=auth.uid() and role='inspector') then raise exception 'Inspector account required'; end if;
 if object_path is not null and (split_part(object_path,'/',1)<>auth.uid()::text or not exists(select 1 from storage.objects where bucket_id='inspector-photos' and name=object_path)) then raise exception 'Upload your own photo first'; end if;
 insert into public.inspector_listings(user_id,photo_path) values(auth.uid(),object_path) on conflict(user_id) do update set photo_path=excluded.photo_path;
end $$;
revoke all on function public.set_inspector_photo(text) from public,anon;
grant execute on function public.set_inspector_photo(text) to authenticated;

-- Bounded daily summaries only: no client identities, addresses, appointment IDs or notes.
-- Reuse the authoritative slot checker so working hours, time off, buffers and capacity agree.
create or replace function public.public_inspector_calendar(inspector uuid,first_day date)
returns table(day date,status text)
language plpgsql stable security definer set search_path='' as $$
declare d jsonb; zone text; local_today date; finish date; hours jsonb; opening timestamptz; candidate timestamptz; closing timestamptz; has_opening boolean; occupied boolean;
begin
 select p.data into d from public.inspector_profiles p join public.inspector_listings l on l.user_id=p.user_id join public.profiles a on a.id=p.user_id and a.role='inspector' where p.user_id=inspector and p.status='complete' and l.published;
 if d is null then return; end if;
 zone:=coalesce(d->>'timezone','America/Toronto');local_today:=(now() at time zone zone)::date;
 if first_day is null or first_day<date_trunc('month',local_today)::date or first_day>local_today+365 then raise exception 'Choose a month within the next year'; end if;
 finish:=(date_trunc('month',first_day)+interval '1 month - 1 day')::date;
 for day in select generate_series(first_day::timestamp,finish::timestamp,interval '1 day')::date loop
  status:='unavailable';
  hours:=d->'schedule'->(array['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'])[extract(dow from day)::integer+1];
  if day>=local_today and day<=local_today+365 and d->>'availability'='accepting' and coalesce((hours->>'enabled')::boolean,false)
   and not exists(select 1 from jsonb_array_elements(coalesce(d->'blockedDates','[]')) x where day between (x->>'from')::date and (x->>'to')::date) then
   opening:=(day+(hours->>'start')::time) at time zone zone; closing:=(day+(hours->>'end')::time) at time zone zone;
   has_opening:=false;
   for candidate in
    select v from (
      select opening as v
      union select date_trunc('minute',now())+interval '1 minute'
      union select r.ends_at+make_interval(mins=>least(480,greatest(0,coalesce(nullif(d->>'buffer','')::integer,60))))
      from public.inspection_requests r where r.inspector_id=inspector and (r.status in('confirmed','in_progress') or (r.status='proposed' and r.prior_status='confirmed')) and r.ends_at>=opening-interval '8 hours' and r.ends_at<closing
    ) candidates where v>=opening and v>now() and v+interval '30 minutes'<=closing order by v
   loop
     begin
      perform public.check_inspection_slot(inspector,candidate,candidate+interval '30 minutes',null);
      has_opening:=true;exit;
     exception when raise_exception then null;
     end;
   end loop;
   select exists(select 1 from public.inspection_requests r where r.inspector_id=inspector and (r.status in('confirmed','in_progress') or (r.status='proposed' and r.prior_status='confirmed')) and (r.starts_at at time zone zone)::date=day) into occupied;
   status:=case when has_opening and occupied then 'limited' when has_opening then 'available' when occupied then 'booked' else 'unavailable' end;
  end if;
  return next;
 end loop;
end $$;
revoke all on function public.public_inspector_calendar(uuid,date) from public;
grant execute on function public.public_inspector_calendar(uuid,date) to anon,authenticated;

-- Client supporting documents, shared only with participants in this request.
create table if not exists public.inspection_attachments(
 id uuid primary key,request_id uuid not null references public.inspection_requests(id),
 object_path text not null unique,label text not null check(length(label) between 1 and 120),
 file_name text not null check(length(file_name) between 1 and 240),
 mime_type text not null check(mime_type in('application/pdf','image/jpeg','image/png','image/webp')),
 size_bytes integer not null check(size_bytes between 1 and 10485760),created_at timestamptz not null default now()
);
alter table public.inspection_attachments enable row level security;
revoke all on public.inspection_attachments from anon,authenticated;
grant select on public.inspection_attachments to authenticated;
drop policy if exists attachment_participant_read on public.inspection_attachments;
create policy attachment_participant_read on public.inspection_attachments for select to authenticated using(exists(select 1 from public.inspection_requests r where r.id=request_id and auth.uid() in(r.client_id,r.inspector_id)));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('inspection-attachments','inspection-attachments',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;
create or replace function public.can_upload_inspection_attachment(object_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.inspection_requests r where r.id::text=split_part(object_path,'/',1) and r.client_id=auth.uid() and r.status in('requested','proposed','confirmed','in_progress') and (select count(*) from public.inspection_attachments a where a.request_id=r.id)<20);
$$;
revoke all on function public.can_upload_inspection_attachment(text) from public,anon;
grant execute on function public.can_upload_inspection_attachment(text) to authenticated;
drop policy if exists attachment_upload on storage.objects;
create policy attachment_upload on storage.objects for insert to authenticated with check(bucket_id='inspection-attachments' and public.can_upload_inspection_attachment(name));
drop policy if exists attachment_file_read on storage.objects;
create policy attachment_file_read on storage.objects for select to authenticated using(bucket_id='inspection-attachments' and exists(select 1 from public.inspection_attachments a where a.object_path=name));
create or replace function public.add_inspection_attachment(request_id uuid,attachment_id uuid,object_path text,file_label text,original_name text,content_type text,byte_size integer)
returns public.inspection_attachments language plpgsql security definer set search_path='' as $$
declare r public.inspection_requests; a public.inspection_attachments;
begin
 select * into r from public.inspection_requests where id=request_id and client_id=auth.uid() for update;
 if not found then raise exception 'Client request unavailable'; end if;
 select * into a from public.inspection_attachments where id=attachment_id;
 if found then
  if a.request_id=r.id and a.object_path=object_path and a.label=file_label and a.file_name=original_name and a.mime_type=content_type and a.size_bytes=byte_size then return a;end if;
  raise exception 'Attachment already registered with different details';
 end if;
 if r.status not in('requested','proposed','confirmed','in_progress') then raise exception 'This request no longer accepts files';end if;
 if (select count(*) from public.inspection_attachments existing_file where existing_file.request_id=r.id)>=20 then raise exception 'A request can hold up to 20 files';end if;
 if split_part(object_path,'/',1)<>r.id::text or split_part(split_part(object_path,'/',2),'.',1)<>attachment_id::text or not exists(select 1 from storage.objects o where o.bucket_id='inspection-attachments' and o.name=object_path) then raise exception 'Upload this file to your request first';end if;
 insert into public.inspection_attachments(id,request_id,object_path,label,file_name,mime_type,size_bytes) values(attachment_id,r.id,object_path,trim(file_label),original_name,content_type,byte_size) returning * into a;
 insert into public.inspection_events(request_id,actor_id,action,note) values(r.id,auth.uid(),'file_added','Client added: '||a.label);
 return a;
end $$;
revoke all on function public.add_inspection_attachment(uuid,uuid,text,text,text,text,integer) from public,anon;
grant execute on function public.add_inspection_attachment(uuid,uuid,text,text,text,text,integer) to authenticated;

create table if not exists public.inspection_questions(
 id uuid primary key,request_id uuid not null references public.inspection_requests(id),
 question text not null check(length(question) between 3 and 2000),answer text,
 resolved boolean not null default false,created_at timestamptz not null default now(),answered_at timestamptz,
 check(answer is null or length(answer) between 1 and 4000)
);
alter table public.inspection_questions enable row level security;
revoke all on public.inspection_questions from anon,authenticated;
grant select on public.inspection_questions to authenticated;
drop policy if exists question_participant_read on public.inspection_questions;
create policy question_participant_read on public.inspection_questions for select to authenticated using(exists(select 1 from public.inspection_requests r where r.id=request_id and auth.uid() in(r.client_id,r.inspector_id)));
create or replace function public.inspection_information(request_id uuid,question_id uuid,operation text,body text default '')
returns public.inspection_questions language plpgsql security definer set search_path='' as $$
declare r public.inspection_requests;q public.inspection_questions;
begin
 select * into r from public.inspection_requests where id=request_id and auth.uid() in(client_id,inspector_id) for update;
 if not found then raise exception 'Request unavailable';end if;
 if r.status in('cancelled','declined','completed') then raise exception 'This request is closed';end if;
 select * into q from public.inspection_questions where id=question_id and inspection_questions.request_id=r.id for update;
 if operation='ask' then
  if auth.uid()<>r.inspector_id then raise exception 'Only the inspector can request details';end if;
  if found then if q.question=trim(body) then return q;end if;raise exception 'Question already exists';end if;
  if (select count(*) from public.inspection_questions x where x.request_id=r.id and not x.resolved)>=20 then raise exception 'Resolve earlier questions before adding more';end if;
  insert into public.inspection_questions(id,request_id,question) values(question_id,r.id,trim(body)) returning * into q;
 elsif operation='reply' then
  if auth.uid()<>r.client_id or q.id is null then raise exception 'Only this client can answer this question';end if;
  if q.answer is not null then raise exception 'Already answered. Use the conversation for further updates';end if;
  update public.inspection_questions set answer=trim(body),answered_at=now() where id=q.id returning * into q;
 elsif operation='resolve' then
  if auth.uid()<>r.inspector_id or q.id is null then raise exception 'Only this inspector can resolve the question';end if;
  if q.resolved then return q;end if;
  update public.inspection_questions set resolved=true where id=q.id returning * into q;
 else raise exception 'Unknown information action';end if;
 insert into public.inspection_events(request_id,actor_id,action,note) values(r.id,auth.uid(),'information_'||operation,case when operation='resolve' then 'Additional information reviewed.' else trim(body) end);
 return q;
end $$;
revoke all on function public.inspection_information(uuid,uuid,text,text) from public,anon;
grant execute on function public.inspection_information(uuid,uuid,text,text) to authenticated;

alter table public.inspection_requests add column if not exists started_at timestamptz;
alter table public.inspection_requests add column if not exists start_checklist jsonb;
create or replace function public.start_inspection(request_id uuid,expected_version integer,checklist jsonb)
returns public.inspection_requests language plpgsql security definer set search_path='' as $$
declare r public.inspection_requests; who uuid:=auth.uid(); inspector uuid; outside_window boolean;
begin
 select inspector_id into inspector from public.inspection_requests where id=request_id and inspector_id=who;
 if inspector is null then raise exception 'Only the assigned inspector can start this inspection';end if;
 perform pg_advisory_xact_lock(hashtextextended(inspector::text,0));
 select * into r from public.inspection_requests where id=request_id for update;
 if r.version is distinct from expected_version then raise exception 'This inspection changed. Refresh before starting';end if;
 if r.status<>'confirmed' then raise exception 'Only a confirmed inspection can be started';end if;
 if checklist is null or jsonb_typeof(checklist)<>'object' or not (checklist @> '{"access":true,"ready":true,"equipment":true}'::jsonb) then raise exception 'Confirm all three readiness checks before starting';end if;
 outside_window:=now()<r.starts_at or now()>r.ends_at or now()>r.starts_at+interval '30 minutes';
 if outside_window and not (checklist @> '{"outsideAcknowledged":true}'::jsonb) then raise exception 'Acknowledge that you are starting outside the scheduled window';end if;
 update public.inspection_requests set status='in_progress',started_at=now(),start_checklist=jsonb_build_object('access',true,'ready',true,'equipment',true,'outsideAcknowledged',outside_window),version=version+1,updated_at=now() where id=r.id returning * into r;
 insert into public.inspection_events(request_id,actor_id,action,note) values(r.id,who,'start',case when outside_window then 'Inspection started outside the scheduled window. Inspector confirmed property access, readiness and equipment, and acknowledged the timing difference.' else 'Inspection started. Inspector confirmed property access, readiness and equipment.' end);
 return r;
end $$;
revoke all on function public.start_inspection(uuid,integer,jsonb) from public,anon;
grant execute on function public.start_inspection(uuid,integer,jsonb) to authenticated;

commit;