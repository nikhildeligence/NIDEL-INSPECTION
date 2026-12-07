-- NIDEL email alerts. Run after 01-bookings.sql, 03-report-numbers.sql, 04-professional-reports.sql
-- and 05-client-review.sql. Safe to run again.
--
-- Every booking step already writes a line in inspection_events (Messages & activity). A trigger on
-- that table turns each line into email alerts for the people who need to know, and saves them in
-- public.email_alerts (the alert list). Each new alert is passed to the n8n workflow
-- "NiDel alert emails", which builds the email, sends it with Resend and reports back.
--
-- Before running this file in Supabase:
--   1. Database -> Extensions: turn on pg_net and pg_cron.
--   2. Vault (Project Settings -> Vault, or Integrations -> Vault): add two secrets
--        nidel_alerts_url     the n8n webhook Production URL, e.g. https://your-n8n.example.com/webhook/nidel-alerts
--        nidel_alerts_secret  a long random text; the same text goes in n8n (see the workflow's README)
-- Without them, alerts are still saved in the list and go out once both are set.
--
-- Rules:
--   * The person who did a step is not alerted about it (the booking confirmation goes to both).
--   * Each person can switch off four groups: bookings, reports, messages, reminders.
--   * Message alerts are grouped: at most one per inspection and person every 15 minutes.
--   * Nothing here can stop a booking step: if an alert can't be saved, the step still goes ahead.
--   * Unsent alerts are tried again (about 2, 5, 30 and 120 minutes apart), then marked failed.
--   * A reminder goes to both people at 10 a.m. the day before a confirmed inspection
--     (in the inspection's time zone).

do $$ begin
 create extension if not exists pg_net with schema extensions;
exception when others then raise notice 'pg_net is not available here: alerts are saved but not sent.';
end $$;

-- Each person's choices. No row = everything on.
create table if not exists public.notification_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  bookings boolean not null default true,
  reports boolean not null default true,
  messages boolean not null default true,
  reminders boolean not null default true,
  -- Used in the "turn off" link of every email, so it works without logging in.
  unsubscribe_token uuid not null default gen_random_uuid() unique,
  updated_at timestamptz not null default now()
);
alter table public.notification_settings enable row level security;
revoke all on public.notification_settings from anon, authenticated;

-- The alert list. Only the functions below read or write it.
create table if not exists public.email_alerts (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.inspection_requests(id) on delete cascade,
  event_id bigint references public.inspection_events(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  alert_group text not null check(alert_group in('bookings','reports','messages','reminders')),
  email text not null,
  payload jsonb not null,
  status text not null default 'waiting' check(status in('waiting','sent','failed')),
  attempts integer not null default 0,
  next_try_at timestamptz not null default now(),
  last_error text,
  provider_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique(event_id,recipient_id)
);
create unique index if not exists email_alerts_one_reminder on public.email_alerts(request_id,recipient_id) where kind='reminder';
create index if not exists email_alerts_waiting on public.email_alerts(next_try_at) where status='waiting';
create index if not exists email_alerts_grouping on public.email_alerts(request_id,recipient_id,kind,created_at);
alter table public.email_alerts enable row level security;
revoke all on public.email_alerts from anon, authenticated;

-- The settings row for one person (created with everything on when missing).
create or replace function public.alert_settings_for(person uuid) returns public.notification_settings
language plpgsql security definer set search_path='' as $$
declare s public.notification_settings;
begin
 insert into public.notification_settings(user_id) values(person) on conflict(user_id) do nothing;
 select * into s from public.notification_settings where user_id=person;
 return s;
end $$;
revoke all on function public.alert_settings_for(uuid) from public,anon,authenticated;

-- Saves one alert for one person, if they want it and have an email address.
create or replace function public.queue_email_alert(r public.inspection_requests, from_event bigint, person uuid, alert_kind text, grp text, extra jsonb default '{}')
returns void language plpgsql security definer set search_path='' as $$
declare s public.notification_settings; address text; wanted boolean; to_client boolean:=person=r.client_id; data jsonb:=to_jsonb(r);
begin
 if person is null then return; end if;
 s:=public.alert_settings_for(person);
 wanted:=case grp when 'bookings' then s.bookings when 'reports' then s.reports when 'messages' then s.messages else s.reminders end;
 if not wanted then return; end if;
 select u.email into address from auth.users u where u.id=person;
 if coalesce(trim(address),'')='' then return; end if;
 -- Messages and added details: at most one email per inspection and person every 15 minutes.
 if alert_kind in('message','details_added') and exists(
   select 1 from public.email_alerts a where a.request_id=r.id and a.recipient_id=person and a.kind=alert_kind and a.created_at>now()-interval '15 minutes') then return; end if;
 insert into public.email_alerts(request_id,event_id,recipient_id,kind,alert_group,email,payload)
 values(r.id,from_event,person,alert_kind,grp,trim(address),jsonb_build_object(
   'role',case when to_client then 'client' else 'inspector' end,
   'name',split_part(trim(case when to_client then r.client_name else r.inspector_name end),' ',1),
   'otherName',case when to_client then r.inspector_name else r.client_name end,
   'address',coalesce(r.details->>'address',''),
   'city',concat_ws(', ',nullif(r.details->>'city',''),nullif(r.details->>'province','')),
   'startsAt',r.starts_at,'endsAt',r.ends_at,'timezone',r.timezone,
   'reportNumber',data->>'report_number',
   'path',case when to_client then '/client/inspections/' else '/inspector/inspections/' end||r.id,
   'turnOffPath','/alerts?t='||s.unsubscribe_token||'&g='||grp
 )||coalesce(extra,'{}'))
 on conflict do nothing;
end $$;
revoke all on function public.queue_email_alert(public.inspection_requests,bigint,uuid,text,text,jsonb) from public,anon,authenticated;

-- Turns one Messages & activity line into alerts (see the table in the Point 3 plan).
create or replace function public.queue_email_alerts() returns trigger
language plpgsql security definer set search_path='' as $$
declare r public.inspection_requests; other uuid;
begin
 select * into r from public.inspection_requests where id=new.request_id;
 if r.id is null then return new; end if;
 other:=case when new.actor_id=r.client_id then r.inspector_id else r.client_id end;
 case new.action
  when 'requested' then perform public.queue_email_alert(r,new.id,r.inspector_id,'request_new','bookings');
  when 'propose' then perform public.queue_email_alert(r,new.id,other,'proposal','bookings',jsonb_build_object(
    'proposedStart',r.proposal->>'starts_at','proposedEnd',r.proposal->>'ends_at','price',r.proposal->'price'));
  when 'approve' then
    perform public.queue_email_alert(r,new.id,r.client_id,'confirmed','bookings',jsonb_build_object('price',r.price));
    perform public.queue_email_alert(r,new.id,r.inspector_id,'confirmed','bookings',jsonb_build_object('price',r.price));
  when 'reject_proposal' then perform public.queue_email_alert(r,new.id,other,'proposal_declined','bookings');
  when 'withdraw_proposal' then perform public.queue_email_alert(r,new.id,other,'proposal_withdrawn','bookings');
  when 'decline' then perform public.queue_email_alert(r,new.id,r.client_id,'declined','bookings',jsonb_build_object('reason',left(new.note,300)));
  when 'cancel' then perform public.queue_email_alert(r,new.id,other,'cancelled','bookings',jsonb_build_object('reason',left(new.note,300)));
  when 'start' then perform public.queue_email_alert(r,new.id,r.client_id,'started','bookings');
  when 'report_delivered','professional_report_delivered' then
    perform public.queue_email_alert(r,new.id,r.client_id,'report_ready','reports',jsonb_build_object(
      'report',case when new.action like 'professional%' then 'professional' else 'basic' end));
  when 'report_replaced','professional_report_replaced','report_removed','professional_report_removed' then
    perform public.queue_email_alert(r,new.id,r.client_id,'report_updated','reports',jsonb_build_object(
      'report',case when new.action like 'professional%' then 'professional' else 'basic' end,
      'removed',new.action like '%removed'));
  when 'message' then perform public.queue_email_alert(r,new.id,other,'message','messages');
  when 'question' then perform public.queue_email_alert(r,new.id,r.inspector_id,'question','messages');
  when 'client_done' then perform public.queue_email_alert(r,new.id,r.inspector_id,'all_done','bookings');
  when 'information_ask' then perform public.queue_email_alert(r,new.id,r.client_id,'details_needed','messages');
  when 'information_reply' then perform public.queue_email_alert(r,new.id,r.inspector_id,'details_added','messages');
  when 'file_added' then
    -- Files sent with a new request are part of that request's email.
    if r.status<>'requested' or r.created_at<now()-interval '10 minutes' then
      perform public.queue_email_alert(r,new.id,r.inspector_id,'details_added','messages');
    end if;
  else null;
 end case;
 return new;
exception when others then
 raise warning 'NiDel email alert skipped for event %: %',new.id,sqlerrm;
 return new;
end $$;
revoke all on function public.queue_email_alerts() from public,anon,authenticated;
drop trigger if exists inspection_events_email_alerts on public.inspection_events;
create trigger inspection_events_email_alerts after insert on public.inspection_events
 for each row execute function public.queue_email_alerts();

-- One secret from Supabase Vault (null when Vault or the secret is missing).
create or replace function public.email_alert_secret(secret_name text) returns text
language plpgsql security definer set search_path='' as $$
declare v text;
begin
 if to_regclass('vault.decrypted_secrets') is null then return null; end if;
 execute 'select decrypted_secret from vault.decrypted_secrets where name=$1 limit 1' into v using secret_name;
 return nullif(trim(v),'');
end $$;
revoke all on function public.email_alert_secret(text) from public,anon,authenticated;

-- Hands one waiting alert to n8n. Returns false when sending isn't set up yet (the alert stays waiting).
create or replace function public.send_email_alert(alert_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare a public.email_alerts; url text:=public.email_alert_secret('nidel_alerts_url'); secret text:=public.email_alert_secret('nidel_alerts_secret');
begin
 if url is null or secret is null or not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='net' and p.proname='http_post') then return false; end if;
 update public.email_alerts set attempts=attempts+1,
   next_try_at=now()+case attempts when 0 then interval '2 minutes' when 1 then interval '5 minutes' when 2 then interval '30 minutes' else interval '2 hours' end
 where id=alert_id and status='waiting' returning * into a;
 if a.id is null then return false; end if;
 execute 'select net.http_post(url=>$1,body=>$2,headers=>$3,timeout_milliseconds=>10000)'
 using url,
   jsonb_build_object('id',a.id,'to',a.email,'kind',a.kind,'group',a.alert_group,'data',a.payload),
   jsonb_build_object('Content-Type','application/json','x-nidel-alerts-secret',secret);
 return true;
exception when others then
 raise warning 'NiDel email alert % not handed to n8n: %',alert_id,sqlerrm;
 return false;
end $$;
revoke all on function public.send_email_alert(uuid) from public,anon,authenticated;

-- Each new alert is handed to n8n straight away (after the booking step is saved).
create or replace function public.send_new_email_alert() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform public.send_email_alert(new.id);
 return new;
end $$;
revoke all on function public.send_new_email_alert() from public,anon,authenticated;
drop trigger if exists email_alerts_send on public.email_alerts;
create trigger email_alerts_send after insert on public.email_alerts
 for each row execute function public.send_new_email_alert();

-- Every 5 minutes (pg_cron): tries waiting alerts again; gives up after 5 tries or 2 days.
create or replace function public.retry_email_alerts() returns integer
language plpgsql security definer set search_path='' as $$
declare a record; tried integer:=0;
begin
 update public.email_alerts set status='failed',last_error=coalesce(last_error,'No answer from the sending service')
 where status='waiting' and next_try_at<=now() and (attempts>=5 or created_at<now()-interval '2 days');
 for a in select id from public.email_alerts where status='waiting' and next_try_at<=now() order by created_at limit 100 loop
   if public.send_email_alert(a.id) then tried:=tried+1; end if;
 end loop;
 return tried;
end $$;
revoke all on function public.retry_email_alerts() from public,anon,authenticated;

-- Every hour (pg_cron): reminders at 10 a.m. the day before, in each inspection's time zone.
create or replace function public.queue_email_reminders(moment timestamptz default now()) returns integer
language plpgsql security definer set search_path='' as $$
declare r public.inspection_requests; queued integer:=0;
begin
 for r in select * from public.inspection_requests where status='confirmed' and starts_at>moment and starts_at<moment+interval '2 days' loop
   begin
     if extract(hour from moment at time zone r.timezone)=10 and (r.starts_at at time zone r.timezone)::date=(moment at time zone r.timezone)::date+1 then
       perform public.queue_email_alert(r,null,r.client_id,'reminder','reminders');
       perform public.queue_email_alert(r,null,r.inspector_id,'reminder','reminders');
       queued:=queued+1;
     end if;
   exception when others then raise warning 'NiDel reminder skipped for %: %',r.id,sqlerrm;
   end;
 end loop;
 return queued;
end $$;
revoke all on function public.queue_email_reminders(timestamptz) from public,anon,authenticated;

-- n8n reports back after each send. It must send the shared secret in the
-- x-nidel-alerts-secret header (n8n's "NiDel alerts secret" credential).
create or replace function public.email_alert_result(alert_id uuid, delivered boolean, provider_id text default null, error text default null, give_up boolean default false)
returns text language plpgsql security definer set search_path='' as $$
declare expected text:=public.email_alert_secret('nidel_alerts_secret'); given text;
begin
 begin given:=current_setting('request.headers',true)::json->>'x-nidel-alerts-secret';
 exception when others then given:=null; end;
 if expected is null or given is distinct from expected then raise exception 'Not allowed'; end if;
 if delivered then
   update public.email_alerts set status='sent',sent_at=coalesce(sent_at,now()),provider_id=left(email_alert_result.provider_id,200),last_error=null
   where id=alert_id and status<>'sent';
   return 'sent';
 end if;
 update public.email_alerts set last_error=left(coalesce(error,'Not sent'),500),
   status=case when give_up or attempts>=5 then 'failed' else status end
 where id=alert_id and status='waiting';
 return case when give_up then 'failed' else 'will retry' end;
end $$;
revoke all on function public.email_alert_result(uuid,boolean,text,text,boolean) from public,authenticated;
grant execute on function public.email_alert_result(uuid,boolean,text,text,boolean) to anon;

-- The signed-in person's settings (Notifications page).
create or replace function public.my_email_alerts() returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.notification_settings;
begin
 if auth.uid() is null then raise exception 'Sign in to continue'; end if;
 if not exists(select 1 from public.profiles where id=auth.uid()) then raise exception 'Account not found'; end if;
 s:=public.alert_settings_for(auth.uid());
 return jsonb_build_object('bookings',s.bookings,'reports',s.reports,'messages',s.messages,'reminders',s.reminders);
end $$;
revoke all on function public.my_email_alerts() from public,anon;
grant execute on function public.my_email_alerts() to authenticated;

create or replace function public.save_email_alerts(bookings boolean, reports boolean, messages boolean, reminders boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in to continue'; end if;
 if bookings is null or reports is null or messages is null or reminders is null then raise exception 'Choose on or off for each kind of email'; end if;
 perform public.alert_settings_for(auth.uid());
 update public.notification_settings s set bookings=save_email_alerts.bookings,reports=save_email_alerts.reports,
   messages=save_email_alerts.messages,reminders=save_email_alerts.reminders,updated_at=now()
 where s.user_id=auth.uid();
 return public.my_email_alerts();
end $$;
revoke all on function public.save_email_alerts(boolean,boolean,boolean,boolean) from public,anon;
grant execute on function public.save_email_alerts(boolean,boolean,boolean,boolean) to authenticated;

-- The "turn off" link in every email (no login needed). Shows the current choices...
create or replace function public.email_alerts_by_link(token uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.notification_settings;
begin
 select * into s from public.notification_settings where unsubscribe_token=token;
 if s.user_id is null then raise exception 'This link is not valid. Turn emails off in your Notifications settings instead'; end if;
 return jsonb_build_object('bookings',s.bookings,'reports',s.reports,'messages',s.messages,'reminders',s.reminders);
end $$;
revoke all on function public.email_alerts_by_link(uuid) from public;
grant execute on function public.email_alerts_by_link(uuid) to anon,authenticated;

-- ...and turns one group off when the person presses the button.
create or replace function public.turn_off_email_alerts(token uuid, alert_group text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare found_user uuid;
begin
 if alert_group not in('bookings','reports','messages','reminders') then raise exception 'Choose which emails to turn off'; end if;
 update public.notification_settings s set
   bookings=case when alert_group='bookings' then false else s.bookings end,
   reports=case when alert_group='reports' then false else s.reports end,
   messages=case when alert_group='messages' then false else s.messages end,
   reminders=case when alert_group='reminders' then false else s.reminders end,
   updated_at=now()
 where s.unsubscribe_token=token returning s.user_id into found_user;
 if found_user is null then raise exception 'This link is not valid. Turn emails off in your Notifications settings instead'; end if;
 return public.email_alerts_by_link(token);
end $$;
revoke all on function public.turn_off_email_alerts(uuid,text) from public;
grant execute on function public.turn_off_email_alerts(uuid,text) to anon,authenticated;

-- Timers (needs pg_cron). Running this file again keeps one copy of each job.
do $$ begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
   perform cron.schedule('nidel-email-alerts-retry','*/5 * * * *','select public.retry_email_alerts()');
   perform cron.schedule('nidel-email-reminders','5 * * * *','select public.queue_email_reminders()');
 else
   raise notice 'pg_cron is not on: turn it on (Database -> Extensions) and run this file again for retries and reminders.';
 end if;
end $$;
