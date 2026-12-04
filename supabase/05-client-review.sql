-- NIDEL client review and "All done". Run after 01-bookings.sql, 03-report-numbers.sql and
-- 04-professional-reports.sql. Safe to run again. If you ever run 01-bookings.sql again, run this
-- file again afterwards (it replaces act_on_inspection with a version that knows the steps below).
--
-- When the inspector delivers a report (basic or professional), the inspector's part is done and the
-- inspection is Completed. Then the client reviews it:
--   * "I have a question" (action 'question'), or any client message: question_open_at is set, and the
--     inspector sees "Question to answer" until they reply with a message.
--   * "Everything is OK" (action 'client_done'): client_done_at is set and the inspection is All done.
-- Payment is shown in the app as "coming soon" for now; it does not hold back All done.
-- Nothing else changes: delivering, replacing and removing reports work as before.

alter table public.inspection_requests add column if not exists client_done_at timestamptz;
alter table public.inspection_requests add column if not exists question_open_at timestamptz;

-- When no report is delivered any more (the inspection goes back to In progress), the review starts again.
create or replace function public.reset_client_review() returns trigger language plpgsql set search_path='' as $$
begin
 if new.status<>'completed' then new.client_done_at:=null;new.question_open_at:=null; end if;
 return new;
end $$;
revoke all on function public.reset_client_review() from public,anon,authenticated;
drop trigger if exists inspection_requests_reset_review on public.inspection_requests;
create trigger inspection_requests_reset_review before update on public.inspection_requests
 for each row execute function public.reset_client_review();

-- Booking actions (from 01-bookings.sql), plus the client's review: 'question' and 'client_done'.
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
   -- After the report: a client message waits for an answer; an inspector message answers it.
   if r.status='completed' and r.client_done_at is null then
     if is_inspector then r.question_open_at:=null; else r.question_open_at:=coalesce(r.question_open_at,now()); end if;
   end if;
 elsif action_name='question' then
   if is_inspector then raise exception 'Only the client can ask about the report'; end if;
   if r.status<>'completed' then raise exception 'You can ask about the report once it is delivered'; end if;
   if r.client_done_at is not null then raise exception 'This inspection is all done. Send a message instead'; end if;
   if length(trim(coalesce(note_text,'')))<1 then raise exception 'Write your question'; end if;
   r.question_open_at:=coalesce(r.question_open_at,now());
 elsif action_name='client_done' then
   if is_inspector then raise exception 'Only the client can confirm that everything is OK'; end if;
   if r.status<>'completed' then raise exception 'The report has not been delivered yet'; end if;
   if r.client_done_at is not null then raise exception 'This inspection is already all done'; end if;
   r.client_done_at:=now();r.question_open_at:=null;
   note_text:=concat('Everything is OK. The inspection is all done.',case when length(trim(coalesce(note_text,'')))>0 then ' '||trim(note_text) end);
 else raise exception 'Unsupported action'; end if;
 update public.inspection_requests set status=r.status,prior_status=r.prior_status,proposal=r.proposal,proposed_by=r.proposed_by,starts_at=r.starts_at,ends_at=r.ends_at,price=r.price,client_done_at=r.client_done_at,question_open_at=r.question_open_at,version=version+1,updated_at=now() where id=r.id returning * into r;
 insert into public.inspection_events(request_id,actor_id,action,note) values(r.id,who,action_name,coalesce(note_text,''));
 return r;
end $$;
revoke all on function public.act_on_inspection(uuid,integer,text,text,timestamptz,timestamptz,numeric) from public,anon;
grant execute on function public.act_on_inspection(uuid,integer,text,text,timestamptz,timestamptz,numeric) to authenticated;
