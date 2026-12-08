-- NIDEL inspector reviews: star ratings (1-5) and comments from clients. Run after 01-bookings.sql,
-- 03-report-numbers.sql, 04-professional-reports.sql and 05-client-review.sql. Safe to run again.
-- (Not the same as 05's "client review", which is the client checking the report: "Everything is OK".)
--
-- Rules:
--   * Only the client of an inspection can review it, and only after they confirmed "Everything is OK"
--     (client_done_at). One review per inspection, within 60 days of that.
--   * The client can change or delete their review for 30 days after posting it.
--   * The inspector can reply in public (one reply, which they can change) and report a review that
--     breaks the rules. Inspectors can never change, hide or delete a review.
--   * Every review is shown, good or bad. Only NiDel (you, in the SQL Editor) can hide one, for example
--     after a report. A hidden review leaves the public profile and the average.
--   * The public profile shows "Jamie C., Toronto": first name, last initial and city. Never an address.
--   * A new review or reply is a line in Messages & activity (inspection_events), so it also shows in
--     the notification bell. Nothing here sends email.
--
-- Hide a review that breaks the rules (reported ones first):
--   select id, rating, body, report_reason, reported_at from public.inspector_reviews
--    where reported_at is not null and not hidden order by reported_at;
--   update public.inspector_reviews set hidden = true where id = '<review id>';
-- Show it again: update public.inspector_reviews set hidden = false where id = '<review id>';

create table if not exists public.inspector_reviews (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.inspection_requests(id) on delete cascade,
  inspector_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  body text not null default '' check (char_length(body) <= 1000),
  -- Shown on the public profile, worked out when the review is first posted.
  reviewer_name text not null,
  reviewer_city text not null default '',
  service text not null default '',
  reply text not null default '' check (char_length(reply) <= 600),
  replied_at timestamptz,
  hidden boolean not null default false,
  -- The inspector's report. Only NiDel sees the reason.
  reported_at timestamptz,
  report_reason text not null default '' check (char_length(report_reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists inspector_reviews_inspector on public.inspector_reviews(inspector_id, created_at desc);
alter table public.inspector_reviews enable row level security;
-- Only the functions below read or write reviews.
revoke all on public.inspector_reviews from anon, authenticated;

-- "Jamie Chen" -> "Jamie C."; one name stays as it is.
create or replace function public.review_display_name(full_name text) returns text
language sql immutable set search_path='' as $$
 select case
  when coalesce(array_length(p,1),0) > 1 then p[1]||' '||upper(left(p[array_length(p,1)],1))||'.'
  else coalesce(nullif(p[1],''),'Client') end
 from (select regexp_split_to_array(trim(coalesce(full_name,'')),'\s+') p) x;
$$;
revoke all on function public.review_display_name(text) from public,anon,authenticated;

-- The fields everyone may see.
create or replace function public.review_public_json(v public.inspector_reviews) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',v.id,'rating',v.rating,'body',v.body,'reviewer_name',v.reviewer_name,
  'reviewer_city',v.reviewer_city,'service',v.service,'reply',v.reply,'replied_at',v.replied_at,
  'created_at',v.created_at,'updated_at',v.updated_at);
$$;
revoke all on function public.review_public_json(public.inspector_reviews) from public,anon,authenticated;

-- The client's own review, or the review of one of the inspector's inspections. null when none.
create or replace function public.my_inspector_review(inspection uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select public.review_public_json(v)||jsonb_build_object('request_id',v.request_id,'hidden',v.hidden)
 from public.inspector_reviews v where v.request_id=inspection and auth.uid() in (v.client_id,v.inspector_id);
$$;
revoke all on function public.my_inspector_review(uuid) from public,anon;
grant execute on function public.my_inspector_review(uuid) to authenticated;

-- The client's reviews, for "Review pending" / "Reviewed" in My inspections.
create or replace function public.my_inspector_reviews() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('request_id',v.request_id,'rating',v.rating)),'[]'::jsonb)
 from public.inspector_reviews v where v.client_id=auth.uid();
$$;
revoke all on function public.my_inspector_reviews() from public,anon;
grant execute on function public.my_inspector_reviews() to authenticated;

-- Post or change a review (stars 1-5, comment up to 1000 characters).
create or replace function public.save_inspector_review(inspection uuid, stars integer, comment text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.inspection_requests; v public.inspector_reviews; who uuid:=auth.uid();
 words text:=trim(coalesce(comment,'')); label text;
begin
 select * into r from public.inspection_requests where id=inspection for update;
 if r.id is null or r.client_id is distinct from who then raise exception 'Only the client of this inspection can review it'; end if;
 if r.status<>'completed' or r.client_done_at is null then raise exception 'You can rate your inspector after you confirm everything is OK'; end if;
 if stars is null or stars not between 1 and 5 then raise exception 'Choose 1 to 5 stars'; end if;
 if char_length(words)>1000 then raise exception 'Keep your review to 1000 characters'; end if;
 label:=stars||case when stars=1 then ' star' else ' stars' end;
 select * into v from public.inspector_reviews x where x.request_id=r.id for update;
 if v.id is null then
  if r.client_done_at<now()-interval '60 days' then raise exception 'Reviews can be written up to 60 days after the inspection is all done'; end if;
  insert into public.inspector_reviews(request_id,inspector_id,client_id,rating,body,reviewer_name,reviewer_city,service)
  values(r.id,r.inspector_id,r.client_id,stars,words,public.review_display_name(r.client_name),
   trim(coalesce(r.details->>'city','')),
   coalesce((select string_agg(s,' + ') from jsonb_array_elements_text(case when jsonb_typeof(r.details->'services')='array' then r.details->'services' else '[]'::jsonb end) s),
    r.details->>'service',''))
  returning * into v;
  insert into public.inspection_events(request_id,actor_id,action,note) values(r.id,who,'review_posted',label);
 else
  if v.created_at<now()-interval '30 days' then raise exception 'Reviews can be changed for 30 days after posting'; end if;
  if v.rating<>stars or v.body<>words then
   update public.inspector_reviews set rating=stars,body=words,updated_at=now() where id=v.id returning * into v;
   insert into public.inspection_events(request_id,actor_id,action,note) values(r.id,who,'review_updated',label);
  end if;
 end if;
 return public.review_public_json(v)||jsonb_build_object('request_id',v.request_id,'hidden',v.hidden);
end $$;
revoke all on function public.save_inspector_review(uuid,integer,text) from public,anon;
grant execute on function public.save_inspector_review(uuid,integer,text) to authenticated;

-- The client deletes their review (within 30 days of posting).
create or replace function public.delete_inspector_review(inspection uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare v public.inspector_reviews;
begin
 select * into v from public.inspector_reviews where request_id=inspection and client_id=auth.uid() for update;
 if v.id is null then raise exception 'Review not found'; end if;
 if v.created_at<now()-interval '30 days' then raise exception 'Reviews can be deleted for 30 days after posting'; end if;
 delete from public.inspector_reviews where id=v.id;
 return true;
end $$;
revoke all on function public.delete_inspector_review(uuid) from public,anon;
grant execute on function public.delete_inspector_review(uuid) to authenticated;

-- The inspector's reviews page: every review about them, newest first, with the address and their reports.
create or replace function public.inspector_reviews_for_me() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(public.review_public_json(v)||jsonb_build_object('request_id',v.request_id,
   'hidden',v.hidden,'reported_at',v.reported_at,'address',coalesce(r.details->>'address',''))
   order by v.created_at desc, v.id),'[]'::jsonb)
 from public.inspector_reviews v join public.inspection_requests r on r.id=v.request_id
 where v.inspector_id=auth.uid();
$$;
revoke all on function public.inspector_reviews_for_me() from public,anon;
grant execute on function public.inspector_reviews_for_me() to authenticated;

-- The inspector's public reply (up to 600 characters; empty removes it).
create or replace function public.reply_to_inspector_review(review uuid, reply_text text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.inspector_reviews; words text:=trim(coalesce(reply_text,'')); first_reply boolean;
begin
 select * into v from public.inspector_reviews where id=review and inspector_id=auth.uid() for update;
 if v.id is null then raise exception 'Review not found'; end if;
 if char_length(words)>600 then raise exception 'Keep your reply to 600 characters'; end if;
 first_reply:=v.reply='' and words<>'';
 update public.inspector_reviews set reply=words,replied_at=case when words='' then null else now() end
  where id=v.id returning * into v;
 if first_reply then
  insert into public.inspection_events(request_id,actor_id,action,note) values(v.request_id,auth.uid(),'review_replied',left(words,300));
 end if;
 return public.review_public_json(v)||jsonb_build_object('request_id',v.request_id,'hidden',v.hidden,'reported_at',v.reported_at);
end $$;
revoke all on function public.reply_to_inspector_review(uuid,text) from public,anon;
grant execute on function public.reply_to_inspector_review(uuid,text) to authenticated;

-- The inspector reports a review to NiDel (it stays visible until NiDel decides).
create or replace function public.report_inspector_review(review uuid, reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.inspector_reviews; why text:=trim(coalesce(reason,''));
begin
 select * into v from public.inspector_reviews where id=review and inspector_id=auth.uid() for update;
 if v.id is null then raise exception 'Review not found'; end if;
 if char_length(why)<5 or char_length(why)>500 then raise exception 'Tell us why in 5 to 500 characters'; end if;
 update public.inspector_reviews set reported_at=now(),report_reason=why where id=v.id returning * into v;
 return public.review_public_json(v)||jsonb_build_object('request_id',v.request_id,'hidden',v.hidden,'reported_at',v.reported_at);
end $$;
revoke all on function public.report_inspector_review(uuid,text) from public,anon;
grant execute on function public.report_inspector_review(uuid,text) to authenticated;

-- Public profile: shown reviews of a published inspector, newest first, page_size at a time.
-- before = the created_at of the last review already shown.
create or replace function public.public_inspector_reviews(profile_id uuid, before timestamptz default null, page_size integer default 10)
returns jsonb language sql stable security definer set search_path='' as $$
 with shown as (
  select v.* from public.inspector_reviews v
  where v.inspector_id=profile_id and not v.hidden and (before is null or v.created_at<before)
   and exists(select 1 from public.inspector_listings l where l.user_id=profile_id and l.published)
  order by v.created_at desc, v.id limit least(greatest(coalesce(page_size,10),1),50)+1)
 select jsonb_build_object(
  'reviews',coalesce((select jsonb_agg(public.review_public_json(s) order by s.created_at desc, s.id)
   from (select * from shown order by created_at desc, id limit least(greatest(coalesce(page_size,10),1),50)) s),'[]'::jsonb),
  'has_more',(select count(*) from shown)>least(greatest(coalesce(page_size,10),1),50));
$$;
revoke all on function public.public_inspector_reviews(uuid,timestamptz,integer) from public;
grant execute on function public.public_inspector_reviews(uuid,timestamptz,integer) to anon,authenticated;

-- Average and counts for profiles and directory cards. stars = counts of 5, 4, 3, 2 and 1 star reviews.
create or replace function public.inspector_review_summary(profile_ids uuid[])
returns table(inspector_id uuid, average numeric, total integer, stars integer[])
language sql stable security definer set search_path='' as $$
 select v.inspector_id, round(avg(v.rating)::numeric,2), count(*)::integer,
  array[count(*) filter (where v.rating=5), count(*) filter (where v.rating=4), count(*) filter (where v.rating=3),
   count(*) filter (where v.rating=2), count(*) filter (where v.rating=1)]::integer[]
 from public.inspector_reviews v
 where v.inspector_id=any(profile_ids[1:500]) and not v.hidden
  and exists(select 1 from public.inspector_listings l where l.user_id=v.inspector_id and l.published)
 group by v.inspector_id;
$$;
revoke all on function public.inspector_review_summary(uuid[]) from public;
grant execute on function public.inspector_review_summary(uuid[]) to anon,authenticated;
