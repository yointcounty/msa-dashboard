-- Coaches can inspect sanitized health and request the existing session-only worker.
-- No tokens, raw bookings, credit data, payment endpoints, or arbitrary URLs exposed.
alter table private.msa_square_next_calendar_cache add column unmatched integer not null default 0 check(unmatched>=0);
drop function public.msa_square_next_calendar_cache(text,text,text,jsonb);
create function public.msa_square_next_calendar_cache(p_action text,p_coach text,p_digest text default '',p_bookings jsonb default '[]',p_unmatched integer default 0) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if p_action='get' then
  select jsonb_build_object('digest',digest,'bookings',bookings,'unmatched',unmatched) into result from private.msa_square_next_calendar_cache where coach=p_coach;
  return coalesce(result,'{}');
 elsif p_action='save' then
  if p_digest !~ '^[0-9a-f]{64}$' or jsonb_typeof(p_bookings) is distinct from 'array' or p_unmatched is null or p_unmatched<0 then raise exception 'Invalid parsed calendar';end if;
  insert into private.msa_square_next_calendar_cache(coach,digest,bookings,unmatched) values(p_coach,p_digest,p_bookings,p_unmatched)
  on conflict(coach) do update set digest=excluded.digest,bookings=excluded.bookings,unmatched=excluded.unmatched,updated_at=now();
  return jsonb_build_object('saved',true);
 else raise exception 'Unsupported calendar cache action';end if;
end;$$;
revoke all on function public.msa_square_next_calendar_cache(text,text,text,jsonb,integer) from public,anon,authenticated;
grant execute on function public.msa_square_next_calendar_cache(text,text,text,jsonb,integer) to service_role;
create table private.msa_square_coach_refresh_requests (
 id bigint generated always as identity primary key,
 actor_id uuid not null,requested_at timestamptz not null default now(),http_request_id bigint not null
);
alter table private.msa_square_coach_refresh_requests enable row level security;
revoke all on private.msa_square_coach_refresh_requests from public,anon,authenticated;
create function private.coach_session_sync(p_action text,p_skater_id uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare latest private.msa_square_next_runs%rowtype; successful private.msa_square_next_runs%rowtype; last_requested timestamptz; request_id bigint; key text;
begin
 if (select auth.uid()) is null or not private.is_coach() then raise exception 'Coach access only' using errcode='42501';end if;
 if p_action='refresh' then
  perform pg_catalog.pg_advisory_xact_lock(18972,3);
  if exists(select 1 from private.msa_square_next_runs where status='running' and started_at>now()-interval '3 minutes') then return jsonb_build_object('status','already_running');end if;
  select max(requested_at) into last_requested from private.msa_square_coach_refresh_requests;
  if last_requested>now()-interval '30 seconds' then return jsonb_build_object('status','cooldown');end if;
  select decrypted_secret into key from vault.decrypted_secrets where name='msa_square_sync_job_key';
  if key is null then raise exception 'Session connection needs attention';end if;
  request_id:=net.http_post(
   url:='https://epanlocaznmaydpnzomr.supabase.co/functions/v1/msa-square-next-sync',
   headers:=jsonb_build_object('Authorization','Bearer '||key,'Content-Type','application/json'),body:='{}'::jsonb,timeout_milliseconds:=120000);
  insert into private.msa_square_coach_refresh_requests(actor_id,http_request_id) values((select auth.uid()),request_id);
  return jsonb_build_object('status','queued');
 elsif p_action='status' then
  select * into latest from private.msa_square_next_runs order by started_at desc limit 1;
  select * into successful from private.msa_square_next_runs where status='success' order by started_at desc limit 1;
  return jsonb_build_object(
   'checked_at',now(),
   'latest_run',jsonb_build_object('started_at',latest.started_at,'finished_at',latest.finished_at,'status',case when latest.status='running' and latest.started_at<now()-interval '3 minutes' then 'interrupted' else coalesce(latest.status,'never') end),
   'last_success_at',successful.finished_at,
   'notifications_configured',exists(select 1 from vault.secrets where name='msa_square_booking_signature'),
   'last_notification_at',(select max(received_at) from private.msa_square_booking_events),
   'pending_notifications',(select count(*) from private.msa_square_booking_events where received_at>coalesce(successful.started_at,'epoch'::timestamptz)),
   'coach_reviews',coalesce((successful.summary->>'coach_reviews')::integer,0),
   'calendar_unmatched',coalesce((successful.summary->>'calendar_unmatched')::integer,0),
   'review_items',coalesce(successful.summary->'session_reviews','[]'),
   'selected_linked',exists(select 1 from private.msa_square_credit_accounts where skater_id=p_skater_id),
   'families',coalesce((select jsonb_agg(jsonb_build_object('skater_id',s.id,'name',s.name,'last_checked',n.confirmed_reviewed_at,'has_booking',n.confirmed_next_at>now(),'coach_missing',n.confirmed_next_at>now() and nullif(btrim(n.confirmed_coach),'') is null) order by s.name) from private.msa_square_credit_accounts a join public.skaters s on s.id=a.skater_id left join public.skater_square_next_lessons n on n.skater_id=s.id),'[]'),
   'last_refresh',(select jsonb_build_object('requested_at',q.requested_at,'response_code',r.status_code,'timed_out',r.timed_out) from private.msa_square_coach_refresh_requests q left join net._http_response r on r.id=q.http_request_id where q.actor_id=(select auth.uid()) order by q.requested_at desc limit 1)
  );
 else raise exception 'Unsupported session sync action';end if;
end;$$;
revoke all on function private.coach_session_sync(text,uuid) from public,anon,authenticated;
grant execute on function private.coach_session_sync(text,uuid) to authenticated;
create function public.coach_session_sync(p_action text,p_skater_id uuid default null) returns jsonb
language sql security invoker set search_path='' as $$select private.coach_session_sync(p_action,p_skater_id);$$;
revoke all on function public.coach_session_sync(text,uuid) from public,anon,authenticated;
grant execute on function public.coach_session_sync(text,uuid) to authenticated;
notify pgrst,'reload schema';
