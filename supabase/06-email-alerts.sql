-- NIDEL email alerts. Run after 01-bookings.sql, 03-report-numbers.sql, 04-professional-reports.sql
-- and 05-client-review.sql. Safe to run again.
--
-- Every booking step already writes a line in inspection_events (Messages & activity). A trigger on
-- that table turns each line into email alerts for the people who need to know and saves them in
-- public.email_alerts (the alert list). Supabase then builds each email and sends it with Resend
-- itself (through pg_net), so nothing else has to be online.
--
-- Setup in Supabase (once):
--   1. Database -> Extensions: turn on pg_net and pg_cron.
--   2. Integrations -> Vault -> Add new secret: name nidel_resend_key, secret = your Resend API key.
--      (Keep the key out of the SQL Editor, the website and GitHub.)
--   3. SQL Editor: run this file.
--   4. SQL Editor: save the email details (needed in every email by Canada's anti-spam law):
--        select public.setup_email_alerts(
--          site_url        => 'https://nidel-phi.vercel.app',
--          from_address    => 'NiDel Inspect <onboarding@resend.dev>',
--          mailing_address => 'Your business mailing address',
--          contact_email   => 'Your contact email'
--        );
--   5. Send yourself a test:   select public.send_test_email('you@example.com');
--      See the latest results: select created_at, kind, email, status, last_error
--                                from public.email_alerts order by created_at desc limit 10;
-- With onboarding@resend.dev, Resend only delivers to the email you signed up to Resend with.
-- To email everyone, verify your own domain in Resend and run step 4 again with an address on it.
--
-- Rules:
--   * The person who did a step is not alerted about it (the booking confirmation goes to both).
--   * Each person can switch off four groups: bookings, reports, messages, reminders.
--   * Message alerts are grouped: at most one per inspection and person every 15 minutes.
--   * Nothing here can stop a booking step: if an alert can't be saved or sent, the step still goes ahead.
--   * Unsent alerts are tried again (about 2, 5, 30 and 120 minutes apart), then marked failed.
--     Resend gets the same Idempotency-Key each time, so a retry never sends an email twice.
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
  request_id uuid references public.inspection_requests(id) on delete cascade,
  event_id bigint references public.inspection_events(id) on delete cascade,
  recipient_id uuid references public.profiles(id) on delete cascade,
  kind text not null,
  alert_group text not null check(alert_group in('bookings','reports','messages','reminders')),
  email text not null,
  payload jsonb not null,
  status text not null default 'waiting' check(status in('waiting','sent','failed')),
  attempts integer not null default 0,
  next_try_at timestamptz not null default now(),
  last_error text,
  provider_id text,
  -- The pg_net request waiting for Resend's answer, and when it was made.
  send_request_id bigint,
  send_started_at timestamptz,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique(event_id,recipient_id),
  -- Only test emails (send_test_email) have no inspection or person.
  constraint email_alerts_real_or_test check(payload ? 'test' or (request_id is not null and recipient_id is not null))
);
alter table public.email_alerts add column if not exists send_request_id bigint;
alter table public.email_alerts add column if not exists send_started_at timestamptz;
alter table public.email_alerts alter column request_id drop not null;
alter table public.email_alerts alter column recipient_id drop not null;
create unique index if not exists email_alerts_one_reminder on public.email_alerts(request_id,recipient_id) where kind='reminder';
create index if not exists email_alerts_waiting on public.email_alerts(next_try_at) where status='waiting';
create index if not exists email_alerts_grouping on public.email_alerts(request_id,recipient_id,kind,created_at);
alter table public.email_alerts enable row level security;
revoke all on public.email_alerts from anon, authenticated;

-- The email details from setup step 4 (one row). The Resend key is in Vault, not here.
create table if not exists public.email_alert_config (
  id boolean primary key default true check(id),
  site_url text not null,
  from_address text not null,
  business_name text not null default 'NiDel Inspect',
  mailing_address text not null,
  contact_email text not null,
  updated_at timestamptz not null default now()
);
alter table public.email_alert_config enable row level security;
revoke all on public.email_alert_config from anon, authenticated;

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

-- Text from the database is shown as text in the email, never as HTML.
create or replace function public.email_alert_escape(v text) returns text
language sql immutable set search_path='' as $$
 select replace(replace(replace(replace(replace(coalesce(v,''),'&','&amp;'),'<','&lt;'),'>','&gt;'),'"','&quot;'),'''','&#39;')
$$;
revoke all on function public.email_alert_escape(text) from public,anon,authenticated;

-- A date and time in the inspection's time zone, e.g. "Wed, Dec 16, 2026, 10:00 a.m." (or only "10:00 a.m.").
create or replace function public.email_alert_when(instant text, zone text, date_too boolean default true) returns text
language plpgsql stable set search_path='' as $$
declare t timestamptz;
begin
 if coalesce(instant,'')='' then return ''; end if;
 begin t:=instant::timestamptz; exception when others then return ''; end;
 begin
   return to_char(t at time zone coalesce(nullif(zone,''),'America/Toronto'),
     case when date_too then 'Dy, Mon FMDD, YYYY, FMHH12:MI a.m.' else 'FMHH12:MI a.m.' end);
 exception when others then
   return case when date_too then to_char(t at time zone 'UTC','Dy, DD Mon YYYY HH24:MI:SS "GMT"') else '' end;
 end;
end $$;
revoke all on function public.email_alert_when(text,text,boolean) from public,anon,authenticated;

-- A fee in dollars, e.g. "$1,250.00" ('' when there is none).
create or replace function public.email_alert_money(v text) returns text
language plpgsql immutable set search_path='' as $$
declare n numeric;
begin
 if coalesce(trim(v),'')='' then return ''; end if;
 begin n:=v::numeric; exception when others then return ''; end;
 return case when n<0 then '-' else '' end||'$'||to_char(abs(n),'FM999,999,999,990.00');
end $$;
revoke all on function public.email_alert_money(text) from public,anon,authenticated;

-- Builds the email for one alert: what Resend gets (from, to, subject, html, text...).
-- Returns null for an unknown kind of alert.
create or replace function public.email_alert_message(a public.email_alerts, cfg public.email_alert_config) returns jsonb
language plpgsql stable set search_path='' as $$
declare
 d jsonb:=coalesce(a.payload,'{}');
 to_client boolean:=d->>'role'='client';
 other text; place text; at_time text; report text; fee text; reason text;
 subject text; heading text; button_text text; lines text[];
 group_name text; site text; button_link text; turn_off text; brand text; footer text;
 details text[]:='{}'; detail_html text:=''; detail_text text:=''; line_html text:=''; html text; body text; i integer;
begin
 other:=coalesce(nullif(d->>'otherName',''),case when to_client then 'Your inspector' else 'Your client' end);
 place:=coalesce(nullif(d->>'address',''),'the property');
 at_time:=public.email_alert_when(d->>'startsAt',d->>'timezone');
 report:=case when d->>'report'='professional' then 'professional' else 'basic' end;
 fee:=public.email_alert_money(d->>'price');
 reason:=case when coalesce(d->>'reason','')<>'' then 'Reason: '||(d->>'reason') else '' end;

 -- One entry per alert kind: subject, heading, sentences and button.
 case a.kind
  when 'request_new' then
   subject:='New inspection request: '||place; heading:='You have a new inspection request';
   lines:=array[other||' asked for an inspection at '||place||case when at_time<>'' then ' on '||at_time else '' end||'.',
     'Review the request, then propose a time and fee.'];
   button_text:='Review the request';
  when 'proposal' then
   subject:=other||' proposed a time and fee'; heading:='A new proposal is waiting for you';
   lines:=array[other||' proposed '||coalesce(nullif(public.email_alert_when(d->>'proposedStart',d->>'timezone'),''),'a new time')
       ||' for the inspection at '||place||case when fee<>'' then ', total '||fee else '' end||'.',
     'Accept or decline it in NiDel. The appointment is reserved only after it is accepted.'];
   button_text:='Review the proposal';
  when 'confirmed' then
   subject:='Inspection confirmed: '||coalesce(nullif(at_time,''),place); heading:='Your inspection is confirmed';
   lines:=array[case when to_client then 'Your inspection at '||place||' with '||other||' is confirmed for '||at_time||'.'
       else other||' accepted. The inspection at '||place||' is confirmed for '||at_time||'.' end,
     case when fee<>'' then 'Total fee: '||fee||'. Payment is arranged directly with the inspector.' else '' end];
   button_text:='Open the inspection';
  when 'proposal_declined' then
   subject:=other||' declined the proposal'; heading:='Your proposal was declined';
   lines:=array[other||' declined the proposed time and fee for '||place||'.','You can send a new proposal in NiDel.'];
   button_text:='Open the inspection';
  when 'proposal_withdrawn' then
   subject:=other||' withdrew their proposal'; heading:='A proposal was withdrawn';
   lines:=array[other||' withdrew the proposal for '||place||'. Nothing else has changed.'];
   button_text:='Open the inspection';
  when 'declined' then
   subject:='Your inspection request was declined'; heading:='Your request was declined';
   lines:=array[other||' can''t take the inspection at '||place||'.',reason,'You can book another inspector in NiDel.'];
   button_text:='Open NiDel';
  when 'cancelled' then
   subject:='Inspection cancelled: '||place; heading:='An inspection was cancelled';
   lines:=array[other||' cancelled the inspection at '||place||case when at_time<>'' then ' on '||at_time else '' end||'.',reason];
   button_text:='Open the inspection';
  when 'started' then
   subject:='Your inspection has started'; heading:='Your inspection has started';
   lines:=array[other||' has started the inspection at '||place||'.','We''ll email you when the report is ready.'];
   button_text:='Open the inspection';
  when 'report_ready' then
   subject:='Your '||report||' inspection report is ready'; heading:='Your report is ready';
   lines:=array[other||' delivered the '||report||' report for '||place||'.',
     'Open it in NiDel. Reports are never sent by email, to keep them private.'];
   button_text:='Open your report';
  when 'report_updated' then
   subject:='Your inspection report was updated'; heading:='Your report was updated';
   lines:=array[case when d->>'removed'='true' then other||' removed the '||report||' report for '||place||'. A new version will follow.'
     else other||' replaced the '||report||' report for '||place||'. The new version is in NiDel.' end];
   button_text:='Open the inspection';
  when 'message' then
   subject:='New message from '||other; heading:='You have a new message';
   lines:=array[other||' sent you a message about the inspection at '||place||'.','Read and reply in NiDel.'];
   button_text:='Read the message';
  when 'question' then
   subject:=other||' has a question about the report'; heading:='Your client has a question';
   lines:=array[other||' asked a question about the report for '||place||'.','Reply in NiDel.'];
   button_text:='Reply to the client';
  when 'all_done' then
   subject:=other||' confirmed: all done'; heading:='The inspection is all done';
   lines:=array[other||' confirmed that everything is OK with the inspection at '||place||'.'];
   button_text:='Open the inspection';
  when 'details_needed' then
   subject:='Your inspector needs more details'; heading:='Your inspector needs more details';
   lines:=array[other||' asked for more details about '||place||'.','Reply or add files in NiDel.'];
   button_text:='Add the details';
  when 'details_added' then
   subject:=other||' added details'; heading:='New details from your client';
   lines:=array[other||' replied or added files for the inspection at '||place||'.'];
   button_text:='See the details';
  when 'reminder' then
   subject:='Reminder: inspection tomorrow at '||public.email_alert_when(d->>'startsAt',d->>'timezone',false);
   heading:='Your inspection is tomorrow';
   lines:=array[case when to_client then 'Your inspection at '||place||' with '||other||' is tomorrow, '||at_time||'.'
     else 'Your inspection at '||place||' for '||other||' is tomorrow, '||at_time||'.' end];
   button_text:='Open the inspection';
  else return null;
 end case;
 if d ? 'test' then subject:='Test: '||subject; end if;

 -- "10:00 a.m." at the end of a sentence needs no second full stop.
 select coalesce(array_agg(regexp_replace(l,'([ap]\.m\.)\.','\1','g') order by n),'{}') into lines
 from unnest(lines) with ordinality u(l,n) where coalesce(l,'')<>'';

 group_name:=case a.alert_group when 'bookings' then 'booking updates' when 'reports' then 'report updates'
   when 'messages' then 'message alerts' when 'reminders' then 'reminders' else 'these emails' end;
 site:=rtrim(cfg.site_url,'/');
 button_link:=site||case when left(coalesce(nullif(d->>'path',''),'/'),1)='/' then coalesce(nullif(d->>'path',''),'/') else '/'||(d->>'path') end;
 turn_off:=site||case when coalesce(d->>'turnOffPath','')='' then '/'
   when left(d->>'turnOffPath',1)='/' then d->>'turnOffPath' else '/'||(d->>'turnOffPath') end;
 brand:=coalesce(nullif(cfg.business_name,''),'NiDel Inspect');
 footer:=brand||' · '||coalesce(cfg.mailing_address,'')||' · '||coalesce(cfg.contact_email,'');

 -- The small box: property, appointment, the other person, report number (empty ones left out).
 details:=array[
   'Property',concat_ws(', ',nullif(d->>'address',''),nullif(d->>'city','')),
   'Appointment',at_time,
   case when to_client then 'Inspector' else 'Client' end,coalesce(d->>'otherName',''),
   'Report no.',coalesce(d->>'reportNumber','')];
 for i in 1..4 loop
   if details[i*2]<>'' then
     detail_html:=detail_html||'<tr><td style="padding:9px 14px;font-size:12px;color:#5c6b61;width:110px;vertical-align:top;">'
       ||public.email_alert_escape(details[i*2-1])||'</td><td style="padding:9px 14px;font-size:14px;color:#173c32;">'
       ||public.email_alert_escape(details[i*2])||'</td></tr>';
     detail_text:=detail_text||details[i*2-1]||': '||details[i*2]||chr(10);
   end if;
 end loop;
 for i in 1..coalesce(array_length(lines,1),0) loop
   line_html:=line_html||'<p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#2f4a3d;">'||public.email_alert_escape(lines[i])||'</p>';
 end loop;

 html:='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>'||public.email_alert_escape(subject)||'</title></head>'||chr(10)
  ||'<body style="margin:0;padding:0;background:#f3f5ef;font-family:Arial,Helvetica,sans-serif;color:#173c32;">'||chr(10)
  ||'<div style="display:none;max-height:0;overflow:hidden;">'||public.email_alert_escape(lines[1])||'</div>'||chr(10)
  ||'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f5ef;padding:24px 12px;"><tr><td align="center">'||chr(10)
  ||'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #dfe5d7;border-radius:12px;overflow:hidden;">'||chr(10)
  ||'<tr><td style="background:#163e32;padding:18px 28px;color:#d7eda8;font-size:16px;font-weight:bold;letter-spacing:2px;">NIDEL <span style="font-size:10px;letter-spacing:4px;">INSPECT</span></td></tr>'||chr(10)
  ||'<tr><td style="padding:28px 28px 8px;">'||chr(10)
  ||'<p style="margin:0 0 6px;font-size:14px;color:#5c6b61;">Hi '||public.email_alert_escape(coalesce(nullif(d->>'name',''),'there'))||',</p>'||chr(10)
  ||'<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#163e32;font-weight:bold;">'||public.email_alert_escape(heading)||'</h1>'||chr(10)
  ||line_html||chr(10)
  ||'</td></tr>'||chr(10)
  ||case when detail_html<>'' then '<tr><td style="padding:4px 28px 8px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5ea;border-radius:8px;">'||detail_html||'</table></td></tr>' else '' end||chr(10)
  ||'<tr><td style="padding:18px 28px 28px;"><a href="'||public.email_alert_escape(button_link)||'" style="display:inline-block;background:#163e32;color:#ffffff;text-decoration:none;font-size:15px;font-weight:bold;padding:13px 22px;border-radius:7px;">'||public.email_alert_escape(button_text)||'</a>'||chr(10)
  ||'<p style="margin:16px 0 0;font-size:12px;line-height:1.6;color:#5c6b61;">Please don''t reply to this email. Reply inside NiDel instead.</p></td></tr>'||chr(10)
  ||'</table>'||chr(10)
  ||'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;"><tr><td style="padding:16px 28px;font-size:11px;line-height:1.7;color:#5c6b61;text-align:center;">'||chr(10)
  ||'You get this email because you use '||public.email_alert_escape(brand)||' for an inspection. <a href="'||public.email_alert_escape(turn_off)||'" style="color:#3d5c45;">Turn off '||public.email_alert_escape(group_name)||'</a>.<br>'||chr(10)
  ||public.email_alert_escape(footer)||chr(10)
  ||'</td></tr></table>'||chr(10)
  ||'</td></tr></table></body></html>';

 body:='Hi '||coalesce(nullif(d->>'name',''),'there')||','||chr(10)||chr(10)||heading||chr(10)||chr(10)
  ||coalesce(array_to_string(lines,chr(10))||chr(10),'')||chr(10)
  ||detail_text||chr(10)
  ||button_text||': '||button_link||chr(10)||chr(10)
  ||'Please don''t reply to this email. Reply inside NiDel instead.'||chr(10)||chr(10)
  ||'Turn off '||group_name||': '||turn_off||chr(10)
  ||footer;

 return jsonb_build_object('from',cfg.from_address,'to',jsonb_build_array(a.email),'subject',subject,'html',html,'text',body,
   'headers',jsonb_build_object('List-Unsubscribe','<'||turn_off||'>'),
   'tags',jsonb_build_array(jsonb_build_object('name','kind','value',a.kind)));
end $$;
revoke all on function public.email_alert_message(public.email_alerts,public.email_alert_config) from public,anon,authenticated;

-- What is still missing before emails can go out (null when everything is ready).
create or replace function public.email_alert_missing() returns text
language plpgsql security definer set search_path='' as $$
declare cfg public.email_alert_config; missing text[]:='{}';
begin
 if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='net' and p.proname='http_post') then
   missing:=missing||'pg_net (Database -> Extensions)'::text;
 end if;
 if public.email_alert_secret('nidel_resend_key') is null then
   missing:=missing||'the Resend key in Vault (name: nidel_resend_key)'::text;
 end if;
 select * into cfg from public.email_alert_config limit 1;
 if cfg.site_url is null then
   missing:=missing||'the email details (select public.setup_email_alerts(...))'::text;
 end if;
 if cardinality(missing)=0 then return null; end if;
 return array_to_string(missing,', ');
end $$;
revoke all on function public.email_alert_missing() from public,anon,authenticated;

-- Sends one waiting alert with Resend. Returns false when it can't go out yet (it stays waiting).
create or replace function public.send_email_alert(alert_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare a public.email_alerts; cfg public.email_alert_config; key text; missing text; msg jsonb; req bigint;
begin
 select * into a from public.email_alerts where id=alert_id and status='waiting' and send_request_id is null for update skip locked;
 if a.id is null then return false; end if;
 missing:=public.email_alert_missing();
 if missing is not null then
   update public.email_alerts set last_error='Not set up yet. Missing: '||missing where id=a.id;
   return false;
 end if;
 if a.email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$' then
   update public.email_alerts set status='failed',last_error='Not a valid email address' where id=a.id;
   return false;
 end if;
 select * into cfg from public.email_alert_config limit 1;
 msg:=public.email_alert_message(a,cfg);
 if msg is null then
   update public.email_alerts set status='failed',last_error='Unknown alert kind: '||left(a.kind,40) where id=a.id;
   return false;
 end if;
 key:=public.email_alert_secret('nidel_resend_key');
 execute 'select net.http_post(url=>$1,body=>$2,headers=>$3,timeout_milliseconds=>15000)' into req
 using 'https://api.resend.com/emails', msg,
   jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||key,
     'User-Agent','nidel-inspect/1.0','Idempotency-Key','nidel-alert/'||a.id);
 update public.email_alerts set attempts=attempts+1,send_request_id=req,send_started_at=now(),
   next_try_at=now()+case attempts when 0 then interval '2 minutes' when 1 then interval '5 minutes' when 2 then interval '30 minutes' else interval '2 hours' end
 where id=a.id;
 return true;
exception when others then
 raise warning 'NiDel email alert % not sent: %',alert_id,sqlerrm;
 return false;
end $$;
revoke all on function public.send_email_alert(uuid) from public,anon,authenticated;

-- Each new alert is sent straight away (after the booking step is saved).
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

-- Reads Resend's answers (pg_net saves them in net._http_response): sent, try again later, or failed.
create or replace function public.check_email_alerts() returns integer
language plpgsql security definer set search_path='' as $$
declare a public.email_alerts; code integer; content text; net_error text; got integer; detail text; give_up boolean; done integer:=0;
begin
 if to_regclass('net._http_response') is null then return 0; end if;
 for a in select * from public.email_alerts where status='waiting' and send_request_id is not null order by send_started_at limit 200 loop
   execute 'select status_code,content,error_msg from net._http_response where id=$1' into code,content,net_error using a.send_request_id;
   get diagnostics got=row_count;
   if got=0 then
     -- No answer yet. After 15 minutes it is tried again (same Idempotency-Key, so never sent twice).
     if a.send_started_at<now()-interval '15 minutes' then
       update public.email_alerts set send_request_id=null,last_error='No answer from Resend' where id=a.id;
     end if;
     continue;
   end if;
   done:=done+1;
   if code between 200 and 299 then
     begin detail:=content::jsonb->>'id'; exception when others then detail:=null; end;
     update public.email_alerts set status='sent',sent_at=now(),provider_id=left(detail,200),last_error=null,send_request_id=null where id=a.id;
     continue;
   end if;
   begin
     detail:=coalesce(content::jsonb->>'message',content::jsonb->>'name');
   exception when others then detail:=null; end;
   detail:=coalesce(detail,nullif(left(content,300),''),net_error,'No answer from Resend');
   -- 4xx: this email can't be sent as it is (bad address, domain not verified...).
   -- Busy (429), timeouts and server errors are tried again.
   give_up:=code between 400 and 499 and code not in(408,409,429);
   update public.email_alerts set send_request_id=null,
     last_error='Resend '||coalesce(code::text,'error')||': '||left(detail,300),
     status=case when give_up or attempts>=5 then 'failed' else 'waiting' end
   where id=a.id;
 end loop;
 return done;
end $$;
revoke all on function public.check_email_alerts() from public,anon,authenticated;

-- Every minute (pg_cron): reads Resend's answers, then sends waiting alerts that are due.
-- Gives up after 5 tries or 2 days.
create or replace function public.retry_email_alerts() returns integer
language plpgsql security definer set search_path='' as $$
declare a record; tried integer:=0;
begin
 perform public.check_email_alerts();
 update public.email_alerts set status='failed',last_error=coalesce(last_error,'No answer from Resend')
 where status='waiting' and send_request_id is null and next_try_at<=now() and (attempts>=5 or created_at<now()-interval '2 days');
 for a in select id from public.email_alerts where status='waiting' and send_request_id is null and next_try_at<=now() order by created_at limit 100 loop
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

-- Setup step 4: the website address, sender and footer details. Run it again to change them.
create or replace function public.setup_email_alerts(site_url text, from_address text, mailing_address text, contact_email text, business_name text default 'NiDel Inspect')
returns text language plpgsql security definer set search_path='' as $$
declare missing text;
begin
 site_url:=rtrim(trim(coalesce(site_url,'')),'/');
 from_address:=trim(coalesce(from_address,'')); mailing_address:=trim(coalesce(mailing_address,''));
 contact_email:=trim(coalesce(contact_email,'')); business_name:=coalesce(nullif(trim(business_name),''),'NiDel Inspect');
 if site_url !~ '^https?://[^[:space:]/]+' then raise exception 'site_url must be your website address, for example https://nidel-phi.vercel.app'; end if;
 if from_address !~ '@' then raise exception 'from_address must be an email address, for example NiDel Inspect <onboarding@resend.dev>'; end if;
 if mailing_address='' or mailing_address ~* '(your |YOUR_|REPLACE)' then raise exception 'mailing_address must be your real business mailing address (Canada''s anti-spam law)'; end if;
 if contact_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$' then raise exception 'contact_email must be an email address people can write to'; end if;
 insert into public.email_alert_config(id,site_url,from_address,business_name,mailing_address,contact_email,updated_at)
 values(true,setup_email_alerts.site_url,setup_email_alerts.from_address,setup_email_alerts.business_name,
   setup_email_alerts.mailing_address,setup_email_alerts.contact_email,now())
 on conflict(id) do update set site_url=excluded.site_url,from_address=excluded.from_address,business_name=excluded.business_name,
   mailing_address=excluded.mailing_address,contact_email=excluded.contact_email,updated_at=now();
 missing:=public.email_alert_missing();
 if missing is not null then return 'Saved. Still missing: '||missing; end if;
 update public.email_alerts set next_try_at=now() where status='waiting' and attempts=0;
 perform public.retry_email_alerts();
 return 'Saved. Emails are on. Next: select public.send_test_email(''you@example.com'');';
end $$;
revoke all on function public.setup_email_alerts(text,text,text,text,text) from public,anon,authenticated;

-- Setup step 5: sends a sample email (any kind: confirmed, request_new, report_ready, reminder...).
create or replace function public.send_test_email(to_address text, sample text default 'confirmed') returns text
language plpgsql security definer set search_path='' as $$
declare grp text; inspector_side boolean; starts timestamptz; missing text:=public.email_alert_missing(); new_id uuid; a public.email_alerts;
begin
 to_address:=trim(coalesce(to_address,''));
 if to_address !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$' then raise exception 'Type a full email address, for example you@gmail.com'; end if;
 grp:=case when sample in('request_new','proposal','confirmed','proposal_declined','proposal_withdrawn','declined','cancelled','started','all_done') then 'bookings'
   when sample in('report_ready','report_updated') then 'reports'
   when sample in('message','question','details_needed','details_added') then 'messages'
   when sample='reminder' then 'reminders' end;
 if grp is null then
   raise exception 'Unknown sample. Use one of: request_new, proposal, confirmed, proposal_declined, proposal_withdrawn, declined, cancelled, started, report_ready, report_updated, message, question, all_done, details_needed, details_added, reminder';
 end if;
 inspector_side:=sample in('request_new','question','all_done','details_added');
 starts:=(((now() at time zone 'America/Toronto')::date+1)+time '10:00') at time zone 'America/Toronto';
 insert into public.email_alerts(kind,alert_group,email,payload) values(sample,grp,to_address,jsonb_build_object(
   'test',true,'role',case when inspector_side then 'inspector' else 'client' end,
   'name',case when inspector_side then 'Alex' else 'Jamie' end,
   'otherName',case when inspector_side then 'Jamie Chen' else 'Alex Morgan' end,
   'address','48 Maple Crescent','city','Oakville, Ontario','startsAt',starts,'endsAt',starts+interval '3 hours',
   'timezone','America/Toronto','reportNumber','NDI-2026-00042','price',450,'proposedStart',starts,
   'report','basic','reason','Example reason','path',case when inspector_side then '/inspector' else '/client' end,'turnOffPath','/alerts'))
 returning id into new_id;
 if missing is not null then return 'Saved but not sent. Still missing: '||missing; end if;
 select * into a from public.email_alerts where id=new_id;
 if a.status='failed' then return 'Not sent: '||a.last_error; end if;
 return 'Handed to Resend. Check the inbox of '||to_address||' in a minute (and the spam folder). '
   ||'Result: select status, last_error from public.email_alerts order by created_at desc limit 1;';
end $$;
revoke all on function public.send_test_email(text,text) from public,anon,authenticated;

-- The old n8n version reported back through this; Supabase now reads Resend's answers itself.
drop function if exists public.email_alert_result(uuid,boolean,text,text,boolean);

-- The signed-in person's settings (Email alerts page).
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
 if s.user_id is null then raise exception 'This link is not valid. Log in and turn emails off in Email alerts instead'; end if;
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
 if found_user is null then raise exception 'This link is not valid. Log in and turn emails off in Email alerts instead'; end if;
 return public.email_alerts_by_link(token);
end $$;
revoke all on function public.turn_off_email_alerts(uuid,text) from public;
grant execute on function public.turn_off_email_alerts(uuid,text) to anon,authenticated;

-- Timers (needs pg_cron). Running this file again keeps one copy of each job.
do $$ begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
   perform cron.schedule('nidel-email-alerts-retry','* * * * *','select public.retry_email_alerts()');
   perform cron.schedule('nidel-email-reminders','5 * * * *','select public.queue_email_reminders()');
 else
   raise notice 'pg_cron is not on: turn it on (Database -> Extensions) and run this file again for sending results, retries and reminders.';
 end if;
end $$;
